# Fase 150 U4–U5 — Subida y descarga

Rama `feat/f150-u4-subida` (sobre `feat/f148-7-gracia`). Todo detrás de `ACCOUNTS_UI_ENABLED = false`. Manda el diseño aprobado `docs/specs/2026-12-22-sync-supabase-design.md`; acá solo está el alcance de cada tarea y lo que cambió desde entonces.

## Specs

- **S1** (dueño, S3 de `fase-150-sync-diseno.md`): «si tengo la sesion iniciada puedo estar en modo sin conexion , cuando se conecte a la red , se sincronizan los datos, en caso de perder señar sigue funcionando hasta volver a tener conexion».
- **S2** (PLAN F150): «dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.»
- **S3** (dueño, 2026-12-29): «haz el punto 1 mientras entonces»: construir y probar subida y descarga **con Supabase local**. El proyecto real no se toca: ni `login`, ni `link`, ni `db push`, ni claves reales.
- **S4** (U4): diseño §2.4, §3.4, §4.1, §4.3, §4.5, §7.3 y fila U4 de §8 con sus pruebas: `applied`/`stale`/`rejected`; orden padre→hijo estable; corte de red a mitad de lote sin perder ni duplicar; reintento idempotente; espera acotada y 8 intentos → `failed`; lote partido por tamaño (413); 401 → `needs_reauth` con la cola intacta; con entreno activo o sin sesión válida no corre.
- **S5** (U5): diseño §3.5, §4.4, §4.5 y fila U5 de §8 con sus pruebas.

## Cambios desde el diseño que hay que respetar

- La cola local se llama como en `fase-150-sync-diseno.md` L6: `op` (`upsert|delete`), `status` (`pending|sent|failed|superseded`), `createdAt`; tombstones con la identidad en `data`.
- Base local en v27: las tres tablas de salud del reloj (`wearableDays`, `wearableSessions`, `workoutHeartRates`) **nunca** viajan.
- Ejercicios que el usuario añade a un día de una rutina **predefinida** (`routineItems.id ≥ 10000` con `routineDayId` del catálogo) son datos del usuario y se conservan al resembrar: tienen que viajar con la referencia al catálogo de §2.4 (slug de rutina + `dayIndex`), sin crear la rutina en el otro teléfono.
- Escribir durante un reset, una restauración o el solo lectura no puede subir nada a medias. El reset con sesión usa el puerto `src/data/maintenance/resetUpload.ts` (`confirmed` solo si el servidor confirmó toda la cola y no hay `failed`).

## Tasks

- [x] T1 (S1, S3, S4) motor de subida + puerto del reset, probado con servidor falso y con Supabase local
- [ ] T2 verificación independiente de T1 (45 min de límite)
- [ ] T3 (S2, S3, S5) descarga y aplicación
- [ ] T4 verificación independiente de T3 (45 min de límite)

## Log

- **L1** (2026-12-29): S3. U6 (disparadores y estado visible) y U7 (primera subida) quedan fuera: hasta entonces el motor existe pero nadie lo lanza solo.
- **L2** (2026-12-29): T1 hecho. Motor `src/data/sync/push.ts`, transporte `supabaseTransport.ts` y puerto del reset `resetUploadPort.ts`. 4013 tests bien, 1 omitido, 1 fallo esperado (defecto del SQL, abajo); Supabase local: 113 pgTAP y 5 de integración con dos usuarios, RLS, repetición, corte de red y sesión vencida. El reset con sesión sigue bloqueado hasta U7 (sin primera subida nada prueba que la nube tenga los datos).
  - **Defecto del SQL (abierto)**: si el teléfono tiene la hora adelantada, repetir el mismo envío vuelve a aplicarse y gasta una revisión, porque el servidor recorta la hora en cada llamada (§3.4). No pierde datos; reproducido con `it.fails` en `supabasePushLocal.test.ts`. Corregir en la migración antes de aplicarla al proyecto real.
  - A vigilar en T2: un entreno recién empezado tarda hasta 400 ms en verse desde el motor; el candado de un titular muerto espera 60 s.
