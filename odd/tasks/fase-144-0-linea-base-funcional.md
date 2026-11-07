# Fase 144.0 — Línea base funcional y de tests

**Objetivo**: congelar qué tiene la app y qué lo protege **antes** de mover o partir código, para que ningún refactor de la Fase 144 pierda funcionalidad ni comportamiento.

**Estado**: completada (2026-11-07).

**Regla de seguridad**: ninguna tarea de la Fase 144 toca un archivo sin una de estas dos garantías:

1. **Test de comportamiento** que cubra la funcionalidad afectada (unitario, de componente o e2e). Si no existe, se escribe **antes** del cambio y se ejecuta antes/después.
2. **Move puro**: `git mv` + actualización de imports, sin cambios de contenido. Se verifica con `git diff -M` (similitud ≥ 99 %), build, suite completa y e2e del área. Si hay cualquier cambio de lógica, aplica la garantía 1.

Cada tarea deja en su log: comando, resultado antes, resultado después y evidencia de que el comportamiento no cambió.

## Línea base (2026-11-07)

| Check | Comando | Resultado |
|---|---|---|
| Build | `npm run build` | **exit 0** (tsc -b + vite build) |
| Suite | `npm test` | **250 archivos / 2297 passed + 1 skipped (2298)**, 28,07 s |
| E2E | `tests/e2e/test_*.py` | **114 tests** (11 scripts de apoyo) |
| Unitarios | `tests/unit/**/*.test.{ts,tsx}` | **250 archivos** |

No hay provider de coverage instalado (`@vitest/coverage-v8` no está en `devDependencies`), así que la cobertura se mide con un **proxy determinista**: qué archivos de `src/` son importados directamente por al menos un test. Es un piso, no una métrica de líneas.

## Inventario funcional

### Superficies y rutas

- **44 entradas de ruta** en `src/app/router.tsx`: 42 páginas lazy + `AppShell` + redirects (`/calculadoras/macros` → `/calculadoras/calorias`, `*` → `/`).
- **46 páginas** en `src/pages/`.
- **37 áreas de componentes** en `src/components/` (268 archivos), con `stats` (35), `workout` (21), `steps` (21), `ui` (20), `routines` (19), `settings` (15), `profile` (14), `body` (13), `calculators` (13) y `home` (11) a la cabeza.
- **110 módulos de dominio** + `domain/calculators/`: sesión, rutinas, volumen, PRs, rachas, fechas, nutrición, pasos, salud, logros, import/export, notificaciones, periodización, fatiga, recuperación, etc.
- **29 tablas Dexie** (schema v20) y **24 repositorios** expuestos por la fachada `data/repositories/index.ts`.
- **6 stores Zustand** (`activeWorkoutStore` 552 líneas, `plannerStore`, `routineDraftStore`, `equipmentStore`, `goalStore`, `tourStore`).
- **91 hooks** en `src/hooks/`.

### Capacidades transversales

| Capacidad | Dónde vive |
|---|---|
| Offline-first / Dexie | `data/repositories/dexie/`, 29 tablas, seed versionado |
| PWA + service worker | `vite-plugin-pwa`, `lib/serviceWorker.ts`, recuperación de `vite:preloadError` |
| Android/Capacitor | Health Connect, notificaciones locales, cámara, filesystem, share, media, haptics, status bar, splash |
| Backup / import / factory reset | `data/backup.ts`, `data/importWorkouts.ts`, `data/importCsv.ts`, `data/factoryReset.ts` |
| Telemetría con consentimiento | `domain/telemetry.ts`, `lib/telemetry.ts`, `hooks/useTelemetryConsent.ts` |
| i18n es/en | 9 namespaces por idioma + catálogo de ejercicios/rutinas/guías |
| Logros y gamificación | `domain/achievements*`, `hooks/useAchievementsData.tsx`, `components/achievements/` |
| Salud y pasos | `capacitor-health`, `data/health*`, `components/steps/`, widget Android |
| Legal | `pages/TerminosPage.tsx`, `pages/PrivacidadPage.tsx`, `domain/legal.ts` |

## Inventario de tests y cobertura proxy

### Distribución por carpeta

| Carpeta | Tests |
|---|---:|
| `domain` | 109 |
| `components` | 59 |
| `data` | 27 |
| `hooks` | 26 |
| `lib` | 15 |
| `store` | 4 |
| `i18n` | 3 |
| `pages` | 2 |
| `app` | 2 |
| `worker` | 1 |
| `styles` | 1 |
| raíz de `tests/unit` | 1 |

### Cobertura proxy por capa

