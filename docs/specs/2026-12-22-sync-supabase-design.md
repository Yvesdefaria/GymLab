# F150 — Sincronización con Supabase: tablas, seguridad y motor (diseño)

Fecha: 2026-12-22 · Estado: **diseño para aprobar (T2 de `odd/tasks/fase-150-sync-diseno.md`)** · No hay código de sync escrito ni migración aplicada.
Fuentes de verdad: `odd/tasks/fase-148-2-decisiones.md` (C1–C15), `odd/tasks/fase-150-sync-multidispositivo.md` (S1–S6, Log L1–L9), `odd/tasks/fase-149-offline-real.md` (S1–S6), `odd/tasks/fase-150-sync-diseno.md` (S1–S4), `PLAN.md` Fases 148–150, `docs/specs/2026-12-12-migracion-v23-design.md`, `docs/specs/2026-12-13-motor-identidad.md`, `docs/specs/2026-10-31-cuentas-sync-design.md` (donde choque con C1–C15, ganan C1–C15).
Evidencia de código: citas `ruta:línea` tomadas el 2026-12-22 sobre `gymlab-app/`.
Hechos web verificados el 2026-12-22 (§10).

## 1. Intención y garantías

La cuenta existe para que **los datos estén en todos los dispositivos**. El servidor es una copia y un repartidor de cambios; la app sigue siendo local-first y funciona sin red (F149). Este documento diseña:

1. qué datos viajan y con qué identidad;
2. el esquema de Postgres, las políticas RLS y la validación del servidor;
3. el motor cliente: cola de salida, subida, bajada por cursor y aplicación de cambios remotos;
4. la primera subida al iniciar sesión;
5. el presupuesto del plan gratis y cuándo avisar para pasar a Pro;
6. las pruebas de seguridad;
7. las unidades de implementación y las decisiones que debe cerrar el owner.

**Garantías que debe cumplir (S1–S4, L1–L9 de F150):**

- **Nadie pierde datos**: toda escritura local entra en la cola y no se descarta en silencio (149 S4/T4); un fallo queda visible en Ajustes y se puede exportar (PLAN 149.4).
- **Convergencia sin UI de conflictos** (S4, F150 L2): entre edición y edición o edición y borrado gana **lo más reciente según la hora del dispositivo** (`updatedAt` / `deletedAt`), empate → **gana el borrado** (C7). El servidor **recorta** toda hora futura (C7, mitigación 2). El reloj del servidor no decide conflictos.
- **Descarga por cursor sin relojes**: el cursor es el **número de revisión** que asigna el servidor en cada insert **y** cada update; el cliente lo avanza solo con el pull (C6).
- **Borrados que no resucitan** (S3): un borrado viaja como marca (`deleted` + `deleted_at`), nunca como ausencia.
- **Idempotencia** (S4): subir dos veces la misma fila o repetir un pull no cambia nada.
- **Ningún disparador interrumpe un entreno en curso** (S6, F150; `activeWorkoutStore`).
- **Dos dispositivos con la misma cuenta convergen** al mismo estado de datos de usuario (proyección normalizada por identidad), sin FKs huérfanas (PLAN 150.5).

**Fuera de alcance**: fotos de progreso (decisión del usuario: «Todo menos las fotos, por ahora», PLAN 148.5), social (C11), tiempo real/websockets (la spec original D5/D8 ya lo descartó; se usa pull por cursor), CRDT, UI de conflictos, sync en segundo plano del sistema operativo, compras (C9).

## 2. Qué viaja y qué nunca viaja

### 2.1 Tablas sincronizables: `SYNCABLE_TABLES` (18)

Fuente única: `gymlab-app/src/domain/tableRegistry.ts:65` (`TABLE_POLICY`), `:162` (`SYNCABLE_TABLES`), `:166` (`PER_DAY_TABLES`). Todas tienen `uid` v7 y `updatedAt` mantenidos por los hooks (`gymlab-app/src/data/repositories/dexie/syncHooks.ts:33-58`) e índices `&uid, updatedAt` (v18, v22, v23: `migrations.ts:471`, `:516`, `:524`).

| Orden | Tabla | Identidad (C3/C4/extra) | Por día | Notas para el cable |
|---|---|---|---|---|
| 1 | `workouts` | `uid` | no | `routineSlug` + `dayIndex` ya persistidos para rutinas del catálogo (C2, `catalogRefs`); `totalVolume` no viaja; `muscleSnapshot`/`planSnapshot` sí (se remapean por slug) |
| 2 | `workoutSets` | `uid` | no | FK → `workouts` por `uid`; `exerciseId` + `exerciseSlug` derivado al enviar |
| 3 | `routines` | `uid` | no | **solo propias**: `isCustom` o `id >= CUSTOM_ID_BASE` (`domain/catalogRefs.ts:6`); las del seed nunca suben |
| 4 | `routineDays` | `uid` | no | solo las de rutinas propias |
| 5 | `routineItems` | `uid` | no | FK → `routineDays` por `uid`; `exerciseId` + `exerciseSlug` |
| 6 | `bodyWeight` | `localDate` (C4) | sí | `&localDate` desde v24 (`migrations.ts:576`) |
| 7 | `profile` | singleton (C3) | no | clave natural `1`; `id`, `uid` y `userId` del payload no viajan |
| 8 | `bodyMeasurements` | `localDate` (C4) | sí | `&localDate` v24 |
| 9 | `skinfolds` | `localDate` (C4) | sí | `&localDate` v24 |
| 10 | `dailySteps` | `localDate` (C4) | sí | `&localDate` desde v13; `syncedAt` es marca del dispositivo, no viaja |
| 11 | `mealEntries` | `uid` | no | ítems con `foodKey` + macros propios (autocontenidos); `foodId` de alimentos propios se remapea por `foodKey` |
| 12 | `foods` | `uid` | no | solo alimentos propios (el catálogo `FOOD_SEED` es virtual, `domain/nutrition.ts:8`) |
| 13 | `sessionJournals` | `uid` | no | FK → `workouts` por `uid` |
| 14 | `benchmarkResults` | `uid` | no | `exercise` es enum de texto, sin FK |
| 15 | `periodizationPlans` | `uid` | no | ver C8 en §2.2: `isActive` deja de viajar como booleano |
| 16 | `workoutTemplates` | `uid` | no | **solo propias**: `isBuiltIn === true` nunca sube (como en `identityMerge.ts:560`) |
| 17 | `supplements` | `uid` o `seed:<slug>` | no | los 8 de `SUPPLEMENT_SEED` (`domain/supplements.ts:6`) se identifican por su nombre+dosis+frecuencia (misma regla que `identityMerge.ts:71`), para no duplicarlos entre dispositivos |
| 18 | `achievementClaims` | `claimKey` (extra C3) | no | índice `&claimKey` y `&uid` desde v22 (`migrations.ts:516`) |

### 2.2 Filas únicas por clave natural y `meta` sincronizada (C3, C8)

No están en `SYNCABLE_TABLES` porque no tienen `uid` estable (C3), pero **sí sincronizan** por clave natural — la decisión C3 es cómo viajan, no que queden fuera; `planIdentityMerge` ya las fusiona (`identityMerge.ts:423-467`).

| Origen | Clave en el cable | Estado hoy | Requisito |
|---|---|---|---|
| `profile` | `1` (singleton) | ya en `SYNCABLE_TABLES`, con `updatedAt` | — |
| `activeProgram` | `1` (singleton) | sin `uid`/`updatedAt`; `set()` hace `clear()`+`add` (`activeProgramRepo.ts:12-22`) | **v25**: agregar `updatedAt` a la fila al escribir (o derivar de `createdAt` para filas viejas) |
| `exerciseNotes` | `ex:<exerciseId>` | `updatedAt` obligatorio; upsert por `exerciseId` (`exerciseNoteRepo.ts:17-26`) | — |
| `meta` (solo `SYNCED_META_KEYS`) | `key` | `MetaRow` no tiene `updatedAt` (`domain/types.ts:428-431`); `mergeMeta` solo inserta claves ausentes (`identityMerge.ts:455-467`) | **v25**: `updatedAt` en las filas de `meta` sincronizadas; sin él no hay C7 (se perdería toda edición de nombre/objetivo) |

**Claves de `meta` que viajan (15, `domain/metaKeys.ts:108`)**: `profileName`, `heightCm`, `bodySex`, `birthDate`, `stepsGoal`, `strideLengthCm`, `onboardingAnswers`, `onboardingDone`, `exerciseFavorites`, `routineFavorites`, `periodization.activeUid` (C8) y las cuatro de contadores de logros de S13/U7: `achievementCumulativeBase`, `achievementPrBase`, `achievementPolicyActivation`, `achievementClaimsActivatedAt`. Lista cerrada: una clave nueva no sincroniza hasta agregarla a la allowlist (`metaKeys.ts:2-3`), y el servidor tiene su propia copia validada (§3.4).

**C8 pendiente de cablear (`periodization.activeUid`)**: hoy `periodizationPlans.isActive` es un booleano por fila y `identityMerge` lo resuelve dejando activo el más reciente (`identityMerge.ts:484-500`); con dos dispositivos los booleanos pueden quedar en `true` en dos planes distintos. Antes de encender la sync de `periodizationPlans`, la unidad U2 agrega la clave sincronizable `periodization.activeUid` (C8) y `isActive` pasa a derivarse. Mientras tanto el servidor no arbitra esto: es una regla de datos, no de transporte.

### 2.3 Qué nunca viaja

| Excluido | Motivo | Evidencia |
|---|---|---|
| `progressPhotos` | Decisión del usuario: «Todo menos las fotos, por ahora»; son base64 pesados y romperían el presupuesto de 500 MB / 5 GB | PLAN 148.5; `syncableTables.ts:2-4` |
| `avatarUri` (clave de `meta`) | Es una foto local; misma decisión | `metaKeys.ts:89` |
| `DEVICE_META_KEYS` (23 claves: `settings` —idioma, consentimiento—, `theme`, `palette`, `seedVersion`, `accountCohort`, tours/tips, salud, notificaciones, recientes, contadores de migración, claves legacy de logros) | Preferencias y estado del teléfono; pisar el idioma o el consentimiento de otro dispositivo sería incorrecto. `isSyncedMetaKey` devuelve `false` para desconocidas | `metaKeys.ts:108-127`; C1 «qué queda por dispositivo» |
| Catálogo: `exercises`, `papers`, `guides` | Es código sembrado (determinista por `SEED_VERSION`); viaja la app, no los datos | `reseeder.ts:56-83`; C2 |
| Rutinas/días/ítems del seed (`id < CUSTOM_ID_BASE` y `!isCustom`) | Sus `uid` se regeneran al resembrar; se referencian por `slug` + `dayIndex` | C2; `catalogRefs.ts:6`; `seedRoutineIds.test.ts:13-16` |
| Plantillas `isBuiltIn` y alimentos del catálogo (`FOOD_SEED`) | Se derivan del código; solo viajan las copias propias | `identityMerge.ts:560`; `domain/nutrition.ts:8` |
| `prs` | Derivada de `workoutSets`; se reconstruye | `tableRegistry.ts:76`; `identityMerge.ts:530` (no tiene handler) |
| `exerciseAlias` | Ayuda local de renumeración; vacía en la práctica | `tableRegistry.ts:77` |
| `socialProfiles`, `posts`, `postMedia` | Stub sin consumidores; no se construye encima | C11 |
| Estado del dispositivo: `syncOutbox`, `syncTombstones`, `syncCursors`, `syncState`, `GymLabBackup` | Es estado local del motor, no dato del usuario | §4.1 |
| Campos locales de una fila: `id` numérico, `profile.userId`, `workouts.totalVolume`, `dailySteps.syncedAt` | `id` nunca viaja (L4 de F150: el merge por `uid` solo es seguro si el id numérico no viaja); los demás son cachés o marcas del dispositivo | F150 L4; `types.ts:114`, `:323` |

### 2.4 Identidad y referencias al catálogo en el cable (C2)

- **Identidad**: `uid` (12 tablas), `localDate` (4 tablas por día), `claimKey` (`achievementClaims`), `1` (`profile`, `activeProgram`), `ex:<exerciseId>` (`exerciseNotes`), `key` (`meta`), `seed:<nombre>` (`supplements` sembrados). La misma regla en los tres consumidores: adopción 148.6, «añadir» al restaurar (F150.2) y pull (F150.3). Se extrae a un módulo puro compartido (`domain/recordIdentity.ts`, U2) para que no haya dos verdades.
- **`id` numérico fuera**: se quita del payload al subir; al aplicar se asigna el id libre del destino con el mismo criterio que `allocId` (`identityMerge.ts:118-129`): `max(id)+1` y piso `CUSTOM_ID_BASE - 1` en `routines`/`routineDays`/`routineItems`.
- **Rutinas del catálogo**: `workouts.routineSlug` + `dayIndex` y `activeProgram.routineSlug` ya existen (v23 (d)); al aplicar se resuelven por `slug`+`dayIndex` igual que `remapRoutineRef` (`identityMerge.ts:175-199`). Un slug que no existe en el catálogo local no borra el entreno: queda sin rutina o con el id recibido.
- **Ejercicios**: el id del catálogo es estable dentro de una versión (`identityMerge.ts:10-13`), pero dos dispositivos pueden tener versiones distintas de la app. Por eso el payload de `workoutSets`, `routineItems` y `exerciseNotes` lleva **`exerciseSlug` derivado al enviar** (resuelto contra la tabla `exercises` local) y al aplicar se resuelve `slug → id`; el campo derivado se descarta antes de guardar. Si el slug no existe en el catálogo local, se conserva el `exerciseId` recibido y la fila se marca para reintento (no se pierde). Los mapas `workouts.muscleSnapshot` y `workouts.planSnapshot` están indexados por `exerciseId`: si un slug remapea un id, se remapean sus claves; si el slug es desconocido, se conserva lo que haya.
- **Comidas**: `mealEntries.items[].foodId` de alimentos propios se remapea por `foodKey` (misma regla que `mergeMealEntries`, `identityMerge.ts:509-525`); los del catálogo usan ids virtuales estables y los macros viajan en el ítem.

## 3. Modelo en el servidor (Supabase Postgres)

### 3.1 Decisión: una tabla genérica `sync_records`, no una tabla por entidad

**Recomendación: tabla genérica** (hereda D8 de `2026-10-31-cuentas-sync-design.md:147-163`, actualizada a C2/C3/C4/C6/C7).

- El cliente es el dueño del esquema local y lo cambia con frecuencia (v23 y v24 en una semana: `migrations.ts:524`, `:576`). Con tabla genérica, un cambio de Dexie no obliga a migrar el servidor; con una tabla por entidad, cada campo nuevo son dos migraciones coordinadas.
- Un solo juego de políticas RLS, un solo RPC de subida y una sola ruta de código para 21 tipos de fila; el motor cliente ya es agnóstico de tabla (`TABLE_POLICY`, `MERGE_HANDLERS`).
- **Coste asumido**: sin columnas tipadas por entidad no hay constraints de dominio (p. ej. `weight_kg numeric`). Se compensa con validación en el RPC (tabla permitida, forma y largo de la clave, tamaño, allowlist de `meta`) y con que **el único escritor es el propio dueño de los datos**: una fila corrupta solo puede dañar la cuenta que la envió. La unicidad por día, que sí es una regla de datos, se garantiza con la clave primaria `(user_id, table_name, record_key)` donde `record_key = localDate` (§3.3), no con un índice aparte.
- Alternativa descartada (una tabla por entidad): 21 migraciones, 21 políticas y 21 caminos de RPC para el mismo comportamiento; el coste de mantener la paridad con Dexie supera el beneficio de los tipos.

### 3.2 Columnas

| Columna | Tipo | Para qué |
|---|---|---|
| `user_id` | `uuid not null references auth.users(id) on delete cascade` | Dueño. `on delete cascade` hace el borrado de cuenta (C14, 148.8): borrar el usuario de Auth borra todos sus datos |
| `table_name` | `text not null references sync_tables(name)` | Tabla local de origen; lista cerrada en `sync_tables` |
| `record_key` | `text not null` | Identidad (C3/C4/extra): `uid::text`, `localDate`, `claimKey`, `1`, `ex:<exerciseId>`, clave de `meta` o `seed:<slug>`. La calcula el servidor desde el payload (§3.4) |
| `uid` | `uuid null` | `uid` v7 del payload ganador (identidad en las 12 tablas `uid`; informativo en el resto) |
| `data` | `jsonb not null default '{}'::jsonb` | La fila local sin `id` ni campos de dispositivo; en un tombstone solo los campos de identidad |
| `deleted` | `boolean not null default false` | Tombstone (S3) |
| `deleted_at` | `timestamptz null` | Hora del dispositivo del borrado (C7). Obligatoria si `deleted` y nula si no |
| `client_updated_at` | `timestamptz not null` | Hora del dispositivo de la versión vigente, **ya recortada** a la hora del servidor si venía del futuro (C7). Es la que decide conflictos |
| `server_updated_at` | `timestamptz not null default now()` | Hora del servidor en que se aplicó la versión; auditoría y diagnóstico |
| `revision` | `bigint not null` | Número de revisión de la secuencia `sync_revision_seq`, nuevo en cada insert **y** update. **Es el cursor** (C6) |
| `device_id` | `text null` | Id aleatorio del dispositivo (para diagnóstico y para el log de conflictos; nunca decide nada) |

