> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Repeatable Achievements by Cycle — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a focused set of consistency achievements be earned once per eligible cycle/run, with durable claims and current-cycle progress, while preserving existing awards and keeping persistence replaceable by a future backend.

**Architecture:** A pure domain module declares repeat policies and produces deterministic claim candidates from activity facts. A repository interface persists claims idempotently; Dexie is only the local adapter. A bootstrap converts the existing meta state once, then the data provider and hook use claims as the read model.

**Tech Stack:** TypeScript, Dexie (IndexedDB), React hooks, Vitest, Playwright (Python), Vite.

**Spec:** `gymlab-app/docs/superpowers/specs/2026-12-06-logros-repetibles-por-ciclo-design.md`

## Global Constraints

- Spanish and English UI copy must stay in parity.
- Domain modules stay pure: no Dexie, React, repositories, or hidden clock reads.
- Local dates (`localDate`) are the calendar fact; weeks start Monday.
- A claim is durable once inserted; source edits/deletes do not revoke it.
- One natural key = one claim. Re-evaluation and retries must be idempotent.
- `guias-completas`, `racha-4`, and `entreno-5-dias` keep their current one-time behavior.
- Run `npm test` and `npm run build` before each commit; the build is the real typecheck.

## Review Focus

- A pre-activation week/month/day must never produce a repeat claim. Test in Task 1.
- Reload or duplicate source data must not double-count the same cycle. Test in Task 1, Task 2, and Task 5.
- Legacy `×N` counts and variants must not decrease, and one-time achievements must not re-award. Test in Task 3 and Task 5.
- Replace-import from an old backup must not keep stale current claims; merge-import must not duplicate. Test in Task 4.
- The gallery bar must show the current cycle, not the historical maximum. Test in Task 1 and Task 6.

---

### Task 1: Pure claim contract and cycle policy

**Files:**
- Create: `src/domain/achievementCycleStats.ts`
- Create: `src/domain/achievementClaims.ts`
- Test: `tests/unit/domain/achievementCycleStats.test.ts`
- Test: `tests/unit/domain/achievementClaims.test.ts`

**Interfaces:**
- Consumes: `AchievementStats` and `progressForAll` from `@/domain/achievementProgress`; `addLocalDays`, `diffLocalDays`, `weekStartKey` from `@/domain/dates`; `buildVolumeByWorkout`, `volumeOf` from `@/domain/volume`; `Workout`, `WorkoutSet`, `DailyStepsEntry`, `MealEntry` from `@/domain/types`.
- Produces:
  - `type RepeatUnit = 'day' | 'week' | 'month'`
  - `type CycleMeasure = 'volume' | 'steps'`
  - `type RunMeasure = 'workoutWeeks' | 'mealDays'`
  - `interface RepeatPolicy { kind: 'period'; unit: RepeatUnit; measure: CycleMeasure; target: number; criteriaVersion: string } | { kind: 'run'; unit: 'day' | 'week'; measure: RunMeasure; blockSize: number; criteriaVersion: string }`
  - `const REPEAT_POLICIES: Readonly<Record<string, RepeatPolicy>>` for `volumen-semanal`, `diez-mil-dia`, `doscientos-mil-mes`, `consistencia-4s`, `nutricion-semana`.
  - `interface AchievementClaimCandidate { achievementId: string; claimKey: string; cycleKey: string; earnedLocalDate: string; criteriaVersion: string }`
  - `interface ClaimEvaluationFacts { workouts; completedSets; stepDays; meals; stats: AchievementStats; activationLocalDate: string; todayLocalDate: string }`
  - `const evaluateClaimCandidates = (facts: ClaimEvaluationFacts): AchievementClaimCandidate[]`
  - `interface CycleProgress { unit: RepeatUnit | 'run'; current: number; target: number; labelKey: string }`
  - `const currentCycleProgress = (achievementId: string, facts: ClaimEvaluationFacts): CycleProgress | null`

- [ ] **Step 1: Write the failing tests**

