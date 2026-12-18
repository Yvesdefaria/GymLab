# 06 — Acoplamientos de la app y cómo reducirlos (T7)

- **Fecha:** 2026-12-18
- **Tarea:** T7 · `docs/auditoria-2026-12/06-acoplamientos.md`
- **Specs cubiertas:** **S4** (acoplamientos y cómo reducirlos), **S5** (solo lectura y documentado), **S9** (unificación propuesta, sin ejecutar; alineada con `01`, `02` y `03`).
- **Alcance:** `gymlab-app/src` (743 archivos TS/TSX, excluye `.d.ts` y tests) y `gymlab-app/android/app/src/main/java` (22 archivos Kotlin/Java), más la frontera web↔nativo (plugins Capacitor, SharedPreferences compartidas, deep links, snapshot del widget).
- **Referencias reutilizadas:** `03-src-datos-dominio.md` **H12** (Dexie fuera de repositorios) y **H18** (leaks de capa); S9 de `01`/`02`/`03` (§3 de cada uno). `gymlab-app/PLAN.md` › «Arquitectura de carpetas» / «Capas» y `gymlab-app/AGENTS.md` › «Arquitectura obligatoria».
- **Método:** parser estático sobre imports relativos y `@/` (con tipo vs valor), grep de claves/plugins, lectura de los 22 archivos nativos y de los orquestadores de datos. **Sin** build, tests ni caches dentro del repo; no se modificó, movió ni borró ningún archivo de código.

---

## 0. Resumen ejecutivo — top 10

1. **El schema de Dexie está repartido en 8 listas manuales y 5 tests de partición (D1, alta).** Agregar una tabla obliga a tocar `schema.ts`, `migrations.ts`, `backup.ts` (`ALL_TABLES`, 30), `identityMerge.ts` (`MERGED_TABLES` 22 + `EXCLUDED_TABLES` 8), `syncableTables.ts` (18), `perDayTables.ts` (4+3), `accountCohort.ts` (14) y, si aplica, `metaKeys.ts` (33 claves). Olvidar una lista **no falla en compilación**: el backup omite datos o el merge de identidad falla solo en tests.
2. **La frontera web↔nativo no tiene fuente única ni test cruzado (P2, alta).** Snapshot del widget, claves de `SharedPreferences`, deep link y defaults están duplicados en TS, Java y AndroidManifest; los tests JS mockean el plugin y los tests JVM llaman métodos nativos: un renombre en un lado pasa ambas suites. Hay drift real de default (`DEFAULT_STEPS_GOAL=7000` en `domain/stepsTracker.ts:9` vs `DEFAULT_GOAL=10000` en `WidgetRender.java:32`).
3. **`AchievementsDataProvider` es un contexto global que lee 12 repositorios con 15 live queries y lo referencian 17 archivos (15 consumidores en 8 features; C1, media).** Cualquier escritura de pasos/comidas/pesos/entrenos re-deriva stats globales; el pipeline de escritura de claims vive en un hook montado en UI (`useAchievements.ts`).
4. **Cadena de features acoplada por hosts globales (F1, media).** `healthSyncController → stepsSync → stepRepo.bulkUpsert → dailySteps → useAchievementsData + useWidgetSyncHost`; `AppShell` monta juntos notificaciones, health, widget, idioma en vivo, deep links y logros (`AppShell.tsx:37-42,91-107`).
5. **Backup/restore/migraciones mezclan mantenimiento, legacy y `db` crudo (D5, media).** `backup.ts` tiene 18 imports (15 internos + 3 de Capacitor; incluye bootstrap legacy, migración de notas, rebuild de PRs y backfill); `restoreBackup.ts` pasa `db` a `applyIdentityMerge`; `identityMerge.ts` (538 L) está en `domain/` pero conoce nombres de tablas y meta keys.
6. **ByPass de Dexie ya documentado en H12 (D2, media):** 9 módulos de runtime fuera de `data/repositories/` con ~65 operaciones `db.`/Dexie; la UI sí cumple (`uiDb=0`), pero 12 componentes/páginas importan orquestadores de `data/` directamente.
7. **Capas invertidas (A1, media, H18):** `lib/telemetry.ts:10` → `data/appSettings`; `lib/intl.ts:2`, `lib/logger.ts:10`, `lib/saveToGallery.ts:6` → `domain`; `domain/settings.ts:4` → `lib/duration`; `i18n/catalog/routinesEn.ts:2-3` → `data/seed`. Además `AppLanguage` vive en `domain/onboarding.ts:30` y lo importan 129 archivos (120 solo ese tipo).
8. **Chequeos de plataforma y plugins esparcidos por UI y hooks (P1, media):** 31 archivos referencian `Capacitor`/`isNativePlatform`/`getPlatform`; 5 componentes/páginas importan `@capacitor/*` directo y 12 hooks también; `RestTimerOptions` recibe `isNativePlatform` como prop booleana.
9. **Claves duplicadas como literales (D3/D4, media):** las 33 claves `meta` están clasificadas en `metaKeys.ts` pero re-declaradas como literales en 15+ archivos (`stepRepo.ts:12-13`, `useTheme.ts:47,55`, `useNotifications.ts:27`, `seeding.tsx:28`…); `factoryReset.ts:19-31` mantiene la lista de 9 claves de `localStorage` + 1 de `sessionStorage` con 8 literales cuyos dueños viven en stores/hooks/lib.
10. **God modules y hubs de contrato (A4, media):** `domain/types.ts` fan-in 249; `data/repositories/index.ts` fan-in 64 (55 hooks); `hooks/useSettings.ts` fan-in 44; `pages/EntrenarPage.tsx` 50 imports / 423 L; `hooks/useActiveSession.ts` 23 imports / 420 L; `components/settings/DataSection.tsx` 283 L orquestando backup/restore/import/CSV/snapshot.

---

## 1. Grafo de imports

### 1.1 Métricas (743 archivos, 2.805 aristas internas, 25 paquetes externos)

| Ranking | Fan-in (importadores únicos) | Fan-out (imports internos) |
|---|---|---|
| 1 | `domain/types.ts` — **249** | `pages/EntrenarPage.tsx` — **50** |
| 2 | `domain/onboarding.ts` — **131** (120 solo `AppLanguage`) | `app/router.tsx` — 44 (43 páginas lazy) |
| 3 | `domain/dates.ts` — 87 | `pages/EjercicioDetailPage.tsx` — 28 |
| 4 | `lib/intl.ts` — **71** | `components/stats/EntrenamientoStats.tsx` — 26 |
| 5 | `data/repositories/index.ts` — **64** | `data/repositories/index.ts` — 26 (fachada) |
| 6 | `domain/settings.ts` — 57 | `pages/StepsPage.tsx` — 26 |
| 7 | `hooks/useSettings.ts` — **44** | `pages/PerfilPage.tsx`, `pages/RutinaDetailPage.tsx` — 24 |
| 8 | `i18n/catalog/index.ts` — 43 | `hooks/useActiveSession.ts` — **23** |
| 9 | `components/ui/Button.tsx` — 38 | `pages/EntrenamientoPage.tsx`, `PlanificadorPage.tsx`, `RutinasPage.tsx` — 22 |
| 10 | `components/layout/AppHeader.tsx` — 37 | `components/onboarding/OnboardingWizard.tsx`, `components/workout/WorkoutDetail.tsx` — 21 |
| 11 | `data/repositories/dexie/db.ts` — 35 | `components/layout/AppShell.tsx` — 19 |
| 12 | `domain/volume.ts` — 33 | `data/backup.ts` — 15 |
| 13 | `data/repositories/types.ts` — 29 | `hooks/useAchievementsData.tsx` — 12 repos + 15 live queries |
| 14 | `hooks/useLiveList.ts`, `useThemeColors.ts`, `components/charts/ChartTooltip.tsx` — 22 | `domain/identityMerge.ts` — 538 L (no import, pero 30 tablas conocidas) |
| 15 | `hooks/useExerciseCatalog.ts`, `store/activeWorkoutStore.ts`, `components/charts/chartStyle.ts` — 21 | `components/settings/DataSection.tsx` — 283 L |

