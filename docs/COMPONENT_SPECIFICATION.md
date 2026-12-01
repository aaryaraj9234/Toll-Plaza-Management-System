# Component / Object Specification

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 5 — Component/Object Specification  

---

## 1. Backend Components (`backend/src/`)

| Component | Responsibility | Key Interfaces |
|---|---|---|
| `db/database.js` | SQLite initialization, schema execution, atomic `withTransaction(fn)` wrapper, backup export | `getDb()`, `initDb()`, `withTransaction(fn)`, `exportDatabaseBuffer()` |
| `db/seed.js` | Idempotent bootstrap of default Admin, Operator, Accountant, sample lanes, rates, vehicles, and demo transactions | `seedDatabase(db)` |
| `utils/validators.js` | Indian vehicle registration regex validation, password strength, positive integer paise conversion, journey/payment enums | `validateRegNumber()`, `toPaise()`, `formatINR()`, `validatePasswordStrength()` |
| `services/authService.js` | Login verification with `bcryptjs`, failed login lockout, JWT issue, profile & password change | `login()`, `changePassword()`, `getProfile()` |
| `services/userService.js` | CRUD for users (`ADMIN`, `TOLL_OPERATOR`, `ACCOUNTANT`), activation/deactivation | `listUsers()`, `createUser()`, `updateUser()`, `toggleUserStatus()` |
| `services/vehicleService.js` | Vehicle registration, update, soft-delete/block, FASTag recharge, ledger history, search & filter | `listVehicles()`, `createVehicle()`, `updateVehicle()`, `rechargeFastag()`, `getVehicleLedger()` |
| `services/rateService.js` | Toll rate CRUD, prevents duplicate active `(vehicle_type, journey_type)` rates, historical lookup | `listRates()`, `createRate()`, `updateRate()`, `getActiveRate()` |
| `services/laneService.js` | Lane CRUD, open/close/maintenance transitions, operator assignment, live lane metrics | `listLanes()`, `createLane()`, `updateLaneStatus()`, `assignOperator()` |
| `services/tollService.js` | **Core Toll Engine:** Validates lane OPEN, checks blocked vehicle, checks 5-minute duplicate charge rule, validates & deducts FASTag atomically, creates transaction + receipt, processes refunds | `processToll()`, `getTransactionById()`, `listTransactions()`, `refundTransaction()` |
| `services/alertService.js` | Creates & manages `BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE` alerts | `createAlert()`, `listAlerts()`, `markAlertRead()`, `markAllRead()` |
| `services/reportService.js` | SQLite aggregations for Dashboard KPIs, Daily/Vehicle-Type/Lane-wise/Operator reports, CSV export | `getDashboardStats()`, `getCollectionReport()`, `exportTransactionsCsv()` |
| `services/simulationService.js` | Controlled live vehicle arrival & FASTag/Cash/UPI simulation engine with start/pause/resume/stop/reset (isolates `is_simulated = 1` records) | `start()`, `pause()`, `resume()`, `stop()`, `resetSimulatedData()`, `triggerManualArrival()` |

---

## 2. Frontend Components (`frontend/src/`)

- **Layouts & Shared UI (`components/`):** `AppLayout` (collapsible sidebar + top bar with alert badge & theme switcher), `StatCard`, `StatusBadge`, `DataTable`, `ReceiptModal` (printable receipt view), `ConfirmModal`.
- **Pages (`pages/`):**
  - `LoginPage`: Role-based sign-in with quick demo credential helpers.
  - `DashboardPage`: Live KPI cards, revenue/vehicle-type/lane charts (Recharts), active lanes, recent transactions & alerts.
  - `TollCollectionPage`: Operator booth interface — lane selector, vehicle lookup, auto toll calculation, Cash/FASTag/UPI checkout, barrier open indicator, instant receipt modal.
  - `VehiclesPage`: Search/filter vehicles, add/edit/block vehicles, FASTag wallet recharge & ledger drawer.
  - `TollRatesPage`: Manage Single & Return journey rates per vehicle category.
  - `LanesPage`: Monitor & toggle lane status (`OPEN`, `CLOSED`, `MAINTENANCE`) and assign operators.
  - `TransactionsPage`: Searchable/filterable history, receipt viewer, admin refund modal.
  - `AlertsPage`: Dedicated alert center for Blocked Vehicles, Insufficient Balance, and 5-Min Duplicate warnings.
  - `ReportsPage`: Collection, Vehicle-Type, Lane-wise, and Operator reports with CSV export and print view.
  - `LiveSimulationPage`: Interactive toll plaza simulation with vehicle queue, barrier animations, and safe simulation reset.
  - `AnprRfidPage`: Simulated RFID tag scanner & ANPR plate image upload with manual correction fallback.
  - `UsersPage`, `AuditLogsPage`, `SettingsPage`: Admin user management, system audit trail, and SQLite backup/settings.

---

## 3. Electron Desktop Shell (`electron/`)

- `main.js`: Spawns/mounts Express backend inside Electron, opens main window after health check passes, registers `ipcMain` handlers for native receipt printing and saving SQLite database backups.
- `preload.js`: Exposes `window.electronAPI` safely (`contextIsolation: true`, `nodeIntegration: false`).
