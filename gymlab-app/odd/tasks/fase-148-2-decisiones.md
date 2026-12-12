# F148.2 — Material para cerrar C1–C14

**Estado (2026-12-11): sesión cerrada.** Decididas C1, C2, C3, C4, C5, C6, C7, C8, C10, C14 y `achievementClaims`; cerradas por evidencia C11 y C12; **diferida** C9 (hasta M4); **pendiente de dato del owner** C13 (titular: nombre/razón social y NIF, va con la política, que se alinea al final).

**Para qué:** abrir la sesión de decisiones de cuentas sin releer el código. Cada decisión trae el dato duro del repo, dos opciones con costo y riesgo, y una recomendación. **Ninguna decisión está tomada** (doble check de citas: 2026-12-11): las cierra el owner (usuario) en 148.2; este documento solo las prepara.

**Cómo se usa:** ir en el orden de la tabla de abajo. Cada decisión cerrada se registra en `fase-148-cuentas-y-migracion-legacy.md` (Log) y, si cambia el modelo de datos, se refleja en la spec `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md`.

## Orden recomendado

| Orden | Decisión | Desbloquea |
|---|---|---|
| 1 | **C2** seed por `slug`/día + remapeo de FK | 148.5, 148.6, F150 |
| 2 | **C1** bloquear el cambio de cuenta | 148.4, 148.6, 148.7, F149 |
| 3 | **C3 + C4** clave natural en singletons y LWW por día | 148.5 (v23), 148.6, F150 |
| 4 | **C5** restore = verdad local | 148.5, F150.2 |
| 5 | **C7** el borrado gana siempre | 148.8, F150.2 |
| 6 | **C13 + C14** titular y URL de borrado (datos del owner) | F126, release, Play |
| 7 | **C10** identidad en telemetría | 148.9, 159.4 |
| 8 | **C6 + C8** cursor por revisión y plan activo | F150 |
| 9 | **C9** compra anónima | M4 (post-F150) |

**Cerradas, no volver a la mesa:** C11 (stub social) y C12 (Auto Backup). **Requieren dato del owner:** C9, C13, C14. **Pueden esperar a F149/F150:** C6, C7, C8, C9 y C10 (si 148.9 se difiere).

---

## C1 — Cambio de cuenta en el mismo dispositivo
- **En juego**: si el teléfono puede pasar de la cuenta A a la B sin subir ni borrar los datos de A.
- **Dato duro** (`src/data/repositories/dexie/schema.ts:81`): una sola base (`new Dexie('GymLabDB')`), sin scope de cuenta; no existe aún cursor ni outbox que particionar.
- **A**: bloquear el cambio — logout conserva Dexie, login con otra cuenta exige exportar + wipe. Costo S. Riesgo: fricción y sensación de pérdida si no se explica.
- **B**: particionar por cuenta (base/namespace + outbox + cursor por `userId`). Costo L. Riesgo: duplicar 30 tablas antes de que exista sync.
- **Recomendación**: **A** — sin outbox ni cursor, particionar es una migración total; bloquear + exportar reusa `exportBackup` (`src/data/backup.ts:64`).
- **Bloquea**: 148.4, 148.6, 148.7 y toda F149.
- **DECIDIDA (2026-12-11)** — diseño del usuario, factible tal cual: **una base local por cuenta** y **adopción al iniciar sesión**. Verbatim: «base por cuenta y adopcion al iniciar sesion … si no hay datos, se muestre la opcion de iniciar sesion, ya despues se podra usar sin conexion, como el modo que tiene steam … para las personas que si tienen datos, en lugar de enseñar el login … quiero que se muestre la app como tal pero en maspage pueda iniciar sesion, para que cuando lo haga se sincronicen los datos con la cuenta».
  - **Sin datos de usuario** → pantalla de login primero; después offline estilo Steam (F149).
  - **Con datos de usuario** (cohorte actual, <100) → la app abre normal; login desde «Más»; al iniciar sesión se ofrece adoptar los datos del dispositivo.
  - **Condiciones**: (1) «tener datos» se mide con datos del usuario, nunca con filas del seed (148.3); (2) si la cuenta ya tiene datos de otro dispositivo, rige la elección de 148.6 (fusionar o conservar como copia exportable), nunca adopción automática; (3) el primer login requiere red: instalación nueva sin conexión → «conectate para crear tu cuenta»; (4) sigue vigente la ventana de C15 (solo lectura al día 91 sin cuenta), ajustable en 148.7.
  - **Qué queda por dispositivo y no por cuenta**: idioma, tema, consentimiento de telemetría, versión del seed.