Notas: el fan-in de `domain/types.ts` es en su mayoría de tipo (contrato compartido de 52 exports); el de `domain/onboarding.ts` es un falso hub: **120 de 129** importadores piden solo `type AppLanguage`. `i18n` importa `domain` 10 veces, `hooks` importa `data` 76 (55 al índice de repositorios), `components` importa `data` 15 (0 a `repositories`, 0 a `db`).

### 1.2 Ciclos

- **Ciclos de valor (runtime): 0** (coincide con `scripts/architecture-baseline.json` › `cycles: 0`).
- **3 componentes fuertemente conexos si se cuentan imports de tipo (13 archivos):**
  1. `domain/catalog.ts` ↔ `domain/types.ts` ↔ `domain/muscleMap.ts` — `types.ts:4` importa **valores** de `catalog.ts`; `catalog.ts:5` y `muscleMap.ts:7` importan **tipos** de `types.ts`; `types.ts:5` importa tipo de `muscleMap.ts`. Es el único ciclo con arista de valor (`types → catalog`).
  2. `domain/planDuration.ts` ↔ `domain/routineResolution.ts` — `routineResolution.ts:7` importa valor `fitPlanToDuration`; `planDuration.ts:4` importa tipos de vuelta.
  3. `i18n/catalog/guidesEn/*` (8 archivos) — cada guía importa `type GuideEn` de `guidesEn/index.ts` (barrel), y el índice importa los valores de las 7 guías (`guidesEn/index.ts:14-20`).

Ninguno rompe ejecución, pero los dos primeros son deuda de contrato: `domain/types.ts` mezcla tipos con vocabulario de `catalog.ts` (constantes de opciones/labels) y `routineResolution`/`planDuration` se referencian mutuamente.

### 1.3 Capas vs PLAN y carpetas bidireccionales

| Capa origen → destino | Aristas | Veredicto vs PLAN/AGENTS |
|---|---:|---|
| `components → domain` | 440 | OK (cálculo puro) |
| `pages → components` | 299 | OK |
| `components → components` | 412 | OK (charts/ui compartidos, sin bidireccionalidad entre features) |
| `components → hooks` | 179 | OK |
| `pages → domain` / `pages → hooks` | 131 / 124 | OK |
| `hooks → domain` | 117 | OK |
| `data → domain` | 113 | OK |
| `components → lib` | 97 | OK (formato/logger/telemetría) |
| `hooks → data` | 76 | 55 al índice de repositorios; 21 a bridges/orquestadores (aceptable, con matiz) |
| `components → i18n` | 44 | OK |
| `components → store` | 20 | OK (sesión activa) |
| `hooks → lib` | 18 | OK |
| `store → domain` | 17 | OK |
| `components → data` | **15** | **Matiz:** 0 repos, pero 12 archivos componentes/páginas importan orquestadores (`backup`, `restoreBackup`, `importWorkouts`, `importCsv`, `migrationSnapshot`, `healthSyncController`, `appSettings`, `workoutDeletion`, `exerciseMuscles`, `routinePersistence`) |
| `app → pages` | 43 | OK (router) |
| `i18n → domain` | 10 | aceptable (tipos/vocabulario), pero labels ES/EN viven en `domain/catalog.ts` |
| `data → lib` / `lib → data` | 8 / **1** | **Inversión** (`lib/telemetry.ts:10 → data/appSettings`) |
| `lib → domain` / `domain → lib` | **4** / **1** | **Inversión** (`lib/intl.ts:2`, `lib/logger.ts:10`, `lib/saveToGallery.ts:6`; `domain/settings.ts:4`) |
| `i18n → data` | **2** | **Inversión** (`i18n/catalog/routinesEn.ts:2-3 → data/seed/routines/*`) |
| `domain → data/store/hooks/i18n/components` | 0 | OK |
| `data → store` | 0 | OK (reset de stores inyectado desde `app/resetStores.ts`) |
| `UI → data/repositories/dexie` | **0** | OK (`uiDb=0`, `uiRepoBypass=0`) |

**Pares bidireccionales:**
- `data/migrations ↔ data/repositories` (2 aristas vs 5): `migrations/backfillUidV7.ts:6-7` importa `schema`/`uid`; `repositories/dexie/migrations.ts:7-16` importa 5 módulos de `migrations/`.
- `data/catalogLoader.ts ↔ data/seed` (1 vs 1): `catalogLoader.ts:3 → seed/translations`; `seed/reseeder.ts:43` importa dinámicamente `catalogLoader`.
- `app ↔ components/layout` (3 vs 2): `app/seeding.tsx:10 → SnapshotFailedGate`; `AppShell.tsx:6`, `SeedingGate.tsx:6` y `DataSection.tsx:17` importan `app/seeding*`.
- A nivel capa: `lib ↔ data`, `lib ↔ domain`, `app ↔ components` (ver tabla).

**Guardrail actual:** `scripts/architecture-audit.mjs` + `architecture-baseline.json` mide `dataToStore`, `domainToData/Hooks/I18n`, `uiDb`, `uiRepoBypass`, `cycles`, `statsExternal`; **no mide** `lib → data/domain`, `i18n → data`, `UI → @capacitor/*`, `UI → data/orquestadores`, ni cobertura de listas de tablas/claves.

### 1.4 Grafo actual (capas y módulos)

```mermaid
flowchart LR
  subgraph UI["UI"]
    pages["pages/ · 48"]
    comps["components/ · 288"]
  end
  app["app/ · 5"]
  hooks["hooks/ · 100"]
  store["store/ · 12"]
  i18n["i18n/ · 40"]
  lib["lib/ · 19"]
  data["data/ orquestadores + bridges · 63"]
  repos["data/repositories/ · 35"]
  idb["IndexedDB / Dexie"]
  domain["domain/ · 128"]
  native["Android nativo · 22"]

  app -->|43| pages
  app -->|2| comps
  comps -->|3| app
  pages -->|299| comps
  pages -->|124| hooks
  comps -->|179| hooks
  comps -->|440| domain
  pages -->|131| domain
  hooks -->|117| domain
  data -->|113| domain
  comps -->|44| i18n
  comps -->|97| lib
  comps -->|20| store
  comps -->|15| data
  hooks -->|55| repos
  hooks -->|21| data
  hooks -->|8| i18n
  hooks -->|7| store
  data -->|8| lib
  data -->|7 db| repos
  lib -->|1 appSettings| data
  lib -->|4| domain
  domain -->|1 TimeFormat| lib
  i18n -->|10| domain
  i18n -->|2 seeds| data
  store -->|17| domain
  repos --> idb
  data -->|plugins| native
```

---

## 2. Acoplamiento de datos

### 2.1 Dexie fuera de `data/repositories/` (H12, verificado)

- **UI:** 0 imports de `db`/Dexie; 0 imports de `data/repositories/dexie` (los hooks son la frontera; 55 hooks importan la fachada `data/repositories/index.ts`).
- **Runtime fuera de repos (10 módulos, ~65 operaciones, H12):** 9 tocan `db` directo — `app/seeding.tsx:6` (`db.verno`/`db`), `data/backup.ts:8` (20 usos, transacciones en `:75,272`), `data/factoryReset.ts:4` (5 usos, `db.tables` en `:77-78`), `data/importWorkouts.ts:5` (`db.transaction` en `:26`), `data/restoreBackup.ts:8` (pasa `db` a `applyIdentityMerge`), `data/seed/reseeder.ts:3` (34 usos), `data/workoutDeletion.ts:4` (`:25`), `data/workoutSession.ts:8` (`:111,117`), `data/deviceMetaCarry.ts:9` (`import Dexie`, abre la base anónima aparte) — y `data/migrationSnapshot.ts:6` importa `Dexie` dinámico (sin el singleton `db`).
- **Solo tipos (4):** `data/identityMergeApply.ts:5`, `data/migrations/backfillCatalogRefs.ts:5`, `data/migrations/backfillUidV7.ts:5`, `data/sessionNoteMigration.ts:4`. Aceptable.
- **Matiz positivo:** `factoryReset.ts:33-34,77-78` y `migrationSnapshot.ts:283-284,356-357` usan `db.tables` en runtime en vez de listas fijas (no se desactualizan al agregar una tabla). `migrationSnapshot` además no importa el singleton `db` a propósito (`:6`, `Dexie` dinámico).
- **Costo:** `workoutSession`/`importWorkouts`/`workoutDeletion` reimplementan transacción + repos en vez de un puerto de mantenimiento; `reseeder` conoce 9 tablas por nombre.

