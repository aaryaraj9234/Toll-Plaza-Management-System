# Architecture Specification

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 4 — Architecture Specification  

---

## 1. System Architecture (Desktop 3-Tier Modular Monolith)

The application runs as a self-contained Windows desktop application packaged with **Electron**:

1. **Desktop Shell (`electron/`)**:
   - Launches and manages the Electron `BrowserWindow`.
   - Starts the embedded **Node.js + Express** local backend server on `127.0.0.1` (default port `5000`, or dynamic free port in packaged mode).
   - Provides secure `contextBridge` IPC for native printing (`window.electronAPI.printReceipt`) and local SQLite database backup export/import.
2. **Presentation Layer (`frontend/`)**:
   - Single-page React application built with Vite + Tailwind CSS + Recharts + Lucide React.
   - Communicates exclusively with the local Express REST API (`http://127.0.0.1:<port>/api`) and WebSocket (`ws://127.0.0.1:<port>/ws`).
   - Enforces role-aware navigation and interactive dashboards, booth terminals, reports, and live traffic simulation.
3. **Application & Business Layer (`backend/`)**:
   - Express.js REST API following clean Controller/Route -> Service -> Database layers.
   - JWT Authentication + `bcryptjs` password hashing + Role-Based Access Control (RBAC).
   - Monetary amounts stored and calculated as **integer paise** (`1 INR = 100 paise`) to eliminate floating-point rounding errors.
   - Atomic SQLite transactions (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`) for toll processing, FASTag deductions, and refunds.
4. **Data Persistence Layer (`backend/src/db/`)**:
   - Embedded **SQLite** database (`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;`) with normalized relational tables, indexes, and constraints.

```mermaid
flowchart TB
    subgraph Electron["Electron Desktop Wrapper (Windows .exe)"]
        Main["Electron Main Process"]
        Preload["Preload Bridge (IPC)"]
        subgraph Renderer["Renderer Process (React + Vite + Tailwind)"]
            Pages["Pages: Dashboard, Booth, Vehicles, Rates, Reports, Sim"]
            WSClient["WebSocket Client"]
        end
        subgraph Backend["Embedded Local Node.js + Express Server"]
            Routes["REST Routes & RBAC Middleware"]
            Services["Business Services (Toll, FASTag, Alerts, Reports, Sim)"]
            WSServer["WebSocket Broadcaster"]
        end
        SQLite[("Local SQLite Database (.db)")]
    end

    Main --> Backend
    Main --> Renderer
    Preload <--> Renderer
    Pages <-->|HTTP JSON + JWT| Routes
    WSClient <-->|Real-time Events| WSServer
    Routes --> Services
    Services --> SQLite
    Services --> WSServer
```

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--o{ TOLL_LANES : "assigned_operator"
    USERS ||--o{ TOLL_TRANSACTIONS : "processed_by"
    USERS ||--o{ AUDIT_LOGS : "performs"
    VEHICLES ||--o{ TOLL_TRANSACTIONS : "billed_for"
    VEHICLES ||--o{ FASTAG_LEDGER : "wallet_history"
    TOLL_LANES ||--o{ TOLL_TRANSACTIONS : "collected_at"
    TOLL_RATES ||--o{ TOLL_TRANSACTIONS : "rate_applied"
    TOLL_TRANSACTIONS ||--o{ REFUNDS : "reversed_by"
    TOLL_LANES ||--o{ ALERTS : "raised_at"
    VEHICLES ||--o{ ALERTS : "triggers"

    USERS {
        int id PK
        string username UK
        string full_name
        string email UK
        string password_hash
        string role
        string status
        int failed_attempts
        datetime locked_until
    }
    VEHICLES {
        int id PK
        string registration_number UK
        string vehicle_type
        string owner_name
        string fastag_id UK
        int fastag_balance_paise
        int low_balance_threshold_paise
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
        int amount_paise
        string payment_mode
        string payment_status
        int is_simulated
        datetime created_at
    }
    FASTAG_LEDGER {
        int id PK
        int vehicle_id FK
        string entry_type
        int amount_paise
        int balance_after_paise
        string reference_uid
    }
    ALERTS {
        int id PK
        string alert_type
        string severity
        string registration_number
        int lane_id FK
        string message
        int is_read
    }
    REFUNDS {
        int id PK
        int transaction_id FK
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
```

---

## 3. V-Model Alignment

| Left Side (Design) | Right Side (Verification) |
|---|---|
| User Requirements (SRS) | Acceptance Tests (`tests/system/acceptance.test.js`) |
| Software Requirements Spec | System Tests (`tests/system/`) |
| Architectural Design | API Integration Tests (`tests/integration/`) |
| Detailed Component Design | Unit Tests (`tests/unit/` + `frontend/src/tests/`) |
