# Fase 148 — Cuentas y migración de usuarios legacy

**Objetivo**: introducir cuentas reales y llevar a los usuarios existentes a una cuenta **sin perder un solo dato**, con una ventana de tres meses y solo-lectura al final. Supersede la fase 133 de `gymlab-app/PLAN.md` ("Cuentas + sync multi-dispositivo — PLANIFICADA"). Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 1/7 — T1 (auditoría) completada (2026-11-14); **T2 (C1–C14) pendiente, sin decisiones cerradas**. Continuar en otra sesión.

## Specs

- **S0 — Auditoría de datos antes de decidir nada.** Recorrer las 29 tablas del esquema v21 (v23 tras esta fase) y responder: ¿cada fila puede recibir un `uid` sin colisión?, ¿las FKs numéricas sobreviven a la migración?, ¿hay filas huérfanas o duplicadas? Sin esta respuesta no se escribe código. Es el primer task.
- **S1 — Instalaciones nuevas: cuenta obligatoria.** El primer arranque pide login. No existe modo anónimo para instalaciones nuevas.
- **S2 — Instalaciones existentes: solo-lectura al final de la ventana.** Tres meses desde el release de esta fase. Al día 91 la app queda en solo-lectura con un mensaje que explique el motivo, para que no parezca un fallo. El mensaje nombra la causa y la salida: crear cuenta.
- **S3 — Nadie pierde datos.** Migración aditiva: el login agrega identidad, nunca reemplaza la base local. Antes de la primera escritura se exporta la base completa y se ofrece la descarga. El export queda disponible siempre, también en solo-lectura.
- **S4 — Adopción al crear cuenta.** Cuenta vacía → los datos locales se adoptan automáticamente. Cuenta con datos → se ofrece elegir entre fusionar por `uid` (LWW) o conservar lo local como copia exportada. Nunca se descarta en silencio.
- **S5 — Detección de legacy sin flags manuales.** Si la base local tiene filas, es legacy; si está vacía, es instalación nueva. Cero configuración.
- **S6 — Las 14 decisiones abiertas se cierran antes del código.** `gymlab-app/PLAN.md:155-170` lista C1–C14 (authority, ownership, conflictos, borrados, RLS). El spec `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` es el punto de partida, no la respuesta.
- **S7 — El prompt de cuenta nunca aparece en medio de un entrenamiento.** Solo al abrir la app o al terminar un workout. Perder un set por un modal es un fallo de producto.
- **S8 — Identidad en telemetría (integrada desde F100.3 el 2026-12-11).** Texto original: «resolver C10 en F148.2 antes de decidir si `distinct_id` se vincula a `user.id` o permanece pseudónimo por dispositivo. Implementar solo la decisión aprobada, mantener el gate de consentimiento y actualizar política/Data safety en F126.»
- **S9 — Borrado a pedido (integrado desde F100.4 el 2026-12-11).** Texto original: «implementar el borrado local/remoto de cuenta en F148.8 y la propagación de tombstones en F150.2; verificar además borrado de persona/contexto en PostHog/Sentry. No marcarlo hecho hasta comprobar que datos borrados no reaparecen tras sync.» Play exige además la URL web de eliminación (C14).
- **S10 — Región del backend (integrada desde F100.6 el 2026-12-11).** Texto original: «la decisión de diseño es Supabase EU (Frankfurt); crear/verificar el proyecto en F148.4 y comprobar que la app usa esa región antes de actualizar la política. No declarar la región como implementada hasta tener evidencia del proyecto activo.»

## Tasks

- [x] T1 (S0) — Auditoría de las 29 tablas: `uid` asignable, FKs intactas, huérfanos y duplicados. Resultado en `odd/tasks/fase-148-0-auditoria-tablas.md`. `delegated`
- [ ] T2 (S6) — Cerrar C1–C14 contra el spec existente y registrar cada decisión. `inline`
- [ ] T3 (S1, S5) — Detección legacy/nueva y gate de arranque. `inline`
- [ ] T4 (S1, S10) — Auth: Supabase EU, Google/Apple/magic-link, sesión persistida en almacenamiento seguro. `delegated`
- [ ] T5 (S3) — Backup previo, export descargable y migración **v23** con `uid` v7 en las tablas que falten. `delegated`
- [ ] T6 (S4) — Flujo de adopción (cuenta vacía) y de elección (cuenta con datos). `delegated`
- [ ] T7 (S2, S7) — Ventana de tres meses, recordatorios, solo-lectura al día 91 con mensaje explicativo. `inline`
- [ ] T8 (S9) — Borrado de cuenta end-to-end: local + remoto, sesión revocada, persona/contexto retirados de PostHog/Sentry, URL web de eliminación; coordina tombstones con F150 T2 y prueba que nada resucita tras sync. `inline`
- [ ] T9 (S8) — Identidad en telemetría: implementar solo la decisión C10 de T2 (`identify`/`reset` o pseudónimo por dispositivo), sin tocar el gate de consentimiento; si se vincula, F126 actualiza política y Data safety antes del release. `inline`

## Log

- **L1 (verbatim)**:
  > añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon
- **L2 (verbatim)**:
  > q5, hay un solo camino que al final sera cuenta + modo offline, solo quiero que el usuario actual no pierda datos, dime como me puedes ayudar en eso, dame ideas(las dos reglas me gustan , pero para instalaciones nuevas deberia dar la opcion de cuenta como unica opcion, solo se permine la no cuenta temporal al usuario actual(una especie de migracion))
