# Fase 150 — Sincronización multi-dispositivo

**Objetivo**: que dos dispositivos con la misma cuenta converjan sin perder datos ni pedirle al usuario que resuelva conflictos que no existen. Depende de F148 y F149. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 0/5 abierta (2026-11-13).

## Specs

- **S1 — Last-write-wins con timestamp del servidor.** El dueño del orden es `updated_at`, asignado por el servidor al recibir la escritura. El reloj del cliente no decide.
- **S2 — El timestamp del cliente se guarda aparte.** `client_updated_at` existe solo para mostrar y para depurar. Un dispositivo con la hora adelantada no puede ganar siempre.
- **S3 — Tombstones para los borrados.** Un borrado se propaga como marca, no como ausencia. Sin tombstones, el dispositivo que no vio el borrado resucita la fila.
- **S4 — Push y pull con cursor.** Cada dispositivo sube su cola y baja lo nuevo desde su último cursor. Reintento idempotente por `uid`.
- **S5 — Prueba con dos dispositivos reales.** El cierre exige el escenario completo: ambos offline, ambos escriben, ambos reconectan, y las dos bases quedan idénticas.
- **S6 — Cuándo se sincroniza (integrada desde F100.2 el 2026-12-11).** Nota de prueba #5: «al crear la cuenta real, sincronizar los datos de usuario con Supabase manualmente o por periodo». Alcance: automático al reconectar (listener de F149) y periódico con la app abierta, más «Sincronizar ahora» en Ajustes con estado visible (pendientes / última sincronización / error). Ningún disparador interrumpe un entreno en curso.

## Tasks

- [ ] T1 (S1, S2) — Contrato de escritura: `updated_at` del servidor, `client_updated_at` local. `inline`
- [ ] T2 (S3) — Tombstones en borrados con propagación y test de no-resurrección (cubre el borrado a pedido junto con F148 T8). `delegated`
- [ ] T3 (S4, S6) — Push/pull con cursor e idempotencia por `uid`, con sus disparadores (reconexión, periódico y manual con estado visible). `delegated`
- [ ] T4 (S1) — Resolución por `uid` y, solo ante colisión real, el flujo de elección de F148 S4. `inline`
- [ ] T5 (S5) — Prueba de dos dispositivos y registro del resultado. `delegated`

## Log

- **L1 (verbatim)**:
  > q4 opcion a,
- **L2 (2026-11-13) — LWW por registro, no merge por campo ni UI de conflictos.** Los entrenamientos son series temporales append-only: el conflicto real casi no existe, y una UI de resolución agrega complejidad para un caso raro.
- **L3 (2026-11-13) — Corrección al LWW ingenuo.** Una recomendación externa proponía "el último cambio en el tiempo gana" con timestamp del cliente. Con relojes que derivan, un dispositivo adelantado gana siempre. Se separa `updated_at` (servidor, decide) de `client_updated_at` (local, informa).
- **L4 (2026-11-13) — Dependencia dura con F147.** El merge por `uid` solo es seguro si todos los `uid` son v7 y el `id` numérico nunca viaja. Si F147 no está cerrada, esta fase no arranca.
- **L5 (2026-12-11) — F100 integrada.** Entra S6 (disparadores de sync, ex 100.2): F150 tenía push/pull pero no definía cuándo sincronizar, y la nota original pedía «manualmente o por periodo». T2 queda enlazada al borrado a pedido (ex 100.4) de F148 T8.
- **L6 (2026-12-11) — C7 cambia el desempate.** El usuario decidió que, entre un borrado y una edición, gana **lo más reciente según la hora del dispositivo**. S1/T1 se ajustan: el orden de conflictos usa `client_updated_at` / `deletedAt` **recortados por el servidor si vienen del futuro**; la hora del servidor queda para el cursor (C6). Empate → gana el borrado. Fuente: `gymlab-app/odd/tasks/fase-148-2-decisiones.md` (C7).
- **L7 (2026-12-12) — tensión C5 × C7 a decidir antes de T2.** Restaurar conserva el `updatedAt` viejo (148.5 e); con «gana lo más reciente» la nube le ganaría a la copia restaurada y desharía la vuelta atrás. Opciones: época de restauración, bump al push, marca de sucias. Preguntar al usuario.
- **L8 (2026-12-12) — grilling de la restauración (ronda 1).** Usuario: «q1: se le dara al usuario la opcion de sobreescribir los datos o de añadir(sumar los datos), asumo que tendra una id, por lo que si subo varias veces la misma copia, no se sumara infinitamente · q2A · q3A». Restaurar ofrece sobrescribir o añadir (idempotente); con sesión, el aviso cubre todos los dispositivos; reviews de 148.5 por unidad.
- **L9 (2026-12-12) — grilling de la restauración (ronda 2).** Usuario: «q4a, q5a, q6a uuid v7 creo que soluciona eso ya que tiene hora, q7b». Añadir: gana el más reciente por `updatedAt`, identidad por uid/claves naturales con remapeo (motor compartido con 148.6); sobrescribir: época de restauración + tombstones; copias sin uid solo sobrescriben. Aclaración: la hora del UUID v7 es de creación; los conflictos se resuelven con `updatedAt`.
