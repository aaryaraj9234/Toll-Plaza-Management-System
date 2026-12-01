# V-Model Test Plan & Test Cases

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)  
**Deliverable:** SPMP Deliverable 7 — Test Plan  

---

## 1. V-Model Verification Matrix

| Test Level | Target Scope | Framework | SRS Mapping |
|---|---|---|---|
| **Unit Tests** | Validators, currency/paise math, password policy, Indian reg-plate parser | Vitest | 3.3.1 Correctness, 3.3.5 Reusability |
| **Integration Tests** | Express APIs + SQLite transactions + RBAC + Alerts + Reports | Vitest + Supertest | 3.2.1 – 3.2.8, 3.3.6 Reliability |
| **Frontend Component Tests** | Login form validation, Toll Collection calculation UI, Protected routes | Vitest + React Testing Library | 3.3.4 Usability, 4.1 UI |
| **System / Acceptance Tests** | End-to-end Admin, Operator, FASTag, Alert (Blocked / Insufficient / 5-min Duplicate), Report & Simulation workflows | Vitest + Supertest | All SRS Functional Requirements |

---

## 2. Core Test Cases

1. **TC-AUTH-01:** Valid admin & operator login returns JWT and role permissions.
2. **TC-AUTH-02:** Invalid password fails with 401 and increments failed login counter; account locks after max attempts.
3. **TC-AUTH-03:** Toll Operator is denied access (`403`) to User Management and Rate Mutation endpoints.
4. **TC-VEH-01:** Admin creates valid vehicle (`WB02AB1234`); duplicate registration number is rejected (`409`).
5. **TC-VEH-02:** Invalid registration format is rejected (`400`).
6. **TC-RATE-01:** Admin creates Single & Return rates; duplicate active rate for same vehicle & journey type is rejected (`409`).
7. **TC-TOLL-01:** Cash toll collection on OPEN lane calculates exact active rate and generates unique receipt.
8. **TC-TOLL-02:** Toll collection on CLOSED or MAINTENANCE lane is rejected (`400`).
9. **TC-TOLL-03:** Blocked vehicle arrival is rejected (`403`) and creates a `BLOCKED_VEHICLE` alert in DB.
10. **TC-TOLL-04:** FASTag payment with sufficient balance atomically deducts balance, writes `fastag_ledger`, and creates transaction.
11. **TC-TOLL-05:** FASTag payment with insufficient balance fails (`402`), keeps balance unchanged (Reliability 3.3.6), and creates `INSUFFICIENT_BALANCE` alert.
12. **TC-TOLL-06:** Charging the same vehicle twice within 5 minutes triggers `DUPLICATE_TRANSACTION` alert (`409`).
13. **TC-REP-01:** Collection, vehicle-type, and lane-wise reports reflect accurate net totals excluding refunded/failed transactions.
14. **TC-SIM-01:** Simulation records are tagged `is_simulated = 1` and resetting simulation removes only simulated records, preserving operational data.
