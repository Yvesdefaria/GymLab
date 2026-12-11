# F148 T1 (S0) — Auditoría de las 29 tablas

**Estado**: completada (2026-11-14). Read-only sobre `schema.ts` (v21), `migrations.ts` (v1–v21), `syncHooks.ts`, `uid.ts`, `backfillUidV7.ts`, los 25 repositorios, `backup.ts`, `factoryReset.ts`, `reseeder.ts`, `domain/types.ts`, el spec `2026-10-31-cuentas-sync-design.md` y `PLAN.md` (F133).

**Límite**: auditoría estática. Los huérfanos y duplicados son de mecanismo, no medidos sobre una base real.

> **Actualización 2026-12-11**: la v22 quedó ocupada por F158 (`achievementClaims`, `migrations.ts:512`), así que la migración de F148 es **v23**. La tabla **30** (`achievementClaims`, fuera de `SYNC_TABLES`) **no** está cubierta por esta auditoría: entra al alcance de F148.1/148.2 al decidir su `uid` y su sync. El cuerpo de abajo es historia y no se reescribe.

## Mapa por tabla

`sync` = está en `SYNC_TABLES` (`schema.ts:69-77`). `uid` = tiene `uid` en el tipo **y** índice único `&uid` hoy.

| tabla | PK | único / uno-por-día | sync | uid hoy | FKs numéricas | riesgo principal |
|---|---|---|---|---|---|---|
| exercises | id num (seed fijo) | slug idx | no (catálogo) | no | — | reseed `clear()`+`bulkAdd`; renumerar orfana el historial |
| routines | id num (seed <10k, custom ≥10k) | slug idx | **sí** | **sí** | basedOnId→routines | uid del seed se regenera en cada reseed; ids custom colisionan entre dispositivos |
| routineDays | id num (custom ≥10k) | — | **sí** | **sí** | routineId→routines | cada edición borra y re-agrega → uid nuevo; ids reciclados |
| routineItems | id num (custom ≥10k) | — | **sí** | **sí** | routineDayId→days, exerciseId→exercises | mismo churn; exerciseId es local a la versión del catálogo |
| workouts | id num | — | **sí** | **sí** | routineId/routineDayId→routines/days | refs a filas del seed se rompen (uid cambia, ids reciclados) |
| workoutSets | id num | — | **sí** | **sí** | workoutId→workouts, exerciseId→exercises | el id del padre es local → remapeo al hacer pull |
| papers | id num | slug idx | no (catálogo) | no | — | ninguno |
| guides | id num | slug idx | no (catálogo) | no | — | ninguno |
| profile | id=1 | singleton | **sí** | **sí** | — | `userId` es un stub de instalación, no identidad de auth |
| activeProgram | id=1 | singleton | no | no (el tipo no lo tiene) | routineId→routines | `clear()`+`add` → sin tombstone ni identidad estable; routineId colgado |
| prs | **++id auto** | &[exerciseId+reps] | no (derivada) | no (campo, sin índice) | exerciseId→exercises | PK auto; reproducible → se puede tirar y reconstruir |
| exerciseAlias | **from** num | — | no | no | from/to→exercises | **nunca se lee** → mecanismo muerto |
| meta | **key** str | una fila por clave | no (allowlist) | no | — | ~30 claves que mezclan estado del dispositivo y datos del usuario |
| socialProfiles | id **str** | handle idx | no (stub) | no | — | cero consumidores |
| posts | id **str** | — | no | no | authorId→socialProfiles, workoutId→workouts | cero consumidores |
| postMedia | id **str** | — | no | no | — | cero consumidores |
| bodyWeight | id num | localDate idx, **no único** | **sí** | **sí** | — | uno por día solo por convención → 2 filas al fusionar |
| dailySteps | id num | **&localDate ÚNICO** | no | no tiene campo | — | una segunda fila del mismo día **lanza**; el merge falla |
| exerciseNotes | **exerciseId** num | PK = una por ejercicio | no | no | exerciseId→exercises | la identidad es un id del catálogo; sin uid |
| bodyMeasurements | id num | localDate idx | no | no | — | el merge por zona existe solo local |
| skinfolds | id num | localDate idx | no | no | — | ídem |
| sessionJournals | id num | upsert por workoutId | no | no | workoutId→workouts | el borrado en cascada existe; insert remoto necesita remapeo |
| benchmarkResults | id num | — | no | no | exercise = **string** enum | hecho de usuario que no sincronizaría |
| foods | id num | — | no | no | — | solo se guardan comidas *custom*; los ids chocan con `FOOD_SEED` 1..N (`useFoods.ts:26-27`) |
| mealEntries | id num | localDate+mealType idx (muchas/día) | no | no | items[].foodId→foods | foodId colgado; los macros están snapshoteados y sobreviven |
| supplements | id num | — | no | no | — | los defaults se siembran **por dispositivo** → duplicados al fusionar |
| progressPhotos | id num | localDate idx | no (fuera de alcance) | no | — | base64 pesado; uno por día por convención |
| workoutTemplates | id num | — | no | no | — (ejercicios inline) | ids custom colisionan entre dispositivos |
| periodizationPlans | id num | `isActive` no forzado | no | no | — | 2 filas activas después del merge |