## C2 — FKs al seed vs `uid`
- **En juego**: cómo referenciar rutinas y días del catálogo cuando su `uid` se regenera.
- **Dato duro** (`src/data/repositories/dexie/syncHooks.ts:12`): `obj.uid ??= newUid()`, y el reseed limpia el catálogo (`src/data/seed/reseeder.ts:65-67`) y lo vuelve a sembrar sin uid; `CUSTOM_ID_BASE = 10000` (`routineRepo.ts:10`) se repite en cada dispositivo.
- **A**: todo por `uid`. Inviable para el seed (uid inestable). Costo S, riesgo: refs colgadas tras cada reseed.
- **B**: híbrido — `uid` para filas de usuario, `slug`+`dayIndex` para el seed y remapeo de FK al aplicar pull/merge. Costo L. Riesgo: remapeo incompleto = huérfanos silenciosos.
- **Recomendación**: **B** — el reseed hace imposible un `uid` estable para el seed.
- **DECIDIDA (2026-12-11)**: **B**, por «la opcion mas recomendable para que sea escalable y de menos errores a futuro».
- **Bloquea**: 148.5 (v23), 148.6, F150.

## C3 — Singletons (`profile`, `activeProgram`, `meta`, `exerciseNotes`)
- **En juego**: con qué clave se mergea una fila única.
- **Dato duro** (`src/data/repositories/dexie/activeProgramRepo.ts:12-16`): `clear()`+`add({ id: 1 })` genera un `uid` nuevo en cada activación, y el `clear` no deja tombstone.
- **A**: `uid` determinístico por singleton/clave. Costo S. Riesgo: mismo uid con contenido distinto; el conflicto igual necesita regla por clave.
- **B**: aplicar por clave natural (`profile.id=1`, `activeProgram.id=1`, `meta.key`, `exerciseNotes.exerciseId`) e ignorar el uid en el wire. Costo S. Riesgo: el servidor necesita modo «singleton».
- **Recomendación**: **B** — el uid de `activeProgram` no es estable por diseño y las otras tres ya se identifican por clave.
- **Verificación del uid v7 (pregunta del usuario)**: el uid v7 de F147 existe, pero `backfillUidV7` (`src/data/migrations/backfillUidV7.ts:10`) recorre solo `SYNC_TABLES` (7 tablas); `activeProgram`, `meta` y `exerciseNotes` no tienen uid y `activeProgram` regenera identidad en cada activación (`activeProgramRepo.ts:12-16`).
- **DECIDIDA (2026-12-11)** — el usuario delegó «la opcion mas escalable a futuro»: **clave natural para las filas únicas** (`profile.id=1`, `activeProgram.id=1`, `exerciseNotes.exerciseId`) y **`meta` partida en dos listas explícitas**: claves que sincronizan (allowlist, p. ej. el puntero del plan activo de C8) y claves del dispositivo que nunca viajan (idioma, tema, seed, consentimiento). Una clave nueva de `meta` no sincroniza hasta que se la agregue a la allowlist.
- **Bloquea**: 148.5, 148.6.

## C4 — Tablas por día
- **En juego**: qué pasa cuando dos dispositivos registran el mismo día.
- **Dato duro** (`src/data/repositories/dexie/migrations.ts:381`, repetido en `:415`): `dailySteps: 'id, &localDate'` es único → la segunda fila del día aborta el `bulkPut`; `stepRepo.ts:42-49` resuelve por lectura previa, fuera de transacción.
- **A**: LWW por día (normalizar `&localDate` en pasos, peso, medidas y pliegues). Costo M. Riesgo: se pierde el valor del otro dispositivo para ese día (es un escalar diario).
- **B**: unión por `uid` quitando el índice único. Costo L. Riesgo: N filas por día rompen `getByDate`, `getRange` y `orderBy('localDate')`.
- **Recomendación**: **A** para las cuatro diarias; `mealEntries` queda fuera (varias comidas al día son hechos).
- **DECIDIDA (2026-12-11)**: **A** — «Gana la última escritura del día».
- **Bloquea**: 148.5, F150.

