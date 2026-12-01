PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT')),
    plaza_code TEXT,
    must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'LOCKED')),
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS toll_lanes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lane_number TEXT NOT NULL UNIQUE,
    lane_name TEXT NOT NULL,
    lane_type TEXT NOT NULL CHECK (lane_type IN ('FASTAG', 'CASH', 'HYBRID', 'VIP')),
    direction TEXT NOT NULL DEFAULT 'NORTHBOUND' CHECK (direction IN ('NORTHBOUND', 'SOUTHBOUND', 'EASTBOUND', 'WESTBOUND')),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'MAINTENANCE')),
    assigned_operator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vehicles (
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

CREATE TABLE IF NOT EXISTS toll_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_type TEXT NOT NULL CHECK (vehicle_type IN (
        'CAR_JEEP_VAN',
        'LCV',
        'BUS',
        'TRUCK',
        'THREE_AXLE',
        'MULTI_AXLE',
        'HEAVY_MACHINERY'
    )),
    journey_type TEXT NOT NULL CHECK (journey_type IN ('SINGLE', 'RETURN', 'MONTHLY_PASS')),
    amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
    effective_date TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    notes TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_rate
    ON toll_rates(vehicle_type, journey_type, effective_date)
    WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS toll_transactions (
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

CREATE TABLE IF NOT EXISTS fastag_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    fastag_id TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('RECHARGE', 'DEDUCTION', 'REFUND')),
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    balance_before_paise INTEGER NOT NULL CHECK (balance_before_paise >= 0),
    balance_after_paise INTEGER NOT NULL CHECK (balance_after_paise >= 0),
    reference_uid TEXT NOT NULL,
    description TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_simulated INTEGER NOT NULL DEFAULT 0 CHECK (is_simulated IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id INTEGER NOT NULL UNIQUE REFERENCES toll_transactions(id),
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    reason TEXT NOT NULL,
    processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS alerts (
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

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    description TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    description TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vehicles_reg ON vehicles(registration_number);
CREATE INDEX IF NOT EXISTS idx_vehicles_type_status ON vehicles(vehicle_type, status);
CREATE INDEX IF NOT EXISTS idx_tx_reg_created ON toll_transactions(registration_number, created_at);
CREATE INDEX IF NOT EXISTS idx_tx_lane_created ON toll_transactions(lane_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tx_status_sim_created ON toll_transactions(payment_status, is_simulated, created_at);
CREATE INDEX IF NOT EXISTS idx_alerts_read_created ON alerts(is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_vehicle_created ON fastag_ledger(vehicle_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TRIGGER IF NOT EXISTS prevent_audit_logs_update
BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be modified');
END;

CREATE TRIGGER IF NOT EXISTS prevent_audit_logs_delete
BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be deleted');
END;
