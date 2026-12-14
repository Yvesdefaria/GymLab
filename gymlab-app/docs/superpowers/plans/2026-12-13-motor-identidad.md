# Motor de identidad (148.6 adopción + «añadir» al restaurar) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** copiar datos del usuario de una fuente (la base anónima o un backup con `uid`) a una base destino **sin duplicar, sin pisar registros ajenos y sin perder relaciones**, reconociendo cada registro por su identidad estable y recalculando los ids numéricos.

**Architecture:** función pura de planificación en `src/domain/` (qué filas entran, cuáles se fusionan, qué ids se remapean) + aplicador en `src/data/` que la ejecuta en **una sola transacción** sobre la base destino y verifica conteos antes de confirmar. Lo usan `adoptAnonymousData()` (148.6) y `importBackup(…, { mode: 'add' })` (F150.2 Q6).

**Tech Stack:** TypeScript, Dexie 4, Vitest + fake-indexeddb.

**Spec / decisiones:** `odd/tasks/fase-148-2-decisiones.md` (C1, C2, C3, C4), `PLAN.md` 148.6 y F150.2 (Q4–Q7), `docs/superpowers/specs/2026-12-12-migracion-v23-design.md` (identidad v23).

## Global Constraints

- **Nadie pierde datos**: si una relación no se puede remapear sin pérdida, **se aborta todo** (148.6) y no se escribe nada.
- Identidad por tabla (Q6): `uid` en `SYNCABLE_TABLES`; `localDate` en las tablas de una fila por día (`PER_DAY_TABLES`); `claimKey` en `achievementClaims`; singletons por clave natural (`profile.id = 1`, `activeProgram.id = 1`, `exerciseNotes.exerciseId`); `meta` solo `SYNCED_META_KEYS`.
- Conflicto (mismo registro en fuente y destino): gana el de `updatedAt` más reciente (Q4, igual que C7). Repetir la misma fuente no cambia nada (idempotente).
- Catálogo sembrado (C2): no se copia; las referencias a rutinas del catálogo se resuelven por `routineSlug` + `dayIndex` (el destino ya tiene su seed); ejercicios del catálogo mantienen su id (ids del seed estables, ver `seedRoutineIds.test.ts`).
- Rutinas propias (`id >= CUSTOM_ID_BASE`) y ejercicios propios se copian con ids nuevos del destino.
- `prs` no se copia: se reconstruye al final (como `importBackup`).
- Escrituras dentro de una transacción marcada como restauración (`markRestoreTransaction`): conserva `updatedAt` (C5/C7).
- Copias sin `uid` (pre-v23) **no** usan este motor (Q7: solo sobrescribir).
- Commits de riesgo alto: `assess` con `escalate` item 1, verificador independiente.

## Review Focus

1. Fuente con dos registros que comparten `uid` (archivo manipulado): no debe abortar a mitad ni duplicar.
2. Destino con un entreno de igual `uid` pero series distintas: las series del ganador quedan, las del perdedor no quedan huérfanas.
3. Rutina propia en fuente con el mismo nombre que otra rutina propia distinta del destino (otro `uid`): ambas conviven.
4. Ejercicio propio referenciado por series y por notas: un solo id nuevo para todas las referencias.
5. Adopción interrumpida (cierre de la app a mitad): la transacción no deja nada a medias y reintentar es seguro.

---

### Task 1: Ajustes del dispositivo en la base de una cuenta nueva — HECHA (9df838f2, corregida 66fe14e6: una sola vez por cuenta)

Los ajustes viven en `meta` (`settings`: idioma, consentimiento; `theme`, `palette`…). Al abrir por primera vez `GymLabDB__<id>` (vacía), la app arrancaría con los valores por defecto.

**Files:** Create `src/data/deviceMetaCarry.ts`; Modify `src/app/seeding.tsx` (antes de `loadSettings`); Test `tests/unit/data/deviceMetaCarry.test.ts`.

- [ ] RED: base de cuenta vacía + base anónima con `settings` (idioma `es`) → tras el arranque, la base de la cuenta tiene las claves de `DEVICE_META_KEYS` de la anónima (salvo `seedVersion`, `accountCohort` y los contadores de migración); no copia `SYNCED_META_KEYS`.
- [ ] RED: si la base de la cuenta ya tiene `settings`, no se pisan.
- [ ] Implementar, suite, build, commit.

### Task 2: Planificador puro — HECHA

**Decisiones tomadas al implementar (con el mapa de tablas):** el catálogo sembrado nunca se copia (rutina sembrada = `!isCustom` e `id < CUSTOM_ID_BASE`; sus días e ítems por ascendencia); no existen ejercicios propios (nada los crea), así que `exerciseId` pasa igual; los alimentos del catálogo son virtuales (`id = i+1`) y se pisan con los propios, por eso los ítems de comida se distinguen por `foodKey`; un entreno que ya apuntaba a una rutina propia borrada queda sin rutina (`null`, como hoy) y se cuenta en `detached` en vez de abortar; meta sin fecha: solo claves sincronizadas que el destino no tiene; perfil conserva `id`, `uid` y `userId` del destino; programa activo por `createdAt`; un solo plan de periodización activo (el más reciente); plantillas incluidas (`isBuiltIn`) no se copian; fotos de progreso (sin uid) por `localDate` + `createdAt`.

