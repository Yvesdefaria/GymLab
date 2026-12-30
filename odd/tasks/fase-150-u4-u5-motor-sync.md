# Fase 150 U4–U5 — Subida y descarga

Rama `feat/f150-u4-subida` (sobre `feat/f148-7-gracia`). Todo detrás de `ACCOUNTS_UI_ENABLED = false`. Manda el diseño aprobado `docs/specs/2026-12-22-sync-supabase-design.md`; acá solo está el alcance de cada tarea y lo que cambió desde entonces.

## Specs

- **S1** (dueño, S3 de `fase-150-sync-diseno.md`): «si tengo la sesion iniciada puedo estar en modo sin conexion , cuando se conecte a la red , se sincronizan los datos, en caso de perder señar sigue funcionando hasta volver a tener conexion».
- **S2** (PLAN F150): «dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.»
- **S3** (dueño, 2026-12-29): «haz el punto 1 mientras entonces»: construir y probar subida y descarga **con Supabase local**. El proyecto real no se toca: ni `login`, ni `link`, ni `db push`, ni claves reales.
- **S4** (U4): diseño §2.4, §3.4, §4.1, §4.3, §4.5, §7.3 y fila U4 de §8 con sus pruebas: `applied`/`stale`/`rejected`; orden padre→hijo estable; corte de red a mitad de lote sin perder ni duplicar; reintento idempotente; espera acotada y 8 intentos → `failed`; lote partido por tamaño (413); 401 → `needs_reauth` con la cola intacta; con entreno activo o sin sesión válida no corre.
- **S5** (U5): diseño §3.5, §4.4, §4.5 y fila U5 de §8 con sus pruebas.

- **S6** (T2, correcciones):
  - **D1 (pierde datos)**: hora adelantada + respuesta perdida + cambio posterior de otro teléfono → el reintento pisa el cambio nuevo. Regla: **un mismo envío del mismo teléfono se aplica como mucho una vez**, pase el tiempo que pase entre reintentos. El servidor recuerda la hora original solo de los envíos cuya hora recortó (tabla propia, RLS sin acceso directo, borrado en cascada con la cuenta, purga a los 90 días o más), y consulta ese recuerdo siempre antes de aplicar. Una edición **nueva** del mismo teléfono sí se aplica aunque el reloj se haya corregido hacia atrás.
  - **D2**: el hijo de un padre fallido queda `failed` con motivo visible, no `pending` para siempre; si el padre se acepta después, sus hijos vuelven a la cola solos.
  - **D3**: usar el estado HTTP: 5xx → reintento, 413 de la pasarela → partir el lote, 401 → `needs_reauth`, sin respuesta → sin conexión.
  - **D4**: `quota_exceeded` no toca la cola (U8): las filas siguen pendientes, el ciclo se detiene y el estado guarda el error.
  - Fila mayor que el límite del servidor: se detecta antes de enviar con la medida del servidor (§3.3) y queda `failed` visible.
  - El servidor falso de los tests imita al SQL en las 7 diferencias halladas, o falla el test que las usa.

- **S7** (avisos de la segunda verificación, se cierran con T3): recordar también los envíos con hora recortada que salieron `stale` (hoy solo los aplicados); que ese recuerdo cuente en la cuota y en la vista de uso, para que no crezca sin límite; la medida de tamaño del cliente cuenta bien los números con exponente; `send_id` que no sea texto → rechazado.
- **S8** (reglas de la descarga, además de S5):
  - Aplicar datos remotos nunca vuelve a encolarlos ni dispara logros, avisos ni ventanas como si los hubiera hecho el usuario en este teléfono; los logros llegan como `achievementClaims`.
  - Un cambio local pendiente más nuevo nunca se pisa; una edición hecha **mientras** se aplica una página tampoco.
  - Página, filas y cursor se guardan en la misma transacción: cerrar la app en cualquier punto deja o todo o nada de esa página.
  - Una fila remota que esta versión no entiende, dañada o con referencias que faltan no detiene el resto, no se descarta en silencio y se reintenta cuando llegue lo que falta o se actualice la app.
  - Los índices únicos locales (un registro por día, `claimKey`, `uid`) no pueden hacer fallar una página entera.
  - `prs`, volúmenes y todo lo derivado se recalcula después de aplicar, solo para lo afectado.
  - Durante un entreno activo no se aplica nada (§4.5).

