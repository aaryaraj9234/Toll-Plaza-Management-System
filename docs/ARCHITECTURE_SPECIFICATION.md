# Architecture Specification

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 4 — Architecture Specification (SRS v1.0 Aligned)

---

## 1. System Architecture (Desktop 3-Tier Modular Monolith)

The application runs as a self-contained Windows desktop application packaged with **Electron**, or as a client/server web app during development:

1. **Desktop Shell (`electron/`)**:
   - Launches the Electron `BrowserWindow` with `contextIsolation: true` and `nodeIntegration: false`.
   - Embeds the local **Node.js 22 + Express** backend server on `127.0.0.1` (random free port in packaged builds; `5000` in dev).
   - Configures packaged runtime environment safely: sets `NODE_ENV=production`, `SEED_DEMO_DATA=false` (unless explicitly enabled), writes rotating logs under `app.getPath('userData')/logs`, and stores the auto-generated production `JWT_SECRET` in `app.getPath('userData')/.jwt_secret`.
   - Exposes `window.electronAPI` (`printReceipt`, `getAppInfo`) via [electron/preload.js](../electron/preload.js).
2. **Presentation Layer (`frontend/`)**:
   - React 18 + Vite + Tailwind CSS + Recharts + Lucide React SPA bundled with `@rollup/wasm-node` (zero unsigned `.node` addons).
   - Role-aware navigation (`frontend/src/constants/navigation.js`), public driver self-registration route (`/register-vehicle`), forced first-login password change workflow, supervisor duplicate override prompt, and authenticated `/ws` client (`?token=` + message fallback).
3. **Application & Business Layer (`backend/`)**:
   - Express REST API (`routes -> services -> db`) protected by JWT verification, forced password-change guard, account lockout, and login/public rate limiters.
   - Integer paise monetary math (`1 INR = 100 paise`), IST (`UTC+5:30`) date helpers (`backend/src/utils/dateTime.js`), simulated local payment gateway (`paymentGatewayService.js`), and authenticated WebSocket broadcaster (`websocket.js`).
4. **Data Persistence Layer (`backend/src/db/`)**:
   - Node 22 built-in `node:sqlite` (`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;`).
   - Safe startup schema migrations (idempotent column checks and transactional table rebuilds) and append-only `audit_logs` SQLite triggers (`prevent_audit_logs_update`, `prevent_audit_logs_delete`).
   - Consistent point-in-time database backups using `VACUUM INTO` (`GET /api/system/backup` and `scripts/backup-db.ps1`).

