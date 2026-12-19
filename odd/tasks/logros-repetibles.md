Objective: Add durable repeatable achievement claims for selected consistency cycles while keeping the local-first design portable to a future backend.
Branch: `feat/logros-repetibles` | Delivery: `ask-on-risk` | Runner: `npm test`, `npm run build`, Python Playwright e2e

## Specs

### S1 — Repeatable consistency achievements

The user asked for achievements “que los logros se pudieran conseguir mas de una vez”, “para que el usuario se motive a ser constante” and to “enfocarlo a logros dificiles/constancia”.

Scope: selected existing consistency achievements may produce more than one durable claim by cycle/run. Existing unique achievements keep their current criteria. No escalating prestige levels.

Acceptance: a new eligible cycle can produce a new claim for the same achievement; the same cycle cannot produce a duplicate.

Checks: pure domain tests for thresholds, cycle keys, run blocks, and idempotency.

### S2 — Future-backend portability

The user requires that “lo que hagamos ahora debe funcionar para cuando tengamos backend, asi sera mas sencillo migrar cuando toque”.

Scope: keep the domain contract independent of Dexie/React, use a deterministic natural claim key, and put persistence behind a repository interface. Do not implement backend, authentication, remote sync, or server validation in this feature.

Acceptance: the claim contract can be persisted by the local adapter now and mapped to a future owner-scoped server uniqueness constraint later. Do not describe `SYNC_TABLES` as implementing remote sync.

Checks: domain imports remain pure; local repository enforces duplicate prevention by natural key.

### S3 — Focused subtasks

The user asked to “dividelo en subtareas para asi tener un mejor foco en lo que hay que hacer”.

Scope: implement task-by-task in the order below with code, tests, and docs for each behavior together.

Acceptance: each task has stable ID, linked spec, route/status, verification, and commit evidence in this document.

Checks: update this logbook after each task; do not mark a task complete without observed checks.

### S4 — Unreachable achievements excluded

The user requested “para el caso de logros inalcanzables de momento dejalos fuera y despues vemos que hacemos con ello”.

Scope: do not make achievements without a current completion signal repeatable. `guias-completas` remains unchanged and out of this feature. Do not add new unlock sources.

Acceptance: no new behavior depends on unavailable completion signals.

Checks: tests cover the in-scope pilot only; verify no catalog IDs or unrelated criteria were changed.

### S5 — Reviewed design before implementation

The user requested “revisa este plan en busqueda de fallos o mejoras antes de implementarlo” and then “haz los cambios necesarias para hacer el spec y empezar a implementar”.

Scope: this spec incorporates the plan review. Implementation remains gated on the user's approval of the written design.

Acceptance: user approves this spec before the implementation plan and any source-code change.

Checks: builder-check complete; review findings resolved or explicitly listed for the user.

### S6 — Mapa aprobado 24/12 (cuatro tipos)

El usuario aprobó el diseño el **2026-12-07**, registrado en `PLAN.md`, «Repetición de logros — rediseño (2026-12-07)»: «Reparto final: **24 repetibles y 12 de una sola vez**. La chapa no muestra número; el `×N` vive en el detalle/modal».

Scope: cuatro tipos — período (`day:`/`week:`/`month:`), bloque/racha (`run:<unit>:<inicio>:<bloque>`), acumulación (`total:<N>`) y evento (`pr-10kg:exercise:<exerciseId>:<kg>`) — sobre `claimKey = ${id}:${cycleKey}`, con `${id}:once` para los de una sola vez. Los claims legacy (`${id}:once`, `${id}:legacy:<N>`) de un logro que pasa a repetible se conservan y siguen contando para el `×N`; nada los migra y `onceCandidates` salta los ids con política. Decisión cerrada: «La base de las políticas acumulativas se captura **al activar** (`meta.achievementCumulativeBase`): no se premia el historial previo y se evita una cascada de reclamos.»

Acceptance: la spec `2026-12-06-logros-repetibles-por-ciclo-design.md` (sección «Revisión 2026-12-11») y este logbook describen el mismo mapa y las mismas claves que el código.

Checks: las claves citadas coinciden con `domain/achievementClaims.ts` (`:141`, `:276`, `:299`, `:325`, `:329`) y `data/achievementClaimsBootstrap.ts` (`:24-25,56`).

### S7 — Paso 2 y paso 3 (aceptación por familia)

`PLAN.md` deja pendiente: «**Paso 2 · período y bloque**: extender `CycleMeasure` (proteína, distancia, segundos de cardio, sesión máxima del día) y `RunMeasure` (días con 10k, días entrenados); cargar las 14 políticas de período/bloque del mapa; barra por ciclo.» y «**Paso 3 · evento PR**: motor de hitos por ejercicio con base en el récord actual, clave `pr-10kg:exercise:<id>:<kg>`, sin barra.», más «Actualizar los textos i18n de los logros transformados («en un día», «cada semana», «por bloque»)» y «e2e de una acumulación real (p. ej. `sesiones-50`) y de la base persistida; revisar el modal con reclamos acumulados.»

Scope: cada sub-tarea entrega medida + política(s) + tests puros de dominio + copy es/en del logro transformado + barra por ciclo. El evento `pr-10kg` sale sin barra y con `×N` en el detalle.

Acceptance: los 24 ids del mapa aprobado tienen política, el copy dice la repetición de forma explícita y el e2e cubre una acumulación real con base persistida.

Checks: `npm test` y `npm run build` verdes por sub-tarea; e2e `test_f158_claims.py` ampliado en T11. Decisión abierta fuera de T9: el evento no puede derivar kg reales en peso corporal, asistidos ni unilaterales (F154.6 diferida; peso corporal = `weight <= 0` en `domain/progression.ts:116`); T10 la registra antes de código.

## Tasks

