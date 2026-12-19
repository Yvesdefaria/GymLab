> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Repeatable Achievements by Cycle

Replace one-time-only achievement progress with a small set of repeatable, evidence-based cycles while preserving existing awards and preparing a storage contract that can later be backed by a server.

## Intent

Users can earn selected consistency achievements more than once. Each earning is a durable claim keyed to a distinct period or completed run. Existing badges remain visible, and the same period cannot award the same achievement twice.

## Goals

- Make a focused set of currently attainable consistency achievements repeatable.
- Preserve existing unlocks, counts, and cosmetic variants during adoption.
- Keep cycle calculations and claim identity independent of Dexie and React.
- Make local persistence replaceable by a future repository/server adapter without implementing authentication, networking, or sync now.
- Avoid retroactive repeat awards for periods before activation.

## Non-goals

- Implement a backend, account model, authentication, remote sync, or server-side anti-cheat.
- Redesign achievement visuals or add a new achievement family.
- Change achievements without an available completion signal. `guias-completas` is explicitly outside this work.
- Add escalating prestige levels.
- Make consecutive daily gym workouts a repeatable reward. (reemplazado: ver Revisión 2026-12-11)

## Product and data decisions

| Area | Decision |
|---|---|
| Claim meaning | A claim is an append-only record that an achievement was earned once for a particular cycle/run. An existing claim is not revoked because its source activity is later edited or deleted. Factory reset clears claims; replace-import restores the backup's claim state. |
| Identity | `claimKey` is a deterministic natural key derived from achievement ID and cycle/run identity. Local storage enforces one claim per natural key. A future server scopes uniqueness by authenticated owner plus `claimKey`; random local `uid` is not the idempotency key. |
| Claim payload | Store achievement ID, deterministic claim key, cycle/run key, criteria version, earned local date, and record timestamps. Do not store a mutable display count as the source of truth. |
| Ownership | The current app has one local profile and no account identity. Keep owner scope outside the local claim DTO; a future authenticated adapter supplies the owner scope. Do not invent a user ID now. |
| Cycle calendar | Use the activity's persisted `localDate` as the calendar fact. Day keys use that date; week keys use Monday's date; month keys use `YYYY-MM`. Persist the generated cycle key with the claim so later timezone changes do not reassign an old award. |
| Activation | Existing installations begin repeatable awards at the next complete eligible cycle after the one-time bootstrap. No partially elapsed cycle or pre-activation history grants a repeat claim. New installations use the same rule from first activation. |
| Legacy migration | Bootstrap from the existing unlock/count state once and idempotently. Preserve `max(1, existing count)` legacy claims for an existing unlocked badge, and preserve the existing collectible variants. Use deterministic `legacy:<index>` keys so retrying the bootstrap cannot duplicate them. |
| Existing unique awards | Keep existing one-time criteria. Bootstrap their current unlock/count state as deterministic legacy claims; future evaluation only creates a `once:<rule-version>` claim. Do not make all achievements repeatable by default. (reemplazado: ver Revisión 2026-12-11) |
| Display count | Derive `×N` from claim count. Existing collectible appearance remains compatible with the preserved count/variant state; new variants continue to follow existing rules. |
| Local storage vs future server | The domain defines claim candidates and natural idempotency. Dexie is the local adapter. Adding a Dexie table to `SYNC_TABLES` alone is not remote sync and is not part of this feature. |

These are design defaults for review. In particular, claim permanence and the activation boundary should be changed here before implementation if they do not match product intent.

## Repeatable pilot

Use the existing IDs and thresholds, but evaluate the active period/run instead of the all-time maximum:

| Achievement | Repeat rule | Cycle key |
|---|---|---|
| `volumen-semanal` | Reach the existing 10,000 kg threshold in a Monday–Sunday week. | `week:<monday-local-date>` |
| `diez-mil-dia` | Reach 10,000 steps on a local calendar day. | `day:<local-date>` |
| `doscientos-mil-mes` | Reach the existing 200,000-step threshold in a calendar month. | `month:<YYYY-MM>` |
| `consistencia-4s` | Complete four consecutive calendar weeks with at least one recorded workout per week; award once per non-overlapping four-week block in the run. A missed qualifying week starts a new run. | `run:<first-qualifying-week>:block:<n>` |
| `nutricion-semana` | Record at least one meal on each of seven consecutive local dates; award once per non-overlapping seven-day block in the run. This rewards logging consistency, not nutritional quality. | `run:<first-qualifying-date>:block:<n>` |

