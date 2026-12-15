# Fase 135 — Widget de pasos en vivo

Widget y notificación de pasos que se actualizan mientras el usuario camina, dentro de GymLab, sobre los mismos pasos de Health Connect. Diseño y decisiones: `gymlab-app/PLAN.md` «Fase 135». Rama `feat/logros-repetibles`; nada se pushea.

## Specs

- **S1** — Origen (verbatim): «no se puede actualizar mas seguido? tengo una app que se llama podometro y se actualiza con cada paso detectado del healt connect, cada que se refresca el dato se refresca la app, por lo que me gustaria que fuera asi, dime que limitaciones tenemos y cuales son las posibles soluciones para que se refresque el wifget/notificacion(en un futuro) cada vez que healt connect actualiza el dato».
- **S2** — «no es una app aparte, esta dentro de la misma»: todo vive dentro de GymLab.
- **S3** — «no quiero un podometro diferente, solo quiero lo que ya tengo pero que el widget se actualice en vivo»: el número es el de Health Connect; el sensor solo adelanta lo que Health Connect todavía no anotó y el total converge. `/pasos` y los datos guardados no cambian.
- **S4** — **Siempre encendido** (2026-12-15, reemplaza «solo mientras caminás»): mientras «Widget en vivo» está activado, el servicio corre siempre, como la app «Podómetro» del usuario; arranca al activarlo, al abrir la app y tras reiniciar o actualizar. Sin transiciones de actividad ni `play-services-location`.
- **S5** — Notificación (aprobada, «ok dale»; «debe mostrar la notificacion tambien las calorias quemadas»): título «Pasos de hoy», texto «6.240 pasos · 62 % de tu meta · 250 kcal»; tocarla abre `/pasos`. Inglés: «Today's steps» — «6,240 steps · 62% of your goal · 250 kcal». Canal: «Widget en vivo» — «Aparece mientras caminas para actualizar el widget de pasos.»
- **S6** — Widget: mismo aspecto que hoy (elegido «Igual que hoy»).
- **S7** — Activación solo desde Ajustes › Permisos, fila «Widget en vivo», apagada hasta activarla. Textos: «Activo: mientras caminas, el widget se actualiza al momento.» / «Apagado: el widget se actualiza cada 15–30 min.» / «Necesita el permiso de actividad física.» / «Requiere conectar Health Connect.» / «Este teléfono no tiene sensor de pasos.»; botones «Activar» / «Desactivar». Aviso Realme/OPPO/Xiaomi: «Si el widget deja de actualizarse, permite la actividad en segundo plano de GymLab en los ajustes de batería del teléfono.»; botón «Abrir ajustes de batería».
- **S8** — Frecuencia: «dejalo 1*2 seg»: al encender la pantalla al instante y luego cada 1–2 s mientras siga encendida; nada con la pantalla apagada.

## Tasks

| ID | Specs | Qué | Ruta | Commit |
|---|---|---|---|---|
| T1 | S2, S4, S5 | 135.1 servicio en primer plano (health) + transiciones de actividad + arranque tras reinicio/actualización + plugin enable/disable/status | worker | `8e3096ef`, `ecdb6508`, `132b9007` |
| T2 | S3, S8 | 135.2 sensores (detector + contador), lecturas `(hora, contador)` | worker | `04e9bc3e` |
| T3 | S3 | 135.3 total del día (Health Connect + pendientes del sensor), monótono | worker | `25eaab7a`, `ecdb6508` |
| T4 | S5, S6, S8 | 135.4 render del widget y de la notificación cada 1–2 s con pantalla encendida | worker | `792f52c6` |
| T5 | S7 | 135.5 fila «Widget en vivo» en Ajustes › Permisos + aviso de batería | worker | `29777288`, `ae0905f7` |
| T6 | — | 135.6 Play Console, Data safety y política | worker + owner | `27094a5a` (falta Play Console + textos de política) |
| T7 | S1–S8 | 135.7 cierre: tests, emulador, teléfono real (tras los reviews), batería | worker | `655d5918`; parcial (falta teléfono real) |

## Log