## Respuestas a S0

**(a) ¿Cada fila puede recibir un `uid` sin colisión? Sí, mecánicamente.** v7 da 62 bits aleatorios + contador; la colisión entre dispositivos es despreciable. Límites reales:
- Solo **7 de 29** tablas tienen `uid` en el tipo e índice `&uid`; las otras 22 necesitan versión nueva de Dexie + cambio de tipos (`schema.ts:36-66` vs `migrations.ts:465-489`). `backfillUidV7` recorre solo `SYNC_TABLES` (`backfillUidV7.ts:10`).
- Los singletons pueden recibir uid, pero el uid no aporta semántica si la clave de merge es natural: `profile`=1, `activeProgram`=1, `meta.key`, `exerciseNotes.exerciseId`. `activeProgramRepo.set` hace `clear()`+`add` (`activeProgramRepo.ts:14-15`), así que el uid cambia en cada activación y la fila vieja no recibe tombstone.
- El riesgo no son los bits: es la **identidad duplicada** — la misma fila lógica con dos uids (suplementos sembrados por dispositivo, CSV deduplicado por dispositivo) o el restore pisando por PK numérica (`backup.ts:212-217`). Al revés, el mismo uid con otra PK local aborta el `bulkPut` completo por el índice único.

**(b) ¿Las FKs numéricas sobreviven a la migración? Sí. A un merge, no.**
- v18 solo agrega `uid`/`updatedAt` (`migrations.ts:477-489`); v21 solo reescribe `uid` (`506-508`). Ningún id se renumera → toda FK sobrevive al upgrade.
- Todos los ids son `max(id)+1` (`base.ts:18-23`) y las rutinas/días/ítems custom arrancan en `CUSTOM_ID_BASE=10000` en **cada** dispositivo (`routineRepo.ts:10-14, 74`). Dos dispositivos creando una rutina custom cada uno producen id 10000 → colisión garantizada con hijos colgados del padre equivocado.
- `exerciseId` solo vale para la misma versión de catálogo. `exerciseAlias` no lo escribe ni lo lee nadie (solo aparece en `schema.ts:48`, `migrations.ts:445` y `backup.ts:39`).
- **Las rutinas del seed no se pueden referenciar por uid**: el reseed hace `clear()`+`bulkAdd` (`reseeder.ts:60-71`) y el hook `creating` asigna uid nuevo (`syncHooks.ts:12`). Los ids de los días del seed son literales del código, estables *como números*: `slug` + `dayIndex` es la única referencia viable (coincide con D7 del spec).

**(c) ¿Huérfanos y duplicados?**
- Huérfanos: (1) `activeProgram.routineId` cuelga al borrar una rutina custom — `deleteRoutine` no toca `activeProgram` (`routineRepo.ts:109-114`, UI `RutinaDetailPage.tsx:123-126`); (2) `workouts.routineDayId` se re-apunta solo al editar una rutina porque los días se borran y re-agregan con ids reciclados (`routineRepo.ts:45-51, 103-105`); (3) cualquier renumeración de `exerciseId` orfana `workoutSets`, `routineItems`, `exerciseNotes`, `prs`.
- Duplicados: (4) las tablas por día salvo `dailySteps` admiten dos filas del mismo día — `upsertByDate` es read-then-write fuera de transacción y el índice no es único (`base.ts:28-46`); (5) `supplements` siembra defaults cuando la tabla está vacía, así que cada dispositivo que sincroniza su seed crea otra copia (`supplementRepo.ts:7-15`); (6) `importWorkouts` deduplica por firma de contenido local (`importWorkouts.ts:34-38, 90-94`) → el mismo CSV en dos dispositivos son dos "hechos".

