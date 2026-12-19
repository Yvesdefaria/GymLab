# F115 — Equipamiento v2: clasificación, disponibilidad y catálogo

Objetivo: aplicar el mapeo de equipo aprobado, sin alterar silenciosamente matching, preferencias o datos custom. Implementación aplicada el 2026-12-04; revisión/entrega en `docs/archivo/handoffs/f115-handoff-2026-12-04.md`.
Branch: `feat/f115-equipment-v2` · Entrega: work-unit commits, sin push · Runner: `npm test` + `npm run build` + e2e Python de F66. Forecast inicial: ~200 líneas authored más catálogo generado; revisar antes de implementar.

## Specs

- **S1 — Alcance aprobado**: «corrige todo f115». En esta sesión el usuario limitó el trabajo a revisar/preparar el plan: «no hagas codigo aun» y «solo quiero que revises el plan de accion, y que quede todo muy bien explicado, para delegar esa tarea y que no de errores o malinterpretaciones». La pausa se levantó el 2026-12-04 con «ahora con f115 corregida, empieza a implementar»; la implementación está aplicada y verificada.
- **S2 — Mapeo aprobado (2026-12-04)**:
  - `fitball`: IDs `1147, 1242, 1243, 1504, 1529`.
  - `balón medicinal`: IDs `1030, 1431, 1432, 1433, 1469`.
  - `trineo`: IDs `1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653`.
  - `disco`: IDs `1272, 1414, 1415, 1507, 1508, 1559, 1727`.
  - `banda` (token existente): IDs `1033, 1581, 1801`.
  - Las otras 209 filas siguen con `otro`. No crear token genérico `rodillo`.
- **S3 — Matching**: `Exercise.equipment` representa requisitos simultáneos. `fits(required, available)` aplica subconjunto y disponibilidad vacía significa “sin filtro”. `equipmentQuery` sigue siendo coincidencia exacta (`includes`). `otro` conserva coincidencia exacta, nunca wildcard.
- **S4 — Preferencias guardadas**: `gymlab-equipment` no se limpia ni se expande automáticamente. Si una instalación antigua tiene solo `selected = ['otro']`, las 28 filas reasignadas dejarán de coincidir hasta que la persona seleccione su equipo específico. Antes de source changes, explicar este efecto y obtener confirmación explícita; no asumir que esa preferencia significa que tiene todos los equipos nuevos.
- **S5 — Presets**: `MATERIAL_PRESETS.Gimnasio` deriva de `EQUIPMENT_OPTIONS`, por lo que incluye las cuatro opciones nuevas. Los presets de casa son explícitos y no se cambian. No redefinir “doméstico”/“solo gimnasio” ni editar la regla de calidad de casa sin una decisión adicional del usuario.
- **S6 — Persistencia**: preservar IDs, slugs, `externalId`, instrucciones no aprobadas, los 209 tags `otro`, ejercicios custom, rutinas custom y preferencias. No cambiar el esquema Dexie por cambiar valores de enum. El catálogo/runtime y `SEED_VERSION` deben actualizarse como está detallado en `PLAN.md`, F115.
- **S7 — Límites**: fuera de alcance F116 (sustitución automática), ejercicios nuevos, opciones personalizadas de equipo, y cambios de UX o de prioridad del onboarding. La comparativa Fitbod/Hevy es contexto, no una fuente para copiar su enum.
- **S8 — Evidencia**: `docs/archivo/auditorias/f115-equipment-audit.md` y `.csv` registran la aprobación, los 237 registros y la paridad exacta 821/821 entre fuente ampliada y JSON runtime. Baseline total: 52 curados + 821 ampliados = 873; `otro` en 237 filas.
- **S9 — Etiquetas**: los tokens son internos; labels ES/EN propuestas: `fitball` = “Pelota de estabilidad” / “Stability ball”; `balón medicinal` = “Balón medicinal” / “Medicine ball”; `trineo` = “Trineo” / “Sled”; `disco` = “Disco de peso” / “Weight plate”. Mantener las salidas ES existentes para los nueve tokens anteriores y el label actual de `banda`.

## Tasks

