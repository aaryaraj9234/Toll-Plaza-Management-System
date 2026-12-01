# Analysis Specification (Object Model, Dynamic Model & User Interface Flow)

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 3 — Analysis  

---

## 1. Use Case Overview

### Actors
1. **Administrator (`ADMIN`)**: Manages users & toll operators, vehicle records, FASTag balances, toll lanes, toll rates, alerts, reports, audit logs, and system settings.
2. **Toll Operator (`TOLL_OPERATOR`)**: Opens/monitors assigned lanes, processes toll collections (Cash / FASTag / UPI), verifies vehicle status, issues digital/printable receipts, views transaction history & alerts.
3. **Accountant / Supervisor (`ACCOUNTANT`)** *(optional supervisory role)*: Views financial reports, collection summaries, refunds, and exports CSV/printable statements.

```mermaid
flowchart LR
    Admin["Administrator"]
    Op["Toll Operator"]
    Acc["Accountant"]

    UC1(["Login & Session Auth"])
    UC2(["Manage Users & Roles"])
    UC3(["Manage Vehicles & FASTag"])
    UC4(["Manage Toll Rates"])
    UC5(["Manage Toll Lanes"])
    UC6(["Collect Toll & Generate Receipt"])
    UC7(["View Alerts & Notifications"])
    UC8(["View Transaction History"])
    UC9(["Generate Collection Reports"])
    UC10(["Run Live Traffic Simulation"])

    Admin --> UC1
    Admin --> UC2
    Admin --> UC3
    Admin --> UC4
    Admin --> UC5
    Admin --> UC7
    Admin --> UC8
    Admin --> UC9
    Admin --> UC10

    Op --> UC1
    Op --> UC6
    Op --> UC7
    Op --> UC8
    Op --> UC10

    Acc --> UC1
    Acc --> UC8
    Acc --> UC9
```

---

## 2. Data Flow Diagram (DFD)

### Level 0 Context Diagram
```mermaid
flowchart LR
    Admin["Administrator"] -->|Rates, Users, Vehicles, Reports| TPMS["Toll Plaza Management System"]
    Operator["Toll Operator"] -->|Vehicle Reg No, Lane, Payment| TPMS
    TPMS -->|Receipt, Alerts, Dashboard, Reports| Operator
    TPMS -->|Analytics, Audit Logs, Exports| Admin
    TPMS <-->|SQLite Persistence| DB[("Local SQLite DB")]
```

### Level 1 DFD — Core Toll Collection & Alerting
```mermaid
flowchart TD
    Op["Toll Operator"] -->|"1. Reg No, Lane, Journey, Mode"| P1["1.0 Validate Lane & Vehicle"]
    P1 -->|Read Vehicle & Status| D2[("Vehicles & FASTag")]
    P1 -->|Read Lane Status| D3[("Toll Lanes")]
    P1 -->|Blocked Vehicle| P4["4.0 Generate Alert"]
    P1 -->|Valid Vehicle & Open Lane| P2["2.0 Calculate Toll & Check Duplicate"]
    P2 -->|Read Rate| D4[("Toll Rates")]
    P2 -->|Check < 5 min| D5[("Transactions")]
    P2 -->|Duplicate Found| P4
    P2 -->|Rate Calculated| P3["3.0 Process Payment & Receipt"]
    P3 -->|Atomic Deduct FASTag| D2
    P3 -->|Save Transaction & Receipt| D5
    P3 -->|Insufficient Balance| P4
    P3 -->|Receipt Output| Op
    P4 -->|Store Alert| D6[("Alerts")]
```

---

## 3. Object Model (Class Diagram)

```mermaid
classDiagram
    class User {
        +int id
        +string username
        +string fullName
        +string email
        +string role
        +string status
        +int failedAttempts
        +datetime lockedUntil
        +verifyPassword()
    }

    class Vehicle {
        +int id
        +string registrationNumber
        +string vehicleType
        +string ownerName
        +string fastagId
        +number fastagBalancePaise
        +string status
        +isBlocked()
        +hasSufficientBalance(amount)
    }

    class TollRate {
        +int id
        +string vehicleType
        +string journeyType
        +number amountPaise
        +string effectiveDate
        +boolean isActive
    }

    class TollLane {
        +int id
        +string laneNumber
        +string laneType
        +string status
        +int assignedOperatorId
        +isOpen()
    }

    class TollTransaction {
        +int id
        +string transactionUid
        +string receiptNumber
        +int laneId
        +int vehicleId
        +string registrationNumber
        +string vehicleType
        +string journeyType
        +number amountPaise
        +string paymentMode
        +string paymentStatus
        +datetime createdAt
    }

    class Alert {
        +int id
        +string alertType
        +string severity
        +string registrationNumber
        +int laneId
        +string message
        +boolean isRead
        +datetime createdAt
    }

    User "1" --> "0..*" TollTransaction : processes
    TollLane "1" --> "0..*" TollTransaction : hosts
    Vehicle "0..1" --> "0..*" TollTransaction : billedIn
    TollRate "1" --> "0..*" TollTransaction : appliedTo
    TollLane "0..1" --> "0..*" Alert : triggersAt
```

---

## 4. Dynamic Model (Sequence & State Diagrams)

### Toll Collection Sequence (FASTag & Duplicate Check)
```mermaid
sequenceDiagram
    actor Op as Toll Operator
    participant UI as React Desktop UI
    participant API as Express Toll Service
    participant DB as SQLite Database

    Op->>UI: Select Lane, Reg No, Journey Type, Payment Mode
    UI->>API: POST /api/transactions
    API->>DB: Check Lane Status (must be OPEN)
    API->>DB: Lookup Vehicle by Registration Number
    alt Vehicle is BLOCKED
        API->>DB: Insert BLOCKED_VEHICLE Alert
        API-->>UI: 403 Vehicle Blocked + Alert Broadcast
    else Vehicle Valid
        API->>DB: Fetch Active TollRate (vehicleType + journeyType)
        API->>DB: Check transactions for Reg No within last 5 minutes
        alt Duplicate within 5 min (and not forceOverride)
            API->>DB: Insert DUPLICATE_TRANSACTION Alert
            API-->>UI: 409 Duplicate Toll Warning (within 5 min)
        else Clear to Process
            alt Payment Mode == FASTAG and Balance < Amount
                API->>DB: Insert INSUFFICIENT_BALANCE Alert
                API-->>UI: 402 Insufficient FASTag Balance (No Deduction)
            else Sufficient Balance or CASH/UPI
                API->>DB: BEGIN IMMEDIATE TRANSACTION
                API->>DB: Deduct FASTag Balance + Insert Ledger (if FASTAG)
                API->>DB: Insert TollTransaction + Receipt Number
                API->>DB: COMMIT
                API-->>UI: 201 Created (Transaction + Printable Receipt)
            end
        end
    end
```

### Vehicle & Transaction State Diagram
```mermaid
stateDiagram-v2
    [*] --> ArrivedAtLane
    ArrivedAtLane --> BlockedRejected : Vehicle Status == BLOCKED
    ArrivedAtLane --> DuplicateAlerted : Charged < 5 min ago
    ArrivedAtLane --> PaymentPending : Valid & Rate Applied
    PaymentPending --> PaymentFailed : Insufficient FASTag Balance
    PaymentPending --> Completed : Cash/UPI/FASTag Deducted
    Completed --> Refunded : Admin Authorized Refund
    BlockedRejected --> [*]
    PaymentFailed --> [*]
    Refunded --> [*]
```