## Blockers para F148

1. **La v21 ya está tomada** por F147 (`migrations.ts:506-508`; el test de F147 afirma `verno 21`). La migración de F148 es **v22**.
2. **El doc decía “esquema v20”**: el esquema real es v21.
3. **El hook `creating` pisa `updatedAt` siempre** (`syncHooks.ts:11-13`). Restore, reseed y cualquier `bulkAdd` marcan toda fila como editada *ahora* → un backup importado gana todo conflicto LWW y, con outbox, encola la base entera. `bulkPut` sobre filas existentes hace lo mismo vía `updating`.
4. **`clear()` en cuatro lugares que necesitan semántica de borrado**: `activeProgramRepo.ts:14`, `backup.ts:213`, `reseeder.ts:60-65`, `factoryReset.ts:99`. Ninguno dispara hooks `deleting` → no hay tombstones. Confirmada la premisa de C5.
5. **`&uid` único + `bulkPut`** en import (`migrations.ts:469-475`, `backup.ts:216`) aborta la transacción si el mismo uid llega con otra PK.
6. **22 tablas sin plomería de uid** (`schema.ts:69-77` lista 7).
7. **`dailySteps` lanza en vez de fusionar** (`migrations.ts:348`, `stepRepo.ts:41-56`).
8. **“Un solo plan activo” es solo código** (`periodizationRepo.ts:15-18`) y la UI toma el primero (`usePeriodization.ts:7`); dos dispositivos → dos activos.
9. **`profile.userId` se genera con `newUid()`** (`profileRepo.ts:13`) y no es identidad de auth; el spec ya lo llama stub.
10. **El spec asume campos que no existen**: `exerciseSlug` en `workoutSets`/`routineItems`/`exerciseNotes`, `visibility` en `workouts`/`routines` (no están en `domain/types.ts`).
11. **Los suplementos del seed no se distinguen de los del usuario** (sin flag `isSeed`), así que “unión por uid” los duplica.

## Mapa a C1–C14

| Decisión | Estado según la auditoría |
|---|---|
| C1 cambio de cuenta | Hecho de código: una sola base sin scope (`schema.ts:79`), sin outbox/cursor/partición. **Decisión de producto.** |
| C2 FKs al seed | Hechos: las FKs sobreviven al upgrade pero no a un merge; los uid del seed son inestables → traducir todo a uid es imposible. **Regla final: diseño.** |
| C3 singletons | Hechos: sin uid estable para `activeProgram`; `meta`/`exerciseNotes` se identifican por clave. **Decisión de diseño.** |
| C4 tablas por día | Hechos: solo `dailySteps` está forzado. **Regla de merge: producto.** |
| C5 restore de backup | Hechos: sin tombstones en `clear`; `updatedAt` se pisa. **Regla: producto.** |
| C6 revisión/cursor | Fuera de alcance: no hay código que auditar. |
| C7 tombstone vs edición | Fuera de alcance: no existe código de tombstones. |
| C8 `isActive` | Hechos: dos activos posibles; la UI toma el primero. **Regla: producto.** |
| C9 compra anónima | Fuera de alcance (billing/M4). |
| C10 identidad en telemetría | Fuera de alcance (producto/legal); el código solo muestra el stub `userId`. |
| C11 stub social | **Respondida**: `socialRepo` no tiene consumidores (solo `repositories/index.ts:12`); `remoteId`/`syncedAt` sin uso. |
| C12 Auto Backup apagado | **Respondida**: `AndroidManifest.xml:25` `allowBackup="false"`. |
| C13 titular de la política | Fuera de alcance (legal). |
| C14 borrado de cuenta en Play | Fuera de alcance. |