- **S9** (T4, correcciones de la descarga):
  - **D1 (pierde datos)**: si un entreno se borra en un teléfono y una edición más nueva lo recupera, sus series no vuelven a bajar nunca en ese teléfono (`pull.ts:358-433`, `:832-833`). Regla: un hijo que se ignora o se borra por su padre se recuerda, y vuelve cuando el padre vuelve.
  - **D2 (decisión del dueño, L8)**: «Recuperar el entreno con tu corrección (recomendada)»: «Gana lo último que hiciste. Lo peor que puede pasar es que un entreno borrado reaparezca y lo borres otra vez». Regla:
    - Editar o añadir un hijo **después** del borrado del padre cuenta como editar el padre: el padre y los hijos que cayeron con él vuelven, con la corrección. Vale para entreno → series y diario, y rutina → días → ejercicios.
    - Un hijo que el usuario había borrado por separado antes sigue borrado.
    - Lo recupera el teléfono que todavía tiene el contenido, tanto si la edición estaba pendiente como si ya se había subido. Si dos lo hacen a la vez, el resultado es el mismo.
    - Un borrado **posterior** a la corrección vuelve a ganar. Empate: gana el borrado (C7).
    - El teléfono que borró el padre guarda aparte el hijo que llega hasta que vuelva el padre; nunca inventa un padre vacío.
    - Borrar una rutina nunca borra entrenos: solo los desvincula (ya cumple).
  - **D3**: tras cualquier descarga, también vacía, se salta la siguiente revisión de logros y avisos ganados en este teléfono; y la revisión posterior celebra como propios los que vinieron de otro. Regla: se decide por el origen de los datos, no por saltarse una vez.
  - **D4**: una fila por día cuya clave y fecha no coinciden bloquea toda la tabla; debe apartarse solo esa fila.
  - Avisos: filas con campos inválidos quedan apartadas sin poder recuperarse; no se validan tipos (`weightKg: "abc"` se guarda); cada subida `stale` vuelve a bajar la tabla entera.

- **S10** (sustituye el mecanismo de S9 D1/D2; la regla del dueño en L8 no cambia). **La cascada se deduce, no se sube**:
  1. Cada fila (padre o hijo) tiene su propia versión y gana la última, por su propia hora. Nada cambia la hora de un hijo salvo que el usuario edite ese hijo.
  2. Borrar un padre sube **un** borrado, el del padre. Sus hijos desaparecen en cada teléfono, pero en el servidor siguen vivos con su última versión. Borrar un hijo por separado sí sube su borrado.
  3. Un hijo se ve si él está vivo y su padre está vivo. Con el padre borrado, cada teléfono guarda aparte la última versión de cada hijo, y también sus borrados propios, y lo sigue actualizando con lo que llega.
  4. Si algún hijo vivo tiene una hora **mayor** que el borrado del padre, el padre vuelve. Lo sube cualquier teléfono con el contenido del padre: **solo la fila del padre**, con la hora de ese hijo. Con abuelos, se sube por la cadena (ejercicio → día → rutina). Si dos lo hacen a la vez, la hora es la misma y el segundo no repite nada.
  5. Al volver el padre, los hijos reaparecen desde lo guardado o la nube con **su** contenido y **su** hora. Los borrados por separado siguen borrados.
  6. Un borrado del padre posterior a todo gana. Empate: gana el borrado.
  7. Desvincular entrenos de una rutina borrada también se deduce: no se sube ni cambia la hora del entreno, y el vínculo vuelve si vuelve la rutina.
  8. La purga del servidor a los 90 días se lleva juntos el borrado del padre y sus hijos ocultos, para que ningún teléfono nuevo reciba hijos sin padre.
  9. La cola se vacía en un número fijo de ciclos: aplicar o deducir no puede encolar dos veces lo mismo.