`tests/unit/domain/achievementCycleStats.test.ts`:
- `weekStartKey` boundary: Sunday → previous Monday; Monday → same Monday.
- `volumeByWeek` sums only working sets from `buildVolumeByWorkout`.
- `stepsByDay`, `stepsByWeek`, `stepsByMonth` group the persisted `localDate` facts.
- `maximalRuns` returns one run for 4 consecutive weekly dates and two runs when a week is missing.
- `currentRunLength` returns 0 when the latest qualifying date is older than one unit.

`tests/unit/domain/achievementClaims.test.ts`:
- `week`, `day`, and `month` claim keys use the expected formats.
- `diez-mil-dia` at exactly 10,000 steps produces one candidate; the same day twice still produces one.
- `volumen-semanal` at 10,000 kg produces one candidate for that week.
- `doscientos-mil-mes` at 200,000 steps produces one monthly candidate.
- `consistencia-4s` with four consecutive weeks with one workout each produces one block; eight weeks produce two.
- `nutricion-semana` with seven consecutive meal dates produces one block; fourteen produce two.
- A week/day/month ending before `activationLocalDate` produces no candidate; the next full period does.
- A run starting before `activationLocalDate` produces no candidate.
- A completed one-time achievement produces one `once` candidate; repeatable IDs are excluded from one-shot candidates.
- `currentCycleProgress` returns current-week volume, today's steps, this month's steps, and the current block remainder.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/unit/domain/achievementCycleStats.test.ts tests/unit/domain/achievementClaims.test.ts`
Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement the pure cycle stats helpers**

In `src/domain/achievementCycleStats.ts`, implement the grouping helpers as small pure functions. Reuse `buildVolumeByWorkout`/`volumeOf` and `weekStartKey`; do not duplicate date math. Keep each function under ~30 lines and the file under ~200 lines.

- [ ] **Step 4: Implement the claim policy and candidates**

In `src/domain/achievementClaims.ts`, implement `REPEAT_POLICIES`, deterministic keys (`day:<date>`, `week:<monday>`, `month:<YYYY-MM>`, `run:<unit>:<start>:<block>`), `firstEligibleStart(unit, activation)`, period enumeration, run blocks, one-shot candidates, and `currentCycleProgress`. `claimKey` is `${achievementId}:${cycleKey}`. Store `earnedLocalDate` as the day the block/period becomes claimable (period start for periodic, block end for runs).

- [ ] **Step 5: Run tests to verify GREEN**

Run: `npx vitest run tests/unit/domain/achievementCycleStats.test.ts tests/unit/domain/achievementClaims.test.ts`
Expected: PASS, pristine output.

- [ ] **Step 6: Run the project suite and build**

Run: `npm test` and `npm run build`.
Expected: both exit 0. Report any pre-existing failure by name.

- [ ] **Step 7: Commit**

```bash
git add src/domain/achievementCycleStats.ts src/domain/achievementClaims.ts tests/unit/domain/achievementCycleStats.test.ts tests/unit/domain/achievementClaims.test.ts
git commit -m "feat: define repeatable achievement claim policy"
```

---

### Task 2: Dexie claim table and repository

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/data/repositories/types.ts`
- Modify: `src/data/repositories/dexie/schema.ts`
- Modify: `src/data/repositories/dexie/migrations.ts`
- Create: `src/data/repositories/dexie/achievementClaimRepo.ts`
- Modify: `src/data/repositories/index.ts`
- Test: `tests/unit/data/achievementClaimRepo.test.ts`
- Test: `tests/unit/data/dexieUpgrades.test.ts` (extend)

**Interfaces:**
- Consumes: `AchievementClaimCandidate` from Task 1; `newUid`; `nextId` where needed.
- Produces:
  - `interface AchievementClaimRow { id: number; uid: string; achievementId: string; claimKey: string; cycleKey: string; earnedLocalDate: string; criteriaVersion: string; createdAt: string; updatedAt: string }`
  - `interface ClaimInsertResult { inserted: AchievementClaimRow[]; existing: AchievementClaimRow[] }`
  - `interface AchievementClaimRepository { getAll(): Promise<AchievementClaimRow[]>; claimIfAbsent(candidates: AchievementClaimCandidate[]): Promise<ClaimInsertResult>; clear(): Promise<void> }`
  - `achievementClaimRepo` exported from `@/data/repositories`.

