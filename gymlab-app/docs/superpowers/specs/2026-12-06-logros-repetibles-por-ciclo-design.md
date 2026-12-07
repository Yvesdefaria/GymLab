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
- Make consecutive daily gym workouts a repeatable reward.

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
| Existing unique awards | Keep existing one-time criteria. Bootstrap their current unlock/count state as deterministic legacy claims; future evaluation only creates a `once:<rule-version>` claim. Do not make all achievements repeatable by default. |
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

`entreno-5-dias` remains a one-time achievement: its current consecutive-workout-day criterion should not become a repeat incentive. `racha-4` remains unchanged for now because its plan-aware weekly threshold is derived from the current plan rather than a historical per-week target; making it repeatable needs a stable historical rule. Other achievements retain their current behavior. `guias-completas` remains outside scope because the app has no completion signal.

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

## Implementation status

Approved on 2026-12-06. The implementation plan is `docs/superpowers/plans/2026-12-06-logros-repetibles.md`; the living task log is `odd/tasks/logros-repetibles.md`.

- T1–T7 done: pure claim contract, Dexie v22 claim table + idempotent repository, legacy bootstrap + activation, backup replace/merge + legacy rebuild, provider/evaluation on claims, gallery/detail cycle progress, e2e with durable claims.
- Closed 2026-12-07. Remaining polish (optional): T1 follow-ups f1/f3–f10.
- Native OpenCode review is unavailable in the current environment due to Gentle AI #6368; independent verification and suite/build evidence are recorded in the ODD task log.