`entreno-5-dias` remains a one-time achievement: its current consecutive-workout-day criterion should not become a repeat incentive. (reemplazado: ver Revisión 2026-12-11) `racha-4` remains unchanged for now because its plan-aware weekly threshold is derived from the current plan rather than a historical per-week target; making it repeatable needs a stable historical rule. (reemplazado: ver Revisión 2026-12-11) Other achievements retain their current behavior. `guias-completas` remains outside scope because the app has no completion signal.

## Architecture

1. **Domain:** pure achievement definitions declare one-time or recurring policy. Pure functions derive cycle keys, eligible claim candidates, and current-cycle progress from activity facts plus the activation boundary. They do not import Dexie, React, clocks, or repositories.
2. **Repository boundary:** define an `AchievementClaimRepository` interface with reads, atomic `claimIfAbsent`, and clear/reset behavior. The result distinguishes inserted from already-existing claims. The Dexie implementation is an adapter, not the domain contract.
3. **Local persistence:** add an `achievementClaims` table with a unique local natural key for `(achievementId, claimKey)`. Add its generated row identity only for local storage; it must not substitute for the natural idempotency key.
4. **Bootstrap:** after the existing data provider is ready, run an idempotent legacy bootstrap that preserves counts and variants, sets activation, and then makes claims the read model for unlocked IDs and counts. Keep old meta keys readable until the migration and backup behavior are verified.
5. **Evaluation:** on source-data changes, calculate eligible claim candidates and call `claimIfAbsent`. Re-evaluation, retries, and duplicate imported facts must not create another claim for the same key. Previously earned claims are not reconciled away.
6. **Presentation:** `/logros` shows current-cycle progress for recurring achievements and the count derived from claims. The modal celebrates newly inserted claims, including a claim for an already-unlocked achievement. Existing unique achievements retain their existing progress.
7. **Future backend seam:** a future server adapter uses the same natural claim key and owner-scoped uniqueness. It may become authoritative later, but validation, transport, account ownership, and conflict resolution are explicitly future work.

## Backup, restore, and reset

- Add claims to the current backup allowlist and test export/import round trips.
- A replace import from a new-format backup replaces claims with that backup's claims.
- A replace import from an older backup must not silently keep claims from the current database; rebuild only the legacy claims from the imported legacy meta state and establish a fresh activation boundary.
- A merge import unions claims by natural key and never double-counts the same claim. A merge from an older backup without a claims table rebuilds the legacy claims from its imported legacy meta and unions them with the current claims; the existing activation boundary is kept.
- Factory reset clears claims and activation metadata along with the existing user state.

## Acceptance criteria

- One-time achievements keep their existing criteria and remain earned once.
- A recurring achievement can award once in each eligible cycle/run, but never twice for the same natural key.
- Re-evaluation after reload, retries, or duplicate data is idempotent.
- Existing unlocks, `×N` counts, and medal variants survive bootstrap without decreasing.
- Pre-activation cycles do not create repeat claims.
- Editing/deleting source activity does not revoke a recorded claim; factory reset and replace-import follow the explicit rules above.
- Cycle progress is based on the current cycle, while historical claim count remains durable.
- The same pure domain policy can be used by a future server adapter without importing Dexie or React.
- Spanish and English copy explains the repeat interval and remains honest that `nutricion-semana` measures logging.

## Verification

- Domain tests: period boundaries, empty/partial data, exact thresholds, repeated blocks, broken runs, activation boundary, and deterministic keys.
- Repository/migration tests: atomic duplicate prevention, legacy count/variant preservation, idempotent bootstrap.
- Backup/reset tests: old and new backups in replace and merge modes; full reset clears claims.
- Hook/component tests: only newly inserted claims trigger celebration; existing queue, reduced motion, and accessibility behavior remain intact.
- Run `npm test` and `npm run build`; add a focused Playwright flow for earn → reload → same-cycle no duplicate → next-cycle earn. No native route or plugin changes are planned.

## User requirements

- “que los logros se pudieran conseguir mas de una vez”
- “para que el usuario se motive a ser constante”
- “enfocarlo a logros dificiles/constancia”
- “lo que hagamos ahora debe funcionar para cuando tengamos backend, asi sera mas sencillo migrar cuando toque”
- “dividelo en subtareas para asi tener un mejor foco en lo que hay que hacer”
- “para el caso de logros inalcanzables de momento dejalos fuera y despues vemos que hacemos con ello”
- “revisa este plan en busqueda de fallos o mejoras antes de implementarlo”
- “haz los cambios necesarias para hacer el spec y empezar a implementar”

