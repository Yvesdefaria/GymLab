# F115 — Equipment v2: classification, availability, and catalog
Objective: apply the user-approved equipment mapping end to end while preserving matching and persisted user data.
Branch: `feat/f115-equipment-v2` · Delivery: `ask-on-risk` · Runner: `npm test` + `npm run build` + F66 Python e2e. Forecast: about 200 authored lines plus generated catalog data; recheck after TDD inventory.

## Specs

- **S1 — User request**: «corrige todo f115»
- **S2 — Task clarity**: «ok, arregla el plan, da tareas paso a paso, muy detallado lo que debe hacer»
- **S3 — Approved equipment mapping (2026-12-04)**: add `fitball` for IDs `1147, 1242, 1243, 1504, 1529`; `balón medicinal` for `1030, 1431, 1432, 1433, 1469`; `trineo` for `1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653`; `disco` for `1272, 1414, 1415, 1507, 1508, 1559, 1727`; reclassify `1033, 1581, 1801` to existing `banda`. Keep all other 209 rows as `otro`; do not add a generic `rodillo` token.
- **S4 — Matching contract**: `Exercise.equipment` lists simultaneous requirements. Availability uses the shared subset helper `fits`; an empty available list means no filter. Exact exercise-equipment queries remain exact `includes` checks. `otro` remains an exact token, never a wildcard.
- **S5 — Data compatibility**: preserve the 52 curated seed records, the 209 retained `otro` records, user equipment in `gymlab-equipment`, custom exercises, and custom routines. Bump the public catalog version and seed version only as described in `gymlab-app/PLAN.md` F115; no Dexie schema bump for an enum-value-only change.
- **S6 — Product boundary**: do not modify home presets or redefine “home” versus “gym” equipment without a separate user decision. The gym preset currently derives from all equipment options; measure its impact before code changes. Do not implement F116 substitution behavior.
- **S7 — Evidence**: `docs/f115-equipment-audit.md` and `docs/f115-equipment-audit.csv` contain the baseline, exact source/runtime parity, row-level evidence, and approved mapping. The CSV has 237 unique `otro` rows; 28 proposed mappings are approved and 209 are approved to remain `otro`.

## Tasks

- **T1 — 115.1 Inventory and mapping approval** · Route: inline · Status: complete · Commit: pending.
- **T2 — 115.2 End-to-end implementation and tests** · Route: inline · Risk: item 1 (persisted seed data and user-owned preferences) · Status: pending · Commit: pending.
- **T3 — 115.3 Verification and closure** · Route: inline · Status: pending · Commit: pending.

## Log

- **L1 (2026-12-04)** — Original request: «has una auditoria a la f115, en busca de fallos posibles, posteriormente arregla las tareas y dejalas muy bien explicadas como para que no haya fallo o equivocacion a la hora de implementarlo, si necesatas preguntarme hazlo.»
- **L2 (2026-12-04)** — Research direction: «ninguno especifica, busca como lo hacen otras app parecidas y comparalo con lo que tenemos, si tienens dudas ,pregunta»
- **L3 (2026-12-04)** — Implementation authorization: «corrige todo f115»
- **L4 (2026-12-04)** — Mapping approval: the user answered «ok» to the exact token/ID proposal recorded in S3; implementation is authorized within S3, while home-versus-gym eligibility remains out of scope.
- **L5 (2026-12-04)** — Baseline: 52 curated + 821 expanded = 873 total; 237 `otro` rows, 0 in curated, exact 821/821 source/runtime match by `id + slug + externalId`.
- **L6 (2026-12-04)** — Engram task mirror is pending because current project resolution remains ambiguous. Local task state is authoritative until the workspace binding is resolved; no project-scoped memory was read or written.
