# V-Model Test Plan & Test Cases

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 7 — Test Plan (V-Model)

---

## 1. V-Model Verification Matrix

Because Windows Application Control blocks unsigned native `.node` addons, all automated suites execute directly on **Node.js 22 built-in `node:test`** alongside **Supertest** (`npm.cmd --prefix backend test` and `npm.cmd --prefix frontend test`).

| Test Level | Target Scope | Framework | Executed Suites | SRS Mapping |
|---|---|---|---|---|
| **Backend Unit Tests** | Indian registration regex, strong password policy, integer paise arithmetic, date range validation | `node:test` + `assert/strict` | `backend/tests/unit/validators.test.js` (5 tests) | FR-2, FR-8, NFR-1 |
| **Frontend Unit Tests** | INR formatting (`formatPaise`), Indian reg parsing, `computeChangeDuePaise`, RBAC nav visibility (`getVisibleNavItems`) | `node:test` (`ESM`) | `frontend/src/tests/formatters.test.mjs` (3 tests), `frontend/src/tests/navigation.test.mjs` (4 tests) | FR-1, FR-4, NFR-3 |
| **API Integration & Acceptance** | Auth/lockout, vehicle CRUD & self-reg, effective-dated rates, toll flows (Cash/FASTag/UPI/Card), alerts, supervisor override, shift scoping, simulation isolation, IST dates, lane assignment, append-only audit logs | `node:test` + `supertest` | `backend/tests/integration/api.test.js` (8 suites covering TC-AUTH..PHASE3) | FR-1 – FR-10 |
| **Master 35 Acceptance Suite** | Mapped end-to-end verification of `TC_01` (`TPMS_AUTH_001`) through `TC_35` (`TPMS_SYS_002`) covering auth/lockout, RBAC, self-registration, toll modes, duplicate/idempotency, lanes, rates, refunds, alerts, IST reports/CSV escaping, simulation, ANPR, users, audit immutability & DB backup | `node:test` + `supertest` | `backend/tests/integration/master-35-tc.test.js` (35 tests) | FR-1 – FR-10, NFR-1 – NFR-4 |
| **Security, RBAC, Exempt & SPA Suite** | Full route-by-role RBAC matrix (`ADMIN`/`TOLL_OPERATOR`/`ACCOUNTANT`/401), gateway decline/timeout zero-partial-tx guarantees, `/ws` JWT auth (`4001` rejection & broadcast isolation), forced first-login password change, production `JWT_SECRET` persistence, `EXEMPT` vehicle zero-toll passage, Express static SPA fallback routing, `< 2000 ms` latency benchmark | `node:test` + `supertest` + `ws` | `backend/tests/integration/rbac-and-security.test.js` (6 comprehensive tests) | NFR-1, NFR-2, NFR-4, FR-2, FR-4 |

---

## 2. Core Test Cases (`54/54` Backend + `7/7` Frontend = `61/61` Automated Checks)

Also see [TPMS_Final_Test_Execution_Report.xlsx](../TPMS_Final_Test_Execution_Report.xlsx) for the complete `TC_01`–`TC_35` traceability, execution steps, API evidence, and bug-fix log.