**Clave primaria**: `(user_id, table_name, record_key)`. Para las 12 tablas de identidad `uid`, `record_key = uid::text`, así que la clave es «`uid` por usuario» como pedía el brief; para las demás, la identidad que fijó C3/C4/extra. No hay índice único adicional por día: `record_key = localDate` **es** la unicidad `(user_id, local_date)` de las 4 tablas por día.

**Correspondencia con el brief de T1** (para no dejar ambigüedad):

| Brief | Acá | Motivo |
|---|---|---|
| `updated_at` (hora del cliente, C7) | `client_updated_at` | Nombre explícito; se guarda recortada, la hora cruda queda solo en el dispositivo |
| `server_updated_at` (hora del servidor para cursores) | `server_updated_at` **y** `revision` (cursor) | **C6 es la fuente de verdad** y decidió «número de revisión asignado por el servidor en cada insert y update; el cliente avanza el cursor solo con el pull». Un cursor por reloj se rompe con updates en el mismo instante y con relojes de servidor; `server_updated_at` se conserva para el recorte de C7 y para depurar. Ver decisión abierta n.º 2 |
| `uid` (uuid v7) PK por usuario | `uid` + PK `(user_id, table_name, record_key)` | C3/C4/extra: 9 de los 21 orígenes no se identifican por `uid` |
| `deleted` tombstone | `deleted` + `deleted_at` | C7 compara la hora del borrado contra la de la edición |

**Payload de un tombstone**: `{}` cuando la clave sale del `uid`; con los campos de identidad cuando no: `{ localDate }` (4 por día), `{ claimKey }`, `{ key }` (`meta`), `{ exerciseId }` (`exerciseNotes`), `{ name }` o `record_key` para suplementos sembrados. **T4d (S10)**: ningún tombstone de cascada viaja; el payload es solo identidad y el servidor guarda `data` tal cual.

### 3.3 Índices y restricciones

- Índice `sync_records_pull_idx (user_id, table_name, revision)`: sirve el pull por cursor de cada tabla (§3.5) y la RLS (`user_id`). Índice parcial `sync_records_purge_idx (server_updated_at) where deleted` para la purga diaria de tombstones.
- `check`: `jsonb_typeof(data) = 'object'`, `octet_length(data::text) <= 65536` (64 KiB de texto JSON lógico en UTF-8, sin depender de la compresión TOAST de `pg_column_size`), `char_length(record_key) between 1 and 120`, `(deleted and deleted_at is not null) or (not deleted and deleted_at is null)`, `revision > 0` y `char_length(device_id) between 1 and 64`.
- **Medida del servidor y fila grande (T2b)**: el RPC mide `octet_length(v_data::text)` (`jsonb` con los espacios que agrega Postgres) y el cliente replica esa misma medida antes de enviar (`serverJsonbByteLength`). Una fila que supera los 64 KiB del servidor se detecta en el cliente antes de llamar al RPC y queda `failed` visible con `invalid_data`, sin enviarla. La misma medida se usa para el límite de 1 MB del lote (`octet_length(p_rows::text)`), con margen de cliente de 1.000.000 bytes.
- `sync_tables(name, identity_kind)`: lista cerrada de las 21 tablas y su tipo de identidad (`uid`, `local_date`, `claim_key`, `singleton`, `exercise_note`, `meta_key`, `supplement`). Es la copia servidor de `TABLE_POLICY` + C3; un test vigila la paridad (§7.3).
- `sync_meta_keys(key)`: allowlist de las 15 claves sincronizadas (incluye `periodization.activeUid`, C8, y las cuatro de contadores de logros de S13); un test vigila la paridad con `SYNCED_META_KEYS`.
- `sync_clipped_sends (user_id, table_name, record_key, send_id)`: memoria de envíos recortados (D1, §3.4) tanto `applied` como `stale` (S7), con `raw_client_updated_at`, `raw_deleted_at`, `applied_at`, `created_at`, PK `(user_id, table_name, record_key, send_id)`, `char_length(send_id) between 1 and 120`, FK en cascada a `auth.users` e índice `sync_clipped_sends_purge_idx (created_at)` para la purga >= 90 días. Sus filas cuentan en la cuota por usuario y en la vista `sync_usage_by_user`.

### 3.4 Escritura: `sync_push` (LWW de C7, recorte, revisión e idempotencia)

Un solo RPC `sync_push(p_rows jsonb)` (lote de hasta **500 filas o 1 MB**), `security definer` con `set search_path = ''` y `auth.uid()` como único dueño posible. Por cada fila:

1. **Valida**: tabla en `sync_tables`; `data` objeto y `octet_length(data::text) <= 64 KiB`; `uid` parseable; `send_id` texto no vacío de hasta 120 caracteres (obligatorio; un valor que no sea JSON string se rechaza); `deleted` booleano de Postgres; `client_updated_at` y `deleted_at` (si borra) válidos; clave derivada válida; en `meta`, clave en `sync_meta_keys` (un cliente manipulado no puede colar preferencias de dispositivo ni fotos).
2. **Deriva `record_key`** en el servidor y exige que coincida con la pista del cliente (si viene); no se confía en la clave enviada.
3. **Recorta** la hora del cliente a `clock_timestamp()` del servidor: `ts = least(client_updated_at, clock_timestamp())`; igual para `deleted_at`. Se usa `clock_timestamp()` (no `now()`, que es fija por transacción) para que dos ediciones futuras en el mismo lote no queden empatadas. Se guarda aparte la hora cruda original.
4. **Consulta la memoria de envíos recortados (D1)** por `(user_id, table_name, record_key, send_id)` **siempre antes de aplicar**. Si ese `send_id` ya está en `sync_clipped_sends`, la fila responde `stale` y no escribe ni gasta revisión: **un mismo envío del mismo teléfono se aplica como mucho una vez**, pase el tiempo que pase entre reintentos, aunque la hora recortada original vuelva a superar a la fila vigente o la hora cruda ya haya quedado en el pasado. `send_id` lo genera el cliente por envío lógico y lo persiste en la entrada de la outbox (`sendId?`); los reintentos reutilizan el mismo y cada edición nueva (o borrado nuevo) estrena uno. La memoria está indexada por `send_id` y no por registro, así que una edición nueva del mismo teléfono **sí** se aplica aunque el reloj se haya corregido hacia atrás o la hora futura recordada sea mayor que la nueva hora cruda.
5. **Compara** con la fila existente (si hay): `ts_efectiva = deleted ? deleted_at : client_updated_at`.
   - `ts_entrante > ts_actual` → **gana la entrante** (update, `revision = nextval`, `server_updated_at = clock_timestamp()`, `uid` de la entrante).
   - `ts_entrante = ts_actual` y la entrante es borrado y la actual no → **gana el borrado** (C7).
   - cualquier otro caso (más vieja, empate entre ediciones, reenvío idéntico) → **`stale`**, no escribe. El reenvío de la misma fila es idempotente.
   - No hay desempate por `device_id`: ante empate entre dos ediciones gana la que ya estaba en el servidor, y el perdedor la recibe en su próximo pull; todos convergen a la misma fila.
**Una sola hora por fila en el teléfono (T4h, C7)**: el servidor arbitra con `ts_efectiva`; cuando el teléfono baja una fila aplicada, la única hora que conserva es esa hora efectiva (`client_updated_at` de la fila viva, `deleted_at` del tombstone), aunque `data.updatedAt` traiga la hora cruda del reloj que la creó. Un cambio local todavía pendiente conserva su propia hora hasta que el servidor responde. El piso de hora de la captura (§4.4) evita que un reloj atrasado pierda una edición hecha justo después de bajar una fila con hora del servidor.

6. **Inserta o actualiza** y, si la hora cruda de la fila fue recortada (`client_updated_at > clock_timestamp()` o `deleted_at > clock_timestamp()`), inserta el recuerdo en `sync_clipped_sends` con la hora original y `applied_at`; también recuerda los envíos recortados que salieron `stale` (S7), para que un reintento posterior no los aplique cuando el reloj avance. Solo se recuerdan los envíos recortados; un envío cuya hora no se recortó ya queda protegido por el empate (`stale`) y no necesita memoria. Responde por fila: `applied | stale | rejected(reason)` con el índice del lote. `rejected` = `unknown_table`, `invalid_data`, `invalid_fields`, `invalid_key`, o excepción `batch_too_large` para el lote entero y `quota_exceeded` si el lote supera la cuota (§3.6).

**Medida del cliente**: `serverJsonbText` expande los números con exponente a la notación decimal de `jsonb` (p. ej. `1e+21` → `1000000000000000000000`) para medir bytes de fila y lote como el servidor (S7).

**Orden de commit y cursor (C6, U5)**: `sync_push` toma un advisory lock por usuario al empezar y el trigger `sync_records_serialize` lo toma también en cada `insert/update` de `sync_records`, retenido hasta el commit. Así toda escritura del mismo usuario (incluso fuera del RPC) confirma en orden de revisión: una transacción que confirma tarde con una revisión menor no puede quedar por debajo del cursor de `sync_pull` y perderse para siempre.

**Por qué RPC y no un `upsert` de PostgREST**: `.upsert()` con `onConflict` es la forma recomendada para insertar-o-reemplazar por clave (`https://supabase.com/docs/reference/javascript/upsert`), pero no expresa «reemplazar solo si la marca de tiempo es más reciente, y en empate gana el borrado», ni devuelve un estado por fila sin devolver todas las filas (el doc dice que por defecto las filas no se devuelven y hay que encadenar `.select()`). Las reglas de C6/C7 y la memoria D1 se implementan una vez, en el servidor, y el cliente solo interpreta `applied/stale/rejected`.

**Idempotencia**: reprocesar el mismo lote devuelve `stale` para las filas ya aplicadas; si eran recortadas lo garantiza `sync_clipped_sends`, si no, el empate de horas. No crea revisiones nuevas ni duplica filas.

**Secuencia**: `revision` la asigna el servidor; el cliente no tiene privilegio de secuencia ni puede fijarla.

### 3.5 Lectura: `sync_pull` con cursor por tabla (C6)

Un solo RPC `sync_pull(p_cursors jsonb, p_limit int)` (invoker, `stable`):

```sql
with cursors as (
  select t.name as table_name, coalesce(nullif(p_cursors ->> t.name, '')::bigint, 0) as rev
  from public.sync_tables t
)
select r.table_name, r.record_key, r.uid, r.data, r.deleted, r.deleted_at,
       r.client_updated_at, r.server_updated_at, r.revision
from cursors c
join public.sync_records r
  on r.table_name = c.table_name
 and r.revision > c.rev
 and r.user_id = (select auth.uid())
order by r.revision
limit least(greatest(coalesce(p_limit, 500), 1), 1000);
```

- **Cursor por tabla** almacenado en el cliente (§4.1): `p_cursors = { "workouts": 120, ... }`; tabla ausente = 0. El servidor parte de su lista de 21 tablas, así que una tabla nueva empieza en 0 sin cambiar al cliente.
- **Orden global por `revision`** y límite global: un ciclo = una petición (egress y latencia); las filas de una misma tabla llegan siempre en orden ascendente de revisión, lo que permite avanzar el cursor de cada tabla como «prefijo aplicado» (§4.4).
- **Un `revision` por insert/update**: el pull siguiente ve los cambios de cualquier dispositivo aunque hayan ocurrido en el mismo milisegundo, y no depende de relojes (C6).
- **Por qué no basta `server_updated_at` como cursor**: dos updates en el mismo instante o con reloj del servidor empatado dejarían filas fuera. Esa hora queda para el recorte de C7 y para auditoría.

**Cursor aplicado vs. traversal (U5)**: el cliente guarda en `syncCursors` el prefijo aplicado por tabla y, en `syncState.pullTraversal`, hasta qué revisión ya procesó (incluidas filas bloqueadas). El RPC recibe el máximo de ambos: así una fila bloqueada no frena las páginas siguientes ni se repite la misma página sin fin, mientras el cursor aplicado no avanza hasta resolverla. Las filas bloqueadas (padre ausente, tabla/clave desconocida o fila dañada) se guardan como `pullRetry` en `syncState` y se reintentan al llegar lo que falta o actualizar la app.

### 3.6 Retención, cuota y borrado de cuenta

- **Tombstones**: se conservan **90 días** y se purgan con un job diario (`pg_cron`/cron de Cloudflare o el job diario de 148.4). Un dispositivo no puede escribir offline más de 30 días sin revalidar online (F149.2: `domain/sessionValidity.ts:4-5`, solo lectura al vencer), así que 90 días cubren con margen el caso real; un dispositivo offline > 90 días podría resucitar una fila y se acepta y documenta (heredado de D10). **Purga S10**: al purgar el tombstone de un padre (`routines`, `routineDays`, `workouts`) se llevan juntos sus hijos ocultos vivos (filas cuyo padre está borrado), para que ningún teléfono nuevo reciba hijos sin padre; si algún hijo vivo tiene hora **mayor** que el borrado del padre (esperando renacimiento) se conservan ambos, padre e hijo. Nunca se tocan los hijos de un padre vivo.
- **Memoria de envíos recortados (`sync_clipped_sends`, D1)**: se purga en la misma pasada diaria con retención **>= 90 días** (`greatest(p_days, 90)`; un `p_days` menor no la purga). Mientras exista, el reintento del mismo `send_id` queda `stale` aunque haya pasado mucho tiempo desde el envío original; pasado el plazo de retención se acepta el mismo límite de 90 días que los tombstones.
- **Borrado de cuenta (C14, 148.8)**: la Edge Function `delete-account` (service role solo en servidor) borra el usuario de Auth → `on delete cascade` borra `sync_records` **y** `sync_clipped_sends`. El cliente además limpia la base de la cuenta y la cola. Nada resucita porque las tombstones desaparecieron junto con el usuario y el otro dispositivo no tiene sesión válida de esa cuenta.
- **Cuota por usuario (recomendada, decisión abierta n.º 6)**: el servidor rechaza el lote entero con `quota_exceeded` (sin escrituras parciales) si el total almacenado del usuario (filas y bytes de `sync_records` **más** la memoria `sync_clipped_sends`, S7) supera 20 MB o 50.000 filas. Los hijos ocultos (filas vivas cuyo padre está borrado) **siguen contando** en filas, bytes, cuota y vista de uso: el servidor conserva su última versión viva (S10), por eso la deducción local no sube tombstones ni borra esas filas del servidor. El cliente **no toca la cola** (D4/U8): las filas siguen `pending` sin incrementar intentos, el ciclo se detiene y `syncState.lastError` guarda `quota_exceeded`; nunca borra nada local.

### 3.7 RLS, permisos y `service_role`

