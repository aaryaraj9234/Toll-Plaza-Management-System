# Toll Plaza Management System (Web Edition)

**Author:** Aarya Raj (Techno Main Salt Lake)  
**Version:** 1.0.0  
**Methodology:** V-Model (per SRS v2.0 & SPMP v1.0)  
**Stack:** React 18 + Vite + Tailwind CSS + Node.js 22 (`node:sqlite`, `node:test`) + Express.js + WebSocket

---

## 1. Overview

A full-stack, SQLite-backed browser-based web application designed to manage highway toll plaza operations strictly according to **SRS v2.0** and **SPMP v1.0 (V-Model)**:

- **Authentication, Security & RBAC (FR-1):** `bcryptjs` hashing, JWT auth, persistent random production `JWT_SECRET`, forced first-login bootstrap password change support, authenticated WebSocket `/ws`, account lockout, rate limiting, and role-based access across four system actors:
  - **Administrator (`ADMIN`):** Full access — users & roles, plaza settings & SQLite backups, effective-dated toll rates, lane assignments, vehicle approvals/recharges, alerts, reports, and immutable audit logs.
  - **Toll Operator (`TOLL_OPERATOR`):** Booth operations — toll collection (`CASH`, `FASTAG`, `UPI`, `CARD`), assigned lane status control, vehicle lookup/registration, live alerts, simulation/ANPR demo, and private **My Shift** reports.
  - **Accountant (`ACCOUNTANT`):** Financial oversight — read-only access to **Dashboard**, **Vehicles**, **Toll Rates**, **Transactions**, **Reports & Export**, and **Audit Logs**, plus authorized refund execution and duplicate-charge supervisor approval. No access to User Management (`GET/POST/PUT /api/users`), Toll Rate edits, or Lane controls.
  - **Vehicle Driver (Public Self-Service):** Submits vehicle & FASTag details via `/register-vehicle` (`INACTIVE` pending Admin approval) without signing in.
- **Vehicle & FASTag Management + Search/Filtering (FR-2, FR-9):** Fast search by registration number / FASTag ID, vehicle type & status filters (`ACTIVE`, `BLOCKED`, `EXEMPT`, `INACTIVE`), duplicate prevention, public Driver Self-Registration route (`/register-vehicle` returning `DRV-REG-*` pending admin approval/rejection), prepaid FASTag wallet with Admin-only recharge and atomic ledger.
- **Effective-Dated Toll Rates (FR-5):** Single Journey, Return Journey, and Monthly Pass fares stored in **integer paise** (`1 INR = 100 paise`) with future-dated scheduling (`SCHEDULED` / `ACTIVE` / `EXPIRED`), zero-rate rejection, and last-active-rate protection.
- **Toll Collection, Multi-Mode Payments & Lane Control (FR-3, FR-4, FR-10):** Two-column operator-first booth terminal with `OPEN`-lane & operator assignment enforcement, `CASH` (`cash_collected_paise` & live change due), `FASTAG`, `UPI`, and `CARD` (PCI-safe last-4-only) settlement through a simulated local payment gateway, zero-fee passage for `EXEMPT` vehicles, supervisor-verified 5-minute duplicate override (`ADMIN`/`ACCOUNTANT` credentials + `DUPLICATE_OVERRIDE` audit log), barrier simulation, and web-safe printable digital receipts (`@media print`).
- **Transaction History & Real-Time Alerts (FR-6, FR-7):** Filterable transaction history (date range, lane, registration/receipt, payment mode) and real-time `BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE`, and `PAYMENT_FAILED` WebSocket + toast alerts.
- **IST Reporting & Operator Shift Reports (FR-8):** All operational dates, filters, and CSV timestamps use **IST (`UTC+5:30`)**. Operators see private **My Shift** analytics and printable shift reports; Admins/Accountants see full plaza analytics net of refunds.
- **Live Simulation, Append-Only Audits & Backups:** Isolated traffic simulation (`is_simulated = 1`, zero impact on real FASTag balances), trigger-protected append-only `audit_logs`, rotating logs (`LOG_DIR`), and consistent SQLite `VACUUM INTO` backups.
- **SPMP & SRS Deliverables (`docs/`):**
  - [Analysis & UML / DFD Diagrams](docs/ANALYSIS_AND_UML.md)
  - [Architecture & ER Diagram](docs/ARCHITECTURE_SPECIFICATION.md)
  - [Data Dictionary](docs/DATA_DICTIONARY.md)
  - [Component Specification](docs/COMPONENT_SPECIFICATION.md)
  - [V-Model Test Plan](docs/TEST_PLAN.md)
  - [SRS Traceability Matrix](docs/SRS_TRACEABILITY.md)
  - [Change Request Log](docs/CHANGE_REQUESTS.md)
  - [SRS Update Notes](docs/SRS_UPDATE_NOTES.md) & [SPMP Update Notes](docs/SPMP_UPDATE_NOTES.md)