### 2.2 Conocimiento del schema repartido (qué se rompe al agregar una tabla)

| Lista / conocimiento | Archivo:línea | Contenido |
|---|---|---|
| Schema Dexie | `data/repositories/dexie/schema.ts:34-74` | `GymLabDB` con 30 tablas; `SYNC_TABLES` en `:74` |
| Migraciones versionadas | `data/repositories/dexie/migrations.ts:7-16,465-585` | versiones + nombres de tablas directos (`'workouts'`, `'meta'`, `routines`…) |
| Backup | `data/backup.ts:37-68` | `ALL_TABLES` (30) y transacciones `:75,:272` |
| Merge de identidad | `domain/identityMerge.ts:47-84` | `MERGED_TABLES` (22) + `EXCLUDED_TABLES` (8); `CUSTOM_ID_TABLES` en `:88` |
| Sync | `domain/syncableTables.ts:8-35` | `ORIGINAL_SYNC_TABLES` (7) + `NEW_SYNCABLE_TABLES` (10) + `achievementClaims` |
| Una fila por día | `domain/perDayTables.ts:5-9` | `PER_DAY_TABLES` (4) + `PER_DAY_DEDUPE_ON_MIGRATION` (3) |
| Cohorte / cuenta | `domain/accountCohort.ts:16-44` | `USER_DATA_TABLES` (14) + `USER_META_KEYS` (5) + `ACCOUNT_COHORT_META_KEY` |
| Claves `meta` | `domain/metaKeys.ts:7-62` | 33 claves en `SYNCED`/`DEVICE` + 8 `CARRIED` |

**Tests que fijan las listas:** `tests/unit/data/backup.test.ts:163-165` (longitud 30 exacta); `tests/unit/data/identityMergeApply.test.ts:163-168` (partición `MERGED ∪ EXCLUDED = ALL_TABLES = db.tables`); `tests/unit/domain/identityMerge.test.ts:48-49`; `tests/unit/domain/perDayTables.test.ts:40`; `tests/unit/domain/accountCohort.test.ts:31,74`; `tests/unit/data/v23.migration.test.ts:62-63,77`; `tests/unit/domain/metaKeys.test.ts:20-33`.

**Al agregar una tabla hoy hay que recordar, sin error de compilación si se omite:** (1) `schema.ts` + versión Dexie y `migrations.ts`; (2) `backup.ts` (`ALL_TABLES`, si no se pierde en export/import y falla `backup.test.ts`); (3) `identityMerge.ts` (`MERGED` o `EXCLUDED`; si no, el merge no la copia o rompe el test de partición); (4) `syncableTables.ts` si sincroniza (hooks `uid`/`updatedAt` en `syncHooks.ts:34`); (5) `perDayTables.ts` si es una fila por día; (6) `accountCohort.ts` si es dato de usuario; (7) `metaKeys.ts` solo para claves `meta`. Además `reseeder.ts` la ignora salvo edición manual y `deviceMetaCarry`/`accountCohortRepo`/`backup.ts` acceden a `meta` por nombre.

### 2.3 Claves `meta`: clasificación central, literales repartidos

- `domain/metaKeys.ts` es el registro de clasificación (33 claves; test `metaKeys.test.ts` falla si aparece una clave camelCase sin clasificar o duplicada entre listas). Es un buen guardrail.
- **Pero** los dueños no importan las constantes desde un módulo único: re-declaran el literal. Ejemplos: `stepsGoal`/`strideLengthCm` en `stepRepo.ts:12-13`, `accountCohort.ts:35-41` y `metaKeys.ts:12-13`; `onboardingDone` en `onboarding.ts:6`, `accountCohort.ts:36`, `accountCohortRepo.ts` (que además hace `db.meta.bulkGet` directo); `theme`/`palette` literales en `useTheme.ts:47,55`; `notificationLastChecked` en `useNotifications.ts:27`; `healthPermissionAskedAt` en `healthSyncController.ts:17`; `healthLastSyncAt` en `stepsSync.ts:24`; `healthBackgroundPrompt` en `healthBackgroundPreference.ts:10`; `avatarUri` en `useAvatar.ts:6`; `seedVersion` en `seeding.tsx:28` y `reseeder.ts:32,90`; `exerciseFavorites`/`exerciseRecents` en `useExerciseFavorites.ts:7-8`; `unlockedAchievements`/… en `achievementKeys.ts:3-12`.
- Riesgo: renombrar una clave en el dueño deja la clasificación (y el merge/sync/cohorte) apuntando a la vieja; el test de `metaKeys` detectaría una clave nueva sin clasificar, pero **no** una clave duplicada en otro archivo.

### 2.4 `localStorage` / `sessionStorage` y reset de fábrica

| Clave | Dueño real | Duplicada en `factoryReset.ts` |
|---|---|---|
| `gymLab-activeWorkout` | `store/activeWorkout/persistence.ts:7` | `:20` (literal) |
| `gymlab-goals` | `store/goalStore.ts:27` | `:21` |
| `gymlab-equipment` | `store/equipmentStore.ts:33` | `:22` |
| `gymlab.theme` / `gymlab.palette` | `hooks/useTheme.ts:10-11` | `:23-24` |
| `gymlab.recentCalculators` | `components/calculators/catalog.ts:36` | `:25` |
| `gymlab-pending-photo-angle` | `lib/photoCapture.ts:10` | `:26` |
| `gymLab-plannerConfig`, `gymLab-routineDraft` | `domain/storageKeys.ts:3-4` | `:27-28` (importadas) |
| `gymLab-preloadReload` | `main.tsx:18` | `:31` (literal) |
| `gymlab.debug` | `domain/logger.ts:5` | no se resetea (intencional?) |
| `gymlab.activeAccountId` | `data/activeAccount.ts:6` | no se resetea (decisión de cuenta) |
| `gymlab.deviceMetaCarried.*` | `data/deviceMetaCarry.ts:16` | no se resetea |
| `gymlab.sessionClockHighest` | `data/sessionClock.ts:6` | no se resetea |

Solo 2 de las 10 claves que limpia el reset vienen de una constante compartida; 8 (7 de `localStorage` + 1 de `sessionStorage`) son literales duplicados en `factoryReset.ts:19-31`. Un renombre de store/theme/calculadoras deja el reset incompleto **sin fallar ningún test** salvo el que fije la lista (`tests/unit/data/factoryReset.test.ts`).

### 2.5 Backup / restore / migraciones / legacy

- `data/backup.ts` es un orquestador de 18 imports (`:5-22`, 15 internos + 3 de Capacitor): plugins (`Filesystem`, `Share`), `db`, `syncHooks`, `achievementClaimRepo`, `metaRepo`, bootstrap legacy de claims, migración de notas de journal, `rebuildPrsAndVolumes`, `backfillCatalogRefs` y reglas de dominio (`perDayTables`, `dates`, `settings`). Exporta e importa además con ramas legacy (`:328-340`).
- `data/restoreBackup.ts:6-11` conoce `MERGED_TABLES`, `SYNCABLE_TABLES`, `db`, `backup`, `migrationSnapshot` y `identityMergeApply`.
- `domain/identityMerge.ts` (538 L) es planificador puro pero conoce 30 tablas, `meta` sincronizadas y claves de catálogo; `data/identityMergeApply.ts` ejecuta y reconstruye PRs.
- `data/factoryReset.ts` (140 L) inyecta dependencias correctamente, pero importa `db` y `migrationSnapshot`/`liveStepsBridge`/`localNotificationsBackend` directo.
- Tamaños del cluster: `migrationSnapshot.ts` 400 L, `backup.ts` 364 L, `factoryReset.ts` 140 L, `identityMerge.ts` 538 L, `identityMergeApply.ts` 81 L, `reseeder.ts` 95 L (2.017 L).
- Legacy/migraciones dispersos (H16/H17 de `03`): `achievementClaimsBootstrap.ts`, `sessionNoteMigration.ts`, `legacyWindowClock.ts`, `sessionClock.ts`, `accountSession.ts` fuera de `data/legacy/` o `data/migrations/`.

