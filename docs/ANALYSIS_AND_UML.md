# Analysis Specification (Object Model, Dynamic Model & User Interface Flow)

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 3 — Analysis (Aligned with SRS v2.0 & SPMP v1.0)

---

## 1. Use Case Overview

### Actors
1. **Administrator (`ADMIN`)**: Manages users, plaza codes & lane assignments, vehicle registrations (including pending driver self-registrations), FASTag recharges, effective-dated toll rates, alerts, full reports, audit logs, system settings, and database backups.
2. **Toll Operator (`TOLL_OPERATOR`)**: Operates assigned OPEN lanes, inspects vehicle status, collects tolls (`CASH`, `FASTAG`, `UPI`, `CARD`), obtains supervisor approval for 5-minute duplicate overrides, issues printable receipts, runs traffic simulation/ANPR demos, and views own **My Shift** reports.
3. **Accountant (`ACCOUNTANT`)**: Read-only access to Dashboard, Transactions, Reports & Export, Toll Rates, Vehicles, and immutable Audit Logs, plus refund execution and 5-minute duplicate override supervisor verification; denied access to User Management, Toll Rate mutations, and Lane controls.
4. **Vehicle Driver (Public Self-Service)**: Submits vehicle and FASTag registration details on `/register-vehicle` (`INACTIVE` pending approval) and receives a confirmation reference (`DRV-REG-*`).
5. **Bank / Payment Gateway (Simulated Local Service)**: Authorizes `UPI` and `CARD` requests asynchronously via `paymentGatewayService.requestPayment()` before any transaction or receipt is persisted.

```mermaid
flowchart LR
    Admin["Administrator"]
    Op["Toll Operator"]
    Acc["Accountant / Supervisor"]
    Driver["Vehicle Driver"]
    Gateway["Bank / Payment Gateway"]

    UC1(["Login & Forced Password Change"])
    UC2(["Manage Users, Roles & Plaza Codes"])
    UC3(["Vehicle Self-Registration (Public)"])
    UC4(["Approve / Recharge / Block Vehicles"])
    UC5(["Manage Effective-Dated Toll Rates"])
    UC6(["Manage Lanes & Operator Assignments"])
    UC7(["Collect Toll & Generate Receipt"])
    UC8(["Authorize Card / UPI Payment"])
    UC9(["Supervisor Override (5-Min Duplicate)"])
    UC10(["Process Refunds & Audit Logs"])
    UC11(["My Shift Report & Plaza Analytics"])
    UC12(["Alerts Center & Real-Time WS Stream"])
    UC13(["Live Traffic Simulation & ANPR Demo"])

    Driver --> UC3
    Admin --> UC1
    Admin --> UC2
    Admin --> UC4
    Admin --> UC5
    Admin --> UC6
    Admin --> UC7
    Admin --> UC9
    Admin --> UC10
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13

    Op --> UC1
    Op --> UC7
    Op --> UC11
    Op --> UC12
    Op --> UC13

    Acc --> UC1
    Acc --> UC9
    Acc --> UC10
    Acc --> UC11
    Acc --> UC12

    UC7 --> UC8
    UC8 --> Gateway
```

---

## 2. Data Flow Diagrams (DFD)

### Level 0 Context Diagram
```mermaid
flowchart LR
    Driver["Vehicle Driver"] -->|Self-Registration Request| TPMS["Toll Plaza Management System"]
    TPMS -->|Confirmation DRV-REG-*| Driver
    Operator["Toll Operator"] -->|Lane, Reg No, Payment Input| TPMS
    TPMS -->|Receipts, Live Alerts, My Shift Report| Operator
    Accountant["Accountant / Supervisor"] -->|Refund Request, Supervisor Auth| TPMS
    TPMS -->|Financial Reports, CSV, Audit Trail| Accountant
    Admin["Administrator"] -->|Users, Lanes, Rates, Settings, Approvals| TPMS
    TPMS -->|Plaza KPIs, Backups, Audit Logs| Admin
    TPMS <-->|UPI / Card Authorization| Gateway["Simulated Bank / Payment Gateway"]
    TPMS <-->|WAL Persistence| DB[("Local SQLite Database")]
```

