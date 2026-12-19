# F148.5 — Migración v23 sin pérdida (diseño)

**Estado**: aprobado por el usuario el 2026-12-12 («Aprobado»). Grill omitido por recomendación del agente («lo que me recomiendes»): las decisiones de fondo ya se estresaron en F148.2 y cada unidad lleva review nativo + verificador.
**Fuentes**: `odd/tasks/fase-148-2-decisiones.md` (C2, C3, C4, C5, extra `achievementClaims`), `PLAN.md` 148.5, exploración del código del 2026-12-12 (citas abajo).

## Objetivo

Preparar la base local para sincronizar (F150) **sin perder un solo dato**: identidad estable en las tablas que van a viajar, un registro por día donde C4 lo exige, referencias al catálogo que sobreviven a otro dispositivo, restauración que no falsea fechas y `meta` partida. Todo con un backup automático previo.

## Hechos del código que condicionan el diseño

| Hecho | Evidencia |
|---|---|
| Las versiones se declaran en una sola función; la última es v22 (solo declara `achievementClaims`) | `src/data/repositories/dexie/migrations.ts:14`, `:508`, `:512-514` |
| `SYNC_TABLES` = 7 tablas; `backfillUidV7` solo pone `uid`, no `updatedAt` | `schema.ts:71-79`, `src/data/migrations/backfillUidV7.ts:10-19` |
| El hook `creating` pisa siempre `updatedAt` | `syncHooks.ts:10-22` |
| `bodyMeasurements`, `skinfolds`, `dailySteps` no tienen `uid` ni `updatedAt` | `src/domain/types.ts:178-183`, `:197-205`, `:289-297` |
| Peso, medidas y pliegues se escriben con upsert por día; `dailySteps` ya tiene `&localDate` | `base.ts:28-48`, `migrations.ts:381` |
| Los duplicados por día solo entran por `importBackup` en modo merge (`bulkPut` por id) | `src/data/backup.ts:203-278` |
| Un índice único sobre datos duplicados aborta la versión **antes** del `upgrade` | comportamiento de IndexedDB/Dexie: el índice se crea en la transacción `versionchange` |
| `exportBackup` no puede correr dentro de un `upgrade` y descargar necesita gesto del usuario | `backup.ts:68-79`, `:121-137` |
| No existe backup previo a migraciones; un fallo de upgrade aparece en `SeedingGate` cuando ya ocurrió | `seedingStore.ts:37-43`, `components/layout/SeedingGate.tsx:14-32` |
| Entrenos y programa activo guardan ids numéricos del catálogo; las rutinas sembradas tienen `slug` y los días `dayIndex` | `types.ts:105-106`, `:349-352`, `:55`, `:75-76` |
| `activeProgramRepo.set` hace `clear()`+`add` (identidad inestable) | `activeProgramRepo.ts:12-15` |

## Diseño por unidades

Cada unidad es un commit propio, con TDD, `assess` con `escalate` item 1, review nativo y verificador independiente. El orden importa: **(a) primero**, porque protege a todas las demás.

### (a) Backup automático previo a cualquier migración

- Antes del primer acceso a `db`, abrir `GymLabDB` en **modo dinámico** (`new Dexie('GymLabDB')` sin `version()`): lee la versión instalada sin migrar.
- Si la versión instalada es **menor** que la del código y mayor que 0, copiar todas las tablas a una base aparte `GymLabBackup` (tabla `snapshots`: `id`, `fromVersion`, `toVersion`, `createdAt`, `tables`). Se conservan las **2** copias más recientes.
- Si la copia falla (cuota, error de IDB): **no se migra**. Se muestra el gate de error con «Descargar copia» (export desde el handle dinámico, con el gesto del usuario) y «Continuar igual» después de descargar. La app nunca migra sin una copia, salvo que el usuario la haya descargado.
- Ajustes → Datos ofrece «Descargar copia previa a la actualización» mientras exista un snapshot.
- Vale para v23 y para todas las migraciones futuras.

