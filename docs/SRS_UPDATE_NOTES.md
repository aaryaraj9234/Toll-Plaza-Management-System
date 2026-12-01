# SRS v2.0 Implementation & Alignment Notes

**Project:** Toll Plaza Management System (v1.0.0)  
**Author:** Aarya Raj (Techno Main Salt Lake)

This note documents how the full-stack web implementation fulfills **SRS v2.0 & SPMP v1.0** without modifying external Word (`.docx`) submission artifacts:

- **Role Matrix Alignment:** Supports **Administrator** (`ADMIN`), **Toll Operator** (`TOLL_OPERATOR`), **Accountant** (`ACCOUNTANT`: read-only Dashboard, Transactions, Reports & Audit Logs, refund & override supervision; denied User Management, Rate mutations, and Lane controls), and **Vehicle Driver** (public `/register-vehicle` self-registration).

1. **Supported Payment Modes (FR-4):** Supports `CASH` (with `cash_collected_paise` tendered input, validation against shortfall, and live `change_due_paise` on checkout & receipt), `FASTAG` (atomic wallet deduction + `fastag_ledger`), `UPI`, and `CARD` (routing through `backend/src/services/paymentGatewayService.js`). Full card PANs and CVVs are never stored or logged; only the last 4 digits (`PGW-CARD-<last4>-<hex>`) are saved.
2. **Gateway Failure & Alert Safety (FR-4, FR-7):** Declined (`0000` / `decline@*` / `fail@*`) or timed-out (`9999` / `timeout@*`) requests return clear HTTP `402` / `504` responses, emit a `PAYMENT_FAILED` alert, write zero rows to `toll_transactions`, and leave vehicle FASTag balances untouched.
3. **5-Minute Duplicate Passage Override (FR-7):** Duplicate charges within the configured window (`DUPLICATE_WINDOW_MINUTES`, default `5`) raise a `DUPLICATE_TRANSACTION` alert and return `409 DUPLICATE_TOLL_WARNING`. Overriding requires live server-side verification of an `ADMIN` or `ACCOUNTANT` username and password and writes an immutable `DUPLICATE_OVERRIDE` audit record.
4. **Driver Self-Registration & Unregistered Vehicle Handling (FR-2, FR-3):** Public route `/register-vehicle` (`POST /api/public/register-vehicle`, rate-limited) creates an `INACTIVE` pending vehicle record returning confirmation ID `DRV-REG-xxxxx` for Admin approval or rejection. Unregistered vehicles at toll lanes cannot pay by `FASTAG`, require explicit manual vehicle-type confirmation (`TollCollectionPage.jsx` & `AnprRfidPage.jsx`), and display `Unregistered vehicle` on receipts.
5. **Operator Shift Scoping & IST Consistency (FR-8):** `TOLL_OPERATOR` queries to `/api/reports/summary`, `/api/reports/export/csv`, `/api/reports/dashboard`, and `/api/reports/shift` are strictly scoped to `req.user.id`. All operational "today" metrics, CSV timestamps, and effective-dated rate lookups use India Standard Time (`UTC+5:30`).
6. **Hardware & Banking Boundary (SRS Section 3.6):** Physical RFID/ANPR hardware and live NPCI/bank endpoints are simulated locally via SQLite ledgers, deterministic gateway hooks, filename pattern extraction demos, and explicit manual entry fallbacks.
