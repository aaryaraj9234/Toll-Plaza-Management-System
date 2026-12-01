# Toll Plaza Management System (Desktop Edition)

**Author:** Aarya Raj (Techno Main Salt Lake)  
**Version:** 1.0.0  
**Methodology:** V-Model (per SPMP v0.1 & SRS v1.0)  
**Stack:** React 18 + Vite + Tailwind CSS + Electron + Node.js + Express.js + SQLite

---

## 1. Overview

A complete, database-backed desktop application designed to manage highway toll plaza operations from one place, built strictly according to the **Software Requirements Specification (SRS)** and **Software Project Management Plan (SPMP)**:

- **User Management & RBAC:** Secure `bcryptjs` password hashing, JWT authentication, account lockout after configurable failed attempts, and role-based access (`ADMIN`, `TOLL_OPERATOR`, `ACCOUNTANT`).
- **Vehicle & FASTag Registry:** Indian vehicle registration validation, duplicate prevention, vehicle category & status (`ACTIVE`, `BLOCKED`, `INACTIVE`), simulated prepaid FASTag wallet balance, atomic recharge & deduction ledger.
- **Dynamic Toll Rate Engine:** Single Journey, Return Journey, and Monthly Pass rates stored in integer paise (`1 INR = 100 paise`) with duplicate active-rate protection and historical transaction preservation.
- **Toll Collection Terminal:** Lane selection (`OPEN` enforcement), instant vehicle lookup, automatic tariff calculation, Cash / FASTag / UPI checkout, idempotency protection, barrier-open simulation, and printable digital receipts.
- **Real-Time Alerts Center (SRS 3.2.6):**
  1. `BLOCKED_VEHICLE` — Critical alert & passage denial when a blocked vehicle arrives.
  2. `INSUFFICIENT_BALANCE` — Warning alert without balance deduction if FASTag balance is insufficient.
  3. `DUPLICATE_TRANSACTION` — Warning alert when the same vehicle is charged more than once within **5 minutes**.
  4. `LOW_BALANCE` — Info alert when FASTag wallet drops below threshold.
- **Reports & Analytics:** Live Recharts dashboard, collection/vehicle-type/lane/operator reports net of refunds, CSV export, and printable reports.
- **Live Simulation & ANPR/RFID Demo:** Interactive traffic simulator (start/pause/resume/stop/reset with `is_simulated = 1` isolation), simulated RFID scanner, and ANPR image upload with explicit manual fallback.
- **SPMP Deliverables (`docs/`):**
  - [Analysis & UML Diagrams](docs/ANALYSIS_AND_UML.md)
  - [Architecture & ER Diagram](docs/ARCHITECTURE_SPECIFICATION.md)
  - [Component Specification](docs/COMPONENT_SPECIFICATION.md)
  - [V-Model Test Plan](docs/TEST_PLAN.md)

---

## 2. Project Structure

```text
Toll Plaza Management System/
├── backend/          # Node.js + Express REST API, WebSocket, SQLite schema & tests
├── frontend/         # React + Vite + Tailwind CSS UI + Recharts
├── electron/         # Electron desktop shell + Windows NSIS installer config
├── docs/             # SPMP deliverables (UML, Architecture, Components, Test Plan)
├── scripts/          # PowerShell dev & backup helpers
├── .env.example      # Environment configuration template
└── package.json      # Root convenience scripts
```

---

## 3. Running on Windows (PowerShell)

> Note: On Windows systems where PowerShell script execution policy blocks `npm.ps1`, invoke `npm.cmd` directly.

### Prerequisites
- **Node.js 22 LTS** (includes built-in `node:sqlite`)

### 1. Install Dependencies
```powershell
npm.cmd run install:all
```

### 2. Run Backend & Frontend in Development Mode
Terminal 1 (Backend API + SQLite + WebSocket on `http://127.0.0.1:5000`):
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
Output installer is written to `release/`.

---

## 4. Demo Login Credentials (Development Seed)

| Role | Username | Password |
|---|---|---|
| **Administrator** | `admin` | `Admin@12345` |
| **Toll Operator** | `operator1` | `Operator@123` |
| **Accountant** | `accountant1` | `Account@123` |

*Sample Vehicles for Quick Viva Demo:*
- `WB02AB1234` — Active Car with FASTag (`₹1,250.00` balance)
- `DL01EF2345` — Active Car with Low FASTag balance (`₹50.00` -> triggers Insufficient Balance Alert on `₹95.00` toll)
- `WB10JK9999` — Blocked Truck (triggers Blocked Vehicle Critical Alert)

---

## 5. Automated V-Model Tests

```powershell
npm.cmd --prefix backend test
npm.cmd --prefix frontend test
```

---

## 6. Database Backup & Restoration

- **In-App Backup (Admin):** Go to **System Settings -> Backup SQLite DB (.db)** to export a consistent snapshot using `VACUUM INTO`.
- **PowerShell Script:**
  ```powershell
  .\scripts\backup-db.ps1
  ```
- **Restore:** Stop the application, replace `backend/data/toll_plaza.db` (or the packaged userData `toll_plaza.db`) with your backup `.db` file, and restart.

---

## 7. Simulated / Prototype Boundaries (Per SRS)
- **FASTag & Banking:** Prepaid FASTag balances, recharges, and deductions are simulated locally in SQLite; no real NPCI/bank gateway is connected.
- **RFID & ANPR Hardware:** Physical RFID readers and ANPR cameras are simulated with software workflows and explicit manual plate entry fallback.