| ID | Spec | Task | Route | Status | Commit |
|---|---|---|---|---|---|
| T0 | S1–S5 | Approve reviewed design; write implementation plan after approval. | inline | done | `1a62bbd0` (plan) |
| T1 | S1–S2 | Define pure claim contract, repeat policies, deterministic period/run keys, and current-cycle progress; add domain tests. | inline | done | `5660882d` |
| T2 | S2 | Add typed Dexie claim table and repository interface/adapter with atomic `claimIfAbsent`; add repository tests. Risk: item 1 (new persisted claim records). | inline | done | `bb3e3368` |
| T3 | S1–S4 | Add idempotent legacy bootstrap, preserving unlocked achievements, existing counts, variants, and activation boundary. Risk: item 1 (persisted-state migration). | inline | done | `963cda49` |
| T4 | S2–S4 | Integrate backup replace/merge and factory reset semantics for claims; cover legacy backups. Risk: item 1 (restore/reset changes stored records). | inline | done | `467c3a38` |
| T5 | S1–S4 | Connect provider/evaluation to claim insertion; keep prior claims durable and celebrate only newly inserted claims. | inline | done | `0d0760e3` |
| T6 | S1 | Show cycle progress and repeat interval in achievement detail/gallery; preserve current medal and accessibility behavior; update es/en. | inline | done | `c65db29f` |
| T7 | S1–S5 | Add focused end-to-end coverage; run complete suite/build and required review/verification. | inline | done | `2a8c8df6` |
| T8 | S6 | Paso 1 · acumulación: motor `cumulative` (`{ measure, step }`), las 9 políticas de acumulación, base en `meta.achievementCumulativeBase` (sin pisar políticas existentes), medidas `daysSinceFirstWorkoutTotal` y `readMeasure`, i18n `achievements.cycle.total` / `achievements.detail.repeatCumulative` y contrato e2e `data-times-earned` / `data-open-achievement`. | inline | done | `80cc1725` |
| T9 | S6–S7 | Paso 2 · período y bloque: extender `CycleMeasure`/`RunMeasure` y cargar las 9 políticas pendientes del mapa con barra por ciclo y copy es/en. Partir en T9a–T9c al empezar. | inline | done (T9a–T9c) | `c4041162`, `4ccb37af`, `3ca5b377` |
| T9a | S6–S7 | Pasos: `cincuenta-mil-semana` (semana, 50k), `maraton` (día, 42k), `racha-7-dias` y `racha-30-dias` (run de días con 10k). | inline | done | `c4041162` |
| T9b | S6–S7 | Nutrición: `nutricion-proteina` (día, 150 g) con medida de proteína por día. | inline | done | `4ccb37af` |
| T9c | S6–S7 | Entreno: `entreno-90min` (día, sesión ≥90 min), `entreno-5-dias` (5 días seguidos), `entreno-12-semanas` (12 semanas), `racha-4` (4 semanas cumplidas). | inline | done | `3ca5b377` |
| T10 | S6–S7 | Paso 3 · evento `pr-10kg` por ejercicio e hito, clave `pr-10kg:exercise:<id>:<kg>`, sin barra, base = récord actual al activar; solo series con peso > 0 (L20, L24). | inline | done (pending commit) | — |
| T11 | S7 | e2e de una acumulación real + base persistida + modal con reclamos acumulados. | inline | done | `tests/e2e/test_t11_acumulacion.py` (saneamiento T10) |

### Subtareas del paso 2 (T9)

Partir por familia de medida al empezar. La barra y el intervalo ya son genéricos (`REPEAT_POLICIES` → `currentCycleProgress`/`cycleProgressForAll`, T6/L14), así que cada sub-tarea sólo añade medida, política(s), tests y copy.

**T9a — Pasos (período y racha).** `cincuenta-mil-semana` y `maraton` reutilizan `CycleMeasure: 'steps'` con unidad `week`/`day`; `racha-7-dias` y `racha-30-dias` necesitan una `RunMeasure` de días con ≥10.000 pasos (`blockSize` 7 y 30) derivada de `stepsByDay` (última escritura del día, regla de L18).

| id | es (actual → nuevo) | en (actual → nuevo) |
|---|---|---|
| `cincuenta-mil-semana` | «Suma 50.000 pasos en una semana.» → «Cada semana con 50.000 pasos.» | «Total 50,000 steps in a week.» → «Every week with 50,000 steps.» |
| `maraton` | «Logra 42.000 pasos en un día.» → «Cada día con 42.000 pasos.» | «Hit 42,000 steps in one day.» → «Every day with 42,000 steps.» |
| `racha-7-dias` | «Cumple 10.000 pasos 7 días seguidos.» → «Cada bloque de 7 días seguidos con 10.000 pasos.» | «Hit 10,000 steps 7 days in a row.» → «Every block of 7 straight days with 10,000 steps.» |
| `racha-30-dias` | «Cumple 10.000 pasos 30 días seguidos.» → «Cada bloque de 30 días seguidos con 10.000 pasos.» | «Hit 10,000 steps 30 days in a row.» → «Every block of 30 straight days with 10,000 steps.» |

Tests: 9.999 vs 10.000 pasos en un día; 49.999 vs 50.000 en semana; 41.999 vs 42.000 en día; 6 de 7 días (y 29 de 30) no reclaman; 13/14 días dan un solo bloque; run roto reinicia; frontera de activación; mismo ciclo no duplica.

**T9b — Nutrición.** `nutricion-proteina` (día, 150 g) necesita `CycleMeasure` de proteína diaria (hoy `maxDailyProteinG` es el máximo histórico, no por fecha).

| id | es (actual → nuevo) | en (actual → nuevo) |
|---|---|---|
| `nutricion-proteina` | «Suma 150 g de proteína en un día.» → «Cada día con 150 g de proteína.» | «Hit 150 g of protein in a single day.» → «Every day with 150 g of protein.» |