- **T1 — 115.1 Inventario y aprobación del mapeo** · Ruta: inline · Estado: complete · Commit: `89881268`.
  1. Registrar versiones y total de filas.
  2. Cruzar fuente y JSON por `id + slug + externalId`.
  3. Crear inventario de cada fila `otro` con evidencia, candidato y confianza.
  4. Obtener y registrar aprobación exacta del mapeo.
  5. Mantener el espejo Engram pendiente hasta resolver la identidad del proyecto; no escribir en un proyecto ambiguo.

- **T2 — 115.2 Implementación end-to-end con TDD** · Ruta: inline ODD por defecto; superficies preparadas para delegación futura · Riesgo: item 1 (datos seed persistidos y preferencias del usuario) · Estado: **complete** · Commit: `ad4175e0`.
  1. **Preflight de solo lectura**: se confirmó que `Gimnasio` deriva de `EQUIPMENT_OPTIONS`, los presets de casa no cambian. La intersección entre los 28 IDs reasignados y los `exerciseId` de `items.ts` es vacía: el `1061` de `items.ts:1023` es un id de ítem, no un ejercicio; el delta de rutinas predefinidas es cero.
  2. **Gate de preferencias**: se conservó `selected=['otro']` sin migración; no desbloquea los 28 IDs reasignados. Cubierto en `filterExercises`.
  3. **TDD RED**: fallaron el mapeo de IDs, los conteos y los tokens/labels antes de implementar.
  4. **Vocabulario**: tokens nuevos + `banda`, `Equipment` derivado y labels ES/EN; se mantuvo la salida ES histórica de los nueve tokens anteriores.
  5. **Presentación**: `EquipmentFilter` con iconos exhaustivos; `ExerciseFilterBar` reutiliza las opciones sin cambiar semántica.
  6. **Datos**: 28 IDs reasignados, 209 conservados, sin tocar las 52 filas curadas.
  7. **Catálogo**: `exercises-v9.json` generado con 821 filas; `v8` intacto.
  8. **Versiones**: `CATALOG_VERSION='v9'`, `SEED_VERSION='32'`; sin bump de esquema Dexie.
  9. **GREEN**: focused + suite + build verdes; reseed aislado verifica `1147 → fitball`, `1002 → otro` y preservación custom.
  10. **Work-unit**: `ad4175e0`; verifier independiente **0 blockers**. Risk: item 1.

- **T3 — 115.3 Verificación y cierre** · Ruta: inline · Estado: **complete** · Commits: `ad4175e0`, `bc3685df`.
  1. Suites focalizadas y completas verdes: **287 archivos / 2494 passed + 1 skipped**; incluye los probes durables con filas reales (`filterExercisesF115Rows`) y rutinas custom (`reseederCustomRoutine`).
  2. `npm run build` limpio.
  3. E2E F66 equipamiento, rutina guiada y planificador: **ALL OK**. Se fijó español en el test de equipamiento y se adaptó el de rutina guiada al onboarding vigente de 7 pasos.
  4. Upgrade aislado verificado: custom exercise, rutinas custom y preferencia conservados; `1147` recibe `fitball`.
  5. Audit regenerado con 237 filas, 28 implementadas y 209 conservadas; PLAN y CHANGELOG actualizados. Handoff de revisión: `docs/archivo/handoffs/f115-handoff-2026-12-04.md`.
  6. Cierre: commits `ad4175e0` + `bc3685df`; verifier independiente **0 blockers**; sin push/PR.