### Level 1 DFD — Core Toll Collection, Gateway, Alerting & Reporting
```mermaid
flowchart TD
    Op["Toll Operator / Admin"] -->|"1. Reg No, Lane, Mode, Cash/UPI/Card"| P1["1.0 Validate Lane, Assignment & Vehicle"]
    Driver["Vehicle Driver"] -->|Public Form| P5["5.0 Driver Registration Queue"]
    P5 -->|Pending INACTIVE Vehicle| D2[("D2: Vehicles & FASTag")]
    Admin["Admin"] -->|Approve / Reject / Recharge| D2

    P1 -->|Read Assigned Lane| D1[("D1: Users & Toll Lanes")]
    P1 -->|Read Vehicle & Status| D2
    P1 -->|Blocked / Inactive| P4["4.0 Alert & Audit Engine"]

    P1 -->|Valid Passage| P2["2.0 Calculate IST Effective Rate & 5-Min Check"]
    P2 -->|Read Active Rate <= IST Today| D3[("D3: Toll Rates")]
    P2 -->|Recent Tx Check| D4[("D4: Transactions, Refunds & Alerts")]
    P2 -->|Duplicate Found without Supervisor Auth| P4
    P2 -->|Rate + Clearance| P3["3.0 Payment Execution & Receipt"]

    P3 -->|CASH: Validate cashCollected >= toll| P3
    P3 -->|FASTAG: Atomic Debit Check| D2
    P3 -->|UPI / CARD Request| GW["Bank / Payment Gateway"]
    GW -->|DECLINED / TIMEOUT| P4
    GW -->|APPROVED Ref| P3
    P3 -->|Insufficient Balance| P4
    P3 -->|Commit Transaction & Receipt| D4
    P3 -->|Printable Receipt + WS Broadcast| Op
    P4 -->|Store Alert + Immutable Audit Log| D4
    Acc["Accountant / Operator"] -->|Query Scoped Analytics| P6["6.0 Shift & Revenue Reporting (IST)"]
    D4 --> P6
```

### Level 2 DFD — Payment Mode & Duplicate Override Sub-Processes
```mermaid
flowchart LR
    Req["Validated Passage"] --> Dup{"Duplicate < 5 min?"}
    Dup -->|No| Mode{"Payment Mode"}
    Dup -->|Yes + Supervisor Auth| SupVerify["Verify ADMIN/ACCOUNTANT Password"]
    Dup -->|Yes without Auth| AlertDup["Insert DUPLICATE_TRANSACTION Alert (409)"]
    SupVerify -->|Invalid| RejectSup["403 SUPERVISOR_AUTH_REQUIRED"]
    SupVerify -->|Valid| AuditDup["Write DUPLICATE_OVERRIDE Audit Log"] --> Mode

    Mode -->|CASH| CashChk{"cashCollectedPaise >= Toll?"}
    CashChk -->|No| ErrCash["400 INSUFFICIENT_CASH_COLLECTED"]
    CashChk -->|Yes| CalcChg["Compute changeDuePaise"] --> CommitTx["Atomic Commit + Receipt"]

    Mode -->|FASTAG| RegChk{"Registered & Active Tag?"}
    RegChk -->|No| ErrTag["400 / 403 Tag Error"]
    RegChk -->|Yes| BalChk{"balance >= Toll?"}
    BalChk -->|No| AlertBal["Insert INSUFFICIENT_BALANCE Alert (402)"]
    BalChk -->|Yes| DebitTag["Atomic Debit + fastag_ledger"] --> CommitTx

    Mode -->|UPI / CARD| GwCall["paymentGatewayService.requestPayment()"]
    GwCall -->|DECLINED / TIMEOUT| AlertPay["Insert PAYMENT_FAILED Alert (402 / 504)"]
    GwCall -->|APPROVED| StoreRef["Attach PGW-UPI-* / PGW-CARD-last4-* Ref"] --> CommitTx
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
        +string phone
        +string role
        +string plazaCode
        +boolean mustChangePassword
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
        +string ownerPhone
        +string fastagId
        +int fastagBalancePaise
        +int lowBalanceThresholdPaise
        +string fastagStatus
        +string status
        +isBlocked()
        +hasSufficientBalance(amountPaise)
    }

    class TollRate {
        +int id
        +string vehicleType
        +string journeyType
        +int amountPaise
        +string effectiveDate
        +boolean isActive
        +lifecycleStatus()
    }

    class TollLane {
        +int id
        +string laneNumber
        +string laneName
        +string laneType
        +string direction
        +string status
        +int assignedOperatorId
        +isOpen()
        +isAssignedTo(user)
    }

    class PaymentGateway {
        +requestPayment(mode, amountPaise, details)
        +extractCardLast4(cardLast4, cardNumber)
        +validateUpiId(upiId)
    }

    class TollTransaction {
        +int id
        +string transactionUid
        +string receiptNumber
        +int laneId
        +int vehicleId
        +int rateId
        +int operatorId
        +string registrationNumber
        +string vehicleType
        +string journeyType
        +int baseAmountPaise
        +int finalAmountPaise
        +int cashCollectedPaise
        +int changeDuePaise
        +string paymentMode
        +string paymentReference
        +string paymentStatus
        +string idempotencyKey
        +boolean isSimulated
        +datetime createdAt
    }

    class FastagLedger {
        +int id
        +int vehicleId
        +string fastagId
        +string entryType
        +int amountPaise
        +int balanceBeforePaise
        +int balanceAfterPaise
        +string referenceUid
    }

    class Refund {
        +int id
        +int transactionId
        +int amountPaise
        +string reason
        +int processedBy
        +datetime createdAt
    }

    class Alert {
        +int id
        +string alertType
        +string severity
        +string registrationNumber
        +int laneId
        +int vehicleId
        +string message
        +boolean isRead
        +boolean isSimulated
    }

    class AuditLog {
        +int id
        +int userId
        +string username
        +string action
        +string entityType
        +string entityId
        +string description
        +string metadata
        +datetime createdAt
    }

    User "1" --> "0..*" TollLane : assignedTo
    User "1" --> "0..*" TollTransaction : processes
    User "1" --> "0..*" AuditLog : performs
    TollLane "1" --> "0..*" TollTransaction : hosts
    Vehicle "0..1" --> "0..*" TollTransaction : billedIn
    Vehicle "1" --> "0..*" FastagLedger : walletEntries
    TollRate "1" --> "0..*" TollTransaction : appliedTo
    TollTransaction "1" --> "0..1" Refund : reversedBy
    TollTransaction "0..*" ..> PaymentGateway : authorizesVia
    TollLane "0..1" --> "0..*" Alert : triggersAt
```