Tests: 149 vs 150 g en un día; dos días que cumplen dan dos claims; día sin comidas; frontera de activación; sin duplicado.

**T9c — Entreno.** `entreno-90min` necesita `CycleMeasure` de la sesión más larga **del día** (hoy `longestSessionMin` es el máximo histórico); `entreno-5-dias` necesita una `RunMeasure` de días entrenados; `entreno-12-semanas` reutiliza `workoutWeeks` con `blockSize: 12`; `racha-4` usa un **umbral fijo de 3+ sesiones por semana** (decisión del usuario, L20), no el objetivo semanal del plan: una `RunMeasure` de semanas con ≥3 sesiones y `blockSize: 4`.

| id | es (actual → nuevo) | en (actual → nuevo) |
|---|---|---|
| `entreno-90min` | «Completa una sesión de 90 minutos o más.» → «Cada día con una sesión de 90 minutos o más.» | «Complete a session of 90+ minutes.» → «Every day with a 90+ minute session.» |
| `entreno-5-dias` | «Entrena 5 días seguidos.» → «Cada bloque de 5 días seguidos entrenando.» | «Train 5 days in a row.» → «Every block of 5 straight training days.» |
| `entreno-12-semanas` | «Suma 12 semanas seguidas con al menos una sesión.» → «Cada bloque de 12 semanas seguidas con al menos una sesión.» | «Keep at least one session per week for 12 straight weeks.» → «Every 12-week block with at least one session per week.» |
| `racha-4` | «Entrenaste 3+ veces por semana durante 4 semanas seguidas.» → «Cada bloque de 4 semanas con 3+ entrenos por semana.» | «Trained 3+ times a week for 4 consecutive weeks.» → «Every 4-week block with 3+ sessions per week.» |

Tests: 89 vs 90 min en la sesión del día; 4 vs 5 días seguidos; 11 vs 12 semanas; semana que no cumple el mínimo del plan rompe el run; frontera de activación; sin duplicado.

**T10 — decisión abierta antes de código.** El evento necesita kg reales por ejercicio; peso corporal, asistidos y unilaterales no los tienen (F154.6 diferida; `weight <= 0` en `domain/progression.ts:116`). Decidir si se excluyen esos ejercicios o si se usa otra señal antes de implementar.

## Log

### L1 — Original request

“como has podido observar , me gustaria que los logros se pudieran conseguir mas de una vez, para que el usuario se motive a ser constante, actualmente se puede pero los criterios son mas bien aplicables una vez , por lo que me gustaria enfocarlo a logros dificiles/constancia , propon y vemos como abordarlo”

### L2 — Backend portability and scope

“ok, pero ten en cuenta que lo que hagamos ahora debe funcionar para cuando tengamos backend, asi sera mas sencillo migrar cuando toque, me gustan las propuesta que me has dado, dividelo en subtareas para asi tener un mejor foco en lo que hay que hacer, para el caso de logros inalcanzables de momento dejalos fuera y despues vemos que hacemos con ello”

### L3 — Plan review

“revisa este plan en busqueda de fallos o mejoras antes de implementarlo”

### L4 — Specification and implementation request

“haz los cambios necesarias para hacer el spec y empezar a implementar”

### L5 — Planning evidence

The current `SYNC_TABLES` installs local `uid`/`updatedAt` hooks only; it is not a remote sync implementation. Current achievement counters are stored in meta, and backup import has replace/merge semantics that must explicitly account for the new claims table.

### L6 — Design review calls

- The first repeatable pilot covers weekly volume, daily steps, monthly steps, four-week workout consistency, and seven consecutive meal-logging days.
- `entreno-5-dias` is not made repeatable because its current criterion rewards five consecutive workout days. `racha-4` is deferred from repeat behavior because its threshold depends on the current active plan, not a historical per-week plan target.
- `guias-completas` remains unchanged and out of scope because no completion signal exists.
- Claims are durable once awarded; source-data edits/deletes do not revoke claims. Factory reset clears claims; replace-import replaces them.
- Existing installations start repeatable cycles at the next full eligible cycle; pre-activation periods do not award repeat claims.
- These are design defaults pending user approval; no product code has been changed.

### L7 — Builder check

A fresh read-only builder-check reviewed the complete spec and found no unanswered questions that would materially change the implementation plan. The reviewer did not inspect source feasibility; the parent spot-checked the cited domain, persistence, backup, and sync-hook contracts against the repository. Spec remains pending user approval; no source code has been changed.

### L8 — T1 execution and review

The user approved the written design and asked to start task by task. T1 implemented the pure claim contract, repeat policies, deterministic cycle/run keys, and current-cycle progress.

- Observed checks: focused `achievementCycleStats` + `achievementClaims` **18 tests green**; full suite **292 files / 2544 passed + 1 skipped**; `npm run build` exit 0 (real `tsc -b`).
- Native review `review-54fb5c536de3b1c2` (reliability, medium): one CRITICAL deterministic finding (`currentRunLength` reset weekly runs mid-week). Refuter corroborated; one bounded correction fixed the weekly reference to `weekStartKey(today)` and added the Tuesday regression assertion. Targeted validator passed; review **approved + acknowledged** (authority burned).
- Commit `5660882d` holds T1. Plan commit `1a62bbd0`.
- Advisory findings (non-blocking, informational) are recorded below as follow-ups; they never reopen this candidate.

### L9 — T2 execution and review

T2 added the Dexie claim table, repository contract/adapter, v22 migration, and backup coverage.