---

## 3. Estado global

### 3.1 Stores Zustand (6)

| Store | Persistencia | Consumidores |
|---|---|---|
| `activeWorkoutStore` (6 slices en `store/activeWorkout/`) | `persist` custom + `debouncedPersistStorage`, clave `gymLab-activeWorkout` (`persistence.ts:7`) | 21 archivos (componentes, hooks, páginas, reset) |
| `equipmentStore` | `persist` localStorage `gymlab-equipment` (`:33`) | onboarding, filtros de equipamiento, planificador |
| `goalStore` | `persist` localStorage `gymlab-goals` (`:27`) | objetivos e1RM |
| `plannerStore` | `persist` clave de `domain/storageKeys.ts:3` | planificador |
| `routineDraftStore` | `persist` clave de `domain/storageKeys.ts:4` | builder de rutinas |
| `tourStore` | efímero | tour |

`activeWorkoutStore.ts:84,113` llama `track()` y `playBoxingBellSound()` dentro de acciones del store (dominio de UI/sonido/telemetría dentro del store). `store/activeWorkout/helpers.ts:5` tiene contador mutable de módulo (`let setCounter = 0`).

### 3.2 Singletons, estado mutable de módulo y event bus

| Módulo | Estado mutable | Consumidores / nota |
|---|---|---|
| `data/healthSyncController.ts:34-40` | `let status`, `inFlight`, `inFlightMode`, `listeners = new Set()` | singleton + event bus manual con `useSyncExternalStore` (`useHealthSync.ts:86`); consumido por AppShell, PermissionsSection, HealthSyncBanner, useHealthSync, useHealthSyncHost, StepsPage |
| `data/stepsSync.ts:30-32` | caché de sesión (`sessionAvailable`, `sessionPermission`, `sessionStrideLengthCm`) | invalidada solo desde `useHealthSyncHost` (acopla host UI con data) |
| `lib/telemetry.ts:33-42` | `enabled`, `gateSettled`, `pendingEvents` (cola ≤50), `posthogClient`, `sentryLoaded` | importado por 17 archivos / 25 `track()`; su gate se fija desde `AppShell.tsx:63` |
| `lib/logger.ts:24` | `cachedState` leído de `localStorage` | global |
| `data/activeAccount.ts:45` | `bootAccount` cacheado una vez | base activa del arranque |
| `data/supplementRepo.ts:20` | `seedPromise` (singleton de siembra) | idempotencia |
| `lib/backHandlers.ts:8` | pila global `handlers` | back físico Android (`useHardwareBack`) |
| `lib/scrollMemory.ts:5` | `Map` global de scroll | navegación |
| `lib/haptics.ts:65` | backend inyectado | tests/plataforma |
| `lib/feedback.ts:5` | `audioCtx` compartido | audio |
| `components/body/MuscleDummy.tsx:22-23` | `CACHE` / `PENDING` del SVG corporal | render |

### 3.3 Contextos React y ajustes

- `app/seeding.tsx:46` (`SeedingContext`): arranque mínimo/seed; consumido por AppShell, DataSection y gates.
- `hooks/useAchievementsData.tsx:88` (`AchievementsDataContext`): contexto **muy ancho** (22 campos, 15 live queries, 12 repos), ver §5.
- `charts/StatsRangeContext`, `charts/ChartSizing`, `charts/ChartCardVariant`: contextos locales de presentación, acotados (correcto).
- **Ajustes:** `hooks/useSettings.ts` lee `meta.settings` con `useLiveQuery` y es importado por 45 archivos (32 componentes, 8 páginas, 5 hooks); cada consumidor abre su propia suscripción reactiva al mismo registro. `useTheme.ts` escribe **doble** (`localStorage` + `meta.theme/palette`, `:46-47,54-55`) y no pasa por `useSettings`; solo 3 archivos lo consumen. La telemetría/consentimiento se escribe desde `useSettings.update` y se aplica en `AppShell` (`lib/telemetry.applyTelemetryConsent`).

---

## 4. Acoplamiento de plataforma y frontera web↔nativo

### 4.1 Chequeos de plataforma y plugins desde UI/hooks

- **31 archivos** referencian `Capacitor`, `isNativePlatform()` o `getPlatform()`: 9 en `data/` (bridges), 11 hooks, 4 en `lib/`, 4 componentes, 2 páginas y `RestTimerOptions.tsx` (solo recibe la prop `isNativePlatform`).
- **5 archivos de UI importan `@capacitor/*` directo:** `components/session/SessionImageExport.tsx:3` (`Capacitor`), `components/settings/PermissionsSection.tsx:7` (`Capacitor`), `components/workout/RestTimer.tsx:6-7` (`App`, `Capacitor`), `pages/AjustesPage.tsx:6` (`App`), `pages/StepsPage.tsx:7` (`Capacitor`). `components/workout/RestTimerOptions.tsx:25,43` recibe además `isNativePlatform: boolean` como prop.
- **12 hooks importan `@capacitor/*`:** `useActiveSession` (appStateChange/back), `useCardioTracking`, `useHardwareBack`, `useHealthBackgroundPermission`, `useHealthSync`, `useHealthSyncHost`, `useLiveSteps`, `useNotifications`, `useRestAlert`, `useWidgetDeepLinks`, `useWidgetSyncHost`, `usePhotoRestore`.
- **Plugins locales registrados (4) y nombres coincidentes con `@CapacitorPlugin`:** `GymLabWidget` (`widgetBridge.ts:23` ↔ `GymLabWidgetPlugin.java:9`), `GymLabLiveSteps` (`liveStepsBridge.ts:62` ↔ `GymLabLiveStepsPlugin.kt:16`), `GymLabSettings` (`appSettings.ts:19` ↔ `GymLabSettingsPlugin.java:18`), `GymLabHealth` (`healthBridge.ts:79` + `healthBackgroundBridge.ts:19` ↔ `GymLabHealthPlugin.kt:28`). Solo `GymLabWidget` y `GymLabLiveSteps` tienen test de nombre exacto (`widgetBridge.test.ts:23-28`, `liveStepsBridge.test.ts:60-70`); los otros dos no lo fijan.
- **Matiz:** `backup.ts:5-7` también usa plugins Capacitor dentro de un orquestador de datos; `appSettings.ts` mezcla ajustes del sistema, telemetría nativa y batería en un solo bridge (5 métodos).

### 4.2 SharedPreferences nativas y quién las escribe/lee

| Prefs (archivo) | Claves | Escritura | Lectura | Test |
|---|---|---|---|---|
| `gymlab_widget` | `steps`, `goal`, `date`, `updatedAt`, `strideCm`, `liveSteps`, `liveDate` (`WidgetRender.java:22-31`) | JS vía `GymLabWidget.update` (solo snapshot) y nativo (`WidgetRender.saveSnapshot:131-146`, `recordLiveRender:187-209`, worker) | `WidgetRender` (providers y worker) | JVM `WidgetRenderTest.java` (23 tests); JS `widgetBridge.test.ts` mockea el plugin |
| `gymlab_widget_debug` | `steps` | solo nativo, solo debug (`WidgetRender.java:36-37,81-93`) | nativo | E2E debug |
| `gymlab_live_steps` | `enabled`, `lang` (`LiveSteps.kt:15-17`) | JS vía plugin (`enable/disable/setLanguage`) y nativo | servicio en vivo / notificación | JVM `LiveStepsRenderTest`, `LiveStepsTextTest`; JS `liveStepsBridge.test.ts`, `useLiveStepsLanguage.test.tsx` |
| `gymlab_live_steps_samples` | `samples` serializado `hora:contador;…` (`LiveStepsSamples.kt:13-14,130-131`) | solo nativo | servicio en vivo | JVM `LiveStepsSamplesTest.kt` (7) |
| `gymlab_telemetry` | `consent` (`NativeTelemetry.java:15-16`) | JS vía `GymLabSettings.setTelemetryConsent` (`appSettings.ts:37-46`) | `NativeTelemetry.initIfConsented` al arrancar y toggle en caliente | JS `appSettings.test.ts`; JVM sin test de prefs |