- **S11** (T4e):
  - Los números internos (`id`) solo identifican filas **vivas** de este teléfono y se reutilizan (`nextId = max + 1`). Una fila borrada u oculta se relaciona **solo** por `uid`/clave: al guardarla aparte se graban en ese momento las referencias ya resueltas de su padre, y nunca se vuelve a buscar por número.
  - Una fila viva se resuelve solo contra filas vivas. Si existe viva, manda sobre cualquier copia guardada aparte con la misma clave; restaurar una copia de seguridad, recuperar o volver a crear limpia la copia guardada.
  - Al volver una fila oculta cuyo número ya está ocupado, recibe uno libre y sus hijos la siguen.
  - Simulador de tres teléfonos con las acciones **reales** de la app (`deleteWorkoutSession`, `routineRepo`, `workoutRepo`, `workoutSetRepo`…), no con escrituras directas.
  - Vínculo de un entreno con el día de una rutina editada (`updateRoutine` recrea los días): el vínculo colgante o reutilizado no se sube apuntando a otro día; se sube sin día, igual en todos los teléfonos.

## Cambios desde el diseño que hay que respetar

- La cola local se llama como en `fase-150-sync-diseno.md` L6: `op` (`upsert|delete`), `status` (`pending|sent|failed|superseded`), `createdAt`; tombstones con la identidad en `data`.
- Base local en v27: las tres tablas de salud del reloj (`wearableDays`, `wearableSessions`, `workoutHeartRates`) **nunca** viajan.
- Ejercicios que el usuario añade a un día de una rutina **predefinida** (`routineItems.id ≥ 10000` con `routineDayId` del catálogo) son datos del usuario y se conservan al resembrar: tienen que viajar con la referencia al catálogo de §2.4 (slug de rutina + `dayIndex`), sin crear la rutina en el otro teléfono.
- Escribir durante un reset, una restauración o el solo lectura no puede subir nada a medias. El reset con sesión usa el puerto `src/data/maintenance/resetUpload.ts` (`confirmed` solo si el servidor confirmó toda la cola y no hay `failed`).

## Tasks

- [x] T1 (S1, S3, S4) motor de subida + puerto del reset, probado con servidor falso y con Supabase local
- [x] T2 verificación independiente de T1 (13 min): FAIL por D1
- [x] T2b corregir D1–D4 y el recorte de 32 KiB (S6), y repetir solo eso
- [x] T3 (S2, S3, S5) descarga y aplicación
- [x] T4 verificación independiente de T3 (18 min): FAIL por D1–D3
- [x] T4b corregir D1–D4 de T4 (S9)
- [x] T4c verificación repetida (18 min): FAIL, tres causas con la misma raíz
- [x] T4d borrado en cascada derivado, sin subirlo (S10)
- [x] T4e verificación de T4d (25 min): FAIL solo por números internos reutilizados
- [x] T4f identidad de filas ocultas sin números internos y simulador con repositorios reales (S11)
- [x] T4g verificación independiente de T4f (45 min de límite)

## Log

- **L1** (2026-12-29): S3. U6 (disparadores y estado visible) y U7 (primera subida) quedan fuera: hasta entonces el motor existe pero nadie lo lanza solo.
- **L2** (2026-12-29): T1 hecho. Motor `src/data/sync/push.ts`, transporte `supabaseTransport.ts` y puerto del reset `resetUploadPort.ts`. 4013 tests bien, 1 omitido, 1 fallo esperado (defecto del SQL, abajo); Supabase local: 113 pgTAP y 5 de integración con dos usuarios, RLS, repetición, corte de red y sesión vencida. El reset con sesión sigue bloqueado hasta U7 (sin primera subida nada prueba que la nube tenga los datos).
  - **Defecto del SQL (abierto)**: si el teléfono tiene la hora adelantada, repetir el mismo envío vuelve a aplicarse y gasta una revisión, porque el servidor recorta la hora en cada llamada (§3.4). ~~No pierde datos~~ **Sí pierde datos (L3)**; reproducido con `it.fails` en `supabasePushLocal.test.ts`. Corregir en la migración antes de aplicarla al proyecto real.
  - A vigilar en T2: un entreno recién empezado tarda hasta 400 ms en verse desde el motor; el candado de un titular muerto espera 60 s.
