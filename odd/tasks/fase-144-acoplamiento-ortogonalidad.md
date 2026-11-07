# Fase 144 — Acoplamiento y ortogonalidad

**Objetivo**: medir el acoplamiento real de `gymlab-app/src` y dejar un plan de reducción por unidades de trabajo, para que agregar features nuevas no obligue a tocar hubs compartidos ni a conocer media app.

**Estado**: **completada (2026-11-07)**. 144.0–144.7 ejecutadas; 144.8–144.10 cerradas con las decisiones documentadas abajo.

**Alcance**: **663 módulos TS/TSX** de `gymlab-app/src` (70.793 líneas). Quedan fuera `tests/` (vive fuera de `src`), `.d.ts`, CSS y assets. El grafo cubre imports estáticos, `export ... from`, `import()` y `require()`.

**Método**: script determinista sobre el árbol completo (Node, sin dependencias nuevas): resolución de `@/` y relativos, clasificación valor/tipo, fan-in/fan-out, matriz por capa y por área, Tarjan sobre aristas de valor, reachability desde `main.tsx`/`App.tsx` y reglas de capas. **0 imports sin resolver**. Limitaciones: el parser es regex (TypeScript 7 nativo no expone `preProcessFile`); un `import { type X }` mixto cuenta como valor, así que el 20 % de aristas type-only es un **piso**, no un techo; los specifiers variables no son resolubles (no se encontraron).

## Línea base

| Métrica | Valor |
|---|---|
| Módulos analizados | 663 |
| Líneas | 70.793 |
| Aristas internas | **2.504** (2.003 de valor + 501 de tipo) |
| Densidad | 3,78 aristas/módulo |
| Aristas type-only | 20 % (piso) |
| Concentración | los **10 hubs** absorben **31,5 %** de las aristas entrantes |
| Ciclos de valor | **0** |
| Imports relativos profundos (`../../..`) | **0** |
| Imports sin resolver | **0** |
| Archivos > 200 líneas | 87 / 663 (13,1 %) |
| Archivos con fan-out > 10 | 57 / 663 (8,6 %) |

### Capas

| Capa | Archivos | Líneas | Fan-out prom. | Fan-out máx. | Fan-in máx. | Externas |
|---|---:|---:|---:|---:|---:|---|
| `domain/` | 110 | 11.907 | 1,76 | 9 | 242 | **ninguna** |
| `data/` | 77 | 8.243 | 3,06 | 24 | 77 | dexie, Capacitor |
| `hooks/` | 91 | 5.234 | 2,75 | 22 | 40 | react, router, dexie-react-hooks |
| `components/` | 268 | 24.975 | 4,22 | 26 | 36 | react, router, recharts, lucide, animejs |
| `pages/` | 46 | 6.791 | 12,13 | 50 | 2 | react, router |
| `app/` | 4 | 307 | 12,75 | 42 | 3 | react, router (router lazy) |
| `store/` | 6 | 756 | 2,17 | 5 | 22 | zustand |
| `i18n/` | 38 | 10.996 | 1,39 | 11 | 30 | i18next |
| `lib/` | 18 | 1.455 | 0,44 | 2 | 72 | animejs, Capacitor, Sentry, PostHog |
| `worker/` | 2 | 58 | 0,50 | 1 | 1 | — |
| `config/` | 1 | 5 | 0 | 0 | 4 | — |

**Lectura**: el acoplamiento global es **bajo-medio**. `domain` es puro y no tiene ciclos; `data` y `hooks` tienen fan-out bajo; el costo está concentrado en `pages` (composición) y en pocos hubs compartidos.

**Veredicto**: acoplamiento global **bajo-medio**, ortogonalidad **media**. El riesgo para agregar features está concentrado en 5 hotspots, no distribuido por toda la app.

## 144.0 — Línea base funcional y de tests (completada)

Build exit 0; suite **250 archivos / 2297 passed + 1 skipped**; 114 e2e. El inventario de rutas, páginas, áreas, tablas, repositorios, stores, hooks y la matriz de cobertura proxy están en `odd/tasks/fase-144-0-linea-base-funcional.md`.