## C5 — Restore de backup con sync activo
- **En juego**: qué significa importar un JSON cuando hay nube.
- **Dato duro** (`src/data/backup.ts:222-226`): `clear()`+`bulkAdd` por tabla; `clear()` no dispara `deleting` (sin tombstones) y el hook `creating` pisa `updatedAt` → todo el backup queda «editado ahora» y gana cualquier LWW.
- **A**: restore solo local con sync apagado. Costo S. Riesgo: el primer pull revive lo que el backup borró (viola S5).
- **B**: restore = verdad local — diff antes del `clear`, upserts y tombstones de los uid ausentes. Costo L. Riesgo: un backup viejo borra la cuenta en todos los dispositivos.
- **Recomendación**: **B** con confirmación destructiva y export previo obligatorio; exige que `creating` respete un `updatedAt` provisto (blocker 3 de T1).
- **Bloquea**: 148.5, F150.2.
- **DECIDIDA (2026-12-11)**: **B — la copia manda (verdad local)**, con confirmación destructiva y export previo automático. Requiere que el hook `creating` respete un `updatedAt` provisto.

## C6 — Contrato de `revision`/cursor
- **En juego**: que el push no saltee registros de otros dispositivos.
- **Dato duro** (`…cuentas-sync-design.md:157`): `revision bigint default nextval(...)`, que solo corre en INSERT.
- **A**: revisión asignada por trigger/RPC en cada upsert; el push la devuelve pero el cliente **nunca** la usa como cursor. Costo M. Riesgo: RPC más complejo.
- **B**: cursor por `updated_at`. Costo S. Riesgo: updates sin revisión nueva y relojes distintos → el otro dispositivo nunca baja el cambio.
- **Recomendación**: **A**.
- **Bloquea**: solo F150.
- **DECIDIDA (2026-12-11)** — delegada («la opcion mas escalable y menos errores nos va a provocar»): **A, número de revisión asignado por el servidor en cada insert y update**; el cliente avanza el cursor **solo** con el pull. No depende de relojes y es idempotente; encaja con C7 (la hora del dispositivo resuelve conflictos, la revisión ordena la descarga).

## C7 — Tombstone vs edición posterior
- **En juego**: la garantía central de S5 («lo borrado no resucita»).
- **Dato duro** (`…cuentas-sync-design.md:218`): la regla está definida **solo** para series (`deletedAt >= updatedAt`).
- **A**: el borrado gana siempre, en todas las tablas. Costo S. Riesgo: se descarta una edición hecha offline antes de ver el borrado.
- **B**: regla por timestamp extendida a workouts, rutinas y notas. Costo M. Riesgo: un reloj adelantado resucita filas.
- **Recomendación**: **A** — S5 es la promesa explícita y el desempate por reloj ya se descartó como fuente de verdad en C6.
- **Bloquea**: 148.8, F150.2.
- **DECIDIDA (2026-12-11)**: **B — gana lo más reciente**, verbatim: «gana el mas reciente, dependiendo la fecha y hora de la modificacion o el borrado». El usuario la eligió conociendo el riesgo del reloj. **Mitigaciones obligatorias**: (1) cada borrado y edición guarda la hora del dispositivo (`client_updated_at` / `deletedAt`); (2) el servidor **recorta** cualquier hora futura a su propia hora (guarda de reloj adelantado); (3) empate → gana el borrado. **Impacto en F150**: 150.1 deja de usar la hora del servidor para resolver conflictos; esa hora queda solo para el cursor (C6).

## C8 — `periodizationPlans.isActive`
- **En juego**: dos planes activos tras mergear dos dispositivos.
- **Dato duro** (`src/data/repositories/dexie/periodizationRepo.ts:15-18`): `setActive` hace `modify({ isActive: false })` sobre **todas** las filas y el hook `updating` bumpea `updatedAt` en cada una.
- **A**: desactivar el resto + LWW por fila. Costo M. Riesgo: cada activación pisa ediciones remotas de planes inactivos.
- **B**: puntero único (`meta.periodization.activeUid`) e `isActive` derivado. Costo M. Riesgo: cambia el lector del repo y el hook.
- **Recomendación**: **B** — mismo patrón singleton que C3.
- **Bloquea**: F150 (y 148.5 si la tabla entra en `SYNC_TABLES`).
- **DECIDIDA (2026-12-11)**: **B — puntero único al plan activo** (clave sincronizable en la allowlist de `meta`, C3); `isActive` pasa a derivarse.