- **L3** (T2, verificación independiente contra Supabase local, 13 min): cumplen orden padre→hijo, cortes de red (240 operaciones al azar, 0 diferencias), dos motores a la vez, cambio y cierre de sesión a mitad, guardas, datos prohibidos fuera del cable y 2.500 filas en 6 llamadas y 5 s. **Fallan** D1 (grave) y D2; avisos D3 y D4. Detalle y pruebas de regresión en S6.
- **L4** (2026-12-29): T2b hecho. **D1**: cada edición estrena un `sendId` guardado en la cola; el servidor recuerda en `sync_clipped_sends` los envíos con hora recortada y no aplica dos veces el mismo; una edición nueva siempre lleva otro id, así que un reloj corregido no la bloquea. D2, D3, D4 y la fila demasiado grande como en S6. Batería de contrato compartida entre el servidor falso y el SQL (22 casos). 4040 tests, 165 pgTAP. Migración editada en su sitio: nunca se aplicó al proyecto real.
- **L5** (segunda verificación independiente de `d90cacdd`, 19 min): **PASS**. D1 en SQL real: reintentos al momento, tarde, con borrados, dos teléfonos adelantados y dos transacciones a la vez, siempre `stale`. Modelo al azar: 2.560 operaciones y ~950 repeticiones, 0 diferencias salvo 2 causadas porque el reloj del contenedor retrocedió 4 s. El mismo modelo contra el SQL anterior detecta 54 y 93 repeticiones aplicadas de más. Seguridad de la tabla nueva correcta. Avisos en S7.
- **L6** (2026-12-29): T3 hecho y S7 cerrado. `pull.ts` (páginas por cursor, una transacción por página), `runtime.ts` (guardas y candado compartidos con la subida), `domain/syncPull.ts` (reglas puras), `cycle.ts`. Un disparador en el servidor ordena las escrituras de un mismo usuario para que ninguna revisión tardía quede sin leer. Sin subir la versión de la base local. 4123 tests, 181 pgTAP; convergencia de dos teléfonos: 540 operaciones con el servidor falso y 80 con el SQL real. Decisión a revisar en T4: borrar un padre desde otro teléfono borra también sus hijos y suelta los entrenos de su rutina.
- **L7** (T4, verificación independiente de `420e14e8`, 18 min): **FAIL**. Modelo propio con 3 teléfonos, SQL real y árbitro independiente: 50 semillas y ~7.700 operaciones, solo fallan casos de D1. Cumplen: páginas todo o nada, sin reenvíos, entreno activo respetado, filas hostiles sin caídas, aislamiento con el interruptor apagado y S7. Rendimiento: 10.000 filas en 2,2 s (Node). Pruebas de regresión listas en el informe del verificador; detalle en S9.
- **L8** (dueño, 2026-12-29): entreno borrado en un teléfono y serie corregida después en otro → «Recuperar el entreno con tu corrección (recomendada)».
- **L9** (2026-12-30): la llamada del trabajador de T4b se cortó tras ~3 h de turno; no quedó ningún proceso trabado y sus cambios estaban completos (253 pruebas de sync en 14 s). Al revisarlos, dos criterios de D3 estaban mal y S9 se precisa así:
  - **Logros**: se evalúan con **todo** el historial de la cuenta, venga del teléfono que venga (con solo lo local, «100 entrenos» empezaría de cero al cambiar de móvil). Lo que ya se cumple solo con datos remotos no se reclama ni se celebra acá: llega como `achievementClaims`. Lo que se cumple gracias a algo de este teléfono se reclama; se celebra si lo último hecho fue acá, y si no, se guarda sin celebrar.
  - **Avisos** de racha e inactividad: usan todos los entrenos de la cuenta. Haber entrenado ayer con otro teléfono cuenta: avisar de inactividad sería falso.
  - **Para U7**: en un teléfono nuevo, las bases de logros (`meta`) no deben crearse antes de la primera descarga, o su hora más nueva pisaría las buenas de la nube y volvería a premiar historial viejo.