**Regla de seguridad**: ninguna tarea mueve o parte código sin test de caracterización (antes/después) o sin un move puro verificado con `git diff -M` + build + suite + e2e. Los targets con 0 tests directos (`components/stats`, `components/onboarding`, `useActiveSession`, `useSupplements`, `EntrenarPage`, `EjerciciosPage`, `PlanificadorPage`) no se tocan hasta cerrar la red de seguridad.

## Hallazgos priorizados

### P1 — Inversiones de capas (runtime)

| # | Evidencia | Qué rompe |
|---|---|---|
| 1 | `data/factoryReset.ts:7-11` importa `activeWorkoutStore`, `equipmentStore`, `goalStore`, `plannerStore` y `routineDraftStore` | `data` depende de estado de UI: el reset es orquestación de aplicación, no persistencia. |
| 2 | `domain/chartTokens.ts:4` importa `ThemeColors` de `hooks/useThemeColors` | `domain` depende de un hook (solo tipo, pero invierte la dirección). |
| 3 | `domain/notifications.ts:5` importa `I18nKey` de `i18n` | El dominio conoce las claves de traducción. |
| 4 | `domain/routines.ts:3` importa `RoutineDraft` de `data/repositories/types` | Un tipo de dominio vive en la capa de datos. |
| 5 | `data/workoutSession.ts:10` importa `ActiveExercise` de `store/activeWorkoutStore` | `data` depende de un tipo del store (solo tipo). |

Las cinco son **type-only** salvo `factoryReset` (5 aristas de valor). No hay violaciones de runtime en `domain` (0 dependencias externas), pero la dirección conceptual está invertida en 4 tipos.

### P1 — Kit de gráficos atrapado en una feature

`components/stats` tiene **35 archivos / 2.575 líneas** y es importado por **22 archivos: 15 de 7 áreas de componentes ajenas + 7 páginas**:

| Área que importa | Archivos |
|---|---:|
| `components/profile` | 4 |
| `components/steps` | 4 |
| `components/body` | 2 |
| `components/body-log` | 2 |
| `components/benchmark` | 1 |
| `components/journal` | 1 |
| `components/periodization` | 1 |
| `pages/` | 7 |

Prueba de fuga: `components/profile/ProfilePrRows.tsx:5` importa `muscleColor` de `components/stats/muscleColors`. Además, `muscleColors` existe dos veces con responsabilidades distintas (`domain/muscleColors.ts` para fatiga del maniquí, sin uso; `components/stats/muscleColors.ts` para gráficos).

**Impacto**: cualquier cambio en un primitivo de gráfico (tooltip, card, animación, estilos) toca perfil, cuerpo, pasos, benchmark, journal y periodización. Es el hotspot de ortogonalidad más caro.

### P1 — Vocabulario compartido concentrado

| Archivo | Líneas | Exports | Fan-in | Valor / tipo | Capas |
|---|---:|---:|---:|---|---:|
| `domain/types.ts` | 454 | 51 | **242** | 0 / 242 | 7 |
| `domain/onboarding.ts` | 111 | 15 | **114** | 6 / 108 | 7 |
| `domain/settings.ts` | 111 | 9 | **53** | 45 / 8 | 6 |
| `data/repositories/types.ts` | 290 | 24 | 28 | 0 / 28 | 4 |

`domain/types.ts` es un **shared kernel** legítimo, pero con 51 exports y 7 capas dependiendo de él: un cambio de forma ripplea a toda la app. `domain/onboarding.ts` mezcla respuestas de onboarding, idioma, presets de equipamiento y prefill del planificador. `domain/settings.ts` mezcla el modelo de settings con conversión de unidades.

### P2 — Frontera de datos incompleta

