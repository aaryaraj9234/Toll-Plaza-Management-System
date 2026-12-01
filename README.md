# Toll Plaza Management System (Desktop Edition)

**Author:** Aarya Raj (Techno Main Salt Lake)  
**Version:** 1.0.0  
**Methodology:** V-Model (per SPMP v0.1 & SRS v1.0)  
**Stack:** React 18 + Vite + Tailwind CSS + Electron + Node.js 22 (`node:sqlite`, `node:test`) + Express.js

---

## 1. Overview

A full-stack, SQLite-backed Windows desktop application designed to manage highway toll plaza operations strictly according to **SRS v1.0** and **SPMP (V-Model)**:

- **Authentication, Security & RBAC:** `bcryptjs` hashing, JWT auth, persistent random production `JWT_SECRET`, forced first-login bootstrap password change support, authenticated WebSocket `/ws`, account lockout, rate limiting, and role-based access (`ADMIN`, `TOLL_OPERATOR`, `ACCOUNTANT`) with last-active-admin protection and plaza codes.
- **Vehicle Registry & Driver Self-Service:** Indian plate normalization/validation, duplicate prevention, public Driver Self-Registration route (`/register-vehicle` returning `DRV-REG-*` pending admin approval/rejection), prepaid FASTag wallet with Admin-only recharge and atomic ledger.
- **Effective-Dated Toll Rates:** Single Journey, Return Journey, and Monthly Pass fares stored in **integer paise** (`1 INR = 100 paise`) with future-dated scheduling (`SCHEDULED` / `ACTIVE` / `EXPIRED`), zero-rate rejection, and last-active-rate protection.
- **Toll Collection Terminal:** Assigned-lane (`OPEN` + operator assignment) enforcement, `CASH` (cash collected & live change due), `FASTAG`, `UPI`, and `CARD` (PCI-safe last-4-only) settlement through a simulated local payment gateway, supervisor-verified 5-minute duplicate override (`ADMIN`/`ACCOUNTANT` credentials + `DUPLICATE_OVERRIDE` audit log), strict unregistered-vehicle handling, barrier simulation, and printable digital receipts.
- **Real-Time Alerts Center:** `BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE` (driven by `LOW_BALANCE_THRESHOLD_INR`), and `PAYMENT_FAILED`, pushed over authenticated WebSockets excluding simulated noise.
- **IST Reporting & Operator Shift Reports:** All operational dates, filters, and CSV timestamps use **IST (`UTC+5:30`)**. Operators see private **My Shift** analytics and printable shift reports; Admins/Accountants see full plaza analytics net of refunds.
- **Live Simulation, Append-Only Audits & Backups:** Isolated traffic simulation (`is_simulated = 1`, zero impact on real FASTag balances), trigger-protected append-only `audit_logs`, rotating logs (`LOG_DIR`), and consistent SQLite `VACUUM INTO` backups.
- **SPMP Deliverables (`docs/`):**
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
├── frontend/         # React 18 + Vite + Tailwind CSS + Recharts UI & unit tests
├── electron/         # Electron desktop shell + Windows NSIS installer config
├── docs/             # SPMP & SRS deliverables (UML, DFD, Architecture, Data Dictionary, Traceability)
├── scripts/          # PowerShell dev & VACUUM INTO backup scripts
├── .env.example      # Environment configuration template
└── package.json      # Root convenience scripts
```

---

## 3. Running on Windows (PowerShell)

> Note: On Windows systems where execution policy restricts `.ps1`, invoke `npm.cmd` directly or run helper scripts with `-ExecutionPolicy Bypass`.

### Prerequisites
- **Node.js 22 LTS** (built-in `node:sqlite` & `node:test`)

### 1. Install Dependencies
```powershell
npm.cmd run install:all
```

### 2. Run Backend & Frontend in Development Mode
Terminal 1 (Backend API + SQLite + `/ws` on `http://127.0.0.1:5000`):
```powershell
npm.cmd --prefix backend run dev
```

Terminal 2 (React Frontend on `http://localhost:5173`):
```powershell
npm.cmd --prefix frontend run dev
```

### 3. Launch Desktop App via Electron
```powershell
npm.cmd --prefix frontend run build
npm.cmd --prefix electron start
```

### 4. Package Windows Installer (`.exe`)
```powershell
npm.cmd run package:win
```
Installer output is generated in `release/`.

---

## 4. Development Seed Credentials

> In development (`NODE_ENV !== 'production'`), demo credentials are seeded automatically (`SEED_DEMO_DATA=true`). In packaged production builds, demo seed data is disabled by default (`SEED_DEMO_DATA=false`) and bootstrap admin login enforces password rotation.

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
npm.cmd --prefix backend test
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

---

## 6. Database Backup & Restoration

- **In-App Backup (Admin):** Go to **System Settings -> Backup SQLite DB (.db)** (`GET /api/system/backup`) to download a consistent snapshot created via `VACUUM INTO`.
- **PowerShell Script (`VACUUM INTO` consistent WAL snapshot):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\backup-db.ps1
  ```
- **Restore:** Stop the application, replace the `.db` file (either `backend/data/toll_plaza.db` in dev or `%APPDATA%\Toll Plaza Management System\toll_plaza.db` when packaged), and restart.

---

## 7. Simulated / Prototype Boundaries (Per SRS)
- **Payment Gateway & FASTag Banking:** UPI, Card (`PGW-CARD-last4-*` with deterministic `0000` decline / `9999` timeout hooks), and prepaid FASTag ledgers are simulated locally in SQLite without live NPCI/bank network calls.
- **RFID & ANPR Hardware:** Physical RFID readers and ANPR cameras are simulated with software workflows and explicit manual vehicle confirmation.