- RLS **encendida** en `sync_records`; `revoke all on table ... from anon, authenticated`; **solo `grant select` a `authenticated`** con una política de selección (`(select auth.uid()) = user_id`, `to authenticated`). No hay privilegios de `insert`/`update`/`delete` para roles cliente, así que no se crean políticas de escritura: el único camino de escritura es `sync_push`. Es exactamente el patrón de la guía de RLS («Enable RLS and set the grants» → «Rewrite the grants so each role only has what it needs»; «Adding policies doesn't take those grants back»), aplicado al caso de una tabla que solo se lee por la API.
- `sync_clipped_sends` (D1): RLS **encendida** y `revoke all ... from public, anon, authenticated`, **sin grants ni políticas**: ningún rol cliente la lee ni la escribe directo; solo la usan `sync_push` y la purga (`security definer`, dueño `postgres`). Se borra en cascada con `auth.users`.
- `sync_tables` y `sync_meta_keys`: `select` para `authenticated` (no son sensibles); sin escritura.
- `sync_push`: `revoke execute ... from public, anon`; `grant execute ... to authenticated`. `sync_pull`: ídem.
- `security definer` **solo** en `sync_push` (necesita escribir sin dar `insert`/`update` a los clientes). Riesgos cubiertos: `set search_path = ''`, todos los objetos calificados con su esquema, `user_id` tomado de `auth.uid()` e ignorado si viene en el payload, sentencias estáticas con parámetros, validación completa antes de escribir. La alternativa (RPC `security invoker` + `grant insert/update` + trigger normalizador) se descartó porque deja un segundo camino de escritura directa a la tabla.
- **`service_role` nunca en la app**: la clave publishable (`VITE_SUPABASE_ANON_KEY`) es la única que se expone; el guard existente rechaza `sb_secret_…` o un JWT con `"role":"service_role"` (`authRepo.ts:52-55`). El borrado de cuenta usa `service_role` solo en la Edge Function. Un test de fuente lo vigila (§7).
- **Vistas**: `sync_usage_by_user` (para los avisos del owner) se crea con dueño `postgres`; en Supabase una vista **salta RLS por defecto** y entregaría todas las filas si se le da `select` a `authenticated`. Se hace `revoke all ... from anon, authenticated` y se consulta solo desde el dashboard/job con service role.
- **Región**: el proyecto ya existe (148.4 L1) y se opera en EU/Frankfurt (148.4, D1); confirmar la región antes de aplicar la migración (148.4 subtarea 5).

### 3.8 Diagrama de entidades (servidor)

```mermaid
erDiagram
  AUTH_USERS ||--o{ SYNC_RECORDS : owns
  SYNC_TABLES ||--o{ SYNC_RECORDS : classifies
  SYNC_META_KEYS ||--o{ SYNC_RECORDS : allows_meta
  AUTH_USERS {
    uuid id PK
  }
  SYNC_TABLES {
    text name PK
    text identity_kind
  }
  SYNC_META_KEYS {
    text key PK
  }
  SYNC_RECORDS {
    uuid user_id PK
    text table_name PK
    text record_key PK
    uuid uid
    jsonb data
    boolean deleted
    timestamptz deleted_at
    timestamptz client_updated_at
    timestamptz server_updated_at
    bigint revision
    text device_id
  }
```

El SQL completo vigente (aplicado solo en local; el proyecto real no se tocó) está en el Apéndice A.

## 4. Cliente (app)

### 4.1 Tablas locales nuevas (base de la cuenta, Dexie v25/v26)

Viven **dentro de la base de la cuenta** (`GymLabDB__<userId>`, `domain/accountDb.ts:15`, elegida una vez al arrancar en `db.ts:11`): el aislamiento por cuenta de C1 reparte cola, cursores y tombstones gratis. La base anónima no tiene motor de sync.

| Tabla | Clave / índices | Campos | Notas |
|---|---|---|---|
| `syncOutbox` | `++seq, &[tableName+recordKey], status, nextAttemptAt` | `tableName`, `recordKey`, `uid?`, `op: 'upsert' \| 'delete'`, `status: 'pending' \| 'sent' \| 'failed' \| 'superseded'`, `clientUpdatedAt`, `deletedAt?`, `attempts`, `nextAttemptAt?`, `lastError?`, `createdAt`, `lastAckedAt?`, `sendId?` | **Una entrada por registro** (`&[tableName+recordKey]`): editar dos veces seguidas coalesce; `clientUpdatedAt` es la hora efectiva a subir (la de la fila, o la época de restauración en C5). `sendId` identifica el envío lógico (D1): los reintentos lo conservan y cada edición/borrado nuevo estrena uno; en bases existentes falta y el motor lo crea y persiste antes del primer envío, sin subir la versión de Dexie. Es la misma outbox que pide 149.4: se implementa una vez |
| `syncTombstones` | `&[tableName+recordKey], deletedAt` | `tableName`, `recordKey`, `uid?`, `deletedAt`, `pushedAt?`; campos locales opcionales sin subir versión (S10): `content?` (fila completa del padre borrado para deducir su renacimiento), `localId?`, `detachedWorkouts?` | Memoria local del borrado propio (el de un padre o el de un hijo borrado por separado) para que una edición remota más vieja no resucite; retención 90 días. Nunca guarda tombstones de cascada ni los sube |
| `syncCursors` | `tableName` | `revision` | Cursor por tabla (C6) |
| `syncState` | `key` | `deviceId`, `lastSyncAt`, `lastError`, `status`, `bootstrap` (por tabla/clave); T4d (S10): `parkedLocal:<tabla>:<clave>` con `parkedLocal` (hijo vivo apartado tras borrado derivado, con su contenido y hora intactos), `pendingChild:<tabla>:<clave>` con `pendingChild` (hijo vivo llegado por pull con el padre borrado o ausente, sin bloquear el cursor), `detached:<padre>` / `detachedWorkout:<clave>` (vínculos de entrenos desprendidos por regla 7, para re-vincular sin cambiar su hora), `origin:<tabla>:<clave>` con `remoteUpdatedAt` | Estado del motor, no del usuario; sin tablas ni versión Dexie nuevas |

```mermaid
erDiagram
  SYNC_OUTBOX {
    int seq PK
    string table_name
    string record_key
    string uid
    bool deleted
    string client_updated_at
    string deleted_at
    string state
    int attempts
    string next_attempt_at
    string last_error
  }
  SYNC_TOMBSTONES {
    string table_name PK
    string record_key PK
    string deleted_at
    string uid
  }
  SYNC_CURSORS {
    string table_name PK
    int revision
  }
  SYNC_STATE {
    string key PK
    string value
  }
  SYNC_OUTBOX }o--|| SYNC_TOMBSTONES : delete_tombstone
  SYNC_OUTBOX }o--|| SYNC_CURSORS : confirmed_by_cursor
```

**Estados de la outbox** (149 S4): `pending` (esperando), `sent` (el servidor la aceptó como `applied` o `stale`; se purga a las 24 h o al superar 1.000 entradas, con contadores en `syncState`), `failed` (rechazo definitivo o reintentos agotados: visible en Ajustes › Cuenta con «Reintentar» y «Exportar mis datos»; **nunca se borra en silencio**).

### 4.2 Captura de escrituras (hooks)

- Se extienden los hooks de `SYNCABLE_TABLES` (`syncHooks.ts:33-58`): `creating`/`updating` encolan `pending` con `clientUpdatedAt = row.updatedAt`; `deleting` escribe tombstone + entrada `pending` con `deleted: true` y `deletedAt = ahora`.
- **Hallazgo (2026-12-22)**: en el Dexie instalado (4.4.6), `deleting` se dispara en `delete`, `bulkDelete`, `Collection.delete()` **y también en `Table.clear()`** (`Table.clear()` muta con `deleteRange`, `dexie.mjs:1725-1730`, y `HooksMiddleware` recorre las claves existentes y dispara el hook, `dexie.mjs:4948-4975`; probado con `fake-indexeddb`: `clear()` con 3 filas → 3 llamadas). La afirmación de C5 («`clear()` no dispara `deleting`») no vale para esta versión: la conclusión de C5 (hace falta un camino explícito) se mantiene, pero por otro motivo.
- **Supresión**: las transacciones de migración (`isMigration`, `syncHooks.ts:10`), restauración (`markRestoreTransaction`/`isRestore`, `syncHooks.ts:18-31`) y **aplicación remota** (`markRemoteApplyTransaction`, nuevo, mismo patrón) no encolan y no re-estampan `updatedAt`. La marca cubre también `deleting`: aplicar remoto no puede devolver el borrado a la cola (bucle infinito) y una restauración marcada no encola borrados de las filas que va a reinsertar.
- **`clear()` y borrados masivos** (C5): como durante una restauración marcada no se encola nada, la restauración «sobrescribir» necesita su **camino explícito**: diff antes/después → altas/ediciones a la outbox con la **época de restauración** como `clientUpdatedAt` (C5/F150.2 Q5) y tombstones `pending` de lo ausente. Los singletons (`profile`, `activeProgram`) se enmarcan por su clave natural, no por el `clear`+`add` de `activeProgramRepo.ts:20` (que emitiría borrado + alta; con el coalescido de una entrada por registro quedaría la última, pero la clave natural lo hace explícito). El reset de fábrica borra la base entera con su cola: no hay nada que sincronizar.
- **Fallo de la outbox**: la escritura de la cola va en la misma transacción Dexie que la escritura del usuario; si la outbox no se puede escribir, la escritura falla (mejor que perder el cambio). Test con fallo inyectado.
- **Filas que no deben viajar**: los hooks filtran por tabla/condición (seed routines, `isBuiltIn`, alimentos del catálogo) y los campos de §2.3 se quitan al construir el payload, no en la fila local.

### 4.3 Subida (push)

1. **Disparador** (§4.6) → si hay entreno activo o sesión vencida, no corre.
2. Toma entradas `pending` y `failed` reintentables con `nextAttemptAt <= ahora`, en **orden padre→hijo** (`routines` → `routineDays` → `routineItems`; `workouts` → `workoutSets`; `foods` → `mealEntries`; `sessionJournals` después de `workouts`; singletons al final), en lotes de ≤ 500 filas / 1 MB.
3. Lee la fila actual de la base (o el tombstone) y arma el payload: `{ table, record_key, uid, data (sin id ni campos de dispositivo, con exerciseSlug derivado), deleted, client_updated_at: outbox.clientUpdatedAt, deleted_at, device, send_id: outbox.sendId }`. Antes de armar el lote mide `data` con la misma medida del servidor (`serverJsonbByteLength`, §3.3); si supera 64 KiB la entrada pasa a `failed` visible con `invalid_data` sin llamar al RPC.
4. `sync_push`. Respuesta por fila:
   - `applied` / `stale` → `sent` (con `stale` se registra en el log de conflictos: tabla, clave y horas; el ganador llega en el pull).
   - `rejected` → `failed` con `lastError` (`invalid_key`, `invalid_data`, …); visible y exportable.
   - Error de red / 5xx / 429 (según el estado HTTP del RPC si existe) → sigue `pending`, `attempts++`, `nextAttemptAt = ahora + min(15 min, 30 s · 2^(attempts-1)) + jitter`; tras 8 intentos pasa a `failed` (reintentable a mano o al siguiente ciclo). **Backoff acotado**, nada se descarta.
   - 413 (también el de la pasarela) / lote demasiado grande → partir el lote y reintentar.
   - 401/403 o refresh fallido definitivo → `status: needs_reauth`; la cola queda intacta (F149 S7).
   - Sin respuesta de red (fetch fallido o `status 0`) → `status: offline`; el error de red cuenta como reintento con backoff, sin borrar nada.
   - `quota_exceeded` (D4/U8) → **no se toca la cola**: las filas siguen `pending`, el ciclo se detiene y `syncState.lastError` guarda el error.
   - Padre en `failed` definitivo → sus hijos dependientes pasan a `failed` con `lastError: 'parent_failed'` sin consumir intentos ni enviarse huérfanos; cuando el padre se acepta (`applied`/`stale`) sus hijos se re-encolan y vuelven en orden padre→hijo estable.
5. Al confirmar, si la entrada de la outbox cambió desde que se armó el lote (otra edición con otro `clientUpdatedAt`/`seq`), no se pisa su estado: se deja `pending` para el próximo ciclo (concurrencia optimista por `seq`).

### 4.4 Bajada (pull) y aplicación de cambios remotos

Un ciclo de pull: `sync_pull(cursors, 500)` → aplicar el lote → avanzar cursores → repetir mientras el lote venga lleno. **Un solo RPC por página**; página vacía = al día.

**Aplicación** (una transacción marcada con `markRemoteApplyTransaction`, sin encolar outbox):

1. **Orden**: se ordena el lote por dependencia (`MERGED_TABLES`/`mergeOrder` de `tableRegistry.ts:146`; padres antes que hijos) y se aplica en ese orden aunque haya llegado por revisión.
2. **Identidad**: misma clave que §2.4 y que `identityMerge` (`identityMerge.ts:235-304` para `uid`/`localDate`, `:409-467` para `claimKey`, singletons, notas y `meta`).
3. **Regla de conflicto (C7 + C6)** — se compara contra la versión local:
   - **Si el registro no tiene una entrada viva en la outbox** (`pending` o `failed`; una entrada `sent` no cuenta): **gana el remoto**, siempre. El servidor ya arbitró; el cliente no re-litiga horas. Esto cierra la trampa del reloj adelantado: un dispositivo que empujó con la hora futura (recortada en el servidor) no se queda con su versión vieja cuando otro dispositivo gana después.
   - **Si hay una entrada viva** (`pending` o `failed`): `ts_local` = `outbox.clientUpdatedAt` (o `deletedAt` del tombstone); `ts_remoto` = `deleted_at` o `client_updated_at` del pull.
     - `ts_remoto > ts_local` → **gana el remoto**; la entrada viva pasa a `sent` con motivo `superseded` (registrado, no borrado en silencio; un `failed` visible queda así resuelto por C7).
     - `ts_local > ts_remoto` → **se conserva el local**; se subirá y el servidor decidirá (misma regla, mismo resultado).
     - **Empate** → gana el borrado; si ambos son ediciones o ambos borrados, **gana el remoto** (el servidor es el árbitro; determinista y convergente).
**Una sola hora por fila (T4h, C7)**: aplicar una fila remota deja en el teléfono únicamente la hora efectiva del servidor (`client_updated_at` para filas vivas, `deleted_at` para tombstones): la fila local, el tombstone local, las copias apartadas (`parkedLocal`) y las recordadas (`pendingChild`) toman esa hora, diga lo que diga `data.updatedAt`. Así dos teléfonos no juzgan la misma fila con horas distintas cuando el que la creó tenía el reloj adelantado y el servidor la recortó. Un cambio local que sigue pendiente en la outbox conserva su propia hora hasta que el servidor responde; al aplicarse una fila remota también se guarda su hora efectiva como última hora aceptada de la outbox de ese registro, para que una edición posterior no herede un piso futuro recortado. **Piso de reloj de la captura**: al capturar una edición o un borrado local, su `clientUpdatedAt`/`deletedAt` se eleva a `max(hora local, updatedAt de la fila previa + 1 ms)` (`nextSyncTimestamp` en `domain/sync.ts`), de modo que una edición hecha justo después de bajar una fila cuya hora efectiva del servidor está por delante del reloj del teléfono igual gana en el servidor. Un `stale` a un renacimiento deducido que ya se había reintentado (pudo aplicarse recortado y perderse la respuesta) sí reinicia el cursor de su tabla para adoptar la hora efectiva; el renacimiento con igual contenido u hora en el primer intento sigue sin reiniciar cursores (regla 9). **Sin cambios por abrir la app**: escribir en `meta` el mismo valor (comparación de valor normalizado) no re-estampa `updatedAt` ni encola nada, y reevaluar logros con las cuatro claves de contadores ya guardadas no crea entradas en la outbox; abrir o reiniciar la app no produce cambios por sí solo.

4. **Aplicar un remoto no borrado**: si existe fila local con la misma identidad, se reemplazan los campos del payload conservando el `id` local (y en `profile`, `id`/`uid`/`userId`; en `activeProgram`, `id = 1`; en `exerciseNotes`, `exerciseId`; en `meta`, `key`). Si no existe, se inserta con el `id` libre (§2.4). Los campos derivados (`exerciseSlug`) se descartan antes de guardar. **S13 (U7 T3a) — conflicto ordinario por id en contadores de logros**: para `achievementCumulativeBase`, `achievementPrBase` y `achievementPolicyActivation` (mapas id→valor) el pull no reemplaza el objeto completo por LWW: une los ids de ambos lados y, en un id presente en los dos, gana el lado al que C7 le da la razón (remoto si aplica, local si conserva el pendiente). Así dos teléfonos con versiones distintas de la app que agregan ids nuevos al mismo objeto no se borran premios/bases entre sí. `achievementClaimsActivatedAt` es escalar y sigue LWW normal. En el mismo conflicto, si gana el local, el objeto local se actualiza con los ids que faltaban sin tocar su `updatedAt` ni su entrada pendiente de la outbox; si gana el remoto, se guarda el objeto unido. Esta unión por id es solo para estas tres claves de contadores; el resto de `meta` sigue LWW.
5. **Aplicar un tombstone** (`deleted: true`): se borra la fila local con la supresión puesta (no genera outbox) y se guarda/actualiza el tombstone local con `deletedAt = deleted_at` efectivo del servidor, sin conservar un `deletedAt` local más nuevo recortado (así una edición local más vieja no la resucita y dos teléfonos juzgan el borrado con la misma hora).
6. **Remapeo**: FKs por `uid` resueltas contra la base local (`workoutSets.workoutId` → `workouts.uid`, `sessionJournals.workoutId`, `routineDays.routineId`, `routineItems.routineDayId`, `mealEntries.items[].foodId` por `foodKey`); rutinas del catálogo por `routineSlug`+`dayIndex` (`remapRoutineRef`, `identityMerge.ts:175-199`); ejercicios por `exerciseSlug` (§2.4); `muscleSnapshot`/`planSnapshot` remapeados por el mismo mapa.
7. **Padre ausente o borrado**: si un hijo llega sin padre local porque el padre está **borrado** (tumba local), se guarda en `syncState.pendingChild` como hijo recordado sin bloquear el cursor y vuelve cuando el padre vuelve (regla padre→hijo de abajo). Si el padre está realmente ausente (p. ej. un lote cortado por un fallo de disco o un orden causal roto), **no se bloquea el resto**: esa fila queda en `pullRetry` bloqueado, **su cursor de tabla no avanza más allá de ella** y se reintenta en el siguiente ciclo. Un padre ausente de verdad queda visible en el log de sync.
8. **Avance de cursores**: por cada tabla, `cursor[tabla] = max(revision)` de las filas **aplicadas** de esa tabla en el lote; si una fila falló, el cursor de esa tabla se queda en la última revisión aplicada anterior a la fallida.

**Regla de cascada derivada (T4d, S10, L8) — resolutor puro `resolveSyncCascade` (`domain/syncParentChild.ts`)**. La cascada se **deduce**, no se sube. Contrato: recibe registros con su versión propia (`{ tableName, recordKey, deleted, timestamp, parent? }`), donde `timestamp` es la hora propia de esa fila; devuelve `{ visible, parked, revivals }`. `visible` son las filas cuyo estado propio vive y cuya cadena completa de padres vive; `parked` son las filas vivas ocultas por un padre borrado o ausente; `revivals` tiene **a lo sumo un renacimiento por ancestro muerto**, con la hora exacta del descendiente vivo más nuevo (estricto: empate gana el borrado). El resolutor es independiente del orden de entrada e idempotente (aplicar sus renacimientos como filas vivas con esa hora no produce renacimientos nuevos ni cambia visibles/apartados); el pull/aplicación decide con él y no con decisiones paralelas.

| Regla S10 | Resolución |
|---|---|
| 1. Versión propia | Cada fila (padre o hijo) tiene su propia versión y gana la última por su propia hora. Nada cambia la hora de un hijo salvo que el usuario edite ese hijo. |
| 2. Borrar padre | Sube **un solo** tombstone, el del padre. Los hijos desaparecen en cada teléfono pero en el servidor siguen vivos con su última versión. Borrar un hijo por separado sí sube su tombstone; la captura reconoce los borrados derivados del padre en la misma transacción en cualquier orden y no los encola. Un flujo que reemplaza hijos de un padre vivo (guardar rutina o sesión editada) sí sube sus borrados reales de hijos. |
| 3. Hijo oculto | Se ve si él vive y su padre vive; con el padre borrado cada teléfono guarda aparte la última versión de cada hijo (`pendingChild` remoto o `parkedLocal` local) y sus borrados propios, y lo actualiza con lo que llega. |
| 4. Renacimiento | Si algún hijo vivo tiene hora **mayor** que el borrado del padre, el padre vuelve. Lo sube cualquier teléfono que conserve el contenido del padre: **solo la fila del padre**, con la hora exacta de ese hijo; con abuelos se sube por la cadena (ejercicio → día → rutina). Si dos lo hacen a la vez la hora es la misma y el segundo no repite nada. Sin contenido del padre no se inventa un padre vacío: el hijo espera. |
| 5. Vuelta del padre | Al volver el padre, los hijos reaparecen desde lo guardado o la nube con **su** contenido y **su** hora. Los borrados por separado siguen borrados. |
| 6. Borrado posterior / empate | Un borrado del padre posterior a todo gana; empate: gana el borrado. |
| 7. Entrenos de rutina borrada | Desvincular entrenos de una rutina/día borrado se deduce: no se sube ni cambia la hora del entreno, y el vínculo vuelve si vuelve la rutina (se conserva el vínculo original para no perderlo si el entreno se edita mientras tanto). |
| 8. Purga | La purga del servidor a los 90 días se lleva juntos el borrado del padre y sus hijos ocultos vivos; un hijo vivo más nuevo que el borrado conserva ambos. |
| 9. Cola acotada | Aplicar o deducir no puede encolar dos veces lo mismo: la cola se vacía en un número fijo de ciclos (una respuesta `stale` a un renacimiento con igual contenido u hora asienta la entrada sin reiniciar cursores ni repetir el ciclo). |

**Convergencia y memoria (S10)**: el teléfono con contenido revive cada ancestro muerto encolando solo su fila con la hora exacta del hijo más nuevo; no re-estampa hermanos ni re-encola lo ya encolado. Un hijo llegado con el padre borrado va a `pendingChild` sin bloquear el cursor; un padre realmente ausente (orden causal roto) sigue en `pullRetry` bloqueado. Los índices únicos locales (`uid`, `localDate`, `claimKey`) se resuelven preservando la identidad local o generando un `uid` libre; los id locales de tablas personalizadas no se reutilizan mientras un tombstone los referencia. Los errores de tipo o identidad (`record_key` vs `localDate`/`uid`/`claimKey`) se validan antes de guardar y se apartan por fila sin abortar la página; al llegar una versión buena de la misma clave el reintento se recupera.

**Origen remoto y efectos derivados (T4b, S9 D3, L9)**: aplicar remoto no evalúa ni celebra logros ni avisos por sí solo. La decisión es por origen de la fila, no por saltarse una evaluación: cada fila remota aplicada deja una marca `origin:<tabla>:<clave>` en `syncState` con su `updatedAt`; una edición local lo mueve y la captura además limpia la marca. **Logros**: se evalúan siempre con toda la cuenta (bases acumulativas y de PR incluidas) para que cambiar de teléfono no reinicie el progreso; si hay marcas remotas, se evalúa además solo con las filas remotas, con las mismas bases y activación, y se descarta todo `claimKey` que el remoto ya cumple solo (llega como `achievementClaim`). Los claims restantes se guardan; se celebran (`achievements` y `newGranted`) solo cuando la actividad contribuyente más reciente (entrenos, series, pasos, comidas, peso) es local, y si no se guardan en silencio. **Avisos**: la racha y la inactividad usan todos los entrenos de la cuenta y la racha compartida; entrenar ayer en otro teléfono cuenta como actividad y no dispara inactividad. Una descarga vacía no marca nada ni salta la evaluación siguiente; el progreso que solo cumple el remoto nunca se reclama ni se celebra acá, ni tras reiniciar. Sin cuentas o sin marcas no hay segunda evaluación y el comportamiento es el mismo de antes.

**Identidad de filas ocultas (T4f, S11)**: los números internos (`id`) solo resuelven filas **vivas** de este teléfono; los mapas de resolución del push (`workouts`, `routines`, `routineDays`, `foods`, `exercises`) se arman únicamente con filas vivas y una fila viva manda sobre cualquier copia en `syncState.parkedLocal`. Al ocultar o borrar una fila se graban en ese momento sus referencias ya resueltas: `parentTable`/`parentRecordKey` en el tombstone o en la copia apartada (rutina/día para hijos de cascada; `routineKey`/`dayKey` en el tombstone de un entreno; `detachedWorkouts` por `recordKey`/`dayKey`), y las revivals/parked/reenganches resuelven el padre por `uid`/clave, asignando un `id` libre si el número volvió a ocuparse. Los alimentos propios dentro de comidas se resuelven por `foodKey`; si el alimento se borró, la comida conserva sus macros sin `foodId` y nunca apunta a otro alimento que reutilice el número. Al editar una rutina y recrear sus días, el vínculo al día reemplazado se suelta y un entreno que se vuelva a subir se envía sin día. Sobrescribir una copia de seguridad limpia copias apartadas, pendientes y reintentos de la base reemplazada; «Añadir» limpia solo las copias de las claves que quedan vivas. Cerrar sesión conserva cola y copias apartadas (los motores se difieren); el reset confirmado vacía toda la base sin subir nada.

**Decisiones de implementación de U5/T4d (S10)**: aplicar un tombstone de padre solo borra su fila y oculta a sus hijos vivos (los aparta con su contenido y hora; no crea tombstones de hijos ni los encola); los entrenos que apuntaban a la rutina/día borrado se desvinculan localmente sin subir ni cambiar su hora, conservando el vínculo original, y se re-vinculan por `uid` al volver el padre. Si el padre vuelve, los hijos reaparecen desde `parkedLocal`/`pendingChild` con su propio contenido y hora; los borrados explícitos siguen borrados. `profile` conserva `id`/`uid`/`userId`, `meta` conserva `key` y los singletons su id fijo. Si un `push` devuelve `stale`, el motor marca la tabla en `syncState.pullResetTables` y el siguiente pull reinicia su cursor/traversal a 0 para que el ganador del servidor (que puede tener una revisión ya vista) llegue al dispositivo. **Fetch dirigido (S9 avisos)**: `sync_pull(p_cursors, p_limit)` solo acepta el piso de revisión por tabla; no permite pedir una clave concreta ni una revisión ganadora menor que el cursor. Un fetch dirigido necesita cambiar el contrato (p. ej. un parámetro `p_keys` o un RPC `sync_pull_keys` que devuelva las filas vigentes de claves dadas); se deja fuera de esta unidad y se mantiene el reset de tabla completa. Los snapshots de ejercicios viajan con un mapa derivado `snapshotExerciseSlugs` que se descarta al aplicar.

**Reutilización del motor de identidad (148.6)**: `planIdentityMerge` (`identityMerge.ts:580`) trabaja con tablas completas y no entiende tombstones ni deltas, así que **no** se usa tal cual para el pull. Lo que se comparte es la **definición de identidad y las reglas puras** (clave por tabla, ganador por `updatedAt` y empate al destino, `isNewerPerDayRow` de `perDayTables.ts:14`, asignación de ids, remapeo de catálogo/alimentos, filtros de seeds), extraídas a `domain/recordIdentity.ts` en U2. `identityMerge` se queda con su semántica (adopción y «añadir»); el pull usa las mismas funciones puras con la variante de tombstones y «sin pendiente gana el remoto». El test de paridad compara ambas rutas con las mismas entradas cuando no hay tombstones.

### 4.5 Sin interrumpir un entreno, solo con sesión válida

- **S7**: si `activeWorkoutStore` tiene una sesión activa (o se está guardando), los disparadores automáticos quedan **en cola** y el ciclo corre al terminar; «Sincronizar ahora» muestra «Se sincronizará al terminar tu entreno». Un ciclo en vuelo no se cancela a mitad de lote, pero tampoco bloquea la UI: el motor no escribe en el entreno activo.
- **Sesión**: el pull/push solo corre con sesión válida (`sessionValidity` en `valid`/`warning`; `sessionValidity.ts:30`). Con la ventana vencida (`expired`) no hay sync hasta revalidar online (F149.2); la cola espera. En solo lectura de la ventana legacy (148.7, sin cuenta) no hay motor.
- **Cierre de sesión** (148.4 L9b): al cerrar sesión solo se ve el login; la cola y los cursores de esa cuenta quedan en su base `GymLabDB__<userId>` y se retoman al volver a entrar.

### 4.6 Disparadores y ahorro de egress (S6, Q14/Q15)

| Disparador | Cuándo | Regla |
|---|---|---|
| Reconexión | listener de conectividad (149.5) pasa a online | ciclo inmediato si hay red y sesión |
| Foreground | la app vuelve a primer plano | ciclo si pasó ≥ 5 min del último |
| Después de escribir | debounce de 5 s sobre la outbox | un ciclo por ráfaga; **mínimo 5 min entre ciclos automáticos** (se fusionan con el pendiente) |
| Periódico | app abierta | cada 10 min con la app visible |
| Manual | «Sincronizar ahora» en Ajustes › Cuenta | siempre (salvo entreno activo: se difiere); muestra progreso |
| Primera subida | tras adoptar / fusionar en el primer login | §5 |

Cada ciclo: push de pendientes (si hay) y pull (§4.4). Si no hay pendientes y el último ciclo exitoso fue hace < 5 min, no se hace pull. El costo de un ciclo ocioso es ~0,5 KB de egress (§6.3). No hay polling agresivo ni websockets.

### 4.7 Estado visible (S6, S11)

En «Más», dentro del bloque de cuenta (boceto 01 «Una línea en Más», decisión L2): una línea de estado con pendientes (n.º), última sincronización (hora relativa), error con reintento, y `failed` con «Reintentar» y «Exportar mis datos». Textos nuevos en `es` (fuente) y `en`; el estado nunca aparece durante un entreno. No hay UI de conflictos (F150 L2).

**Decisiones de implementación de U6**:
- **Programador**: la decisión (due / wait until / coalesce) vive en `domain/syncSchedule.ts` (pura, con la hora inyectada); el runner `data/sync/scheduler.ts` ejecuta un solo temporizador para todo (debounce, reintentos `nextAttemptAt`, periódico y el mínimo de 5 min) y llama a `runSyncCycle`. El mínimo de 5 min aplica a todos los disparos automáticos (reconexión, escritura, periódico, primer plano y reintentos): lo que llega antes se fusiona en `pendingAtMs` y corre en el borde de 5 min; un reloj que retrocede normaliza el último ciclo a «ahora» para no trabar el throttle. Primer plano solo dispara si pasaron ≥ 5 min; manual corre siempre y queda diferido si hay entreno activo (se avisa «Se sincronizará al terminar tu entreno»). Un ciclo aplazado por una guardia no consume lo pendiente: restaura el estado previo (y tras `restore_in_progress`/`reset_in_progress` reintenta a los 5 s).
- **Outbox observable**: la captura escribe en `syncOutbox` con peticiones IDB crudas dentro del middleware, que Dexie no observa y que además deja la subconsulta cacheada dentro de `liveQuery`. `data/sync/outboxWatch.ts` toca (`count`) las tablas capturables para recibir la señal del `mutate` del usuario, lee la outbox con una lectura IDB directa y registra la observabilidad de `syncOutbox` para los cambios del propio sync. La firma de escritura del usuario (versión, `clientUpdatedAt`, `op`, `deletedAt`, sin `revival`) distingue sus cambios de los del motor (que nunca disparan el debounce).
- **Host y ciclo de vida**: `SyncHost` se monta diferido desde `AuthGate` solo con sesión y sobre `GymLabDB__<userId>`; al desmontar (cierre de sesión, cambio de cuenta) limpia listeners y temporizador, y un ciclo en vuelo que termina después no escribe estado ni programa nada. El motor conserva su lock entre pestañas (`in_progress` en la segunda).
- **Estado**: `domain/syncStatus.ts` deriva la vista de `syncState` y la outbox (por `liveQuery`): nunca afirma «sincronizado» si hay cambios del usuario en cola; la cuenta de pendientes excluye `sent`/`superseded` y las entradas internas `revival`; sin cambios no se dice «0 cambios». Estados: sincronizado con tiempo relativo, con cambios sin subir, sincronizando con barra, sin conexión, error con última vez, fallidos y primera vez. `quota_exceeded` se muestra como error con los cambios guardados y «Exportar mis datos» + «Reintentar», sin prometer arreglo automático. Con sesión caducada manda el aviso de «Reconectar» y la línea no aparece. El titular va en `role="status"` y el tiempo relativo queda fuera de la región viva para no re-anunciarse cada minuto.
- **Reintentar**: `data/sync/retryFailed.ts` devuelve a `pending` todas las filas `failed` (incluidas `parent_failed` y renacimientos), conserva el `sendId` existente y crea el que falta (misma regla que push.ts), y luego corre un ciclo manual. «Exportar mis datos» reutiliza `useExportMyData`.
- **U7 (primera subida)**: U6 no encola datos existentes. El punto de entrada único para U7 es encolar el bootstrap y llamar a `requestSyncNow()` de `data/sync/statusBus.ts` (o `syncNow` del controlador activo); la marca `isSyncBootstrapped` y el puerto de reset ya esperan esa marca.

### 4.8 Diagrama de secuencia (outbox → upsert → pull → merge)

```mermaid
sequenceDiagram
    autonumber
    participant UI as App repos y hooks
    participant OB as Outbox y tombstones en Dexie
    participant M as Motor de sync
    participant RPC as Supabase sync_push / sync_pull
    participant DB as sync_records
    participant B as Dispositivo B
    UI->>OB: escritura local crea/edita/borra
    Note over OB: pending coalescido por tabla+clave<br/>clientUpdatedAt = hora del dispositivo
    M->>M: disparador (reconexión, foreground, debounce, manual)<br/>se difiere si hay entreno activo o sesión vencida
    M->>OB: entradas pending en orden padre a hijo (500 filas / 1 MB)
    M->>RPC: sync_push(lote)
    RPC->>RPC: valida tabla, clave y tamaño, recorta hora futura a server now()
    RPC->>DB: upsert por user_id, table_name, record_key
    alt fila nueva
        DB-->>RPC: insert + revision nextval + server_updated_at
    else fila existente
        RPC->>RPC: compara ts efectiva (C7); empate gana borrado
        alt entrante mas reciente o borrado gana empate
            DB-->>RPC: update + revision nueva
        else entrante mas vieja, empate entre ediciones o reenvio
            RPC->>RPC: stale sin escribir
        end
    end
    RPC-->>M: resultado por fila (applied, stale, rejected)
    M->>OB: applied o stale a sent, rechazo a failed visible, error de red a pending con backoff
    M->>RPC: sync_pull(cursors por tabla, limit)
    RPC->>DB: select revision mayor que cursor por tabla, orden revision, limit
    DB-->>M: filas (data, deleted, deleted_at, client_updated_at, revision)
    M->>M: ordena por dependencia (padre antes que hijo) en transaccion marcada, sin outbox
    alt hay cambio local pendiente y es mas reciente (C7)
        M->>M: conserva local; se subira
    else sin pendiente, o remoto mas reciente, o empate gana borrado
        M->>M: aplica remoto (borra si tombstone; remapea FK, catalogo y alimentos)
    end
    M->>M: avanza cursor de cada tabla al maximo aplicado
    B->>RPC: su propio ciclo push + pull
    RPC-->>B: las mismas filas; ambas bases convergen
```

## 5. Primer inicio de sesión con datos existentes e interacción con 148.6

| Caso | Qué hace el motor |
|---|---|
| **A. Dispositivo nuevo, cuenta con datos** | La base de la cuenta está vacía y todos los cursores en 0. Pull completo paginado (orden por `revision` = causal para padres/hijos) → todo se inserta con ids nuevos. No se sube nada |
| **B. Cohorte legacy con datos anónimos inicia sesión** | 1) Se abre `GymLabDB__<userId>` (vacía). 2) **Sonda de cuenta**: `select 1 from sync_records limit 1` (una petición). 3) Si la cuenta está **vacía en el servidor** → se ofrece adoptar (148.6); si acepta, el motor de identidad copia anónima → cuenta (transacción marcada, conserva `updatedAt`) y se hace la **primera subida**: se encolan todas las filas sincronizables de la cuenta (con su `updatedAt` como `clientUpdatedAt`, nunca «ahora») y se empuja en lotes hasta vaciar. 4) Si la cuenta **tiene datos** → elección de 148.6 (fusionar o conservar local como copia exportable), nunca adopción automática. Si fusiona: pull completo primero, luego `planIdentityMerge` anónima → cuenta, se aplica y se encolan **solo las identidades que el plan escribió** (más los borrados si los hubiera) |
| **C. Re-login en el mismo dispositivo (misma cuenta)** | La base de la cuenta ya tiene outbox y cursores: no se re-sube nada; al entrar corre un ciclo normal (pull desde los cursores + push de lo pendiente) |
| **D. Cambio de cuenta (C1)** | Cada cuenta abre otra base: cola, cursores y tombstones aislados; no hay mezcla |
| **E. Restaurar «sobrescribir» o «añadir» (C5 / F150.2)** | «Añadir» ya usa `applyIdentityMerge`; tras aplicar se encolan las identidades escritas. «Sobrescribir» usa la **época de restauración** (F150.2 Q5): las entradas de la outbox llevan `clientUpdatedAt = hora de la restauración` (aunque la fila conserve su `updatedAt` original para mostrar) y las filas ausentes generan tombstones `pending`. La restauración marcada suprime los hooks (que en Dexie 4.4.6 también se disparan en `clear()`, §4.2), así que este camino es explícito |