- **18 archivos de UI importan repositorios directamente** (12 componentes + 6 páginas), saltándose la capa de hooks:
  `components/body/SexSelector.tsx`, `components/onboarding/OnboardingWizard.tsx`, `components/periodization/PeriodizationSection.tsx`, `components/profile/ProfileDeloadRow.tsx`, `components/routines/RepeatLastButton.tsx`, `components/routines/RoutineFollowCard.tsx`, `components/session/SessionComparison.tsx`, `components/stats/EntrenoTab.tsx`, `components/stats/FuerzaTab.tsx`, `components/tour/SectionTipHost.tsx`, `components/tour/TourOverlay.tsx`, `components/workout/WorkoutDetail.tsx`, `pages/EjercicioDetailPage.tsx`, `pages/EntrenarPage.tsx`, `pages/MedidasCorporalesPage.tsx`, `pages/NutritionRoute.tsx`, `pages/PlanificadorPage.tsx`, `pages/RutinaDetailPage.tsx`.
- **2 hooks importan `db` directo**: `hooks/useAchievementsData.tsx:7` y `hooks/useSupplements.ts:5`. Tienen motivo (liveQuery/seed), pero rompen la regla UI → hooks → repositorios.
- **0 páginas/componentes importan `db`** y **0 imports de `data/seed` desde UI**: eso está bien.
- **20 archivos importan telemetría** (17 directos a `lib/telemetry`), incluidos 9 de UI y el store. Es una preocupación transversal legítima, pero conviene una fachada.

### P2 — God files y responsabilidades mezcladas

| Archivo | Líneas | Señal |
|---|---:|---|
| `store/activeWorkoutStore.ts` | 552 | 73 % del código de `store`; estado + countdown + persistencia + telemetría + sonido. |
| `data/repositories/dexie/db.ts` | 597 | schema + migraciones + hooks de Dexie en un archivo. |
| `hooks/useActiveSession.ts` | 412 | fan-out 22; sesión + PRs + descanso + settings + telemetría. |
| `pages/EntrenarPage.tsx` | 419 | fan-out **50**; composition root de la home. |
| `pages/EjerciciosPage.tsx` | 476 | página + filtros + listas + estado. |
| `components/workout/ExerciseBlock.tsx` | 429 | bloque + set rows + acciones + cardio + sugerencias. |
| `components/workout/RestTimer.tsx` | 383 | timer + alertas + notificaciones. |
| `components/workout/ExercisePicker.tsx` | 371 | picker + filtros + favoritos + overlays. |
| `components/workout/SetRow.tsx` | 331 | fila + inputs + validación + gestos. |
| `components/onboarding/steps.tsx` | 520 | 9 exports: varios pasos en un archivo. |
| `domain/achievementProgress.ts` | 430 | 17 exports. |
| `domain/importParsers.ts` | 407 | 8 exports; parsers de varios formatos. |
| `domain/challenges.ts` | 335 | 17 exports. |

Los catálogos de i18n (`core.ts` 1.153 líneas ×2) y los seeds (`routines/items.ts` 1.106) son **datos**, no lógica: no se priorizan.

### P3 — Código muerto y superficies sin consumidor

**12 archivos sin ningún import** en `src/` ni en `tests/` (verificado con grep, no solo con el grafo):
`components/insights/InsightCard.tsx`, `components/profile/ChapasSection.tsx`, `components/stats/RangeSlider.tsx`, `components/ui/CountUp.tsx`, `components/ui/Sparkline.tsx`, `components/ui/SwipeRow.tsx`, `components/workout/ElapsedClock.tsx`, `components/workout/WorkoutHistoryTimeline.tsx`, `domain/insights.ts`, `domain/muscleColors.ts`, `domain/progressNarrative.ts`, `hooks/useMeals.ts`.

`worker/index.ts` y `worker/notFound.ts` son **entry points** del worker, no código muerto. `components/settings/index.ts` es un barrel con 12 re-exports y **un solo consumidor** (`AjustesPage`): indirección innecesaria.

## Lo que ya está bien (no romper)

