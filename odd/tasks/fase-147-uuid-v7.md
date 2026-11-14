# Fase 147 — UUID v7 para los identificadores de sincronización

**Objetivo**: mover los identificadores de sincronización a UUID v7 sin tocar el `id` numérico local, antes de que la Fase 148 empiece a construir cuentas encima. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 5/5 cerrada (2026-11-14). Review `review-e5705a58253600ee` **aprobado y quemado** (`authority: burned`); 1 warning + 4 sugerencias no bloqueantes. Validación en emulador (v18→v21 con datos) OK; **teléfono físico pendiente**.

## Specs

- **S1 — `uid` con UUID v7.** Las siete tablas de sincronización generan `uid` con UUID v7 (48 bits de timestamp + 80 aleatorios, ordenable lexicográficamente por creación). El formato sigue siendo de 36 caracteres, así que la validación existente no cambia.
- **S2 — El `id` numérico es local y nunca se sincroniza.** `max(id)+1` sigue siendo la PK de IndexedDB y **no viaja a la nube**. Es la causa del riesgo de colisión entre dispositivos: dos aparatos offline generan el mismo número.
- **S3 — Identidad de cuenta v7, dispositivo aparte.** El `accountId` es un UUID v7 y es el dueño de los datos. El `deviceId` es un campo separado, existe solo para la cola de salida y **nunca** identifica al usuario. Dos dispositivos con la misma cuenta son el mismo dueño.
- **S4 — Migración Dexie v20 → v21 idempotente.** Toda fila existente sin `uid` **o con un `uid` que no sea v7** recibe uno v7, dentro de una transacción. Correr la migración dos veces no duplica ni cambia valores ya asignados.
- **S5 — Sin SQLite.** IndexedDB vía Dexie sigue siendo el único almacén. Agregar SQLite exigiría un plugin de Capacitor y una migración completa, sin beneficio para este caso.
- **S6 — Dependencia justificada.** `uuid@11` (o una implementación local de ~15 líneas) queda declarada en este documento con su razón: `crypto.randomUUID()` solo provee v4, que no es ordenable. **Decidido (2026-11-14): implementación local** en `uid.ts`; una dependencia para esto no se justifica y `crypto.getRandomValues` sí existe en contexto inseguro.

## Tasks

- [x] T1 (S1) — RED observado (formato, timestamp y orden fallaban con v4); contrato final en `tests/unit/data/uidV7.contract.test.ts` (7 tests). `inline`
- [x] T2 (S1) — `newUid()` v7 con contador (48 ms + 12 seq + 62 random). Un solo punto de escritura (`syncHooks.ts:12`): F144.7 consolidó los siete. `inline`
- [x] T3 (S4) — `backfillUidV7` + `db.version(21)`; upgrade real v20→v21 sobre las 7 tablas e idempotencia en `uidV7.migration.test.ts`. El hook `updating` ya no mueve `updatedAt` cuando solo cambia `uid`. `inline`
- [x] T4 (S2, S3) — Verificado: no existe serializador de sync; `id` sigue PK de Dexie y `uid` es índice único en las 7 tablas; `deviceId` todavía no existe (F148). `profile.userId` no se lee en ningún lado y ahora se genera con `newUid`. `inline`
- [x] T5 (S6) — Sin dependencia nueva; suite 256 archivos / 2335 passed + 1 skipped; build 0; `audit:architecture` OK. `inline`

## Log

- **L1 (verbatim)**:
  > actualiza a uuid v7 en un fase para otra sesion
- **L2 (verbatim)**:
  > no es necesario sql entonces, uuid de cuenta
