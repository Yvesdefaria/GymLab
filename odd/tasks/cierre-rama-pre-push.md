# Cierre de la rama `feat/logros-repetibles` antes del push

Cerrar los frentes abiertos que pertenecen a esta rama (grupo A de código, B1/B2 de F135 en el teléfono y C4 de Cloudflare) antes de subirla.
Fuentes: `docs/archivo/handoffs/handoff-2026-12-17.md` §4 y `PLAN.md` › «Fase 135 › Pendiente de revisar». Las fases grandes (F148–F150, Play, iOS, monetización) quedan fuera.

## Specs

- **S1** (t1, handoff §4) — «refactor del ciclo de pantalla en `LiveStepsService` con test (de 4a)».
- **S2** (t2, handoff §4) — «memoria al crear la copia previa».
- **S3** (t3, handoff §4) — «reset borra `GymLabBackup` best-effort sin registro».
- **S4** (t4, handoff §4) — «`backfillCatalogRefs` saltea `dayIndex` si ya hay slug».
- **S5** (t5, handoff §4) — «resolver exige `routineDays` sin día».
- **S6** (t6, handoff §4) — «ventana legacy con reloj monótono».
- **S7** (t7, PLAN.md 135.7) — «135.7 — Cierre: extender los tests existentes (`android/app/src/test/.../WidgetRenderTest.java`, `tests/unit/hooks/useWidgetHosts.test.tsx`, `useHealthSync…`)».
- **S8** (t8, PLAN.md F135 punto 9) — «Menores conocidos sin pérdida de datos: cambio de día con pantalla encendida y sin pasos se aplica con el siguiente paso; con reloj puede sumar de más hasta ~1 min; carrera `aggregate`/registros puede atrasar la referencia.»
- **S9** (b1, PLAN.md F135 punto 2) — «El sistema del Realme mató el proceso y el servicio no volvió solo … Diseño a decidir: (a) … (b) … (c) …» (recomendado a+b; decide el usuario).
- **S10** (b2, PLAN.md F135 punto 6) — «Volver a activar el widget en vivo de «GymLab test» …, reiniciar el teléfono y confirmar que vuelve solo; batería 24 h; al final desinstalar `com.gymlab.app.f135test` y `com.gymlab.app.f135test.test` (solo esas, con OK).»
- **S11** (c4, handoff §3) — «Usuario: confirmar en Cloudflare que la *Production branch* es `main`».

- **S12** (auditoría pre-push, L11) — hallazgos 1–4 del widget: «la alarma de medianoche se dispara, pero con 0 pasos el render no escribe nada … la notificación sigue mostrando los pasos de ayer»; «si esa lectura falla, se descarta también el total»; «si el reloj escribió a las 23:55 y son las 00:05, no lo ve y suma el sensor del teléfono»; «después de relanzar el servicio, el refresco igual hace su lectura completa con el dato viejo».
- **S13** (L11) — hallazgo 5: «en un Realme ya exento, el aviso de batería parpadea un instante antes de que llegue la lectura de la exención».
- **S14** (L11) — «la copia de seguridad que se guarda antes de restaurar lee las tablas una por una, sin una transacción».
- **S15** (L11) — tests más fuertes: «el test de T2 pasaría aunque las lecturas se hicieran fuera de la transacción»; los de T8 y T9 «prueban la decisión, pero no lo que hace el servicio con ella».
- **S16** (L11) — v23 ya migradas: «Medir el impacto primero (recomendada)» (solo lectura).

## Tasks

- [x] T0 (S1–S8) — mapa de evidencia `path:line` de cada follow-up · `gentle-ai-explore` · sin commit (L3)
- [x] T1 (S1) — inline (sesión en Desktop, L6) · commit `refactor(android): extract the live steps screen cycle` (`LiveStepsScreenCycle` + 5 tests JVM; 101 tests Android en verde)
- [x] T2 (S2) — inline · `77130069` (test que fija la lectura en una transacción + PLAN.md)
- [x] T3 (S3) — inline · `2884047f` (console.error en fallo y tope de 3 s)
- [x] T4 (S4) — inline · `0afc108c`
- [x] T5 (S5) — inline · `36f56efe`
- [x] T6 (S6) — inline (worker no disponible: la sesión no arrancó en el repo) · ver commit
- [x] T7 (S7) — inline (L6) · commit `test(widget): extend widget, hosts and health sync tests for F135 (135.7)` (`WidgetRenderTest` 23/23, +3 JVM; `useWidgetHosts` 9, `useHealthSync` 17, `useHealthSyncHost` 9, +13 web; 122 tests Android y 3064 web + 1 skipped en verde, `tsc -b` 0, `oxlint` 0)
- [x] T8 (S8) — inline (L6) · commit `fix(android): apply midnight, watch-only and base race fixes to live steps` (`LiveStepsMinorFixesTest` 10 tests; 111 tests Android en verde); ventana de reloj activo 30 min (L7)
- [x] T9 (S9) — inline (L6) · commit `feat(android): guide battery to unrestricted and relaunch the live service from the 15-min refresh` (a+b: aviso «Sin restricciones» + exención vía `isIgnoringBatteryOptimizations`, relanzado desde el refresco de 15 min con `LiveStepsRelaunchTest` 8 tests; `permissionsSectionLiveWidget` 19/19; 119 tests Android y 3051 web + 1 skipped en verde; sin `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`)
- [ ] T10 (S10) — teléfono, con OK del usuario
- [x] T11 (S11) — usuario · confirmado en el panel (L10)