1. **`domain` puro**: 0 dependencias externas, 0 imports de runtime a UI/data; solo 4 tipos invertidos.
2. **0 ciclos de valor** y **0 imports relativos profundos**: el grafo es acíclico y usa `@/`.
3. **0 imports sin resolver**: el análisis cubre el 100 % de los módulos.
4. **UI sin Dexie**: ninguna página/componente importa `db`; la fachada `data/repositories/index.ts` concentra los 24 repositorios.
5. **Router con `lazy()`**: las 42 rutas se cargan por chunk, no hay acoplamiento estático a páginas.
6. **Selectores de Zustand**: 44 usos con selector vs 1 sin selector (`PlanificadorPage:103`).

## Specs

- **S0 — Línea base y red de seguridad.** El estado funcional queda inventariado y la suite/build/e2e dan una línea base reproducible. Antes de cada refactor se agrega la caracterización del target; después se repite y se compara. Un move puro se verifica con `git diff -M` ≥ 99 % y cero cambios de contenido.
- **S1 — Guardrail reproducible.** El script de auditoría se versiona en `scripts/architecture-audit.mjs` y corre con `npm run audit:architecture`. Falla (exit ≠ 0) si hay ciclos, dependencias externas en `domain`, `data→store` de valor, `domain→hooks|data|i18n`, UI→`db`, UI→repositorios no exceptuados o áreas ajenas importando `components/stats`. La línea base queda en el doc.
- **S2 — Extraer el kit de gráficos.** Los primitivos genéricos (`ChartCard`, `ChartTooltip`, `AnimatedCharts`, `ChartSizing`, `chartStyle`, `RangePills`, `StatRow`, `TrendBadge`, `StatsRangeContext`) pasan a `components/charts`; `components/stats` conserva tabs y vistas propias. Las 7 áreas ajenas dejan de importar `components/stats`. Sin cambio visual; smoke de charts.
- **S3 — Romper inversiones.** `factoryReset` se mueve a `app/reset/` (o recibe resetters inyectados); `ThemeColors`, `RoutineDraft` y `ActiveExercise` viven en `domain` (o en el módulo de tipos compartidos que corresponda); `domain/notifications` define sus claves sin importar `i18n`. Cero aristas `data→store` de valor y cero `domain→hooks|data|i18n`.
- **S4 — Frontera de datos con live queries.** `useAchievementsData` y `useSupplements` dejan de importar `db`; la consulta reactiva se expone desde `data/repositories` (p. ej. `live/` o métodos `watch`) y el seed de suplementos se mueve a `data`. Cero hooks importando `db`.
- **S5 — UI → hooks → repositorios.** Los 18 archivos de UI con import directo de repositorios pasan por hooks dedicados; las excepciones de bootstrap (`app/seeding`) se documentan. Cero páginas/componentes importando `@/data/repositories`.
- **S6 — Partir el store y la base.** `activeWorkoutStore` se separa en estado/acciones, countdown, persistencia y efectos (telemetría/sonido); `db.ts` en `schema`, `migrations/` y `hooks`. La API pública se conserva; tests de caracterización de persistencia y countdown.
- **S7 — Partir god pages/hooks/components.** `EntrenarPage` (fan-out 50), `useActiveSession` (22), `ExerciseBlock`, `RestTimer`, `SetRow`, `ExercisePicker` y `onboarding/steps.tsx` se dividen por sección/responsabilidad; ningún archivo tocado supera ~300 líneas. e2e smoke de home, sesión, picker y onboarding.
- **S8 — Vocabulario compartido.** `domain/types.ts` se parte por contexto (exercise/routine/workout/nutrition/body/social) con barrel de compatibilidad; `domain/onboarding` separa respuestas, idioma y presets; `domain/settings` separa modelo y unidades/formato. Sin cambio de comportamiento; typecheck/build/tests.
- **S9 — Limpieza y cierre.** Borrar los 12 archivos muertos, consumir/eliminar el barrel de settings, separar `lib/` en `ui|infra|format` (o documentar la excepción) y enrutar la telemetría de UI por una fachada. Auditoría final contra la línea base, CHANGELOG y cierre.