**Interacción con 148.6 (adopción, aún sin implementar)**: la adopción sigue siendo tarea de 148.6 (Task 5). Este diseño le aporta tres piezas: la sonda «¿la cuenta tiene datos en el servidor?» (para el texto del aviso), la primera subida después de adoptar, y la cola de lo que escribió el plan de fusión. **La sync puede encenderse antes de 148.6**: un usuario legacy que inicia sesión verá la cuenta vacía en el servidor y su base anónima intacta; sus datos locales siguen en la base anónima hasta que exista la UI de adopción (no se pierde nada ni se sube nada a medias).

**Reanudación y progreso**: la primera subida es reanudable (cada lote confirmado marca `sent`; matar la app a mitad no duplica ni pierde), muestra progreso («Subiendo 3.200 de 10.400») y no se re-lanza si ya se hizo (marca `syncState.bootstrap` por cuenta). Reintentar es idempotente por `(user_id, table_name, record_key)`.


### 5.1 Motor de vínculo (F150 U7): máquina de estados y diario durable

El diario del vínculo vive en una base IndexedDB aparte (`GymLabLinkJournal`, store `journal`, clave `accountId`, mismo patrón que el diario del reset): Android vacía localStorage ~1 s después de IndexedDB, así que las marcas de paso no pueden vivir en localStorage. Cada paso escribe el diario antes de considerarse hecho y se puede repetir sin cambiar el resultado (`gymlab-app/src/data/legacyLink/engine.ts`, `domain/legacyLink.ts`).