- [x] T12 (S12, S15 Android) — worker A · commit `fix(android): close the pre-push audit findings on the live steps widget` (`LiveStepsAuditFixesTest` 12 tests; 134 tests Android en verde)
- [x] T13 (S13, S14, S15 web/datos) — worker B · commit pendiente `fix(data): read the pre-restore copy in one transaction and stop the battery warning flash` (`permissionsSectionLiveWidget` 20/20, `restoreBackup` 10/10, `migrationSnapshot.findings` 7/7; 3067 passed | 1 skipped, `tsc -b` 0, `oxlint` 0)
- [x] T14 (S16) — explore, solo lectura · sin migración (L12)

## Log

- **L1** (usuario, 2026-12-18): «dejamos el push de momento, me gustaria acabar todos los frentes abiertos antes del push, listalos para ver por donde seguir»
- **L3** (T0, explorador): S1 `LiveStepsService.kt:84-85,176,246-265,297-360,363-364,408`, sin test JVM del ciclo de pantalla. S2 `src/data/migrationSnapshot.ts` (`ensurePreMigrationSnapshot`, `toArray()` en una transacción). S3 `src/data/factoryReset.ts` paso 2b (`catch` vacío, timeout 3 s silencioso). S4 `src/data/migrations/backfillCatalogRefs.ts:32` (`|| row.routineSlug) continue`). S5 `src/data/repositories/dexie/catalogRefs.ts:23` (exige `routineDays` aunque no haya `routineDayId`). S6 `src/domain/legacyWindow.ts:22-37` recibe `todayLocalDate`; `observeNow` en `src/data/sessionClock.ts:40`; `legacyWindowState` sin consumidores en `src/`. S7 `WidgetRenderTest.java`, `useWidgetHosts.test.tsx`, `useHealthSync*.test.ts`. S8 medianoche solo en `renderTick` (`LiveStepsService.kt:369-378`); referencia `HealthStepsReader.kt:79,92-99`; `aggregate` y `readRecords` no atómicos.
- **L4** (usuario, 2026-12-18, decisiones): S2 «Dejarla como está (recomendada)» → consistencia sobre memoria, documentar como límite conocido. S3 «Solo registrar el error». S6 «Compartir la clave de sesión». S8 (reloj +1 min): «si esta leyendo del reloj, no deberia estar leyendo del telefono, sino se sumaria y no seria logico» → confirmado «Con reloj, solo datos del reloj (recomendada)»: con escrituras recientes del reloj el widget no suma el sensor del teléfono. Preferencia: marcar siempre la opción recomendada.
- **L2** (usuario, 2026-12-18): eligió «Alcance de esta rama: A + B1/B2 + C4». Antes, la build release quedó instalada en el Realme (firma coincide, `firstInstallTime` conservado) y el usuario confirmó la fila «Copia previa a la actualización» en Backup.
- **L5** (usuario, 2026-12-18): T9 «a+b (recomendada)»: (a) el aviso de batería de Ajustes guía a «Sin restricciones»; (b) con la app exenta, el refresco de 15 min relanza el servicio si `enabled` y no corre; sin `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`. Sigue en una sesión nueva abierta en ProyectoGymLab (los workers no arrancan con la sesión en Desktop). Próximo orden sugerido: T1 → T8 (mismo archivo `LiveStepsService.kt`) → T9 → T7 → T10 (teléfono, con OK) → T11 (usuario).
- **L6** (usuario, 2026-12-18): sesión abierta otra vez en Desktop; eligió «Seguir acá sin workers (recomendada)»: T1 → T8 → T9 → T7 inline, test primero, un commit por tarea. Tests Android en Windows: `JAVA_HOME='C:\PROGRA~1\Android\ANDROI~1\jbr'` y `-Porg.gradle.java.installations.paths=<misma ruta>` (sin eso Gradle no encuentra Java 21; la ruta larga se corta en el espacio).
- **L7** (T8, decisión técnica): «reloj activo» = registro de pasos con `metadata.device.type == Device.TYPE_WATCH` terminado hace ≤ 30 min (`LiveStepsTotal.WATCH_ACTIVE_WINDOW_MS`); la carrera reintenta una vez y después acepta la lectura posterior (subcuenta, regla existente).
- **L8** (usuario, 2026-12-18): «Arreglarlo ahora (recomendada)» para el bug hallado en T7 (`useHealthSyncHost` sin `.catch` en `App.addListener`) → commit `fix(health): catch a rejected foreground listener in useHealthSyncHost` (test RED 2 rechazos → verde; vitest 3065 ok | 1 skip, tsc ok, oxlint ok, `npm run build` ok). «OK, empezá T10 (recomendada)»: OK para instalar «GymLab test», reinicio, 24 h y desinstalar `com.gymlab.app.f135test` y `.test`. Referencia `com.gymlab.app` antes de T10: `lastUpdateTime=2026-12-18 10:55:04`, `firstInstallTime=2026-11-03 18:27:12`.
- **L9** (T10, 2026-12-18): APK «GymLab test» con T1/T8/T9/fix instalada 12:33:46 (`com.gymlab.app` intacta: `lastUpdateTime=2026-12-18 10:55:04`). Usuario: widget en vivo activo, batería «Sin restricciones», el aviso de Ajustes desapareció al volver (T9a ok). adb: en whitelist de deviceidle y `RUN_ANY_IN_BACKGROUND: allow`. Reinicio 12:38: el servicio volvió solo en ~12 s (receptor de arranque, `SYSTEM_ALLOW_LISTED`). `kill -9` del proceso: volvió en ~12 s por el reinicio propio del sistema (`restartCount=1`); el camino del worker de 15 min (T9b) no se pudo aislar (job 370 forzado quedó interrumpido por `ForceStopRunnable`), cubierto solo por `LiveStepsRelaunchTest`. Base de batería 24 h: 2026-12-18 12:39:55, nivel 38 % (cargando por USB al tomarla), pid 16365 utime=119 stime=21.
- **L10** (usuario, 2026-12-18, T11): Cloudflare › worker `gymlab-app` › Settings › Builds: Git repository `Yvesdefaria/GymLab`, Production branch `main`, Build command `npm run build`, Deploy command `npx wrangler deploy`, Root directory `/gymlab-app/`. Un push de `feat/logros-repetibles` no despliega a `app.gymlab.dev`; solo el merge a `main`.
- **L11** (usuario, 2026-12-18): «bueno antes de hacer el push, verifica/audita todos los cambios en busqueda de errores, para no subir algo mal» → alcance «Ambas, empezando por los 13». Auditoría: 2 jueces ciegos sobre b02850aa..HEAD + pasada de riesgo sobre origin/main..b02850aa (sin bloqueantes de código; Play: declaración FGS health + Data safety + política web pendientes, ya en PLAN). Elegido arreglar: «Widget: hallazgos 1 a 4», «Aviso sin parpadeo (hallazgo 5)», «Copia previa a restaurar en una transacción», «Tests más fuertes (T2, T8, T9)»; v23 ya migradas: «Medir el impacto primero (recomendada)».
- **L12** (T14, explorador): sin síntoma visible. `origin/main` termina en Dexie v21 (v23/v24 solo existen en esta rama), así que ninguna instalación publicada corrió el v23 viejo; en el Realme el v23 migró filas sin slug y llenó ambos campos. Único lector de `workouts.dayIndex`: `src/domain/identityMerge.ts:196` (`remapRoutineRef`), con fallback por `routineDayId`; si tampoco resuelve, bloquea «Añadir copia» entera sin escribir. Restaurar en modo sobrescribir re-ejecuta `backfillCatalogRefs` (`src/data/backup.ts:341`). Conclusión: no hace falta v25 de reparación.
- **L13** (2026-12-18, antes del PR): rama subida con OK del usuario (`origin/feat/logros-repetibles`). E2E en local: `test_calculos_migracion_v18.py` (el del CI) falló una vez por arranque en frío de Vite y pasó al repetir; `test_f84b_pasos.py` estaba desactualizado por F158 (logros en `achievementClaims`, días previos a la activación no otorgan) → test actualizado: siembra `achievementClaimsActivatedAt` 10 días atrás y lee el claim `diez-mil-dia:day:<hoy>`; `ALL OK`. Otros 28 e2e siembran `meta.unlockedAchievements` (sigue sirviendo vía importación única); no se corrieron todos.