- [ ] **Step 1: Write the failing repository test**

`tests/unit/data/achievementClaimRepo.test.ts` (real Dexie with `fake-indexeddb/auto`, clear the table before each test):
- inserting two new candidates returns both as `inserted` and persists them.
- inserting the same candidate again returns it as `existing` and does not grow the table.
- duplicate candidates inside one batch persist once.
- `getAll` returns rows ordered by creation.
- two claims for different cycles of the same achievement both persist.

Extend `tests/unit/data/dexieUpgrades.test.ts`:
- a v21 database opens to the new schema and `db.achievementClaims` exists with the unique `claimKey` index.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/unit/data/achievementClaimRepo.test.ts tests/unit/data/dexieUpgrades.test.ts`
Expected: FAIL because the table and repo do not exist.

- [ ] **Step 3: Add the row type and repository contract**

Add `AchievementClaimRow` to `src/domain/types.ts` and `AchievementClaimRepository`/`ClaimInsertResult` to `src/data/repositories/types.ts`.

- [ ] **Step 4: Add the Dexie table and migration**

In `schema.ts`, add `achievementClaims` to `GymLabDB` and `SYNC_TABLES` (identity/timestamp hooks only; not remote sync). In `migrations.ts`, add `db.version(22).stores({ achievementClaims: '++id, achievementId, &claimKey, earnedLocalDate, &uid, updatedAt' })`.

- [ ] **Step 5: Implement the repository adapter**

`claimIfAbsent` runs one `rw` transaction: read existing keys with `anyOf`, insert only missing rows with `bulkAdd(..., { allKeys: true })`, and return inserted/existing rows. Set `uid` with `newUid()`, `createdAt`/`updatedAt` with one timestamp. Do not use a random value as the natural key.

- [ ] **Step 6: Run tests to verify GREEN**

Run: `npx vitest run tests/unit/data/achievementClaimRepo.test.ts tests/unit/data/dexieUpgrades.test.ts`
Expected: PASS.

- [ ] **Step 7: Run the project suite and build**

Run: `npm test` and `npm run build`.

- [ ] **Step 8: Commit**

```bash
git add src/domain/types.ts src/data/repositories/types.ts src/data/repositories/dexie/schema.ts src/data/repositories/dexie/migrations.ts src/data/repositories/dexie/achievementClaimRepo.ts src/data/repositories/index.ts tests/unit/data/achievementClaimRepo.test.ts tests/unit/data/dexieUpgrades.test.ts
git commit -m "feat: persist achievement claims with natural-key idempotency"
```

---

### Task 3: Legacy bootstrap and activation

**Files:**
- Create: `src/data/achievementClaimsBootstrap.ts`
- Test: `tests/unit/data/achievementClaimsBootstrap.test.ts`

**Interfaces:**
- Consumes: `AchievementClaimRepository`, `metaRepo.getJson/setJson`, `UNLOCKED_ACHIEVEMENTS_KEY`, `ACHIEVEMENT_COUNTS_KEY`, `COLLECTIBLES_KEY`.
- Produces:
  - `const ACHIEVEMENT_ACTIVATION_KEY = 'achievementClaimsActivatedAt'`
  - `const legacyClaimsFromState = (input: { unlockedIds: string[]; counts: Record<string, number>; activationLocalDate: string }): AchievementClaimCandidate[]`
  - `const ensureAchievementClaimsBootstrapped = async (deps): Promise<{ activationLocalDate: string; inserted: number }>`

- [ ] **Step 1: Write the failing bootstrap test**

- unlocked `['racha-4']` with `counts { 'racha-4': 3 }` produces three `legacy:1..3` candidates.
- an unlocked id with no count produces one legacy claim.
- repeatable IDs and one-time IDs both preserve their counts.
- running the bootstrap twice inserts nothing the second time.
- an existing `achievementClaimsActivatedAt` is reused, not overwritten.
- a missing activation writes today's local date once.

- [ ] **Step 2: Run test to verify RED**

Run: `npx vitest run tests/unit/data/achievementClaimsBootstrap.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the pure legacy claim builder and idempotent bootstrap**