Solo 3 archivos de prefs cruzan la frontera JS↔nativo (`gymlab_widget`, `gymlab_live_steps`, `gymlab_telemetry`); `gymlab_live_steps_samples` y la debug son nativas puras. **No hay lectura de localStorage/IndexedDB desde nativo ni de SharedPreferences desde JS** (siempre vía plugin), lo cual es un buen límite.

### 4.3 Contrato del snapshot del widget, deep link y defaults

- **Snapshot JS:** `data/widgetBridge.ts:8-16` define `WidgetSnapshot { steps, goal, date, strideCm }`; `GymLabWidgetPlugin.java:13-17` lee exactamente `steps/goal/date/strideCm` (stride opcional). `WidgetRender.saveSnapshot:131-146` persiste en `gymlab_widget` con formato de fecha local `yyyy-MM-dd` (`WidgetRender.java:99-101`) espejo de `toLocalDateStr()` en `domain/dates.ts`.
- **Duplicaciones contractuales:** `DEFAULT_WIDGET_STRIDE_CM = 70` (`widgetBridge.ts:20`) ↔ `DEFAULT_STRIDE_CM = 70f` (`WidgetRender.java:34`) ↔ `defaultStrideFromHeight` 70 cm (`domain/stepsTracker.ts:22-23`); **`DEFAULT_STEPS_GOAL = 7_000`** (`domain/stepsTracker.ts:9`) vs **`DEFAULT_GOAL = 10_000`** (`WidgetRender.java:32`) — drift real de meta por defecto; `stepsForSnapshotSave`/piso de live steps replican reglas de negocio en Java (`WidgetRender.java:120-130,187-209`).
- **Deep link:** `com.gymlab.app://pasos` en `data/widgetDeepLinks.ts:3,8`, `WidgetRender.java:43` (`PASSOS_URL`), y `scheme`/`host` en `AndroidManifest.xml:53-58`; `useWidgetDeepLinks.ts:17-33` escucha `getLaunchUrl`/`appUrlOpen`.
- **Idioma en vivo:** `useLiveStepsLanguage.ts:12-16` empuja `i18n.language` al plugin; `LiveSteps.kt:27-37` normaliza a `es|en` con `LiveStepsRender.normalizeLanguage`. La UI de `Ajustes`/`LiveSteps` muestra el estado que devuelve el nativo.
- **Cobertura de contrato:** 11 archivos de test JS de frontera (`widgetBridge`, `widgetDeepLinks`, `liveStepsBridge`, `healthBridge`, `healthSyncController`, `appSettings`, `localNotificationsBackend`, `restAlertBridge`, `stepsSync`, `factoryResetLiveWidget`, `useWidgetHosts`) mockean `@capacitor/core`; del lado nativo hay 15 clases JVM (~133 `@Test`) que llaman métodos estáticos puros (no el `PluginCall`). **Ningún test cruza el nombre del campo/clave entre TS y Java**; el contrato vive solo en comentarios (`widgetBridge.ts:19`, `widgetDeepLinks.ts:2`, `WidgetRender.java:42`). Tampoco hay test que lea el mismo fixture en ambos lados.

---

## 5. Acoplamiento entre features

- **Logros ↔ todo (`useAchievementsData`):** `hooks/useAchievementsData.tsx:8-20` importa **12 repositorios** (`achievementClaimRepo, activeProgramRepo, bodyWeightRepo, exerciseRepo, guideRepo, mealRepo, metaRepo, prRepo, progressPhotoRepo, stepRepo, workoutRepo, workoutSetRepo`) y hace **15 live queries** (`:91-150`); el `value` agrupa 22 campos. Se referencia en 17 archivos (15 consumidores fuera del módulo): el host global (`AppShell.tsx:14,91`), `/logros`, `/pasos` (`StepsPage.tsx:51`), `/perfil`, `/cuerpo`, `/objetivos`, periodización (`PeriodizationSection`), `EntrenoTab`, fotos y notificaciones (`useNotifications`), además de `useBodyProfile`, `useStepData`, `useAchievementProgress`. Es un trade-off deliberado (evita escaneos duplicados de Dexie), pero acopla **logros ↔ pasos ↔ comidas ↔ peso ↔ fotos ↔ entrenos** en un solo contexto y re-renderiza consumidores ante cualquier escritura.
- **Escritura de logros en un hook de UI:** `hooks/useAchievements.ts:6,131-186` lee/escribe 3 claves `meta` (`ACHIEVEMENT_CUMULATIVE_BASE_KEY`, `ACHIEVEMENT_POLICY_ACTIVATION_KEY`, `ACHIEVEMENT_PR_BASE_KEY`) y `achievementClaimRepo`; se monta en `AchievementsHost` (UI). El bootstrap legacy se dispara desde `useAchievementsData.tsx:21,164-175`.
- **Cadena salud → pasos → widget/logros/notificaciones:** `healthSyncController.ts` → `stepsSync.ts:8,106` (`stepRepo.bulkUpsert`) → `dailySteps` → `useAchievementsData` (stepStats) y `useWidgetSyncHost.ts:12-31` (`stepRepo.getByDate/getGoal/getStrideLengthCm` → `buildWidgetSnapshot` → plugin nativo). `useNotifications.ts` también consume `useAchievementsData` (rachas/entrenos) y `useSettings`. `AppShell.tsx:37-42` monta en bloque `useNotificationScheduling`, `useHealthSyncHost`, `useWidgetSyncHost`, `useLiveStepsLanguage`; `useWidgetDeepLinks` en `:52`; telemetría en `:63`.
- **Widget ↔ pasos ↔ i18n ↔ nativo:** `useWidgetSyncHost` lee `stepRepo` directo; `useLiveStepsLanguage` traduce `i18n.language` a `setLanguage`; `factoryReset` llama `clearLiveStepsData` y `deleteAllSnapshots`; `PermissionsSection` llama directo a `healthSyncController` y `appSettings` (sin hook intermedio).
- **Telemetría transversal:** 17 archivos importan `lib/telemetry` (hooks, páginas, componentes, `data/stepsSync.ts`, `store/activeWorkoutStore.ts`), 25 llamadas `track()`; el consentimiento nativo se sincroniza desde `lib/telemetry.ts:10` a `data/appSettings` (inversión de capa H18).
- **i18n:** 44 aristas `components → i18n`, 20 `pages → i18n`, 8 `hooks → i18n`; **68 archivos** importan helpers `i18n/catalog` (`localizeExercise`, `localizeRoutine`, `localizeMuscleGroup`…). `i18n/catalog/en.ts` importa etiquetas ES/EN de `domain/catalog.ts` y `i18n/catalog/routinesEn.ts:2-3` importa 2 seeds de `data/seed/routines` (i18n→data). `AppLanguage` en `domain/onboarding.ts:30` lo piden 129 archivos (120 solo el tipo).
- **Entre componentes de features:** no hay pares bidireccionales. Los cruces son unidireccionales y de reutilización: `stats → charts` (67), `profile → charts` (19), `body → charts` (17), `steps → charts` (12), `workout → ui` (10), `routines → ui` (9), `stats → profile` (3, reutiliza `BodyWeightChart`/`VolumeChart`/`E1rmChart`), `workout → session` (3), `workout → exercises` (3), `onboarding → routines` (2: `PlanCoverageNote`, `PlanPreview`), `layout → tour` (2). `components/charts/*` es de facto la librería compartida de gráficos; `components/ui/*` la de primitivas.
- **God modules / hooks anchos:** `pages/EntrenarPage.tsx` (50 imports, 423 L) mezcla home, calendario, racha, PRs, logros, journal, retos, deload, plantillas rápidas y onboarding; `hooks/useActiveSession.ts` (23 imports, 420 L) mezcla store, PRs, racha, ajustes, catálogo, notas, finalización, sugerencias, dominio, audio, hápticas, logger, telemetría y `Capacitor`; `components/stats/EntrenamientoStats.tsx` 26 imports; `components/settings/DataSection.tsx` (283 L) orquesta 6 módulos de datos + seeding.

### Cadena de acoplamiento principal (resumen)

