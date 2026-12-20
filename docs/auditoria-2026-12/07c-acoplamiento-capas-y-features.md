# 07c — Acoplamiento de capas y features (T3)

- **Fecha:** 2026-12-19 (rama `chore/saneamiento-proyecto`, HEAD `4d1cb6c1`)
- **Tarea:** T3 · `docs/auditoria-2026-12/07c-acoplamiento-capas-y-features.md`
- **Specs cubiertas:** **S1** (búsqueda de acoplamientos en el código para optimizar) y **S2** (repaso **read-only**: solo evidencia). El documento además sirve a **S3** (documentar), aunque la tarea T3 declara S1 y S2.
- **Alcance:** `gymlab-app/src` (743 archivos `.ts`/`.tsx` sin tests ni `.d.ts`, 78 819 líneas), `gymlab-app/dist` **ya compilado** (solo lectura de chunks) y `gymlab-app/scripts/architecture-*.{mjs,json}`. No se tocó código, tests, configuración ni git; no se ejecutó build ni tests.
- **Profundiza a:** `docs/auditoria-2026-12/06-acoplamientos.md` (§1 grafo, §3 estado global, §5 features, §6 hotspots, §7 objetivo), `04-src-ui.md` (U06, U07, U14), `03-src-datos-dominio.md` (H18) y `AGENTS.md` §2.
- **Rutas:** las de `src/…` y `tests/…` son relativas a `gymlab-app/`; las de `docs/…` y `scripts/architecture-*` de la raíz; `scripts/architecture-audit.mjs` y `scripts/architecture-baseline.json` viven en `gymlab-app/scripts/`.
- **Método:** grafo de imports propio con `@babel/parser` (el paquete `typescript` 7.0.2 del repo es el compilador nativo y ya no expone API JS), contando imports de valor y de tipo por declaración y por especificador, con `path:line`. Se ejecutó `cd gymlab-app && npm run audit:architecture` (modo por defecto es solo lectura: únicamente `--update-baseline` escribe `scripts/architecture-baseline.json`, ver `scripts/architecture-audit.mjs:235-238`). El script auxiliar y su JSON vivieron en el directorio temporal del sistema y se borraron al terminar.

---

## 0. Resumen ejecutivo — top 12

Severidad: **alta** = coste o riesgo de cambio alto y transversal; **media** = deuda estructural con impacto acotado; **baja** = higiene.

| # | Hallazgo | Sev. | Evidencia corta |
|---|---|---|---|
| **A-1** | El contexto único de logros es ancho (22 campos, 15 live queries, 12 repos) y su **identidad cambia con cualquier escritura**: todos los consumidores se re-renderizan y `progress`/`cycleProgress` se recomputan aunque el memo core/steps esté separado. | **media-alta** | `src/hooks/useAchievementsData.tsx:91-150`, `:231-235`, `:254-278`; 14 importadores directos (13 consumidores); 2 consumidores indirectos (`src/pages/AchievementsRoute.tsx:2`, `src/components/achievements/AchievementsHost.tsx:4`) |
| **A-2** | `useSettings` es un hook-fuente global sin provider: **44 archivos y 45 sitios**, cada consumidor abre su propia `liveQuery` sobre `meta.settings` (hasta 10 en la sesión activa, 9 en Ajustes) y `update` hace read-modify-write con el `settings` capturado en el render. | **media** | `src/hooks/useSettings.ts:13-33`; `src/components/layout/AppShell.tsx:50`; `src/pages/AjustesPage.tsx:19-24`; `src/hooks/useActiveSession.ts:11` |
| **A-3** | Live queries duplicadas por pantalla: `useExerciseCatalog` abre `exerciseRepo.getAll()` por llamador (5 sitios en la sesión), y varios hooks leen **tablas completas** (`workouts`, `workoutSets`, `dailySteps`, `meals`, `bodyWeights`, `guides`) además del fan-out root. | **media** | `src/hooks/useExerciseCatalog.ts:34`; `src/hooks/useWorkouts.ts:8`; `src/hooks/useWorkoutSets.ts:7`; `src/hooks/useSessionVerdicts.ts:50-51`; `src/hooks/useAchievementsData.tsx:126-128` |
| **A-4** | `AppShell` cablea 4 hosts globales + provider + telemetría + deep links + back: **25 suscripciones live siempre montadas** tras el seed (15 provider, 3 widget, 2 onboarding, 3 settings, 2 tour). `/pasos` refresca cada 3 s → `stepsSync` → `bulkUpsert` → contexto de logros → re-render de consumidores. | **media** | `src/components/layout/AppShell.tsx:37-42`, `:91`, `:104-106`; `src/hooks/useHealthSync.ts:18`, `:45-52`; `src/data/stepsSync.ts:106` |
| **A-5** | Capas invertidas y bypass fuera del guardrail: `lib→data` (1), `lib→domain` (4), `domain→lib` (1), `i18n→data` (2, +11 `i18n→domain` con labels ES/EN en `domain`), UI→data **15 aristas de valor en 10 archivos**, `hooks→app` (1), UI→app (3), y `@capacitor/*` en 5 componentes/páginas y 12 hooks. El baseline no mide ninguna de estas direcciones. | **media** | `src/lib/telemetry.ts:10`; `src/lib/logger.ts:3`; `src/lib/intl.ts:2`; `src/lib/saveToGallery.ts:6`; `src/lib/telemetry.ts:4`; `src/domain/settings.ts:4`; `src/i18n/catalog/routinesEn.ts:2-3`; `src/i18n/catalog/en.ts:15`; `src/components/settings/DataSection.tsx:8-20`; `src/components/session/SessionImageExport.tsx:3` |
| **A-6** | `domain/types.ts` es el hub de contrato (249 importadores únicos en 251 aristas, todas de tipo) con 52 declaraciones y 34 componentes inconexos; el único ciclo de valor del dominio es `types → catalog`. `domain/onboarding.ts` tiene fan-in 131 pero **123 solo piden `AppLanguage`**. | **baja-media** | `src/domain/types.ts:4-6`, `:8-16`; `src/domain/catalog.ts:7-18`; `src/domain/onboarding.ts:30` |
| **A-7** | `data/repositories/index.ts` es un barrel global de 26 repos: 64 importadores (55 hooks), y su chunk (`repositories-*.js`, 36,4 KB) entra en el **preload de la entrada** con 17+ tablas dentro. | **media** | `src/data/repositories/index.ts:3-28`; `src/hooks/useAchievementsData.tsx:7-20`; chunk `dist/assets/repositories-DxjK9M_S.js` |
| **A-8** | God modules: `EntrenarPage` (50 imports, 424 L, 19 `useMemo`, 12 hooks de datos, 20 hijos) y `useActiveSession` (421 L, 23 imports, 19 lecturas del store, 11 `useMemo`, 7 `useCallback`, 5 `useEffect`). La home consume el contexto de logros **solo por `stepDays`**. | **media** | `src/pages/EntrenarPage.tsx:10-55`, `:83-150`; `src/hooks/useActiveSession.ts:6-29`, `:67-76`, `:131` |
| **A-9** | Grafo de features con **11 pares bidireccionales**; los hubs de costura son `useSettings` (40 aristas de `entrenamiento→ajustes`) y `useThemeColors` (22 importadores, todos componentes); `cuerpo↔ajustes`, `pasos↔salud`, `ajustes↔telemetría`, `ajustes↔tour` y `rutinas↔i18n` se importan mutuamente. | **media** | Matriz §3; `src/hooks/useSettings.ts:13`; `src/hooks/useThemeColors.ts:1`; `src/i18n/catalog/routinesEn.ts:2-3` |
| **A-10** | Estado global: 6 stores Zustand (activeWorkout con 21 importadores únicos / 23 aristas), **≈26 variables mutables de módulo de runtime** (`healthSyncController` 4, `stepsSync` 3, telemetría 4, `healthBridge`/`liveStepsBridge` plugins, `backHandlers`, `scrollMemory`, `setCounter`, …), 22 accesos a storage en 8 archivos, 3 `useSyncExternalStore` sobre singletons (`healthSyncController`, `DeferredMount`). | **baja-media** | `src/data/healthSyncController.ts:34-40`; `src/data/stepsSync.ts:30-32`; `src/lib/telemetry.ts:33-42`; `src/lib/backHandlers.ts:8`; `src/lib/scrollMemory.ts:5` |
| **A-11** | Coste de carga: preload de entrada **644,8 KB JS** (22 chunks JS + 1 CSS, incluye i18n 120,6 KB, dexie 94,2 KB, repos 36,4 KB); el chunk `useThemeColors` (349,1 KB) contiene **recharts** y lo arrastran todas las pantallas con gráficos; el locale EN (217,3 KB) es lazy pero es el idioma por defecto; Sentry (438,6 KB) y PostHog (299,2 KB) sí son lazy. | **baja-media** | `src/i18n/index.ts:26`; `src/lib/telemetry.ts:30-31`, `:86`, `:95`; `dist/index.html` |
| **A-12** | `npm run audit:architecture` **sale 1** por regresión `deadFiles: 5 > baseline 0`: 5 módulos de cuenta/migración existen en `src` y solo los usan tests (huérfanos en runtime). | **baja** | Salida en §1.1; `src/data/accountSession.ts:1`, `src/data/legacyWindowClock.ts:1`, `src/data/sessionClock.ts:1`, `src/domain/legacyWindow.ts:1`, `src/domain/sessionValidity.ts:1` |

---

## 1. Grafo de imports recomputado (árbol actual)

### 1.1 Conteos, baseline y auditoría

| Fuente | Archivos | Líneas | Aristas | Valor | Tipo | Ciclos (valor) |
|---|---:|---:|---:|---:|---:|---:|
| **07c (AST Babel, por declaración)** | 743 | 78 819 | **2 840** (2 804 pares únicos) | 2 231 | 609 | **0** |
| `scripts/architecture-audit.mjs` (regex) | 743 | 78 819 | 2 805 | 2 228 | 577 | 0 |
| `scripts/architecture-baseline.json` (2026-11-07, pre-Fase 160) | 684 | 70 572 | 2 564 | 2 040 | 524 | 0 |

La diferencia AST↔regex es mínima: 1 arista de tipo-posición que el regex cuenta como import dinámico (`src/components/settings/DataSection.tsx:38`, `import('@/domain/importParsers').ParsedImport`) y 3 aristas donde el `type` va por especificador (`kind` vs `fineType`). Se reportan métricas del AST (más precisas) y se comparan con el audit.

**Salida literal de `npm run audit:architecture` (exit code 1):**

```text
Architecture audit (Fase 144.1)
  files=743 lines=78819 edges=2805 (value=2228, type=577)
  cycles=0 domainExternal=0
  data->store(value)=0 domain->hooks=0 domain->data=0 domain->i18n=0
  ui->db=0 ui->repos=0 (type-only=0) statsExternal=1 dead=5
  fanOut>10=62 files>200=96

REGRESIÓN DE ACOPLAMIENTO:
  - deadFiles: 5 > baseline 0
  - deadFiles: nuevos 5 → data/accountSession.ts, data/legacyWindowClock.ts, data/sessionClock.ts, domain/legacyWindow.ts, domain/sessionValidity.ts
```

Lectura: el baseline quedó desactualizado tras la Fase 160 (684→743 archivos, 85→96 archivos >200 L, 56→62 con fan-out >10) y la única regresión que bloquea es `deadFiles` (ver A-12/§6 H12). El guardrail **no mide** `lib→domain/data`, `i18n→data`, `UI→data` (orquestadores), `UI/hooks→@capacitor`, `hooks→app` ni el ancho de contextos/hooks.

### 1.2 Fan-in (importadores únicos, cualquiera sea valor/tipo)

| # | Módulo | Fan-in | valor / tipo | L |
|---|---|---:|---|---:|
| 1 | `src/domain/types.ts` | **249** | 0 / 249 | 525 |
| 2 | `src/domain/onboarding.ts` | **131** | 8 / 123 | 111 |
| 3 | `src/domain/dates.ts` | 87 | 83 / 4 | 67 |
| 4 | `src/lib/intl.ts` | 71 | 71 / 0 | 54 |
| 5 | `src/data/repositories/index.ts` | **64** | 64 / 0 | 29 |
| 6 | `src/domain/settings.ts` | 57 | 49 / 18 | 116 |
| 7 | `src/hooks/useSettings.ts` | **44** | 44 / 0 | 78 |
| 8 | `src/i18n/catalog/index.ts` | 43 | 43 / 0 | 11 |
| 9 | `src/components/ui/Button.tsx` | 38 | 38 / 0 | 67 |
| 10 | `src/components/layout/AppHeader.tsx` | 37 | 37 / 0 | 37 |
| 11 | `src/data/repositories/dexie/db.ts` | 35 | 35 / 0 | 16 |
| 12 | `src/domain/volume.ts` | 33 | 32 / 3 | 66 |
| 13 | `src/components/ui/BackLink.tsx` | 30 | 30 / 0 | 50 |
| 14 | `src/data/repositories/types.ts` | 29 | 0 / 29 | 301 |
| 15 | `src/components/charts/ChartTooltip.tsx` | 22 | 22 / 0 | 18 |
| 16 | `src/hooks/useLiveList.ts` | 22 | 22 / 0 | 20 |
| 17 | `src/hooks/useThemeColors.ts` | 22 | 22 / 0 | 45 |
| 18 | `src/i18n/index.ts` | 22 | 4 / 18 | 52 |
| 19 | `src/components/charts/chartStyle.ts` | 21 | 21 / 0 | 55 |
| 20 | `src/hooks/useExerciseCatalog.ts` | 21 | 20 / 2 | 91 |

(Le siguen `src/store/activeWorkoutStore.ts` 21, `src/components/charts/AnimatedCharts.tsx` 20.)

### 1.3 Fan-out (destinos internos únicos)

| # | Módulo | Fan-out | valor / tipo | L |
|---|---|---:|---|---:|
| 1 | `src/pages/EntrenarPage.tsx` | **50** | 48 / 3 | 424 |
| 2 | `src/app/router.tsx` | 44 | 44 / 0 | 126 |
| 3 | `src/pages/EjercicioDetailPage.tsx` | 28 | 26 / 3 | 197 |
| 4 | `src/components/stats/EntrenamientoStats.tsx` | 26 | 23 / 3 | 220 |
| 5 | `src/data/repositories/index.ts` | 26 | 26 / 0 | 29 |
| 6 | `src/pages/StepsPage.tsx` | 26 | 25 / 1 | 172 |
| 7 | `src/pages/PerfilPage.tsx` | 24 | 23 / 1 | 173 |
| 8 | `src/pages/RutinaDetailPage.tsx` | 24 | 23 / 1 | 247 |
| 9 | `src/hooks/useActiveSession.ts` | 23 | 22 / 1 | 421 |
| 10 | `src/pages/EntrenamientoPage.tsx` | 22 | 22 / 0 | 303 |
| 11 | `src/pages/PlanificadorPage.tsx` | 22 | 19 / 3 | 358 |
| 12 | `src/pages/RutinasPage.tsx` | 22 | 20 / 2 | 298 |
| 13 | `src/components/onboarding/OnboardingWizard.tsx` | 21 | 20 / 1 | 403 |
| 14 | `src/components/workout/WorkoutDetail.tsx` | 21 | 20 / 1 | 216 |
| 15 | `src/pages/EjerciciosPage.tsx` | 21 | 19 / 4 | 476 |
| 16 | `src/pages/GrasaCorporalPage.tsx` | 21 | 19 / 2 | 225 |
| 17 | `src/components/layout/AppShell.tsx` | 19 | 19 / 0 | 125 |
| 18 | `src/pages/CuerpoPage.tsx` | 19 | 18 / 1 | 152 |
| 19 | `src/pages/MedidasCorporalesPage.tsx` | 19 | 17 / 2 | 198 |
| 20 | `src/components/stats/CuerpoStats.tsx` | 17 | 15 / 2 | 142 |

### 1.4 Ciclos

- **Ciclos de valor: 0** (SCC sobre aristas de valor, tanto por declaración como por especificador). Coincide con `cycles=0` del audit y del baseline.
- **3 SCC sobre el grafo completo (valor + tipo), 13 archivos:**

| SCC | Archivos | Arista(s) de valor | Aristas de tipo |
|---|---|---|---|
| **C-1** | `src/domain/catalog.ts`, `src/domain/muscleMap.ts`, `src/domain/types.ts` | `src/domain/types.ts:4 → src/domain/catalog.ts` (`CATEGORY_OPTIONS`, `EQUIPMENT_OPTIONS`, `LEVELS`, `MUSCLE_GROUPS`, `MUSCLE_ZONE_BY_GROUP`, `OBJECTIVES`) | `src/domain/catalog.ts:5 → src/domain/types.ts`; `src/domain/muscleMap.ts:7 → src/domain/types.ts`; `src/domain/types.ts:5 → src/domain/muscleMap.ts` |
| **C-2** | `src/domain/planDuration.ts`, `src/domain/routineResolution.ts` | `src/domain/routineResolution.ts:7 → src/domain/planDuration.ts` (`fitPlanToDuration`) | `src/domain/planDuration.ts:4 → src/domain/routineResolution.ts` |
| **C-3** | `src/i18n/catalog/guidesEn/*` (8 archivos) | `src/i18n/catalog/guidesEn/index.ts:14-20 →` cada guía (7 valores) | cada guía `:1 → src/i18n/catalog/guidesEn/index.ts` (`type GuideEn`, barrel) |

C-1 es el único ciclo con arista de valor en `domain/` y es la deuda de contrato de A-6; C-3 se rompe moviendo `type GuideEn` a un `types.ts` del subdirectorio (barrel sin tipos); C-2 es deuda menor (mover `fitPlanToDuration` o los tipos).

### 1.5 Matriz de capas (aristas valor / tipo)

