# Play Console — Declaración de servicio en primer plano (`health`)

> **Borrador listo para pegar (F135.6).** El envío en Play Console lo hace el
> **owner**: el agente no accede a Play Console ni sube el formulario ni el video.
>
> App: **GymLab** (`com.gymlab.app`). Build: próximo release con F135 (widget en
> vivo). Ver también `docs/play/PLAY-STORE-DATA-SAFETY.md` (secciones 3.2.1, 3.5, 5.2 y 6).
> Documento de trabajo; no es asesoramiento legal.

---

## 0. Datos de la declaración

| Campo | Valor |
|---|---|
| Tipo de servicio en primer plano | `health` (`android:foregroundServiceType="health"`) |
| Caso de uso Play | Contador de pasos (**step counter**) |
| Servicio | `LiveStepsService` (`android/app/src/main/java/com/gymlab/app/LiveStepsService.kt`) |
| Permisos | `FOREGROUND_SERVICE_HEALTH`, `android.permission.ACTIVITY_RECOGNITION` |
| Dependencias del servicio | Ninguna de Play services: lee los sensores de pasos del teléfono en el dispositivo (sin API de transiciones de actividad ni `play-services-location`) |
| Opt-in | Solo desde **Ajustes › Permisos › «Widget en vivo»**; apagado por defecto |
| Duración | Corre continuamente mientras «Widget en vivo» está activado; arranca al activarlo, sobrevive reinicio del teléfono y actualización de la app, y se detiene al desactivarlo o con el reset de fábrica |
| Notificación | Título «Pasos de hoy» (EN: «Today's steps»); texto «6.240 pasos · 62 % de tu meta · 250 kcal»; canal «Widget en vivo» |
| Datos | Lecturas del sensor en el dispositivo (`SharedPreferences` `gymlab_live_steps` y `gymlab_live_steps_samples`); no se transmiten ni se comparten |
| Verificación del manifest | `.\android\gradlew.bat -p .\android :app:processDebugMainManifest` → `android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml` |

---

## 1. Descripción de la funcionalidad (para pegar en Play Console)

### EN (texto principal para Play Console)

> GymLab is a local-first workout and fitness tracking app. The optional "Live
> widget" feature (off by default; the user turns it on in Settings › Permissions)
> keeps the app's home-screen steps widget and an ongoing notification updated
> continuously while the feature is enabled, without opening the app.
>
> When the user turns on "Live widget", the app requests the physical activity
> permission and immediately starts a `health`-type foreground service
> (`LiveStepsService`). The service runs continuously while the feature is enabled,
> reads the phone's step counter and step detector sensors directly on the device,
> and shows an ongoing notification with the day's steps, goal percentage and
> estimated calories ("Today's steps"). Tapping the notification opens the app's
> steps screen. While the screen is on, the service updates the steps widget every
> 1–2 seconds; while the screen is off, it does not draw. The service survives
> phone reboots and app updates, and it stops when the user turns the feature off
> or performs a factory reset. The service does not use Google Play services
> activity transitions or any Play services location library. The widget's number
> always converges to the user's Health Connect step total for the day, which
> GymLab already reads with `READ_STEPS`; the sensor only anticipates steps that
> Health Connect has not recorded yet.
>
> The service exists only for this optional live step-counter feature. All sensor
> readings stay on the device in local SharedPreferences; nothing is sent to
> GymLab servers, shared with third parties, or used for advertising or profiling.
> If the user turns the feature off or denies/revokes the physical activity
> permission, the service stops and the widget falls back to its existing
> best-effort refresh every 15–30 minutes.

### ES (referencia / traducción)

> GymLab es una app local-first de seguimiento de entrenamiento y fitness. La
> función opcional «Widget en vivo» (apagada por defecto; el usuario la activa en
> Ajustes › Permisos) mantiene el widget de pasos de la pantalla de inicio y una
> notificación fija actualizados de forma continua mientras la función está
> activada, sin abrir la app.
>
> Al activar «Widget en vivo», la app pide el permiso de actividad física e inicia
> de inmediato un servicio en primer plano de tipo `health` (`LiveStepsService`).
> El servicio corre continuamente mientras la función está activada, lee el
> contador y el detector de pasos del teléfono directamente en el dispositivo y
> muestra una notificación fija con los pasos del día, el porcentaje de la meta y
> las calorías estimadas («Pasos de hoy»). Tocar la notificación abre la pantalla
> de pasos. Con la pantalla encendida, el servicio actualiza el widget cada 1–2 s;
> con la pantalla apagada no dibuja. El servicio sobrevive a reinicios del teléfono
> y actualizaciones de la app, y se detiene cuando el usuario apaga la función o
> hace el reset de fábrica. El servicio no usa transiciones de actividad de Google
> Play services ni ninguna librería de ubicación de Play services. El número del
> widget siempre converge al total de pasos del día de Health Connect, que GymLab
> ya lee con `READ_STEPS`; el sensor solo adelanta pasos que Health Connect
> todavía no anotó.
>
> El servicio existe solo para esta función opcional de podómetro en vivo. Todas
> las lecturas del sensor quedan en el dispositivo en SharedPreferences locales;
> nada se envía a servidores de GymLab, se comparte con terceros ni se usa para
> publicidad o perfiles. Si el usuario apaga la función o niega/revoca el permiso
> de actividad física, el servicio se detiene y el widget vuelve al refresco
> best-effort actual cada 15–30 min.

---

## 2. Impacto para el usuario si se difiere o interrumpe

### EN (para pegar)

> The foreground service only serves the optional live step-counter widget. If
> Android defers or interrupts the service (for example, background-start
> restrictions or battery optimization), the widget stops updating in real time
> and the "Today's steps" notification disappears while the feature is enabled;
> after a reboot or app update, the service is started again automatically. No
> data is lost: steps recorded by Health Connect are still merged into the daily
> total without double counting, the user can open the app at any time to see
> their steps, and the existing best-effort background refresh (every 15–30
> minutes) resumes. The app keeps working normally for all other features, and if
> the user turns the "Live widget" off, the service stops immediately and the
> permission is no longer used.

### ES (referencia)

> El servicio en primer plano solo sirve al widget opcional de podómetro en vivo.
> Si Android lo difiere o lo interrumpe (por ejemplo, restricciones de arranque en
> segundo plano u optimización de batería), el widget deja de actualizarse en
> tiempo real y la notificación «Pasos de hoy» desaparece mientras la función está
> activada; tras un reinicio o una actualización de la app, el servicio se inicia
> de nuevo automáticamente. No se pierden datos: los pasos que registra Health
> Connect se integran igual al total del día sin doble conteo, el usuario puede
> abrir la app cuando quiera para ver sus pasos y el refresco best-effort existente
> (cada 15–30 min) se reanuda. El resto de las funciones sigue funcionando
> normalmente y, si el usuario apaga «Widget en vivo», el servicio se detiene de
> inmediato y el permiso deja de usarse.

---

## 3. Justificación de `ACTIVITY_RECOGNITION`

### EN (para pegar)

> GymLab uses the physical activity permission (`ACTIVITY_RECOGNITION`) only for
> the optional "Live widget" feature, which is off by default and enabled by the
> user in Settings › Permissions. With this permission, the app reads the device's
> step counter and step detector sensors directly on the device to run a
> `health`-type foreground service continuously while the feature is enabled. The
> service updates the steps widget and shows the ongoing "Today's steps"
> notification. It does not use Google Play services activity transitions or any
> Play services location library. All sensor readings stay on the device in local
> SharedPreferences; nothing is transmitted or shared with third parties, and the
> data is not used for advertising or profiling. The service survives phone
> reboots and app updates and stops when the feature is disabled or on factory
> reset. If the permission is denied or revoked, the app keeps working and the
> widget falls back to its best-effort 15–30 minute refresh. Health Connect
> access is read-only: it covers steps (`READ_STEPS`) and background read access
> for the steps widget, plus, only after the user taps "Connect" on the Watch
> screen and grants each permission, heart rate, sleep, resting heart rate,
> workouts and calories (active and total); all of it stays on the device.

### ES (referencia)

> GymLab usa el permiso de actividad física (`ACTIVITY_RECOGNITION`) solo para la
> función opcional «Widget en vivo», apagada por defecto y activada por el usuario
> en Ajustes › Permisos. Con este permiso, la app lee el contador y el detector de
> pasos del dispositivo directamente en el dispositivo para ejecutar un servicio
> en primer plano de tipo `health` de forma continua mientras la función está
> activada. El servicio actualiza el widget de pasos y muestra la notificación
> fija «Pasos de hoy». No usa transiciones de actividad de Google Play services ni
> ninguna librería de ubicación de Play services. Todas las lecturas del sensor
> quedan en el dispositivo en SharedPreferences locales; no se transmiten ni se
> comparten con terceros, y no se usan para publicidad ni para crear perfiles. El
> servicio sobrevive a reinicios del teléfono y actualizaciones de la app, y se
> detiene cuando la función se desactiva o con el reset de fábrica. Si el permiso
> se niega o se revoca, la app sigue funcionando y el widget vuelve al refresco
> best-effort cada 15–30 min. El acceso a Health Connect es de solo lectura:
> cubre pasos (`READ_STEPS`) y la lectura en segundo plano para el widget de
> pasos y, solo si el usuario toca «Conectar» en la pantalla Reloj y concede
> cada permiso, frecuencia cardíaca, sueño, pulso en reposo, entrenos y
> calorías (activas y totales); todo queda en el dispositivo.

---

## 4. Guion paso a paso del video de demostración (obligatorio)

> El video lo graba y sube el **owner** (por ejemplo, como video no listado de
> YouTube) y pega el enlace en la declaración de Play Console. Duración sugerida:
> 1–2 minutos, en un **teléfono Android real** con el build de F135 instalado,
> pantalla completa grabada, sin cortes ni montaje.

### Preparación (antes de grabar)

1. Teléfono Android real con el build de F135 instalado y Health Connect
   conectado con lectura de pasos concedida (la app ya sincronizó pasos una vez).
2. Permiso de notificaciones concedido (`POST_NOTIFICATIONS`).
3. Widget de pasos agregado a la pantalla de inicio.
4. En **Ajustes › Permisos**, la fila «Widget en vivo» debe estar **apagada**
   (estado por defecto «Apagado: el widget se actualiza cada 15–30 min.»).
5. Comprobar que el teléfono tiene sensor de pasos (la fila no muestra «Este
   teléfono no tiene sensor de pasos.»).

### Grabación (en orden, mostrando cada paso)

1. **Ajustes › Permisos**: abrir la app en Ajustes › Permisos y mostrar la fila
   «Widget en vivo» apagada, con el texto «Apagado: el widget se actualiza cada
   15–30 min.» y el botón «Activar».
2. **Activar**: tocar «Activar». Debe aparecer el diálogo del sistema para el
   permiso de actividad física (`ACTIVITY_RECOGNITION`); concederlo («Permitir» /
   «Mientras la app está en uso» según el sistema). Si el sistema pide permiso de
   notificaciones, concederlo también. Mostrar la fila ahora en «Activo: el widget
   se actualiza al momento.» y que la notificación fija **«Pasos de hoy»** (canal
   «Widget en vivo») aparece de inmediato, sin empezar a caminar.
3. **Ir a la pantalla de inicio** con el widget de pasos visible. Opcional: cerrar
   la app desde Recientes para demostrar que funciona con la app cerrada.
4. **Caminar y actualización en vivo**: empezar a caminar manteniendo el teléfono
   con la pantalla encendida. Mostrar que el widget sube los pasos cada ~1–2
   segundos y que la notificación «Pasos de hoy» se actualiza a la par con los
   pasos, el porcentaje de la meta y las calorías. Opcional: tocar la notificación
   para mostrar que abre la pantalla `/pasos` y volver a la pantalla de inicio.
5. **Desactivar**: volver a Ajustes › Permisos, tocar «Desactivar» y mostrar que la
   fila vuelve a «Apagado: el widget se actualiza cada 15–30 min.», que la
   notificación «Pasos de hoy» desaparece de inmediato y que el widget conserva el
   último total.

> Notas para la grabación: mantener la grabación continua y legible; que se vean
> el diálogo de permiso, la aparición de la notificación «Pasos de hoy» al activar,
> el widget y la notificación cambiando en vivo mientras se camina, y la
> desaparición de la notificación al desactivar. No hace falta enseñar datos
> personales ni otras pantallas de la app.

---

## 5. Checklist de envío (lo completa el owner)

- [ ] Subir el video del flujo (no listado) y copiar el enlace.
- [ ] Play Console → App content → declaración de servicio en primer plano:
      tipo `health`, caso de uso «step counter», pegar descripción (sección 1) e
      impacto (sección 2).
- [ ] Pegar la justificación de `ACTIVITY_RECOGNITION` (sección 3) donde Play la
      pida (App content / permisos de actividad física).
- [ ] Confirmar en Data Safety que Health and fitness sigue en **No** (procesamiento
      local) — ver `docs/play/PLAY-STORE-DATA-SAFETY.md`.
- [ ] Antes de subir el AAB, re-verificar el manifest fusionado con
      `:app:processDebugMainManifest` (sección 0 y `docs/play/PLAY-STORE-DATA-SAFETY.md` 5.2).
- [ ] Aprobar y publicar la actualización de la política de privacidad (propuesta
      de 135.6, pendiente de copy).