- **L1** (2026-11-02) — Pedido original: ver S1.
- **L2** (2026-12-14) — «revisa la fase 135, audita la tarea, si se puede mejorar antes de empezarla, enfocados principalmente en el plan a, busca en internet como lo hacen otras app , busca varias formas, dime si no es posible y tendriamos que adoptar el plan B(intentaremos evitarlo, ya que no es lo que busco)». Auditoría: Plan A viable, Plan B descartado (PLAN `3567f915`).
- **L3** (2026-12-14) — «no es una app aparte, esta dentro de la misma» (`224fe99c`); «revisa el proyecto, ya que veo que no tienes contexto» (`5d7f96e2`); «no quiero un podometro diferente…» (`983790e3`); textos y decisiones de 135.0 aprobados (`475fb2ed`); «dejalo 1*2 seg» (`5878ada1`).
- **L4** (2026-12-14) — «ya puedes empezar, ya esta conectado». Realme RMX5085: Android 17 (SDK 37), SDK Extension 22 (U/V/B), `android.hardware.sensor.stepcounter` y `stepdetector` presentes; GymLab instalado `1.0.0` (code 1). Rama de la fórmula: Health Connect cuenta pasos del teléfono. Instalar esta rama en el teléfono sigue bloqueado hasta los reviews nativos (migración v24 sobre datos reales).
- **L5** (2026-12-14) — «todo el trabajo que puedas delegar a worker mejor…», «asi tambien puedes hacer varias subtareas a la vez»: workers con `repository_root` (la sesión está abierta en el Escritorio, fuera del repo), en paralelo con superficies disjuntas. «cuando termines f135 (continua lo maximo posible hasta terminarla, al terminar veo el resultado final y decido) , haz un verificacion completa de la fase in line con evidencia».
- **L6** (2026-12-14) — Verificación final inline: JVM 71/71, web 334 archivos / 2956 + 1 skipped, build 0, lint 0, `cap sync` + `assembleDebug` 0, instrumentado en emulador API 37 3 pasan / 2 omitidos (sin sensor de pasos), fila «Widget en vivo» vista en Ajustes del emulador. Pendiente: teléfono real (tras reviews), Play Console y aprobación de los textos de la política.
- **L7** (2026-12-14) — «ya conecte el telefono, verifica lo necesario , tambien verifica la fase completamente de nuevo , en busqueda de posibles errores» y «verificalo in line, no son subagentes». Teléfono (solo lectura, sin tocar GymLab): sensores MTK `step_count`, `step_detect` y `step_detect_wakeup`; la app «Podómetro» del usuario (`steptracker.stepcounter.pedometer`) lee `step_count` directo desde su `CounterService`, no Health Connect; Play services 26.48; GymLab con `READ_STEPS`, lectura en segundo plano y notificaciones concedidas, grupo de espera activo (10), fuera de la lista blanca de batería. Auditoría verificada inline: confirmados medianoche (base de ayer aplicada al día nuevo), reset sin borrar datos en vivo, piso frente a pasos manuales, re-registro sin sensor, docs ambiguas; descartados la revocación del permiso (Android mata el proceso) y la bandera de refresco. Corregido en `e2ab9226` y `834b596d`. Evidencia inline: web 335/2960 + 1 skipped, build 0, lint 0, JVM 81/81, instrumentado en emulador por `adb -s emulator-5554` OK (5; 2 omitidos sin sensor), 0 crashes; reset de fábrica de punta a punta en emulador: lecturas sembradas borradas (`<map />`) y `enabled` eliminado.
- **L8** (2026-12-15) — Prueba en el teléfono real con app aparte `com.gymlab.app.f135test`: el servicio arrancó al caminar (09:24:19) y se apagó al quedarse quieto (09:28:11); bug de notificación atrasada (650 vs app 680–696) corregido en `0453f3a6`; luego la detección de Google tardó 1–2 min y clasificó «ON_BICYCLE 69 %» → «ya camine y no se actualizo». Decisión del usuario: «Siempre encendido (recomendado)». Textos propuestos, pendientes de OK final: «Activo: el widget se actualiza al momento.» y canal «Mantiene el widget de pasos actualizado al momento.».
