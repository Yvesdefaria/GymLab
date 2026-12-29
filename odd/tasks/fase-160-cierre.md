# Fase 160 — Cierre de pendientes (160.B, 160.D, 160.F y §160.P)

Rama `fix/f160-unidades-y-fechas` (apilada sobre `feat/f148-8-reset-cuenta`). Sin push ni merge sin OK del dueño.

## Tasks

- [x] T1 (160.F) libras y fechas locales — `de5f0517`
- [x] T2 (160.F) nombre accesible en 13 campos, ficha de técnica como diálogo que se cierra con Atrás/Escape, y guarda `formFieldNames.test.ts` — `6ba71f68`
- [x] T3 (P2) retirar cuatro hooks sin uso (registro abajo)
- [x] T4 `liveHeartRatePageRender` fallaba de forma intermitente: se precarga el módulo diferido del chip antes de medir (L3)
- [ ] T5 resto de P2/P3, documentación y decisiones del dueño

## Registro de código retirado (T3, 2026-12-28)

**Por qué**: la Ola 3 (07c H4) pasó a una sola lectura compartida. Antes cada pantalla abría su propia consulta viva sobre las mismas tablas, así que un cambio disparaba varias lecturas completas. Tras migrar a los consumidores, estos hooks quedaron «por compatibilidad» sin ninguno. Dejarlos invita a volver a la lectura duplicada.

| Retirado | Qué hacía | Lo sustituye | Se conserva en el mismo archivo |
|---|---|---|---|
| `usePRs()` — `src/hooks/usePRs.ts` | `useLiveList(prRepo.getAll)` + `derivePrIndexes`: `prs`, `bestPrs`, `prMap`, `prByKey`, `prMaxWeight` | `useTrainingStats()`: el proveedor llama al mismo `derivePrIndexes` | `derivePrIndexes`, `usePRsForExercise` |
| `useStreak(daysPerWeek?)` — `src/hooks/useStreak.ts` | `useLiveList(workoutRepo.getAll)` + `calcStreak` | `useTrainingStats()`, con `streakFromWorkouts` (mismo cálculo) | `streakFromWorkouts` |
| `useWorkouts()` — `src/hooks/useWorkouts.ts` | `{ workouts }`, lista completa viva | `useTrainingStats()` | `useWorkout(id)` |
| `useWorkoutSets()` — `src/hooks/useWorkoutSets.ts` | `{ sets }`, todas las series vivas (también incompletas) | `useCompletedSets()` (solo completadas) | `useWorkoutSetsByIds(ids)` |

**Comprobado**: ninguna referencia en `src/` ni en tests salvo la lista de permitidos de `exerciseCatalogSharing.test.ts` (entradas quitadas: si alguien los recrea con `getAll()`, esa prueba falla) y pruebas que ya prohibían usarlos. `tsc`, lint, arquitectura, 3857 tests y 5 e2e.

**Cómo volver atrás**: `git show 6ba71f68:gymlab-app/src/hooks/usePRs.ts` (igual para los otros tres) o revertir el commit `refactor(hooks): remove four unused full-table readers`. Antes de restaurar: un consumidor nuevo que necesite series **incompletas** no las tiene en `useCompletedSets()`; conviene ampliar el proveedor y no reabrir otra lectura completa.

## Log

- **L1** (2026-12-28): «vamos a continua por f160». Repaso de solo lectura de qué sigue vigente. Ya resuelto y sin marcar en PLAN: acceso UI→datos, sondas e2e sin asserts, tests Android de plantilla/«Probe», Site map/TabBar, estado global de `healthSyncController`.
- **L2** (2026-12-28): sobre el retiro: «ok, si no tienen uso , hazlo, pero documenta por que lo quitas, que hacia y que lo sustituye, asi en caso de retroceder , se tiene todo el contexto, motivos, etc, despues continua con lo que hacias». **Regla para futuros retiros**: misma tabla y forma de volver atrás.
- **L3** (2026-12-28): T4 falló 2 veces en pasadas completas y nunca aislada, ni con 20 procesos cargando el equipo; la línea exacta no quedó registrada. Causa probable: la primera transformación del módulo diferido agotaba los 10 s de `findByRole` compitiendo con toda la suite. Tras precargarlo, 2 pasadas completas con 3857 bien. Si reaparece, guardar el log antes de repetir.