| Capa | Archivos | Con test directo | % |
|---|---:|---:|---:|
| `domain/` | 110 | 96 | **87,3 %** |
| `data/` | 77 | 33 | 42,9 % |
| `store/` | 6 | 5 | **83,3 %** |
| `lib/` | 18 | 16 | **88,9 %** |
| `hooks/` | 91 | 20 | 22,0 % |
| `components/` | 268 | 63 | 23,5 % |
| `pages/` | 46 | 3 | 6,5 % |
| `i18n/` | 38 | 9 | 23,7 % |
| `app/` | 4 | 2 | 50,0 % |

**Lectura**: el núcleo lógico (dominio, datos, stores, lib) está bien protegido; la **UI y los hooks** están débiles. Eso es exactamente el riesgo del refactor: mover charts, workout, onboarding o páginas sin tests de comportamiento.

### Matriz de los targets de la Fase 144

| Target | Archivos | Con test | Tests que lo importan | Riesgo |
|---|---:|---:|---:|---|
| `components/stats` | 35 | 2 (5,7 %) | 2 | **Alto** para extraer el kit |
| `components/workout` | 21 | 7 (33,3 %) | 9 | Medio-alto (ExerciseBlock/RestTimer/SetRow/Picker sin test directo) |
| `components/onboarding` | 3 | 0 (0 %) | 0 | **Alto** |
| `components/profile` | 14 | 5 (35,7 %) | 3 | Medio |
| `components/body` | 13 | 2 (15,4 %) | 2 | Medio-alto |
| `components/steps` | 21 | 3 (14,3 %) | 3 | Medio-alto |
| `data/factoryReset.ts` | 1 | 1 | 1 | Bajo |
| `data/workoutSession.ts` | 1 | 1 | 1 | Bajo |
| `data/repositories/dexie/db.ts` | 1 | 1 | 2 | Bajo (upgrades reales) |
| `store/activeWorkoutStore.ts` | 1 | 1 | 11 | Bajo-medio |
| `hooks/useActiveSession.ts` | 1 | 0 | 0 | **Alto** |
| `hooks/useAchievementsData.tsx` | 1 | 1 | 1 | Bajo |
| `hooks/useSupplements.ts` | 1 | 0 | 0 | **Alto** |
| `pages/EntrenarPage.tsx` | 1 | 0 | 0 | **Alto** |
| `pages/EjerciciosPage.tsx` | 1 | 0 | 0 | **Alto** |
| `pages/PlanificadorPage.tsx` | 1 | 0 | 0 | **Alto** |
| `domain/types.ts` | 1 | 1 | 80 | Bajo (tipo) |
| `domain/onboarding.ts` | 1 | 1 | 1 | Bajo-medio |
| `domain/settings.ts` | 1 | 1 | 3 | Bajo-medio |

## Tests que hay que escribir antes de cada refactor

- **144.3 — charts**: render de los primitivos (`ChartCard`, `ChartTooltip`, `AnimatedCharts`, `StatRow`, `RangePills`, `TrendBadge`, `StatsRangeContext`) + smoke e2e de `Estadísticas`, `Perfil`, `Cuerpo`, `Pasos` y `Benchmark`. El move puro se verifica además con `git diff -M`.
- **144.7 — store/db**: los tests existentes cubren upgrades reales y el store; antes de partir, agregar caracterización de persistencia debounced, countdown y reset.
- **144.8 — pages/hooks/components**: render de `EntrenarPage` (con hooks mockeados), `ExerciseBlock`, `RestTimer`, `SetRow`, `ExercisePicker`, `OnboardingWizard` y `steps.tsx`; e2e de home, sesión, picker y onboarding.
- **144.5/144.6 — frontera de datos**: test de `useSupplements` (seed idempotente) y de los 18 bypass de UI antes de moverlos a hooks.
- **144.9 — vocabulario**: el cambio es type-only; la garantía es `tsc -b` + suite + barrel de compatibilidad. No se justifica una suite nueva.

## Reproducir

```powershell
cd gymlab-app
npm run build
npm test
npm run audit:architecture   # a partir de 144.1
python tests/e2e/scripts/with_server.py tests/e2e/test_f103_smoke.py
```

## Log

- **L1 (verbatim)**:
  > ok, vamos a ejecutar, pero antes debemos daber que tenemos en la app, ya que anteriormente por hacer refactor de un archivo grande se perdieron funcionalidades en la app, por lo que debe haber test antes y despues de los cambios para asegurar que no se pierde ni funcionalidades ni comportamiento, cuando asegures todo eso, puedes empezar la fase
- **L2 (2026-11-07) — Baseline.** Build exit 0; suite **250 archivos / 2297 passed + 1 skipped**; 114 e2e. Cobertura proxy: dominio 87,3 %, datos 42,9 %, stores 83,3 %, hooks 22 %, componentes 23,5 %, páginas 6,5 %.
- **L3 (2026-11-07) — Decisión.** El refactor arranca por el guardrail (144.1) y la red de seguridad (144.2). Los targets con 0 tests directos no se tocan hasta tener caracterización o un move puro verificado.
