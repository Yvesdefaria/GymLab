# Fase 147 — UUID v7 para los identificadores de sincronización

**Objetivo**: mover los identificadores de sincronización a UUID v7 sin tocar el `id` numérico local, antes de que la Fase 148 empiece a construir cuentas encima. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 0/5 abierta (2026-11-13).

## Specs

- **S1 — `uid` con UUID v7.** Las siete tablas de sincronización generan `uid` con UUID v7 (48 bits de timestamp + 80 aleatorios, ordenable lexicográficamente por creación). El formato sigue siendo de 36 caracteres, así que la validación existente no cambia.
- **S2 — El `id` numérico es local y nunca se sincroniza.** `max(id)+1` sigue siendo la PK de IndexedDB y **no viaja a la nube**. Es la causa del riesgo de colisión entre dispositivos: dos aparatos offline generan el mismo número.
- **S3 — Identidad de cuenta v7, dispositivo aparte.** El `accountId` es un UUID v7 y es el dueño de los datos. El `deviceId` es un campo separado, existe solo para la cola de salida y **nunca** identifica al usuario. Dos dispositivos con la misma cuenta son el mismo dueño.
- **S4 — Migración Dexie v20 → v21 idempotente.** Toda fila existente sin `uid` recibe uno v7, dentro de una transacción. Correr la migración dos veces no duplica ni cambia valores ya asignados.
- **S5 — Sin SQLite.** IndexedDB vía Dexie sigue siendo el único almacén. Agregar SQLite exigiría un plugin de Capacitor y una migración completa, sin beneficio para este caso.
- **S6 — Dependencia justificada.** `uuid@11` (o una implementación local de ~15 líneas) queda declarada en este documento con su razón: `crypto.randomUUID()` solo provee v4, que no es ordenable.

## Tasks

- [ ] T1 (S1) — RED: test de que `uid` es v7 y ordena por creación. `inline`
- [ ] T2 (S1) — Cambiar la generación de `uid` en los siete puntos de escritura. `inline`
- [ ] T3 (S4) — Migración v20 → v21 con `fake-indexeddb` y test de idempotencia. `inline`
- [ ] T4 (S2, S3) — Verificar que el `id` numérico no se serializa y que `deviceId` no se usa como identidad. `inline`
- [ ] T5 (S6) — Documentar la dependencia y correr la suite completa. `inline`

## Log

- **L1 (verbatim)**:
  > actualiza a uuid v7 en un fase para otra sesion
- **L2 (verbatim)**:
  > no es necesario sql entonces, uuid de cuenta
- **L3 (2026-11-13) — ULID descartado, UUID v7 elegido.** ULID y v7 dan lo mismo (orden temporal, desempate estable). La diferencia decisiva: v7 entra en una columna `uuid` nativa de Postgres/Supabase (16 bytes, comparación nativa) y conserva el formato de 36 caracteres que el código ya usa. ULID obligaría a cambiar el tipo de columna a `text`, la validación, los tests y el formato, para ganar diez caracteres. Descartado.
- **L4 (2026-11-13) — Por qué no hace falta SQLite.** La app es una SPA Vite+React envuelta en Capacitor y ya persiste en IndexedDB con Dexie (29 tablas, esquema v20). La recomendación externa de "usar SQLite" no aplica al stack real.
- **L5 (2026-11-13) — Corrección al modelo de identidad.** El modelo propuesto originalmente asociaba toda la base local a un UUID de dispositivo. Eso rompe el multi-dispositivo: el dueño debe ser la cuenta. Se separa `accountId` (dueño, v7) de `deviceId` (cola de salida).