---

## 2. Project Structure

```text
Toll Plaza Management System/
├── backend/          # Node.js 22 + Express REST API, WebSocket, node:sqlite schema & tests
├── frontend/         # React 18 + Vite + Tailwind CSS + Recharts responsive web UI & unit tests
├── docs/             # SPMP & SRS deliverables (UML, DFD, Architecture, Data Dictionary, Traceability)
├── scripts/          # Concurrency, production web server, PowerShell dev & VACUUM INTO backup helpers
├── .env.example      # Environment configuration template
└── package.json      # Root web application scripts
```

---

## 3. Running as a Web Application

> Note: On Windows systems where PowerShell script execution policy restricts `.ps1`, invoke `npm.cmd` directly or run helper scripts with `-ExecutionPolicy Bypass`.

### Prerequisites
- **Node.js 22 LTS** (built-in `node:sqlite` & `node:test`)

### 1. Install Dependencies
```powershell
npm.cmd run install:all
```

### 2. Run in Development Mode (Backend + Vite Frontend Concurrently)
```powershell
npm.cmd run dev
```
Or open two separate terminals via PowerShell helper:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
```
- **Web App UI (Vite Dev Server):** `http://localhost:5173`
- **Backend REST API & WebSocket:** `http://127.0.0.1:5000`

### 3. Build & Run in Production Mode (Single Express Server Serving Built SPA)
```powershell
npm.cmd run build
npm.cmd start
```
Open `http://127.0.0.1:5000` in any modern browser. Express serves `frontend/dist` with React Router `index.html` fallback alongside `/api/*` and `/ws`.

### 4. Deploying Directly on GitHub Pages (Zero External Server Needed)
A pre-configured workflow ([deploy.yml](.github/workflows/deploy.yml)) builds the frontend in interactive static mode (`VITE_STATIC_MODE=true`, `HashRouter`, `BroadcastChannel`, and `localStorage`-backed [localBackend.js](frontend/src/services/localBackend.js)) and deploys `frontend/dist` to:
`https://aaryaraj9234.github.io/Toll-Plaza-Management-System/`

To build the static GitHub Pages bundle locally:
```powershell
npm.cmd run build
```
*(Production `vite build` defaults to `VITE_STATIC_MODE=true` and `base: '/Toll-Plaza-Management-System/'`. Pass `VITE_STATIC_MODE=false VITE_BASE_PATH=/` if building specifically for the local Express server.)*
On GitHub, open **Settings -> Pages -> Build and deployment -> Source** and select **GitHub Actions** once; every push to `main` automatically deploys the updated site.

---

## 4. Development Seed Credentials

> In development (`NODE_ENV !== 'production'`), demo credentials are seeded automatically (`SEED_DEMO_DATA=true`). In production builds, demo seed data is disabled by default (`SEED_DEMO_DATA=false`) and bootstrap admin login enforces password rotation.

| Role | Username | Password |
|---|---|---|
| **Administrator** | `admin` | `Admin@12345` |
| **Toll Operator** | `operator1` | `Operator@123` |
| **Accountant** | `accountant1` | `Account@123` |

*Sample Vehicles for Quick Demo:*
- `WB02AB1234` — Active Car with FASTag (`₹1,250.00` balance)
- `DL01EF2345` — Active Car with Low FASTag balance (`₹50.00` -> triggers `INSUFFICIENT_BALANCE` alert)
- `WB10JK9999` — Blocked Truck (triggers `BLOCKED_VEHICLE` Critical Alert)

---

## 5. Automated V-Model Tests

```powershell
npm.cmd test
# Or individually:
npm.cmd --prefix backend test
npm.cmd --prefix frontend test
npm.cmd run build
```

---

## 6. Database Backup & Restoration

- **In-App Backup (Admin):** Go to **System Settings -> Backup SQLite DB (.db)** (`GET /api/system/backup`) to download a consistent snapshot created via `VACUUM INTO`.
- **PowerShell Script (`VACUUM INTO` consistent WAL snapshot):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\backup-db.ps1
  ```
- **Restore:** Stop the Node.js server, replace `backend/data/toll_plaza.db` (or configured `DB_PATH`) with your backup `.db` file, and restart.

---

## 7. Simulated / Prototype Boundaries (Per SRS)
- **Payment Gateway & FASTag Banking:** UPI, Card (`PGW-CARD-last4-*` with deterministic `0000` decline / `9999` timeout hooks), and prepaid FASTag ledgers are simulated locally in SQLite without live NPCI/bank network calls.
- **RFID & ANPR Hardware:** Physical RFID readers and ANPR cameras are simulated with software workflows and explicit manual vehicle confirmation.