- **L3 (2026-11-13) — ULID descartado, UUID v7 elegido.** ULID y v7 dan lo mismo (orden temporal, desempate estable). La diferencia decisiva: v7 entra en una columna `uuid` nativa de Postgres/Supabase (16 bytes, comparación nativa) y conserva el formato de 36 caracteres que el código ya usa. ULID obligaría a cambiar el tipo de columna a `text`, la validación, los tests y el formato, para ganar diez caracteres. Descartado.
- **L4 (2026-11-13) — Por qué no hace falta SQLite.** La app es una SPA Vite+React envuelta en Capacitor y ya persiste en IndexedDB con Dexie (29 tablas, esquema v20). La recomendación externa de "usar SQLite" no aplica al stack real.
- **L5 (2026-11-13) — Corrección al modelo de identidad.** El modelo propuesto originalmente asociaba toda la base local a un UUID de dispositivo. Eso rompe el multi-dispositivo: el dueño debe ser la cuenta. Se separa `accountId` (dueño, v7) de `deviceId` (cola de salida).
- **L6 (2026-11-14) — Implementación.** `uid.ts` genera v7 con contador de 12 bits para el mismo milisegundo (un lote de series se guarda en un tick). Migración v21 `backfillUidV7`: reasigna los uid que no son v7 y rellena los ausentes; solo toca el `uid` de cada fila. `profileRepo.userId` pasa a `newUid()`: `crypto.randomUUID` no existe en http LAN y ahí el alta de perfil fallaba.
- **L7 (2026-11-14) — Reasignar los v4, no solo rellenar.** La S4 original dejaba los uid v4 existentes intactos, y la migración v18 los creó con v4: el orden por creación habría quedado partido para siempre. No hay sync ni consumidores del uid todavía, así que reasignar es seguro ahora y deja de serlo después del primer login.
- **L8 (2026-11-14) — Verificación.** Contrato v7: layout RFC, orden en el mismo ms, entre ms, reloj hacia atrás, desborde de 4096, 10k con reloj ruidoso y rechazo de v4. Upgrade real con `fake-indexeddb` sobre las 7 tablas (uid v4, sin uid y ya v7): todas quedan v7, payload y `updatedAt` intactos, el v7 preexistente no cambia y una segunda pasada no muta nada. Suite **256 archivos / 2335 passed + 1 skipped**; build 0; `audit:architecture` OK.
- **L9 (2026-11-14) — Límite conocido.** Un backup exportado antes de F147 conserva uid v4 al importarse y la v21 ya no vuelve a correr: esas filas quedan fuera del orden global. No hay sync todavía ni pérdida de identidad; el export siempre está disponible y F148 decide si normaliza en la importación.
- **L10 (2026-11-14) — Hallazgo del verificador y fix.** El verificador independiente detectó que la v21, vía `Collection.modify`, disparaba el hook `updating` y reescribía `updatedAt` en todas las filas (no bloqueante: el mismo comportamiento existía en la v18). Se corrigió en `syncHooks.ts`: una escritura que solo cambia `uid` —o que no cambia nada— ya no mueve `updatedAt`, así la migración es idempotente a nivel fila. Sus probes durables se adoptaron como tests (contrato + migración de las 7 tablas).
- **L11 (2026-11-14) — Review nativo aprobado y quemado.** Linaje `review-e5705a58253600ee` (lentes risk + resilience + reliability): **approved**, autoridad quemada con `review/acknowledge-approved` sobre el target `sha256:458de0e4…`. Código commiteado en `e9af9e6b` sin tocar bytes después del freeze. Hallazgos no bloqueantes: (a) el piso monotónico (`lastMs`/`seq`) vive en memoria del módulo, así que un reloj que retrocede entre sesiones o dos pestañas en el mismo milisegundo pueden ordenar por debajo de filas ya persistidas; (b) un backup pre-F147 restaurado después de v21 conserva uid v4 (L9); (c) mejoras de test: PRNG determinista en el caso de reloj ruidoso, asertar que el update solo-uid guarda el uid, hacer determinista el cambio de contenido, cubrir la rama de reparación de `profile.userId` y medir el upgrade con volumen real. Quedan como follow-up (mismo patrón que F140/F141/F143), no bloquean la fase.
- **L12 (2026-11-14) — Validación en emulador con datos.** Build debug del 2026-10-31 ya instalado: esquema **v18** (Dexie 180), 29 tablas, **1.331 filas** de sync (68 rutinas, 220 días, 1.042 ítems, 1 perfil) y todos los `uid` v4. `adb install -r` del build nuevo: al abrir, la base quedó en **v21** (Dexie 210), las 1.331 filas intactas, todos los `uid` v7 (contador visible: `…7000`, `…7001`, `…7002`) y `updatedAt` sin mover (sigue en 2026-10-29: el fix del hook se sostuvo en motor real). Seis rutas (`/`, `/rutinas`, `/rutinas/nueva`, `/ejercicios`, `/calculadoras/imc`, `/perfil`) montan con 0 pageerrors. Escritura nueva: peso corporal 80,5 kg → fila con `uid` v7, gráfico, historial y logro funcionando, 0 pageerrors. Falta la pasada en teléfono real (otra sesión) y regenerar el AAB.

## Pendiente

- **Teléfono físico (RMX5085)**: exportar backup, `adb install -r` del release nuevo, abrir y verificar conteos, `/pasos` y una escritura. Acordado para otra sesión.
- **AAB release**: regenerar con `bundleRelease` antes de Play (el actual es del 2026-11-04).
- **Push**: decisión del usuario.