```mermaid
flowchart LR
  health["Health Connect / capacitor-health"] --> controller["healthSyncController (singleton + listeners)"]
  controller --> stepsSync["stepsSync (caché de sesión)"]
  stepsSync --> stepRepo["stepRepo (dailySteps)"]
  stepRepo --> ach["useAchievementsData (15 liveQueries, 12 repos)"]
  stepRepo --> widgetHost["useWidgetSyncHost"]
  widgetHost --> widgetBridge["widgetBridge → GymLabWidget (prefs gymlab_widget)"]
  ach --> claims["useAchievements (claims + meta)"]
  ach --> pages["/pasos, /perfil, /cuerpo, /objetivos, /entrenar, notificaciones"]
  i18n["i18n"] --> liveLang["useLiveStepsLanguage"] --> liveNative["GymLabLiveSteps (prefs gymlab_live_steps)"]
  settings["useSettings (45 consumidores)"] --> telemetry["lib/telemetry → GymLabSettings → prefs gymlab_telemetry"]
```

---

## 6. Hotspots y propuestas de desacoplamiento

Severidad: **alta** = riesgo de pérdida/inconsistencia silenciosa o bloquea cambios seguros; **media** = fricción y deuda estructural con impacto acotado; **baja** = higiene. Esfuerzo: S (≤1 día), M (2–4 días), L (>4 días). Orden = prioridad sugerida dentro del roadmap (1 antes que 3).

