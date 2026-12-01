# Data Dictionary — Toll Plaza Management System

**Author:** Aarya Raj (Techno Main Salt Lake)  
**Schema Source:** [backend/src/db/schema.sql](../backend/src/db/schema.sql) & [backend/src/db/database.js](../backend/src/db/database.js)  
**Timezone Convention:** SQLite stores UTC (`datetime('now')`); operational day boundaries, filters, and report groupings convert UTC timestamps to **IST (`+5 hours 30 minutes`)** via [backend/src/utils/dateTime.js](../backend/src/utils/dateTime.js).  
**Currency Convention:** All monetary values are stored in **integer paise** (`1 INR = 100 paise`).

---

## 1. `users`
Stores system operators, administrators, and accountants.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique user identifier |
| `username` | TEXT | NOT NULL, UNIQUE | Lowercase login identifier |
| `full_name` | TEXT | NOT NULL | Display name shown in receipts & audit logs |
| `email` | TEXT | NOT NULL, UNIQUE | User email address |
| `phone` | TEXT | NULLABLE | Contact number |
| `password_hash` | TEXT | NOT NULL | `bcryptjs` password hash |
| `role` | TEXT | NOT NULL, CHECK (`ADMIN`, `TOLL_OPERATOR`, `ACCOUNTANT`) | RBAC role |
| `plaza_code` | TEXT | NULLABLE | Assigned plaza code (falls back to `PLAZA_CODE` setting) |
| `must_change_password` | INTEGER | NOT NULL DEFAULT 0 CHECK (`0`, `1`) | Forces password rotation before accessing protected routes |
| `status` | TEXT | NOT NULL DEFAULT `'ACTIVE'` CHECK (`ACTIVE`, `INACTIVE`, `LOCKED`) | Account state |
| `failed_attempts` | INTEGER | NOT NULL DEFAULT 0 | Consecutive invalid password count |
| `locked_until` | TEXT | NULLABLE | UTC lockout expiry timestamp |
| `last_login_at` | TEXT | NULLABLE | Last successful login timestamp (UTC) |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Record creation time |
| `updated_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Last update time |

---

## 2. `toll_lanes`
Configures physical plaza booths and operator assignments.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique lane ID |
| `lane_number` | TEXT | NOT NULL, UNIQUE | Short booth code (e.g., `LANE-01`) |
| `lane_name` | TEXT | NOT NULL | Human-readable booth label |
| `lane_type` | TEXT | NOT NULL CHECK (`FASTAG`, `CASH`, `HYBRID`, `VIP`) | Supported collection mode classification |
| `direction` | TEXT | NOT NULL DEFAULT `'NORTHBOUND'` CHECK (`NORTHBOUND`, `SOUTHBOUND`, `EASTBOUND`, `WESTBOUND`) | Traffic flow direction |
| `status` | TEXT | NOT NULL DEFAULT `'OPEN'` CHECK (`OPEN`, `CLOSED`, `MAINTENANCE`) | Operational state enforced by toll service |
| `assigned_operator_id` | INTEGER | FK `users(id) ON DELETE SET NULL` | Operator authorized to collect tolls on this lane |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Creation time |
| `updated_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Last update time |

---

