# SRS v2.0 Traceability Matrix

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)

---

## 1. Functional Requirements (`FR-1` – `FR-10`)

| SRS ID | Requirement Summary | Implemented Modules / Endpoints / Schema | Automated Test Coverage |
|---|---|---|---|
| **FR-1** | Toll Plaza Details, RBAC Users & Plaza Code | `users.plaza_code`, `system_settings` (`PLAZA_CODE`), `auth.js`, `userService.js`, `App.jsx` (`ProtectedRoute`), `UsersPage.jsx`, `ReceiptModal.jsx` | `TC-AUTH-01..03`, `rbac-and-security.test.js`, `navigation.test.mjs` |
| **FR-2** | Vehicle & FASTag Registry (`ACTIVE`/`BLOCKED`/`EXEMPT`/`INACTIVE`), Driver Self-Registration & Admin Recharge | `vehicles` & `fastag_ledger` tables, `POST /api/public/register-vehicle` (`DRV-REG-*`), `POST /api/vehicles/:id/{approve,reject,recharge}`, `DriverRegisterPage.jsx`, `VehiclesPage.jsx` | `TC-VEH-01..02`, `PHASE1`, `PHASE2`, `EXEMPT-SPA-01` |
| **FR-3** | Registered Lookup, Unknown Vehicle Policy & Digital Receipts | `GET /api/vehicles/lookup`, `tollService.js` (unregistered blocked from `FASTAG`, manual `vehicleType`, `Unregistered vehicle`), `TollCollectionPage.jsx`, `ReceiptModal.jsx` (`@media print`) | `PHASE2`, `rbac-and-security.test.js` |
| **FR-4** | Multi-Mode Toll Collection (`CASH` change due, `FASTAG` atomic debit, `UPI`/`CARD` simulated gateway) | `toll_transactions` (`cash_collected_paise`, `change_due_paise`, `payment_reference`), `paymentGatewayService.js` (`requestPayment`, last-4-only card handling), `tollService.js`, `TollCollectionPage.jsx` | `TC-TOLL-01..06`, `PHASE1`, `PHASE2`, `rbac-and-security.test.js`, `formatters.test.mjs` |
| **FR-5** | Dynamic Effective-Dated Toll Rates (`SINGLE`, `RETURN`, `MONTHLY_PASS` in integer paise) | `toll_rates` + `idx_unique_active_rate`, `rateService.js` (`effective_date <= todayIst`, `SCHEDULED`/`ACTIVE`/`EXPIRED`, zero & last-rate guards), `TollRatesPage.jsx` | `TC-RATE-01`, `PHASE2`, `PHASE3` |
| **FR-6** | Filterable Transaction History & Simulation Isolation | `GET /api/transactions` (date range, lane, search, payment mode, status), `TransactionsPage.jsx`, `simulationService.js` (`is_simulated = 1`, zero mutation of real FASTag balances) | `TC-REP-01`, `TC-SIM-01`, `PHASE1` |
| **FR-7** | Real-Time Alerts (`BLOCKED_VEHICLE`, `INSUFFICIENT_BALANCE`, `DUPLICATE_TRANSACTION`, `LOW_BALANCE`, `PAYMENT_FAILED`), WebSocket + Toast & Supervisor Override | `alerts` table, `alertService.js`, `websocket.js` (authenticated `/ws`), `WebSocketContext.jsx`, `tollService.js` (`verifySupervisorApproval`, `DUPLICATE_OVERRIDE` audit), `AlertsPage.jsx` | `TC-TOLL-01..06`, `PHASE2`, `PHASE3`, `WS-AUTH-01` |
| **FR-8** | IST Analytics, Role-Scoped Operator Shift Reports, Refunds & Export | `utils/dateTime.js` (IST `UTC+5:30`), `reportService.js` (`getOperatorShiftReport`, forced `operatorId` for `TOLL_OPERATOR`, refund exclusion), `DashboardPage.jsx`, `ReportsPage.jsx` | `TC-REP-01`, `PHASE1`, `PHASE2` |
| **FR-9** | Fast Vehicle Search & Category / Status Filtering + Append-Only Audit Logs | `GET /api/vehicles` (reg/tag/owner search + type/status filters), `VehiclesPage.jsx`, `audit_logs` triggers (`prevent_audit_logs_update`, `prevent_audit_logs_delete`), `systemRoutes.js` | `TC-VEH-01..02`, `PHASE3`, `rbac-and-security.test.js` |
| **FR-10** | Toll Lane Management (`OPEN`/`CLOSED`/`MAINTENANCE`) & Operator Lane Assignment | `toll_lanes` table, `laneService.js`, `tollService.js` (`LANE_NOT_OPEN`, `LANE_NOT_ASSIGNED`), `LanesPage.jsx` | `TC-TOLL-02`, `PHASE3` (`LANE_NOT_ASSIGNED`), `rbac-and-security.test.js` |

---

## 2. Non-Functional Requirements (`NFR-1` – `NFR-5`)

| NFR ID | Target Metric / Constraint | Implementation Guarantee | Verification |
|---|---|---|---|
| **NFR-1** | Receipt & tariff calculation under `< 2000 ms` | Indexed local SQLite queries + synchronous gateway simulation | Verified `< 2000 ms` in `rbac-and-security.test.js` |
| **NFR-2** | Strong Authentication, Production Secret Safety, Socket Security & Audit Immutability | `bcryptjs`, persistent random `JWT_SECRET_FILE`, `must_change_password` bootstrap flow, authenticated `/ws` (`4001` reject), immutable `audit_logs` triggers, `DEV`-only demo panel | `rbac-and-security.test.js`, `PHASE3` |
| **NFR-3** | Role-Based Desktop UI Usability & High-Contrast Printing | Shared `getVisibleNavItems(role)`, Tailwind responsive layout + `@media print` receipts & shift reports | `navigation.test.mjs`, Vite build |
| **NFR-4** | Zero Floating-Point Drift & ACID Financial Atomicity | Integer paise storage everywhere, `BEGIN IMMEDIATE ... COMMIT / ROLLBACK`, zero partial writes on error | `validators.test.js`, `rbac-and-security.test.js` |
| **NFR-5** | Portable Zero-Native-Addon Execution & Log/Backup Safety | Built-in `node:sqlite`, `node:test`, `bcryptjs`, `@rollup/wasm-node`; configurable `LOG_DIR` + rotation + fallback; `VACUUM INTO` backups | `npm.cmd run build` + `scripts/backup-db.ps1` |