| ID | Hotspot | Sev. | Evidencia | Propuesta concreta | Esf. | Riesgo | Orden |
|---|---|---|---|---|---|---|---|
| **D1** | Conocimiento del schema repartido en 8 listas manuales | **alta** | `backup.ts:37` (30 tablas), `identityMerge.ts:47,74` (22+8), `syncableTables.ts:8-35`, `perDayTables.ts:5-9`, `accountCohort.ts:16-44`, `schema.ts:34-74`, `migrations.ts:7-16`; 5 tests de partición | Crear `data/schema/tableRegistry.ts` con una entrada por tabla y flags (`backup`, `identityMerge`, `syncable`, `perDay`, `userData`, `resetScope`, `seed`). Derivar `ALL_TABLES`, `MERGED_TABLES`, `EXCLUDED_TABLES`, `SYNCABLE_TABLES`, `PER_DAY_TABLES`, `USER_DATA_TABLES` de ahí; `identityMerge` puro recibe la política por parámetro (`IdentityMergePolicy`) desde `data/`. Test único: registro ≡ `GymLabDB` ≡ `db.tables` y partición completa. | M | medio (alto si se olvida un test; mitigado por el test de registro vs `db.tables`) | **1** |
| **P2** | Contrato web↔nativo sin fuente única ni test cruzado | **alta** | Snapshot `widgetBridge.ts:8-16` vs `GymLabWidgetPlugin.java:13-17` y `WidgetRender.java:22-31`; deep link `widgetDeepLinks.ts:3,8` vs `WidgetRender.java:43` vs `AndroidManifest.xml:57`; defaults 7 000 vs 10 000 (`stepsTracker.ts:9` vs `WidgetRender.java:32`); 11 tests JS mockeados + 15 clases JVM, sin fixture común | Crear `platform/contracts/` con constantes tipadas (nombres de plugin, claves de prefs, snapshot, deep link, defaults) y `contracts/native/*.json` con fixtures de contrato. Tests Vitest leen el fixture y verifican el payload que produce `buildWidgetSnapshot`/`extractWidgetRoute`; tests JVM leen el **mismo** fixture (recurso de test) y verifican `GymLabWidgetPlugin`/`WidgetRender`/`LiveStepsRender` (incluido default de meta y fecha `YYYY-MM-DD`). Documentar la tabla de §4.2 en un único README de contrato. | S–M | medio (requiere tocar Gradle/resources y build JVM) | **1** |
| **C1** | `useAchievementsData` global acoplado a 12 repos y 15 live queries | media | `hooks/useAchievementsData.tsx:8-20,88-150` (12 repos, 15 live queries, 22 campos); 17 archivos (15 consumidores en 8 features) (`AppShell.tsx:14,91`, `StepsPage.tsx:51`, `useNotifications`, `useBodyProfile`, `useStepData`, `PeriodizationSection`, `EntrenoTab`, fotos); escritura en `useAchievements.ts:6,131-186` | Mantener una fuente única pero **partir el contexto** en `AchievementsReadContext` (claims/counts), `TrainingStatsContext` (workouts/PRs/sets) y `StepsContext` (stepDays), o exponer selectores por feature; mover el pipeline de escritura de claims (`useAchievements`) a un servicio `data/achievements/claimsService` disparado por evento/escritura (no por montaje de UI); `useStepData` deja de recibir `stepDays` del contexto de logros. Tests de render con suscripción selectiva. | M | medio–alto (regresión de rendimiento/consistencia de claims; exige tests de integración existentes) | **2** |
| **F1** | Cadena health→steps→widget/logros/notificaciones/i18n vía hosts globales y repos directos | media | `AppShell.tsx:37-42,91-107`; `stepsSync.ts:8,106`; `useWidgetSyncHost.ts:12-31`; `useLiveStepsLanguage.ts:12-16`; `useHealthSyncHost.ts:33-44`; `useNotifications.ts:20,27`; `healthSyncController.ts:34-55` | Definir un servicio de aplicación `steps/StepsSyncService` (o store Zustand con acciones) como única vía de escritura/lectura de `dailySteps`; `useWidgetSyncHost` consume un selector del servicio en vez de `stepRepo`; `healthSyncController` pasa a adaptador inyectado con `HealthBridge` y `StepRepository` (sin singleton de módulo); hosts de `AppShell` se reducen a montar providers por feature. | M | medio | **2** |
| **D5** | Backup/restore/migración/legacy acoplados a `db` y a bootstrap | media | `backup.ts:5-22` (18 imports, 364 L), `restoreBackup.ts:6-11`, `identityMerge.ts` (538 L en `domain/`), `identityMergeApply.ts:5-11`, `migrationSnapshot.ts` 400 L, `factoryReset.ts:4,8-10`; `achievementClaimsBootstrap.ts`, `sessionNoteMigration.ts` en raíz de `data/` | Crear `data/maintenance/` (`backup.ts`, `restore.ts`, `reset.ts`, `snapshot.ts`, `import.ts`) detrás de un puerto `MaintenanceRepository`/servicio; `backup` solo serializa/deserializa, y las migraciones/legacy se ejecutan en un pipeline explícito (`data/migrations/pipeline.ts`) o `data/legacy/` (H16/H17 de `03`). Mover el conocimiento de tablas de `domain/identityMerge` a política inyectada (D1). | M | medio (riesgo de pérdida de datos si cambia el orden de import/restore; cobertura de tests alta) | **2** |
| **D2** | Bypass de Dexie fuera de repositorios (H12) | media | 9 módulos runtime con ~65 ops: `backup.ts:8,75,272`, `reseeder.ts:3,15-90` (34), `factoryReset.ts:4,77-78`, `importWorkouts.ts:5,26`, `workoutDeletion.ts:4,25`, `workoutSession.ts:8,111-117`, `restoreBackup.ts:8`, `deviceMetaCarry.ts:9`, `seeding.tsx:6`; 4 solo tipos | Formalizar un puerto de mantenimiento (`data/maintenance`/`MaintenanceRepository`) con operaciones atómicas tipadas (`transaction`, `readAll`, `replaceTable`, `bulkUpsert`) o mover cada `db.` a repositorios; `deviceMetaCarry` y `migrationSnapshot` usan un factory `openDb`/`openBackupDb` en `data/repositories/dexie/` en vez de `import Dexie` directo; añadir esta métrica al guardrail. | M | medio | **2** |
| **A1** | Capas invertidas `lib↔data/domain` e `i18n→data` (H18) | media | `lib/telemetry.ts:10 → data/appSettings`; `lib/intl.ts:2`, `lib/logger.ts:10`, `lib/saveToGallery.ts:6 → domain`; `domain/settings.ts:4 → lib/duration`; `i18n/catalog/routinesEn.ts:2-3 → data/seed`; `data→lib` 8 aristas | `lib` sin imports de app: mover `TimeFormat` a `domain/settings` o `contracts`, inyectar un puerto `TelemetryConsentPort` desde `app/` (o `data/bridges`) en `lib/telemetry`; `lib/intl` acepta `locale: string` y `i18n` aporta el mapeo de idioma; sacar `AppLanguage` de `domain/onboarding.ts` a `i18n/language.ts` (o `contracts/`) y actualizar los 129 imports; `i18n` deja de importar seeds: los títulos EN de rutinas viven en `content/` o se resuelven por `slug` sin importar `data/seed`. | S–M | bajo | **2** |
| **P1** | Chequeos de plataforma y plugins dispersos en UI/hooks | media | 31 archivos con `Capacitor/isNativePlatform/getPlatform`; 5 UI importan `@capacitor/*` (`SessionImageExport.tsx:3`, `PermissionsSection.tsx:7`, `RestTimer.tsx:6-7`, `AjustesPage.tsx:6`, `StepsPage.tsx:7`); 12 hooks; `RestTimerOptions.tsx:25,43`; 9 bridges en `data/` | Introducir `platform/PlatformAdapter` (`isNative`, `platform`, `onAppStateChange`, `openSettings`, `shareFile`, `haptics`, etc.) e inyectarlo; `components/pages` no importan `@capacitor/core` nunca (solo hooks/adaptadores); unificar `appSettings`+plugins en bridges por capacidad (`data/bridges/{settings,notifications,health,steps,widget}`); guardrail prohíbe `@capacitor/*` en `components/pages`. | M | bajo–medio | **2** |
| **D3** | Claves `meta` duplicadas como literales | media | `metaKeys.ts:7-62` (33 claves); literales en `stepRepo.ts:12-13`, `accountCohort.ts:35-44`, `metaKeys.ts:12-13`, `useTheme.ts:47,55`, `useNotifications.ts:27`, `useExerciseFavorites.ts:7-8`, `healthSyncController.ts:17`, `stepsSync.ts:24`, `healthBackgroundPreference.ts:10`, `useAvatar.ts:6`, `seeding.tsx:28`, `reseeder.ts:32,90`, `onboarding.ts:6-7`, `tour.ts:2-4`, `achievementKeys.ts:3-12` | Exportar constantes desde un único módulo (`domain/metaKeys.ts` o `contracts/metaKeys.ts`) y reemplazar literales; los tests `metaKeys.test.ts` se amplían para fallar si aparece un literal camelCase fuera del registro; `accountCohortRepo` usa `metaRepo` en vez de `db.meta`. | S | bajo | **2** |
| **D4** | Claves `localStorage`/`sessionStorage` y reset con literales | media | `factoryReset.ts:19-31` (7 literales de `localStorage` + 2 constantes + 1 sesión literal) vs dueños `activeWorkout/persistence.ts:7`, `equipmentStore.ts:33`, `goalStore.ts:27`, `useTheme.ts:10-11`, `calculators/catalog.ts:36`, `lib/photoCapture.ts:10`, `main.tsx:18`; solo `storageKeys.ts:3-4` compartido | Ampliar `domain/storageKeys.ts` (o `contracts/storage.ts`) con todas las claves y usarlas en dueños y en `factoryReset`; idealmente derivar `RESET_LOCAL_STORAGE_KEYS` de un registro con flag `reset` y cubrir con test que cada store/persistencia registrada aparezca en el reset. | S | medio (reset incompleto si se omite una clave) | **2** |
| **C2** | `healthSyncController`: singleton + event bus manual + cachés de sesión | media | `healthSyncController.ts:34-55` (`let status/inFlight`, `listeners`), `stepsSync.ts:30-32` (3 cachés de sesión), consumidores en `AppShell.tsx`, `PermissionsSection.tsx:16`, `HealthSyncBanner.tsx:7`, `useHealthSync.ts:86`, `useHealthSyncHost.ts:33` | Convertirlo en store Zustand (`useHealthSyncStore`) o servicio inyectable con estado encapsulado y `reset()`; `HealthBridge` y `StepRepository` inyectados (tests con dobles sin estado de módulo); mover la invalidación de caché de sesión al servicio de pasos (F1). | M | medio | **3** |
| **A2** | Acoplamiento `i18n`/`AppLanguage` y labels en `domain` | media | 129 archivos importan `domain/onboarding` (120 solo `AppLanguage`); 68 archivos importan `i18n/catalog`; labels ES/EN en `domain/catalog.ts`; `i18n/catalog/en.ts:15-29`; `i18n/catalog/routinesEn.ts:2-3` | Ver A1; además mover `*_LABELS_ES/EN` y `GUIDE/PAPER_TOPIC_LABELS` a `i18n/catalog` o `content/`, dejar en `domain/catalog.ts` solo vocabulario (uniones/constantes sin etiquetas). | S | bajo | **2** |
| **A3** | Ciclos de tipo, carpetas bidireccionales y hubs de contrato | baja–media | SCCs: `catalog↔types↔muscleMap`, `planDuration↔routineResolution`, `guidesEn/*`; `data/migrations↔data/repositories`; `domain/types.ts` fan-in 249 (52 exports); `lib/intl.ts` 71; `data/repositories/index.ts` 64; `useSettings.ts` 44 | Romper `types→catalog` definiendo en `catalog.ts` los tipos derivados (`type MuscleGroup = …`) y dejando `types.ts` solo como re-export temporal; mover `GuideEn`/helpers a un `types.ts` del subdirectorio `guidesEn/`; dirección única `migrations → repositories` moviendo helpers `uid`/schema a `data/repositories` o inyectando `SYNC_TABLES`; dividir `domain/types.ts` por área (S9 `03` §3.1) con re-exports; dividir `data/repositories/index.ts` en fachadas por feature; `SettingsContext` único (ver C3). | S–M | bajo | **3** |
| **A4** | God modules/pages/hooks y orquestación en componentes | media | `pages/EntrenarPage.tsx` 50 imports/423 L; `hooks/useActiveSession.ts` 23 imports/420 L; `components/settings/DataSection.tsx` 283 L (importa `restoreBackup`, `backup`, `importWorkouts`, `importCsv`, `migrationSnapshot`, `app/seeding`); `components/stats/EntrenamientoStats.tsx` 26 imports; `app/router.tsx` 44 | Extraer `useHomeSummary`/subcomponentes por bloque de `EntrenarPage`; dividir `useActiveSession` en `useSessionActions` + `useSessionLifecycle` + `useSessionGuard`; sustituir las llamadas de `DataSection` por un hook `useDataMaintenance()` (aplicación) que exponga acciones y estados; mantener `DataSection` como vista. | M | medio | **3** |
| **C3** | Ajustes/global state por hook y doble persistencia de tema | baja | `useSettings.ts` fan-in 44 (32 componentes, 8 páginas, 5 hooks); `useTheme.ts:10-11,46-47,54-55` escribe `localStorage` + `meta`; `AppShell.tsx:63` aplica consentimiento; `useSettings.ts:30` llama `track()` | Un `SettingsProvider`/store de aplicación que cargue una vez `meta.settings` y exponga `settings`/`update` (evita 45 suscripciones y acoplar componentes a `metaRepo`); `useTheme` pasa a leer/escribir por el mismo servicio de settings o un `ThemePort` (localStorage para primer paint, sin escribir dos fuentes). | S | bajo–medio | **3** |

> Nota de compatibilidad S9: las propuestas de carpetas de esta tabla presuponen la unificación de `03` §3.1 (`domain/achievements/`, `domain/rest/`, etc.; `data/bridges/`, `data/account/`, `data/backup/`, `data/migrations/`, `data/legacy/`, `src/content/`) y de `01`/`02` (un solo `odd/tasks`, `legal/` y docs en raíz), no las reemplazan.

---

## 7. Arquitectura objetivo (S9, no ejecutada)

Criterios: `domain/` puro (sin React/Dexie/data/lib/i18n), `lib/` infra sin imports de la app, `data/` con puertos + adaptadores, UI sin `db` ni `@capacitor/*` ni orquestadores de mantenimiento, contratos nativos en un solo lugar y con tests cruzados.