Use `max(1, count)` and deterministic `${id}:legacy:${index}` keys. The bootstrap sets activation only when absent, then calls `claimIfAbsent`. Keep the old meta keys readable; do not delete them in this task.

- [ ] **Step 4: Run test to verify GREEN**

Run: `npx vitest run tests/unit/data/achievementClaimsBootstrap.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the project suite and build**

Run: `npm test` and `npm run build`.

- [ ] **Step 6: Commit**

```bash
git add src/data/achievementClaimsBootstrap.ts tests/unit/data/achievementClaimsBootstrap.test.ts
git commit -m "feat: bootstrap legacy achievement claims"
```

---

### Task 4: Backup, restore, and reset semantics

**Files:**
- Modify: `src/data/backup.ts`
- Modify: `tests/unit/data/backup.test.ts`
- Test: `tests/unit/data/factoryReset.test.ts` (extend only if the table list is asserted)

**Interfaces:**
- Consumes: the claims table, `legacyClaimsFromState`, `ensureAchievementClaimsBootstrapped`.
- Produces: no new public API; import/export behavior includes `achievementClaims`.

- [ ] **Step 1: Write the failing backup tests**

- exporting includes `achievementClaims`.
- replace-import from a new-format backup restores that backup's claims.
- replace-import from an old backup without claims clears current claims and rebuilds only legacy claims from the imported legacy meta.
- merge-import unions claims by `claimKey` and does not duplicate.
- a backup with a future schema is still rejected by `parseBackup`.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/unit/data/backup.test.ts`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Add the table to the backup allowlist and implement the import branches**

Add `achievementClaims` to `ALL_TABLES`. In replace mode, clear the claim table when the backup lacks it, then bootstrap from the restored legacy meta. In merge mode, keep current claims and add only new keys. Do not silently keep stale claims on replace.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npx vitest run tests/unit/data/backup.test.ts tests/unit/data/factoryReset.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the project suite and build**

Run: `npm test` and `npm run build`.

- [ ] **Step 6: Commit**

```bash
git add src/data/backup.ts tests/unit/data/backup.test.ts tests/unit/data/factoryReset.test.ts
git commit -m "feat: include achievement claims in backup and reset"
```

---

### Task 5: Provider and evaluation use claims

**Files:**
- Modify: `src/hooks/useAchievementsData.tsx`
- Modify: `src/hooks/useAchievements.ts`
- Modify: `tests/unit/hooks/achievementsDataSource.test.ts`
- Modify: `tests/unit/hooks/useAchievementsWiring.test.tsx`
- Modify: `tests/unit/hooks/useAchievementsPersistence.test.ts` (remove or repurpose the old snapshot path)
- Create/Modify: `tests/unit/hooks/useAchievementClaimsWiring.test.tsx`

**Interfaces:**
- Consumes: `achievementClaimRepo`, `ensureAchievementClaimsBootstrapped`, `evaluateClaimCandidates`, `currentCycleProgress`.
- Produces: `useAchievementsData` exposes `claims`, `cycleProgress`, and derives `savedIds`, `counts`, `collectibles` from claims. `useAchievements` returns the same public shape (`achievements`, `dismiss`, `counts`, `newGranted`).

- [ ] **Step 1: Write the failing hook tests**

- the provider does not read `unlockedAchievements`, `achievementCounts`, or `achievementSnapshot` as the count source.
- `savedIds` and `counts` come from claims; two claims for one id give `×2`.
- `collectibles` merge legacy variants with `grantedCollectibles(counts)`.
- the bootstrap runs once before evaluation and does not enqueue legacy claims in the modal.
- evaluation inserts only missing candidates; a second run inserts nothing and enqueues nothing.
- a newly inserted repeat claim enqueues the achievement again even if it was already unlocked.
- a source-data change that no longer supports a claim does not remove it.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/unit/hooks/achievementsDataSource.test.ts tests/unit/hooks/useAchievementClaimsWiring.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Wire the provider to claims**

Read claims live, run the bootstrap when ready, derive ids/counts/variants, and expose `cycleProgress`. Keep the existing stats bag and `progress` for one-time achievements.