- **L10** (2026-12-30): T4b hecho con S9 y L9. Regla padre→hijo en `domain/syncParentChild.ts` (tabla en el diseño §4.4); 40 semillas de tres teléfonos contra un árbitro propio, páginas 1, 7 y 500. Suite completa, 181 pgTAP, build y 10 e2e (logros y actualización) en verde.
- **L11** (T4c, verificación de `88a44827`, 18 min): **FAIL**. (1) Una serie borrada por separado sin conexión reaparece al recuperar el entreno. (2) Recuperar un entreno vuelve a fechar todas sus series y pisa correcciones de otro teléfono. (3) En 8 de 55 simulaciones la cola no se vacía. Misma raíz: la cascada viaja como borrados propios y la recuperación reescribe a los hermanos. Cumplen logros entre teléfonos (L9), las cuatro regresiones de T4 y el comportamiento sin cuentas. Se cambia el mecanismo: S10.
- **L12** (2026-12-30): T4d hecho. `resolveSyncCascade` (`domain/syncParentChild.ts`) es la única que decide qué se ve, qué se guarda aparte y qué padre vuelve; producción con 20 líneas netas menos. Corregido además el lector de horas, que sumaba dos veces segundos y minutos. Escenarios SC1–SC9 en el servidor falso y en SQL real; 150 semillas (falso) y 30 (SQL), con la cola vacía en 4 ciclos o menos. 4181 pruebas con el servidor local en marcha, 198 pgTAP. Los hijos ocultos cuentan en la cuota hasta la purga.
- **L13** (T4e, verificación de `9ed3bf0a`, 25 min): **FAIL** por un solo fallo grave: borrar el último entreno y registrar otro reutiliza su número interno, y `push.ts:241-257` sube las series nuevas con el `uid` del entreno borrado; en los demás teléfonos no aparecen. Cumplen S10 (escenarios, cola vacía en 4 ciclos en 70 de 70 semillas), purga del servidor, lector de horas (20.000 comparaciones contra Postgres, 0 diferencias) y captura. Sin comprobar: restaurar, reiniciar y cerrar sesión con filas guardadas aparte. Smoke del navegador 10/10. Corrección en S11.
- **L14** (2026-12-30): la app se cerró a las 03:38 antes de empezar T4f; nada perdido. T4f hecho: ninguna fila oculta se relaciona por número interno; las vivas solo se buscan entre las vivas; restaurar una copia limpia lo guardado aparte. Simulador nuevo con los repositorios reales (`repositoryConvergence.test.ts`): 150 semillas × 42 (falso) y 60 × 42 (SQL real), sin diferencias. Encontró y se corrigieron además: comida con alimento propio borrado que bloqueaba la descarga, ejercicio bajo un día pendiente, vínculo de día no recuperado y día recreado por `updateRoutine`. 4192 pruebas, 198 pgTAP.
- **L15** (T4g, verificación de `b3f7ddf1`, 22 min): **PASS, sin fallos graves**. Modelo propio con repositorios reales y SQL real: 80 semillas, 3.360 operaciones, 259 cortes, 89 cierres de la app; los tres teléfonos siempre iguales y la cola vacía en 3 ciclos o menos. Restaurar, reiniciar y cerrar sesión con filas ocultas, correcto. Sin cuentas, los datos locales son idénticos a los de antes del motor (`0e9c1e28`).
  - Límite conocido (A1): si un entreno se edita y se borra sin conexión en un teléfono, y otro lo recupera al corregir una serie, vuelve con las **notas** que tenía ese otro teléfono; las series no se ven afectadas.
  - Aviso (A2): quedan dos puentes por número solo para datos de versiones que nunca se publicaron; se pueden quitar en U8.
  - U4 y U5 cerradas. Siguen U6 (cuándo sincronizar), U7 (primera subida y adopción), U8 (cuotas y limpieza) y U9 (pantallas).