- **L3 (verbatim)**:
  > q15 /a solo lectura asi obliga indirectamente a loguearse(con un mensaje del motivo, para que no piense que es un fallo),
  > q16 opcion C (aunque no deberia de haber ids repetidos),
- **L4 (2026-11-13) — Un solo camino final, dos cohortes transitorias.** El modo anónimo existe solo como migración para instalaciones que ya tienen datos. No se mantiene como camino permanente: sin fecha de corte, quedan dos caminos de código para siempre.
- **L5 (2026-11-13) — Ventana de tres meses.** Decisión del usuario. Aplica a la cohorte legacy; las instalaciones nuevas piden cuenta desde el primer arranque.
- **L6 (2026-11-13) — Orden impuesto por la realidad.** La auditoría de datos (T1) y las decisiones C1–C14 (T2) van antes de cualquier código: `PLAN.md:158` ya marca que las FKs numéricas y `max(id)+1` no están resueltas, y encima de eso no se construye auth.
- **L7 (2026-11-14) — T1 completada.** Auditoría estática de las 29 tablas en `fase-148-0-auditoria-tablas.md`. Respuestas: (a) toda fila puede recibir uid v7 sin colisión de bits, pero solo 7 tablas tienen plomería y los singletons necesitan clave natural; (b) las FKs sobreviven al upgrade, **no** a un merge (`max(id)+1` + custom desde 10000 en cada dispositivo); (c) hay 3 mecanismos de huérfanos y 3 de duplicados documentados. Correcciones al plan: la migración de F148 es **v22** (la v21 es de F147) y el esquema real es v21. Blockers registrados: el hook `creating` pisa `updatedAt` en restore/reseed, `clear()` no genera tombstones, `&uid` + `bulkPut` aborta con mismo uid/otra PK, `dailySteps` lanza en vez de fusionar y el spec asume `exerciseSlug`/`visibility` que no existen.
- **L8 (2026-11-14) — C1 sin respuesta; sesión cerrada.** Se presentó C1 (cambio de cuenta: bloquear vs particionar vs cuenta fija) con la evidencia de la auditoría y el usuario la difirió para otra sesión. **Ninguna de C1–C14 está cerrada** y no se escribe código de F148 hasta T2. Próxima sesión: retomar por C1 y seguir C2–C8.
- **L9 (2026-12-11) — La migración de F148 es v23, no v22.** F158 ya tomó la **v22** con `achievementClaims` (`migrations.ts:512`), la 30.ª tabla, que hoy **no** está en `SYNC_TABLES` (7 tablas). El esquema real tiene **30 tablas** y la auditoría de T1 cubrió 29: la 30.ª no está auditada, y su `uid`/sync se decide en T2 y se implementa en T5. Corregidos S0 y T5 de este doc; evidencia en `gymlab-app/PLAN.md` (F148) y `odd/tasks/fase-148-0-auditoria-tablas.md`.
- **L10 (2026-12-11) — F100 integrada.** El usuario pidió integrar la Fase 100 en las fases de la misma temática («veo que es mas de lo mismo, solo que se formulo mucho antes»). Entran acá S8 (identidad, ex 100.3), S9 (borrado, ex 100.4; el doc no tenía tarea de borrado aunque `PLAN.md` sí: se agrega T8) y S10 (región, ex 100.6, criterio sumado a T4). El resto de F100 va a F150 (sync, ex 100.2) y a F124 (analítica, ex 100.1 y 100.5).
- **L11 (2026-12-11) — C2 y C4 cerradas.** C2 (FKs al seed): **híbrido** — `uid` para filas de usuario, `slug`+`dayIndex` para referencias al catálogo y remapeo de FK al fusionar; verbo del usuario: «la opcion mas recomendable para que sea escalable y de menos errores a futuro». C4 (tablas por día): **LWW por día** en pasos, peso, medidas y pliegues; `mealEntries` fuera (varias comidas por día son hechos). Evidencia y opciones: `gymlab-app/odd/tasks/fase-148-2-decisiones.md`.
- **L12 (2026-12-11) — C1 y C3 cerradas.** C1: **base local por cuenta + adopción al iniciar sesión** (diseño del usuario, verbatim en `gymlab-app/odd/tasks/fase-148-2-decisiones.md`): sin datos de usuario → login primero y offline estilo Steam; con datos → la app abre normal y el login vive en «Más», con la adopción ofrecida al iniciar sesión. Condiciones: detección por datos de usuario (148.3), elección explícita si la cuenta ya tiene datos (148.6), primer login con red, ventana C15 vigente. C3: **clave natural para filas únicas** y `meta` partida en allowlist sincronizable vs claves del dispositivo (decisión delegada: «la opcion mas escalable a futuro»).
- **L13 (2026-12-11) — C5, C7, C10 y `achievementClaims` cerradas.** C5: la copia manda (verdad local) con confirmación y export previo. C7: **gana lo más reciente** por hora del dispositivo (elegida por el usuario conociendo el riesgo), con guarda de reloj futuro recortado por el servidor y empate → borrado; modifica 150.1. C10: **pseudónima por dispositivo** (minimización; el usuario delegó «cumpliendo la normativa»); 148.9 = no implementar `identify`. Extra: `achievementClaims` sincroniza por `claimKey`.