| origen → destino | valor | tipo | Veredicto vs `AGENTS.md` §2 / `docs/arquitectura.md` |
|---|---:|---:|---|
| `components → components` | 402 | 10 | OK |
| `components → domain` | 200 | 255 | OK (cálculo puro) |
| `components → hooks` | 169 | 11 | OK |
| `components → lib` | 95 | 4 | OK (formato/logger/telemetría) |
| `components → i18n` | 30 | 14 | OK |
| `components → store` | 17 | 5 | Aceptado por patrón actual (U17 de 04) |
| `components → data` | **12** | **3** | **Violación (U06)**: orquestadores de datos desde presentación |
| `components → app` | **2** | **1** | **Bidireccional** `app ↔ components/layout` |
| `pages → components` | 299 | 0 | OK |
| `pages → hooks` | 124 | 2 | OK |
| `pages → domain` | 83 | 50 | OK |
| `pages → lib` | 19 | 0 | OK |
| `pages → i18n` | 18 | 2 | OK |
| `pages → store` | 6 | 0 | Aceptado (U17) |
| `pages → data` | **3** | **0** | **Violación (U06)** |
| `pages → config` | 2 | 0 | OK |
| `hooks → domain` | 80 | 40 | OK |
| `hooks → data` | 74 | 2 | OK (55 al índice de repositorios) |
| `hooks → lib` | 18 | 0 | OK |
| `hooks → store` | 6 | 1 | OK |
| `hooks → i18n` | 6 | 2 | OK |
| `hooks → app` | **1** | **0** | **Violación**: `src/hooks/useFactoryReset.ts:3 → src/app/resetStores.ts` |
| `data → domain` | 57 | 56 | OK |
| `data → lib` | 8 | 0 | OK (logger/telemetría) |
| `data → store/hooks/pages/components/i18n/app` | **0** | **0** | OK |
| `domain → domain` | 130 | 77 | OK |
| `domain → lib` | **0** | **1** | **Violación**: `src/domain/settings.ts:4 → src/lib/duration.ts` (`TimeFormat`) |
| `lib → domain` | **3** | **1** | **Violación** (4 aristas, 3 archivos + `intl`) |
| `lib → data` | **1** | **0** | **Violación** (`telemetry → appSettings`) |
| `i18n → domain` | **1** | **10** | Aceptable con matiz: `src/i18n/catalog/en.ts:15` importa labels ES/EN de `src/domain/catalog.ts`; resto tipos |
| `i18n → data` | **2** | **0** | **Violación**: `src/i18n/catalog/routinesEn.ts:2-3 → data/seed/routines/*` |
| `store → domain` | 7 | 11 | OK |
| `store → lib` | 6 | 0 | OK (`debouncedPersistStorage`, `feedback`, `telemetry`) |
| `store → data/hooks/pages/components/i18n/app` | **0** | **0** | OK |
| `app → pages` | 43 | 0 | OK (router lazy) |
| `app → data/domain/lib/i18n/store/components` | 7/1/1/1/5/2 | 1/1/0/0/0/0 | OK (composition root) |
| `main.tsx` / `App.tsx` | 4/— | 0 | OK (entrada) |
| `worker` | — | — | 1 arista interna propia |

### 1.6 Violaciones de capa con `path:line` (todas)

**Reglas aplicadas** (extensión de `docs/auditoria-2026-12/06-acoplamientos.md` §7): `domain` sin salir de `domain`; `lib` sin imports de la app; `i18n` sin `data`/`lib`; `data` solo `domain`/`lib`/`data`; `store` sin `data`/UI/hooks/i18n; UI sin `data` (orquestadores, repos, `db`) ni `@capacitor/*`; `hooks` sin `app`/UI.

| Regla | Aristas y `path:line` |
|---|---|
| `domain → lib` (1) | `src/domain/settings.ts:4 → src/lib/duration.ts` (`TimeFormat`) |
| `lib → domain` (4) | `src/lib/intl.ts:2 → src/domain/onboarding.ts` (`AppLanguage`); `src/lib/logger.ts:3 → src/domain/logger.ts` (`LOG_FLAG_KEY`, `formatCategory`, `parseFlagState`, `shouldLog`, `LogFlagState`, `LogLevel`); `src/lib/saveToGallery.ts:6 → src/domain/safeAssetUrl.ts` (`isSafePhotoUri`); `src/lib/telemetry.ts:4 → src/domain/telemetry.ts` (`describeTelemetryState`, `POSTHOG_INIT_OPTIONS`, `scrubTelemetryProperties`, `TelemetryKeys`) |
| `lib → data` (1) | `src/lib/telemetry.ts:10 → src/data/appSettings.ts` (`syncNativeTelemetryConsent`) |
| `i18n → data` (2) | `src/i18n/catalog/routinesEn.ts:2 → src/data/seed/routines/routines.ts`; `src/i18n/catalog/routinesEn.ts:3 → src/data/seed/routines/days.ts` |
| `i18n → domain` (11, matiz) | valor: `src/i18n/catalog/en.ts:15 → src/domain/catalog.ts` (6 pares `*_LABELS_ES/EN`); tipos: `src/i18n/catalog/bodyGuidesEn.ts:3`, `src/i18n/catalog/en.ts:4`, `src/i18n/catalog/en.ts:5`, `src/i18n/catalog/exerciseSteps.ts:5`, `src/i18n/catalog/exerciseStepsEn.ts:4`, `src/i18n/catalog/index.ts:2`, `src/i18n/catalog/index.ts:3`, `src/i18n/index.ts:7`, `src/i18n/tour.ts:4` (todos `AppLanguage`/`Exercise`/`Guide`/`Paper`/`Routine`/`RoutineDay`/`Equipment`/`ExerciseStep`/`SectionId`) |
| UI → data (valor: 15 aristas en 10 archivos) | `src/components/settings/DataSection.tsx:8 → restoreBackup`; `src/components/settings/DataSection.tsx:9 → backup`; `src/components/settings/DataSection.tsx:15 → importWorkouts`; `src/components/settings/DataSection.tsx:16 → importCsv`; `src/components/settings/DataSection.tsx:20 → migrationSnapshot`; `src/components/settings/MuscleCoverageSection.tsx:7 → exerciseMuscles`; `src/components/settings/NotificationsSection.tsx:6 → appSettings`; `src/components/settings/PermissionsSection.tsx:12 → healthSyncController`; `src/components/settings/PermissionsSection.tsx:17 → appSettings`; `src/components/settings/PreMigrationSnapshotRow.tsx:8 → migrationSnapshot`; `src/components/settings/ResetInfoSheet.tsx:9 → backup`; `src/components/workout/WorkoutDetail.tsx:19 → workoutDeletion`; `src/pages/CuerpoPage.tsx:20 → exerciseMuscles`; `src/pages/EjercicioDetailPage.tsx:14 → exerciseMuscles`; `src/pages/PlanificadorPage.tsx:16 → routinePersistence` |
| UI → data (solo tipo: 3 aristas) | `src/components/layout/SnapshotFailedGate.tsx:7 → backup` (`BackupFile`); `src/components/settings/PreMigrationSnapshotRow.tsx:7 → backup` (`BackupFile`); `src/components/steps/HealthSyncBanner.tsx:7 → healthSyncController` (`HealthSyncStatus`) |
| UI → app (3) | `src/components/layout/AppShell.tsx:6 → src/app/seeding.tsx` (`useSeedingStatus`); `src/components/layout/SeedingGate.tsx:6 → src/app/seedingStore.ts` (`type SeedingStatus`); `src/components/settings/DataSection.tsx:17 → src/app/seeding.tsx` (`useSeedingStatus`) |
| `hooks → app` (1) | `src/hooks/useFactoryReset.ts:3 → src/app/resetStores.ts` (`resetAllStores`) |
| UI → `@capacitor/*` (5 archivos, 6 imports) | `src/components/session/SessionImageExport.tsx:3` (`@capacitor/core`); `src/components/settings/PermissionsSection.tsx:7` (`@capacitor/core`); `src/components/workout/RestTimer.tsx:6` (`@capacitor/app`); `src/components/workout/RestTimer.tsx:7` (`@capacitor/core`); `src/pages/AjustesPage.tsx:6` (`@capacitor/app`); `src/pages/StepsPage.tsx:7` (`@capacitor/core`) |
| hooks → `@capacitor/*` (12 archivos, 16 imports) | `src/hooks/useActiveSession.ts:6`; `src/hooks/useCardioTracking.ts:7`; `src/hooks/useHardwareBack.ts:6-7`; `src/hooks/useHealthBackgroundPermission.ts:4`; `src/hooks/useHealthSync.ts:7`; `src/hooks/useHealthSyncHost.ts:6-7`; `src/hooks/useLiveSteps.ts:5`; `src/hooks/useNotifications.ts:15`; `src/hooks/usePhotoRestore.ts:3`; `src/hooks/useRestAlert.ts:5`; `src/hooks/useWidgetDeepLinks.ts:4-5`; `src/hooks/useWidgetSyncHost.ts:5-6` |
| UI → `data/repositories/*` y UI → `db` | **0** (se mantiene `uiDb=0`, `uiRepoBypass=0`) |
| `store → data` | **0** |
| `data → store/hooks/UI/i18n` | **0** (el reset de stores se inyecta desde `src/app/resetStores.ts`) |

**Pares bidireccionales entre capas:** `app ↔ components` (3 vs 2 aristas; la UI importa `app/seeding` y `app/seedingStore`), `lib ↔ data` (8 vs 1), `lib ↔ domain` (3/1 vs 1), y a nivel de carpetas `data/migrations ↔ data/repositories` (2 vs 5) ya documentado en 06 §1.3.

### 1.7 Grafo actual de capas (recomputado)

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
  idb[("IndexedDB / Dexie")]
  domain["domain/ · 128"]
  native["Android nativo · 22"]

  app -->|43| pages
  app -->|2| comps
  comps -.->|3 violación| app
  pages -->|299| comps
  pages -->|124| hooks
  comps -->|169| hooks
  comps -->|200 v + 255 t| domain
  pages -->|83 v + 50 t| domain
  hooks -->|80 v + 40 t| domain
  data -->|57 v + 56 t| domain
  comps -->|30| i18n
  comps -->|95| lib
  comps -->|17| store
  comps -.->|12 v / 3 t violación| data
  pages -.->|3 violación| data
  hooks -->|55| repos
  hooks -->|21| data
  hooks -->|6| i18n
  hooks -->|6| store
  hooks -.->|1 violación| app
  app -->|7| data
  data -->|8| lib
  data -->|7 db| repos
  lib -.->|1 violación| data
  lib -.->|4 violación| domain
  domain -.->|1 violación| lib
  i18n -->|11 t + 1 v| domain
  i18n -.->|2 violación| data
  store -->|7 v + 11 t| domain
  store -->|6| lib
  repos --> idb
  data -->|plugins| native
  comps -.->|6 imports en 5 archivos| native
  hooks -.->|16 imports en 12 hooks| native