---

## 4. Dynamic Model (Sequence & State Diagrams)

### Toll Collection Sequence (Cash, FASTag, UPI, Card & Supervisor Override)
```mermaid
sequenceDiagram
    actor Op as Toll Operator
    participant UI as React Desktop UI
    participant API as Express Toll Service
    participant GW as Simulated Payment Gateway
    participant DB as SQLite Database
    participant WS as Authenticated WebSocket

    Op->>UI: Select Assigned Open Lane, Plate/Tag, Mode & Details
    UI->>API: POST /api/transactions (with optional idempotencyKey)
    API->>DB: Verify Lane == OPEN & Operator Assignment (if TOLL_OPERATOR)
    API->>DB: Lookup Vehicle by Registration Number
    alt Vehicle is BLOCKED or INACTIVE
        API->>DB: Insert BLOCKED_VEHICLE Alert (if BLOCKED)
        API->>WS: Broadcast ALERT_CREATED (authenticated clients)
        API-->>UI: 403 VEHICLE_BLOCKED / VEHICLE_INACTIVE
    else Passage Allowed
        API->>DB: Fetch Newest Active TollRate (effective_date <= IST today)
        API->>DB: Check recent non-simulated tx within 5 minutes
        alt Duplicate within 5 min without Valid Supervisor Credentials
            API->>DB: Insert DUPLICATE_TRANSACTION Alert
            API-->>UI: 409 DUPLICATE_TOLL_WARNING (prompts supervisor auth)
        else Duplicate Approved by ADMIN/ACCOUNTANT or No Duplicate
            alt Payment Mode == CASH
                API->>API: Verify cashCollectedPaise >= finalAmountPaise
            else Payment Mode == UPI or CARD
                API->>GW: requestPayment(mode, amountPaise, uipId / cardLast4)
                alt Gateway DECLINED or TIMEOUT
                    API->>DB: Insert PAYMENT_FAILED Alert
                    API-->>UI: 402 / 504 (No Tx Saved, No Balance Changed)
                end
            else Payment Mode == FASTAG
                API->>API: Verify Registered Active Tag & Balance >= Toll
            end
            API->>DB: BEGIN IMMEDIATE
            API->>DB: Atomic Deduct FASTag + Ledger (only if !isSimulated && FASTAG)
            API->>DB: Insert TollTransaction (receipt_number, change_due_paise, payment_reference)
            API->>DB: COMMIT
            API->>DB: Record TOLL_COLLECTED (& DUPLICATE_OVERRIDE) Audit Logs
            API->>WS: Broadcast TRANSACTION_CREATED
            API-->>UI: 201 Created + Digital Receipt
        end
    end
```

### Vehicle Passage & Transaction Lifecycle State Diagram
```mermaid
stateDiagram-v2
    [*] --> DriverPendingRegistration : Public /register-vehicle
    DriverPendingRegistration --> ActiveRegistered : Admin Approve
    DriverPendingRegistration --> RejectedDeleted : Admin Reject

    [*] --> ArrivedAtLane : Registered or Unregistered Vehicle
    ArrivedAtLane --> BlockedRejected : BLOCKED or INACTIVE
    ArrivedAtLane --> LaneErrorRejected : CLOSED / MAINTENANCE / Unassigned Lane
    ArrivedAtLane --> DuplicateWarning : Charged < 5 min ago
    DuplicateWarning --> SupervisorVerified : Valid ADMIN/ACCOUNTANT Password
    DuplicateWarning --> DuplicateRejected : No/Invalid Supervisor Auth

    ArrivedAtLane --> ValidatingPayment : Clear to Process
    SupervisorVerified --> ValidatingPayment

    ValidatingPayment --> CashShortfallError : cashCollected < Toll
    ValidatingPayment --> GatewayFailed : Card/UPI DECLINED or TIMEOUT
    ValidatingPayment --> InsufficientFastag : FASTag balance < Toll
    ValidatingPayment --> Completed : Cash/Card/UPI/FASTag Settled

    Completed --> Refunded : Admin/Accountant Refund (+ FASTag Ledger Credit)
    BlockedRejected --> [*]
    LaneErrorRejected --> [*]
    DuplicateRejected --> [*]
    CashShortfallError --> [*]
    GatewayFailed --> [*]
    InsufficientFastag --> [*]
    Refunded --> [*]
```
