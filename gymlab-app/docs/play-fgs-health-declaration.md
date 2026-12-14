# Play Console — Declaración de servicio en primer plano (`health`)

> **Borrador listo para pegar (F135.6).** El envío en Play Console lo hace el
> **owner**: el agente no accede a Play Console ni sube el formulario ni el video.
>
> App: **GymLab** (`com.gymlab.app`). Build: próximo release con F135 (widget en
> vivo). Ver también `docs/PLAY-STORE-DATA-SAFETY.md` (secciones 3.2.1, 3.5, 5.2 y 6).
> Documento de trabajo; no es asesoramiento legal.

---

## 0. Datos de la declaración

| Campo | Valor |
|---|---|
| Tipo de servicio en primer plano | `health` (`android:foregroundServiceType="health"`) |
| Caso de uso Play | Contador de pasos (**step counter**) |
| Servicio | `LiveStepsService` (`android/app/src/main/java/com/gymlab/app/LiveStepsService.kt`) |
| Permisos | `FOREGROUND_SERVICE_HEALTH`, `ACTIVITY_RECOGNITION` (`android.permission.ACTIVITY_RECOGNITION` y `com.google.android.gms.permission.ACTIVITY_RECOGNITION`) |
| Dependencia nueva | `com.google.android.gms:play-services-location:21.4.0` (`android/app/build.gradle:92`), API de transiciones de actividad; no agrega permisos fusionados extra (verificado) |
| Opt-in | Solo desde **Ajustes › Permisos › «Widget en vivo»**; apagado por defecto |
| Duración | Corre solo mientras el usuario camina; se apaga con la transición a quieto (Play services Activity Recognition Transition API) |
| Notificación | Título «Pasos de hoy» (EN: «Today's steps»); texto «6.240 pasos · 62 % de tu meta · 250 kcal»; canal «Widget en vivo» — «Aparece mientras caminas para actualizar el widget de pasos.» |
| Datos | Lecturas del sensor en el dispositivo (`SharedPreferences` `gymlab_live_steps` y `gymlab_live_steps_samples`); no se transmiten ni se comparten |
| Verificación del manifest | `.\android\gradlew.bat -p .\android :app:processDebugMainManifest` → `android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml` |

---

## 1. Descripción de la funcionalidad (para pegar en Play Console)

### EN (texto principal para Play Console)

> GymLab is a local-first workout and fitness tracking app. The optional "Live
> widget" feature (off by default; the user turns it on in Settings › Permissions)
> keeps the app's home-screen steps widget and an ongoing notification updated
> while the user walks, without opening the app.
>
> When the user turns on "Live widget", the app requests the physical activity
> permission and subscribes to Google Play services activity transitions. When the
> device reports that the user has started walking or running, the app starts a
> `health`-type foreground service (`LiveStepsService`). The service reads the
> phone's step counter and step detector sensors on the device, updates the steps
> widget every 1–2 seconds while the screen is on, and shows an ongoing
> notification with the day's steps, goal percentage and estimated calories
> ("Today's steps"). Tapping the notification opens the app's steps screen. When
> the device reports that the user is still, the service and its notification stop
> automatically. The widget's number always converges to the user's Health Connect
> step total for the day, which GymLab already reads with `READ_STEPS`; the sensor
> only anticipates steps that Health Connect has not recorded yet.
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
> notificación fija actualizados mientras el usuario camina, sin abrir la app.
>
> Al activar «Widget en vivo», la app pide el permiso de actividad física y se
> suscribe a las transiciones de actividad de Google Play services. Cuando el
> dispositivo informa que el usuario empezó a caminar o correr, la app inicia un
> servicio en primer plano de tipo `health` (`LiveStepsService`). El servicio lee
> el contador y el detector de pasos del teléfono en el dispositivo, actualiza el
> widget cada 1–2 s mientras la pantalla está encendida y muestra una notificación
> fija con los pasos del día, el porcentaje de la meta y las calorías estimadas
> («Pasos de hoy»). Tocar la notificación abre la pantalla de pasos. Cuando el
> dispositivo informa que el usuario está quieto, el servicio y su notificación se
> detienen solos. El número del widget siempre converge al total de pasos del día
> de Health Connect, que GymLab ya lee con `READ_STEPS`; el sensor solo adelanta
> pasos que Health Connect todavía no anotó.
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

> The foreground service only serves the optional live step-counter widget.
> If Android defers or interrupts the service (for example, background-start
> restrictions, battery optimization, a reboot, or the user dismissing the
> notification), the widget stops updating in real time and the "Today's steps"
> notification disappears while the user walks. No data is lost: steps recorded
> by Health Connect are still merged into the daily total without double
> counting, the user can open the app at any time to see their steps, and the
> existing best-effort background refresh (every 15–30 minutes) resumes. The app
> keeps working normally for all other features, and if the user turns the
> "Live widget" off, the service stops immediately and the permission is no
> longer used.

### ES (referencia)

> El servicio en primer plano solo sirve al widget opcional de podómetro en vivo.
> Si Android lo difiere o lo interrumpe (por ejemplo, restricciones de arranque en
> segundo plano, optimización de batería, un reinicio o que el usuario descarte la
> notificación), el widget deja de actualizarse en tiempo real y la notificación
> «Pasos de hoy» desaparece mientras el usuario camina. No se pierden datos: los
> pasos que registra Health Connect se integran igual al total del día sin doble
> conteo, el usuario puede abrir la app cuando quiera para ver sus pasos y el
> refresco best-effort existente (cada 15–30 min) se reanuda. El resto de las
> funciones sigue funcionando normalmente y, si el usuario apaga «Widget en vivo»,
> el servicio se detiene de inmediato y el permiso deja de usarse.

---

## 3. Justificación de `ACTIVITY_RECOGNITION`

### EN (para pegar)

> GymLab uses the physical activity permission (`ACTIVITY_RECOGNITION`) only for
> the optional "Live widget" feature, which is off by default and enabled by the
> user in Settings › Permissions. With this permission, the app reads the device's
> step counter/step detector sensors and subscribes to Google Play services
> activity transitions (walking/running/still) so that it can start and stop a
> `health`-type foreground service only while the user is walking. The service
> updates the steps widget and shows the ongoing "Today's steps" notification.
> All sensor readings stay on the device in local SharedPreferences; nothing is
> transmitted or shared with third parties, and the data is not used for
> advertising or profiling. If the permission is denied or revoked, the app keeps
> working and the widget falls back to its best-effort 15–30 minute refresh.
> Health Connect access remains limited to reading steps (`READ_STEPS`) and
> background read access for the widget.

### ES (referencia)

> GymLab usa el permiso de actividad física (`ACTIVITY_RECOGNITION`) solo para la
> función opcional «Widget en vivo», apagada por defecto y activada por el usuario
> en Ajustes › Permisos. Con este permiso, la app lee el contador y el detector de
> pasos del dispositivo y se suscribe a las transiciones de actividad de Google
> Play services (caminar/correr/quieto) para arrancar y detener un servicio en
> primer plano de tipo `health` solo mientras el usuario camina. El servicio
> actualiza el widget de pasos y muestra la notificación fija «Pasos de hoy».
> Todas las lecturas del sensor quedan en el dispositivo en SharedPreferences
> locales; no se transmiten ni se comparten con terceros, y no se usan para
> publicidad ni para crear perfiles. Si el permiso se niega o se revoca, la app
> sigue funcionando y el widget vuelve al refresco best-effort cada 15–30 min. El
> acceso a Health Connect sigue limitado a leer pasos (`READ_STEPS`) y a la
> lectura en segundo plano para el widget.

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
   notificaciones, concederlo también. Mostrar la fila ahora en «Activo: mientras
   caminas, el widget se actualiza al momento.».
3. **Ir a la pantalla de inicio** con el widget de pasos visible. Opcional: cerrar
   la app desde Recientes para demostrar que funciona con la app cerrada.
4. **Caminar**: empezar a caminar (en la mano o en cinta) manteniendo el teléfono.
   Tras unos segundos, por la transición a caminar, aparece la notificación fija
   **«Pasos de hoy»** con el texto «N pasos · M % de tu meta · K kcal» y el canal
   «Widget en vivo».
5. **Widget en vivo**: con la pantalla encendida y sin abrir la app, mostrar que el
   widget sube los pasos cada ~1–2 segundos mientras se sigue caminando y que la
   notificación se actualiza a la par.
6. **Abrir desde la notificación**: tocar la notificación «Pasos de hoy» y mostrar
   que abre la pantalla `/pasos` de GymLab.
7. **Detener al quedarse quieto**: volver a la pantalla de inicio, dejar de caminar
   y quedarse quieto unos segundos. Mostrar que la notificación «Pasos de hoy»
   desaparece y el servicio se detiene solo; el widget conserva el último total.
8. **Cierre opcional**: volver a Ajustes › Permisos, tocar «Desactivar» y mostrar
   que la fila vuelve a «Apagado: el widget se actualiza cada 15–30 min.» (el
   servicio ya no corre). También se puede mostrar que al revocar el permiso de
   actividad física en los ajustes del sistema la app sigue funcionando.

> Notas para la grabación: mantener la grabación continua y legible; que se vean
> el diálogo de permiso, la notificación «Pasos de hoy» y el widget cambiando en
> vivo. No hace falta enseñar datos personales ni otras pantallas de la app.

---

## 5. Checklist de envío (lo completa el owner)

- [ ] Subir el video del flujo (no listado) y copiar el enlace.
- [ ] Play Console → App content → declaración de servicio en primer plano:
      tipo `health`, caso de uso «step counter», pegar descripción (sección 1) e
      impacto (sección 2).
- [ ] Pegar la justificación de `ACTIVITY_RECOGNITION` (sección 3) donde Play la
      pida (App content / permisos de actividad física).
- [ ] Confirmar en Data Safety que Health and fitness sigue en **No** (procesamiento
      local) — ver `docs/PLAY-STORE-DATA-SAFETY.md`.
- [ ] Antes de subir el AAB, re-verificar el manifest fusionado con
      `:app:processDebugMainManifest` (sección 0 y `docs/PLAY-STORE-DATA-SAFETY.md` 5.2).
- [ ] Aprobar y publicar la actualización de la política de privacidad (propuesta
      de 135.6, pendiente de copy).
