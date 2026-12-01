const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config/env');
const logger = require('../config/logger');

let dbInstance = null;
let currentDbPath = null;

function initDb(dbPath = config.dbPath) {
  if (dbInstance && currentDbPath === dbPath) {
    return dbInstance;
  }
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);
  runMigrations(db);

  dbInstance = db;
  currentDbPath = dbPath;
  logger.info('SQLite database initialized', { dbPath });
  return dbInstance;
}

function hasColumn(db, tableName, columnName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === columnName);
}

function getObjectSql(db, type, name) {
  const row = db
    .prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?')
    .get(type, name);
  return row?.sql || '';
}

function runMigrations(db) {
  if (!hasColumn(db, 'users', 'plaza_code')) {
    db.exec('ALTER TABLE users ADD COLUMN plaza_code TEXT;');
  }
  if (!hasColumn(db, 'users', 'must_change_password')) {
    db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;');
  }
  if (!hasColumn(db, 'toll_transactions', 'cash_collected_paise')) {
    db.exec('ALTER TABLE toll_transactions ADD COLUMN cash_collected_paise INTEGER;');
  }
  if (!hasColumn(db, 'toll_transactions', 'change_due_paise')) {
    db.exec('ALTER TABLE toll_transactions ADD COLUMN change_due_paise INTEGER;');
  }
  if (!hasColumn(db, 'toll_transactions', 'payment_reference')) {
    db.exec('ALTER TABLE toll_transactions ADD COLUMN payment_reference TEXT;');
  }

  // Migrate idx_unique_active_rate to allow scheduled future effective dates
  const rateIdxSql = getObjectSql(db, 'index', 'idx_unique_active_rate');
  if (rateIdxSql && !rateIdxSql.includes('effective_date')) {
    db.exec('DROP INDEX IF EXISTS idx_unique_active_rate;');
    db.exec(`
      CREATE UNIQUE INDEX idx_unique_active_rate
        ON toll_rates(vehicle_type, journey_type, effective_date)
        WHERE is_active = 1;
    `);
  }

  // Safely rebuild toll_transactions only if old CHECK lacks 'CARD'
  const txTableSql = getObjectSql(db, 'table', 'toll_transactions');
  if (txTableSql && !txTableSql.includes("'CARD'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE toll_transactions_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          transaction_uid TEXT NOT NULL UNIQUE,
          receipt_number TEXT NOT NULL UNIQUE,
          lane_id INTEGER NOT NULL REFERENCES toll_lanes(id),
          vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
          rate_id INTEGER REFERENCES toll_rates(id) ON DELETE SET NULL,
          operator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          registration_number TEXT NOT NULL,
          vehicle_type TEXT NOT NULL,
          journey_type TEXT NOT NULL CHECK (journey_type IN ('SINGLE', 'RETURN', 'MONTHLY_PASS')),
          base_amount_paise INTEGER NOT NULL CHECK (base_amount_paise >= 0),
          discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
          final_amount_paise INTEGER NOT NULL CHECK (final_amount_paise >= 0),
          cash_collected_paise INTEGER CHECK (cash_collected_paise IS NULL OR cash_collected_paise >= 0),
          change_due_paise INTEGER CHECK (change_due_paise IS NULL OR change_due_paise >= 0),
          payment_mode TEXT NOT NULL CHECK (payment_mode IN ('CASH', 'FASTAG', 'UPI', 'CARD')),
          payment_reference TEXT,
          payment_status TEXT NOT NULL CHECK (payment_status IN ('SUCCESS', 'FAILED', 'REFUNDED')),
          idempotency_key TEXT UNIQUE,
          failure_reason TEXT,
          is_simulated INTEGER NOT NULL DEFAULT 0 CHECK (is_simulated IN (0, 1)),
          notes TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      db.exec(`
        INSERT INTO toll_transactions_new (
          id, transaction_uid, receipt_number, lane_id, vehicle_id, rate_id, operator_id,
          registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise,
          final_amount_paise, cash_collected_paise, change_due_paise, payment_mode, payment_reference,
          payment_status, idempotency_key, failure_reason, is_simulated, notes, created_at
        )
        SELECT
          id, transaction_uid, receipt_number, lane_id, vehicle_id, rate_id, operator_id,
          registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise,
          final_amount_paise, cash_collected_paise, change_due_paise, payment_mode, payment_reference,
          payment_status, idempotency_key, failure_reason, is_simulated, notes, created_at
        FROM toll_transactions;
      `);
      db.exec('DROP TABLE toll_transactions;');
      db.exec('ALTER TABLE toll_transactions_new RENAME TO toll_transactions;');
      db.exec('CREATE INDEX IF NOT EXISTS idx_tx_reg_created ON toll_transactions(registration_number, created_at);');
      db.exec('CREATE INDEX IF NOT EXISTS idx_tx_lane_created ON toll_transactions(lane_id, created_at);');
      db.exec('CREATE INDEX IF NOT EXISTS idx_tx_status_sim_created ON toll_transactions(payment_status, is_simulated, created_at);');
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Safely rebuild alerts only if old CHECK lacks 'PAYMENT_FAILED'
  const alertsTableSql = getObjectSql(db, 'table', 'alerts');
  if (alertsTableSql && !alertsTableSql.includes("'PAYMENT_FAILED'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE alerts_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          alert_type TEXT NOT NULL CHECK (alert_type IN (
            'BLOCKED_VEHICLE',
            'INSUFFICIENT_BALANCE',
            'DUPLICATE_TRANSACTION',
            'LOW_BALANCE',
            'LANE_STATUS',
            'PAYMENT_FAILED',
            'SYSTEM'
          )),
          severity TEXT NOT NULL DEFAULT 'WARNING' CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
          registration_number TEXT,
          lane_id INTEGER REFERENCES toll_lanes(id) ON DELETE SET NULL,
          vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
          message TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
          is_simulated INTEGER NOT NULL DEFAULT 0 CHECK (is_simulated IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      db.exec(`
        INSERT INTO alerts_new (
          id, alert_type, severity, registration_number, lane_id, vehicle_id,
          message, is_read, is_simulated, created_at
        )
        SELECT
          id, alert_type, severity, registration_number, lane_id, vehicle_id,
          message, is_read, is_simulated, created_at
        FROM alerts;
      `);
      db.exec('DROP TABLE alerts;');
      db.exec('ALTER TABLE alerts_new RENAME TO alerts;');
      db.exec('CREATE INDEX IF NOT EXISTS idx_alerts_read_created ON alerts(is_read, created_at);');
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Safely rebuild vehicles only if old CHECK lacks 'EXEMPT'
  const vehTableSql = getObjectSql(db, 'table', 'vehicles');
  if (vehTableSql && !vehTableSql.includes("'EXEMPT'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE vehicles_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          registration_number TEXT NOT NULL UNIQUE,
          vehicle_type TEXT NOT NULL CHECK (vehicle_type IN (
            'CAR_JEEP_VAN',
            'LCV',
            'BUS',
            'TRUCK',
            'THREE_AXLE',
            'MULTI_AXLE',
            'HEAVY_MACHINERY'
          )),
          owner_name TEXT NOT NULL,
          owner_phone TEXT,
          vehicle_model TEXT,
          state_code TEXT,
          fastag_id TEXT UNIQUE,
          fastag_balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (fastag_balance_paise >= 0),
          low_balance_threshold_paise INTEGER,
          fastag_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (fastag_status IN ('ACTIVE', 'BLOCKED', 'INACTIVE', 'UNLINKED')),
          status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED', 'INACTIVE', 'EXEMPT')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      db.exec(`
        INSERT INTO vehicles_new (
          id, registration_number, vehicle_type, owner_name, owner_phone, vehicle_model, state_code,
          fastag_id, fastag_balance_paise, low_balance_threshold_paise, fastag_status, status, created_at, updated_at
        )
        SELECT
          id, registration_number, vehicle_type, owner_name, owner_phone, vehicle_model, state_code,
          fastag_id, fastag_balance_paise, low_balance_threshold_paise, fastag_status, status, created_at, updated_at
        FROM vehicles;
      `);
      db.exec('DROP TABLE vehicles;');
      db.exec('ALTER TABLE vehicles_new RENAME TO vehicles;');
      db.exec('CREATE INDEX IF NOT EXISTS idx_vehicles_reg ON vehicles(registration_number);');
      db.exec('CREATE INDEX IF NOT EXISTS idx_vehicles_type_status ON vehicles(vehicle_type, status);');
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Ensure audit_logs immutability triggers exist even on older DBs
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS prevent_audit_logs_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be modified');
    END;
  `);
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS prevent_audit_logs_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be deleted');
    END;
  `);
}

function getDb() {
  if (!dbInstance) {
    return initDb();
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}

function withTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error if transaction wasn't active
    }
    throw err;
  }
}

function createBackupFile(targetPath) {
  const db = getDb();
  if (currentDbPath === ':memory:') {
    throw new Error('Cannot backup in-memory database to file directly');
  }
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return targetPath;
}

module.exports = {
  initDb,
  getDb,
  closeDb,
  withTransaction,
  createBackupFile,
};