- Observed checks: focused repo/backup/upgrade/reset/uid tests **39 green**; full suite **293 files / 2553 passed + 1 skipped**; `npm run build` exit 0.
- Implemented: `AchievementClaimRow`, `AchievementClaimRepository`/`ClaimInsertResult`, `achievementClaims` in the Dexie schema, v22 migration with `&claimKey`, `achievementClaimRepo` with atomic `claimIfAbsent`, and `achievementClaims` in `ALL_TABLES`.
- **Deviation:** `achievementClaims` is **not** in `SYNC_TABLES`. `backfillUidV7` (v21) iterates that list and the table is born in v22, so including it breaks the v21 upgrade transaction. The repository sets `uid`/`updatedAt`; a future sync list can include it after the v22 boundary.
- Commit `bb3e3368` holds T2.
- Review attempt: the reviewer returned 2 findings (backup coverage gap; missing mixed-batch/zero-candidate tests), but the OpenCode transport refused the result with `reviewer_result_not_admissible` and then `lens_already_in_progress` on every relaunch. The canonical defect is `Gentleman-Programming/gentle-ai#6368` (same 5.1.0, same observable); an occurrence comment with sanitized evidence was added: https://github.com/Gentleman-Programming/gentle-ai/issues/6368#issuecomment-7466871461. The candidate review was declined per the user's explicit choice to report and continue.
- The two reviewer findings were fixed before commit: `achievementClaims` is now in `ALL_TABLES` (30 backup tables) and the repository suite covers a mixed batch plus the empty-candidate path.

### L10 — T3 execution and verification

T3 added the legacy bootstrap and the activation boundary.

- Observed checks: focused bootstrap **18 tests green**; full suite **294 files / 2571 passed + 1 skipped**; `npm run build` exit 0.
- Implemented: `domain/achievementKeys.ts` (keys moved out of hooks; re-exported for compatibility), `data/achievementClaimsBootstrap.ts` with `legacyClaimsFromState` and `ensureAchievementClaimsBootstrapped`.
- Legacy policy: repeatables keep `legacy:1..N`; one-time achievements use `${id}:once` so the future `once` evaluation cannot re-award them; extra counts are preserved as `legacy:2..N`. Missing/zero/negative/non-finite counts fall back to 1; a huge finite count is clamped to `MAX_LEGACY_CLAIMS=100`.
- Activation is written before claims, reused on retry, and never overwritten; a fresh install sets activation without inserting claims.
- Native review unavailable: the known Gentle AI #6368 transport defect still blocks the OpenCode review cycle. No new occurrence comment was added (already reported). Independent read-only verification with `gentle-ai-verify` found **no blockers**; its A1–A4 advisories were fixed (clamp, invalid counts, retry-after-failure, `once`-key coupling test).
- Commit `963cda49` holds T3.

### L11 — Session close and resume (2026-12-06)

- Branch `feat/logros-repetibles`; no uncommitted changes. T1–T3 code: `5660882d`, `bb3e3368`, `963cda49`. Docs: `1a62bbd0` (plan), `baf4fbcc` (T1), `3901164a` (T2), `4217609d` (T3).
- Current evidence: full suite **294 files / 2571 passed + 1 skipped**; `npm run build` exit 0.
- Next task: **T4**. Open product decision before code: merge-import from a legacy backup without a claims table — rebuild legacy claims from its meta or only union claims present. Document the decision here first.
- T4 touch points: `src/data/backup.ts`, `src/data/achievementClaimsBootstrap.ts` if a rebuild helper is needed, `tests/unit/data/backup.test.ts`; factory reset already clears `db.tables`.
- Known blocker: Gentle AI #6368 (`reviewer_result_not_admissible` → `lens_already_in_progress`) on OpenCode 5.1.0. Occurrence: https://github.com/Gentleman-Programming/gentle-ai/issues/6368#issuecomment-7466871461. Do not add another occurrence per task; use independent verification and record the result.
- Resume commands:

```bash
cd gymlab-app
git switch feat/logros-repetibles
git status --short
npx vitest run tests/unit/data/backup.test.ts tests/unit/data/achievementClaimsBootstrap.test.ts
npm test
npm run build
```

### L12 — T4 execution and verification (2026-12-07)