## Revisión 2026-12-11 — mapa aprobado 24/12

El piloto del 2026-12-06 quedó superado por el **mapa que el usuario aprobó el 2026-12-07**, registrado
en `PLAN.md`, «Repetición de logros — rediseño (2026-12-07)»: «Reparto final: **24 repetibles y 12 de una
sola vez**. La chapa no muestra número; el `×N` vive en el detalle/modal». Esta sección es la fuente de
verdad para los pasos 2 y 3; lo anterior se conserva como historia.

### Los cuatro tipos

| Tipo | Qué premia | Clave de ciclo (código) | Barra |
|---|---|---|---|
| Período | Cumplir el objetivo dentro de un día, una semana o un mes | `day:<YYYY-MM-DD>`, `week:<lunes>`, `month:<YYYY-MM>` | Sí, por ciclo |
| Bloque/racha | Cada bloque completo de una racha | `run:<unit>:<inicio>:<bloque>` (`<unit>` = `day` o `week`) | Sí, hacia el próximo bloque |
| Acumulación | Cada N total acumulado sobre la base | `total:<N>` | Sí, hacia el próximo múltiplo (`unit: 'total'`) |
| Evento | Cada hito superado | `exercise:<exerciseId>:<kg>` (logro `pr-10kg`) | **No** |

`claimKey` es `${id}:${cycleKey}` (`domain/achievementClaims.ts:141`), así que las claves reales son
`diez-mil-dia:day:2026-12-11`, `consistencia-4s:run:week:2026-12-07:1`, `sesiones-50:total:1` y
`pr-10kg:exercise:12:120`. Un logro de una sola vez usa `${id}:once` (`achievementClaims.ts:329`) y el
bootstrap legacy escribe `${id}:legacy:<N>` (`data/achievementClaimsBootstrap.ts:24-25,56`). **La clave no
lleva `rule-version`**: `criteriaVersion` viaja en el payload del claim, no en la identidad
(`achievementClaims.ts:112`).

### Mapa aprobado

- **Período (8)**: `diez-mil-dia` (día, 10k pasos), `volumen-semanal` (semana, 10k kg),
  `doscientos-mil-mes` (mes, 200k pasos), `nutricion-semana` (semana, 7 días de comidas),
  `cincuenta-mil-semana` (semana, 50k pasos), `nutricion-proteina` (día, 150 g),
  `maraton` (día, 42k pasos), `entreno-90min` (día, sesión ≥90 min).
- **Bloque/racha (6)**: `consistencia-4s` (4 semanas), `racha-4` (4 semanas cumplidas), `racha-7-dias`
  (7 días con 10k), `racha-30-dias` (30 días con 10k), `entreno-5-dias` (5 días seguidos),
  `entreno-12-semanas` (12 semanas).
- **Acumulación (9)**: `sesiones-50`, `sesiones-500`, `primer-ano`, `millon-total`, `pasos-50km`,
  `cardio-60min`, `cuerpo-30-pesos`, `cuerpo-10-fotos`, `nutricion-30-dias`.
- **Evento (1)**: `pr-10kg`.
- **Una sola vez (12)**: `primer-paso`, `inaugural`, `primer-reto`, `primera-marca`, `primera-cardio`,
  `nutricion-primera`, `cuerpo-primer-peso`, `primeros-pasos`, `guias-completas`, `racha-8`, `racha-16`,
  `ejercicios-100`.

Implementado hoy: 14 de los 24 (`volumen-semanal`, `diez-mil-dia` y `doscientos-mil-mes` como período;
`consistencia-4s` y `nutricion-semana` como run; las 9 de acumulación). Faltan 9 de período/bloque y el
evento `pr-10kg`.

### Lo que esta revisión supera

- «Do not make all achievements repeatable by default» y la clave `once:<rule-version>` (`:36`): el usuario
  aprobó el reparto 24/12 el **2026-12-07** y la clave real es `id:once`.
- «`entreno-5-dias` remains a one-time achievement» y «`racha-4` remains unchanged» (`:54`): ambos pasan a
  repetibles por bloque/racha. La objeción de `racha-4` («no hay objetivo semanal histórico») se resuelve
  reutilizando la derivación plan-aware de `calcStreak` (`domain/streak.ts:12-20`), que aplica el umbral
  del plan vigente a todas las semanas.
- «Other achievements retain their current behavior» (`:54`) y el non-goal de no repetir entrenos diarios:
  el mapa mueve 9 ids más a repetibles.
- El formato de las claves `run:` del piloto (`:51`/`:52`, `run:<inicio>:block:<n>`) no coincide con el
  código: es `run:<unit>:<inicio>:<bloque>` (`achievementClaims.ts:276`).