### (b) v23: identidad para las tablas que van a sincronizar

- Nueva constante en `domain/` `SYNCABLE_TABLES` = las 7 de `SYNC_TABLES` + `bodyMeasurements`, `skinfolds`, `dailySteps`, `mealEntries`, `foods`, `sessionJournals`, `benchmarkResults`, `periodizationPlans`, `workoutTemplates`, `supplements`, `achievementClaims`.
- **Fuera, por decisión**: `progressPhotos` (el usuario: «Todo menos las fotos, por ahora»; quedan en el teléfono y en el backup), los singletons por clave natural (`profile` se mantiene como está, `activeProgram`, `exerciseNotes`, `meta`: C3), el catálogo (C2), `prs` (se reconstruye), `posts`/`socialProfiles` (función no activa; decisión del agente, revisable).
- v23 agrega `&uid, updatedAt` a los índices de las tablas nuevas y su `upgrade` hace `uid ??= newUid()` y `updatedAt ??= createdAt | localDate | now` (patrón de v18, `migrations.ts:467-491`).
- `installSyncHooks` cubre `SYNCABLE_TABLES`.

### (c) Un registro por día (C4)

- v23 `upgrade`: en `bodyWeight`, `bodyMeasurements` y `skinfolds`, por cada `localDate` con más de una fila se conserva la de `updatedAt` (o `createdAt`, o `id`) más reciente y se borran las otras. Las borradas **ya están en el snapshot de (a)**; además se registran en `meta` (`migrationV23Dropped`: conteo por tabla) para poder mostrarlo.
- **v24** agrega `&localDate` a esas tres tablas (en v23 aún no se puede, ver hechos).
- `importBackup` en modo merge pasa a hacer upsert por `localDate` en las tablas con una fila por día, para que no vuelvan a entrar duplicados.
- `mealEntries` queda fuera: varias comidas por día son hechos distintos.

### (d) Referencias al catálogo (C2)

- v23 `upgrade`: en `workouts` con `routineId < CUSTOM_ID_BASE`, agregar `routineSlug` (de `routines.slug`) y `dayIndex` (de `routineDays.dayIndex`); igual en `activeProgram` (`routineSlug`).
- Los escritores (store del entreno activo, `activeProgramRepo`) guardan `routineSlug`/`dayIndex` al crear.
- Si el id no existe en el catálogo actual, se deja sin slug y se registra en `meta` (`migrationV23Unresolved`); nunca se borra el entreno.

### (e) Restaurar sin falsear fechas (C5)

- El hook `creating` sigue poniendo `updatedAt = now` por defecto.
- Solo una restauración explícita conserva el `updatedAt` provisto: `importBackup` corre dentro de una transacción marcada (p. ej. `Dexie.currentTransaction` con una marca propia) que el hook reconoce. Cualquier otro alta sigue estampando la hora actual.

### (f) `meta` partida (C3)

- `domain/metaKeys.ts`: `SYNCED_META_KEYS` y `DEVICE_META_KEYS`, con todas las claves que hoy se escriben (inventario del 2026-12-12).
- Test: recorre el código y falla si aparece una clave de `meta` que no está en ninguna de las dos listas.
- No toca datos.

## No objetivos

Subir datos a Supabase (F150), base por cuenta (148.4/148.6), sincronizar fotos, UI nueva salvo el gate de backup y el botón de descarga.

## Riesgos y cómo se cubren

| Riesgo | Cobertura |
|---|---|
| Perder filas al deduplicar | Snapshot previo obligatorio (a) + conteo en `meta` + test con base v22 real |
| Migración a medias | Dexie corre `upgrade` en una sola transacción `versionchange`; test de fallo inyectado |
| Cuota insuficiente para el snapshot | No migrar sin copia; gate con descarga manual |
| Fechas falseadas al restaurar | (e) con test de alta normal vs restauración |
| Una clave nueva de `meta` que viaja por error | Test de clasificación de (f) |