```mermaid
flowchart TB
    subgraph Electron["Electron Desktop Shell (Windows .exe)"]
        Main["Electron Main Process (userData DB, Logs, Secret)"]
        Preload["Preload ContextBridge (IPC)"]
        subgraph Renderer["Renderer Process (React 18 + Vite + Tailwind)"]
            Public["Public Route: /register-vehicle"]
            Pages["Protected Pages: Booth, Vehicles, Rates, Lanes, Reports, Sim, Users, Audit"]
            WSClient["Authenticated WebSocket Client"]
        end
        subgraph Backend["Embedded Node.js 22 + Express Server"]
            Auth["Auth, RBAC, Rate Limit & Must-Change-Password Middleware"]
            Routes["11 REST Route Modules (/api/*)"]
            Services["10 Business Services + Simulated Payment Gateway"]
            WSServer["Authenticated WebSocket Server (/ws)"]
        end
        SQLite[("SQLite WAL Database (node:sqlite)")]
        FileLogs["Rotating App Logs (LOG_DIR)"]
    end

    Main --> Backend
    Main --> Renderer
    Preload <--> Renderer
    Public -->|HTTP POST| Routes
    Pages <-->|HTTP JSON + Bearer JWT| Auth --> Routes
    WSClient <-->|JWT Token Auth + Events| WSServer
    Routes --> Services
    Services --> SQLite
    Services --> WSServer
    Backend --> FileLogs
```

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--o{ TOLL_LANES : "assigned_operator_id"
    USERS ||--o{ TOLL_TRANSACTIONS : "operator_id"
    USERS ||--o{ AUDIT_LOGS : "user_id"
    USERS ||--o{ TOLL_RATES : "created_by"
    USERS ||--o{ REFUNDS : "processed_by"
    VEHICLES ||--o{ TOLL_TRANSACTIONS : "vehicle_id"
    VEHICLES ||--o{ FASTAG_LEDGER : "vehicle_id"
    TOLL_LANES ||--o{ TOLL_TRANSACTIONS : "lane_id"
    TOLL_RATES ||--o{ TOLL_TRANSACTIONS : "rate_id"
    TOLL_TRANSACTIONS ||--o| REFUNDS : "transaction_id"
    TOLL_LANES ||--o{ ALERTS : "lane_id"
    VEHICLES ||--o{ ALERTS : "vehicle_id"

    USERS {
        int id PK
        string username UK
        string full_name
        string email UK
        string role
        string plaza_code
        int must_change_password
        string status
        int failed_attempts
    }
    VEHICLES {
        int id PK
        string registration_number UK
        string vehicle_type
        string owner_name
        string owner_phone
        string fastag_id UK
        int fastag_balance_paise
        int low_balance_threshold_paise
        string fastag_status
        string status
    }
    TOLL_RATES {
        int id PK
        string vehicle_type
        string journey_type
        int amount_paise
        string effective_date
        int is_active
    }
    TOLL_LANES {
        int id PK
        string lane_number UK
        string lane_type
        string status
        int assigned_operator_id FK
    }
    TOLL_TRANSACTIONS {
        int id PK
        string transaction_uid UK
        string receipt_number UK
        int lane_id FK
        int vehicle_id FK
        int rate_id FK
        int operator_id FK
        string registration_number
        string vehicle_type
        string journey_type
        int final_amount_paise
        int cash_collected_paise
        int change_due_paise
        string payment_mode
        string payment_reference
        string payment_status
        int is_simulated
    }
    FASTAG_LEDGER {
        int id PK
        int vehicle_id FK
        string entry_type
        int amount_paise
        int balance_before_paise
        int balance_after_paise
        int is_simulated
    }
    ALERTS {
        int id PK
        string alert_type
        string severity
        string registration_number
        int lane_id FK
        int vehicle_id FK
        int is_read
        int is_simulated
    }
    REFUNDS {
        int id PK
        int transaction_id UK
        int amount_paise
        string reason
        int processed_by FK
    }
    AUDIT_LOGS {
        int id PK
        int user_id FK
        string action
        string entity_type
        string entity_id
        string description
    }
    SYSTEM_SETTINGS {
        string setting_key PK
        string setting_value
    }
```

---

## 3. V-Model Verification Alignment

| Left Side (Design Deliverable) | Right Side (Executed Test Suite) |
|---|---|
| SRS Functional Requirements (`FR-1..FR-9`) & User Acceptance | `backend/tests/integration/api.test.js` (Suites TC-AUTH, TC-VEH, TC-RATE, TC-TOLL, TC-REP, TC-SIM, PHASE1–PHASE3) |
| RBAC Matrix, Security Controls & Gateway Integration | `backend/tests/integration/rbac-and-security.test.js` (RBAC matrix, Gateway failure safety, WebSocket JWT auth, First-login password change, `JWT_SECRET` persistence, `< 2000 ms` latency check) |
| Detailed Component Design (Validators, Currency & Nav Rules) | `backend/tests/unit/validators.test.js` & `frontend/src/tests/*.test.mjs` |
| System Packaging & Desktop Verification | `npm.cmd --prefix frontend run build`, `npm.cmd --prefix electron run package:win`, and end-to-end HTTP + PowerShell backup smoke tests |