### Core SRS Suites (`api.test.js` & `validators.test.js`)
1. **TC-AUTH-01..03:** Admin, Operator, and Accountant authentication, JWT issuance, account lockout after failed attempts, and role restriction (`403`).
2. **TC-VEH-01..02:** Valid vehicle creation (`WB02AB1234`), duplicate plate/tag rejection (`409`), format validation (`400`), and FASTag ledger credits.
3. **TC-RATE-01:** Rate creation in integer paise, duplicate active `(vehicle_type, journey_type, effective_date)` rejection (`409`), and historical rate preservation on transactions.
4. **TC-TOLL-01..06:** Cash collection on OPEN lane, CLOSED/MAINTENANCE lane rejection (`400`), BLOCKED vehicle rejection (`403` + `BLOCKED_VEHICLE` alert), atomic FASTag deduction, insufficient balance (`402` + `INSUFFICIENT_BALANCE` alert without deduction), 5-minute duplicate warning (`409` + `DUPLICATE_TRANSACTION`), and authorized refund reversal.
5. **TC-REP-01 & TC-SIM-01:** Refunds excluded from net collection reports; `is_simulated = 1` isolation and clean simulation reset.
6. **PHASE1-1.1..1.4:** Simulation never alters real FASTag balances (balance before == balance after reset); operator `403` on recharge and initial FASTag balance; `cashCollectedPaise` shortfall error and exact `change_due_paise`; `00:00–05:30 IST` boundary mapping to correct IST date.
7. **PHASE2-2.1..2.7:** Approved/declined/timeout UPI & Card gateway flows (last-4-only PAN storage, zero partial tx + `PAYMENT_FAILED` alert on failure); `TOLL_OPERATOR` forced to own `operatorId` on `/reports/summary`, `/reports/export/csv`, `/reports/shift`; future-dated rate inactive today and selectable after effective date; 5-min duplicate override requiring real `ADMIN`/`ACCOUNTANT` password + writing `DUPLICATE_OVERRIDE` audit log; public `/api/public/register-vehicle` (`DRV-REG-*` pending approval) + admin approve; unregistered vehicle blocked from `FASTAG` and requiring manual `vehicleType`.
8. **PHASE3-3.4..3.8:** Last active `ADMIN` protected (`LAST_ADMIN_PROTECTED`); zero-amount rate rejected; `updateRate` prevents zero active effective rates (`LAST_ACTIVE_RATE`); operator restricted to assigned lanes (`LANE_NOT_ASSIGNED`); SQLite triggers block `UPDATE`/`DELETE` on `audit_logs`; `LOW_BALANCE_THRESHOLD_INR` setting drives low-balance alert evaluation & unread counts exclude simulated alerts.

### RBAC, Gateway, Security, Exempt & SPA Suite (`rbac-and-security.test.js`)
9. **RBAC-MATRIX-01:** Verifies `401` when unauthenticated and exact `200/201` vs `403` authorization across `/api/users`, `/api/vehicles` (including `recharge`/`approve`/`reject`), `/api/rates`, `/api/lanes`, `/api/transactions` (`preview`/`create`/`refund`), `/api/simulation/*`, and `/api/system/{settings,audit-logs,backup,anpr/analyze}` (including file-backed `VACUUM INTO` backup).
10. **NO-PARTIAL-TX-01 & NFR-1-BENCH:** Confirms `0` rows inserted into `toll_transactions` or `fastag_ledger` and zero balance mutation on maintenance lane, blocked vehicle, unregistered FASTag attempt, cash shortfall, card/UPI decline/timeout/invalid inputs; verifies end-to-end preview + Card payment + receipt fetch completes under `2000 ms`, plus successful UPI, CASH, and FASTag flows.
11. **WS-AUTH-01:** Verifies `/ws` rejects bad query tokens and bad `AUTH` messages with close code `4001`, never sends `TRANSACTION_CREATED` broadcasts to unauthenticated sockets, and delivers broadcasts to both `?token=` and `{ type: 'AUTH', token }` authenticated sockets.
12. **FIRST-LOGIN-01:** Verifies `FORCE_ADMIN_PASSWORD_CHANGE=true` blocks protected routes (`403 PASSWORD_CHANGE_REQUIRED`) until `/api/auth/change-password` succeeds.
13. **PROD-SECRET-01:** Verifies `NODE_ENV=production` without `JWT_SECRET` generates and persists a random secret in `JWT_SECRET_FILE` consistently across restarts.
14. **EXEMPT-SPA-01:** Verifies `EXEMPT` vehicles calculate `0` toll fee (`isExempt: true`, `discount_paise = base_amount_paise`, `payment_reference = 'EXEMPT-PASS'`), and verifies Express `staticDir` serves `index.html` for React Router routes (`/`, `/collect`) while keeping `/api/*` `404` behavior intact.

### Frontend Unit Suites (`frontend/src/tests/`)
15. **FE-FMT-01..03:** Indian Rupee `formatPaise()` output, `normalizeRegNumber`/`validateRegNumber`, and `computeChangeDuePaise()` shortfall handling.
16. **FE-NAV-01..04:** Exact route visibility for `ADMIN` (13 routes), `TOLL_OPERATOR` (no `/users` or `/audit-logs`), `ACCOUNTANT` (no `/users`, `/collect`, `/lanes`, `/simulation`, `/anpr-rfid`), and unauthenticated/unknown roles (`[]`).