## C9 — Compra anónima (M4) — requiere dato del owner
- **En juego**: si M4 se publica y con qué store.
- **Dato duro**: no existe entitlement ni compra en `src`; billing es copy de «versiones futuras».
- **A**: cuenta obligatoria antes de comprar. Costo S, menos conversión. **B**: compra anónima + «reclamar compra» al registrarse. Costo L.
- **Recomendación**: A, condicionada al owner; no se implementa nada en F148.
- **Bloquea**: solo M4, después de F150.
- **DIFERIDA (2026-12-11)**: «Decidirlo cuando llegue M4». No bloquea F148–F150.

## C10 — Identidad en telemetría
- **En juego**: pasar de «pseudónimo por dispositivo» a «vinculado a la identidad» en Data safety.
- **Dato duro** (`src/lib/telemetry.ts:44-51`): gate único de consentimiento; no hay `identify()`; el redactor ya limpia `$set`/`$set_once` para cuando exista.
- **A**: `identify(user.id)` + `reset` al logout/borrado. Costo S. Riesgo: obliga a cambiar Data safety y F126 antes del release.
- **B**: pseudónimo por dispositivo, sin `identify`. Costo S. Riesgo: no se puede cruzar uso con cuenta (159.4).
- **Recomendación**: **B para F148** — la declaración vigente y 159.4 diferida no justifican pagar el costo legal ahora.
- **Bloquea**: 148.9, F126/Data safety, 159.4.
- **DECIDIDA (2026-12-11)**: el usuario pidió «datos suficientes para los análisis, siempre cumpliendo la normativa». Aplicando minimización (RGPD art. 5.1.c — no es asesoramiento legal): **B, pseudónima por dispositivo**, sin `identify()`. Uso por pantalla, embudos y retención por dispositivo no necesitan identidad. Se reabre solo si aparece un análisis concreto que la requiera, con su propio texto de consentimiento y la actualización de Data safety (F126). 148.9 queda como «no implementar `identify`».

## C11 — Stub social — CERRADA
`socialRepo` sin consumidores (`src/data/repositories/index.ts:12`); `visibility` existe solo en `Post` (`src/domain/types.ts:426`), no en `Workout`/`Routine` como asumía el spec. No se sincroniza ni se construye encima.

## C12 — Auto Backup — CERRADA
`android/app/src/main/AndroidManifest.xml:25`: `allowBackup="false"` + `dataExtractionRules`. Los anónimos siguen sin respaldo del OS; mitigación: prompt de cuenta + export (texto en 148.7).

## C13 — Titular de la política — requiere dato del owner
Nombre/razón social y NIF del responsable. Sin eso, la política queda incompleta frente a GDPR y bloquea el release con cuentas. **No decide el agente.**

## C14 — Borrado de cuenta en Play — requiere dato del owner
- **Dato duro** (`docs/PLAY-STORE-DATA-SAFETY.md:297`): hoy se ofrece reset de fábrica, desinstalación y correo; no hay URL ni flujo de borrado en `src`.
- **A**: página estática + Edge Function `delete-account` con service role. Costo M.
- **B**: formulario/correo de solicitud. Costo S, pero Play pide una URL que funcione de punta a punta.
- **Recomendación**: **A**.
- **Bloquea**: 148.8, Data safety, release.
- **DECIDIDA (2026-12-11)**: **A — página web propia que borra de verdad + el mismo borrado dentro de la app** (Edge Function `delete-account`). La publicación de la página web va junto con la alineación de la web, que el usuario difirió al final (F126).

---

## Decisión extra que T2 debe tomar (fuera de C1–C14)
`achievementClaims` ya tiene `uid` v7 e índice `&uid` (`migrations.ts:512-513`) y una clave natural `claimKey` (`src/domain/types.ts:477-481`), pero está **fuera** de `SYNC_TABLES` (`schema.ts:71`). **Recomendación**: sincronizarla por `claimKey` (mismo patrón que C3); si no, cada dispositivo vuelve a ganar los mismos logros y el `×N` diverge.

**DECIDIDA (2026-12-11)**: **sincronizar `achievementClaims` con la cuenta, por `claimKey`** (mismo patrón que C3). El `×N` es el mismo en todos los dispositivos.

## Incertidumbre reconocida
El impacto exacto del `modify` masivo de C8 y del `creating` que pisa `updatedAt` (C5) se leyó en el hook (`syncHooks.ts:11-18`); no hay test que lo fije todavía.
