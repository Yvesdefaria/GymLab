# Fase 160 — Errores reales y Ola 1 de desacoplamiento

Implementación de lo que encontró el repaso de solo lectura (`docs/auditoria-2026-12/07-acoplamientos-evidencia.md`, auditoría 2026-12 frente 160.A) y de la Ola 1 (contratos y fuentes únicas). Rama `refactor/fase-160-ola1` desde `chore/saneamiento-proyecto` (`3294ce9b`). Cada error con su test RED antes del arreglo; un commit por tarea; lo que toca datos (riesgo ítem 1) va solo en su commit.

## Specs

- **S1** (L1) — «Errores reales + Ola 1 (recomendada)»: «Primero los 9 errores (4 de la auditoría + 5 nuevos) con test cada uno, después los contratos de bajo riesgo».
- **S2** (L1, D-1) — meta de pasos por defecto: «7000 en las dos pero se cambia al modificar la meta en la app».
- **S3** (L1, D-2) — idioma por defecto del widget en vivo: «Usar el idioma del producto (recomendada)»: «El widget toma el mismo idioma por defecto que la app (inglés) hasta recibir el elegido por el usuario».
- **S4** (L1, D-3) — módulos de cuentas sin cablear: «Conservarlos como pendientes (recomendada)»: «Se quedan en el código, el control los acepta explícitamente como «esperan F148» y vuelve a verde».
- **S5** (07-acoplamientos-evidencia.md §2 y auditoría README) — los 9 errores: clave i18n `session.repsPesoCorporal` inexistente; GPS de cardio sin `clearWatch` efectivo (`useCardioTracking.ts:176`); meta por defecto 7 000 vs 10 000 (`WidgetRender.java:32`); `public/test-animations.html` publicado en producción; `saveWorkoutSession` fuera de transacción; reconstrucción de PRs con otro criterio de serie de trabajo (`rebuildPrsAndVolumes.ts:21`); carrera en `useSettings().update`; foto restaurada con fecha UTC (`usePhotoRestore.ts:27`); posible duplicación de suplementos seed al «Añadir copia».
- **S6** (07 §4 Ola 1) — registro único de tablas con `MergeHandlers` tipados; `MetaKey` y `STORAGE_KEYS` tipadas con reset derivado; contrato web↔nativo en `contracts/native/*.json` con tests Vitest y JVM; capas limpias (`AppLanguage`/`TimeFormat` a contratos, `lib` sin `data`/`domain`, `i18n` sin seeds) y guardrail ampliado; predicado único de serie de trabajo.

## Tasks

- [x] T1 (S5) — worker A · errores de UI: i18n `repsPesoCorporal`, GPS `clearWatch`, fecha local de foto restaurada, carrera de `useSettings` · c43dbb83
- [x] T2 (S5) — worker B · errores de datos · a5d2708b (riesgo ítem 1)
- [x] T3 (S2, S3, S5) — worker C · Android/plataforma: meta 7 000 alineada y seguida desde la app, idioma por defecto del widget, `test-animations.html` fuera de producción · 428f9bb9
- [x] T4 (S4) — inline · baseline de `audit:architecture` acepta los 5 módulos de cuentas como «esperan F148» · 07134871
- [x] T5 (S6) — registro único de tablas + `MergeHandlers` tipados · 9fb1a075 (riesgo ítem 1)
- [x] T6 (S6) — `MetaKey` y `STORAGE_KEYS` tipadas · 665d8a8b
- [x] T7 (S6) — contrato web↔nativo `contracts/native` · 000355a4
- [x] T8 (S6) — capas limpias + guardrail ampliado · afc594c0
- [x] T9 (S1) — verificación final contra la línea base de la Fase 160 (L4)

## Log

- **L1** (usuario, 2026-12-19, respuestas): «7000 en las dos pero se cambia al modificar la meta en la app»; idioma del widget «Usar el idioma del producto (recomendada)»; módulos de cuentas «Conservarlos como pendientes (recomendada)»; inicio «Errores reales + Ola 1 (recomendada)». Pedido previo: «ok, documenta todo, y ahora vamos en busqueda de acomplamientos en el codigo del proyecto, para optimizarlo, este repaso sera read only , cuando tengamos la evidencia ya podemos actuar sobre los posibles cambios».
- **L2** (pendiente de decidir más adelante, Ola 2): D-4 retirar la rama `importBackup({ mode: 'merge' })` muerta.
- **L3** (T1–T4): T1 `c43dbb83` (4 errores de UI con test RED→GREEN); T3 `428f9bb9` (meta 7 000 nativa y la app sigue empujando la meta elegida; widget arranca en inglés; `test-animations.html` a `tests/e2e/fixtures/` y fuera de `dist/`); T4 `07134871` (`PENDING_WIRING` en `architecture-audit.mjs`, audit en verde). T2 (riesgo ítem 1): `saveWorkoutSession` en una transacción; reconstrucción de PRs con `isRecordCandidate` (la verificación halló que el primer arreglo aceptaba reps < 1); suplementos seed emparejados por definición completa (nombre + dosis + frecuencia), uid primero, propios homónimos conservados y seeds ya duplicados insertados sin bloquear (dos verificaciones independientes encontraron 3 + 1 defectos, todos con test RED→GREEN). Suite: 3089 | 1, tsc 0, lint 0; Android 137/0.
- **L4** (T5–T9, 2026-12-20): T5 `9fb1a075` (registro único de tablas, `MergeHandlers` tipados; verificador: listas idénticas y 20 000 planes de merge iguales a HEAD; test de órdenes sin repetidos), T6 `665d8a8b` (33 claves `meta` y 14 de storage tipadas, reset derivado, guardas que muerden), T7 `000355a4` (`contracts/native` + tests Vitest y JVM que muerden), T8 `afc594c0` (`src/contracts`, sin capas invertidas, audit con 7 direcciones nuevas; deuda Ola 2: UI→data 15, UI→@capacitor 6). Verificación final en `limpiezaproyecto/_verificacion-ola1-2026-12-20/`: vitest 358 archivos, 3125 | 1; tsc, lint, audit y build 0; `dist/` = F160 salvo `test-animations.html` fuera y chunks renombrados por los módulos movidos; Android 145/0 y `assembleDebug` OK; e2e: pasan migración, pasos, claims, builder, logger y animaciones; fallan igual que la base los 4 preexistentes (achievement_modal, tour_achievement_modal, router_smoke_empty_db, factory_reset).
- **L5** (usuario, 2026-12-20): D-4 resuelto — tras la investigación (misma función que «Añadir copia», nunca conectada a la UI) eligió «Retirarla (recomendada)»; se hace en la Ola 2 (`odd/tasks/fase-160-ola2.md`).