## 3. `vehicles`
Stores registered vehicles and simulated prepaid FASTag wallet state.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique vehicle ID |
| `registration_number` | TEXT | NOT NULL, UNIQUE | Normalized Indian reg plate (e.g., `WB02AB1234`) |
| `vehicle_type` | TEXT | NOT NULL CHECK (`CAR_JEEP_VAN`, `LCV`, `BUS`, `TRUCK`, `THREE_AXLE`, `MULTI_AXLE`, `HEAVY_MACHINERY`) | Tariff category |
| `owner_name` | TEXT | NOT NULL | Registered owner / driver name |
| `owner_phone` | TEXT | NULLABLE | Owner contact number |
| `vehicle_model` | TEXT | NULLABLE | Model description |
| `state_code` | TEXT | NULLABLE | Registration state prefix (e.g., `WB`) |
| `fastag_id` | TEXT | UNIQUE, NULLABLE | FASTag RFID tag identifier |
| `fastag_balance_paise` | INTEGER | NOT NULL DEFAULT 0 CHECK (`>= 0`) | Prepaid wallet balance in paise |
| `low_balance_threshold_paise` | INTEGER | NULLABLE | Per-vehicle alert threshold (falls back to `LOW_BALANCE_THRESHOLD_INR` setting) |
| `fastag_status` | TEXT | NOT NULL DEFAULT `'ACTIVE'` CHECK (`ACTIVE`, `BLOCKED`, `INACTIVE`, `UNLINKED`) | FASTag operational state |
| `status` | TEXT | NOT NULL DEFAULT `'ACTIVE'` CHECK (`ACTIVE`, `BLOCKED`, `INACTIVE`, `EXEMPT`) | Passage status (`INACTIVE` for pending registrations; `EXEMPT` grants zero-fee passage) |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Creation time |
| `updated_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Update time |

---

## 4. `toll_rates`
Stores effective-dated toll tariff schedules (`idx_unique_active_rate` enforces unique `(vehicle_type, journey_type, effective_date) WHERE is_active = 1`).

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Rate ID |
| `vehicle_type` | TEXT | NOT NULL CHECK (7 vehicle categories) | Target vehicle category |
| `journey_type` | TEXT | NOT NULL CHECK (`SINGLE`, `RETURN`, `MONTHLY_PASS`) | Journey option |
| `amount_paise` | INTEGER | NOT NULL CHECK (`>= 0`) | Fee in integer paise (API requires `> 0`) |
| `effective_date` | TEXT | NOT NULL | IST `YYYY-MM-DD` start date |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 CHECK (`0`, `1`) | Active flag; lookup chooses newest active rate with `effective_date <= todayIst` |
| `notes` | TEXT | NULLABLE | Tariff note |
| `created_by` | INTEGER | FK `users(id) ON DELETE SET NULL` | Admin who defined rate |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Creation time |
| `updated_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Update time |

---

## 5. `toll_transactions`
Immutable passage ledger recording settled and refunded toll receipts.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Transaction ID |
| `transaction_uid` | TEXT | NOT NULL, UNIQUE | System UID (`TX-...`) |
| `receipt_number` | TEXT | NOT NULL, UNIQUE | Printable receipt identifier (`RCP-...`) |
| `lane_id` | INTEGER | NOT NULL REFERENCES `toll_lanes(id)` | Lane where toll was collected |
| `vehicle_id` | INTEGER | REFERENCES `vehicles(id) ON DELETE SET NULL` | Linked registered vehicle (`NULL` for unregistered vehicles) |
| `rate_id` | INTEGER | REFERENCES `toll_rates(id) ON DELETE SET NULL` | Applied toll tariff record |
| `operator_id` | INTEGER | REFERENCES `users(id) ON DELETE SET NULL` | Collecting operator/admin user ID |
| `registration_number` | TEXT | NOT NULL | Vehicle plate captured at booth |
| `vehicle_type` | TEXT | NOT NULL | Vehicle category applied |
| `journey_type` | TEXT | NOT NULL CHECK (`SINGLE`, `RETURN`, `MONTHLY_PASS`) | Journey classification |
| `base_amount_paise` | INTEGER | NOT NULL CHECK (`>= 0`) | Tariff amount before adjustments |
| `discount_paise` | INTEGER | NOT NULL DEFAULT 0 CHECK (`>= 0`) | Discount applied |
| `final_amount_paise` | INTEGER | NOT NULL CHECK (`>= 0`) | Final billed toll amount |
| `cash_collected_paise` | INTEGER | NULLABLE CHECK (`IS NULL OR >= 0`) | Tendered cash for `CASH` payments |
| `change_due_paise` | INTEGER | NULLABLE CHECK (`IS NULL OR >= 0`) | Computed `cash_collected_paise - final_amount_paise` |
| `payment_mode` | TEXT | NOT NULL CHECK (`CASH`, `FASTAG`, `UPI`, `CARD`) | Settlement method |
| `payment_reference` | TEXT | NULLABLE | Gateway approval ref (`PGW-UPI-*`, `PGW-CARD-last4-*`) or FASTag ref |
| `payment_status` | TEXT | NOT NULL CHECK (`SUCCESS`, `FAILED`, `REFUNDED`) | Settlement status |
| `idempotency_key` | TEXT | UNIQUE, NULLABLE | Client deduplication token |
| `failure_reason` | TEXT | NULLABLE | Failure explanation if any |
| `is_simulated` | INTEGER | NOT NULL DEFAULT 0 CHECK (`0`, `1`) | Isolates simulated traffic from operational reports |
| `notes` | TEXT | NULLABLE | Operator/supervisor override note |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | UTC settlement timestamp |

---

