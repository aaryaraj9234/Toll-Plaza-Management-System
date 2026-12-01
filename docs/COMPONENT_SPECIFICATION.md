# Component / Object Specification

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 5 — Component/Object Specification (Web Edition)

---

## 1. Backend Modules (`backend/src/`)

### Core Infrastructure & Utilities
| Module | Responsibility | Key Exports / Contracts |
|---|---|---|
| `app.js` & `server.js` | Express app factory & HTTP+WS server; automatically serves `frontend/dist` with React Router fallback when `NODE_ENV=production` or `SERVE_STATIC=true` | `createApp()`, `startServer()` |
| `config/env.js` | Loads `.env`, manages persistent random `JWT_SECRET` via `JWT_SECRET_FILE` in production, defaults `SEED_DEMO_DATA` to `false` in production | `config` (`port`, `nodeEnv`, `logDir`, `jwtSecret`, `dbPath`, `seedDemoData`, `lowFastagThresholdPaise`) |
| `config/logger.js` | Structured JSON/console logger with configurable `LOG_DIR`, `try/catch` mkdir console fallback, and 2 MB size-based file rotation (`app.log` -> `app.log.1`) | `info()`, `warn()`, `error()`, `debug()` |
| `db/database.js` | Initializes `node:sqlite`, executes `schema.sql`, runs safe idempotent column & CHECK-constraint migrations (`CARD`, `PAYMENT_FAILED`, `EXEMPT`), installs immutable `audit_logs` triggers, executes `VACUUM INTO` backups | `initDb()`, `getDb()`, `closeDb()`, `withTransaction(fn)`, `createBackupFile(targetPath)` |
| `db/seed.js` | Idempotent bootstrap of admin, optional demo users/lanes/vehicles/rates, and initial IST historical sample data | `seedDatabase(db)` |
| `utils/validators.js` | Indian vehicle reg validation, password strength, positive integer paise conversion, enum guards (`PAYMENT_MODES` includes `CARD`; `VEHICLE_STATUSES` includes `EXEMPT`), date range check | `validateRegNumber()`, `normalizeRegNumber()`, `validatePasswordStrength()`, `toPaise()`, `paiseToInr()`, `validateDateRange()`, `assertEnum()` |
| `utils/dateTime.js` | Consistent India Standard Time (`UTC+5:30`) SQL expressions & timestamp formatting | `IST_NOW_SQL`, `IST_TODAY_SQL`, `istDateExpr(col)`, `getTodayIstDate()`, `formatIstTimestamp()` |
| `utils/websocket.js` | Authenticated `/ws` server verifying JWT via `?token=` or first `{ type: 'AUTH', token }` frame within 3s; drops unauthenticated clients (`4001`) | `initWebSocket()`, `broadcastEvent()`, `verifyWsToken()`, `closeWebSocket()` |
| `utils/audit.js` | Inserts append-only records into `audit_logs` | `recordAudit()` |
| `middleware/auth.js` | JWT verification, user status verification, `PASSWORD_CHANGE_REQUIRED` enforcement except `/api/auth/{me,change-password,logout}`, RBAC guard | `authenticate`, `authorize(...roles)` |
| `middleware/rateLimiter.js` | Sliding-window in-memory rate limiter for `/api/auth/login` and `/api/public/register-vehicle` | `loginRateLimiter(maxAttempts, windowMs)` |

