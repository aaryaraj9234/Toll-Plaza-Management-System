# Architecture Specification

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 4 — Architecture Specification (Web Edition, SRS v2.0 & SPMP v1.0)

---

## 1. System Architecture (Full-Stack 3-Tier Web Monolith)

The application runs as a modern full-stack browser-based web application:

1. **Presentation Layer (`frontend/`):**
   - Responsive React 18 + Vite + Tailwind CSS + Recharts + Lucide React SPA bundled with `@rollup/wasm-node` (zero unsigned `.node` addons).
   - Collapsible desktop sidebar and mobile slide-over hamburger drawer (`< lg`), operator-first two-column Toll Collection checkout layout, `overflow-x-auto` data tables, dark/light theme support, and browser `@media print` CSS isolating `#printable-receipt` cleanly.
   - Role-aware navigation (`frontend/src/constants/navigation.js`), public driver self-registration route (`/register-vehicle`), forced first-login password change screen, supervisor duplicate override inputs, and authenticated `/ws` client (`?token=`).
2. **Application & Business Layer (`backend/`):**
   - Express REST API (`routes -> services -> db`) served standalone on port `5000` (proxied by Vite on `5173` during development) or directly serving `frontend/dist` with React Router `index.html` fallback in production (`NODE_ENV=production` / `SERVE_STATIC=true`).
   - Protected by JWT verification, `PASSWORD_CHANGE_REQUIRED` guard, account lockout, and rate limiters.
   - Integer paise monetary math (`1 INR = 100 paise`), IST (`UTC+5:30`) date helpers (`backend/src/utils/dateTime.js`), simulated local payment gateway (`paymentGatewayService.js`), `EXEMPT` zero-fee support, and authenticated WebSocket broadcaster (`websocket.js`).
3. **Data Persistence Layer (`backend/src/db/`):**
   - Node 22 built-in `node:sqlite` (`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;`).
   - Safe startup schema migrations (idempotent column checks and transactional CHECK-constraint table rebuilds) and append-only `audit_logs` SQLite triggers (`prevent_audit_logs_update`, `prevent_audit_logs_delete`).
   - Rotating logs (`LOG_DIR`) and consistent point-in-time database backups using `VACUUM INTO` (`GET /api/system/backup` and `scripts/backup-db.ps1`).

```mermaid
flowchart TB
    Browser["Modern Web Browser (Desktop / Tablet / Mobile)"]
    subgraph Frontend["Presentation Layer (React 18 + Vite + Tailwind CSS)"]
        Public["Public Route: /register-vehicle"]
        Pages["Responsive AppLayout & Role-Protected Pages"]
        Print["@media print Clean Receipt & Shift Report Views"]
        WSClient["Authenticated WebSocket Client"]
    end
    subgraph Backend["Application Layer (Node.js 22 + Express Server)"]
        Static["Express Static + SPA Fallback (frontend/dist in production)"]
        Auth["Auth, RBAC, Rate Limit & Must-Change-Password Middleware"]
        Routes["11 REST Route Modules (/api/*)"]
        Services["10 Business Services + Simulated Payment Gateway"]
        WSServer["Authenticated WebSocket Server (/ws)"]
    end
    SQLite[("SQLite WAL Database (node:sqlite)")]
    FileLogs["Rotating App Logs (LOG_DIR)"]

    Browser --> Static --> Frontend
    Public -->|HTTP POST| Routes
    Pages <-->|HTTP JSON + Bearer JWT| Auth --> Routes
    WSClient <-->|JWT Token Auth + Live Events| WSServer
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
| SRS Functional Requirements (`FR-1..FR-10`) & User Acceptance | `backend/tests/integration/api.test.js` (Suites TC-AUTH, TC-VEH, TC-RATE, TC-TOLL, TC-REP, TC-SIM, PHASE1–PHASE3) |
| RBAC Matrix, Security Controls, Exempt Vehicles, SPA Static Routing & Gateway Integration | `backend/tests/integration/rbac-and-security.test.js` (RBAC matrix, Gateway failure safety, WebSocket JWT auth, First-login password change, `JWT_SECRET` persistence, `EXEMPT` vehicle zero toll, SPA static fallback, `< 2000 ms` latency check) |
| Detailed Component Design (Validators, Currency & Nav Rules) | `backend/tests/unit/validators.test.js` & `frontend/src/tests/*.test.mjs` |
| Web Build & Backup Verification | `npm.cmd run build` (`frontend/dist`), `scripts/run-prod.js`, and PowerShell `VACUUM INTO` backup script |