```

Leyenda: línea continua = arista permitida; punteada = violación o frontera de plataforma (`AGENTS.md` §2 / 06 §7). Conteos `v` = valor, `t` = tipo.

---

## 2. Módulos dios y contratos anchos

### 2.1 `domain/types.ts` — quién usa qué tipo y si se puede partir

- **Tamaño del contrato:** 525 L, 52 declaraciones exportadas (49 con algún importador; 3 sin uso: `GuideSection`, `PostType`, `PostVisibility`), **249 importadores únicos / 251 aristas**, todas de tipo (`0` de valor). El archivo importa **valores** de `src/domain/catalog.ts` (`src/domain/types.ts:4`) y tipos de `src/domain/muscleMap.ts:5` y `src/domain/periodization.ts:6`.
- **Forma del grafo interno:** 52 nodos → 34 componentes inconexos con **19 referencias dirigidas** entre tipos (`Exercise→MuscleGroup/MuscleZone/Equipment/ExerciseCategory/ExerciseStep`; `MuscleZone→MuscleGroup`; `Routine→Objective/Level`; `BodyMeasurementEntry→BodyZone`; `SkinfoldEntry→Sex/SkinfoldSite`; `MealEntry→MealFoodEntry/MealType`; `DailyStepsEntry→StepSource`; `Guide→GuideCategory/GuideSection`; `PRRow→PRRecord`; `Post→PostType/PostVisibility`). **El resto de los tipos son hojas independientes** (no referencian a otros tipos del archivo).

| Tipo | Importadores | Mezcla de capas | Observación |
|---|---:|---|---|
| `Exercise` | 55 | data 17, domain 12, components 15, hooks 7, pages 3, i18n 1 | contrato central de catálogo |
| `Workout` | 44 | domain 21, components 14, hooks 6, data 3 | núcleo entrenamiento |
| `WorkoutSet` | 38 | domain 18, data 7, components 7, hooks 6 | núcleo entrenamiento |
| `MuscleGroup` | 34 | domain 13, components 13, hooks 5, pages 2, i18n 1 | vocabulario (deriva de `catalog.ts`) |
| `DailyStepsEntry` | 21 | domain 8, components 6, hooks 4, data 3 | pasos |
| `Sex`, `BodyWeightEntry`, `Objective` | 20 c/u | cuerpo/entrenamiento/rutinas | `Sex` lo usan calculadoras y perfil |
| `PRRecord` | 18 | components 8, domain 4, data 3, hooks 3 | entrenamiento/logros |
| `Level` | 16 | domain 6, components 5, store 2, i18n 1, hooks 1, pages 1 | vocabulario |
| `MealEntry` | 13 | domain 4, components 3, hooks 3, data 2, pages 1 | nutrición (logros lo usa) |
| `Guide` | 12 | data 10, domain 1, i18n 1 | conocimiento |
| `RoutineDay`, `Routine`, `RoutineItem` | 11/10/8 | data 4/3/4, domain 2 | rutinas |
| `ProgressPhotoEntry` | 11 | components 4, data 2, domain 2, pages 2, hooks 1 | cuerpo |
| `Equipment`, `ExerciseCategory` | 10 c/u | domain 5, i18n 1-2, data 1 | vocabulario |
| `ActiveProgram`, `BenchmarkResult` | 8 c/u | components 4 / data 3 | entrenamiento |
| `FoodItem`, `SupplementEntry`, `MealType` | 7/6/6 | nutrición | nutrición |
| `FatigueLevel`, `BodyZone`, `SkinfoldEntry`, `SkinfoldSite`, `SessionJournalEntry`, `StreakResult`, `MetaRow`, `Profile`, `Paper`, `GuideCategory`, `StepSource`, `Post*`, `WorkoutTemplate`, `PeriodizationPlanRow`, `AchievementClaimRow`, `ExerciseNote`, `ExerciseAliasRow`, `VolumeSet`, `BodyZoneGroup`, `BodyMeasurementEntry`, `MealFoodEntry` | ≤ 6 | mayormente data/domain | candidatos a módulos por área |

- **Co-importación:** 175 de 249 importadores tocan **1 solo** componente de tipos; 41 tocan 2; 21 tocan 3; solo 9 tocan ≥4 (los mayores: `src/data/repositories/dexie/schema.ts` 30, `src/data/repositories/types.ts` 27, `src/domain/achievementProgress.ts` 8, `src/domain/challenges.ts` 5).
- **¿Se puede partir por feature sin ciclos?** **Sí.** El vocabulario (`MuscleGroup`, `MuscleZone`, `Equipment`, `Objective`, `Level`, `ExerciseCategory`) debe salir primero a un módulo sin importar `catalog.ts` (o los arrays de opciones se mueven ahí), rompiendo C-1; el resto se agrupa en `domain/types/{exercise,routine,workout,body,nutrition,steps,knowledge,profile,achievements,journal,training}.ts` sin dependencias cruzadas (solo `Routine`→`Level/Objective` y `PRRecord`→`PRRow` dentro de su área; `Exercise`→vocabulario). Un `domain/types/index.ts` de re-exportación de solo tipos mantiene compatibilidad con los 249 importadores durante la migración (es erasable: coste runtime 0) y luego se puede retirar por feature.
- **Deuda colateral:** `AppLanguage` vive en `src/domain/onboarding.ts:30` y lo importan **123 archivos** solo por el tipo (de 131 importadores de `onboarding.ts`); el resto de exports de onboarding (constantes/validadores) lo usan ~8 archivos, y los labels ES/EN viven en `src/domain/catalog.ts:60-250` (importados por `src/i18n/catalog/en.ts:15`). Mover `AppLanguage` a `contracts/language.ts` (o `i18n/language.ts`) elimina el falso hub 131→~15 y desbloquea `src/lib/intl.ts:2` e `i18n`.

### 2.2 `data/repositories/index.ts` — barrel global

- **Contenido:** 28 L, 26 `export { …Repo } from './dexie/…'` (`src/data/repositories/index.ts:3-28`); no re-exporta tipos (están en `src/data/repositories/types.ts`, 301 L, fan-in 29).
- **Uso:** 64 importadores únicos: 55 hooks, 8 `data/*`, 1 `app/*`; por feature: entrenamiento 18, «otros» 15, rutinas 6, ajustes 5, cuerpo 4, nutrición 4, copias 3, pasos 3, salud 2, logros 2, widget 1, tour 1. Repos más pedidos: `metaRepo` 17, `workoutRepo` 12, `workoutSetRepo` 10, `routineRepo` 9, `exerciseRepo` 8, `prRepo` 6, `stepRepo` 6; 15 repos tienen 1–4 importadores y **3 de los 26 no tienen ningún importador en `src`** (`socialRepo`, `accountCohortRepo`, `workoutTemplateRepo`; solo `accountCohortRepo` aparece en tests). Solo 6 archivos importan >2 repos: `src/hooks/useAchievementsData.tsx:7-20` (12), `src/data/workoutDeletion.ts:3` (4), `src/data/importWorkouts.ts:4` (3), `src/data/workoutSession.ts:3` (3), `src/hooks/useExerciseDetail.ts:5` (3), `src/hooks/useSessionPhotoData.ts:9` (3).
- **Coste de bundle:** el chunk compartido `dist/assets/repositories-DxjK9M_S.js` pesa **36,4 KB** y está en el `modulepreload` de `dist/index.html`; contiene definiciones de ≥17 tablas (`achievementClaims`, `bodyMeasurements`, `skinfolds`, `socialProfiles`, `periodizationPlans`, `workoutTemplates`, `benchmarkResults`, `progressPhotos`, `papers`, `guides`, `routines`, `dailySteps`, `meta`, `workouts`, `workoutSets`, `foods`, `profile`). Importar un solo repo arrastra el barrel completo al chunk de entrada.
- **Riesgo de contrato:** cualquier hook puede pedir cualquier repo (la fachada no expresa pertenencia a feature); `useAchievementsData` rompe esa frontera con 12 repos. `useSupplements`/`useProgressPhotos` **devuelven el repo a la UI** (`src/hooks/useSupplements.ts:14` → `src/pages/SupplementsRoute.tsx:5`, `:9-11`; `src/hooks/useProgressPhotos.ts:17` → `src/pages/ProgressPhotosRoute.tsx:8`, `:13`, `:16`), violando U07 de 04.

### 2.3 `useSettings` — hook-fuente global sin provider (A-2)

- **Implementación:** `src/hooks/useSettings.ts:13-36`: `useLiveQuery(() => metaRepo.getJson(SETTINGS_META_KEY, {}), [])` (`:14-17`), merge con `DEFAULT_SETTINGS` (`:19-22`), `loaded` (`:25`), `update` con `track()` (`:30`) y `metaRepo.setJson` (`:31`). El mismo archivo exporta `useWakeLock` (`:40-78`), U13 de 04.
- **Consumidores:** 44 archivos / 45 sitios (32 componentes, 8 páginas, 4 hooks; `useActiveSession` importa ambos hooks). Páginas: `AjustesPage` (9 secciones), `EntrenarPage`, `PerfilPage`, `PerfilHistorialPage`, `ObjetivosPage`, `PesoCorporalPage`, `EjercicioDetailPage`, `MusculoDetailPage`, `ProgressPhotosComparePage`.
- **Duplicación de suscripciones:** cada llamada abre su propia observable Dexie sobre la **misma** fila `meta.settings`. En el cierre estático de `SesionPage` hay **10 sitios** (`src/components/session/SessionImageExport.tsx:7`, `src/components/ui/UndoToast.tsx:6`, `src/components/warmup/WarmupFlow.tsx:17`, `src/components/workout/PlateCalculatorModal.tsx:6`, `src/components/workout/PlateLine.tsx:6`, `src/components/workout/RestTimer.tsx:10`, `src/components/workout/SessionVerdicts.tsx:8`, `src/components/workout/WorkoutDetail.tsx:15`, `src/hooks/useActiveSession.ts:11`, `src/hooks/useSessionPreload.ts:3`); en `AjustesPage`, 9 (`src/components/settings/AppearanceSection.tsx:6`, `src/components/settings/GeneralSection.tsx:3`, `src/components/settings/HelpSection.tsx:4`, `src/components/settings/NotificationsSection.tsx:4`, `src/components/settings/PlatesSection.tsx:5`, `src/components/settings/SeriesSection.tsx:6`, `src/components/settings/SessionSection.tsx:5`, `src/hooks/useNotifications.ts:16`, `src/hooks/useTelemetryConsent.ts:4`); en el shell, 3 (`src/components/layout/AppShell.tsx:50`, `src/components/tour/SectionTipHost.tsx:6`, `src/hooks/useNotifications.ts:16`).
- **Riesgo de consistencia:** `update` calcula `next = { ...settings, ...patch }` con el `settings` del último render (`src/hooks/useSettings.ts:29`). Dos consumidores que llamen `update` antes de re-renderizar (p. ej. `useTelemetryConsent` y una sección de Ajustes) pueden pisarse el campo del otro; el último `setJson` gana. No hay test de esa carrera.
- **Tema duplicado:** `src/hooks/useTheme.ts:15-17`, `:24`, `:46`, `:54` lee/escribe `localStorage` (`gymlab.theme`/`gymlab.palette`, `:10-11`) y además `metaRepo` (`:3`), fuera de `useSettings` (coincide con C3 de 06).

### 2.4 `AchievementsDataProvider` / `useAchievementsData` (C1, A-1)

**Qué expone:** `AchievementsData` con 22 campos (`src/hooks/useAchievementsData.tsx:61-86`).

**Qué suscribe:** 15 live queries sobre 12 repos (`:91-150`): `workoutRepo.getAll` (`:91`), `prRepo.getAll` (`:92`), `workoutSetRepo.getCompleted` (`:105`, scan en streaming), `achievementClaimRepo.getAll` (`:108`), 4 claves `meta` (`:109`, `:114`, `:118`, `:122`), `stepRepo.getAll` (`:126`), `mealRepo.getAll` (`:127`), `bodyWeightRepo.getAll` (`:128`), `activeProgramRepo.get` (`:129`), `progressPhotoRepo.count` (`:133`), `exerciseRepo.getByIds(completedSets)` (`:147`), `guideRepo.getAll` (`:150`). Gate `ready` en `:178-182`; bootstrap legacy en `:186-195`.

**Derivaciones:** `coreStats` (`:202-217`), `stepStats` (`:218-229`), `stats = {...coreStats, ...stepStats}` (`:231-234`), `progress = withoutEventProgress(progressForAll(stats))` (`:235`), `cycleProgress` (`:239-252`), `value` (`:254-279`).

**Consumidores × campos usados (recomputado con AST):**

| Consumidor (archivo:línea de import) | Campos que usa | Se re-renderiza cuando cambia… |
|---|---|---|
| `src/components/layout/AppShell.tsx:14` | monta `AchievementsDataProvider` (`:91`) | (no consume contexto) |
| `src/components/periodization/PeriodizationSection.tsx:15` | `completedSets` (`:30`) | **cualquiera** de los 22 campos |
| `src/components/stats/EntrenoTab.tsx:10` | `completedSets` (`:25`) | cualquiera |
| `src/hooks/useAchievementProgress.ts:6` | `progress`, `collectibles`, `savedIds`, `counts`, `cycleProgress` (`:18`) | cualquiera |
| `src/hooks/useAchievements.ts:29` | 16 campos (`:63`): `ready, workouts, prs, completedSets, counts, collectibles, activationLocalDate, stepDays, meals, bodyWeights, photoCount, exerciseCategories, exerciseMuscles, guideCount, streak, stats` | cualquiera (además recalcula digests en el memo `:86` y agenda evaluación en `:115`/`:210`) |
| `src/hooks/useNotifications.ts:17` | `workouts`, `streak` (`:113`) | cualquiera |
| `src/pages/CuerpoPage.tsx:13` | `workouts`, `completedSets`, `exerciseMuscles` (`:47`) | cualquiera |
| `src/pages/EntrenarPage.tsx:43` | **solo** `stepDays` (`:150`) | cualquiera |
| `src/pages/ObjetivosPage.tsx:15` | `completedSets` (`:46`) | cualquiera |
| `src/pages/PerfilHistorialPage.tsx:16` | `workouts`, `prs`, `bestPrs`, `completedSets` (`:28`) | cualquiera |
| `src/pages/PerfilPage.tsx:21` | `workouts`, `bestPrs`, `completedSets`, `streak`, `savedIds`, `counts`, `collectibles`, `bodyWeights` (`:39-44`) | cualquiera |
| `src/pages/PesoCorporalPage.tsx:17` | `bodyWeights` (`:33`) | cualquiera |
| `src/pages/ProgressPhotosCompareRoute.tsx:2` | `bodyWeights` (`:9`) | cualquiera |
| `src/pages/StepsPage.tsx:26` | `stepDays`, `savedIds` (`:51`) | cualquiera |
| **Indirectos** | | |
| `src/pages/AchievementsRoute.tsx:2` | vía `useAchievementProgress` (`:9`) | cualquiera |
| `src/components/achievements/AchievementsHost.tsx:4` | vía `useAchievements` (`:12`) | cualquiera |

**Por qué se re-renderizan aunque el cambio sea ajeno:** el `value` se reconstruye cuando cambia cualquier dependencia de `:278` (todas las listas + derivados). Aunque `P2` separó `coreStats`/`stepStats` (un write de `dailySteps` no re-deriva entrenos/comidas/cuerpo), `stats` es un objeto nuevo (`:231-234`), `progress` se recalcula (`:235`) y `cycleProgress` se recalcula (`:239-252`), de modo que **`value` cambia de identidad igual**. Un tick de pasos en `/pasos` (polling de 3 s, `src/hooks/useHealthSync.ts:18`, `:45-52` → `stepsSync` → `bulkUpsert` en `src/data/stepsSync.ts:106`) re-renderiza a todos los consumidores montados en esa pantalla (`StepsPage` y, si estuviera montado, cualquier otro) y dispara el efecto de `useAchievements` con debounce de 600 ms (`src/hooks/useAchievements.ts:34`, `:210-213`). Escribir una comida o un peso (aunque estés en `/perfil` o `/cuerpo`) tiene el mismo efecto sobre los consumidores montados.

**Propuesta (target shape):** mantener **una** capa de datos (no duplicar scans; los tests F120/W1 lo fijan), pero partir la exposición en **selectores por familia** con contextos separados y memoizados por familia:

```text
hooks/achievements/
  AchievementsReadProvider.tsx   # claims/readModel → { savedIds, counts, collectibles, progress, cycleProgress } (1 contexto)
  TrainingStatsContext.tsx       # { workouts, prs, bestPrs, completedSets, streak, stats } (solo depende de entrenos/PRs/sets/programa)
  StepsContext.tsx               # { stepDays } (solo depende de dailySteps)
  BodyContext.tsx                # { bodyWeights, photoCount, meals, exerciseCategories, exerciseMuscles, guideCount }
  useAchievementProgress.ts      # consume Read + puede seguir siendo fachada
data/achievements/claimsWriter.ts # pipeline de evaluación/claims (debounce 600 ms) disparado por servicio/evento, no por montaje de UI
```

Cada contexto usa `useMemo` con **solo** sus dependencias; `EntrenarPage` (`stepDays`) deja de re-renderizarse por writes de entrenos/comidas/pesos; `PeriodizationSection`/`EntrenoTab`/`ObjetivosPage` (`completedSets`) no se re-renderizan por pasos/comidas; `PesoCorporalPage`/`ProgressPhotosCompareRoute` (`bodyWeights`) no se re-renderizan por sets. El `progress` y `cycleProgress` salen del contexto de logros, no de un objeto global.

### 2.5 `useActiveSession` — hook dios (A-8)

- **Tamaño:** 421 L, 23 imports, fan-in 1 (`src/pages/EntrenamientoPage.tsx:21` lo importa y `:95` lo invoca), 6 `useState` + 2 genéricos = 8 estados locales (`src/hooks/useActiveSession.ts:53-65`), 19 lecturas de `useActiveWorkoutStore` (selectores + `getState()`), 11 `useMemo`, 7 `useCallback`, 5 `useEffect`.
- **Bloques mezclados:**
  - Store/acciones: `:67-70` (exercises/startedAt/completeExercise/pushUndo), `:102-103` (warmup), `handleAddExercise` `:177`, `handleRemoveExercise`, `handleRemoveSet`, `handleApplyWeight` `:329`, `handleAddWarmup`, `handleApplyEscalada` (callbacks con `useActiveWorkoutStore.getState()`).
  - Datos derivados de 8 hooks: `usePRs` `:71`, `useActiveProgram` `:72`, `useStreak` `:73`, `useSettings` `:74`, `useStartSession` `:75`, `useExerciseCatalog` `:76`, `useFinishWorkout` `:92`, `useExerciseNotesMap` `:93`, `useBlockSuggestions` (al final del archivo).
  - Efectos de guardia: wake lock `:98`, warmup `:104-110`, `beforeunload` `:112-120`, back nativo `:139-149` (ref en `:126`, `registerBackHandler` en `:141`).
  - Dominio: `computeSessionStats` `:18`, sugerencias `:19`, `planDayProposal` `:20`, descanso `:21-24`, `mapToRestCategory` `:23`, `restAdviceMinutes` `:24`.
  - UI/sonido/telemetría: `playBoxingBellSound` `:25`, `haptics` `:26`, `logger` `:27`, `track` `:28`, `@capacitor/core` `:6`.
  - Persistencia/fin: `doFinish` (`finishWorkout()`, `track('workout_completed')`, `window.alert`), `confirmLeaveConfirm` con `useActiveWorkoutStore.getState().reset()` y `navigate('/')`.
- **Coste:** cualquier cambio en settings, catálogo, PRs o store re-renderiza `EntrenamientoPage` y recalcula `dayProposalByExercise`, `restMinutesByExercise`, `suggestions`. Los callbacks estables son deliberados (e2e `tests/e2e/entrenamiento/test_session_memo_isolation.py`); cualquier partición debe conservar referencias estables.
- **Propuesta:** dividir sin cambiar el contrato de retorno (o con un adaptador `useActiveSession` que componga):

```text
hooks/session/useSessionStore.ts      # selectores del store + hasActiveSession
hooks/session/useSessionDerived.ts    # stats, sugerencias, propuesta del día, restMinutes (memos)
hooks/session/useSessionGuards.ts     # wake lock, beforeunload, back handler (useRef estable)
hooks/session/useSessionActions.ts    # add/remove/apply/finish (getState() + callbacks estables)
hooks/session/useSessionFinish.ts     # finishWorkout + summary + telemetría
```

### 2.6 `EntrenarPage` — página dios (A-8)

- **Tamaño:** 424 L, **50 imports internos** (48 valor / 3 tipo), 19 `useMemo`, 4 `useState`, 12 hooks de datos y 20 componentes hijos.
- **Hooks de datos:** `useActiveWorkoutStore` (`src/pages/EntrenarPage.tsx:10`, `:70-82`), `useWorkouts` `:11`/`:83`, `useWorkoutSets` `:12`/`:84`, `useExerciseCatalog` `:13`/`:85`, `useBodyWeight` `:14`/`:91`, `useActiveProgram` `:19`/`:92`, `useRoutineDaysWithItems` `:20`/`:96`, `useSettings` `:32`/`:107`, `useSessionJournals` `:42`/`:217`, `useAchievementsData` `:43`/`:150`, `useRecoveryScore` `:54`/`:223`, `usePRs` `:55`/`:137`.
- **Bloques:** hero + semana (`:313`, `:329`), stats de semana (`:338`), sesión activa/rutina de hoy (`:347-349`), progreso (`:355`), recovery (`:364`), journal (`:370`), deload (`:372`), plateau (`:374`), past self (`:380`), retos (`:387`), plantillas rápidas (`:393`), misc links (`:395`), selector de día (`:400`), confirmación/toast (`:400+`).
- **Coste:** cierre estático con **16 live queries propias** (más las 25 del shell); reconstruye `setsByExercise`, `volumes`, `weeklySummary`, `statsByDuration`, `journalInsight`, `programPct` en cada render que cambie cualquiera de sus deps; y al consumir el contexto de logros (`:150`) se re-renderiza ante cualquier escritura de las 12 tablas del proveedor (A-1).
- **Propuesta:** `hooks/home/useHomeSummary.ts` (workouts, sets, prs, streak, volumes, weeklySummary, recovery, journal) + subcomponentes por bloque; `EntrenarPage` queda con ~15 imports y delega `stepDays` a un selector `useStepDays()` (StepsContext). Los tests de invariantes del home (`tests/integracion/homeDataSharing.test.ts`) fijan que la racha/agrupamiento se calcula una vez; conservarlos.

### 2.7 `AppShell` — cableado de hosts (F1, A-4)

**Grafo de montaje (path:line):**

```text
src/main.tsx:38  createRoot(...).render(<StrictMode><AppErrorBoundary><App/>…)
  src/App.tsx:2   <AppRouter/>
    src/app/router.tsx:4  importa <AppShell/> ; :72 <Route element={<AppShell/>}> (layout de todas las rutas; 43 import() lazy desde :7)
      src/components/layout/AppShell.tsx:50  useSettings()            → liveQuery meta.settings
      src/components/layout/AppShell.tsx:52  useWidgetDeepLinks()     → CapacitorApp.getLaunchUrl/appUrlOpen → navigate('/pasos')
      src/components/layout/AppShell.tsx:54  useHardwareBack()        → pila global `src/lib/backHandlers.ts:8`
      src/components/layout/AppShell.tsx:60-64  applyTelemetryConsent(settings.telemetry)
          → src/lib/telemetry.ts:10 syncNativeTelemetryConsent → src/data/appSettings.ts:37
      src/components/layout/AppShell.tsx:68-72  track('screen_view') por ruta
      src/components/layout/AppShell.tsx:91    <AchievementsDataProvider>  (15 live queries; §2.4)
        src/components/layout/AppShell.tsx:93    <Outlet/> (página lazy)
        src/components/layout/AppShell.tsx:98    <AchievementsHost/> (lazy; useAchievements → claims/escritura)
        src/components/layout/AppShell.tsx:105   <DataHosts/> (DeferredMount, tras primer idle)
          src/components/layout/AppShell.tsx:38  useNotificationScheduling()
              → src/hooks/useNotifications.ts:110 (useSettings :112 + useAchievementsData :113)
              → :124 syncTrainingReminder(...)  y  :189 setInterval 60 s → checkTriggers (:151)
          src/components/layout/AppShell.tsx:39  useHealthSyncHost()
              → src/hooks/useHealthSyncHost.ts:29 runStartupHealthSync()
              → :36 App.addListener('appStateChange') → :38 resetHealthSyncSessionCaches() + refreshHealthSync()
              → src/data/healthSyncController.ts:126 (bridge.isAvailable/checkPermission, startupAction)
              → src/data/healthSyncController.ts:75 → src/data/stepsSync.ts:49
              → src/data/stepsSync.ts:95 stepRepo.getStrideLengthCm() ; :106 stepRepo.bulkUpsert(...)
              → src/data/repositories/dexie/stepRepo.ts:61 (escritura dailySteps)
          src/components/layout/AppShell.tsx:40  useWidgetSyncHost()
              → src/hooks/useWidgetSyncHost.ts:14 liveQuery stepRepo.getByDate(hoy) ; :15 getGoal ; :17 getStrideLengthCm
              → :20-26 debounce 1 s → :23 pushWidgetSnapshot(buildWidgetSnapshot(...))
              → src/data/widgetBridge.ts:25 buildWidgetSnapshot ; :45 pushWidgetSnapshot → :48 GymLabWidget.update
              → :32 App.addListener('appStateChange') → :36-38 stepRepo.getByDate → push
          src/components/layout/AppShell.tsx:42  useLiveStepsLanguage()
              → src/hooks/useLiveStepsLanguage.ts:11 setLiveStepsLanguage(i18n.language)
      src/components/layout/AppShell.tsx:112  <TabBar/> ; :116 Onboarding (lazy), :118 TourHost, :119 SectionTipHost
```

**Lectura de la cadena:** un tick de salud (`refreshHealthSync` cada 3 s en `/pasos`, `src/hooks/useHealthSync.ts:18`, `:45-52`, y en foreground en `src/hooks/useHealthSyncHost.ts:39`) entra por `stepsSync` y escribe `dailySteps`; esa escritura despierta **dos** live queries del provider (`stepDays`, `:126`) y una del host del widget (`:14`), y además actualiza `healthSyncController.status` (listeners `src/data/healthSyncController.ts:40`/`:48-55`) consumido por `useHealthSync` (`:86`) y `PermissionsSection` (`src/components/settings/PermissionsSection.tsx:45`). No hay una capa de servicio de pasos: cada consumidor conoce `stepRepo` (`useWidgetSyncHost`, `useStepData`, `useRecoveryScore`, `useTodayStepEntry`, `useWidgetSyncHost`) o el controlador.

---

## 3. Acoplamiento entre features

**Método:** clasificación heurística por ruta/nombre en 13 features (entrenamiento, rutinas, logros, pasos, widget, salud, cuerpo, nutrición, ajustes, copias, i18n, telemetría, tour) más «otros» (componentes/ui/charts/layout, domain base, lib, app, onboarding/perfil/calculadoras/fotos). Cada celda = **aristas totales** (`filas → columnas`) y `archivos origen→archivos destino`. La matriz se calcula sobre las 743 fuentes; los pares con «otros» son la costura común (hubs).

### 3.1 Matriz de features (aristas · origen→destino archivos)

| from \ to | entrenamiento | rutinas | logros | pasos | widget | salud | cuerpo | nutrición | ajustes | copias | i18n | telemetría | tour |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **entrenamiento** (187) | — | 9 · 5→5 | 5 · 5→1 | | | | 15 · 14→6 | | 40 · 33→3 | | 20 · 20→2 | 3 · 3→1 | |
| **rutinas** (46) | 15 · 8→9 | — | | | | | 4 · 2→3 | | 2 · 2→2 | | 15 · 13→2 | 1 | |
| **logros** (23) | 6 · 2→4 | | — | | | | | 1 · 1→1 | | | | | 1 · 1→1 |
| **pasos** (39) | 1 | 3 | 3 · 2→3 | — | | 4 · 3→3 | | | 4 · 4→1 | | 2 | 2 | |
| **widget** (7) | | | | 1 · 1→1 | — | | | | | | | | |
| **salud** (10) | | | | 2 · 2→1 | | — | | | | | | | |
| **cuerpo** (41) | 8 · 3→8 | | 2 · 2→1 | | | | — | | 13 · 11→4 | | 4 | 3 | |
| **nutrición** (28) | | | | 1 · 1→1 | | | 2 · 2→2 | — | 1 | | 6 | | |
| **ajustes** (22) | 3 · 2→3 | | | | 1 · 1→1 | 2 · 1→2 | 2 · 1→1 | | — | 2 · 1→2 | 5 | 3 | 1 · 1→1 |
| **copias** (22) | 6 · 5→5 | 3 · 2→2 | 4 · 1→4 | | 1 · 1→1 | | | 1 | 4 · 2→3 | — | 1 | 2 | |
| **i18n** (40) | | 2 · 1→2 | | | | | | | | | — | | 1 · 1→1 |
| **telemetría** (4) | | | | | | | | | 2 · 2→2 | | | — | |
| **tour** (7) | | | | | | | | | 1 · 1→1 | | 2 · 2→1 | | — |

### 3.2 Pares bidireccionales (11) y aristas que los sostienen

| Par | aristas A→B / B→A | Evidencia principal (`path:line`) |
|---|---|---|
| entrenamiento ↔ rutinas | 9 / 15 | `src/components/session/SessionComparison.tsx:7 → src/hooks/useRoutines.ts`; `src/pages/EntrenarPage.tsx:20`/`:24`/`:45`/`:49`; vuelta: `src/components/home/TodayRoutine.tsx:5`; `src/components/quick/QuickTemplates.tsx:14`; `src/components/routines/RepeatLastButton.tsx:7-10`; `src/hooks/useRoutineCoverage.ts:4`; `src/pages/RutinaDetailPage.tsx:10-11`, `:29` |
| entrenamiento ↔ logros | 5 / 6 | `src/components/periodization/PeriodizationSection.tsx:15`; `src/components/stats/EntrenoTab.tsx:10`; `src/pages/EntrenarPage.tsx:43`; `src/pages/ObjetivosPage.tsx:15`; `src/pages/PerfilHistorialPage.tsx:16`; vuelta (dominio): `src/domain/achievementProgress.ts:17-23`; `src/domain/achievementCycleStats.ts:5-6` |
| entrenamiento ↔ cuerpo | 15 / 8 | ida: `src/components/stats/CompositionChart.tsx:19`, `src/components/stats/CompositionDonut.tsx:14`, `src/components/stats/FuerzaTab.tsx:10`, `src/components/stats/ImcChart.tsx:18`, `src/components/stats/RatiosChart.tsx:17`, `src/pages/EntrenarPage.tsx:14`, `src/pages/EntrenamientoPage.tsx:23`, `src/pages/EstadisticasPage.tsx:26`, `src/data/workoutSession.ts:11`, `src/data/exerciseMuscles.ts:5`; vuelta: `src/components/stats/CuerpoStats.tsx:6`/`:7`/`:8`/`:9`/`:12`, `src/components/stats/CuerpoTab.tsx:9 → useWorkouts`, `src/pages/CuerpoPage.tsx:12 → useExerciseCatalog`, `src/pages/CuerpoPage.tsx:20 → data/exerciseMuscles` |
| entrenamiento ↔ ajustes | 40 / 3 | ida: 33 archivos importan `useSettings`/`useThemeColors` (p. ej. `src/components/stats/EntrenamientoStats.tsx:22`, `src/components/calendar/MonthCalendar.tsx:11`, `src/hooks/useActiveSession.ts:11`; el total incluye 22 aristas a `src/hooks/useThemeColors.ts:1`); vuelta: `src/components/settings/MuscleCoverageSection.tsx:6 → useExerciseCatalog`, `:7 → data/exerciseMuscles`, `src/components/settings/PlatesSection.tsx:4 → domain/calculators/plates` |
| rutinas ↔ i18n | 15 / 2 | ida: 13 archivos de rutinas importan `src/i18n/catalog/index.ts` (p. ej. `src/hooks/useRoutines.ts:10`); vuelta: `src/i18n/catalog/routinesEn.ts:2-3 → src/data/seed/routines/*` (saltándose la capa) |
| pasos ↔ salud | 4 / 2 | `src/data/stepsSync.ts:7 → src/data/healthBridge.ts`; `src/hooks/useTodayHourlySteps.ts:5`; `src/pages/StepsPage.tsx:23`/`:25`; vuelta: `src/data/healthSyncController.ts:11 → src/data/stepsSync.ts`; `src/hooks/useHealthSyncHost.ts:12` |
| cuerpo ↔ ajustes | 13 / 2 | 11 archivos de cuerpo/peso/stats importan `useThemeColors`/`useMetaValue`/`useSettings` (`src/components/body/SkinfoldChart.tsx:13`, `src/components/profile/BodyWeightChart.tsx:14`, `src/components/stats/CuerpoTab.tsx:8`, `src/hooks/useBodyProfile.ts:9`); vuelta: `src/components/settings/MuscleCoverageSection.tsx:8-9 → src/domain/muscleMap.ts` |
| ajustes ↔ copias | 2 / 4 | `src/pages/AjustesPage.tsx:19`/`:22 → DataSection/DangerZoneSection`; vuelta: `src/components/settings/DataSection.tsx:7`/`:18`; `src/components/settings/DangerZoneSection.tsx:10`/`:12` (hojas y UI de Ajustes) |
| ajustes ↔ telemetría | 3 / 2 | `src/hooks/useSettings.ts:5 → src/lib/telemetry.ts`; `src/components/settings/ReportBugSection.tsx:10`; `src/pages/AjustesPage.tsx:24`; vuelta: `src/hooks/useTelemetryConsent.ts:4 → src/hooks/useSettings.ts`; `src/components/settings/TelemetrySection.tsx:5` |
| ajustes ↔ tour | 1 / 1 | `src/components/tour/SectionTipHost.tsx:6 → useSettings`; vuelta: `src/components/settings/HelpSection.tsx:5 → src/store/tourStore.ts` |
| i18n ↔ tour | 1 / 2 | `src/components/tour/SectionTipHost.tsx:12`/`src/components/tour/TourOverlay.tsx:10 → src/i18n/tour.ts`; vuelta: `src/i18n/tour.ts:4 → src/domain/tour.ts` (tipo `SectionId`) |

### 3.3 Detalle de aristas entre features (no «otros»), agrupado

- **logros → entrenamiento (6):** dominio puro `src/domain/achievementCycleStats.ts:5-6`, `src/domain/achievementProgress.ts:17`, `:18`, `:19`, `:23` (`volume`, `exerciseCategory`, `challenges`, `workouts`). **logros → nutrición (1):** `src/domain/achievementProgress.ts:20 → src/domain/nutrition.ts` (proteína). **logros → tour (1):** `src/components/achievements/AchievementsHost.tsx:5 → src/store/tourStore.ts`.
- **nutrición → pasos (1):** `src/domain/nutrition.ts:3 → src/domain/stepsTracker.ts` (consumo de pasos para kcal); **nutrición → cuerpo (2):** `src/pages/CaloriasPage.tsx:10 → src/hooks/useBodyProfile.ts`, `src/pages/NutritionRoute.tsx:6 → src/hooks/useBodyWeight.ts`; **nutrición → ajustes (1):** `src/pages/NutritionRoute.tsx:4 → src/hooks/useMetaValue.ts`.
- **pasos → logros (3):** `src/components/steps/StepAchievements.tsx:4 → src/domain/achievements.ts`, `:5 → src/components/achievements/AchievementMedal.tsx`, `src/pages/StepsPage.tsx:26 → src/hooks/useAchievementsData.tsx`.
- **widget → pasos (1):** `src/data/widgetBridge.ts:4 → src/domain/stepsTracker.ts` (`DEFAULT_STEPS_GOAL`); **widget** también: `src/hooks/useWidgetSyncHost.ts:7 → src/data/repositories/index.ts`, `:8 → src/domain/dates.ts`, `src/hooks/useLiveSteps.ts:6 → src/data/appSettings.ts`.
- **copias → entrenamiento (6):** `src/components/settings/DangerZoneSection.tsx:9 → src/store/activeWorkoutStore.ts`, `src/data/backup.ts:14 → src/data/migrations/rebuildPrsAndVolumes.ts`, `src/data/identityMergeApply.ts:9`, `src/data/importCsv.ts:6 → src/domain/exerciseMatch.ts`, `src/data/seed/reseeder.ts:4`/`:10`; **copias → logros (4):** `src/data/backup.ts:10`/`:12`/`:18`/`:19`; **copias → widget (1):** `src/data/factoryReset.ts:8 → src/data/liveStepsBridge.ts`; **copias → ajustes (4):** `src/components/settings/DataSection.tsx:18`, `:7`; `src/components/settings/DangerZoneSection.tsx:10`, `:12`.
- **ajustes → widget (1):** `src/components/settings/PermissionsSection.tsx:11 → src/hooks/useLiveSteps.ts`; **ajustes → salud (2):** `:10 → useHealthBackgroundPermission`, `:12 → data/healthSyncController`; **ajustes → cuerpo (2):** `src/components/settings/MuscleCoverageSection.tsx:8-9 → src/domain/muscleMap.ts`.
- **rutinas → entrenamiento (15):** incluye `src/components/quick/QuickTemplates.tsx:14 → store/activeWorkoutStore`, `src/pages/RutinaDetailPage.tsx:10`/`:11`/`:29`, `src/components/routines/RepeatLastButton.tsx:7-10`, `src/hooks/useRoutinePlan.ts:17`, `src/domain/routineResolution.ts:4`/`:6`. **entrenamiento → rutinas (9):** `src/pages/EntrenarPage.tsx:20`/`:21`/`:24`/`:45`/`:49`, `src/pages/EjercicioDetailPage.tsx:19`, `src/pages/EjerciciosPage.tsx:16`, `src/components/session/SessionComparison.tsx:7`, `src/hooks/useMuscleVolume.ts:21`.
- **cuerpo → entrenamiento (8):** `src/components/stats/CuerpoStats.tsx:6`, `:7`, `:8`, `:9`, `:12`, `src/components/stats/CuerpoTab.tsx:9 → useWorkouts`, `src/pages/CuerpoPage.tsx:12 → useExerciseCatalog`, `src/pages/CuerpoPage.tsx:20 → data/exerciseMuscles`.
- **rutinas → cuerpo (4):** `src/components/routines/RoutineCoverageSheet.tsx:5`, `:6`, `:10`, `src/hooks/useRoutineCoverage.ts:6`; **rutinas → ajustes (2):** `src/hooks/useRoutineFavorites.ts:2`, `src/pages/PlanificadorPage.tsx:17`; **pasos → rutinas (3):** `src/components/onboarding/steps/SummaryStep.tsx:4`, `:5`, `:7` (`PlanCoverageNote`, `PlanPreview`, `routineResolution`); **pasos → entrenamiento (1):** `src/components/steps/StepDailyChallenge.tsx:5 → src/domain/challenges.ts`.
- **copias → rutinas (3):** `src/data/repositories/dexie/accountCohortRepo.ts:4`, `src/data/seed/reseeder.ts:5`, `:9`; **copias → nutrición (1):** `src/domain/accountCohort.ts:7 → src/domain/supplements.ts`; **copias → telemetría (2):** `src/components/settings/DataSection.tsx:26`, `src/components/settings/ResetInfoSheet.tsx:10`; **copias → i18n (1, tipo):** `src/components/settings/ResetInfoSheet.tsx:6`.
- **telemetría → ajustes (2):** `src/hooks/useTelemetryConsent.ts:4 → useSettings`, `src/components/settings/TelemetrySection.tsx:5 → SettingsUI`; **ajustes → telemetría (3):** `src/hooks/useSettings.ts:5 → lib/telemetry`, `src/components/settings/ReportBugSection.tsx:10`, `src/pages/AjustesPage.tsx:24`.
- **i18n → rutinas (2):** `src/i18n/catalog/routinesEn.ts:2-3`.

### 3.4 Hubs transversales (costura común)

| Hub | Importadores | Features que lo consumen |
|---|---:|---|
| `src/hooks/useSettings.ts` | 44 archivos / 45 sitios | entrenamiento 25, ajustes 7, otros 6 (layout/tour/telemetría/UI), cuerpo 4, tour 1, telemetría 1 |
| `src/hooks/useThemeColors.ts` | 22 (todos componentes) | entrenamiento 14, cuerpo 4, pasos 4 |
| `src/hooks/useExerciseCatalog.ts` | 21 | entrenamiento 15, rutinas 3, cuerpo 1 (`src/pages/CuerpoPage.tsx:12`), ajustes 1 (`src/components/settings/MuscleCoverageSection.tsx:6`), otros 2 (`src/hooks/useMuscleExplorer.ts:11`, `src/pages/PerfilPage.tsx:19`) |
| `src/hooks/useMetaValue.ts` / `useMetaActions.ts` | varios (`CuerpoPage`, `SexSelector`, `useBodyProfile`, `CuerpoTab`, `GrasaCorporalPage`, `MedidasCorporalesPage`, `ImcPage`, `CaloriasPage`, `NavyPage`) | cuerpo, ajustes, calculadoras |
| `src/i18n/catalog/index.ts` | 43 | entrenamiento 19, rutinas 13, otros 9, pasos 1, cuerpo 1 (transversal a la UI) |
| `src/lib/telemetry.ts` | 17 (`components` 5, `hooks` 8, `pages` 2, `data` 1, `store` 1) | transversal |
| `src/store/activeWorkoutStore.ts` | 23 (21 únicos) | entrenamiento (núcleo), rutinas (`QuickTemplates`, `RepeatLastButton`, `RutinaDetailPage`), ajustes (`DangerZoneSection`), copias (`resetStores`), sesión |

### 3.5 Grafo de interacción de features

Leyenda: `-->|n|` = una dirección (n aristas); `---|n/m|` = par bidireccional (A→B / B→A). Se omiten las aristas hacia «otros» (compartido); `i18n` y `telemetría` solo se dibujan cuando la arista es entre dos features.

```mermaid
flowchart LR
  ent["entrenamiento · 187"]
  rut["rutinas · 46"]
  log["logros · 23"]
  pas["pasos · 39"]
  wid["widget · 7"]
  sal["salud · 10"]
  cue["cuerpo · 41"]
  nut["nutrición · 28"]
  aju["ajustes · 22"]
  cop["copias · 22"]
  i18n["i18n · 40"]
  tel["telemetría · 4"]
  tour["tour · 7"]

  ent ---|"9 / 15"| rut
  ent ---|"5 / 6"| log
  ent ---|"15 / 8"| cue
  ent ---|"40 / 3"| aju
  ent -->|20| i18n
  ent -->|3| tel
  rut ---|"15 / 2"| i18n
  rut -->|4| cue
  rut -->|2| aju
  rut -->|1| tel
  log -->|1| nut
  log -->|1| tour
  pas ---|"4 / 2"| sal
  pas -->|3| log
  pas -->|3| rut
  pas -->|4| aju
  pas -->|2| i18n
  pas -->|2| tel
  pas -->|1| ent
  wid -->|1| pas
  cue ---|"13 / 2"| aju
  cue -->|4| i18n
  cue -->|3| tel
  cue -->|2| log
  nut -->|2| cue
  nut -->|1| pas
  nut -->|1| aju
  nut -->|6| i18n
  aju ---|"2 / 4"| cop
  aju ---|"3 / 2"| tel
  aju ---|"1 / 1"| tour
  aju -->|1| wid
  aju -->|2| sal
  cop -->|6| ent
  cop -->|4| log
  cop -->|3| rut
  cop -->|1| nut
  cop -->|1| wid
  cop -->|2| tel
  i18n ---|"1 / 2"| tour
```

---

## 4. Estado global

### 4.1 Stores Zustand (6)

| Store | Persistencia | Importadores (únicos) | Nota |
|---|---|---:|---|
| `src/store/activeWorkoutStore.ts` (+ 6 slices en `src/store/activeWorkout/`) | `persist` custom + `debouncedPersistStorage` (`src/store/activeWorkout/persistence.ts:3-4`, clave `gymLab-activeWorkout` en `src/store/activeWorkout/persistence.ts:7`) | **21** (23 aristas) | 12 componentes (sesión, home, rutinas, ajustes, ui), 6 hooks (`useActiveSession`, `useCatalogAdd`, `useFinishWorkout`, `useRestAlert`, `useSessionPreload`, `useStartSession`), 2 páginas (`EntrenarPage`, `RutinaDetailPage`), `src/app/resetStores.ts`. El store llama `track()` y `playBoxingBellSound()` en acciones (`src/store/activeWorkoutStore.ts:6`/`:7`; `src/store/activeWorkout/sessionActions.ts:3`). |
| `src/store/equipmentStore.ts` | `persist` `gymlab-equipment` (`:33`) | 6 | onboarding, filtros, planificador |
| `src/store/goalStore.ts` | `persist` `gymlab-goals` | 2 (`ObjetivosPage`, `resetStores`) | |
| `src/store/plannerStore.ts` | `persist` clave `domain/storageKeys` (`:10`) | 2 (`PlanificadorPage`, `resetStores`) | |
| `src/store/routineDraftStore.ts` | `persist` clave `domain/storageKeys` (`:8`) | 2 (`useRoutineDraft`, `resetStores`) | |
| `src/store/tourStore.ts` | efímero | 5 | `TourHost`/`SectionTipHost`/`TourOverlay`/`AchievementsHost`/`HelpSection` |

### 4.2 Estado mutable de módulo y singletons

47 declaraciones de nivel de módulo detectadas; **excluyendo constantes contenedoras de dominio (Set/Map de solo lectura) y Map/Set vacíos constantes, quedan ≈26 de runtime**:

| Módulo (`path:line`) | Estado | Consumidores / nota |
|---|---|---|
| `src/data/healthSyncController.ts:34-40` | `status`, `inFlight`, `inFlightMode`, `listeners` | singleton + event bus manual (`subscribeHealthSync` `:48-55`); consumido por `src/components/layout/AppShell.tsx:39`, `src/components/settings/PermissionsSection.tsx:12`/`:45`, `src/components/steps/HealthSyncBanner.tsx:7`, `src/hooks/useHealthSync.ts:11-14`/`:86`, `src/hooks/useHealthSyncHost.ts:9` |
| `src/data/stepsSync.ts:30-32` | cachés de sesión `sessionAvailable/sessionPermission/sessionStrideLengthCm` | invalidada desde `src/hooks/useHealthSyncHost.ts:38` (host UI → data) |
| `src/lib/telemetry.ts:33-42` | `enabled`, `gateSettled`, `pendingEvents`, `posthogClient`, `sentryLoaded` | 17 importadores; gate fijado desde `src/components/layout/AppShell.tsx:63` |
| `src/lib/logger.ts:24` | `cachedState` (localStorage) | global |
| `src/lib/backHandlers.ts:8` | pila `handlers` | `useHardwareBack`, `src/hooks/useActiveSession.ts:139`, `useOverlayBack`, `useCloseOnEscape`, `useOverlayDismiss` |
| `src/lib/scrollMemory.ts:5` | `Map positions` | `useScrollRestoration`, `useElementScrollMemory` |
| `src/lib/feedback.ts:5` | `audioCtx` | sonidos de sesión |
| `src/lib/haptics.ts:65` | backend inyectado | tests/plataforma |
| `src/lib/suppressLinkLongPress.ts:7` | `initialized` | `src/main.tsx:29` |
| `src/components/body/MuscleDummy.tsx:22-23` | `CACHE`/`PENDING` del SVG corporal | render |
| `src/data/healthBridge.ts:77`, `src/data/healthBackgroundBridge.ts:17`, `src/data/liveStepsBridge.ts:60` | plugin perezoso | 3 bridges |
| `src/data/activeAccount.ts:45` | `bootAccount` | arranque |
| `src/data/repositories/dexie/supplementRepo.ts:20` | `seedPromise` | idempotencia de siembra |
| `src/store/activeWorkout/helpers.ts:5` | `let setCounter` | contador de IDs de serie |
| `src/app/seeding.tsx` / `src/app/seedingStore.ts` | store de arranque con `listeners` (`src/app/seedingStore.ts:51`) | `useSeedingStatus` en shell/DataSection |
| `src/components/layout/DeferredMount.tsx:41-69` | gate con `listeners` | `useSyncExternalStore` `:82` |

### 4.3 Event emitters y suscripciones externas

- `healthSyncController` (`listeners` `Set`): 3 suscriptores React (`useSyncExternalStore` en `src/hooks/useHealthSync.ts:86` y `src/components/settings/PermissionsSection.tsx:45`; `AppShell`/`useHealthSyncHost` usan el servicio directo).
- `DeferredMount` gate con `useSyncExternalStore` (`src/components/layout/DeferredMount.tsx:82`).
- `seedingStore` listeners (`src/app/seedingStore.ts:51-56`) vía `src/app/seeding.tsx`.
- Listeners DOM/plataforma: 42 sitios `addEventListener` en 26 archivos; los más sensibles son `appStateChange` duplicado en `src/hooks/useHealthSyncHost.ts:36` y `src/hooks/useWidgetSyncHost.ts:32`, `appUrlOpen`/`getLaunchUrl` en `src/hooks/useWidgetDeepLinks.ts:23-26`, `beforeunload` en `src/hooks/useActiveSession.ts:118` y `src/lib/debouncedPersistStorage.ts:62`, `visibilitychange` en `src/hooks/useNotifications.ts:57`, `src/hooks/useHealthSync.ts:69` y `src/lib/debouncedPersistStorage.ts:63`.
- Timers: `setInterval` de 60 s en `src/hooks/useNotifications.ts:189`, 1 s en `src/hooks/useElapsedClock.ts:13`/`src/hooks/useCardioTracking.ts:173`/`src/components/timer/WorkoutTimer.tsx:71`, 3 s (setTimeout encadenado) en `src/hooks/useHealthSync.ts:42`; poll de tour `src/components/tour/useTourAnchor.ts:137`.

### 4.4 `window` / `localStorage` / `sessionStorage`

- **Storage:** 22 accesos en 8 archivos: `src/lib/logger.ts:17`, `:28-29`; `src/lib/debouncedPersistStorage.ts:26`, `:34`, `:44`, `:56` (persist de stores); `src/lib/photoCapture.ts:88`, `:91`, `:95`; `src/hooks/useTheme.ts:15`, `:17`, `:24`, `:46`, `:54` (doble persistencia con `meta`); `src/components/calculators/catalog.ts:41`, `:53` (recientes desde un componente); `src/data/factoryReset.ts:85`, `:88`; `src/main.tsx:20-21` (`gymLab-preloadReload`); `src/store/equipmentStore.ts:1` (comentario/persist).
- **`window.*`:** 59 usos en 31 archivos; concentrados en `hooks` (timers, listeners, `matchMedia`, `history`), `src/lib/animations.ts:15`, `src/lib/haptics.ts:99`, `src/lib/photoCapture.ts:64-70`, y en UI: `src/components/settings/DataSection.tsx:94` (`window.location.reload()` a los 1200 ms), `src/components/layout/AppErrorBoundary.tsx:38`, `src/pages/EjerciciosPage.tsx:277`, `src/pages/EstadisticasPage.tsx:105`, `src/components/tour/useTourAnchor.ts:152-153`.
- **`document`/DOM:** `useTheme` toca `document.documentElement`/`meta[name=theme-color]` (`src/hooks/useTheme.ts:30-32`); `DataSection` usa ids del DOM (`backup-file-input`, `import-csv-input`, U08 de 04).

---

## 5. Coste de runtime medido estáticamente

> Todo lo de esta sección es **estático** (cierre de imports y chunks de `dist/` ya compilado). Los conteos por pantalla son **cota superior**: incluyen componentes importados que pueden montarse condicionalmente. No se ejecutó la app ni profiling.

### 5.1 Live queries por pantalla (cierre estático de imports)

Total en `src`: **46 ocurrencias de `useLiveQuery(`** en 43 archivos (todas en `hooks/`, 0 en `components/pages/store/app`) más `useLiveList`/`useLiveListState` (wrapper en `src/hooks/useLiveList.ts:14`). Hooks con más primitivas: `useAchievementsData` 15, `useRoutines` 10, `useExerciseDetail` 4, `useWidgetSyncHost` 3, `useWorkouts` 3, `useSessionPhotoData` 3.

| Pantalla (orden por total) | Live queries del cierre | Desglose destacado |
|---|---:|---|
| `src/pages/SesionPage.tsx` | **47** | `useSettings` 10, `useSessionPhotoData` 6, `useWorkouts` 6, `useExerciseCatalog` 5, `useActiveProgram` 4, `useSessionVerdicts` 2, `useSessionJournal` 2, `useRecentLoadHistory` 2, `usePRs` 2, `useExerciseFavorites` 2, `useWorkoutNote` 2, `useMetaIdFavorites` 1, `useBodyWeight` 1, `useExerciseNote` 1, `useStreak` 1 |
| `src/pages/EntrenamientoPage.tsx` | **37** | `useSettings` 9, `useExerciseCatalog` 4, `useActiveProgram` 4, `useWorkouts` 4, `useSessionPhotoData` 3, `useSessionVerdicts` 2, `useRecentLoadHistory` 2, `useExerciseFavorites` 2, `usePRs` 1, `useStreak` 1, `useExerciseNote` 1, `useWorkoutNote` 1, `useBodyWeight` 1, `useSessionJournal` 1, `useMetaIdFavorites` 1 |
| `src/pages/EjercicioDetailPage.tsx` | 18 | `useExerciseDetail` 4, `useSettings` 4, `useExerciseFavorites` 2, `useRecentLoadHistory` 2, `useRoutines` 2, `useExerciseCatalog` 1, `useExerciseNote` 1, `useMetaIdFavorites` 1, `usePRs` 1 |
| `src/pages/EntrenarPage.tsx` | 16 | `useActiveProgram` 2, `useRoutines` 2, `useSettings` 2, `useWorkouts` 1, `useWorkoutSets` 1, `useExerciseCatalog` 1, `useBodyWeight` 1, `usePRs` 1, `useSessionJournal` 1, `useRecoveryScore` 1, `useTodayStepEntry` 1, `useExerciseFavorites` 1, `useMetaIdFavorites` 1 |
| `src/pages/RutinaDetailPage.tsx` | 16 | `useRoutines` 5, `useActiveProgram` 4, `useLastWorkout` 2, `useMetaIdFavorites` 2, `useExerciseCatalog` 1, `useExerciseFavorites` 1, `useSettings` 1 |
| `src/pages/AjustesPage.tsx` | 10 | `useSettings` 9, `useExerciseCatalog` 1 |
| `src/pages/PerfilPage.tsx` | 10 | `useActiveProgram` 2, `useMetaValue` 2, `useAvatar` 1, `useBodyProfile` 1, `useExerciseCatalog` 1, `useProfileName` 1, `useSettings` 1, `useWorkoutSets` 1 |
| `src/pages/EjerciciosPage.tsx` | 7 | `useRoutines` 2, `useSettings` 2, `useExerciseCatalog` 1, `useExerciseFavorites` 1, `useMetaIdFavorites` 1 |
| `src/pages/GrasaCorporalPage.tsx` | 6 | `useMetaValue` 4, `useBodyProfile` 1, `useSkinfolds` 1 |
| `src/pages/CalendarioPage.tsx` | 5 | `useActiveProgram` 2, `useSettings` 1, `useWorkoutSets` 1, `useWorkouts` 1 |
| `src/pages/MasPage.tsx` | 5 | `useActiveProgram` 2, `useAvatar` 1, `usePeriodization` 1, `useProfileName` 1 |
| `src/pages/ObjetivosPage.tsx` | 5 | `useExerciseCatalog` 2, `useExerciseFavorites` 1, `useMetaIdFavorites` 1, `useSettings` 1 |
| `src/pages/PerfilHistorialPage.tsx` | 5 | `useBodyWeight` 1, `useExerciseCatalog` 1, `useRoutines` 1, `useSettings` 1, `useWorkoutSets` 1 |
| `src/pages/RutinaBuilderPage.tsx` | 5 | `useExerciseCatalog` 2, `useExerciseFavorites` 1, `useMetaIdFavorites` 1, `useRoutines` 1 |
| `src/pages/RutinasPage.tsx` | 5 | `useActiveProgram` 2, `useMetaIdFavorites` 1, `useRoutineExerciseCounts` 1, `useRoutines` 1 |
| `src/pages/StepsPage.tsx` (sin contar contexto) | 1 | `useStepData` 1 (`stepRepo.getGoal()`, `src/hooks/useStepData.ts:20`); el `stepDays` viene del contexto; además `useTodayHourlySteps` corre un intervalo de 60 s (`src/hooks/useTodayHourlySteps.ts:45`, `REFRESH_MS` en `:13`) que no es live query |

**Full-table scans** (cada uno es una live query que re-emite ante cualquier escritura de la tabla):

| Hook / archivo | Query | Uso |
|---|---|---|
| `src/hooks/useAchievementsData.tsx:91`, `:105`, `:126`, `:127`, `:128`, `:150` | `getAll()` de workouts, completed sets, steps, meals, bodyWeights, guides | root, siempre montado |
| `src/hooks/useWorkouts.ts:8`, `:14`, `:18` | `workoutRepo.getAll()` y por id | home, sesión, calendario, verdicts |
| `src/hooks/useWorkoutSets.ts:7`, `:14` | `workoutSetRepo.getAll()` / by ids | home, calendario, historial |
| `src/hooks/useSessionVerdicts.ts:50-51` | `workoutRepo.getAll()` **y** `workoutSetRepo.getAll()` | resumen de sesión |
| `src/hooks/useExerciseCatalog.ts:34` | `exerciseRepo.getAll()` | 21 importadores, 5 sitios en sesión |
| `src/hooks/useRoutines.ts:39`, `:45`, `:51`, `:57` | `routineRepo.getAll()` / ids / slugs / días | 16 en `RutinaDetailPage` |
| `src/hooks/usePRs.ts:15` | `prRepo.getAll()` | duplica lo que el provider ya tiene (`prs`) |
| `src/hooks/useStreak.ts:10` | `workoutRepo.getAll()` | duplica (`streak` del provider) |
| `src/hooks/useLastWorkout.ts:8`, `:18` | `workoutRepo.getAll()` + sets | rutinas |
| `src/hooks/useSessionPhotoData.ts:28`, `:48` | exercises por ids + PRs en ventana | sesión |
| `src/hooks/useProgressPhotos.ts:12` | `progressPhotoRepo.getAll()` (data URLs) | solo rutas de fotos (correcto, PH-1) |

### 5.2 Providers y hosts montados en raíz (siempre suscritos)

| Montaje | Suscripciones live | Evidencia |
|---|---:|---|
| `AchievementsDataProvider` | **15** | `src/components/layout/AppShell.tsx:91`; queries en `src/hooks/useAchievementsData.tsx:91-150` |
| `useWidgetSyncHost` (dentro de `DataHosts`) | 3 | `src/hooks/useWidgetSyncHost.ts:14-17` |
| `useHealthSyncHost` → `useOnboardingStatus` | 2 | `src/hooks/useHealthSyncHost.ts:23`; `src/hooks/useOnboardingStatus.ts:10`, `:14` |
| `useSettings` en `AppShell`, `useNotificationScheduling` y `SectionTipHost` | 3 | `src/components/layout/AppShell.tsx:50`; `src/hooks/useNotifications.ts:112`; `src/components/tour/SectionTipHost.tsx:6` |
| `useTourMeta` en `TourHost` y `SectionTipHost` | 2 | `src/components/tour/TourHost.tsx:3`; `src/components/tour/SectionTipHost.tsx:5`; `src/hooks/useTourMeta.ts:33` |
| **Total raíz tras `ready`** | **25** | cierre estático de `AppShell` (sin contar la página) |

> `AchievementsHost` (lazy, `src/components/layout/AppShell.tsx:98`) no abre queries propias, pero consume el contexto y recalcula digests (`src/hooks/useAchievements.ts:86`). `Onboarding` (lazy) y `usePhotoRestore` (`src/App.tsx:12`) no abren queries root.

### 5.3 Bundle y carga inicial (lectura de `dist/` existente)

`dist/index.html` precarga **22 chunks JS + 1 CSS**: **644,8 KB de JS** de entrada, independientemente de la ruta:

| Chunk de entrada | KB | Contenido |
|---|---:|---|
| `vendor-react-*.js` | 214,4 | React/ReactDOM |
| `i18n-*.js` | 120,6 | locales ES (esquema) |
| `vendor-dexie-*.js` | 94,2 | Dexie |
| `i18next-*.js` | 42,1 | i18next |
| `vendor-router-*.js` | 39,7 | react-router |
| `repositories-*.js` | 36,4 | **barrel de 26 repos (≥17 tablas)** |
| `vendor-icons-*.js` | 28,0 | lucide |
| `nutrition-*.js` | 19,4 | catálogo estático de alimentos (seed foods) |
| `achievements-*.js` | 18,8 | dominio logros |
| `dist-*.js`, `telemetry-*.js`, `useSettings-*.js`, `workouts-*.js`, `streak-*.js`, `catalog-*.js`, `onboarding-*.js`, etc. | ≤ 8 c/u | módulos compartidos del shell |
| `index-*.js` (entrada) | 90,7 | entrada + AppShell/router |
| resto (runtime, logger, i18next helpers, etc.) | ≤ 6 c/u | |

Chunks grandes **no** precargados en entrada (lazy/bajo demanda):

| Chunk | KB | Cuándo se carga |
|---|---:|---|
| `esm-Dy5b77-Y.js` | 438,6 | Sentry, solo si hay consentimiento + DSN (`src/lib/telemetry.ts:30-31`, `:95`) |
| `useThemeColors-B5wjHT-a.js` | **349,1** | contiene **recharts**; lo importan 12 chunks (charts de stats, `StepsPage`, `PesoCorporalPage`, `CuerpoTab`, `EntrenoTab`, `FuerzaTab`, `useBodyMeasurements`, `useSkinfolds`…). Cualquier pantalla con un gráfico lo arrastra |
| `module-C64nErWC.js` | 299,2 | PostHog + Sentry (telemetría consentida, `src/lib/telemetry.ts:86`) |
| `exercisesExtra-DxP-huHb.js` | 276,7 | seed extra de ejercicios (catálogo/reseeder) |
| `en-CKhlaTO7.js` | **217,3** | locale EN, lazy (`src/i18n/index.ts:26`) pero **idioma por defecto** (`src/app/seedingStore.ts:74` aplica `stored.language ?? 'en'`): en instalación nueva se descarga al arrancar |
| `en-C4ANSylH.js` | 111,8 | guías/contenido EN |
| `reseeder-*.js` | 202,1 | reseed pesado; solo si el seed no está al día (`src/app/seedingStore.ts:84-88`) |
| `EntrenamientoPage-*.js` | 104,0 | página de sesión |
| `body-paths-*.js` | 91,1 | SVG corporal (`MuscleDummy`) |
| `AjustesPage-*.js` | 61,4 | Ajustes |
| `EntrenoTab-*.js` / `EntrenarPage-*.js` | 54,1 / 42,9 | tabs de stats / home |
| `StepsPage-*.js` | 30,8 | /pasos |

Cierres por ruta (suma de chunks alcanzados desde el chunk de la página menos la entrada):

| Ruta | Cierre | Extra sobre entrada | Chunks clave |
|---|---:|---:|---|
| `/` (`EntrenarPage`) | 1 099,6 KB | +454,8 KB | `en` 217,3, `animations` 35,5, `catalog` 17,4, `activeWorkoutStore`, `useRoutines`, `usePRs`, `useSessionJournal`, `useWorkoutSets`, `useWorkouts`, `useBodyWeight`, `useActiveProgram`, `useExerciseCatalog` |
| `/entrenamiento/active` (`EntrenamientoPage`) | 1 247,9 KB | +603,1 KB | `en` 217,3, `animations`, `esm` (Sentry lazy referenciado), `saveToGallery`, `plates`, `cardio`, `ExercisePicker`, `UndoToast`, `PlateCalculatorModal` |
| `/pasos` (`StepsPage`) | 1 198,6 KB | +553,8 KB | `useThemeColors`+recharts 349,1, `Bar`/`ReferenceLine`/`ChartSizing`/`CartesianScaleHelper`, `AchievementMedal` |
| `/ajustes` (`AjustesPage`) | 866,9 KB | +222,1 KB | `equipmentStore`, `goalStore`, `plannerStore`, `routineDraftStore`, `exerciseMuscles` (39,4), `contact`, `plates` |
| `/estadisticas` (`EstadisticasPage`) | 787,2 KB | +142,4 KB | `animations`, `StatsRangeContext`, `ChartCardVariant`, `ChartSizing`; las tabs con gráficos (`EntrenoTab`, `CuerpoTab`, `FuerzaTab`, `PeriodizationSection`) son lazy (`src/pages/EstadisticasPage.tsx:22-31`) y suman recharts al navegar a cada tab |
| `/cuerpo` (`CuerpoPage`) | 1 044,7 KB | +399,9 KB | `en`, `MuscleDummy`+`bodyProgress`, `muscleLabels`, `useExerciseCatalog`, `useMetaValue` |
| `/logros` (`AchievementsRoute`) | 768,7 KB | +123,9 KB | `AchievementMedal`, `BottomSheet`, `FilterChips`, `Achievement*` |

Lectura: el `en` (217 KB) y `useThemeColors`/recharts (349 KB) dominan el extra de casi todas las rutas; el barrel de repositorios y `nutrition`/`achievements` de dominio están en la entrada porque `useSettings` y `useAchievementsData` los alcanzan desde el shell. Los SDK de telemetría están correctamente fuera de la entrada (imports dinámicos en `src/lib/telemetry.ts:30-31`, `:86`).

---

## 6. Hotspots y propuestas

Convención: **S** ≤ 1 día, **M** 2–4 días, **L** > 4 días. «Tests que protegen» = tests existentes que hay que mantener/actualizar; «Tests nuevos» = cobertura mínima a añadir. Prioridad final en §8.

### H1 · Contexto único de logros ancho y con identidad cambiante (C1/A-1) — **media-alta**

- **Evidencia:** `src/hooks/useAchievementsData.tsx:61-86` (22 campos), `:91-150` (15 live queries), `:231-235` (`stats`/`progress` nuevos en cada cambio), `:239-252` (`cycleProgress`), `:254-278` (`value` con 22 deps). Consumidores y campos: tabla §2.4. El provider se monta para todas las rutas en `src/components/layout/AppShell.tsx:91`; 13 consumidores directos + 2 indirectos.
- **Escenario de fallo/coste:** (1) un tick de salud o un alta de comida/peso re-renderiza `StepsPage`, `EntrenarPage`, `PerfilPage`, `CuerpoPage`, `PesoCorporalPage`, `ObjetivosPage`, `PeriodizationSection`, `EntrenoTab` según lo montado, y recalcula `progressForAll` (36 logros, `src/domain/achievements.ts:69`) + `cycleProgressForAll` (`src/domain/achievementClaims.ts:611`) + 7 digests en `src/hooks/useAchievements.ts:86`; (2) el pipeline de escritura de claims (`ensureAchievementClaimsBootstrapped` `:186-195`, `useAchievements` `:115-213`) corre por montaje de UI; (3) cualquier refactor de una feature obliga a conocer el contexto global.
- **Propuesta (forma objetivo):** mantener **un** fan-out de queries y partirlo en contextos/selectores por familia (`ReadProvider`, `TrainingStatsContext`, `StepsContext`, `BodyContext`, ver §2.4) + `data/achievements/claimsWriter.ts` como servicio con `evaluate(snapshot)` y disparo explícito por evento/efecto del servicio (no en `AchievementsHost`). `useAchievementsData` queda como fachada de compatibilidad que devuelve la unión (deprecada) durante la migración.
- **Pasos (commits pequeños):**
  1. Extraer `StepsContext` (`stepDays`) y `BodyContext` (`bodyWeights`, `photoCount`, `meals`, `exerciseCategories`, `exerciseMuscles`, `guideCount`) del provider actual sin cambiar consumidores: `useAchievementsData()` compone los 4 providers (tests intactos salvo imports internos).
  2. Migrar consumidores de un solo campo: `EntrenarPage` → `useStepDays()`; `PesoCorporalPage`/`ProgressPhotosCompareRoute` → `useBodyWeights()`; `StepsPage` → `useStepDays()` + `useSavedIds()`; `PeriodizationSection`/`EntrenoTab`/`ObjetivosPage` → `useCompletedSets()`.
  3. Separar `TrainingStatsContext` (`workouts`, `prs`, `bestPrs`, `completedSets`, `streak`, `stats`) y `ReadProvider` (`savedIds`, `counts`, `collectibles`, `progress`, `cycleProgress`); `progress` solo se recalcula cuando cambian las medidas/claims, no con `stepDays`/`meals`/`bodyWeights` (mover el memo al `ReadProvider` o derivarlo con deps por medida).
  4. Mover `useAchievements` (escritura) a `data/achievements/claimsWriter.ts` + un `useClaimsWriter` mínimo; `AchievementsHost` solo consume anuncios.
  5. Congelar el contrato con un test de fuente que prohíba campos cruzados entre contextos y mida que `StepContext` no depende de `workouts`.
- **Tests que protegen:** `tests/integracion/achievementsDataSource.test.ts` (scan único, debounce 600 ms, provider deriva de claims), `tests/integracion/singleDataLayerConsumers.test.ts` (consumidores leen del proveedor; `DataHosts` dentro del provider), `tests/integracion/memoizationAndBulkDataInvariants.test.ts` (P2 core/steps, firma memoizada de `useAchievements`), `tests/integracion/homeDataSharing.test.ts`, `tests/unit/hooks/logros/useAchievementsWiring.test.tsx`, `tests/e2e/logros/*`.
- **Tests nuevos:** test de fuente que fije que `StepsContext` solo depende de `stepDays` y que `completedSets`-consumers no se suscriben a pasos; test de render (jsdom + fake-indexeddb) que escriba una comida y compruebe que `EntrenarPage`/`ObjetivosPage` no re-renderizan; test de que un claim se escribe sin montar `AchievementsHost` (servicio).
- **Esfuerzo:** M. **Riesgo:** medio-alto (romper el orden de evaluación de claims o duplicar scans; mitigado por los tests de integración y e2e de logros). **Beneficio:** elimina re-renders cruzados y derivaciones innecesarias en todas las rutas; deja la escritura de logros fuera de la UI.

### H2 · Cadena de hosts globales health→steps→widget/logros/notificaciones/i18n (F1/A-4) — **media**

- **Evidencia:** traza completa en §2.7 (`src/components/layout/AppShell.tsx:37-42`, `:91`, `:104-106`; `src/hooks/useHealthSyncHost.ts:21-45`; `src/hooks/useWidgetSyncHost.ts:13-47`; `src/hooks/useLiveStepsLanguage.ts:7-12`; `src/hooks/useWidgetDeepLinks.ts:8-33`; `src/data/healthSyncController.ts:34-40`, `:60-88`, `:126`; `src/data/stepsSync.ts:30-32`, `:106`, `:114`). `useWidgetSyncHost` lee `stepRepo` directo (`:14-17`) y `useStepData` también (`src/hooks/useStepData.ts:20`, `:38`, `:41`); 4 sitios distintos leen `stepRepo.getByDate(hoy)`/`getGoal` (`src/hooks/useWidgetSyncHost.ts:14-15`, `src/hooks/useTodayStepEntry.ts:11`, `src/hooks/useRecoveryScore.ts:22`, `src/hooks/useStepData.ts:20`).
- **Escenario de fallo/coste:** cambiar el contrato de `dailySteps` o del sync exige tocar 5-6 archivos en 3 capas; el polling de 3 s de `/pasos` atraviesa el singleton `healthSyncController` y termina en el contexto global de logros + widget; un fallo del plugin o un `appStateChange` duplicado puede disparar dos refrescos (hay guard `inFlight` en `src/data/healthSyncController.ts:59-60`, pero los listeners viven en dos hosts separados).
- **Propuesta:** un `stepsService` (store Zustand o servicio con estado encapsulado + selectores) como única vía de `dailySteps`/meta de pasos: expone `today`, `goal`, `strideCm`, `stepDays`, acciones `record`, `setGoal`, `syncFromHealth`, `resetSessionCaches`; `useWidgetSyncHost` consume un selector del servicio; `healthSyncController` pasa a adaptador de `healthBridge`+`stepsService` inyectados (sin `inFlight`/`status` de módulo); `AppShell` monta un solo `StepsHost` (o el store se hidrata al boot) y `useLiveStepsLanguage`/`useWidgetDeepLinks` siguen como adaptadores de plataforma (T2).
- **Pasos:**
  1. Crear `app/services/stepsService.ts` (o `data/steps/service.ts`) que encapsule las 4 queries de `stepRepo` hoy repetidas; exponer `useStepsToday()`, `useStepsGoal()`, `useStepsStride()`; migrar `useWidgetSyncHost`, `useTodayStepEntry`, `useRecoveryScore`.
  2. Mover la invalidación de cachés de sesión (`resetHealthSyncSessionCaches`) al servicio y quitar el import de `healthSyncHost` → `stepsSync` (`src/hooks/useHealthSyncHost.ts:12`).
  3. Convertir `healthSyncController` en store/servicio inyectable (`createHealthSync(deps)`), manteniendo `subscribeHealthSync/getHealthSyncStatus` como adaptadores para no romper consumidores; retirar los `let` globales (`src/data/healthSyncController.ts:34-40`).
  4. Reducir `DataHosts` a `useHealthSyncHost`, `useWidgetSyncHost`, `useNotificationScheduling` consumiendo el servicio; `useLiveStepsLanguage` a `platform/i18nBridge`.
  5. Test de contrato: un solo `bulkUpsert` por sync y un solo push al widget por cambio de paso.
- **Tests que protegen:** `tests/unit/data/pasos/stepsSync.test.ts`, `tests/unit/data/pasos/healthSyncController.test.ts`, `tests/unit/hooks/pasos/useHealthSync.test.ts`, `tests/unit/hooks/pasos/useHealthSyncHost.test.ts`, `tests/unit/hooks/widget/useWidgetHosts.test.tsx`, `tests/unit/hooks/widget/useLiveStepsLanguage.test.tsx`, `tests/integracion/notificationsWiring.test.ts`, `tests/integracion/singleDataLayerConsumers.test.ts` (N1: `DataHosts` dentro del provider), `tests/e2e/pasos/test_steps_dashboard.py`.
- **Tests nuevos:** test de servicio que verifique que escribir `dailySteps` actualiza un solo estado y notifica a widget/logros; test de doble `appStateChange` que solo dispara un sync/push; test de `stepsService` con dobles de `HealthBridge`/`StepRepository` sin estado de módulo.
- **Esfuerzo:** M. **Riesgo:** medio (secuencia de sync, permisos y foreground; coordinar con T2/07b por la frontera nativa). **Beneficio:** una sola fuente de pasos, sin singletons de módulo; hosts del shell reducidos a providers.

### H3 · `useSettings` sin provider: 45 sitios, hasta 10 live queries por pantalla y RMW sin sincronizar (C3/A-2) — **media**

- **Evidencia:** §2.3. `src/hooks/useSettings.ts:13-36`; sitios: `src/components/layout/AppShell.tsx:50`, `src/hooks/useNotifications.ts:112`, `src/components/tour/SectionTipHost.tsx:6`, `src/hooks/useActiveSession.ts:11`, `src/components/workout/RestTimer.tsx:10`, `src/hooks/useSessionPreload.ts:3`, `src/components/settings/AppearanceSection.tsx:6` … (lista completa en el script de la matriz). `update` en `:27-33`.
- **Escenario de fallo/coste:** (1) escalar a una pantalla con 10 consumidores = 10 observables Dexie sobre la misma fila; cada actualización de ajustes notifica 10 veces y re-renderiza 10 componentes; (2) carrera de actualización: `useTelemetryConsent` (`src/hooks/useTelemetryConsent.ts:4`) y una sección pueden escribir a la vez y perder un campo; (3) cualquier componente que use un booleano de `settings` depende del objeto `settings` completo (el hook devuelve todo, sin selectores).
- **Propuesta:** `SettingsProvider`/store de aplicación cargado una vez (o `useSettings` respaldado por un store Zustand hidratado con `metaRepo.getJson` en `AppProviders`), con selectores `useSetting(key)` y acción `updateSettings(patch)` que haga merge funcional contra el último estado publicado (no contra el snapshot del render). `useSettings` queda como fachada de compatibilidad (misma firma) para migrar consumidores uno a uno.
- **Pasos:**
  1. Crear `app/services/settingsStore.ts` (store + `hydrate()` + `update(patch)` con merge sobre estado actual + `track`) y montar la hidratación en `src/app/providers.tsx:11`.
  2. Migrar `useSettings` a leer del store (misma API) y añadir `useSetting(key)`; `update` deja de usar el `settings` del render (`src/hooks/useSettings.ts:29`).
  3. Migrar consumidores de un solo campo (p. ej. `useSettings().settings.units` → `useSetting('units')`) en lotes por feature; empezar por `AjustesPage` (9 sitios) y `SesionPage` (10).
  4. Mover `useWakeLock` a `hooks/useWakeLock.ts` (U13 de 04) y `useTheme` a escribir por `settingsStore` (una sola persistencia; `localStorage` como caché de primer paint, decisión de producto).
  5. Test de fuente: `useSettings(` en consumidores prohibido (debe ser `useSetting`) con techo decreciente.
- **Tests que protegen:** `tests/unit/domain/ajustes/settings.test.ts`, `tests/unit/data/ajustes/appSettings.test.ts`, `tests/unit/pantallas/ajustes/*`, `tests/unit/hooks/notificaciones/useNotifications.test.ts`, `tests/integracion/notificationsWiring.test.ts`, `tests/e2e/ajustes/test_settings_legal_theme.py`.
- **Tests nuevos:** test de store (dos `update` concurrentes conservan ambos campos; `track` se llama una vez); test de render que cuente renders de dos consumidores al cambiar un campo ajeno; test de que `useTheme` no escribe doble fuente.
- **Esfuerzo:** S–M. **Riesgo:** medio-bajo (cambio de timing de carga: `loaded` sigue siendo necesario para telemetría/idioma). **Beneficio:** −~40 suscripciones potenciales, elimina la carrera de escritura y prepara selectores por setting.

### H4 · Catálogo de ejercicios y tablas completas re-consultadas por pantalla (A-3) — **media**

- **Evidencia:** §5.1. `src/hooks/useExerciseCatalog.ts:34` (21 importadores; 5 sitios en `SesionPage`, 4 en `EntrenamientoPage`, 2 en `ObjetivosPage`/`RutinaBuilderPage`); full-table scans `src/hooks/useWorkouts.ts:8`, `src/hooks/useWorkoutSets.ts:7`, `src/hooks/useSessionVerdicts.ts:50-51`, `src/hooks/usePRs.ts:15`, `src/hooks/useStreak.ts:10`, `src/hooks/useLastWorkout.ts:8`, `src/hooks/useSessionPhotoData.ts:28`, `:48`.
- **Escenario de fallo/coste:** cada componente que llama `useExerciseCatalog()` crea su propio `useLiveQuery(() => exerciseRepo.getAll())`; en la sesión conviven 5, y cada escritura de la tabla `exercises` (p. ej. reseed) re-renderiza a todos; `useSessionVerdicts` materializa **toda** la tabla de series (`getAll`) en el resumen, duplicando `useAchievementsData` (`getCompleted`) y `useWorkoutSets`; `usePRs` y `useStreak` releen lo que el provider ya carga.
- **Propuesta:** `ExerciseCatalogProvider` (o store de aplicación con una única live query) que exponga `useCatalog()`/`useExerciseById(id)`; hooks derivados que reciban listas ya cargadas del provider (`useCompletedSets()`/`useWorkouts()` de H1) en vez de re-consultar; `useSessionVerdicts` acepta `workouts`/`sets` por parámetro o usa queries indexadas por `workoutId` en lugar de `getAll()`.
- **Pasos:**
  1. Añadir `useExerciseCatalog` respaldado por un `ExerciseCatalogProvider` montado en `AppShell` (1 query en lugar de N); mantener firma `{ exercises, loading }`.
  2. Migrar los 5 sitios de sesión y los de `AjustesPage`, `ObjetivosPage`, `RutinaBuilderPage`; medir con test de fuente que `useExerciseCatalog(` aparece una vez por archivo de pantalla como máximo (o solo vía provider).
  3. Reemplazar `usePRs`/`useStreak`/`useWorkouts` en consumidores que ya están dentro del provider por los selectores de H1 (reducir a un solo `getAll` de workouts/sets/PRs).
  4. `useSessionVerdicts`: recibir `workouts`/`sets` o leer por índice `workoutId` (`src/hooks/useSessionVerdicts.ts:50-51`).
  5. Guardrail: lista de hooks que pueden llamar `getAll()` (allowlist explícita) y techo de live queries por cierre de página.
- **Tests que protegen:** `tests/unit/hooks/ejercicios/useExerciseCatalog.test.ts`, `tests/unit/hooks/ejercicios/filterExercises*.test.ts`, `tests/unit/pantallas/entrenamiento/sessionVerdicts.test.tsx`, `tests/integracion/homeDataSharing.test.ts`, `tests/integracion/singleDataLayerConsumers.test.ts`, `tests/unit/pantallas/estadisticas/statsSetsSingleLayer.test.ts`.
- **Tests nuevos:** test de fuente que fije un único `exerciseRepo.getAll()` en `src/` (en el provider) y que `useSessionVerdicts` no use `getAll()`; test de que `useExerciseCatalog` no crea una query nueva por consumidor (render con dos consumidores y espía de `liveQuery`/repo).
- **Esfuerzo:** M. **Riesgo:** medio (caché de catálogo y actualización tras reseed; tests existentes del catálogo). **Beneficio:** reduce queries y re-renders por pantalla; sienta la base de H1/H2.

### H5 · Barrel global `data/repositories/index.ts` (A-7) — **media**

- **Evidencia:** §2.2 (`src/data/repositories/index.ts:3-28`; 64 importadores; chunk 36,4 KB en preload; ≥17 tablas presentes). Consumidores que devuelven repos a UI: `src/hooks/useSupplements.ts:14`, `src/hooks/useProgressPhotos.ts:17`, `src/pages/SupplementsRoute.tsx:9-11`, `src/pages/ProgressPhotosRoute.tsx:13`, `:16`.
- **Escenario de fallo/coste:** cambiar cualquier repo (firma de tabla/filtro) obliga a revisar 64 importadores sin saber qué feature lo usa; el bundle de entrada incluye repos que la ruta inicial no usa; y el patrón «importá lo que quieras del barrel» normaliza dependencias cruzadas (12 repos en `useAchievementsData`).
- **Propuesta:** fachadas por feature en `data/repositories/facades/` (`catalog.ts`: `exerciseRepo`, `guideRepo`, `paperRepo`, `exerciseNoteRepo`, `benchmarkRepo`; `routines.ts`: `routineRepo`, `workoutTemplateRepo`, `activeProgramRepo`, `periodizationRepo`; `workouts.ts`: `workoutRepo`, `workoutSetRepo`, `prRepo`, `sessionJournalRepo`; `body.ts`: `bodyWeightRepo`, `bodyMeasurementRepo`, `skinfoldRepo`, `progressPhotoRepo`; `nutrition.ts`: `mealRepo`, `foodRepo`, `supplementRepo`; `steps.ts`: `stepRepo`; `meta.ts`: `metaRepo`, `profileRepo`, `accountCohortRepo`; `achievements.ts`: `achievementClaimRepo`; `maintenance.ts`: `socialRepo`), o bien importar el repo concreto directamente desde `data/repositories/ports/*` (los `dexie/*` no se importan desde UI/hooks). Devolver acciones en `useSupplements`/`useProgressPhotos` (U07) en el mismo frente.
- **Pasos:**
  1. Crear las fachadas por feature re-exportando los repos concretos, sin tocar consumidores.
  2. Migrar `hooks/` por feature (`useSettings`/`useTheme` → `meta`; `useWorkouts`/`usePRs` → `workouts`; `useExerciseCatalog` → `catalog`; `NutritionRoute`/`useFoods` → `nutrition`; etc.).
  3. Migrar los 8 `data/*` y el `app` que usan el barrel; dejar `data/repositories/index.ts` como re-export temporal solo para tests o retirarlo.
  4. Añadir `useSupplementMutations`/`useProgressPhotoMutations` y quitar el repo del retorno de hooks (U07).
  5. Guardrail: `grep`/audit que impida nuevos imports a `data/repositories/index.ts` (techo 64→0).
- **Tests que protegen:** `tests/unit/data/**` (repos), `tests/unit/hooks/cuerpo/useProgressPhotos.test.tsx`, `tests/unit/pantallas/nutricion/*`, `tests/integracion/singleDataLayerConsumers.test.ts`.
- **Tests nuevos:** test de fuente que verifique que `components/`/`pages/` no importan `data/repositories` ni el barrel; test de que los hooks de mutación no exponen el repo.
- **Esfuerzo:** S–M. **Riesgo:** bajo (mecánico, typecheck real con `npm run build`). **Beneficio:** menos acoplamiento entre features y menos peso en el chunk de entrada; prepara el recorte de `repositories-*.js`.

### H6 · `domain/types.ts` como hub de contrato + ciclo `types↔catalog` + `AppLanguage` en onboarding (A-6) — **baja-media**

- **Evidencia:** §2.1 (`src/domain/types.ts:1-16`, `:22-525`; `src/domain/catalog.ts:7-18`, `:60-250`; `src/domain/onboarding.ts:30`; 123 importadores de `AppLanguage`; SCC C-1/C-2 en §1.4).
- **Escenario de fallo/coste:** tocar un tipo de nutrición abre un archivo de 525 L con 249 importadores; el ciclo `types→catalog` obliga a cargar `catalog.ts` (valores) para tipar; `AppLanguage` en `onboarding.ts` arrastra el módulo de onboarding (y sus constantes/presets) a 123 importadores que solo quieren un tipo; `src/domain/settings.ts:4 → src/lib/duration.ts` mantiene `domain→lib`.
- **Propuesta:** (a) `domain/vocabulary.ts` (o definir los tipos en `catalog.ts`) que contenga `MuscleGroup/Zone`, `Equipment`, `Objective`, `Level`, `ExerciseCategory` y los arrays/fuente única; (b) partir `domain/types.ts` en `domain/types/{exercise,routine,workout,body,nutrition,steps,knowledge,profile,social,achievements,journal}.ts` con barrel temporal `domain/types/index.ts`; (c) `contracts/language.ts` con `AppLanguage` (e `contracts/storage.ts`, `contracts/meta.ts` de D3/D4/D1); (d) `TimeFormat` en `domain/settings.ts` o `contracts` (rompe `domain→lib`).
- **Pasos:**
  1. Crear `domain/vocabulary.ts` moviendo los `typeof …[number]` y dejando `types.ts` re-exportando (rompe C-1 por dentro sin tocar importadores; test de `architecture-audit` cycles=0 sigue).
  2. Crear `domain/types/` por área y re-exportar desde `types.ts`; migrar importadores por feature en commits mecánicos; retirar el barrel.
  3. Crear `contracts/language.ts` con `AppLanguage`, re-exportar desde `domain/onboarding.ts` y actualizar `src/lib/intl.ts:2`; luego migrar los 123 imports (script codemod).
  4. Mover `TimeFormat` a `domain/settings.ts` (o `contracts`) y ajustar `src/domain/settings.ts:4`.
  5. Actualizar la métrica de fan-in del guardrail (techo decreciente por hub).
- **Tests que protegen:** typecheck real (`npm run build`), `tests/unit/domain/**` (settings, onboarding, i18n), `tests/integracion/domainAuditInvariants.test.ts`, `tests/unit/domain/i18n/*`.
- **Tests nuevos:** test de fuente que prohíba `domain/types.ts` importar valores de `catalog.ts` y que `AppLanguage` no viva en `onboarding.ts`; test de que `domain/**` no importa `lib/**`.
- **Esfuerzo:** S–M. **Riesgo:** bajo (todo tipo; el barrel temporal evita romper). **Beneficio:** rompe el único ciclo de valor del dominio y dos falsos hubs; reduce el coste de cambio de cada feature.

### H7 · Capas invertidas y bypass (A-5) — **media**

- **Evidencia:** §1.6 completa: `src/lib/telemetry.ts:10` (`lib→data`), `src/lib/logger.ts:3`/`src/lib/saveToGallery.ts:6`/`src/lib/intl.ts:2`/`src/lib/telemetry.ts:4` (`lib→domain`), `src/domain/settings.ts:4` (`domain→lib`), `src/i18n/catalog/routinesEn.ts:2-3` (`i18n→data`), `src/i18n/catalog/en.ts:15` (labels ES/EN en `domain`), UI→data en 10 archivos (`src/components/settings/DataSection.tsx:8-20`, `src/components/settings/PermissionsSection.tsx:12`/`:17`, `src/pages/CuerpoPage.tsx:20`, `src/pages/EjercicioDetailPage.tsx:14`, `src/pages/PlanificadorPage.tsx:16`, etc.), `src/hooks/useFactoryReset.ts:3 → src/app/resetStores.ts`, UI→app (`src/components/layout/AppShell.tsx:6`, `src/components/settings/DataSection.tsx:17`, `src/components/layout/SeedingGate.tsx:6`), y `@capacitor/*` en UI/hooks (§1.6, detalle de plataforma en 07b).
- **Escenario de fallo/coste:** `lib/telemetry` no se puede testear ni reutilizar sin `data/appSettings` y `domain/telemetry`; `lib/intl` depende de `domain/onboarding` (que a su vez importa `catalog` y `types`); cualquier cambio en `backup/restore/import` obliga a tocar componentes de Ajustes; el guardrail actual (`uiDb`, `uiRepoBypass`, `domain→…`) no detecta estas direcciones, por lo que crecen sin aviso.
- **Propuesta:** (a) `lib/telemetry` recibe un puerto `TelemetryConsentPort` (inyectado desde `app/` o `data/bridges`) en lugar de importar `appSettings`; (b) mover la política de logger a `contracts`/`lib` (o documentar la excepción: `lib/logger` usa `domain/logger` como política pura); `isSafePhotoUri` y `AppLanguage` a módulos neutros; (c) UI sin orquestadores: hooks de aplicación `useDataMaintenance()` (backup/restore/import/snapshot/reset), `useAppPermissions()`, `useExerciseMusclesMap()`; (d) `useFactoryReset` no importa `app/resetStores`: el reset de stores se invoca desde el composition root o vía `store/resetRegistry`; (e) `i18n` sin `data`: títulos EN de rutinas por `content/` o resolución por slug; labels ES/EN fuera de `domain/catalog.ts`.
- **Pasos:**
  1. Invertir telemetría con `setTelemetryConsentPort(port)` llamado desde `src/app/providers.tsx`/`src/components/layout/AppShell.tsx:63`; test con puerto falso.
  2. Mover `AppLanguage`/`TimeFormat` (H6) y `isSafePhotoUri` a `contracts/`/`domain/safeAssetUrl` sin `lib` (o `lib` acepta un tipo local); resolver `lib/logger` con decisión explícita.
  3. Extraer `useDataMaintenance` y migrar `DataSection`/`ResetInfoSheet`/`PreMigrationSnapshotRow`/`DangerZoneSection`; `useExerciseMusclesMap` para `CuerpoPage`/`EjercicioDetailPage`/`MuscleCoverageSection`; `useRoutinePersistence` ya existe (`src/hooks/useRoutinePersistence.ts`) para `PlanificadorPage`.
  4. Sacar `@capacitor/*` de UI (5 archivos) y hooks (12) vía `platform/` (coordinado con T2/07b); el guardrail lo prohíbe.
  5. Sacar `routinesEn` de `data/seed` (mover títulos EN a `content/` o derivar por slug) y `src/i18n/catalog/en.ts:15` de `domain/catalog` (mover labels a `i18n/catalog`).
  6. Extender `scripts/architecture-audit.mjs` con métricas `libToData`, `libToDomain`, `domainToLib`, `i18nToData`, `uiToData` (valor), `hooksToApp`, `uiToCapacitor`, `hooksToCapacitor` en baseline y CI.
- **Tests que protegen:** `tests/integracion/domainAuditInvariants.test.ts` (reglas de capa), `tests/unit/domain/plataforma/*`, `tests/unit/data/ajustes/appSettings.test.ts`, `tests/unit/domain/i18n/*`, `tests/integracion/telemetryIdentityGuard.test.ts`, tests de `DataSection`/`ResetInfoSheet`/`snapshotFailedGate`, `tests/unit/data/ajustes/factoryReset*.test.ts`.
- **Tests nuevos:** tests de fuente para cada regla nueva (mismo patrón que `domainAuditInvariants`), test de puerto de consentimiento (que `lib/telemetry` no importa `data/`), test de `useDataMaintenance` (acciones y estados sin DOM).
- **Esfuerzo:** M (repartido en 6 commits S). **Riesgo:** bajo–medio (tests existentes de backup/telemetría; coordinar con T1/T2 para no duplicar). **Beneficio:** devuelve coherencia al grafo, hace visible la deuda en el guardrail y elimina 25 aristas fuera de capa.

### H8 · `EntrenarPage` como página dios (A-8/U14) — **media**

- **Evidencia:** §2.6 (`src/pages/EntrenarPage.tsx:1-55` imports, `:70-150` hooks, `:151-247` memos, `:303-400` render). 50 imports, 424 L, 19 `useMemo`, 12 hooks de datos, 20 hijos.
- **Escenario de fallo/coste:** cualquier cambio en un widget del home (hero, retos, plateau, recovery, journal) toca el archivo más importado del repo; el render de la página reconstruye 19 derivaciones y depende de 12 fuentes; el test de invariantes del home (`tests/integracion/homeDataSharing.test.ts`) audita el archivo por texto, así que mover código lo rompe si no se actualiza.
- **Propuesta:** `hooks/home/useHomeSummary.ts` (workouts/sets/prs/streak/volumes/weeklySummary/programPct/dateLabel), `hooks/home/useHomeInsights.ts` (journalInsight/recovery/challenges), subcomponentes por bloque (`HomeHeroSection`, `HomeProgressSection`, `HomeInsightsSection`, `HomeFooterLinks`) y `EntrenarPage` como orquestador de ~100 L y ~15 imports.
- **Pasos:**
  1. Extraer `useHomeSummary` puro (sin JSX) y consumirlo desde la página; actualizar/ajustar `homeDataSharing.test.ts` para auditar el hook.
  2. Extraer `HomeProgressSection` (HomeStatRow/HomeProgress/ActiveSessionPreview/TodayRoutine) y `HomeInsightsSection` (RecoveryScoreCard/JournalInsight/DeloadBanner/PlateauAlerts/PastSelfView/DynamicChallenges).
  3. Mover `stepDays` a `useStepDays()` (H1) y quitar `useAchievementsData` de la página.
  4. Revisar imports de dominio duplicados (`domain/calendar`, `domain/routines`, etc.) y dejar la página ≤ ~15 imports.
- **Tests que protegen:** `tests/integracion/homeDataSharing.test.ts`, `tests/unit/domain/inicio/homeSharedDerivations.test.ts`, `tests/unit/pantallas/inicio/*`, `tests/e2e/entrenamiento/test_quick_session_home.py`, `test_home_day_selector_layout.py`.
- **Tests nuevos:** test de render de las secciones extraídas con datos vacíos/parciales; test de que la página no llama `useAchievementsData` directo.
- **Esfuerzo:** M. **Riesgo:** medio (tests de fuente por nombre de archivo; actualizarlos en el mismo commit). **Beneficio:** home legible y testeable por bloque; menos re-renders cruzados.

### H9 · `useActiveSession` como hook dios (A-8/U14) — **media**

- **Evidencia:** §2.5 (`src/hooks/useActiveSession.ts:6-29`, `:53-76`, `:98-149`, `:131`). 421 L, 23 imports, 19 lecturas del store, 11 `useMemo`, 7 `useCallback`, 5 `useEffect`; `@capacitor/core` en `:6`.
- **Escenario de fallo/coste:** el archivo mezcla guardias de navegador (wake lock, beforeunload, back), derivación de dominio (sugerencias, propuesta del día, descanso) y acciones; cualquier cambio en una guardia re-renderiza toda la página de sesión; el import de `@capacitor/core` impide testear el hook sin plataforma; el cierre estático de `SesionPage` acumula 47 queries (H4/H3).
- **Propuesta:** partir en `hooks/session/` (store, derived, guards, actions, finish) manteniendo un `useActiveSession` compuesto que devuelva exactamente el objeto actual (contrato de `EntrenamientoPage`), y sacar `@capacitor/core` a `platform/features/backButton` (con `useHardwareBack` ya existente).
- **Pasos:**
  1. Extraer `useSessionDerived` (memos puros: `categoryFor`, `slugFor`, `barKgFor`, `noteFor`, `stats`, `suggestionSets`, `dayProposalByExercise`, `knownE1RM`, `activeSetsInput`, `restMinutesByExercise`) sin cambiar el retorno.
  2. Extraer `useSessionGuards` (wake lock, beforeunload, back handler con ref estable) y quitar el import directo de `@capacitor/core`.
  3. Extraer `useSessionActions` (handlers con `getState()` y callbacks estables) y `useSessionFinish` (`doFinish` + summary + telemetría).
  4. `useActiveSession` compone los 4 y conserva los mismos nombres de retorno; actualizar tests de fuente si los hay.
- **Tests que protegen:** `tests/unit/domain/entrenamiento/activeWorkoutSession.test.ts`, `activeWorkoutStore.test.ts`, `tests/unit/hooks/entrenamiento/useBlockSuggestions.test.ts`, `useRecentLoadHistory.test.ts`, `tests/unit/pantallas/entrenamiento/sessionVerdicts.test.tsx`, `exerciseBlockProposal.test.tsx`, `sessionLeaveReset.test.ts`, `tests/e2e/entrenamiento/test_session_memo_isolation.py`, `test_set_enter_focus_chain.py`.
- **Tests nuevos:** tests unitarios de `useSessionGuards` (back handler con orden LIFO y `beforeunload`) y de `useSessionDerived` con datos vacíos/parciales; test de que `useActiveSession` no importa `@capacitor/*`.
- **Esfuerzo:** M. **Riesgo:** medio (los callbacks estables son un invariante de rendimiento; e2e de sesión lo cubre). **Beneficio:** menor superficie por cambio y testabilidad sin plataforma.

### H10 · Estado global mutable: `healthSyncController`, `stepsSync`, telemetría, backHandlers, scrollMemory (C2/A-10) — **baja-media**

- **Evidencia:** §4.2-4.3 (`src/data/healthSyncController.ts:34-55`; `src/data/stepsSync.ts:30-32`; `src/lib/telemetry.ts:33-42`; `src/lib/backHandlers.ts:8-16`; `src/lib/scrollMemory.ts:5-19`; `src/components/layout/DeferredMount.tsx:41-69`; `src/app/seedingStore.ts:51`).
- **Escenario de fallo/coste:** los singletons de módulo persisten entre tests y montajes (necesitan `reset*` manual: `resetBackHandlers`, `clearScrollMemory`, `resetHealthSyncSessionCaches`); `healthSyncController` mezcla estado + event bus + orquestación de permisos en 100+ L; la telemetría guarda el gate y la cola en módulo, fijado desde `AppShell`.
- **Propuesta:** `createHealthSync(deps)` inyectable (o store Zustand) con `reset()`; `stepsSync` como función pura sobre un `StepsSessionCache` inyectado; telemetría con un `TelemetryClient` creado por el composition root (hoy ya tiene puerto de consentimiento en H7); `backHandlers`/`scrollMemory` pueden seguir siendo módulos pero con `reset` en test setup y sin crecer (no son estado de negocio).
- **Pasos:**
  1. Extraer las cachés de sesión de `src/data/stepsSync.ts:30-32` a un objeto `sessionCache` pasado por parámetro (default en módulo para compatibilidad); test con dos instancias.
  2. `healthSyncController` → `createHealthSync({ bridge, stepsService, meta })`; exportar una instancia desde `app/services` para los consumidores actuales.
  3. Telemetría: `createTelemetry({ port })` + instancia en `app/`; `track` como fachada.
  4. Documentar en `docs/arquitectura.md` el patrón «singleton de módulo solo si tiene reset y test».
- **Tests que protegen:** `tests/unit/data/pasos/healthSyncController.test.ts`, `stepsSync.test.ts`, `tests/unit/hooks/pasos/useHealthSync.test.ts`, `useHealthSyncHost.test.ts`, `tests/integracion/telemetryIdentityGuard.test.ts`, `tests/unit/pantallas/ui/backHandlers.test.ts`, `tests/unit/hooks/ui/scrollRestoration.test.tsx`.
- **Tests nuevos:** dos instancias del controlador no comparten estado; reset entre pruebas; test de `TelemetryClient` con puerto falso.
- **Esfuerzo:** M. **Riesgo:** medio (secuencia de sync/permisos). **Beneficio:** tests sin estado compartido, una sola vía de paso/telemetría y menos sorpresas de HMR.

### H11 · Coste de arranque y chunks compartidos (A-11) — **baja-media**

- **Evidencia:** §5.3 (`dist/index.html` 644,8 KB precargados; `repositories-*.js` 36,4 KB; `useThemeColors-*.js` 349,1 KB con recharts importado por 12 chunks; `en-*.js` 217,3 KB lazy pero idioma default; `src/i18n/index.ts:26`; `src/app/seedingStore.ts:74`; `src/lib/telemetry.ts:30-31`, `:86`, `:95`).
- **Escenario de fallo/coste:** en una instalación nueva en inglés, el arranque descarga entrada 645 KB + EN 217 KB; abrir `/pasos` añade 349 KB de recharts (y en `/estadisticas`, al entrar a una tab con gráficos); abrir `/` añade `animations` 35 KB y el catálogo; cualquier pantalla que importe `useThemeColors` comparte el chunk de recharts (sin poder cargarlo por gráfico).
- **Propuesta:** (a) H5 reduce el chunk de repositorios; (b) separar `useThemeColors` (solo tokens de color) de un `useChartTheme` o `charts/ChartRuntime` cargado lazy dentro de las tabs/secciones con gráficos; (c) partir el locale EN por namespace (`common`, `home`, `stats`, `nutrition`, `workout`, `routines`, `tour`, `help`) y cargar solo lo necesario en boot (`src/i18n/index.ts:41-49` hoy carga el bundle completo); (d) presupuesto de bundle en CI (`size-limit` o script propio) y métrica del audit.
- **Pasos:**
  1. Medir con el build actual y fijar presupuesto (entrada JS total; extra por ruta) en un script de solo lectura.
  2. Separar `useThemeColors` de recharts: mover los colores derivados de tokens a `hooks/useThemeColors.ts` sin recharts (verificar si el chunk contiene recharts por compartir módulo `charts/chartStyle`); cargar recharts solo en `components/charts/*` (ya lazy por ruta).
  3. Dividir `i18n/locales/en/index.ts` en namespaces y cargar `common` en `applyLanguage`; el resto por feature al montar la ruta (o mantener EN completo si el coste 217 KB es aceptable en el presupuesto).
  4. Evaluar `reexports` del barrel (H5) y el seed extra (`exercisesExtra-*.js` 276,7 KB: verificar si se carga en boot o solo al reseed).
- **Tests que protegen:** `tests/integracion/fontsSelfHosted.test.ts`, `tests/unit/domain/i18n/*`, `tests/e2e/idioma/*`.
- **Tests nuevos:** test de que `lib/telemetry` no importa SDK estáticamente (ya cubierto por chunk, añadirlo como fuente); test de i18n que verifique que el bundle EN no se importa estático en `i18n/index.ts`; script de presupuesto de chunks en CI (no test unit).
- **Esfuerzo:** S–M. **Riesgo:** bajo–medio (i18n namespaces requieren revisar `EsSchema`/`t()` tipado; coordinar con `A2`). **Beneficio:** menor tiempo de arranque en móvil y en el WebView; menos datos en instalación nueva.

### H12 · Higiene: 5 módulos huérfanos en `src` (A-12) — **baja**

- **Evidencia:** `npm run audit:architecture` (exit 1) reporta `deadFiles: 5`: `src/data/accountSession.ts:1`, `src/data/legacyWindowClock.ts:1`, `src/data/sessionClock.ts:1`, `src/domain/legacyWindow.ts:1`, `src/domain/sessionValidity.ts:1`. Solo los referencian tests (`tests/unit/data/cuenta/accountSession.test.ts:7`, `tests/unit/data/cuenta/sessionClock.test.ts:8-9`, `tests/unit/data/cuenta/legacyWindowClock.test.ts:7-8`, `tests/unit/domain/cuenta/legacyWindow.test.ts:6`, `tests/unit/domain/cuenta/sessionValidity.test.ts:10-11`); `src/data/accountSession.ts` no tiene importadores de runtime (`src/data/repositories/types.ts:291` solo lo nombra en un comentario).
- **Escenario de fallo/coste:** el guardrail queda rojo (exit 1), lo que impide que CI detecte regresiones nuevas; el código de cuenta/ventana legacy queda fuera del camino real sin decisión explícita.
- **Propuesta:** decisión del owner: (a) cablear la validación de sesión/ventana legacy en el arranque si aún se necesita, o (b) moverlos a `data/legacy/`/`domain/legacy/` como código «solo tests» documentado y actualizar el baseline con `--update-baseline` (el audit solo bloquea `deadFiles` nuevos), o (c) retirarlos junto con sus tests a `limpiezaproyecto/` según AGENTS §6.
- **Tests que protegen:** los 5 tests citados.
- **Tests nuevos:** ninguno si se decide (a/b); si se cablea, test de integración de la ventana legacy.
- **Esfuerzo:** S. **Riesgo:** bajo (pero es decisión de producto/owner). **Beneficio:** CI en verde y deuda explícita.

---

## 7. Arquitectura objetivo propuesta (refinamiento de 06 §7)

Se mantiene el destino de `docs/auditoria-2026-12/06-acoplamientos.md` §7 (domain puro por área, `data/` con puertos+adaptadores, `platform/`, `contracts/`, `i18n` sin data, `lib` sin app). Este documento **añade** la capa que falta para cortar los acoplamientos medidos:

```text
gymlab-app/src/
├── app/
│   ├── providers.tsx              # composition root: seeding + SettingsProvider + ExerciseCatalogProvider + StepsService
│   ├── router.tsx                 # lazy por página (se mantiene)
│   ├── hosts/                     # AppShell hosts delgados: DataHosts, TelemetryHost, TourHost, PlatformHosts
│   └── services/                  # NUEVO — servicios de aplicación (estado compartido con selectores)
│       ├── settingsStore.ts       # una carga de meta.settings; update con merge funcional (H3)
│       ├── exerciseCatalog.ts     # una liveQuery del catálogo para todas las pantallas (H4)
│       ├── stepsService.ts        # dailySteps: lectura/escritura/sync de salud (H2)
│       ├── achievements/
│       │   ├── readModel.ts       # claims → savedIds/counts/collectibles/progress (H1)
│       │   ├── stats.ts           # core/step stats memoizados por familia (H1)
│       │   └── claimsWriter.ts    # evaluación + claimIfAbsent con debounce, fuera de UI (H1)
│       └── healthSync.ts          # antiguo healthSyncController como servicio inyectable (H10)
├── contracts/                     # (06) + language.ts (AppLanguage), storage.ts, meta.ts
├── content/                       # (06) catálogos/seed estáticos; títulos EN de rutinas (H7)
├── domain/
│   ├── vocabulary.ts              # NUEVO: MuscleGroup/Zone/Equipment/Objective/Level/ExerciseCategory (rompe C-1)
│   ├── types/{exercise,routine,workout,body,nutrition,steps,knowledge,profile,achievements,journal}.ts
│   └── achievements/ rest/ volume/ stats/ session/ body/ routines/   # (06) por área
├── data/
│   ├── schema/tableRegistry.ts    # (06 / T1)
│   ├── repositories/
│   │   ├── ports/                 # interfaces (data/repositories/types.ts dividido)
│   │   ├── dexie/                 # implementación actual
│   │   └── facades/{catalog,routines,workouts,body,nutrition,steps,meta,achievements,maintenance}.ts  # NUEVO (H5)
│   ├── maintenance/ bridges/ account/ migrations/ legacy/ seed/   # (06 / T1 / T2)
│   └── achievements/claimsWriter.ts   # si no vive en app/services (un solo lugar)
├── platform/                      # (06) PlatformAdapter + AppEvents; única capa que toca @capacitor
├── store/                         # Zustand; claves desde contracts/storage.ts
├── hooks/
│   ├── session/                   # useSessionStore/Derived/Guards/Actions/Finish (H9)
│   ├── home/                      # useHomeSummary/useHomeInsights (H8)
│   ├── achievements/              # selectores por familia (H1)
│   ├── settings/                  # useSetting(key), useSettings fachada (H3)
│   └── …                          # sin @capacitor, sin app/, sin data/ de mantenimiento
├── i18n/                          # sin data; EN por namespaces (H11)
└── lib/                           # sin domain/data; telemetría con puerto
```

**Reglas de dependencia (extensión de 06 §7; medibles en `architecture-audit.mjs`):**

1. `domain/**` sin `data/store/hooks/pages/components/i18n/lib` (hoy falla 1: `src/domain/settings.ts:4`).
2. `lib/**` sin `domain/data/store/UI` (hoy 5 aristas).
3. `i18n/**` sin `data/lib` (hoy 2 aristas) y sin valores de `domain` (hoy `src/i18n/catalog/en.ts:15`).
4. `components/**`/`pages/**` sin `@capacitor/*`, sin `data/repositories/dexie`, sin `data/repositories` y sin orquestadores `data/` (hoy 15 aristas de valor + 6 imports de Capacitor); `hooks/**` sin `@capacitor/*` (hoy 16 imports) y sin `app/**` (hoy 1).
5. `data/**` sin `store/hooks/UI/i18n/app` (hoy 0; se mantiene).
6. `store/**` sin `data/hooks/UI/i18n` (hoy 0).
7. `hooks/**` sin `app/**`; el reset de stores se registra en `app/resetStores.ts` y se invoca desde `app/services` o `store/registry`.
8. Presupuestos con techo decreciente en `scripts/architecture-baseline.json`: `repositoriesIndexFanIn` (64→0), `useSettingsCallSites` (45→0), `achievementsContextConsumers` (13→objetivo 0 por campo), `liveQueriesInRoot` (25→≤10), `filesOver200`, `fanOutOver15`, y allowlist de hooks que pueden llamar `getAll()`.
9. Contextos React nuevos con >8 campos prohibidos (test de fuente, patrón `singleDataLayerConsumers.test.ts`): deben exponer selectores o partirse.
10. Un solo `useLiveQuery` por recurso compartido (catálogo, settings, dailySteps, guías/papers): el test de fuente cuenta ocurrencias de `useLiveQuery` por repo/tabla y falla si un segundo módulo la declara.

**Grafo objetivo (delta respecto de 06 §7):**

```mermaid
flowchart LR
  subgraph UI["UI"]
    pages["pages/"]
    comps["components/"]
  end
  hooks["hooks/ (por feature, sin @capacitor)"]
  services["app/services/ (settings, catalog, steps, achievements, healthSync)"]
  store["store/"]
  i18n["i18n/ (namespaces)"]
  content["content/"]
  domain["domain/ (vocabulary + types por área)"]
  lib["lib/ (infra con puertos)"]
  app["app/ (composition root + hosts delgados)"]
  facades["data/repositories/facades/ (por feature)"]
  ports["data/repositories/ports"]
  dexie["data/repositories/dexie"]
  registry["data/schema/tableRegistry"]
  maint["data/maintenance/"]
  bridges["data/bridges/"]
  platform["platform/ PlatformAdapter + AppEvents"]
  contracts["contracts/ (language, storage, native fixtures)"]
  native["Android plugins + SharedPreferences"]

  pages --> comps
  pages --> hooks
  comps --> hooks
  hooks --> services
  hooks --> domain
  hooks --> store
  hooks --> i18n
  hooks --> facades
  comps --> i18n
  i18n --> content
  i18n -.->|solo tipos| contracts
  domain --> content
  app --> hooks
  app --> services
  app --> facades
  app --> platform
  app --> lib
  services --> facades
  services --> domain
  facades --> ports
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

## 8. Prioridades propuestas (P1 / P2 / P3)

### P1 — Bajo riesgo y desbloquea el resto (1–2 commits c/u)

1. **H5 · Fachadas de repositorios por feature** (S–M, riesgo bajo) — quita el barrel global (64 importadores, 36,4 KB en entrada) y hace explícita la propiedad de cada repo; arregla U07 en el mismo frente. Habilita mediciones de acoplamiento por feature.
2. **H3 · `settingsStore`/`SettingsProvider` + `useSetting`** (S–M, riesgo medio-bajo) — elimina la carrera de `update` y hasta 10 suscripciones por pantalla; `useSettings` como fachada evita un big-bang.
3. **H6 · Vocabulario + `domain/types` por área + `AppLanguage` a `contracts` + `TimeFormat`** (S–M, riesgo bajo, typecheck real) — rompe el único ciclo de valor del dominio y dos falsos hubs; mecánico.
4. **H7 · Inversiones de capa y UI→data** (M en 6 commits S, riesgo bajo) — `lib/telemetry` con puerto, `useDataMaintenance`/`useExerciseMusclesMap`, `i18n` sin seed, `useFactoryReset` sin `app`, y **ampliar el guardrail** con las métricas hoy invisibles (`lib→data/domain`, `i18n→data`, `UI→data`, `UI/hooks→@capacitor`, `hooks→app`).
5. **H12 · Decisión sobre los 5 huérfanos** (S, riesgo bajo, requiere OK del owner) — deja `audit:architecture` en verde y CI limpio.

### P2 — Servicios y reducción de acoplamiento (validar con tests existentes)

6. **H4 · Catálogo compartido + quitar full-table scans duplicados** (M, riesgo medio) — una query de catálogo, selectores del provider para workouts/sets/PRs/streak, `useSessionVerdicts` sin `getAll`.
7. **H2 · `stepsService` + `healthSync` inyectable** (M, riesgo medio; coordinar con T2) — una sola vía para `dailySteps`, widget/logros/notificaciones consumen selectores; hosts del shell reducidos.
8. **H1 · Partir el contexto de logros por familias y sacar el escritor de claims de la UI** (M, riesgo medio-alto) — el mayor beneficio de renders; requiere los tests de integración de logros y nuevos tests de suscripción selectiva.
9. **H10 · Singletons con `reset`/factories** (M, riesgo medio) — `createHealthSync`, cachés inyectadas, `TelemetryClient`.
10. **H8/H9 · Dividir `EntrenarPage` y `useActiveSession`** (M c/u, riesgo medio) — congelar el contrato de retorno y actualizar los tests de invariantes del home/sesión en el mismo commit.
11. **H11 · Presupuesto de bundle y separar recharts/`useThemeColors`; namespaces EN** (S–M, riesgo bajo–medio) — depende de H5 para el chunk de repos.

### P3 — Higiene y consolidación

12. Temas de 06 ya cubiertos por otros workers: D1/T1 (registro de tablas), P2/T2 (contrato nativo), C2/D5 (mantenimiento), D3/D4 (claves), C3/`useTheme` doble escritura (cerrar con H3).
13. Mover labels ES/EN de `src/domain/catalog.ts:60-250` a `i18n/catalog` (A2), romper C-2 (`planDuration↔routineResolution`) y C-3 (`guidesEn` barrel), y retirar el barrel temporal de `domain/types`.
14. Ampliar el audit con presupuestos de fan-in/fan-out/archivos >200 L y correrlo en CI (ya existe `npm run audit:architecture` en CI según AGENTS §3; falta el baseline al día).

---

## 9. Qué NO conviene tocar (en este frente)

- **No sustituir el fan-out único de `AchievementsDataProvider` por queries por consumidor.** El proveedor evita escaneos duplicados (scan en streaming de `workoutSetRepo.getCompleted` y 12 repos); duplicarlo multiplica el coste por pantalla. Los tests `tests/integracion/achievementsDataSource.test.ts` y `singleDataLayerConsumers.test.ts` lo fijan; el objetivo es **partir la exposición**, no el origen.
- **No convertir `useLiveQuery` en lecturas imperativas en hooks de pantalla** (perdería reactividad y los tests de fuentes/`homeDataSharing`).
- **No hacer un big-bang de `domain/types.ts` ni romper el barrel de tipos antes de migrar**: 249 importadores; el barrel temporal de solo tipos es gratis en runtime y permite commits mecánicos.
- **No mezclar la frontera web↔nativo en este frente**: widget/salud/SharedPreferences pertenecen a T2 (`07b-acoplamiento-plataforma.md`) y el contrato P2 a D1/P2 de 06; acá solo se mueve el import de `@capacitor/*` a `platform/` cuando T2 defina el adaptador.
- **No tocar el schema Dexie ni las listas de tablas** (T1/`07a`; D1 de 06).
- **No cambiar `activeWorkoutStore`** (persistencia custom/debounce, `pushUndo`, contador de sets) ni la pila de back sin los e2e de sesión (`tests/e2e/entrenamiento/test_session_memo_isolation.py`, `test_rest_timer_reload.py`, `test_warmup_persistence.py`) y los tests de `backHandlers`.
- **No convertir en eager** `AchievementsHost`/`Onboarding`/`TourHost` ni los SDK de telemetría (PostHog/Sentry) ni recharts; los imports dinámicos de `src/lib/telemetry.ts:30-31`, `:86` y `src/app/router.tsx:7+` son la razón de que la entrada pese 645 KB y no el doble.
- **No introducir una librería nueva de estado/DI** (seguir Zustand + composition root; `app/services` son stores/servicios con funciones).
- **No resolver el doble almacenamiento del tema** (`src/hooks/useTheme.ts:46`, `:54`) sin decisión de producto sobre el caché de primer paint: `localStorage` es hoy necesariamente síncrono para evitar el flash (el HTML aplica tema/paleta antes del paint); si se unifica, debe quedar como caché de lectura con `meta` como fuente.
- **No tocar el lazy loading de páginas ni `DeferredMount`** salvo medir; su granularidad ya está alineada con el presupuesto de chunks.
- **No «optimizar» con `useMemo` adicionales** en `useAchievementsData`/`useEntrenarPage` sin resolver la identidad del valor/contexto: el coste dominante son las suscripciones y re-renders (A-1), no los cálculos.

---

## 10. Chequeos y límites (S2)

- **Solo lectura:** no se modificó, movió ni borró código, tests, configuración ni git. No se ejecutó `npm install`, `npm run build` ni `npm test`. Los únicos comandos ejecutados fueron `npm run audit:architecture` (solo lectura por defecto) y lecturas/consultas con Node sobre `src/`, `tests/`, `dist/` y `scripts/architecture-baseline.json`; el script auxiliar y su JSON vivieron en el directorio temporal del sistema (`%TEMP%/gymlab-t3`, fuera del repo) y se eliminaron al terminar.
- **Verificación de citas:** todas las referencias `path:line` de este documento se verificaron con un script que comprueba que el archivo existe (bajo `gymlab-app/` o la raíz) y que la línea citada existe (≤ número de líneas del archivo). Recuento final: **539 citas en 204 archivos distintos, 0 inválidas**.
- **Árbol de trabajo:** al cerrar la sesión, `git status --short` muestra este documento más `07a-acoplamiento-datos.md` y `07b-acoplamiento-plataforma.md` (creados por las tareas T1/T2 en paralelo, ajenos a este worker); `gymlab-app/dist` está ignorado (`gymlab-app/.gitignore:11`) y no se modificó.
- **Límites:** los conteos de live queries por pantalla son cota superior estática (no ejecución); los tamaños de chunk son del `dist/` ya compilado al inicio de la sesión (2026-12-19/20); la clasificación por feature es heurística por ruta/nombre (documentada en §3); no se evaluó rendimiento real en dispositivo ni el contrato de plugins nativos (ver `07b`/T2 y `06` §4).
- **Hallazgos heredados referenciados:** C1, F1, A1/A2, A3, A4, C2, C3, U06, U07, U14 (04), H18 (03), D1/P2/D2/D5 (06) y `docs/auditoria-2026-12/06-acoplamientos.md` §7.