## 6. `fastag_ledger`
Tracks every operational FASTag recharge, toll deduction, and refund reversal.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Entry ID |
| `vehicle_id` | INTEGER | NOT NULL REFERENCES `vehicles(id) ON DELETE CASCADE` | Target vehicle |
| `fastag_id` | TEXT | NOT NULL | FASTag ID snapshot |
| `entry_type` | TEXT | NOT NULL CHECK (`RECHARGE`, `DEDUCTION`, `REFUND`) | Ledger movement type |
| `amount_paise` | INTEGER | NOT NULL CHECK (`> 0`) | Movement magnitude |
| `balance_before_paise` | INTEGER | NOT NULL CHECK (`>= 0`) | Balance prior to entry |
| `balance_after_paise` | INTEGER | NOT NULL CHECK (`>= 0`) | Balance after entry |
| `reference_uid` | TEXT | NOT NULL | Transaction or recharge reference |
| `description` | TEXT | NULLABLE | Description |
| `created_by` | INTEGER | FK `users(id) ON DELETE SET NULL` | User triggering entry |
| `is_simulated` | INTEGER | NOT NULL DEFAULT 0 CHECK (`0`, `1`) | Simulation isolation flag |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Entry timestamp |

---

## 7. `refunds`
Records authorized refunds linked 1-to-1 with `toll_transactions`.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Refund ID |
| `transaction_id` | INTEGER | NOT NULL UNIQUE REFERENCES `toll_transactions(id)` | Original transaction refunded |
| `amount_paise` | INTEGER | NOT NULL CHECK (`> 0`) | Refunded amount |
| `reason` | TEXT | NOT NULL | Mandatory refund reason |
| `processed_by` | INTEGER | FK `users(id) ON DELETE SET NULL` | Admin/Accountant user ID |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Refund timestamp |

---

## 8. `alerts`
Stores operational anomalies and gateway failures broadcast via WebSocket.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Alert ID |
| `alert_type` | TEXT | NOT NULL CHECK (`BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE`, `LANE_STATUS`, `PAYMENT_FAILED`, `SYSTEM`) | Alert category |
| `severity` | TEXT | NOT NULL DEFAULT `'WARNING'` CHECK (`INFO`, `WARNING`, `CRITICAL`) | Urgency level |
| `registration_number` | TEXT | NULLABLE | Associated vehicle plate |
| `lane_id` | INTEGER | FK `toll_lanes(id) ON DELETE SET NULL` | Lane where alert occurred |
| `vehicle_id` | INTEGER | FK `vehicles(id) ON DELETE SET NULL` | Vehicle ID if registered |
| `message` | TEXT | NOT NULL | Operator-facing description |
| `is_read` | INTEGER | NOT NULL DEFAULT 0 CHECK (`0`, `1`) | Acknowledgement state |
| `is_simulated` | INTEGER | NOT NULL DEFAULT 0 CHECK (`0`, `1`) | Excluded from live unread badge & dashboard |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Alert timestamp |

---

## 9. `audit_logs`
Append-only security and compliance log protected by `prevent_audit_logs_update` and `prevent_audit_logs_delete` triggers.

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Log sequence ID |
| `user_id` | INTEGER | FK `users(id) ON DELETE SET NULL` | Acting user (`NULL` for `DRIVER_PUBLIC`) |
| `username` | TEXT | NULLABLE | Acting username snapshot |
| `action` | TEXT | NOT NULL | Action key (e.g., `TOLL_COLLECTED`, `DUPLICATE_OVERRIDE`, `FASTAG_RECHARGED`, `USER_UPDATED`) |
| `entity_type` | TEXT | NOT NULL | Entity domain (`AUTH`, `USER`, `VEHICLE`, `TOLL_RATE`, `TOLL_LANE`, `TOLL_TRANSACTION`, `SYSTEM`) |
| `entity_id` | TEXT | NULLABLE | Target record ID |
| `description` | TEXT | NOT NULL | Human-readable summary |
| `metadata` | TEXT | NULLABLE | Optional JSON payload |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | UTC log timestamp |

---

## 10. `system_settings`
Key-value plaza configuration store (`PLAZA_NAME`, `PLAZA_CODE`, `PLAZA_LOCATION`, `DUPLICATE_WINDOW_MINUTES`, `LOW_BALANCE_THRESHOLD_INR`).

| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `setting_key` | TEXT | PRIMARY KEY | Uppercase setting key |
| `setting_value` | TEXT | NOT NULL | String value |
| `description` | TEXT | NULLABLE | Explanation |
| `updated_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Last update timestamp |