**T4b (S14, L9): un solo punto sin retorno.** Desde T4b la unión, la copia de `meta` de dispositivo, la comprobación de identidades/recuentos/relaciones y el plan de subida ocurren en **una sola transacción rw** de la base de la cuenta (`identityMergeApply`, `legacyLinkBarrier`). Si algo no cuadra, la transacción se deshace entera: la cuenta queda como estaba, no hay plan ni recuentos persistidos y el diario pasa a `failed` (antes del punto sin retorno, con «Reintentar», «Exportar mis datos» y «Ahora no»). La fase `verifying` desaparece: la comprobación es parte de `merging`. Cada intento (decisión nueva o reintento) lleva su propio `attemptId`; un plan de subida, unos recuentos o una copia de otro intento nunca se reutilizan (el plan guarda `attemptId` y se ignora si no coincide; al empezar un intento se borra el plan viejo). La copia de seguridad se rehace y se comprueba en cada intento (`saveVerifiedSafetyCopy`); la de un intento anterior solo queda como copia descargable del teléfono. Diarios de la versión anterior: solo se aceptan si nada se liberó (antes de `linked`); se tratan como intento nuevo desde `copying` sin copia, recuentos ni plan; los posteriores a `linked` se rechazan.

**Punto sin retorno = `linked`.** En `merge`/`save`, `linked` significa que la transacción de unión + comprobación + plan se confirmó; en `accountOnly`, que la copia está comprobada y la descarga terminó. Desde `linked` ya está decidido: no se ofrece «Ahora no» (`cancelLegacyLink` no hace nada), no existe `failed` que espere a la persona (los errores guardan `errorCode`, `retryAt` y `retryCount` y el motor reintenta solo con espera creciente, `nextLegacyLinkRetryDelayMs`: 1 s, 2 s, 4 s… hasta 30 s, al arrancar y con el temporizador del proveedor), la hoja se cierra (`status: linked`) y la persona ya ve los datos de la cuenta. La marca `gymlab.legacyLinked` es best-effort: si localStorage falla (cuota), el diario en IndexedDB es la autoridad para la puerta de arranque (`hasCompletedLegacyLinkJournal`, S9).

**Vaciado (S14).** Antes de vaciar se relee la base anónima con claves, se compara cada registro por identidad contra la cuenta y lo que falte (otra pestaña, pasos en segundo plano) se une antes en la misma transacción con la barrera y ampliando el plan (`appendPlan`). En `accountOnly` se rehace y comprueba la copia si apareció algo nuevo (nunca base vacía sin copia comprobada). El borrado va en una sola transacción rw de la base anónima que, dentro de la misma transacción, compara cada fila actual con la confirmada y solo borra las idénticas: otra fila nueva o cambiada se conserva y se procesa en la ronda siguiente.

**Programador de sincronización (S14).** Mientras el diario de la cuenta está antes del punto sin retorno (`copying`, `downloading`, `merging`, o `failed` con decisión y `failedFrom` en esas fases), `startSyncCycle` se aplaza con motivo `legacy_link` y el programador no toca la base de la cuenta. La descarga propia del motor (`downloading`) pasa `legacyLinkOwnDownload: true` y usa el lock de la cuenta con normalidad (`syncState.lock`).

**Memoria.** Las 10.000 series y las 20 fotos se mueven en la misma transacción de la unión (sin copia previa de fotos fuera de la transacción); la copia de seguridad las lee y compara aparte en `copying`. La prueba de memoria (`legacyLinkSinglePoint.test.ts`) exige que la transacción con 10.000 series y 20 fotos termine sin agotar el tiempo.

| Fase | Qué hace (idempotente) | Diario / estado que deja | Si se cierra la app |
|---|---|---|---|
| `undecided` | Espera decisión con datos anónimos y sesión; la app sigue en la base anónima (S1). | `phase: probing` | Al volver se repite la sonda. |
| `probing` | Sonda RLS de `sync_records` (`table_name, deleted`) por páginas: recuentos por tabla, `hasData`. Distingue `offline`, `needs_reauth` y `server`. Sin conexión al decidir no empieza (S12). | `probe: { status, hasData, tableCounts, liveCount }`; espera decisión (`save` si vacía; `merge`/`accountOnly` si tiene datos). | Diario `probing` + sonda repetida; la copia no empezó. |
| `copying` | Copia completa de la base anónima (todas las tablas, fotos incluidas) + claves de navegador del usuario en la copia previa de la cuenta; se lee de vuelta y compara fila a fila (S5). Si falta `attemptId`, empieza un intento nuevo (id, sin datos anteriores). Si falla, no se mueve nada. | `attemptId`, `safetyCopy: { verifiedAt, tables, browserStorageKeys }`; pasa a `downloading` (datos en cuenta) o `merging` (cuenta vacía). | La copia se rehace y se vuelve a comprobar en el mismo intento; el intento conserva su id. |
| `downloading` | Solo con datos en la cuenta (S7): pull completo por cursores con `legacyLinkOwnDownload` (usa el lock de la cuenta). Activa la espera de logros (S11) y la suelta al terminar o fallar. | `download: { completedAt, pages }`; pasa a `merging` (o a `linked` en `accountOnly`). | Cursores persistidos; el pull continúa donde quedó. |
| `merging` | **Punto sin retorno en una transacción rw de la cuenta**: unión con el motor de identidad, copia de `meta` de dispositivo (`copied`), comprobación de que cada registro de la fuente está en la cuenta (identidades; semilla y claves de dispositivo quedan fuera), recuentos esperados y relaciones (series→entrenos, días→rutinas, ítems→días, diarios→entrenos) y plan de subida en `syncState.legacyLinkUploadPlan` con `attemptId`. Si algo no cuadra (bloqueante, identidad o relación) se lanza dentro de la transacción y se deshace entera: `failed` con `merge_failed`, sin plan ni cambios en la cuenta. | `merge: { written, deleted, expectedCounts, detached }`, `linkedAt`; pasa a `linked`. | Si la transacción quedó, el plan con el `attemptId` del intento evita repetir la unión y se pasa a `linked`; si no quedó, el intento se repite desde `copying` con otro id. |
| `linked` | Punto sin retorno: escribe `gymlab.legacyLinked` (best-effort; si no se puede, el diario manda) y suelta la espera de logros. Nunca falla hacia la persona. | `linkedAt`; pasa a `emptied`. | Se reescribe la marca y se sigue; no hay «Ahora no». |
| `emptied` | Mueve las claves de navegador del usuario a la base de la cuenta (`syncState.clientStorage:*`), relee la anónima con claves, une lo que falte por identidad (misma barrera, `appendPlan: true` en el plan del intento) o rehace la copia comprobada en `accountOnly`, y borra en una transacción rw solo las filas idénticas a las confirmadas. | `emptiedAt`; pasa a `uploading` cuando no queda ninguna fila sin confirmar. | Repite la comprobación y el vaciado; lo que aparezca entre medias se une antes de borrar. Un error deja `retryAt`/`retryCount` y se reintenta solo. |
| `uploading` | Encola en lotes con cesión al navegador: todo lo sincronizable en cuenta vacía o solo las identidades del plan del intento (`plan.attemptId === journal.attemptId`; si no, error reintentable); `clientUpdatedAt` = `updatedAt` original (sin fecha: `createdAt`/día/época; futura se conserva y el servidor la recorta). Marca `syncState.bootstrap` y `bootstrapProgress`. Las ediciones concurrentes coalescen conservando su hora nueva. El push lo hace el programador; cada `applied`/`stale` suma 1. En `accountOnly` marca `bootstrap` con total 0 sin encolar. | `upload: { total, uploaded, enqueuedAt, doneAt }`; progreso en `syncState.bootstrapProgress`. Pasa a `done` cuando `uploaded >= total`. | La cola y el progreso persisten; se reanuda con los pendientes y no re-encola lo ya hecho. Un fallo al encolar deja `retryAt`/`retryCount` y `uploading` (sin `failed`). |
| `done` | Vínculo terminado; re-login no repite unión ni primera subida. | — | — |
| `cancelled` | «Ahora no» (S4), solo antes del punto sin retorno: cierra sesión y no toca datos; otro día se reinicia en `undecided`. | `phase: cancelled` | El diario cancelado se reinicia al volver a iniciar sesión. |
| `failed` | Solo antes del punto sin retorno. Guarda `failedFrom` y el código (`offline`, `needs_reauth`, `server`, `copy_failed`, `merge_failed`, `offline_decision`). No marca ni vacía; el teléfono sigue intacto. Reintentar abre un intento nuevo desde `copying` con otro `attemptId` (sin copia, recuentos ni plan anteriores). | `failedFrom`, `errorCode`, `attempts` | Sigue fallido hasta «Reintentar» o «Ahora no». |

**Decisiones donde el spec no detallaba (U7/T1, actualizadas en T4b)**:
- **Tablas**: todas las tablas de `merge` (incluidas `progressPhotos` y las tres del reloj) se mueven con el motor de identidad; `prs` se recalcula (derivado); catálogo sembrado (`exercises`, `papers`, `guides`) y stubs sociales quedan fuera (se reconstruyen/no son datos); el estado del motor (`syncOutbox`, `syncTombstones`, `syncCursors`, `syncState`) es de cada base. La política está en `domain/legacyLink.ts` y un test falla si aparece una tabla sin decisión. La comprobación de identidades de la barrera excluye la semilla (rutinas/días/ítems con id de semilla) y las claves de `meta` que no son `moved`.
- **Claves**: `localStorage` de datos del usuario (`goals`, `equipment`, `activeWorkout`, `routineDraft`, `plannerConfig`, `pendingPhotoAngle`, `liveHeartRateCapture`) se mueven a la cuenta y se quitan del storage global; tema/paleta y claves de dispositivo/control quedan en el teléfono; la sesión de Supabase (granero de `sb-*-auth-token*` y claves de control) nunca se copia. En `meta`, las sincronizadas se unen, las `carried` más `avatarUri` se copian a la cuenta y las claves de estado del dispositivo quedan. **S13 (U7 T3a)**: los cuatro contadores de logros (`achievementCumulativeBase`, `achievementPrBase`, `achievementPolicyActivation`, `achievementClaimsActivatedAt`) son datos de la cuenta y viajan como `meta` sincronizada; al unir teléfono y cuenta se aplica la regla de S13 (base nueva = total unido − max(avance del teléfono, avance de la cuenta), por logro y por ejercicio en `achievementPrBase`; fechas de activación, la más reciente; cuenta vacía pasa tal cual; premios ya ganados de ambos lados se conservan en `achievementClaims`). La primera descarga y el vínculo guardan lo que corresponda al pasado sin celebrar, y lo que se gane después celebra como siempre (marca `syncState.achievementSilence` con la hora de cierre).
- **Filas sin `updatedAt` o con fecha futura**: la hora original manda; si falta o es inválida se usa `createdAt`/día/época (nunca «ahora»), de modo que una edición real de otro teléfono gana. Una fecha futura se envía tal cual y la recorta `sync_push`.
- **S11**: la espera de logros (`syncState.initialPullHold`) se crea al abrir una base de cuenta que nunca sincronizó o durante un `downloading`, y se suelta al terminar la descarga (aunque venga vacía), ante error/offline/sesión vencida, al adoptar una cuenta vacía o por tope duro de 10 minutos; `evaluateAchievementClaims`/`bootstrapAchievementClaims` no escriben bases ni claims mientras está activa.
- **`accountOnly`** («Usar solo los de la cuenta»): copia comprobada, descarga de la cuenta, `linked`, vaciado (rehaciendo la copia si apareció algo nuevo en el teléfono) y `done` sin unión ni primera subida (marca `bootstrap` con total 0 para no bloquear el reset). Tras un intento fallido con unión, el plan viejo no se usa y la cuenta no recibe ninguna fila del teléfono.
- **L6 (2026-12-31)**: mientras el diario tiene decisión y está en `copying`, `downloading` o `merging` (o `failed` con `failedFrom` en esas fases), la base de la cuenta sigue siendo la activa para el motor, pero la app visible se cubre con una pantalla neutra sin onboarding, tour, logros, listas vacías ni hosts de fondo; la hoja va encima. Un fallo en esas fases devuelve la base activa a la anónima (el diario `failed` queda para «Reintentar», que vuelve a abrir la cuenta) y un arranque en frío con ese fallo no abre la cuenta: la persona ve sus datos. Otra pestaña que cambie `activeAccountId` recarga esta. En un teléfono nuevo, onboarding y tour esperan a que termine la primera descarga reutilizando la espera S11 (`initialPullHold`); sin conexión, sesión inválida o error la espera se suelta y nunca bloquea, y una cuenta nueva vacía ve el onboarding al terminar la primera descarga vacía. Los recuentos del vínculo y de la subida usan agrupación de millares también para cuatro cifras (`1.028` / `1,028`).
- **A1 (T4b, L9)**: `metaRepo.set`/`setJson` leen y escriben dentro de una misma transacción rw, de modo que dos escrituras solapadas del mismo ajuste se serializan y gana la última llamada, también sin cuentas.