- [ ] **Step 4: Replace the persistence effect**

Compute candidates from the current facts, call `claimIfAbsent`, and enqueue only inserted claims. Remove the old snapshot/unlocked/counts write path and its now-unused tests. Keep the 600 ms debounce and `daySinceFirstWorkout` freshness.

- [ ] **Step 5: Run tests to verify GREEN**

Run: `npx vitest run tests/unit/hooks/achievementsDataSource.test.ts tests/unit/hooks/useAchievementClaimsWiring.test.tsx tests/unit/components/achievementsHost.test.tsx`
Expected: PASS.

- [ ] **Step 6: Run the project suite and build**

Run: `npm test` and `npm run build`.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useAchievementsData.tsx src/hooks/useAchievements.ts tests/unit/hooks
git commit -m "feat: evaluate repeatable achievements from durable claims"
```

---

### Task 6: Gallery and detail copy

**Files:**
- Modify: `src/pages/AchievementsPage.tsx`
- Modify: `src/pages/AchievementsRoute.tsx`
- Modify: `src/components/achievements/AchievementTile.tsx`
- Modify: `src/components/achievements/AchievementDetailSheet.tsx`
- Modify: `src/i18n/locales/es/core.ts`
- Modify: `src/i18n/locales/en/core.ts`
- Test: `tests/unit/components/achievementTile.test.tsx`

**Interfaces:**
- Consumes: `cycleProgress` from the provider.
- Produces: the gallery shows current-cycle progress for repeatables and keeps the one-time bar for the rest.

- [ ] **Step 1: Write the failing component tests**

- a repeatable tile renders `data-progress` for the current cycle and a cycle label.
- a one-time tile keeps the existing progress and no cycle label.
- the detail sheet shows the repeat interval and `×N`.
- both locales contain the new keys.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/unit/components/achievementTile.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the UI and copy**

Add `cycle`/`repeatHint`/`currentCycle` keys in both locales. Pass `cycleProgress` to tiles and the detail sheet. Keep the existing accessibility contract (`role="progressbar"`, `aria-valuenow/max`, `data-progress`) and the tour anchors.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npx vitest run tests/unit/components/achievementTile.test.tsx tests/unit/components/achievementModal.test.tsx tests/unit/components/achievementsHost.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the project suite and build**

Run: `npm test` and `npm run build`.

- [ ] **Step 6: Commit**

```bash
git add src/pages/AchievementsPage.tsx src/pages/AchievementsRoute.tsx src/components/achievements/AchievementTile.tsx src/components/achievements/AchievementDetailSheet.tsx src/i18n/locales/es/core.ts src/i18n/locales/en/core.ts tests/unit/components/achievementTile.test.tsx
git commit -m "feat: show repeatable achievement cycle progress"
```

---

### Task 7: End-to-end coverage and close

**Files:**
- Create: `tests/e2e/test_logros_repetibles.py`
- Modify: `CHANGELOG.md`
- Modify: `PLAN.md`
- Modify: `odd/tasks/logros-repetibles.md`

- [ ] **Step 1: Write the Playwright flow**

Seed a legacy-free database with activation in the past, a week over 10,000 kg, today over 10,000 steps, and a second eligible week. Verify: first claim, reload no duplicate, next cycle claim increments, the modal shows the repeat, and `/logros` shows the cycle bar.

- [ ] **Step 2: Run the focused e2e**

Run: `python tests/e2e/scripts/with_server.py tests/e2e/test_logros_repetibles.py --port 5230`
Expected: ALL OK, 0 `pageerror`.

- [ ] **Step 3: Run the full verification**

Run: `npm test`, `npm run build`, and the existing achievement smoke tests that touch `/logros`.

- [ ] **Step 4: Update docs and task evidence**

Add the CHANGELOG entry, mark the PLAN checkboxes, and update `odd/tasks/logros-repetibles.md` with each task's commit and observed checks. Mirror the updated task document to Engram.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/test_logros_repetibles.py CHANGELOG.md PLAN.md odd/tasks/logros-repetibles.md
git commit -m "test: cover repeatable achievement cycles end to end"
```