- Product decision (user, 2026-12-07): merge-import from a legacy backup without a claims table **rebuilds legacy claims from its meta** and unions them by natural key with the current claims. Reason: after T5, claims are the read model, so a merge that ignored the backup's legacy meta would silently lose the backup's achievements.
- Implemented in `src/data/backup.ts`: `achievementClaims` skipped by the generic loop. New-format backup → replace restores the file's rows verbatim (uid preserved) and merge goes through `achievementClaimRepo.claimIfAbsent` (union by `claimKey`; foreign id/uid never copied). Legacy backup with `meta` → replace clears claims, deletes the activation key (fresh boundary) and rebuilds; merge rebuilds and keeps the existing activation. Merge drops rows without a natural key.
- Found and fixed a real defect: merge previously `bulkPut` foreign rows, so a backup from another device hit `ConstraintError` on `&claimKey`/`&uid`. The new `tests/unit/data/backupClaims.test.ts` (real Dexie) reproduced it at RED.
- Hardened `ensureAchievementClaimsBootstrapped`: a hand-edited backup with invalid `unlockedAchievements`/`achievementCounts` types no longer aborts the whole import (validated at the boundary, falls back to empty state).
- Factory reset unchanged: it already iterates `db.tables`, which includes `achievementClaims` and clears the activation key with `meta`.
- Observed checks: focused backup/claims/bootstrap/reset **41 green**; full suite **295 files / 2579 passed + 1 skipped**; `npm run build` exit 0.
- Native review unavailable (Gentle AI #6368, same 5.1.0). Independent `gentle-ai-verify` over baseline `8e059f91`: **no blockers**; probes re-ran RED at HEAD (4 failures) and green with the change; atomicity proven (a throw inside the bootstrap rolls back meta and claims); `imported` truthful; no regression in `parseBackup`, PRs, telemetry consent or journal note normalization. Advisories A1–A3 fixed above; A4 acknowledged (the mock-order assertion is not the RED proof; the real-Dexie file is).
- Commit `467c3a38` holds T4.

### L13 — T5 execution and verification (2026-12-07)

- Implemented claims as the single read model. `src/domain/achievementClaimReadModel.ts` derives `savedIds` (unique ids), `counts` (claims per id) and `collectibles` (legacy meta variants ∪ `grantedCollectibles(counts)`). The provider reads `achievementClaimRepo.getAll()` live, exposes `claims`, `activationLocalDate` and `cycleProgress`, and runs `ensureAchievementClaimsBootstrapped` once when the data gate opens (closes `T3.f3`).
- Evaluation replacement: the 600 ms debounced host now calls `evaluateClaimCandidates` and `achievementClaimRepo.claimIfAbsent`; only inserted claims are announced, a repeat claim of an already-unlocked achievement is announced again, and the variant delta comes from the counts before/after the insertion. The meta write path (`unlockedAchievements`, `achievementCounts`, `achievementSnapshot`) was deleted, so `T3.f2` holds: counts stay frozen and a rerun cannot append `legacy:(N+1)`.
- Removed as dead code: `src/domain/achievementReconcile.ts` (+ test), `tests/unit/hooks/useAchievementsPersistence.test.ts`, `nextAchievementCounts`/`AchievementCountsState`, `ACHIEVEMENT_SNAPSHOT_KEY`. `newCollectibleDelta` moved to `achievementCollectibles.ts`. `checkAchievements` stays as the domain query API.
- Closed `T1.f2`: `currentCycleProgress` reports 0 for day/week/month periods and runs that precede the first eligible cycle, so the UI cannot promise an unawardable cycle. `cycleProgressForAll` exposes one entry per repeatable policy.
- Observed checks: focused domain/hooks **39 green**; full suite **294 files / 2556 passed + 1 skipped**; `npm run build` exit 0.
- Verification: `gentle-ai-verify` found **one blocker (B1)** in the first pass: the variant delta used the render-closure `counts`, which is empty during legacy adoption (activation is written before claims), so the chapa crossed by the first cycle claim was never celebrated. Fixed by reading the full claims table after insertion (`countsFromClaims`) and deriving `prevCounts = nextCounts − inserted`; regression covered by the verifier's real-Dexie probe, now `tests/unit/hooks/achievementVariantCelebration.test.tsx`. Also fixed: the delete-session copy claimed achievements are recalculated (they are kept) and a stale comment. Advisory deferred to T7: `tests/e2e/test_f112_reconcile.py` still asserts the old re-lock behavior and must be replaced.
- Observed checks after the fix: full suite **295 files / 2557 passed + 1 skipped**; `npm run build` exit 0.
- Recheck (limited to B1): **FIXED**. The committed probe fails when the delta is reverted to the old closure-count logic (non-vacuity proven), and a legacy meta variant at count 1 is not re-announced when the count reaches 2. No new blocker from the correction.
- Commit `0d0760e3` holds T5.

### L14 — T6 execution and verification (2026-12-07)

- Gallery: `AchievementTile` accepts `cycle` (current-cycle progress) and shows it instead of the historical maximum, with the cycle label (`Hoy`/`Esta semana`/`Este mes`) on the count line. Locked repeatables also show their current cycle. `AchievementsPage` passes `cycleProgress` to both sections and the detail sheet; `AchievementsRoute` forwards it from `useAchievementProgress`.
- Detail: `AchievementDetailSheet` shows the current cycle, its numbers, and the repeat interval derived from `REPEAT_POLICIES` (period → "una vez por semana/mes/día"; run → "cada 4 semanas" / "cada 7 días"), keeping the `×N` line.
- Copy: new `achievements.cycle.*`, `achievements.cycleUnit.*` and `achievements.detail.repeat*` keys in es/en.
- Accessibility contract preserved: same `role="progressbar"`, `data-progress`, `aria-valuenow/min/max` (now fed by the cycle) and the tour anchors.
- Observed RED: with the previous tile/sheet (stashed), 3 of the 4 new assertions fail; GREEN afterwards.
- Observed checks: focused tile/sheet **7 green**; full suite **295 files / 2561 passed + 1 skipped**; `npm run build` exit 0.
- Risk: none (UI-only; covered by component tests).
- Commit `c65db29f` holds T6.

### L15 — T7 execution and phase close (2026-12-07)

- New e2e `tests/e2e/test_f158_claims.py` (Python Playwright, datos sembrados en IndexedDB): R1 la sesión completada registra `primer-paso:once` e `inaugural:once`; R2 borrar la sesión **conserva** los claims, no abre modal y no escribe el meta legacy (el confirm avisa que se conservan); R3 recargar no duplica ni reanuncia; R4 un día elegible de 10.000+ pasos suma `diez-mil-dia:day:<fecha>`; R5 otro día suma un segundo claim y `/logros` muestra `×2`. Corrido con `with_server.py --port 5237`: **ALL OK**.
- `tests/e2e/test_f112_reconcile.py` se eliminó: asumía re-bloqueo al borrar (D6/D7), que los claims durables contradicen. Su reemplazo es el test nuevo.
- `tests/e2e/test_f98_delete.py` necesitaba dos arreglos para seguir verde con la F158: (a) el modal de logros aparece después del seed (bootstrap + debounce) y bloqueaba los clics → helper que cierra overlays y reintenta; (b) el test leía `estimated1RM` de la fila de `prs`, pero `prRepo` nunca lo persiste (se deriva al leer) → el probe lo deriva con la fórmula del dominio. Con eso: **ALL OK** en R1–R4.
- Nota de entorno: `networkidle` no estabiliza en este equipo (la carga inicial de Vite tarda más que el timeout de 30 s); el test nuevo usa `load` + espera de app montada. `test_f98_delete.py` se validó con esa misma sustitución en una copia temporal; el archivo del repo conserva `networkidle`.
- Cierre de fase: suite **295 archivos / 2561 passed + 1 skipped**; `npm run build` exit 0; e2e F158 y F98 verdes; CHANGELOG/PLAN actualizados.
- Risk: none (tests y docs).
- Commit `2a8c8df6` holds T7.

### L16 — Physical device verification (2026-12-07)

- Device: RMX5085 (Android 16 / API 36), **real user data, no reinstall wipe**: the release APK was installed with `adb install -r` (debug APK refused: signature mismatch with the existing release install).
- Temporary CDP enablement: `WebView.setWebContentsDebuggingEnabled(true)` in `MainActivity`, reverted after the check and the normal release reinstalled (10:30). `android/capacitor.settings.gradle`/`capacitor.build.gradle` noise from `cap sync` reverted; tree clean.
- Probe over CDP (`https://localhost`, SW unregistered and caches cleared first):
  - V1 app mounts (`root=1`, 1,177 chars), **0 pageerror**, 27 workouts on the device.
  - V2 **legacy adoption on real data**: 16 legacy achievements in meta → 16 claims (`once` for one-time, `legacy:1..N` for repeatables), every `×N` preserved; activation written as `2026-12-07`. No new cycle claims, as designed (no retroactive awards).
  - V3 **no modal flood** after the adoption (`modals=0`).
  - V4 `/logros`: the 5 repeatable cycle bars present (`volumen-semanal`, `diez-mil-dia`, `doscientos-mil-mes`, `consistencia-4s`, `nutricion-semana`), cycle label visible and the detail shows the repeat interval.
  - V5 multi-segment routes (`/perfil/historial`, `/calculadoras/imc`, `/ajustes`) mount without black screen.
- After restoring the normal release: app focused (`mCurrentFocus=com.gymlab.app/.MainActivity`), no AndroidRuntime/chromium errors, CDP off as expected.
- Result: **F158 verified on physical device**.

### L17 — Session close and handoff (2026-12-07)

- Session delivered T4 → T7 plus the physical-device verification and archived the phase.
- Commits: `467c3a38` (T4), `eb441d01` (docs T4), `0d0760e3` (T5), `bc5c0e35` (docs T5), `c65db29f` (T6), `e7d4cc56` (docs T6), `2a8c8df6` (T7 e2e), `7ece7449` (docs close), `b649fb7a` (device verification docs). Branch `feat/logros-repetibles`, **no push**.
- Decisions taken with the user: merge-import from a legacy backup rebuilds legacy claims from its meta; the e2e suite replaces the old reconcile test; the phase is archived in `COMPLETED.md` (PLAN keeps only pending work).
- Evidence: suite **295 files / 2561 passed + 1 skipped**; `npm run build` exit 0; e2e `test_f158_claims.py` + `test_f98_delete.py` **ALL OK**; RMX5085 physical run all green (L16).
- Independent verification: T4 (no blockers) and T5 (B1 fixed + rechecked). Native review still blocked by Gentle AI #6368 (5.1.0); no new occurrence comment per task.
- Known environment notes: `networkidle` does not settle on this machine (cold Vite > 30 s) — the new e2e uses `load` + app-ready wait; the physical device has a release-signed install, so debug APKs cannot replace it (CDP requires a temporary `setWebContentsDebuggingEnabled`).
- Optional follow-ups: `T1.f1`, `T1.f3`–`f10`, `T3.f1` (domain polish; no user-visible gaps today).
- Resume/verification commands:

```bash
cd gymlab-app
git switch feat/logros-repetibles
git status --short
npx vitest run tests/unit/hooks/useAchievementsWiring.test.tsx tests/unit/hooks/achievementVariantCelebration.test.tsx tests/unit/data/backupClaims.test.ts tests/unit/domain/achievementClaims.test.ts tests/unit/components/achievementTile.test.tsx
npm test
npm run build
python tests/e2e/scripts/with_server.py tests/e2e/test_f158_claims.py --port 5231
```



**Phase closed 2026-12-07.** T0–T7 done. Follow-ups T1.f1/f3–f10 and T3.f1 closed in L18.

### L18 — Follow-ups closed (2026-12-07)

- `T1.f1` decision: a run that began before activation is **clipped at the first eligible cycle** and its eligible blocks are awarded (the pre-activation part never pays). `runCandidates` now filters runs reaching the window and clips their start; the claim key uses the clipped start. `currentCycleProgress` applies the same window.
- `T1.f3`: `stepsByDay` keeps the **last write per day** (highest row id), matching the `dailySteps` one-row-per-day/upsert contract. Two 5,000 rows no longer invent a 10,000 claim.
- `T1.f6` decision: an exact block multiple shows **0 toward the next block** (`length % blockSize`), not the block just earned.
- Tests added for `T1.f4` (sub-target), `T1.f5` (activation week/month with goal data), `T1.f7` (full repeatable candidate set), `T1.f8` (year rollover week, 31-day month, leap February), `T1.f9` (empty inputs) and `T1.f10` (mid-week weekly run). The old "run before eligibility reports 0" case was split into clip (2/7) and ended-before-window (0).
- `T3.f1`: `MetaRepository` moved to `data/repositories/types.ts`; `metaRepo.ts` re-exports the type, so consumers keep importing it from either place.
- Observed checks: focused domain/data/hooks **57 green**; full suite **295 files / 2571 passed + 1 skipped**; `npm run build` exit 0.
- Risk: none for stored data (claims are additive and idempotent); the clipping can award a block that was previously not awarded, per the review recommendation.
- Commit `cb0d335b`.

### L19 — Realineación con el mapa aprobado 24/12 (2026-12-11)

T2 de `odd/tasks/saneamiento-plan.md` (S3): alinear la spec y este logbook con el mapa aprobado por el usuario el 2026-12-07 (`PLAN.md`, «Repetición de logros — rediseño») y con el código. Cambio **solo documental**: sin código, tests ni commit.

- **Paso 1 registrado como hecho** (`80cc1725`): motor `cumulative`, las 9 políticas de acumulación, base en `meta.achievementCumulativeBase`, medidas `daysSinceFirstWorkoutTotal`/`readMeasure`, i18n `achievements.cycle.total` y `achievements.detail.repeatCumulative`, contrato e2e `data-times-earned`/`data-open-achievement`.
- **Spec** `2026-12-06-logros-repetibles-por-ciclo-design.md`: nueva sección «Revisión 2026-12-11 — mapa aprobado 24/12» con los cuatro tipos, el reparto 24/12, las claves reales del código, los claims legacy de un logro que pasa a repetible, la base acumulativa, la regla del evento `pr-10kg` y los criterios de aceptación por paso. Marcadas en línea como reemplazadas: el non-goal de entrenos diarios repetibles, `:36` («no todos repetibles» + `once:<rule-version>`) y `:54` (`entreno-5-dias`/`racha-4`).
- **Logbook**: S6 (mapa aprobado y claves), S7 (aceptación del paso 2/3) y T8–T11 con las subtareas T9a–T9c por familia de medida, cada una con su copy es/en y sus tests.
- **Hechos verificados en código**: `claimKey` = `${id}:${cycleKey}` (`achievementClaims.ts:141`); `id:once` (`:329`); run `run:<unit>:<inicio>:<bloque>` (`:276`); acumulación `total:<N>` (`:299`); `onceCandidates` salta los ids con política (`:325`); bootstrap `${id}:legacy:<N>` y `${id}:once` (`achievementClaimsBootstrap.ts:24-25,56`); base acumulativa rellenada sin pisar (`useAchievements.ts:121-128`).
- **`entreno-90min` existe**: id del catálogo (`achievements.ts:202`), target 90 sobre `longestSessionMin` (`achievementProgress.ts:104`) y copy es/en (`achievements.items.entreno90Min`, `es/core.ts:101` y `en/core.ts:101`). Falta la política de período «día» con la sesión más larga **del día** (hoy la medida es el máximo histórico).
- **Abierto (no decidido aquí)**: el evento `pr-10kg` no tiene kg reales en peso corporal, asistidos ni unilaterales (F154.6 diferida; `weight <= 0` en `domain/progression.ts:116`); lo decide T10 antes de escribir código.
- **Sin cambios en**: código, tests, e2e, `test_f95.py` (T5) ni el estado de T2 en `saneamiento-plan.md` (queda sin marcar hasta commit).

## Follow-ups from the T2/T3 verification

- `T3.f1` (A5) CLOSED by L18: `MetaRepository` moved to `data/repositories/types.ts`; `metaRepo.ts` re-exports the type for compatibility.
- `T3.f2` (A6/T5) CLOSED by T5: `achievementCounts` is no longer written; claims are the read model.
- `T3.f3` (T5) CLOSED by T5: `ensureAchievementClaimsBootstrapped` runs in `AchievementsDataProvider` before evaluation.
- `T3.f4` (A7) Production behavior is unexercised until an e2e/emulator run; T7 covers earn → reload → next cycle.


## Follow-ups from the T1 review

- `T1.f1` `R3-PREACTIVATION-RUN-DROP`: CLOSED in L18 — a run that started before activation is clipped at the first eligible cycle and its eligible blocks are awarded.
- `T1.f2` `R3-PROGRESS-IGNORES-ACTIVATION`: CLOSED by T5 — `currentCycleProgress` returns 0 before the first eligible cycle, with tests for day/week/month and runs.
- `T1.f3` `R3-DUPLICATE-STEPS-SUM`: CLOSED in L18 — `stepsByDay` keeps the last write per day (max id); the 5,000+5,000 case yields no claim.
- `T1.f4` `R3-TARGET-LOWER-BOUND`: CLOSED in L18 — sub-target cases (9,999 kg / 9,999 steps / 199,999 steps) assert no claim.
- `T1.f5` `R3-ACTIVATION-WEEK-MONTH`: CLOSED in L18 — activation week/month fixtures with goal-meeting data produce no claim.
- `T1.f6` `R3-EXACT-MULTIPLE-PROGRESS`: CLOSED in L18 — an exact block multiple shows 0 toward the next block, pinned with tests.
- `T1.f7` `R3-MONTHLY-OVERLAP-ASSERTION`: CLOSED in L18 — the full repeatable candidate set is asserted.
- `T1.f8` `R3-CALENDAR-BOUNDARIES`: CLOSED in L18 — week across the year, 31-day month and leap February.
- `T1.f9` `R3-EMPTY-INPUTS`: CLOSED in L18 — empty inputs produce no candidates and zero progress.
- `T1.f10` validator follow-up: CLOSED in L18 — mid-week weekly run keeps counting the previous week.

### L20 — Decisiones del usuario para T9c y T10 (2026-12-11)

- `racha-4`: «Umbral fijo: 3+ sesiones por semana» (no el objetivo semanal del plan). Copy sin «según tu plan».
- `pr-10kg`: «Excluirlos del evento» — peso corporal, asistidos y unilaterales no cuentan; solo ejercicios con peso externo registrado > 0 kg. T10 deja de estar bloqueada.

### L21 — T9a: logros de pasos repetibles (2026-12-11)

- **Ruta**: inline (el escritor delegado no arrancó: «Writer bootstrap requires the original safe project root», la sesión está fuera del repo).
- **RED**: 11 tests nuevos/actualizados en `tests/unit/domain/achievementClaims.test.ts` fallaron por ausencia de política (`expected [] to deeply equal [ 'maraton:day:2026-12-03' ]`, lista de políticas 14 vs 18, `policyActivationDates` inexistente).
- **GREEN**: `maraton` y `cincuenta-mil-semana` (período `steps`), `racha-7-dias`/`racha-30-dias` (run `stepDays10k`, `qualifyingStepDates` en `achievementCycleStats.ts`). Actualización estructural esperada: «returns the full repeatable candidate set» suma `maraton` y `cincuenta-mil-semana` para los mismos días.
- **Decisión técnica (agente)**: las políticas nuevas llevan `ownActivation` y una fecha propia en `meta.achievementPolicyActivation` (llenada por el hook con hoy, sin pisar lo guardado). Sin esto, los días entre la activación global de F158 y la llegada de la política se pagarían otra vez aunque ya se hubieran ganado como `:once`. Los cinco pilotos siguen con la activación global (test de preservación: `diez-mil-dia` reclama los mismos días).
- **Arreglo colateral**: `useAchievementsData` no pasaba `cumulativeBase` a `cycleProgressForAll`, así que la barra de las acumulativas ignoraba la base del paso 1; ahora recibe base y activación propia (mismas fuentes que los claims).
- **Hook**: `useAchievementsWiring.test.tsx` verifica que se persisten `achievementCumulativeBase` y `achievementPolicyActivation` y que el evaluador recibe esa activación.
- **Copy es/en**: los 4 textos de la tabla T9a.

### L22 — T9b: proteína por día repetible (2026-12-11)

- **RED**: 6 tests fallaron (lista de políticas, `policyActivationDates` sin `nutricion-proteina`, 149/150 g, suma de varias comidas del día, activación propia y progreso del día).
- **GREEN**: `CycleMeasure` suma `'protein'`; `proteinByDay` (en `achievementCycleStats.ts`) suma la proteína de todas las comidas de la fecha; `nutricion-proteina` = período `day`, 150 g, `ownActivation`. Refactor: `buildPeriodMaps` reemplaza los dos armados duplicados de mapas de período.
- **Copy es/en**: «Cada día con 150 g de proteína.» / «Every day with 150 g of protein.»
- T9a quedó en `c4041162` (assess committed-only medium / under_budget, sin review due).

### L23 — T9c: logros de entreno repetibles (2026-12-11)

- **RED**: 8 tests fallaron (lista de políticas, `policyActivationDates`, 89/90 min, dos sesiones largas el mismo día + sesión en curso, 4 vs 5/10 días, 11 vs 12 semanas, racha-4 con semana de 2 sesiones, progreso).
- **GREEN**: `CycleMeasure` suma `'sessionMinutes'` (`longestSessionByDay`: sesión finalizada más larga del día); `RunMeasure` suma `'workoutDays'` (`qualifyingWorkoutDates`) y `'busyWorkoutWeeks'` (`qualifyingBusyWeekStarts`, umbral fijo 3 por L20). `entreno-12-semanas` reutiliza `workoutWeeks` con `blockSize: 12`. Las cuatro con `ownActivation`.
- **Corrección del test**: el fixture de progreso sumaba el 28/12 por las sesiones semanales; la racha diaria real era 4, no 3 (se corrigió la expectativa, no el código).
- **Copy es/en**: los 4 textos de la tabla T9c (`entreno-90min` por día, `racha-4` sin «según tu plan»).
- **Regresión detectada y resuelta**: `backupClaims.test.ts` usaba `racha-4` como ejemplo de hito único; al pasar a repetible, el bootstrap legacy escribe `racha-4:legacy:1` (correcto: cuenta igual para el `×N`). El test pasa a usar `racha-8`, que sigue siendo único, para conservar la cobertura del camino `:once`.
- Con T9c, las 9 políticas pendientes del paso 2 quedan cargadas: 23 políticas repetibles + `pr-10kg` (T10) = 24.

### L24 — T10: pr-10kg como evento (2026-12-11)

- **Hallazgo previo**: el modelo no distingue asistidos ni unilaterales (sin flag en `Exercise`; el peso no puede ser negativo; `'peso corporal'` también lo llevan dominadas/fondos con lastre). Decisión del usuario: «Solo peso > 0 (recomendado)» — se excluye el peso corporal (0 kg); asistidos y unilaterales cuentan tal como se registraron.
- **RED**: 6 tests fallaron (lista de políticas, `prBaseFrom` al activar y con base guardada, hitos 109,5/110/125, escaleras por ejercicio, sin barra y sin `pr-10kg:once`).
- **GREEN**: `RepeatPolicy` suma `kind: 'event'` (`step: 10`); `prBaseFrom` (sin base guardada → récord actual por ejercicio; con base → primer peso cargado de los ejercicios nuevos, sin pisar lo guardado); `eventCandidates` emite `pr-10kg:exercise:<id>:<base+10·n>` (epsilon para pesos con decimales); `peakWeightByExercise`/`firstWeightByExercise` ignoran calentamiento y peso 0. Persistencia en `meta.achievementPrBase` (hook) y `withoutEventProgress` quita la barra de hito único en galería/detalle. Detalle: texto `achievements.detail.repeatEvent` es/en; copy de `pr10kg` actualizado.
- **Actualizaciones estructurales**: «reports progress for every repeatable» excluye el evento (no tiene ciclo); wiring del hook espera 3 escrituras en meta y la base de pr-10kg en el evaluador.
- **Pendiente conocido**: `tests/e2e/test_f95.py:511-518` espera `[data-progress="pr-10kg"]` con `aria-valuemax=10`; queda obsoleto por diseño y se resuelve en T5 de `saneamiento-plan.md`.