### Business Services & Routes
| Service / Route | Responsibility | Key Interfaces / Endpoints |
|---|---|---|
| `services/authService.js` (`authRoutes.js`) | Login with `bcryptjs`, lockout after failed attempts, `mustChangePassword` flag, password rotation | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` |
| `services/userService.js` (`userRoutes.js`) | Paginated user CRUD (`ADMIN` only on GET/POST/PUT), `plazaCode` assignment, last-active-ADMIN protection (`LAST_ADMIN_PROTECTED`) | `GET /api/users`, `POST /api/users`, `PUT /api/users/:id` |
| `services/vehicleService.js` (`vehicleRoutes.js`, `publicRoutes.js`) | Paginated vehicle list, search & category/status filters (`ACTIVE`, `BLOCKED`, `EXEMPT`, `INACTIVE`), lookup by reg/FASTag, public `/register-vehicle` queue (`DRV-REG-*`), admin approval/rejection, admin-only recharge + ledger | `POST /api/public/register-vehicle`, `GET/POST /api/vehicles`, `PUT/DELETE /api/vehicles/:id`, `POST /api/vehicles/:id/recharge`, `/approve`, `/reject` |
| `services/rateService.js` (`rateRoutes.js`) | Effective-dated tariff lookup (`effective_date <= todayIst`), lifecycle status (`SCHEDULED` / `ACTIVE` / `EXPIRED`), zero-rate & last-active-rate guards | `GET /api/rates`, `POST /api/rates`, `PUT /api/rates/:id`, `getActiveRate()` |
| `services/laneService.js` (`laneRoutes.js`) | Lane CRUD, `OPEN`/`CLOSED`/`MAINTENANCE` transitions, operator assignment | `GET /api/lanes`, `POST /api/lanes`, `PUT /api/lanes/:id` |
| `services/paymentGatewayService.js` | Simulated Bank/Payment Gateway for `UPI` and `CARD`, UPI syntax check, PCI-safe last-4-digit card extraction, deterministic decline/timeout hooks | `requestPayment()`, `extractCardLast4()`, `validateUpiId()` |
| `services/tollService.js` (`tollRoutes.js`) | **Core Toll Engine:** Lane OPEN + operator assignment check, blocked/inactive/exempt checks (`EXEMPT` = zero fee + `EXEMPT-PASS`), unregistered vehicle rules (`CASH`/`UPI`/`CARD`, manual type), cash collected & change due math, gateway request, atomic FASTag debit, 5-min duplicate warning + supervisor (`ADMIN`/`ACCOUNTANT`) password verification + `DUPLICATE_OVERRIDE` audit, refund reversal | `GET /api/transactions`, `POST /api/transactions/preview`, `POST /api/transactions`, `GET /api/transactions/:id`, `POST /api/transactions/:id/refund` |
| `services/alertService.js` (`alertRoutes.js`) | Creates/filters alerts (`BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE`, `PAYMENT_FAILED`, `LANE_STATUS`, `SYSTEM`), excludes simulated alerts from unread badge counts | `GET /api/alerts`, `PATCH /api/alerts/read-all`, `PATCH /api/alerts/:id/read` |
| `services/reportService.js` (`reportRoutes.js`) | IST KPIs & revenue splits across `CASH`, `FASTAG`, `UPI`, `CARD`; forces `TOLL_OPERATOR` queries to own `operatorId`; provides shift report & IST CSV export | `GET /api/reports/dashboard`, `GET /api/reports/shift`, `GET /api/reports/summary`, `GET /api/reports/export/csv` |
| `services/simulationService.js` (`simulationRoutes.js`) | Live simulated vehicle traffic without mutating real `vehicles.fastag_balance_paise` or real `fastag_ledger`; `resetSimulationData()` cleanly isolates & clears `is_simulated = 1` records | `GET /api/simulation/status`, `POST /api/simulation/{start,pause,resume,stop,trigger,reset}` |
| `routes/systemRoutes.js` | Settings management, paginated & date/action-filtered `audit_logs`, `VACUUM INTO` backup download, demo ANPR filename analyzer | `GET/PUT /api/system/settings`, `GET /api/system/audit-logs`, `GET /api/system/backup`, `POST /api/system/anpr/analyze` |

---

## 2. Frontend Modules (`frontend/src/`)

- **Core Contexts, Styling & Routing (`App.jsx`, `styles/index.css`, `context/`, `constants/`):**
  - `AuthContext.jsx`: Session restore, login, forced password change modal (`ForcePasswordChangeScreen` in `App.jsx`), logout.
  - `WebSocketContext.jsx`: Connects using JWT query parameter on `/ws` when authenticated; pushes live toast notifications (`ALERT_CREATED`).
  - `ThemeContext.jsx`: Persistent dark/light mode toggling.
  - `styles/index.css`: Tailwind base layers plus `@media print` isolation rules (`body:has(#printable-receipt)`) so printing a receipt outputs only `#printable-receipt` cleanly without sidebar, top bar, or modal backdrop.
  - `constants/navigation.js`: Shared `APP_NAV_ITEMS` & `getVisibleNavItems(role)` role filter consumed by `AppLayout.jsx` and verified in unit tests.
- **Pages (`pages/`):**
  - `LoginPage.jsx` (click-to-fill demo cards gated behind `import.meta.env.DEV`, password visibility toggle, SRS v2.0 & SPMP v1.0 footer, link to driver self-registration), `DriverRegisterPage.jsx` (public `/register-vehicle` saving directly to backend).
  - `DashboardPage.jsx` (role-aware Global Plaza Overview vs Operator "My Shift" dashboard), `TollCollectionPage.jsx` (operator-first two-column desktop layout keeping lookup, toll calculation, payment mode buttons, and "Collect & Print Receipt" above the fold).
  - `VehiclesPage.jsx` (paginated table with `overflow-x-auto`, `ACTIVE`/`BLOCKED`/`EXEMPT`/`INACTIVE` statuses, pending self-registration approve/reject, Admin-only FASTag recharge/initial balance, vehicle detail modal with ledger + recent transactions).
  - `TollRatesPage.jsx` (`SCHEDULED` / `ACTIVE` / `EXPIRED` badges & effective date picker), `LanesPage.jsx`, `TransactionsPage.jsx`, `AlertsPage.jsx`.
  - `ReportsPage.jsx` (`overflow-x-auto` responsive report tables, Operator "My Shift Report" printable mode vs full Admin/Accountant analytics & IST CSV export), `LiveSimulationPage.jsx`, `AnprRfidPage.jsx` (explicit manual confirmation of vehicle type & payment mode).
  - `UsersPage.jsx` (paginated with `plazaCode`), `AuditLogsPage.jsx` (paginated + action & IST date filters), `SettingsPage.jsx`.
- **Shared Components (`components/`):** `AppLayout.jsx` (responsive slide-over hamburger drawer `< lg`), `Modal.jsx`, `ReceiptModal.jsx` (browser `window.print()`), `StatCard.jsx`, `StatusBadge.jsx` (unified emerald/amber/rose/sky palette).

---

## 3. Root Runner & Backup Scripts (`scripts/`)

- `scripts/run-dev.js`: Runs `backend` (`node --watch src/server.js`) and `frontend` (`vite --port 5173`) concurrently for local web development.
- `scripts/run-prod.js`: Starts Express in `production` mode serving built `frontend/dist` static files + React Router fallback alongside `/api/*` and `/ws`.
- `scripts/start-dev.ps1`: Launches separate PowerShell windows for backend and Vite frontend web servers.
- `scripts/backup-db.ps1`: Executes consistent SQLite `VACUUM INTO` backups safely with `node:sqlite`.