## 6. Presupuesto del plan gratis

### 6.1 Límites verificados (2026-12-22)

| Hecho | Valor | Fuente |
|---|---|---|
| Base de datos (cuota de facturación) | **500 MB** en Free | https://supabase.com/pricing |
| Egress (unificado) | **5 GB** (5 GB cacheado) en Free; 250 GB en Pro | https://supabase.com/pricing · https://supabase.com/docs/guides/platform/manage-your-usage/egress |
| Usuarios activos al mes | 50.000 en Free; 100.000 en Pro | https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users |
| Pausa por inactividad | proyectos Free «paused after 1 week of inactivity» / «low activity in a 7-day period» (mitigado con el keepalive de 148.4 Q12) | https://supabase.com/pricing · https://supabase.com/docs/guides/deployment/going-into-prod |
| Backups descargables | no en Free; «Daily backups stored for 7 days» en Pro (mitigado con el volcado cifrado diario, 148.4 Q13/Q16) | https://supabase.com/docs/guides/deployment/going-into-prod |
| Disco real | 2 GB fijos en Free; **read-only al 95 % del disco** (1,9 GB); la cuota de 500 MB es de facturación y la restricción Fair Use (402) se evalúa por organización sobre el **promedio diario** | https://supabase.com/docs/guides/platform/database-size |
| Base preinstalada | ~40–60 MB de esquemas y extensiones en un proyecto nuevo | https://supabase.com/docs/guides/platform/database-size |
| Pro | desde **25 US$/mes** + compute (10 US$/mes del crédito incluido): 8 GB de disco, 100.000 MAU, 250 GB de egress, 7 días de backups, sin pausa | https://supabase.com/pricing |

Consecuencia: en Free quedan **~440 MB** útiles de datos. La restricción que ata es **el tamaño de la base**, no el egress ni los MAU.

### 6.2 Estimación por fila y por usuario activo (sin fotos)

Payload JSON compacto, sin `id` ni campos de dispositivo (estimaciones a validar con un export real del teléfono del owner):

| Origen | KB/fila (típico) | Escrituras/mes típico | Escrituras/mes intenso |
|---|---|---|---|
| `workouts` | 0,45 | 16 (4/semana) | 22 |
| `workoutSets` | 0,22 | 112 | 180 |
| `sessionJournals` | 0,18 | 8 | 22 |
| `dailySteps` | 0,18 | 30 | 30 |
| `bodyWeight` | 0,12 | 20 | 30 |
| `bodyMeasurements` + `skinfolds` | 0,25 + 0,30 | 2 + 2 | 4 + 4 |
| `mealEntries` | 0,60 | 30 | 90 (3/día) |
| `supplements` (check-ins) | 0,20 | 30 | 240 (8/día) |
| `routines` + `routineDays` + `routineItems` (ediciones) | 0,5 + 0,15 + 0,2 | 1 rutina + 3 días + 12 ítems | igual |
| `periodizationPlans` / `workoutTemplates` / `achievementClaims` / `meta` / `exerciseNotes` / resto | 0,1–2,0 | ~6 filas | ~10 filas |

- **Usuario activo típico**: ≈ **75 KB/mes** de payload → **~0,9 MB/año**.
- **Usuario intenso** (comidas diarias, pasos, suplementos, 5 sesiones/semana): ≈ **180–250 KB/mes** → **~2,4 MB/año**.
- **Overhead del servidor** (jsonb + cabecera de fila + índices PK y de pull): factor ≈ **1,7–1,9×** el payload. Almacenado: **~1,6 MB por usuario típico-año** y ~4,3 MB por usuario intenso-año. Tombstones: +~10 %, se purgan a los 90 días.

**Capacidad en 500 MB (≈440 MB útiles):**

| Escenario | Almacenado por cuenta | Cuentas hasta la cuota |
|---|---|---|
| 6 meses de historial típico | ~0,8 MB | ~550 |
| 1 año de historial típico | ~1,6 MB | **~275** |
| 2 años intensos | ~8,6 MB | ~50 |

La cuota de 500 MB se alcanza con **~250–550 cuentas activas** (según antigüedad e intensidad). El disparador «1.000 usuarios activos/mes» del owner (Q14/Q15) llega **tarde**: la base toca techo antes.

### 6.3 Egress por usuario activo/mes

| Concepto | Estimación |
|---|---|
| Pull de filas (propias de vuelta + 1,5 dispositivos de media) | ~110 KB |
| Respuestas de push (300 filas × ~60 B de estado) | ~18 KB |
| Cabeceras de un ciclo de pull (1 RPC) × 10 ciclos/día | ~150 KB |
| Refresh de sesión (Auth: ~2,5 KB × ~60/mes) | ~150 KB |
| **Total** | **~0,43 MB/usuario/mes** → 5 GB ≈ **>10.000 usuarios** |

El egress **no ata**; por eso el presupuesto se cuida con una petición de pull por ciclo, límites de lote y sin fotos (1 GB de file storage y 5 GB de egress se romperían primero si las fotos viajaran).

### 6.4 Regla de aviso del owner (Q14/Q15) y umbrales recomendados

Regla ya decidida: la tarea diaria **avisa** (no cambia de plan) al llegar a **1.000 usuarios activos/mes**, cuando la **base se acerca a 500 MB** o con el **primer ingreso**; el paso a Pro lo decide el owner. Se agrega el aviso de los 7 volcados cerca de 400 MB (Q16).

Para operar «se acerca a 500 MB» se proponen umbrales medidos por el job diario con la vista `sync_usage_by_user` + tamaño de base del dashboard:

| Señal | Aviso temprano | Decisión |
|---|---|---|
| Tamaño de base (cuota 500 MB) | **≥ 250 MB (50 %)** | **≥ 375 MB (75 %)** urgente |
| Usuarios activos/mes | ≥ 500 | ≥ 1.000 (regla del owner) |
| Cuentas con datos | ≥ 150 | ≥ 250 |
| Primer ingreso | — | sí (regla del owner) |

Pasar a Pro (25 US$/mes + compute) cuando la base pase de ~375 MB o los MAU se acerquen a 1.000; da 8 GB de disco, 250 GB de egress, backups de 7 días y quita la pausa y el keepalive.

## 7. Seguridad

### 7.1 Modelo de amenazas y respuestas

| Amenaza | Respuesta |
|---|---|
| Un usuario lee o escribe filas de otro | RLS `(select auth.uid()) = user_id` para `select`; **sin** grants de `insert/update/delete`; `sync_push` fuerza `user_id = auth.uid()` e ignora el que venga en el payload. Tests §7.2 |
| Petición sin sesión (`anon`) | `revoke all` sobre tablas y funciones; `sync_push`/`sync_pull` sin `execute` para `anon`; `auth.uid()` nulo → excepción `28000` |
| Cliente manipulado (SQL/PostgREST directo) | No hay camino de escritura directa; el servidor valida tabla, clave, tamaño, allowlist de `meta` y recorta horas. No puede fijar `revision` ni tocar otra cuenta |
| Cliente manipulado que escribe datos basura en su cuenta | Solo se daña a sí mismo; el tamaño está acotado (64 KiB/fila, 500 filas/1 MB por lote) y la cuota por usuario (decisión abierta n.º 6) protege la cuota compartida |
| Fuga de `service_role` | Nunca en la app (guard `authRepo.ts:52-55` + test de fuente); solo en la Edge Function `delete-account` (148.8) |
| Fuga de preferencias del dispositivo por `meta` | Allowlist en cliente (`SYNCED_META_KEYS`, `metaKeys.ts:108`) **y** en servidor (`sync_meta_keys`) + test de paridad |
| Vista de uso expuesta | `sync_usage_by_user` sin grants a roles cliente (las vistas saltan RLS por defecto: `https://supabase.com/docs/guides/database/postgres/row-level-security` §Views and RLS) |
| Fuerza bruta / costo | Cuenta real con correo verificado (148.4); validación y cuota; avisos de presupuesto (§6.4) |
| Datos de salud | Métricas corporales son datos sensibles: región EU, RLS privado, sin telemetría vinculada (C10), política de privacidad los declara (F126), borrado de cuenta en cascada (C14) |

### 7.2 Pruebas RLS (pgTAP, `supabase/tests/sync_records_rls_test.sql`)

