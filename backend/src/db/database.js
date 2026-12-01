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

function runMigrations(db) {
  if (!hasColumn(db, 'toll_transactions', 'cash_collected_paise')) {
    db.exec('ALTER TABLE toll_transactions ADD COLUMN cash_collected_paise INTEGER;');
  }
  if (!hasColumn(db, 'toll_transactions', 'change_due_paise')) {
    db.exec('ALTER TABLE toll_transactions ADD COLUMN change_due_paise INTEGER;');
  }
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