- Siguen de una sola vez: `racha-8` y `racha-16` (récords absolutos), `guias-completas` y `ejercicios-100`
  (catálogos finitos) y los 8 hitos de primera vez.

### Claims legacy de un logro que pasa a repetible

Cuando se añade una política a un id que ya estaba desbloqueado, sus claims existentes **se quedan** en la
tabla: `${id}:once` y `${id}:legacy:<N>` siguen contando para el `×N` (`domain/achievementClaimReadModel.ts:16-20`).
Nada los migra: `onceCandidates` salta los ids con política (`achievementClaims.ts:325`), así que no se
inserta un `:once` nuevo, pero tampoco se borra el viejo. Comportamiento aceptado: **quien ya lo tenía
conserva ese +1** y el logro continúa desde el próximo ciclo elegible. `PLAN.md` no dice lo contrario.

### Base de acumulación

La base de cada política acumulativa se captura **al activar** en `meta.achievementCumulativeBase`
(`domain/achievementKeys.ts:8`); el hook la rellena por política nueva sin pisar las existentes
(`hooks/useAchievements.ts:121-128`). No se premia el historial previo y se evita una cascada de reclamos.
`primer-ano` usa `daysSinceFirstWorkoutTotal` (días sin tope); la barra sigue capada a 365.

### Evento `pr-10kg`

Un claim por **ejercicio e hito**: clave `pr-10kg:exercise:<exerciseId>:<kg>`, sin barra (`×N` en el
detalle) y con base = récord actual al activar (sin retroactividad, para no inundar el modal).
Decisión abierta para el paso 3: los ejercicios a peso corporal, asistidos y unilaterales no tienen kg
reales (F154.6 diferida; peso corporal es `weight <= 0` en `domain/progression.ts:116`). No se decide aquí.

### Criterios de aceptación por paso

- **Paso 1 — acumulación (hecho, `80cc1725`).** Motor `cumulative` (`{ measure, step }`), 9 políticas, base
  persistida en `meta.achievementCumulativeBase`, medidas `daysSinceFirstWorkoutTotal` y `readMeasure`,
  i18n `achievements.cycle.total` + `achievements.detail.repeatCumulative` y contrato e2e `data-times-earned`
  / `data-open-achievement`. Tests de base, múltiplos, progreso y snapshot de base.
- **Paso 2 — período y bloque.** Extender `CycleMeasure` (proteína, distancia, segundos de cardio, sesión
  máxima del día) y `RunMeasure` (días con 10k, días entrenados; `racha-4` reutiliza la derivación plan-aware
  de `calcStreak`); cargar las 9 políticas pendientes con su clave real y barra por ciclo. Tests por
  política: umbral exacto, sub-umbral, múltiplo exacto, frontera de activación, run roto y sin duplicados.
  i18n es/en del logro transformado («cada semana», «en un día», «por bloque»).
- **Paso 3 — evento.** Motor de hitos por ejercicio con base en el récord actual, clave
  `pr-10kg:exercise:<id>:<kg>`, sin barra en tarjeta ni detalle, con tests de hito nuevo, salto de varios
  hitos, sin retroactividad y sin duplicado. Bloqueado por la decisión de peso corporal/asistidos.
- **Transversal.** e2e de una acumulación real (p. ej. `sesiones-50`) con la base persistida y el modal
  mostrando reclamos acumulados; `npm test` y `npm run build` limpios.

## Implementation status

Approved on 2026-12-06. The implementation plan is `docs/superpowers/plans/2026-12-06-logros-repetibles.md`; the living task log is `odd/tasks/logros-repetibles.md`.

- T1–T7 done: pure claim contract, Dexie v22 claim table + idempotent repository, legacy bootstrap + activation, backup replace/merge + legacy rebuild, provider/evaluation on claims, gallery/detail cycle progress, e2e with durable claims.
- Closed 2026-12-07. Remaining polish (optional): T1 follow-ups f1/f3–f10.
- **Rediseño abierto (2026-12-11)**: el piloto queda superado por el mapa aprobado 24/12 (ver «Revisión 2026-12-11»). Paso 1 (acumulación) hecho en `80cc1725`; pasos 2 (período y bloque) y 3 (evento `pr-10kg`) pendientes, con sus tareas en `odd/tasks/logros-repetibles.md` (T9–T11).
- Native OpenCode review is unavailable in the current environment due to Gentle AI #6368; independent verification and suite/build evidence are recorded in the ODD task log.