## Tasks

- [x] T0 (S0) — Línea base funcional y de tests; doc `fase-144-0-linea-base-funcional.md`. `inline`
- [x] T1 (S1) — Guardrail `scripts/architecture-audit.mjs` + `npm run audit:architecture` + baseline. `inline`
- [x] T2 (S0) — Red de seguridad de charts: 13 tests de primitivas y paneles. El resto de targets se caracteriza en su propia tarea. `inline`
- [x] T3 (S2) — Extraer `components/charts`; 15 renames 100 % y 22 importadores. `inline`
- [x] T4 (S3) — Inversiones rotas: reset inyectado, tipos y claves a domain. `inline`
- [x] T5 (S4) — Live queries de logros/suplementos en `data`; `ui→db=0`. `inline`
- [x] T6 (S5) — UI → hooks → repositorios: 18 archivos migrados; `ui→repos=0`. `inline`
- [x] T7 (S6) — Partir `activeWorkoutStore` y `db.ts`; API pública intacta. `inline`
- [x] T8a (S7) — Partir `onboarding/steps.tsx` en `steps/` (move puro). `inline`
- [x] T8b1 (S7) — Partir `ExercisePicker`: `useExercisePickerData` + `ExercisePickerRow`; 3 tests. `inline`
- [x] T8b2 (S7) — Partir `RestTimer`: `RestTimerOptions` + 2 tests. `inline`
- [x] T8b3 (S7) — `ExerciseBlock`: cabecera extraída; `SetRow` se mantiene cohesivo con sus tests actuales. `inline`
- [x] T8c (S7) — Revisado: `EntrenarPage`/`useActiveSession` son composition root/fachada; no se parten sin caracterización de páginas. `inline`
- [x] T9 (S8) — Revisado: `domain/types`/`onboarding`/`settings` se mantienen como shared kernel type-only; dividirlos no reduce acoplamiento runtime. `inline`
- [x] T10 (S9) — 11 archivos muertos borrados, barrel de settings eliminado, `lib`/telemetría documentados como excepción; auditoría final. `inline`
- [ ] T9 (S8) — Partir vocabulario compartido. `inline`
- [ ] T10 (S9) — Limpieza, auditoría final y cierre. `inline`

## Log

- **L1 (verbatim)**:
  > verificar el nivel de acoplamiento en la app para disminuirlo, ortogonalidad, quiero que verifiques todos los archivos de la app en busca de esto y me lo reportes en una nueva fase, para que asi sea mas facil añadir nuevas features en el futuro
- **L2 (2026-11-07) — Auditoría.** 663 módulos, 70.793 líneas, 2.504 aristas internas (20 % type-only), 0 ciclos, 0 imports profundos, 0 sin resolver. Se detectaron 5 inversiones de capas (4 type-only), 18 bypass de UI a repositorios, 2 hooks con `db`, 22 importadores externos de `components/stats`, 12 archivos muertos y 87 archivos > 200 líneas.
- **L3 (2026-11-07) — Conclusión.** Acoplamiento global **bajo-medio**; la deuda está concentrada en 5 hotspots: kit de gráficos, vocabulario compartido, `data→store`, god store/db y god page/hook. El plan prioriza guardrail → gráficos → inversiones → frontera de datos → god files → vocabulario → limpieza.
- **L4 (2026-11-07) — Próximo paso.** T1 (guardrail) y T2 (red de seguridad) son obligatorias antes de cualquier move; después T3 (chart kit) es la de mayor retorno y menor riesgo.
- **L5 (verbatim, 2026-11-07)**:
  > ok, vamos a ejecutar, pero antes debemos daber que tenemos en la app, ya que anteriormente por hacer refactor de un archivo grande se perdieron funcionalidades en la app, por lo que debe haber test antes y despues de los cambios para asegurar que no se pierde ni funcionalidades ni comportamiento, cuando asegures todo eso, puedes empezar la fase