**Tras el verificador independiente (sin bloqueantes):** una rutina propia y sus días e ítems son **una unidad** (editarla los regenera con ids y uids nuevos): si gana la versión del destino, los días viejos de la fuente no entran y los entrenos usan el día equivalente (mismo `dayIndex`); si gana la de la fuente, sus días reemplazan a los del destino (`deletes` antes de escribir, conteos = previas + insertadas − borradas). Un registro por día cuyo uid y fecha apuntan a filas distintas del destino es un bloqueante con motivo (antes, error crudo de índice único). Con bloqueantes el plan no lleva escrituras ni borrados. Test de cobertura: cada tabla de `ALL_TABLES` se fusiona o se excluye, y coincide con la base real. Pendientes menores: un uid duplicado en un archivo manipulado con fechas distintas deja solo la versión más reciente.

**Files:** Create `src/domain/identityMerge.ts`; Test `tests/unit/domain/identityMerge.test.ts`.

**Interfaces — Produces:** `planIdentityMerge(source: TableRows, target: TableRows): MergePlan` donde `MergePlan` = por tabla `{ insert: Row[]; replace: { targetId; row }[]; skip: Row[] }` + `idMap: Record<table, Map<sourceId, targetId>>` + `blockers: string[]`.

- [ ] RED por regla: inserción nueva; mismo `uid` más nuevo en la fuente → `replace`; más nuevo en el destino → `skip`; por día (`localDate`) igual criterio; `claimKey`; singletons; catálogo excluido; ids nuevos para rutinas/ejercicios propios; FKs remapeadas (`workoutSets.workoutId`, `sessionJournals.workoutId`, `routineDays.routineId`, `routineItems.routineDayId`, `routineItems.exerciseId`, `workoutSets.exerciseId`, `exerciseNotes.exerciseId`, `workouts.routineId/routineDayId` de rutinas propias, `activeProgram.routineId`); referencias a rutinas del catálogo por `routineSlug`/`dayIndex`; FK sin padre → `blockers`.
- [ ] RED: aplicar el plan dos veces seguidas no cambia nada (idempotencia).
- [ ] Implementar, commit.

### Task 3: Aplicador transaccional — HECHA (`applyIdentityMerge`, `readMergeSource`)

**Files:** Create `src/data/identityMergeApply.ts`; Test `tests/unit/data/identityMergeApply.test.ts`.

- [ ] RED: con `blockers` no escribe nada.
- [ ] RED: una falla a mitad (inyectada) deja el destino intacto.
- [ ] RED: conteos verificados al final; `prs` reconstruidos; `updatedAt` conservado.
- [ ] Implementar, suite, build, commit; assess + verificador.

### Task 4: «Añadir» al restaurar (F150.2 Q6) — HECHA

**Textos aprobados por el usuario (2026-12-13)** — «el resto esta ok»; «Sobrescribir» reescrito tras «hay que darle una vuelta de que hace y como»:
- Título: «Restaurar backup». Mensaje: «¿Cómo quieres usar esta copia?»
- **Sobrescribir**: «Borra todos los datos que tienes ahora en este teléfono y los cambia por los de la copia. Lo que no esté en la copia se pierde. Antes de hacerlo, guardamos automáticamente una copia de tus datos actuales para que puedas volver atrás.» → **antes de sobrescribir se descarga una copia de los datos actuales (C5); si esa copia falla, no se sobrescribe.**
- **Añadir**: «Suma a tus datos lo que falte de la copia. No duplica ni borra nada: si un registro está en los dos, queda la versión más reciente.»
- Copia sin identificadores: «Esta copia es de una versión anterior de GymLab: solo se puede usar para sobrescribir.»
- Al terminar: «Copia añadida: {{inserted}} registros nuevos y {{updated}} actualizados. La app se recargará.»
- Si no encaja: «No se pudo añadir la copia: tiene datos que no encajan con los tuyos. No se cambió nada. Puedes sobrescribir en su lugar.»

**Files:** Modify `src/data/backup.ts` (`mode: 'add'`; copias sin `uid` → error claro, solo sobrescribir), `src/components/settings/DataSection.tsx` (elegir Sobrescribir / Añadir; textos a aprobar con el usuario).
- [ ] RED: misma copia importada dos veces → sin duplicados; copia de otro teléfono con ids que chocan → no pisa registros ajenos.

### Task 5: Adopción (148.6)

**Files:** Create `src/data/adoptAnonymousData.ts`; UI del aviso «¿Guardar los datos de este teléfono en tu cuenta?» (mockups + aprobación, depende de 148.4).
- [ ] RED: cuenta vacía → todo adoptado; cuenta con datos → solo con elección explícita (fusionar = motor; conservar = exportar); base anónima queda intacta hasta confirmar.