```text
gymlab-app/
├── contracts/                       # (nuevo) JSON/fixtures de contrato web↔nativo
│   └── native/{widget-snapshot.json,prefs-keys.json,deeplink.json}
├── android/app/src/main/java/...    # consume los mismos fixtures en tests JVM
└── src/
    ├── app/                         # composition root delgado: providers, router, wiring
    ├── contracts/                   # TS puro: AppLanguage, storageKeys/metaKeys, tipos de contrato
    ├── content/                     # catálogos/seed estáticos (S9 doc 03: foods, supplements, labels…)
    ├── domain/                      # puro; subcarpetas por área (S9 doc 03 §3.1)
    │   ├── achievements/ rest/ volume/ stats/ session/ body/ routines/ vocabulary/
    │   └── identityMerge/           # planificador puro + IdentityMergePolicy inyectada
    ├── data/
    │   ├── schema/tableRegistry.ts  # única definición de tablas y políticas
    │   ├── repositories/{ports,dexie}/   # interfaces + implementación
    │   ├── maintenance/             # backup, restore, reset, snapshot, import
    │   ├── bridges/                 # health, steps, widget, notifications, settings, telemetry
    │   ├── account/ migrations/ legacy/ seed/
    ├── platform/                    # PlatformAdapter + AppEvents; única capa que toca @capacitor
    ├── store/                       # Zustand; claves desde contracts/storageKeys
    ├── hooks/                       # queries/acciones por feature; sin @capacitor
    ├── pages/ components/           # UI por feature; charts/ui compartidos
    ├── i18n/                        # locales + catalog + AppLanguage; sin data
    └── lib/                         # infra sin app (logger, telemetry SDK con puerto)
```

Reglas de dependencia propuestas (extensión de `scripts/architecture-audit.mjs`):
1. `domain/**` no importa `data/`, `store/`, `hooks/`, `pages/`, `components/`, `i18n/`, `lib/` (hoy solo falla `domain/settings.ts → lib/duration`).
2. `lib/**` sin imports de `domain/`, `data/`, `store/`, `ui` (hoy falla `telemetry`, `logger`, `saveToGallery`, `intl`).
3. `i18n/**` sin imports de `data/` ni `lib/` (hoy falla `routinesEn → seed`).
4. `components/**` y `pages/**` sin `@capacitor/*`, sin `data/repositories/dexie`, sin `data/` de mantenimiento (solo hooks/adaptadores).
5. `data/**` solo importa `domain`/`contracts`/`platform`/`lib` (sin `store`/`hooks`/`pages`); `repositories/index.ts` deja de ser barrel global o se mantiene solo por feature.
6. Cobertura obligatoria: `tableRegistry` ≡ `GymLabDB` ≡ `db.tables`; claves `meta`/storage sin literales fuera de `contracts`; fixtures nativos leídos por Vitest y JVM.

### Grafo objetivo

```mermaid
flowchart LR
  subgraph UI["UI"]
    pages["pages/"]
    comps["components/"]
  end
  hooks["hooks/"]
  store["store/"]
  i18n["i18n/"]
  content["content/"]
  domain["domain/ puro"]
  lib["lib/ infra"]
  app["app/ composition root"]
  ports["data/repositories (puertos)"]
  dexie["data/repositories/dexie"]
  registry["data/schema/tableRegistry"]
  maint["data/maintenance"]
  bridges["data/bridges"]
  platform["platform/ PlatformAdapter + AppEvents"]
  contracts["contracts/ (fixtures + keys)"]
  native["Android plugins + SharedPreferences"]

  pages --> comps
  pages --> hooks
  comps --> hooks
  hooks --> ports
  hooks --> domain
  hooks --> store
  hooks --> i18n
  comps --> i18n
  i18n --> content
  i18n -->|solo tipos| domain
  domain --> content
  app --> hooks
  app --> ports
  app --> platform
  app --> lib
  ports --> domain
  ports --> dexie
  dexie --> registry
  maint --> ports
  maint --> registry
  bridges --> ports
  bridges --> platform
  platform --> native
  contracts -.-> platform
  contracts -.-> native
```

---

## 8. Roadmap priorizado (propuesta, no ejecutada)

### P1 — Alta (contratos y fuentes únicas; bajo riesgo, desbloquea el resto)

1. **D1 · Registro de tablas único (`data/schema/tableRegistry.ts`)** y derivación de listas + test `registro ≡ db.tables` (esfuerzo M; base para backup, merge, sync, cohorte y migraciones).
2. **P2 · Contrato web↔nativo con fixtures compartidos** (`contracts/native/*.json`, tests Vitest + JVM; resolver drift de meta 7 000/10 000 y zancada 70) (S–M).
3. **A1/A2 · Limpiar inversiones de capa y `AppLanguage`** (`lib` sin app, `TimeFormat`, `AppLanguage` fuera de onboarding, `i18n` sin seeds, labels fuera de `domain/catalog`) (S–M).
4. **D3/D4 · Constantes únicas de `meta` y storage** (`metaKeys`/`storageKeys` como fuente de literales; reset derivado del registro; ampliar tests) (S c/u).
5. **D2 · Cerrar el bypass de Dexie (H12)** con puerto de mantenimiento o repositorios; actualizar `architecture-audit.mjs`/baseline con `lib→data`, `i18n→data`, `UI→@capacitor`, `UI→data/mantenimiento` (M).

### P2 — Media (servicios de aplicación y reducción de acoplamiento estructural)

6. **D5 · Separar `data/maintenance/` de migraciones/legacy** (`backup`/`restore`/`reset`/`snapshot`; pipeline explícito; `identityMerge` con política inyectada) (M).
7. **P1/C2 · `PlatformAdapter` + `AppEvents`**; sacar `@capacitor/*` de UI/hooks; agrupar `data/bridges/` por capacidad; reemplazar el singleton `healthSyncController` por store/servicio inyectable (M).
8. **F1 · Servicio único de pasos** (`stepsService`) que centralice `dailySteps`; `useWidgetSyncHost` y hosts de `AppShell` consumen selectores del servicio (M).
9. **C1 · Partir `AchievementsDataContext` por selectores y sacar la escritura de claims del hook de UI** (servicio disparado por datos/evento) (M; validar rendimiento y claims con tests existentes).
10. **A4 · Dividir `EntrenarPage`, `useActiveSession` y `DataSection`** en hooks/perfiles por feature; `DataSection` usa `useDataMaintenance()` (M).
11. **A3 · Ciclos de tipo y hubs:** romper `types↔catalog`, `planDuration↔routineResolution`, barrel `guidesEn`; dirección única `migrations→repositories`; dividir `domain/types.ts` por área y `repositories/index.ts` por feature (S–M).

### P3 — Baja (higiene y consolidación S9)

12. **C3 · `SettingsProvider`/store único** y persistencia única de tema (quitar doble escritura localStorage+meta o documentarla como caché de primer paint) (S).
13. **Unificación de contenido/i18n y alias** (S9 `03` §3.1): `src/content/`, eliminar alias espejo y dead code H1/H2 cuando se cablee/retire; alinear con layout de `01`/`02` (`odd/tasks` único, `legal/` único, docs).
14. **Ampliar `scripts/architecture-audit.mjs`** con las reglas de §7 y presupuestos (`fanOut`, `filesOver200`, listas de tablas/claves); correr en CI. (No ejecutado: `scripts/` queda fuera de la superficie de esta tarea.)

---

## 9. Límites y solo lectura (S5)

- Esta auditoría no modificó, movió ni borró código, configuración, tests ni git; solo creó este documento en `docs/auditoria-2026-12/`.
- No se ejecutaron `npm install`, builds, tests ni caches dentro del repo. Los conteos salen de un script de solo lectura en el directorio temporal del sistema (fuera del repo; queda pendiente de limpieza por el proceso padre, ver `risks` en el handoff).
- Hallazgos heredados referenciados por id: **H12** (Dexie fuera de repositorios) y **H18** (leaks de capa) en `docs/auditoria-2026-12/03-src-datos-dominio.md`; duplicados/unificación en §3 de `01`, `02` y `03`.
- No se evaluó el comportamiento en dispositivo/emulador ni el contrato de plugins en runtime: la sección 4 se basa en código y tests existentes; la propuesta P2 es precisamente añadir verificación cruzada.