Patrón de la guía (`supabase test new sync_records_rls`, `supabase test db`, `begin; select plan(n); ... rollback;`, con `set local role authenticated/anon` y `request.jwt.claims`; https://supabase.com/docs/guides/database/postgres/testing-row-level-security). Afirmaciones mínimas:

1. Privilegios: `anon` no tiene `select/insert/update/delete` sobre `sync_records` ni `execute` sobre `sync_push`/`sync_pull`; `authenticated` tiene `select` y **no** tiene `insert/update/delete`; `authenticated` sí ejecuta ambos RPC.
2. `anon` que intenta `select` recibe `42501` (permiso denegado) antes de cualquier política.
3. Usuario A (JWT `sub = A`) empuja una fila; el usuario B no la ve en `select` directo ni en `sync_pull`; el usuario A sí.
4. B empuja una fila con `user_id` de A en el payload: la fila queda con `user_id = B` (el campo del payload se ignora) y A no la ve.
5. B intenta `update`/`delete` SQL directo sobre una fila de A: `42501` (sin grant).
6. LWW (C7): edit t1 aplicado; reenvío con t0 → `stale`; edit t2 > t1 → `applied`; empate entre edición y borrado → gana el borrado; empate entre ediciones → `stale` (gana la existente); reenvío idéntico → `stale` idempotente.
7. Recorte de reloj: `client_updated_at` a +1 hora se guarda como `<= now()`; dos ediciones futuras en el mismo lote no quedan empatadas (`clock_timestamp()`); una edición con hora correcta posterior a un recorte gana.
8. Cada `applied` (insert y update) cambia `revision` y `server_updated_at`.
9. Validación: tabla desconocida, `data` no objeto, `data` > 64 KiB, `localDate` inválido, `claimKey` vacío, clave de `meta` fuera de la allowlist, `uid` inválido, lote de 501 filas, lote > 1 MB → `rejected` por fila o excepción `invalid_batch`/`batch_too_large`, sin escribir nada.
10. Tombstone: `deleted = true` con `deleted_at` queda en la tabla y `sync_pull` lo devuelve; `deleted = true` sin `deleted_at` se rechaza.
11. `sync_pull`: respeta el cursor por tabla (dos tablas con cursores distintos), el `limit` y el orden por `revision`; una tabla ausente del mapa de cursores se lee desde 0; no devuelve filas de otro usuario.
12. Cascada: borrar el usuario en `auth.users` elimina sus filas de `sync_records`.
13. `sync_usage_by_user` no es legible por `authenticated` ni `anon`.
14. `sync_clipped_sends` (D1): sin grants ni acceso directo para `authenticated`/`anon`, RLS encendida, cascada al borrar `auth.users`, purga >= 90 días y retención de la memoria por `send_id` (un mismo envío no se aplica dos veces; uno nuevo sí).

Las pruebas de servidor requieren Supabase CLI/Docker o un proyecto de pruebas; mientras no haya CLI, se ejecutan en el proyecto real con `supabase test db` o, como mínimo, con un script `psql` equivalente (decisión abierta n.º 9).

### 7.3 Guardas de fuente (vitest)

- **Sin `service_role`**: grep en `src/` de `service_role`, `sb_secret_` y variables `VITE_*` distintas de `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` (mismo patrón que `tests/integracion/telemetryIdentityGuard.test.ts`); extiende el guard de `authRepo.ts:52-55`.
- **Paridad de allowlists**: el test lee la migración SQL y compara `sync_tables` con `SYNCABLE_TABLES` ∪ singletons ∪ `meta`, y `sync_meta_keys` con `SYNCED_META_KEYS` (`metaKeys.ts:108`). Si alguien agrega una tabla o una clave sin su copia en el servidor, falla.
- **SDK diferido**: extender `tests/integracion/accountsDormant.test.ts` y `accountsDormantBuild.test.ts` (148.4 L2) a los módulos de sync: con el interruptor de cuentas apagado, `@supabase/supabase-js` sigue fuera de la entrada y precarga; los módulos de sync se suman a `PENDING_WIRING`/lista de dormidos según corresponda.

## 8. Unidades de implementación

Cada unidad es un commit propio; las de riesgo alto llevan `assess` con `escalate` ítem 1, review nativo y verificador independiente (regla de F148/F150). El runner es el de `PLAN.md`: `npm test` + `npm run build` dentro de `gymlab-app/`, más `supabase test db` donde aplique.

| U | Contenido | Commit sugerido | Riesgo | Depende de |
|---|---|---|---|---|
| **U1** | Migración SQL del servidor: `sync_tables`, `sync_meta_keys`, `sync_records`, secuencia, índices, checks, RLS y grants, `sync_push`, `sync_pull`, vista de uso, purga; pgTAP §7.2; `supabase/migrations` y `supabase/tests` versionados en el repo | `feat(sync): add sync_records schema, RLS and push/pull RPCs` | **Alto** (seguridad) | Proyecto Supabase (existe); decisión abierta n.º 1 |
| **U2** | Base local v25: `updatedAt` en `meta` sincronizada y `activeProgram`; `periodization.activeUid` en `SYNCED_META_KEYS` e `isActive` derivado (C8); identidad `seed:<slug>` de suplementos; extracción de `domain/recordIdentity.ts` compartido con `identityMerge`; guards de paridad §7.3 | `feat(sync): natural-key singletons and shared record identity (dexie v25)` | **Alto** (ítem 1: datos guardados) | — |
| **U3** | Base local v26: `syncOutbox`, `syncTombstones`, `syncCursors`, `syncState`; hooks de crear/editar/borrar; coalescing; `markRemoteApplyTransaction`; camino explícito para `clear()`/restauraciones; backoff acotado en la cola | `feat(sync): local outbox, tombstones and cursors with write hooks (dexie v26)` | **Alto** (ítem 1) | U2; coordina con 149.4 (una sola outbox) |
| **U4** | Motor de push: armado de lotes padre→hijo, llamada a `sync_push`, estados, reintentos y backoff, 401/`needs_reauth`, offline, partición por 413, guarda de entreno activo y de sesión | `feat(sync): push outbox batches with bounded retry` | **Alto** | U1, U3 |
| **U5** | Motor de pull + aplicar: `sync_pull` con cursores por tabla, paginado, orden por dependencia, reglas C7/C6 de §4.4, tombstones, remapeos (FK, catálogo, alimentos, snapshots), padre ausente y avance de cursores | `feat(sync): pull by table cursors and apply remote changes` | **Alto** | U1, U3, U4 |
| **U6** | Disparadores y UI: reconexión, foreground, debounce, periódico, throttle, «Sincronizar ahora», estado visible en Ajustes › Cuenta (es/en), textos de `failed` y exportar | `feat(sync): sync triggers, throttling and settings status` | Medio | U4, U5 |
| **U7** | Primera subida e interacción 148.6: sonda de cuenta, encolado masivo reanudable, progreso, encolado del plan de fusión, marca de bootstrap | `feat(sync): initial upload on first login and account probe` | **Alto** (ítem 1) | U3, U4; UI de adopción de 148.6 (Task 5) |
| **U8** | Presupuesto y operación: vista `sync_usage_by_user`, job diario con umbrales §6.4, purga de tombstones, cuota por usuario, coordinación con `delete-account` (148.8) | `feat(sync): usage view, tombstone purge and owner alerts` | Medio | U1; 148.4 (jobs diarios) |
| **U9** | Prueba de dos dispositivos (S5/F150.5): proyección normalizada por identidad y relaciones, sin huérfanas ni resurrecciones; integración real (Supabase local o proyecto de pruebas), e2e web con dos contextos y emulador | `test(sync): two-device convergence proof` | Medio | U4–U7 |

**Pruebas por unidad (mínimo):**

- **U1**: pgTAP de §7.2 (13 bloques); idempotencia de reenvío; dos usuarios aislados.
- **U2**: migración v24→v25 con base real (fake-indexeddb) conserva todo y agrega `updatedAt`; `metaKeys.test.ts` y `tableRegistry.test.ts` verdes; `identityMerge` (28 tests) intacto; C8 deriva un solo plan activo; suplementos sembrados comparten clave.
- **U3**: cada escritura en las 21 identidades encola una vez; dos ediciones coalescen conservando la última hora; borrar deja tombstone + entrada; migración, restauración y aplicación remota **no** encolan (también con `clear()` dentro de la transacción marcada); `clear()` fuera de restauración deja borrados en la cola; el diff explícito de la restauración encola altas y tombstones con la época de restauración; fallo de outbox aborta la escritura del usuario sin dejarla a medias; borrado en cascada de un entreno (`workoutDeletion`) deja todas las series en la cola.
- **U4**: contra un servidor falso en memoria con el contrato del SQL: `applied`/`stale`/`rejected`; orden padre→hijo estable; corte de red a mitad de lote sin perder ni duplicar; reintento idempotente; backoff acotado y 8 intentos → `failed`; lote partido por tamaño; 401 → `needs_reauth` con cola intacta; con entreno activo no corre.
- **U5**: pull sobre base vacía = descarga completa; con pendiente local más reciente se conserva el local; con pendiente más viejo gana el remoto y la entrada queda `superseded`; empate edición/borrado → borra; empate ediciones → remoto; remoto más nuevo revive lo borrado localmente; per-day gana el día más reciente; singletons y `claimKey`; `meta` ignora claves no sincronizadas; FK/catálogo/alimentos/snapshots remapeados; padre ausente no bloquea el resto y no avanza el cursor; aplicar dos veces no cambia nada.
- **U6**: disparadores se fusionan y respetan el mínimo de 5 min; manual siempre (salvo entreno activo); estado visible en es/en; nada aparece durante un entreno.
- **U7**: base con 2.757 filas (el backup real citado en PLAN 148.5) se encola y sube en lotes; matar a mitad y reanudar no duplica; `clientUpdatedAt` conserva el `updatedAt` original; cuenta vacía vs con datos; re-login no re-sube.
- **U8**: umbrales de la tabla §6.4; vista sin grants; purga S10 se lleva juntos el tombstone viejo del padre y sus hijos ocultos vivos, conserva a ambos si un hijo vivo es más nuevo que el borrado y nunca toca hijos de un padre vivo; cuota rechaza con `quota_exceeded` sin tocar la cola y cuenta también a los hijos ocultos.
- **U9**: dos bases con el servidor falso (o Supabase real) y escrituras offline de ambos lados (incluido borrado contra edición) convergen a la misma proyección; sin FKs huérfanas; sin resurrecciones.

## 9. Decisiones abiertas para el owner

1. **¿Tabla genérica `sync_records` o una tabla por entidad?** Recomendada: **genérica** (§3.1). Menos migraciones y una sola RLS/RPC para 21 orígenes; se acepta validación tipada más débil.
2. **Cursor: confirmar C6 (`revision`) en lugar de `server_updated_at`.** El brief de T1 mencionaba `server_updated_at` como cursor; C6 decidió número de revisión y es la fuente de verdad. Recomendada: **`revision` como cursor**, `server_updated_at` para el recorte y diagnóstico (si se prefiere el reloj, se rompe C6 y hay que revisar empates).
3. **Alcance de la primera versión.** ¿Las 18 tablas + los 10 `meta` + `activeProgram` y `exerciseNotes` (C3) en el mismo hito, o dejar singletons/`meta` para un segundo corte? Recomendada: **todo junto** (C3 ya lo decidió; sin `meta` no viajan nombre, objetivo de pasos ni onboarding).
4. **Migración local v25 para singletons.** Agregar `updatedAt` a las filas de `meta` sincronizadas y a `activeProgram`, y `periodization.activeUid` (C8) con `isActive` derivado. Recomendada: **sí** (sin eso la edición de `meta`/programa activo no tiene regla C7 y `periodizationPlans` puede quedar con dos activos).
5. **Camino de escritura del servidor.** `sync_push` `security definer` como único escritor (sin grants de escritura) o RPC `security invoker` + `grant insert/update` + trigger. Recomendada: **la primera** (un solo camino auditable; el trigger deja una puerta directa a PostgREST).
6. **Cuota por usuario.** ¿Rechazar el push con `quota_exceeded` al pasar **20 MB o 50.000 filas** por cuenta? Recomendada: **sí** (protege la cuota compartida de 500 MB de un cliente abusivo; nunca borra datos locales).
7. **Retención de tombstones.** 90 días en servidor y cliente. Recomendada: **90 días** (la revalidación de 30 días de F149.2 impide escrituras offline más allá de ese plazo, así que el riesgo de resurrección es acotado).
8. **Identidad de los suplementos sembrados.** Clave `seed:<nombre>` (los 8 de `SUPPLEMENT_SEED` viajan una sola vez por cuenta) o no sincronizarlos. Recomendada: **clave natural** (si no, dos dispositivos duplican los 8 y sus check-ins divergen).
9. **Dónde corren las pruebas SQL (pgTAP).** Supabase CLI local con Docker (`supabase test db`) versionando `supabase/migrations` y `supabase/tests`, o ejecutarlas a mano en el dashboard mientras no haya CLI. Recomendada: **CLI local en el repo** (reproducible y en CI cuando se pueda); si Docker no está disponible, se acepta correrlas en el proyecto de pruebas y se documenta.
10. **Umbrales de aviso del owner.** Mantener la regla Q14/Q15 (1.000 MAU, base cerca de 500 MB, primer ingreso) y precisar «cerca de 500 MB» con aviso temprano a **250 MB (50 %)** y aviso urgente a **375 MB (75 %)**, más 500 MAU y 150 cuentas. Recomendada: **sí** (§6.2: la base ata a ~250–550 cuentas).

## 10. Fuentes consultadas (2026-12-22)

- Supabase — Row Level Security (auth.uid(), `(select auth.uid())`, `to authenticated`, `revoke`/`grant`, políticas por operación, índices, vistas y RLS): https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase — RLS performance: https://supabase.com/docs/guides/database/postgres/row-level-security-performance
- Supabase — Testing RLS with pgTAP (`supabase/tests`, `supabase test db`, `set local role`, `results_eq`, `throws_ok`): https://supabase.com/docs/guides/database/postgres/testing-row-level-security
- Supabase — JavaScript upsert (`onConflict`, `ignoreDuplicates`, `.select()`): https://supabase.com/docs/reference/javascript/upsert
- Supabase — Postgres triggers: https://supabase.com/docs/guides/database/postgres/triggers
- Supabase — Precios y límites de plan (Free: 500 MB, 5 GB egress, 50.000 MAU, 2 proyectos, pausa tras 1 semana; Pro 25 US$/mes: 8 GB disco, 250 GB egress, 100.000 MAU, backups 7 días): https://supabase.com/pricing
- Supabase — Production Checklist (pausa de proyectos Free por baja actividad en 7 días; backups no descargables en Free): https://supabase.com/docs/guides/deployment/going-into-prod
- Supabase — Egress (cuotas Free 5 GB / Pro 250 GB; qué cuenta como egress): https://supabase.com/docs/guides/platform/manage-your-usage/egress
- Supabase — Database size (base preinstalada ~40–60 MB; disco Free 2 GB fijo; read-only al 95 %; cuota de 500 MB como cuota de facturación; Fair Use 402 sobre el promedio diario por organización): https://supabase.com/docs/guides/platform/database-size
- Supabase — Monthly Active Users (Free 50.000 / Pro 100.000): https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users
- Supabase — Billing FAQ (Fair Use, periodo de gracia, restricciones y cómo se levantan): https://supabase.com/docs/guides/platform/billing-faq
- Patrón offline-first con Supabase (tercero, no oficial): pull incremental por checkpoint con orden determinista y push con guardas de concurrencia optimista — https://rxdb.info/replication-supabase.html

Nota: en el índice oficial de documentación de Supabase (`https://supabase.com/docs/llms.txt`, consultado el 2026-12-22) no hay una guía propia de sincronización offline-first; los patrones de cursor, tombstones y resolución de conflictos se apoyan en las decisiones C5–C7 del proyecto y en el patrón de replicación citado, no en una receta oficial.

---

## Apéndice A — Migración SQL vigente

Destino: `supabase/migrations/20261222000000_sync_records.sql` (raíz del repo, junto a `supabase/tests/`). La versión aplicada en local (T2b, D1–D4 y medida de fila/lote) es la copia siguiente; el proyecto real no se tocó.

```sql
-- F150 U1 — sync_records: esquema, RLS y RPC de sincronización.
-- Diseño: docs/specs/2026-12-22-sync-supabase-design.md §3, §6, §7 y Apéndice A (revisado en U1).
-- Decisiones: C3 (clave natural), C4 (localDate), C6 (cursor por revision), C7 (LWW con recorte de reloj).
-- Modelo de escritura: único escritor public.sync_push (security definer). Los roles cliente solo
-- pueden leer sus propias filas por RLS; no tienen privilegios de escritura directa.

-- 1. Cursor de revisión (C6): cada insert/update aplicado consume un nextval.
create sequence public.sync_revision_seq as bigint;
revoke all on sequence public.sync_revision_seq from public, anon, authenticated;

-- 2. Allowlists de orígenes (copia servidor de SYNCABLE_TABLES + singletons + meta; diseño §2.1-2.2).
create table public.sync_tables (
  name text primary key,
  identity_kind text not null check (identity_kind in
    ('uid', 'local_date', 'claim_key', 'singleton', 'exercise_note', 'meta_key', 'supplement'))
);

insert into public.sync_tables (name, identity_kind) values
  ('workouts', 'uid'),
  ('workoutSets', 'uid'),
  ('routines', 'uid'),
  ('routineDays', 'uid'),
  ('routineItems', 'uid'),
  ('bodyWeight', 'local_date'),
  ('profile', 'singleton'),
  ('bodyMeasurements', 'local_date'),
  ('skinfolds', 'local_date'),
  ('dailySteps', 'local_date'),
  ('mealEntries', 'uid'),
  ('foods', 'uid'),
  ('sessionJournals', 'uid'),
  ('benchmarkResults', 'uid'),
  ('periodizationPlans', 'uid'),
  ('workoutTemplates', 'uid'),
  ('supplements', 'supplement'),
  ('achievementClaims', 'claim_key'),
  ('activeProgram', 'singleton'),
  ('exerciseNotes', 'exercise_note'),
  ('meta', 'meta_key');

-- Allowlist de claves de meta (copia de SYNCED_META_KEYS; la paridad la vigila un test).
create table public.sync_meta_keys (
  key text primary key
);

insert into public.sync_meta_keys (key) values
  ('profileName'),
  ('heightCm'),
  ('bodySex'),
  ('birthDate'),
  ('stepsGoal'),
  ('strideLengthCm'),
  ('onboardingAnswers'),
  ('onboardingDone'),
  ('exerciseFavorites'),
  ('routineFavorites'),
  -- C8: puntero al plan de periodización activo (U2, Dexie v25).
  ('periodization.activeUid'),
  -- F150 U7 T3a (S13): contadores de logros de la cuenta.
  ('achievementClaimsActivatedAt'),
  ('achievementCumulativeBase'),
  ('achievementPolicyActivation'),
  ('achievementPrBase');

revoke all on table public.sync_tables from public, anon, authenticated;
revoke all on table public.sync_meta_keys from public, anon, authenticated;
grant select on table public.sync_tables to authenticated;
grant select on table public.sync_meta_keys to authenticated;

-- 3. Registros genéricos: una fila por (cuenta, tabla, clave natural).
create table public.sync_records (
  user_id           uuid        not null references auth.users (id) on delete cascade,
  table_name        text        not null references public.sync_tables (name),
  record_key        text        not null,
  uid               uuid        null,
  data              jsonb       not null default '{}'::jsonb,
  deleted           boolean     not null default false,
  deleted_at        timestamptz null,
  client_updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  revision          bigint      not null,
  device_id         text        null,
  constraint sync_records_pkey primary key (user_id, table_name, record_key),
  constraint sync_records_record_key_len check (char_length(record_key) between 1 and 120),
  constraint sync_records_data_object check (jsonb_typeof(data) = 'object'),
  -- Tamaño lógico del JSON (sin depender de la compresión TOAST del almacenamiento).
  constraint sync_records_data_size check (octet_length(data::text) <= 65536),
  constraint sync_records_deleted_at check (
    (deleted and deleted_at is not null) or (not deleted and deleted_at is null)
  ),
  constraint sync_records_revision_positive check (revision > 0),
  constraint sync_records_device_id_len check (device_id is null or char_length(device_id) between 1 and 64)
);

-- Pull: cursor por tabla dentro de un usuario.
create index sync_records_pull_idx on public.sync_records (user_id, table_name, revision);
-- Purga diaria de tombstones: solo filas borradas.
create index sync_records_purge_idx on public.sync_records (server_updated_at) where deleted;

-- RLS: lectura de lo propio por la API; las escrituras van por sync_push().
alter table public.sync_records enable row level security;

revoke all on table public.sync_records from public, anon, authenticated;
grant select on table public.sync_records to authenticated;

create policy sync_records_select_own
  on public.sync_records
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Defensa en profundidad para escrituras privilegiadas: la clave de meta debe estar en la allowlist.
create function public.sync_records_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.table_name = 'meta'
     and not exists (select 1 from public.sync_meta_keys k where k.key = new.record_key) then
    raise exception 'invalid_meta_key' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.sync_records_guard() from public, anon, authenticated;

create trigger sync_records_guard
  before insert or update on public.sync_records
  for each row execute function public.sync_records_guard();

-- C6: serializa las escrituras de un mismo usuario hasta el commit para que la
-- revision asignada por nextval respete el orden de commit tambien si otra via
-- (mantenimiento/pruebas) escribe sin pasar por sync_push. Sin esto, una
-- transaccion que confirma tarde con una revision menor podria quedar por debajo
-- del cursor y no volver a salir nunca en sync_pull.
create function public.sync_records_serialize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text, 0)
  );
  return new;
end;
$$;

revoke all on function public.sync_records_serialize() from public, anon, authenticated;

create trigger sync_records_serialize
  before insert or update on public.sync_records
  for each row execute function public.sync_records_serialize();

-- 3b. Memoria de envíos recortados (D1): solo se recuerdan los envíos cuya hora el
-- servidor recortó, con su send_id, para que un mismo envío no se aplique dos veces
-- aunque la hora recortada vuelva a superar a la fila vigente. Sin acceso directo de
-- roles cliente, en cascada con la cuenta y purgada junto a los tombstones (>= 90 días).
create table public.sync_clipped_sends (
  user_id               uuid        not null references auth.users (id) on delete cascade,
  table_name            text        not null references public.sync_tables (name),
  record_key            text        not null,
  send_id               text        not null,
  raw_client_updated_at timestamptz not null,
  raw_deleted_at        timestamptz null,
  applied_at            timestamptz not null,
  created_at            timestamptz not null default clock_timestamp(),
  constraint sync_clipped_sends_pkey primary key (user_id, table_name, record_key, send_id),
  constraint sync_clipped_sends_send_id_len check (char_length(send_id) between 1 and 120),
  constraint sync_clipped_sends_record_key_len check (char_length(record_key) between 1 and 120)
);

create index sync_clipped_sends_purge_idx on public.sync_clipped_sends (created_at);

alter table public.sync_clipped_sends enable row level security;
revoke all on table public.sync_clipped_sends from public, anon, authenticated;

-- 4. Clave de identidad derivada del payload (nunca se confía en la clave enviada).
create function public.sync_record_key(
  p_table text,
  p_kind text,
  p_uid uuid,
  p_data jsonb,
  p_hint text
) returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_key text;
begin
  case p_kind
    when 'uid' then
      if p_uid is null then
        return null;
      end if;
      if (p_data ->> 'uid') is not null and (p_data ->> 'uid') <> p_uid::text then
        return null;
      end if;
      v_key := p_uid::text;
    when 'local_date' then
      v_key := p_data ->> 'localDate';
      if v_key is null or v_key !~ '^\d{4}-\d{2}-\d{2}$' then
        return null;
      end if;
      begin
        perform v_key::date;
      exception when others then
        return null;
      end;
    when 'claim_key' then
      v_key := p_data ->> 'claimKey';
      if v_key is null or btrim(v_key) = '' or char_length(v_key) > 120 then
        return null;
      end if;
    when 'singleton' then
      v_key := '1';
    when 'exercise_note' then
      v_key := p_data ->> 'exerciseId';
      if v_key is null or v_key !~ '^\d{1,9}$' then
        return null;
      end if;
      v_key := 'ex:' || v_key;
    when 'meta_key' then
      v_key := p_data ->> 'key';
      if v_key is null
         or not exists (select 1 from public.sync_meta_keys k where k.key = v_key) then
        return null;
      end if;
    when 'supplement' then
      if p_hint is not null and p_hint ~ '^seed:[a-z0-9-]{1,60}$' then
        v_key := p_hint;
      elsif p_uid is not null then
        v_key := p_uid::text;
      else
        return null;
      end if;
    else
      return null;
  end case;

  if p_hint is not null and p_hint <> '' and p_hint <> v_key then
    return null;
  end if;
  return v_key;
end;
$$;

revoke all on function public.sync_record_key(text, text, uuid, jsonb, text) from public, anon, authenticated;

-- 5. Subida: LWW de C7 con recorte de reloj, empate gana borrado, revision nueva en cada
--    insert/update aplicado (C6), estado por fila y cuota por cuenta (20 MB o 50.000 filas).
create function public.sync_push(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_batch_rows  constant bigint := 500;
  c_max_batch_bytes constant bigint := 1048576;
  c_quota_rows      constant bigint := 50000;
  c_quota_bytes     constant bigint := 20971520; -- 20 MiB
  v_user        uuid := auth.uid();
  v_row         jsonb;
  v_idx         int := 0;
  v_out         jsonb := '[]'::jsonb;
  v_table       text;
  v_kind        text;
  v_key         text;
  v_uid         uuid;
  v_data        jsonb;
  v_device      text;
  v_deleted     boolean;
  v_ts          timestamptz;
  v_raw_ts      timestamptz;
  v_del_at      timestamptz;
  v_raw_del_at  timestamptz;
  v_was_clipped boolean;
  v_send        text;
  v_eff         timestamptz;
  v_now         timestamptz;
  v_cur         public.sync_records%rowtype;
  v_cur_eff     timestamptz;
  v_wins        boolean;
  v_used_rows   bigint;
  v_used_bytes  bigint;
  v_old_bytes   bigint;
  v_proj_rows   bigint;
  v_proj_bytes  bigint;
  v_mem_bytes   bigint;
  v_need_mem    boolean;
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;

  if jsonb_array_length(p_rows) > c_max_batch_rows
     or octet_length(p_rows::text) > c_max_batch_bytes then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;

  -- Serializa los pushes de un mismo usuario para que el orden de commit respete la revisión (C6).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));

  -- La cuota incluye la memoria de envíos recortados (S7) para que no crezca sin límite.
  select coalesce((select count(*) from public.sync_records r where r.user_id = v_user), 0)
           + coalesce((select count(*) from public.sync_clipped_sends c where c.user_id = v_user), 0),
         coalesce((select sum(pg_column_size(r.data)) from public.sync_records r where r.user_id = v_user), 0)
           + coalesce((select sum(pg_column_size(c)) from public.sync_clipped_sends c where c.user_id = v_user), 0)
    into v_used_rows, v_used_bytes;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;

    if jsonb_typeof(v_row) is distinct from 'object' then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_fields');
      continue;
    end if;

    -- clock_timestamp() por fila: dos horas futuras del mismo lote no quedan empatadas al recortarse.
    v_now := clock_timestamp();
    v_table := v_row ->> 'table';

    select t.identity_kind into v_kind
      from public.sync_tables t
     where t.name = v_table;
    if v_kind is null then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'unknown_table');
      continue;
    end if;

    v_data := v_row -> 'data';
    if v_data is null
       or jsonb_typeof(v_data) <> 'object'
       or octet_length(v_data::text) > 65536 then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_data');
      continue;
    end if;

    begin
      v_uid := nullif(v_row ->> 'uid', '')::uuid;
      v_deleted := coalesce((v_row ->> 'deleted')::boolean, false);
      v_device := nullif(v_row ->> 'device', '');
      if char_length(coalesce(v_device, '')) > 64 then
        raise exception 'device_id too long';
      end if;

      if jsonb_typeof(v_row -> 'send_id') is distinct from 'string' then
        raise exception 'invalid send_id';
      end if;
      v_send := nullif(v_row ->> 'send_id', '');
      if v_send is null or btrim(v_send) = '' or char_length(v_send) > 120 then
        raise exception 'invalid send_id';
      end if;

      v_ts := (v_row ->> 'client_updated_at')::timestamptz;
      if v_ts is null then
        raise exception 'missing client_updated_at';
      end if;
      v_raw_ts := v_ts;
      v_ts := least(v_ts, v_now);

      if v_deleted then
        v_del_at := (v_row ->> 'deleted_at')::timestamptz;
        if v_del_at is null then
          raise exception 'deleted without deleted_at';
        end if;
        v_raw_del_at := v_del_at;
        v_del_at := least(v_del_at, v_now);
      else
        v_del_at := null;
        v_raw_del_at := null;
      end if;
      v_was_clipped := v_raw_ts > v_now or (v_deleted and v_raw_del_at > v_now);
    exception when others then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_fields');
      continue;
    end;

    v_key := public.sync_record_key(v_table, v_kind, v_uid, v_data, v_row ->> 'record_key');
    if v_key is null then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_key');
      continue;
    end if;

    -- D1: el recuerdo del envío recortado se consulta siempre antes de aplicar.
    if exists (
      select 1
        from public.sync_clipped_sends c
       where c.user_id = v_user
         and c.table_name = v_table
         and c.record_key = v_key
         and c.send_id = v_send
    ) then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'stale');
      continue;
    end if;

    select * into v_cur
      from public.sync_records r
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key
       for update;

    if not found then
      v_need_mem := v_was_clipped;
      if v_need_mem then
        v_mem_bytes := pg_column_size(row(
          v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
        )::public.sync_clipped_sends);
      else
        v_mem_bytes := 0;
      end if;
      if v_used_rows + 1 + (case when v_need_mem then 1 else 0 end) > c_quota_rows
         or v_used_bytes + pg_column_size(v_data) + v_mem_bytes > c_quota_bytes then
        raise exception 'quota_exceeded' using errcode = '54000';
      end if;

      insert into public.sync_records (
        user_id, table_name, record_key, uid, data, deleted, deleted_at,
        client_updated_at, server_updated_at, revision, device_id
      ) values (
        v_user, v_table, v_key, v_uid, v_data, v_deleted, v_del_at,
        v_ts, v_now, nextval('public.sync_revision_seq'), v_device
      );

      v_used_rows := v_used_rows + 1 + (case when v_need_mem then 1 else 0 end);
      v_used_bytes := v_used_bytes + pg_column_size(v_data) + v_mem_bytes;
      if v_was_clipped then
        insert into public.sync_clipped_sends (
          user_id, table_name, record_key, send_id,
          raw_client_updated_at, raw_deleted_at, applied_at
        ) values (
          v_user, v_table, v_key, v_send,
          v_raw_ts, v_raw_del_at, v_now
        );
      end if;
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'applied');
      continue;
    end if;

    v_cur_eff := case when v_cur.deleted then v_cur.deleted_at else v_cur.client_updated_at end;
    v_eff := case when v_deleted then v_del_at else v_ts end;
    v_wins := v_eff > v_cur_eff
              or (v_eff = v_cur_eff and v_deleted and not v_cur.deleted);

    if not v_wins then
      -- S7: el recuerdo cubre también los envíos recortados que salieron stale.
      if v_was_clipped then
        v_mem_bytes := pg_column_size(row(
          v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
        )::public.sync_clipped_sends);
        if v_used_rows + 1 > c_quota_rows
           or v_used_bytes + v_mem_bytes > c_quota_bytes then
          raise exception 'quota_exceeded' using errcode = '54000';
        end if;
        insert into public.sync_clipped_sends (
          user_id, table_name, record_key, send_id,
          raw_client_updated_at, raw_deleted_at, applied_at
        ) values (
          v_user, v_table, v_key, v_send,
          v_raw_ts, v_raw_del_at, v_now
        );
        v_used_rows := v_used_rows + 1;
        v_used_bytes := v_used_bytes + v_mem_bytes;
      end if;
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'stale');
      continue;
    end if;

    select pg_column_size(r.data) into v_old_bytes
      from public.sync_records r
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key;
    v_need_mem := v_was_clipped;
    if v_need_mem then
      v_mem_bytes := pg_column_size(row(
        v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
      )::public.sync_clipped_sends);
    else
      v_mem_bytes := 0;
    end if;
    v_proj_rows := v_used_rows + (case when v_need_mem then 1 else 0 end);
    v_proj_bytes := v_used_bytes - coalesce(v_old_bytes, 0) + pg_column_size(v_data) + v_mem_bytes;
    if v_proj_rows > c_quota_rows or v_proj_bytes > c_quota_bytes then
      raise exception 'quota_exceeded' using errcode = '54000';
    end if;

    update public.sync_records r
       set uid = v_uid,
           data = v_data,
           deleted = v_deleted,
           deleted_at = v_del_at,
           client_updated_at = v_ts,
           server_updated_at = v_now,
           revision = nextval('public.sync_revision_seq'),
           device_id = v_device
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key;

    v_used_rows := v_proj_rows;
    v_used_bytes := v_proj_bytes;
    if v_was_clipped then
      insert into public.sync_clipped_sends (
        user_id, table_name, record_key, send_id,
        raw_client_updated_at, raw_deleted_at, applied_at
      ) values (
        v_user, v_table, v_key, v_send,
        v_raw_ts, v_raw_del_at, v_now
      );
    end if;
    v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'applied');
  end loop;

  return jsonb_build_object('results', v_out);
end;
$$;

revoke all on function public.sync_push(jsonb) from public, anon, authenticated;
grant execute on function public.sync_push(jsonb) to authenticated;

-- 6. Bajada: una página por llamada, cursor independiente por tabla y orden por revisión (C6).
create function public.sync_pull(
  p_cursors jsonb default '{}'::jsonb,
  p_limit int default 500
)
returns table (
  table_name text,
  record_key text,
  uid uuid,
  data jsonb,
  deleted boolean,
  deleted_at timestamptz,
  client_updated_at timestamptz,
  server_updated_at timestamptz,
  revision bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with cursors as (
    select t.name as table_name,
           case
             when (p_cursors ->> t.name) ~ '^[0-9]{1,18}$' then (p_cursors ->> t.name)::bigint
             else 0
           end as rev
      from public.sync_tables t
  )
  select r.table_name, r.record_key, r.uid, r.data, r.deleted, r.deleted_at,
         r.client_updated_at, r.server_updated_at, r.revision
    from cursors c
    join public.sync_records r
      on r.table_name = c.table_name
     and r.revision > c.rev
     and r.user_id = (select auth.uid())
   order by r.revision
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

revoke all on function public.sync_pull(jsonb, integer) from public, anon, authenticated;
grant execute on function public.sync_pull(jsonb, integer) to authenticated;

-- 7. Uso por usuario para los avisos del owner (diseño §6.4). La vista es del dueño (postgres) y
--    salta RLS por defecto: NO se da select a roles cliente.
create view public.sync_usage_by_user as
  select u.user_id,
         sum(u.rows)::bigint as rows,
         sum(u.payload_bytes)::bigint as payload_bytes
    from (
      select r.user_id,
             count(*)::bigint as rows,
             coalesce(sum(pg_column_size(r.data)), 0)::bigint as payload_bytes
        from public.sync_records r
       group by r.user_id
      union all
      select c.user_id,
             count(*)::bigint as rows,
             coalesce(sum(pg_column_size(c)), 0)::bigint as payload_bytes
        from public.sync_clipped_sends c
       group by c.user_id
    ) u
   group by u.user_id;

revoke all on table public.sync_usage_by_user from public, anon, authenticated;

-- 8. Purga de tombstones con más de 90 días (job diario del owner; no ejecutable por roles cliente).
--    S10: un borrado de padre se lleva juntos sus hijos ocultos (filas vivas cuyo padre
--    está borrado) para que un teléfono nuevo no reciba hijos sin padre. Si algún hijo
--    vivo es más nuevo que el borrado del padre (esperando renacimiento) se conservan
--    ambos. Nunca toca hijos de un padre vivo.
create function public.sync_purge_tombstones(p_days int default 90)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted bigint := 0;
  v_cutoff timestamptz;
  v_parent record;
  v_has_newer boolean;
  v_count bigint;
begin
  if p_days is null or p_days < 1 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  v_cutoff := clock_timestamp() - make_interval(days => p_days);

  for v_parent in
    select r.user_id, r.table_name, r.record_key, r.deleted_at
      from public.sync_records r
     where r.deleted
       and r.server_updated_at < v_cutoff
       and r.table_name in ('routines', 'routineDays', 'workouts')
     order by case r.table_name when 'routines' then 1 when 'routineDays' then 2 else 3 end
  loop
    -- Si el registro ya no existe (p. ej. cayó con un ancestro) se omite.
    if not exists (
      select 1 from public.sync_records r
       where r.user_id = v_parent.user_id
         and r.table_name = v_parent.table_name
         and r.record_key = v_parent.record_key
         and r.deleted
    ) then
      continue;
    end if;

    if v_parent.table_name = 'workouts' then
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and c.table_name in ('workoutSets', 'sessionJournals')
           and c.data ->> 'workoutUid' = v_parent.record_key
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and c.table_name in ('workoutSets', 'sessionJournals')
         and c.data ->> 'workoutUid' = v_parent.record_key
         and not c.deleted;
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    elsif v_parent.table_name = 'routineDays' then
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and c.table_name = 'routineItems'
           and c.data ->> 'routineDayUid' = v_parent.record_key
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and c.table_name = 'routineItems'
         and c.data ->> 'routineDayUid' = v_parent.record_key
         and not c.deleted;
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    else
      -- routines: días vivos, ítems vivos de esos días y activeProgram vivo de la rutina.
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and (
             (c.table_name = 'routineDays' and c.data ->> 'routineUid' = v_parent.record_key)
             or (c.table_name = 'routineItems' and c.data ->> 'routineDayUid' in (
                  select d.record_key from public.sync_records d
                   where d.user_id = v_parent.user_id
                     and d.table_name = 'routineDays'
                     and d.data ->> 'routineUid' = v_parent.record_key))
             or (c.table_name = 'activeProgram' and c.data ->> 'routineUid' = v_parent.record_key)
           )
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and not c.deleted
         and (
           (c.table_name = 'routineDays' and c.data ->> 'routineUid' = v_parent.record_key)
           or (c.table_name = 'routineItems' and c.data ->> 'routineDayUid' in (
                select d.record_key from public.sync_records d
                 where d.user_id = v_parent.user_id
                   and d.table_name = 'routineDays'
                   and d.data ->> 'routineUid' = v_parent.record_key))
           or (c.table_name = 'activeProgram' and c.data ->> 'routineUid' = v_parent.record_key)
         );
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    end if;

    delete from public.sync_records r
     where r.user_id = v_parent.user_id
       and r.table_name = v_parent.table_name
       and r.record_key = v_parent.record_key
       and r.deleted
       and r.server_updated_at < v_cutoff;
    get diagnostics v_count = row_count;
    v_deleted := v_deleted + v_count;
  end loop;

  -- Tombsones de otros tipos (sin hijos ocultos) siguen la purga normal de 90 días.
  delete from public.sync_records r
   where r.deleted
     and r.table_name not in ('routines', 'routineDays', 'workouts')
     and r.server_updated_at < v_cutoff;
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;

  -- La memoria de envíos recortados se conserva al menos 90 días (misma purga diaria).
  delete from public.sync_clipped_sends c
   where c.created_at < clock_timestamp() - make_interval(days => greatest(p_days, 90));
  return v_deleted;
end;
$$;

revoke all on function public.sync_purge_tombstones(integer) from public, anon, authenticated;
```

## Apéndice B — Ejemplos del contrato

**Subida** (`sync_push`):

```json
[
  { "table": "workouts", "record_key": "0193b0c4-7a11-7c3e-9a10-5f0c2b8e4d21",
    "uid": "0193b0c4-7a11-7c3e-9a10-5f0c2b8e4d21", "deleted": false,
    "client_updated_at": "2026-12-22T10:15:00.000Z", "device": "3f9c2a7e",
    "send_id": "6e0f7c1a-2b3d-4e5f-8a9b-0c1d2e3f4a5b",
    "data": { "startedAt": "2026-12-22T09:00:00.000Z", "localDate": "2026-12-22",
              "routineId": 12, "routineDayId": 41, "routineSlug": "full-body-3",
              "dayIndex": 2, "notes": "", "uid": "0193b0c4-…", "updatedAt": "2026-12-22T10:15:00.000Z" } },
  { "table": "bodyWeight", "record_key": "2026-12-22", "uid": "0193b0c4-…",
    "deleted": false, "client_updated_at": "2026-12-22T07:01:00.000Z",
    "send_id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    "data": { "localDate": "2026-12-22", "weightKg": 78.4, "createdAt": "2026-12-22T07:01:00.000Z",
              "uid": "0193b0c4-…", "updatedAt": "2026-12-22T07:01:00.000Z" } },
  { "table": "workoutSets", "record_key": "0193b0c4-…", "uid": "0193b0c4-…", "deleted": true,
    "client_updated_at": "2026-12-22T10:20:00.000Z", "deleted_at": "2026-12-22T10:20:00.000Z",
    "send_id": "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a",
    "data": {} }
]
```

Respuesta: `{ "results": [ { "index": 1, "status": "applied" }, { "index": 2, "status": "stale" }, { "index": 3, "status": "applied" } ] }`.

**Bajada** (`sync_pull({ "workouts": 118, "workoutSets": 120 }, 500)`): devuelve filas con `revision >` el cursor de su tabla, ordenadas por `revision`; el cliente avanza `syncCursors.workouts` al máximo aplicado de `workouts` y `syncCursors.workoutSets` al máximo aplicado de `workoutSets`.
