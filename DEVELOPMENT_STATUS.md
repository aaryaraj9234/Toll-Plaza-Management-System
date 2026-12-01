# Development Status — Toll Plaza Management System (SRS v1.0 & SPMP v0.1)

**Last Updated:** 2026-12-01  
**Author:** Aarya Raj (Techno Main Salt Lake)

## 1. Completed Modules
- [x] Node.js 22 LTS & npm environment provisioned using built-in `node:sqlite`, `node:test`, `bcryptjs`, and `@rollup/wasm-node` (zero unsigned `.node` addons)
- [x] Complete SPMP & SRS Deliverables (`docs/ANALYSIS_AND_UML.md`, `docs/ARCHITECTURE_SPECIFICATION.md`, `docs/DATA_DICTIONARY.md`, `docs/COMPONENT_SPECIFICATION.md`, `docs/TEST_PLAN.md`, `docs/SRS_TRACEABILITY.md`, `docs/CHANGE_REQUESTS.md`, `docs/SRS_UPDATE_NOTES.md`, `docs/SPMP_UPDATE_NOTES.md`)
- [x] SQLite Relational Schema (`backend/src/db/schema.sql`), Safe Migrations & Idempotent Seed (`backend/src/db/seed.js`)
- [x] Security & RBAC: `bcryptjs`, persistent random production `JWT_SECRET`, forced bootstrap password rotation, authenticated `/ws`, lockout, rate limiting, last-active-admin protection, plaza codes
- [x] Vehicle Registry, Public Driver Self-Registration (`/register-vehicle` + Admin approve/reject) & Admin-Only FASTag Recharge + Ledger
- [x] Dynamic Effective-Dated Toll Rate Engine (`SCHEDULED` / `ACTIVE` / `EXPIRED`, integer paise math, zero-rate & last-active-rate guards)
- [x] Toll Lanes (`OPEN`, `CLOSED`, `MAINTENANCE`) & Operator Lane Assignment Enforcement
- [x] Core Toll Collection Engine (`CASH` tendered & live change due, `FASTAG` atomic deduction, `CARD`/`UPI` simulated gateway with PCI-safe last-4 PAN storage, 5-min duplicate warning + supervisor `ADMIN`/`ACCOUNTANT` credential override, strict unregistered vehicle rules, refunds, printable digital receipts)
- [x] IST (`UTC+5:30`) Analytics & Role-Scoped Reports ("My Shift" dashboard & printable shift report for `TOLL_OPERATOR`; full analytics & IST CSV export for `ADMIN`/`ACCOUNTANT`)
- [x] Live Traffic Simulation (`is_simulated = 1`, zero impact on real FASTag balances) & Explicit-Confirmation ANPR/RFID Demo
- [x] Append-Only Trigger-Protected `audit_logs` (paginated + action/date filters), Rotating Logs (`LOG_DIR`), & `VACUUM INTO` Database Backups (`GET /api/system/backup` and `scripts/backup-db.ps1`)
- [x] Electron Desktop Shell (`electron/main.js`, `electron/preload.js`) with isolated `userData` storage in packaged mode

## 2. Build & Test Status
- Backend Automated Tests (`npm.cmd --prefix backend test`): **18/18 PASSED** (3 suites: Unit, Integration/Acceptance, RBAC/Security/Gateway/WebSocket)
- Frontend Automated Tests (`npm.cmd --prefix frontend test`): **7/7 PASSED** (2 suites: Formatters/ChangeDue & RBAC Nav Visibility)
- Frontend Production Build (`npm.cmd --prefix frontend run build`): **PASSED**

## 3. Known Limitations / Simulated Components
- **Bank / Payment Gateway & FASTag Settlement:** Simulated locally via `paymentGatewayService.js` (`UPI`/`CARD` deterministic hooks) and SQLite `fastag_ledger`; no live NPCI/bank network API is invoked.
- **RFID & ANPR Hardware:** Physical RFID readers and ANPR cameras are simulated with software workflows and explicit manual confirmation fallback.
- **Code Signing:** Windows NSIS installers generated in `release/` are unsigned (`cscInfo=null`) for academic/development distribution.
- **Windows Application Control on `.node` Addons:** Unsigned `.node` native addons are blocked on this machine, so the project uses Node 22 built-in `node:sqlite`, `node:test`, `bcryptjs`, and `@rollup/wasm-node`.
