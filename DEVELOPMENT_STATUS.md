# Development Status — Toll Plaza Management System (SRS v2.0 & SPMP v1.0)

**Last Updated:** 2026-12-02  
**Author:** Aarya Raj (Techno Main Salt Lake)

## 1. Completed Modules
- [x] Pure Full-Stack Web Architecture (`React 18 + Vite + Tailwind CSS` frontend served standalone in dev or via Express static/SPA fallback in production; `electron/` removed)
- [x] Node.js 22 LTS & npm environment provisioned using built-in `node:sqlite`, `node:test`, `bcryptjs`, and `@rollup/wasm-node` (zero unsigned `.node` addons)
- [x] Complete SPMP & SRS Deliverables (`docs/ANALYSIS_AND_UML.md`, `docs/ARCHITECTURE_SPECIFICATION.md`, `docs/DATA_DICTIONARY.md`, `docs/COMPONENT_SPECIFICATION.md`, `docs/TEST_PLAN.md`, `docs/SRS_TRACEABILITY.md`, `docs/CHANGE_REQUESTS.md`, `docs/SRS_UPDATE_NOTES.md`, `docs/SPMP_UPDATE_NOTES.md`)
- [x] SQLite Relational Schema (`backend/src/db/schema.sql`), Safe Migrations & Idempotent Seed (`backend/src/db/seed.js`)
- [x] Security & RBAC (FR-1): `bcryptjs`, persistent random production `JWT_SECRET`, forced bootstrap password rotation, authenticated `/ws`, lockout, rate limiting, last-active-admin protection, plaza codes, API + React Router RBAC guards
- [x] Vehicle Registry & Filtering (FR-2, FR-9): Public Driver Self-Registration (`/register-vehicle` + Admin approve/reject), Admin-only FASTag Recharge + Ledger, `ACTIVE` / `BLOCKED` / `EXEMPT` / `INACTIVE` statuses, search & category filters
- [x] Dynamic Effective-Dated Toll Rate Engine (FR-5): `SCHEDULED` / `ACTIVE` / `EXPIRED`, integer paise math, zero-rate & last-active-rate guards
- [x] Toll Lanes (FR-10): `OPEN`, `CLOSED`, `MAINTENANCE` & Operator Lane Assignment Enforcement
- [x] Core Toll Collection Engine (FR-3, FR-4): Two-column operator-first web terminal, `CASH` tendered & live change due, `FASTAG` atomic deduction, `CARD`/`UPI` simulated gateway with PCI-safe last-4 PAN storage, zero-fee `EXEMPT` vehicle passage, 5-min duplicate warning + supervisor `ADMIN`/`ACCOUNTANT` credential override, strict unregistered vehicle rules, refunds, web-safe `@media print` receipts
- [x] Filterable History & Real-Time Alerts (FR-6, FR-7): Date range, lane, reg no, and payment mode filters; live `/ws` + toast alerts
- [x] IST (`UTC+5:30`) Analytics & Role-Scoped Reports (FR-8): "My Shift" dashboard & printable shift report for `TOLL_OPERATOR`; full analytics & IST CSV export for `ADMIN`/`ACCOUNTANT`
- [x] Live Traffic Simulation (`is_simulated = 1`, zero impact on real FASTag balances) & Explicit-Confirmation ANPR/RFID Demo
- [x] Responsive UI & Mobile Drawer: Hamburger slide-over navigation below `lg` (`1024px`), `overflow-x-auto` tables across all report & registry pages, unified emerald/amber/rose/sky theme badges
- [x] Append-Only Trigger-Protected `audit_logs`, Rotating Logs (`LOG_DIR`), & `VACUUM INTO` Database Backups (`GET /api/system/backup` and `scripts/backup-db.ps1`)

## 2. Build & Verification Status
- Backend Automated Tests (`npm.cmd --prefix backend test`): **54/54 PASSED** (4 suites: Unit 5/5, Integration/Acceptance 8/8, Master 35 Suite `TC_01`–`TC_35` 35/35, RBAC/Security/Gateway/WebSocket/Exempt/SPA 6/6)
- Frontend Automated Tests (`npm.cmd --prefix frontend test`): **7/7 PASSED** (2 suites: Formatters/ChangeDue 3/3, RBAC Nav Visibility 4/4)
- Frontend Production Build (`npm.cmd run build`): **PASSED** (`dist/index.html`, CSS & JS bundles generated cleanly)
- Express Static Production Mode (`backend/src/app.js`): Serves `frontend/dist` with React Router fallback for non-`/api` and non-`/ws` paths (verified via both integration test and live server + `/ws` production smoke test)
- Test Execution Matrix Deliverable: [TPMS_Final_Test_Execution_Report.xlsx](./TPMS_Final_Test_Execution_Report.xlsx) (`TC_01`–`TC_35`, 35/35 PASSED)

## 3. Known Limitations / Simulated Components
- **Bank / Payment Gateway & FASTag Settlement:** Simulated locally via `paymentGatewayService.js` (`UPI`/`CARD` deterministic hooks) and SQLite `fastag_ledger`; no live NPCI/bank network API is invoked.
- **RFID & ANPR Hardware:** Physical RFID readers and ANPR cameras are simulated with software workflows and explicit manual confirmation fallback.
- **Windows Application Control on `.node` Addons:** Unsigned `.node` native addons are blocked on this machine, so the project uses Node 22 built-in `node:sqlite`, `node:test`, `bcryptjs`, and `@rollup/wasm-node`.