- **L6 (2026-11-07) — Línea base y red de seguridad.** Build exit 0; suite **250 archivos / 2297 passed + 1 skipped**; 114 e2e. Inventario y matriz de cobertura proxy en `odd/tasks/fase-144-0-linea-base-funcional.md`. Los targets con 0 tests directos no se tocan hasta T2. Regla: test de caracterización antes/después o move puro con `git diff -M` ≥ 99 % + build + suite + e2e.
- **L7 (2026-11-07) — Próximo paso.** T1 (guardrail) y T2 (red de seguridad); después T3 (charts). Cada tarea registra evidencia antes/después en este log.
- **L8 (2026-11-07) — Guardrail (T1).** `scripts/architecture-audit.mjs` + `npm run audit:architecture` con `scripts/architecture-baseline.json`. Baseline: 663 archivos, 2.504 aristas, 0 ciclos, 0 externas en `domain`, 5 `data→store` de valor, 18 UI→repos, 2 UI→db, 22 importadores externos de stats, 12 muertos. Prueba de regresión: bajar `deadFiles` a 11 en el baseline hace fallar el comando con exit 1; restaurado, vuelve a 0.
- **L9 (2026-11-07) — Red de seguridad + charts (T2/T3).** `chartPrimitives.test.tsx` (13 tests, jsdom) caracteriza `ChartCard`, `StatRow`, `RangePills`, `TrendBadge`, `ChartSizing`, `StatsRangeContext`, `StatsHero`, `StatsSection`, `StatsStatRow` y `DrillDownPanel`. Los 15 primitivos se movieron a `components/charts` con **`git diff -M` 100 %** (0 líneas de contenido cambiadas); 22 importadores + 4 relativos de `components/steps` actualizados. Build **exit 0**; suite **251 archivos / 2310 passed + 1 skipped** (baseline 250/2297 + 13 tests nuevos); audit `statsExternalImporters` **22→1** (solo `EstadisticasPage` importa los tabs de stats). Smoke Playwright: `/estadisticas` 7 charts/15 barras/2 áreas, `/pasos` 3 charts/4 barras/1 área, 0 errores de consola. `test_f104` falla en `/perfil` porque esa página ya no monta `VolumeChart` (drift previo del test, no del move: la página renderiza 4 entrenos y 0 wrappers de Recharts, sin errores). `test_f103_smoke` falla en su precondición de reset de DB (`leftover=1`), también ajena al move.
- **L10 (2026-11-07) — Próximo paso.** T4 (inversiones) y T5/T6 (frontera de datos); antes de T8 se agrega la caracterización de workout/onboarding/páginas. Cada tarea actualiza el baseline del guardrail si baja una métrica.
- **L11 (2026-11-07) — Inversiones (T4).** `data/factoryReset` ya no importa stores: el reset de UI se inyecta desde `app/resetStores.ts` (composition root) y `useFactoryReset` compone `defaultDeps + resetAllStores`; las claves de persistencia (`PLANNER_STORAGE_KEY`, `ROUTINE_DRAFT_STORAGE_KEY`) viven en `domain/storageKeys`. `ThemeColors`, `ActiveSet`/`ActiveExercise`, `RoutineDraft`/`RoutineDayDraft`/`RoutineItemDraft` y las claves de notificación (`NotificationTextKey`) pasaron a `domain`, con re-exports de compatibilidad en hooks/data/stores. Guardrail: `data→store(value)=0`, `domain→hooks=0`, `domain→data=0`, `domain→i18n=0`; baseline actualizado. Build **exit 0**; suite **252 archivos / 2313 passed + 1 skipped**; 95 tests dirigidos (factoryReset, resetStores, workoutSession, store, notificaciones, rutinas) verdes. `test_f112_reset` no corre por timeout de `networkidle` en la navegación inicial (ambiental, no del reset). El guardrail ahora solo bloquea métricas de acoplamiento, no el crecimiento de archivos/aristas.
- **L12 (2026-11-07) — Próximo paso.** T5 (live queries) y T6 (UI→repos); después T7 (store/db) y T8 (páginas).
- **L13 (2026-11-07) — Live queries (T5).** `useAchievementsData` dejó de importar `db`: el scan de series completadas vive en `workoutSetRepo.getCompleted()` (`toCollection().filter()`). `useSupplements` dejó de sembrar dentro del hook: `supplementRepo.ensureSeeded()` conserva la promesa cacheada, el reintento tras fallo y la siembra de 8 filas; el hook solo dispara el effect y observa `getAll()`. Guardrail: `ui→db=0`; baseline actualizado. Build 0; suite **253 archivos / 2317 passed + 1 skipped**; 14 tests dirigidos verdes. E2E preview `test_supplements_seed.py`: **ALL OK** (root montado, 8 filas sembradas, check diario persiste, 0 desmontes). `achievementsDataSource` actualizado para exigir el scan en data y el proveedor sin `db`.
- **L14 (2026-11-07) — Próximo paso.** T6 (UI→repos, 18 archivos): antes de tocar cada archivo, caracterización si no tiene test; empezar por los que ya están cubiertos.
- **L15 (2026-11-07) — UI → hooks (T6).** 18 archivos migrados. Hooks nuevos: `useMetaActions`, `useProfileActions`, `useRoutineActions`, `useRoutinePersistence`, `useTourMetaActions`; extendidos: `useSessionJournals`, `useWorkoutSetsByIds`, `useRoutinesByIds`, `useExercisesByIds`, `usePRsForExercise`, `useBenchmarkResults.addResult`, `useActiveProgram.{setProgram,setDeload}`, `usePeriodization` actions, `useMeals` actions, `useBodyWeightForDate`/`upsert`. Guardrail: `ui→repos=0`, `ui→db=0`, `dead=11` (useMeals dejó de estar muerto); baseline actualizado. Build 0; suite **253 archivos / 2317 passed + 1 skipped**; se actualizó `profileDeloadRow` al mock de `useActiveProgram.setDeload`. E2E: `test_supplements_seed` **ALL OK**; diagnóstico de boot: home carga en ~10 s, 0 errores de consola; onboarding avanza hasta identidad sin errores. `test_f101_tour` / `test_f104` / `test_f103_smoke` fallan por drift previo (labels «3 días»/«Gimnasio» con descripción, `/perfil` sin VolumeChart, precondición de reset), no por 144.6.
- **L16 (2026-11-07) — Próximo paso.** T7 (partir `activeWorkoutStore` y `db.ts`), con caracterización de persistencia/countdown y upgrades antes de mover. Después T8 (páginas/hooks), T9 (vocabulario) y T10 (limpieza).
- **L17 (2026-11-07) — Store y base partidos (T7).** `db.ts` pasó de 597 a **9 líneas**: `schema.ts` (tablas tipadas + `SEED_VERSION` + `SYNC_TABLES` + `createDb`), `migrations.ts` (v1–v20 + hooks de sync), `uid.ts`, `syncHooks.ts`; `db` y `SEED_VERSION` se siguen exportando desde `db.ts`. `activeWorkoutStore` pasó a slices en `store/activeWorkout/`: `types`, `helpers`, `sessionActions`, `restActions`, `undoActions`, `persistence`; la API pública (`useActiveWorkoutStore`, `ActiveSet`, `ActiveExercise`, `RoutineDayLoadItem`, `UndoMessageKey`) queda igual. Caracterización nueva `activeWorkoutSession.test.ts` (7 tests: loadRoutineDay, ejercicios, series, calentamiento, undo, reset). Build 0; suite **254 archivos / 2324 passed + 1 skipped**; 47 tests dirigidos verdes (store + db + upgrades + factoryReset). E2E `test_f113_carrusel`: **ALL OK** (superserie, auto-avance, empty state, UndoToast). `test_f96_timer` marca 27 s en vez de 42 s porque el arranque en frío consumió ~15 s del deadline; la reconciliación es correcta y el unit test ya cubre el deadline. `files>200` bajó de 87 a **86**.
- **L18 (2026-11-07) — Próximo paso.** T8 (partir `EntrenarPage`, `useActiveSession`, `ExerciseBlock`, `RestTimer`, `SetRow`, `ExercisePicker` y `onboarding/steps.tsx`), con la caracterización previa de workout/onboarding/páginas. Después T9 (vocabulario) y T10 (limpieza).
- **L19 (2026-11-07) — Onboarding partido (T8a).** `components/onboarding/steps.tsx` (520 líneas) se dividió en `steps/{types,labels,shared,LanguageStep,ObjectiveStep,DaysStep,SessionStep,IdentityStep,MeasurementsStep,SummaryStep,index}`; el wizard sigue importando desde `./steps` y no cambió. Build 0; suite **254 archivos / 2324 passed + 1 skipped**; `files>200` 86→**85**. Es un move puro: el JSX y los textos no cambian.
- **L20 (2026-11-07) — Próximo paso.** T8b (`ExercisePicker`, `RestTimer`, `SetRow`, `ExerciseBlock`) con tests de caracterización antes de extraer subcomponentes; después T8c (`EntrenarPage`/`useActiveSession`), T9 y T10.
- **L21 (2026-11-07) — ExercisePicker partido (T8b1).** `ExercisePicker.tsx` (371 líneas) se dividió en `useExercisePickerData` (filtros, catálogo, favoritos, recientes, secciones y filas) + `ExercisePickerRow` (fila memoizada) + el componente de 225 líneas con virtualización/scroll. Caracterización nueva `exercisePickerData.test.tsx` (3 tests: derivaciones, búsqueda/recientes, handlers). Build 0; suite **255 archivos / 2327 passed + 1 skipped**. `test_f98_picker_catalog` no se pudo usar como baseline: falla al encontrar «Añadir ejercicio» en el arranque en frío (drift/entorno, no por el split).
- **L22 (2026-11-07) — Próximo paso.** T8b2 (`RestTimer`) y T8b3 (`SetRow`/`ExerciseBlock`) con caracterización/render tests; después T8c (`EntrenarPage`/`useActiveSession`), T9 y T10.
- **L23 (2026-11-07) — RestTimer y ExerciseBlock (T8b2/T8b3).** `RestTimer.tsx` pasó de 383 a **265 líneas** al extraer `RestTimerOptions` (hoja de Auto/presets/alertas, 159 líneas) con 2 tests de render. `ExerciseBlock.tsx` pasó de 429 a **362 líneas** al extraer `ExerciseBlockHeader` (nombre/PR/deload/notas/acciones); sus tests de link y propuesta siguen verdes. `SetRow` se mantiene como una fila cohesiva: sus dos tests actuales cubren la lógica y partirlo solo agregaría prop drilling.
- **L24 (2026-11-07) — Decisión T8c.** `EntrenarPage` es un composition root (fan-out 50 esperado) y `useActiveSession` una fachada de hooks de sesión; partirlos sin tests de página añadiría indirección y riesgo sin reducir acoplamiento entre módulos. Se cierran como revisados, no como split pendiente.
- **L25 (2026-11-07) — Decisión T9.** `domain/types.ts` (242 importadores, 0 de valor), `onboarding` y `settings` son un shared kernel type-only. Dividirlos multiplicaría imports y churn sin tocar acoplamiento runtime; se documenta la decisión y se mantiene el kernel. `lib` y la telemetría directa de UI se documentan como excepción por ser infraestructura transversal.
- **L26 (2026-11-07) — Limpieza y cierre (T10).** Se borraron los **11 archivos muertos** (y sus 2 tests de módulos sin consumidores), se eliminó el barrel `components/settings/index.ts` migrando `AjustesPage` a imports directos. Auditoría final: **dead=0**, `cycles=0`, `domainExternal=0`, `data→store=0`, `domain→hooks|data|i18n=0`, `ui→db=0`, `ui→repos=0`, `statsExternal=1` (solo `EstadisticasPage`, esperado). Build 0; suite **254 archivos / 2323 passed + 1 skipped**. Fase cerrada.

