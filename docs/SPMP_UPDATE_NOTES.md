# SPMP v0.1 Execution & Methodology Notes

**Project:** Toll Plaza Management System  
**Author:** Aarya Raj (Techno Main Salt Lake)

1. **V-Model Toolchain Adaptation (Windows Smart App Control):** Windows Enterprise/Smart App Control blocks unsigned `.node` native C++ binaries (including prebuilt native SQLite drivers and Vitest native worker bindings). In full fidelity to the V-Model test levels in SPMP v0.1, the project uses Node.js 22's built-in `node:sqlite`, built-in `node:test` runner, `supertest`, pure-JS `bcryptjs`, and `@rollup/wasm-node` for zero-native-addon portability.
2. **Configuration & Release Packaging:** Electron packaging (`electron/package.json`) uses `electron-builder` NSIS x64 output (`release/`) without bundled dev `.db`/`.log` artifacts. Packaged builds automatically isolate runtime state inside Windows `app.getPath('userData')` (`toll_plaza.db`, `logs/`, and `.jwt_secret`) with `SEED_DEMO_DATA=false` and `NODE_ENV=production`.
3. **Verification Status:** All 18 backend tests (unit, integration, RBAC, security, WebSocket, and latency checks) and all 7 frontend unit tests execute via `npm.cmd --prefix backend test` and `npm.cmd --prefix frontend test` with 100% pass rate alongside Vite production bundling (`npm.cmd --prefix frontend run build`).
4. **Deliverable Index (`docs/`):**
   - [ANALYSIS_AND_UML.md](./ANALYSIS_AND_UML.md) — Use Cases (5 actors), DFD Levels 0/1/2, Class Diagram, Sequence & State Diagrams.
   - [ARCHITECTURE_SPECIFICATION.md](./ARCHITECTURE_SPECIFICATION.md) — 3-Tier Electron Architecture, ER Diagram (10 tables), V-Model Mapping.
   - [DATA_DICTIONARY.md](./DATA_DICTIONARY.md) — Full column/constraint/trigger dictionary.
   - [COMPONENT_SPECIFICATION.md](./COMPONENT_SPECIFICATION.md) — Backend, Frontend, and Electron module inventory.
   - [TEST_PLAN.md](./TEST_PLAN.md) — Executed V-Model verification plan (`node:test`).
   - [SRS_TRACEABILITY.md](./SRS_TRACEABILITY.md) — `FR-1..FR-9` & `NFR-1..NFR-5` matrix.
   - [CHANGE_REQUESTS.md](./CHANGE_REQUESTS.md) — `CR-01..CR-10` audit log.
   - [SRS_UPDATE_NOTES.md](./SRS_UPDATE_NOTES.md) — Alignment notes against external `SRS v1.0`.