### Allowed edit surfaces (T2)
gymlab-app/src/domain/catalog.ts
gymlab-app/src/domain/types.ts
gymlab-app/src/components/equipment/EquipmentFilter.tsx
gymlab-app/src/i18n/locales/es/routines.ts
gymlab-app/src/i18n/locales/en/routines.ts
gymlab-app/src/i18n/catalog/en.ts
gymlab-app/src/data/seed/exercisesExtra/abdomen.ts
gymlab-app/src/data/seed/exercisesExtra/antebrazo.ts
gymlab-app/src/data/seed/exercisesExtra/biceps.ts
gymlab-app/src/data/seed/exercisesExtra/espalda.ts
gymlab-app/src/data/seed/exercisesExtra/gluteo.ts
gymlab-app/src/data/seed/exercisesExtra/hombro.ts
gymlab-app/src/data/seed/exercisesExtra/pecho.ts
gymlab-app/src/data/seed/exercisesExtra/pierna.ts
gymlab-app/src/data/seed/exercisesExtra/triceps.ts
gymlab-app/src/data/catalogLoader.ts
gymlab-app/src/data/repositories/dexie/schema.ts
gymlab-app/public/catalog/exercises-v9.json
gymlab-app/tests/unit/domain/filterExercises.test.ts
gymlab-app/tests/unit/domain/routineResolution.test.ts
gymlab-app/tests/unit/domain/planDuration.test.ts
gymlab-app/tests/unit/data/catalogRuntime.test.ts
gymlab-app/tests/unit/data/reseeder.test.ts
gymlab-app/tests/unit/data/reseederCustomRoutine.test.ts
gymlab-app/tests/unit/data/equipmentMapping.test.ts
gymlab-app/tests/unit/domain/filterExercisesF115Rows.test.ts
gymlab-app/tests/unit/i18n/catalogCoverage.test.ts
gymlab-app/tests/e2e/test_f66_equipamiento.py
gymlab-app/tests/e2e/test_f66_f67_rutina_guiada.py
CHANGELOG.md
PLAN.md
docs/archivo/auditorias/f115-equipment-audit.md
docs/archivo/auditorias/f115-equipment-audit.csv
docs/archivo/handoffs/f115-handoff-2026-12-04.md
odd/tasks/f115-equipment-v2.md

### Read-only references for T2
gymlab-app/src/i18n/catalog/index.ts
gymlab-app/src/domain/equipmentMatch.ts
gymlab-app/src/domain/onboarding.ts
gymlab-app/tests/unit/domain/seedQuality.rules.ts
gymlab-app/tests/unit/domain/seedQuality.baseline.ts
gymlab-app/src/domain/routineResolution.ts
gymlab-app/src/domain/planDuration.ts
gymlab-app/src/hooks/useExerciseCatalog.ts
gymlab-app/src/store/equipmentStore.ts
gymlab-app/src/data/seed/reseeder.ts
gymlab-app/src/data/seed/exercises.ts
gymlab-app/scripts/tools/genCatalog.cjs

## Log

- **L1 (2026-12-04)** — Original request: «has una auditoria a la f115, en busca de fallos posibles, posteriormente arregla las tareas y dejalas muy bien explicadas como para que no haya fallo o equivocacion a la hora de implementarlo, si necesatas preguntarme hazlo.»
- **L2 (2026-12-04)** — Research direction: «ninguno especifica, busca como lo hacen otras app parecidas y comparalo con lo que tenemos, si tienens dudas ,pregunta»
- **L3 (2026-12-04)** — «corrige todo f115»
- **L4 (2026-12-04)** — Mapping approval: el usuario respondió «ok» a la propuesta exacta de tokens e IDs en S3; el acuerdo está limitado a ese mapeo y a conservar `otro` exacto.
- **L5 (2026-12-04)** — Baseline: 52 curados + 821 ampliados = 873; 237 filas `otro`, 0 en curados, paridad 821/821 fuente/runtime por `id + slug + externalId`.
- **L6 (2026-12-04)** — Espejo Engram pendiente: la resolución de proyecto sigue ambigua; no se leyeron ni escribieron memorias de proyecto.
- **L7 (2026-12-04)** — Scope correction: «no hagas codigo aun»
- **L8 (2026-12-04)** — Scope correction: «solo quiero que revises el plan de accion, y que quede todo muy bien explicado, para delegar esa tarea y que no de errores o malinterpretaciones»
- **L9 (2026-12-04)** — Implementación autorizada: «ahora con f115 corregida, empieza a implementar». Se aplicó el mapping aprobado, se regeneró `exercises-v9.json`, se actualizaron versiones y se verificó con build, suite y e2e.
- **L10 (2026-12-04)** — Verifier independiente sobre `ad4175e0`: **0 blockers**. Confirmó 28 reasignaciones exactas, paridad 821/821, regeneración byte-idéntica, RED real en baseline, build, focused tests, e2e F66 ×3 y preservación de rutinas custom. Se corrigieron las advisories documentales y se añadieron `filterExercisesF115Rows.test.ts` y `reseederCustomRoutine.test.ts` en `bc3685df`.
