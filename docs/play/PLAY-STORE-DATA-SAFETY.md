# Play Store — Data Safety y declaraciones de salud

> Documento de trabajo para completar **Play Console → App content**.
> No es asesoramiento legal. Las respuestas deben reflejar el build que se publica,
> no una versión futura.
>
> Build de referencia: **1.0.0 (versionCode 1)** + F135 (widget en vivo) + F161 (wearables por Health Connect y pulso en vivo por Bluetooth), Android, AAB y APK release firmados.
> Última revisión: **2026-12-25** (F161 T8b: pulso en vivo por Bluetooth; sin permiso de ubicación).
>
> **Antes de publicar este build, el owner debe enviar la declaración actualizada (Data safety + Health Connect) en Play Console y desplegar la política de privacidad pública actualizada (`https://gymlab.dev/privacidad`).** Sin eso, la declaración publicada no reflejaría los datos de salud del reloj. Ver 7.4, 7.8 y 10.

---

## 1. Resumen ejecutivo

GymLab es **local-first**: no tiene backend, no tiene cuenta y no envía a servidores
propios los entrenamientos, el peso, las medidas, las fotos ni los datos de salud.
La única salida de datos es la **telemetría opcional** (Sentry + PostHog), que está
**apagada por defecto** y solo se activa si el usuario la prende en Ajustes.

Para el formulario de Data Safety, la consecuencia práctica es:

| Pregunta | Respuesta |
|---|---|
| ¿La app recopila o comparte datos? | **Sí**, solo telemetría opcional |
| ¿Todos los datos se cifran en tránsito? | **Sí** (HTTPS a Sentry y PostHog) |
| ¿Hay mecanismo de borrado? | **Sí** (reset de fábrica, desinstalación y correo) |
| ¿Se comparten datos con terceros? | **No** (Sentry/PostHog como encargados, con DPA) |
| ¿Hay anuncios? | **No** en este build |
| ¿Hay compras integradas? | **No** en este build |
| ¿Se accede a salud? | **Sí**, de forma local: pasos (Health Connect y, si se activa el «Widget en vivo», sensor de pasos del teléfono) y, en Android, datos del reloj leídos de Health Connect (frecuencia cardíaca, sueño, pulso en reposo, entrenos y calorías) |
| ¿Se usan datos de salud para publicidad, perfiles o recomendaciones? | **No** |
| ¿Se accede a actividad física? | **Sí**, permiso `android.permission.ACTIVITY_RECOGNITION` opcional (apagado por defecto) para el podómetro en vivo (local) |
| ¿Se accede a ubicación? | **No** (ni GPS ni permiso de ubicación para Bluetooth; ver bloqueante de GPS más abajo) |
| ¿Se accede a Bluetooth? | **Sí**, solo para conectar con el dispositivo de pulso en vivo que el usuario vincula; sin permiso de ubicación ni `BLUETOOTH_SCAN` |

**No seleccionar** en Data Safety: Health and fitness, Personal info, Photos, Files
and docs, Financial info, Messages, Contacts, Calendar, Audio, Web browsing, Precise
location. Esos datos existen en el dispositivo, pero no se transmiten fuera de él.
Play define “collect” como **transmitir datos fuera del dispositivo**; el
procesamiento local no se declara como recolección. El podómetro en vivo de F135
(`ACTIVITY_RECOGNITION` + `LiveStepsService`) entra en este mismo caso: lee el
sensor de pasos en el dispositivo y no transmite nada. Los datos del reloj de F161
(pulso, sueño, pulso en reposo, entrenos y calorías) caen en el mismo caso: se leen
de Health Connect solo tras «Conectar» y permiso por tipo, se guardan en IndexedDB y
en las copias que exporte el usuario, y no salen del dispositivo.

Los tres bloqueantes de configuración ya están corregidos y verificados: permisos de
Health Connect, Auto Backup y almacenamiento de IP en PostHog/Sentry. Quedan **dos
bloqueantes** para este build: enviar la declaración actualizada de Data safety y
Health Connect en Play Console (lo hace el owner) y desplegar la política pública
actualizada. Están detallados en 7.4, 7.8 y 10.

---

## 2. Definiciones de Play que aplican

- **Collect**: transmitir datos desde la app fuera del dispositivo. Incluye SDKs y
  librerías. El acceso o procesamiento **solo local** no se declara como recolección.
- **Shared**: transferir datos de usuario a un tercero. Los **service providers**
  (encargados que procesan en nombre del desarrollador) no cuentan como sharing.
- **Optional**: el usuario puede optar por dar el dato o por apagarlo. La telemetría
  es opcional porque el toggle existe para todos los usuarios.
- **Global**: el formulario describe la suma de versiones publicadas. Si una versión
  puede enviar telemetría, se declara aunque esté apagada por defecto.
- **Lectura local de Health Connect**: leer datos de salud en el dispositivo no es
  «collect»; se declara en la declaración de Health Connect y en la política, no en
  la tabla de recolección de Data Safety.
- **Permisos de Health Connect por tipo**: el usuario concede o revoca cada tipo por
  separado; la app admite permisos parciales y, al revocar uno, deja de hacer nuevas
  lecturas de ese dato sin borrar lo ya guardado.

---

## 3. Qué hace el build (evidencia)

### 3.1 Datos locales (no salen del dispositivo)

| Dato | Dónde vive | Sale del dispositivo |
|---|---|---|
| Entrenamientos, series, reps, pesos, PRs | IndexedDB (Dexie) | No |
| Peso corporal, medidas, pliegues, composición | IndexedDB | No |
| Nutrición, calorías, pasos, rachas, logros | IndexedDB | No |
| Datos del reloj: frecuencia cardíaca, sueño, pulso en reposo, entrenos y calorías | IndexedDB (`wearableDays`, `wearableSessions`, `workoutHeartRates`) | No (solo en la copia JSON que exporte el usuario) |
| Pulso en vivo: captura temporal del entreno activo y resumen al terminar | `localStorage` (`gymlab.liveHeartRateCapture`) y `workoutHeartRates` (`source: 'live:bluetooth'`, `coveredMinutes`) | No |
| Fotos de progreso | IndexedDB; galería solo si el usuario toca “Guardar” | No por la app |
| Diario, notas, benchmark, ajustes | IndexedDB / localStorage | No |
| Lecturas del sensor de pasos en vivo (podómetro F135) | SharedPreferences (`gymlab_live_steps`, `gymlab_live_steps_samples`) | No |
| Backup JSON/CSV | Archivo/share que elige el usuario (incluye las tablas de wearables) | Solo por acción del usuario |

Evidencia: `src/data/repositories/dexie/db.ts` (33 tablas de usuario; v27 suma las
tres de wearables), `src/data/maintenance/reset.ts` (wipe de todas las tablas reales
de Dexie, incluidas `wearableDays`, `wearableSessions` y `workoutHeartRates`),
`src/domain/tableRegistry.ts` (las tres tablas tienen `backup: true` y `sync: null`,
así que entran en la copia y quedan fuera de la sincronización con Supabase),
`src/lib/saveToGallery.ts` (guardado en galería por acción del usuario),
`android/app/src/main/java/com/gymlab/app/LiveSteps.kt` y `LiveStepsSamples.kt`
(preferencias locales del podómetro).

### 3.2 Health Connect: pasos y datos del reloj (solo lectura)

En Health Connect la app pide **ocho permisos de lectura** (ninguno de escritura):

| Permiso | Uso | Cuándo se pide |
|---|---|---|
| `health.READ_STEPS` | Pasos diarios, rachas, logros y widget | Flujo de pasos / widget |
| `health.READ_HEART_RATE` | Pulso de las sesiones (medio, máximo y curva) | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_SLEEP` | Sueño de la noche | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_RESTING_HEART_RATE` | Pulso en reposo del día | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_EXERCISE` | Entrenos del reloj (asociados o solo del reloj) | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_ACTIVE_CALORIES_BURNED` | Calorías del entreno del reloj (dato activo) | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_TOTAL_CALORIES_BURNED` | Calorías del entreno del reloj (dato total) | Al tocar «Conectar» en la pantalla Reloj |
| `health.READ_HEALTH_DATA_IN_BACKGROUND` | Widget de pasos con la app cerrada | Widget de pasos |

Evidencia y comportamiento:

- **Pasos**: `src/data/healthBridge.ts` (`permissions: ['READ_STEPS']`, `queryAggregated` con `dataType: 'steps'`) y `android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt` (lectura en segundo plano para el widget).
- **Reloj (F161, S4/S7/S9)**: `android/app/src/main/AndroidManifest.xml` declara los seis permisos de datos del reloj; `android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt`, `HealthWearableReader.kt` y `WearableReading.kt` solo leen (`readRecords`); no hay `insertRecords`, `updateRecords` ni `deleteRecords`. Cualquier app que escriba en Health Connect sirve: ninguna lógica depende de marca ni de paquete (`S9`).
- **Consentimiento**: `src/data/wearableService.ts` (`connect`) solo pide permisos cuando el usuario toca «Conectar» en la pantalla Reloj; el diálogo del sistema permite conceder cada tipo por separado. Los permisos parciales se admiten y un dato ausente es un estado explícito, nunca 0. Revocar un permiso detiene las nuevas lecturas de ese tipo y conserva lo ya guardado (`src/data/wearableSync.ts`).
- **Alcance y almacenamiento**: primera lectura de hasta 30 días atrás y relectura incremental de los últimos 3 días (`src/domain/wearables.ts`: `FIRST_SYNC_DAYS = 30`, `REREAD_DAYS = 3`). Se guarda solo en el dispositivo (IndexedDB: tres tablas de la v27) y en las copias de seguridad que el usuario exporta; queda fuera de la sincronización en la nube prevista (`src/domain/tableRegistry.ts`, `sync: null`).
- **Finalidad (S4, S7)**: mostrar el pulso de las sesiones, el sueño, el pulso en reposo y los entrenos del reloj. No se usa para publicidad, creación de perfiles ni recomendaciones; la puntuación de recuperación no cambia. Los entrenos solo del reloj no cuentan para racha, logros ni historial (S6).
- **Telemetría**: ningún evento incluye estos valores; no hay llamadas de track/log en `src/data/wearable*.ts`, `src/data/repositories/dexie/wearableRepo.ts` ni `src/domain/wearables.ts`.
- **Plataforma**: solo Android por ahora; Apple Watch está pendiente (`src/data/wearableBridge.ts` usa un puente nulo fuera de Android).
- **Política in-app**: `src/i18n/locales/{es,en}/features.ts` (secciones `salud` y `permisos` de privacidad y términos) actualizada en F161 T6 (2026-12-24).

**Resuelto (fuente):** el manifest del plugin `capacitor-health` declara 13 permisos de lectura (`node_modules/capacitor-health/android/src/main/AndroidManifest.xml`); `android/app/src/main/AndroidManifest.xml` elimina con `tools:node="remove"` los **8** que no se usan (`READ_DISTANCE`, `READ_FLOORS_CLIMBED`, `READ_EXERCISE_ROUTE`, `READ_WEIGHT`, `READ_HEIGHT`, `READ_BODY_FAT`, `READ_LEAN_BODY_MASS`, `READ_NUTRITION`) y declara los seis permisos de datos del reloj. La unión del manifest propio con `capacitor-health` da exactamente los 8 permisos de Health Connect de la tabla anterior (incluido el de segundo plano, declarado por la app). F135 suma aparte `android.permission.ACTIVITY_RECOGNITION` y `FOREGROUND_SERVICE_HEALTH` (más el servicio `LiveStepsService` tipo `health`). El manifest fusionado y `dumpsys package` deben re-verificarse en T7 antes de publicar (ver 5.2 y 7.1). Ver 3.2.1.

### 3.2.1 Podómetro en vivo (F135): actividad física solo en el dispositivo

Además de Health Connect, el «Widget en vivo» (F135) lee el sensor de pasos del
teléfono (`TYPE_STEP_COUNTER` y `TYPE_STEP_DETECTOR`) con el permiso
`android.permission.ACTIVITY_RECOGNITION`:

- **Opt-in, apagado por defecto**: solo se activa desde **Ajustes › Permisos ›
  «Widget en vivo»**; al activarlo la app pide el permiso de actividad física del
  sistema. Mientras está activado el servicio corre de forma continua; desactivarlo
  lo detiene y vuelve al refresco best-effort de 15–30 min.
- **Servicio en primer plano siempre encendido**: `LiveStepsService` (tipo `health`)
  corre continuamente mientras «Widget en vivo» está activado, con su notificación
  fija «Pasos de hoy» (`6.240 pasos · 62 % de tu meta · 250 kcal`, canal «Widget en
  vivo»); tocarla abre `/pasos`. No usa transiciones de actividad ni servicios de
  Play: lee el contador y el detector de pasos del teléfono en el dispositivo, con
  la pantalla encendida actualiza el widget cada 1–2 s y con la pantalla apagada no
  dibuja. Sobrevive a reinicios del teléfono y actualizaciones de la app; se detiene
  al desactivarlo o con el reset de fábrica.
- **Dónde vive**: `SharedPreferences` locales (`gymlab_live_steps` para el interruptor
  y el idioma; `gymlab_live_steps_samples` para las lecturas `(hora, contador)` del
  día). Los pasos del sensor nunca se guardan en Dexie: el total converge al de
  Health Connect y `/pasos` no cambia.
- **Sale del dispositivo**: **No**. No se transmite ni se comparte con terceros, no
  se usa para publicidad ni para crear perfiles. Es actividad física procesada solo
  en el dispositivo; Data Safety no lo declara como recolección.
- **Permisos y dependencias**: `android.permission.ACTIVITY_RECOGNITION`,
  `FOREGROUND_SERVICE_HEALTH` y el `<service android:foregroundServiceType="health">`
  en `android/app/src/main/AndroidManifest.xml`. El servicio no depende de Play
  services ni de `play-services-location`: sin API de transiciones de actividad y
  sin permiso `com.google.android.gms.permission.ACTIVITY_RECOGNITION`. Ver 3.5 y 5.2.
- **Evidencia**: `android/app/src/main/java/com/gymlab/app/LiveStepsService.kt`,
  `LiveSteps.kt`, `LiveStepsSamples.kt`, `LiveStepsTotal.kt`.
- **Play Console**: declaración del servicio en primer plano tipo `health` con uso
  «step counter» y video del flujo; borrador listo para pegar en
  `docs/play/play-fgs-health-declaration.md` (lo envía el owner).

### 3.3 Telemetría opcional

- **Default OFF**: `src/domain/settings.ts:93` (`telemetry: false`).
- **Gate**: `src/domain/telemetry.ts:17-18`; solo se enciende con build de producción,
  claves configuradas y consentimiento.
- **PostHog**: `src/lib/telemetry.ts:88-100`.
  - Host `https://eu.i.posthog.com` (UE).
  - `disable_session_recording: true`, `autocapture: false`,
    `capture_performance: false`.
  - `before_send` borra `text`, `innerText`, `value`, `href`, `name`, `$el_text` y
    todo `attr__*`.
  - Eventos: `screen_view {path}`, `workout_started`, `workout_completed`
    (`durationMin`, `exerciseCount`, `prCount`), `weight_logged`, `measurement_logged`,
    `photo_added`, `data_exported`, `data_imported`, `onboarding_completed`,
    `settings_changed {key}`, `steps_synced`, etc. No se envían textos, pesos ni
    contenido de las pantallas.
- **Sentry**: `src/lib/telemetry.ts:102-113` (WebView) y `android/app/src/main/java/com/gymlab/app/NativeTelemetry.java` (contenedor nativo).
  - `tracesSampleRate: 0`, `replaysSessionSampleRate: 0`,
    `replaysOnErrorSampleRate: 0`.
  - Solo errores/excepciones y contexto técnico del dispositivo. El SDK nativo
    (`io.sentry:sentry-android`) reporta crashes de Kotlin/Java, ANR y fallos del
    NDK del mismo contenedor, con el mismo DSN y proyecto.
  - Proyecto `gymlab-app` (org `yvesdefaria`, DE) con **Prevent Storing of IP
    Addresses** ON.
- **Ajustes del proyecto PostHog (316300)**: `anonymize_ips: true`,
  `autocapture_opt_out: true`, `autocapture_exceptions_opt_in: false`,
  `session_recording_opt_in: false`, `capture_performance_opt_in: false`,
  `capture_console_log_opt_in: false`, `surveys_opt_in: false`,
  `heatmaps_opt_in: false` **en el proyecto**, pero el código lo anula con
  `enable_heatmaps: true` (F159, 2026-12-11): se envían **coordenadas de toques**
  (`$$heatmap`: x/y, tipo de clic y URL sin query) con `autocapture` apagado, así
  que no se identifica el elemento tocado ni se graba la pantalla. Declarar el
  heatmap dentro de **App interactions** (F126) antes del próximo release. No se
  envía `$web_vitals`; no aplica Diagnostics.
- **Datos del reloj (F161)**: fuera de la telemetría. No hay ninguna llamada de
  track/log en `src/data/wearable*.ts`, `src/data/repositories/dexie/wearableRepo.ts`,
  `src/domain/wearables.ts` ni en la UI de wearables; los eventos de PostHog/Sentry
  no incluyen pulso, sueño, pulso en reposo, entrenos ni calorías.
- **Consentimiento**: `src/components/settings/TelemetrySection.tsx` y
  `src/hooks/useTelemetryConsent.ts`; el toggle se aplica al arrancar
  (`src/components/layout/AppShell.tsx:51-58`). En Android el mismo gate
  (producción + claves + consentimiento) se persiste en SharedPreferences vía el
  plugin local `GymLabSettings`; sin ese flag el SDK nativo no inicializa.

### 3.4 Red externa que no es telemetría

- **Avatares preset**: `src/components/profile/AvatarPicker.tsx` usa 12 JPEG locales
  en `public/avatars/avatar-01.jpg`..`avatar-12.jpg`. No hay requests a terceros.
- **Catálogo**: `src/data/catalogLoader.ts` carga un JSON local de la app; no es una
  API externa.
- **Papers**: los `sourceUrl` son enlaces que el usuario abre; no se consultan solos.
- **No hay** backend, auth, sync, push ni llamadas a APIs de GymLab.

### 3.5 Permisos del APK fusionado

| Permiso | Para qué | Dato de usuario |
|---|---|---|
| `health.READ_STEPS` | Pasos | Salud (local) |
| `health.READ_HEART_RATE` | Pulso de las sesiones (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_SLEEP` | Sueño de la noche (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_RESTING_HEART_RATE` | Pulso en reposo del día (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_EXERCISE` | Entrenos del reloj (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_ACTIVE_CALORIES_BURNED` | Calorías del entreno del reloj (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_TOTAL_CALORIES_BURNED` | Calorías del entreno del reloj (solo tras «Conectar» y permiso) | Salud (local) |
| `health.READ_HEALTH_DATA_IN_BACKGROUND` | Widget de pasos | Salud (local) |
| `ACTIVITY_RECOGNITION` (`android.permission`) | Podómetro en vivo: sensor de pasos (solo con opt-in) | Actividad física (local) |
| `FOREGROUND_SERVICE_HEALTH` | Servicio en primer plano tipo `health` (`LiveStepsService`) mientras «Widget en vivo» está activado | No |
| `INTERNET`, `ACCESS_NETWORK_STATE` | Assets, telemetría | IP en las salidas |
| `POST_NOTIFICATIONS` | Descanso, recordatorios y notificación «Pasos de hoy» | No |
| `SCHEDULE_EXACT_ALARM` | Timers/recordatorios exactos | No |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `FOREGROUND_SERVICE` | Widget/worker y arranque del servicio en vivo tras reinicio o actualización | No |
| `BLUETOOTH_CONNECT` (Android 12+) y `BLUETOOTH` (`maxSdkVersion=30`) | Pulso en vivo: conectar con el dispositivo Bluetooth que el usuario vincula; sin permiso de ubicación ni `BLUETOOTH_SCAN` | Salud local (pulso) |
| `VIBRATE` | Feedback | No |

> Verificado el 2026-10-29 para F135: el manifest fusionado tenía `READ_STEPS` +
> `READ_HEALTH_DATA_IN_BACKGROUND`, `ACTIVITY_RECOGNITION` y
> `FOREGROUND_SERVICE_HEALTH`, y eliminaba los 12 permisos de Health Connect que no
> usaba. F161 suma los seis permisos de datos del reloj y deja la lista de eliminados
> en **8**; el manifest fuente está actualizado, pero el fusionado y `dumpsys package`
> deben re-verificarse en T7 antes de publicar. El servicio no usa Play services ni
> `play-services-location` (sin API de transiciones de actividad). El detalle y cómo
> re-verificar están en 5.2.

**No hay** `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `BLUETOOTH_SCAN`,
`CAMERA`, `RECORD_AUDIO`, contactos, calendario ni SMS. Sin permiso de ubicación
para el pulso en vivo (el buscador del sistema en Android 8 a 11 puede pedir la
ubicación del sistema activada, pero la app no solicita ni usa ese permiso).

---

## 4. Data Safety — respuestas exactas

### 4.1 Data collection and security

1. **Does your app collect or share any of the required user data types?**
   → **Yes**.
2. **Is all of the user data collected by your app encrypted in transit?**
   → **Yes**. PostHog y Sentry usan HTTPS; el resto no sale.
3. **Do you provide a way for users to request that their data is deleted?**
   → **Yes**:
   - Ajustes → Zona de peligro → Reset de fábrica: borra las 33 tablas reales de
     Dexie (incluidas `wearableDays`, `wearableSessions` y `workoutHeartRates`),
     localStorage/sessionStorage, notificaciones y también, en el dispositivo, las
     lecturas del sensor de pasos en vivo (`gymlab_live_steps_samples`), las
     preferencias `gymlab_live_steps`, el total en vivo del widget y las copias
     previas (`src/data/maintenance/reset.ts`).
   - Desinstalar la app o limpiar sus datos desde Android.
   - Correo `gymlab@gymlab.dev` para datos de telemetría ya enviados.

### 4.2 Data types — selección

| Categoría Play | Tipo | ¿Seleccionar? | Motivo |
|---|---|---|---|
| App activity | **App interactions** | **Sí** | PostHog: pantallas, acciones y **mapa de calor de toques** (coordenadas x/y, sin texto ni elemento tocado), solo con telemetría |
| App info and performance | **Crash logs** | **Sí** | Sentry: errores del WebView y crashes/ANR del contenedor nativo, solo con telemetría |
| Device or other IDs | **Device or other IDs** | **Sí** | PostHog distinct ID / contexto técnico; solo con telemetría |
| Location | Approximate location | **No** (PostHog `anonymize_ips: true`; Sentry *Prevent Storing of IP Addresses* ON) | Ninguno de los dos almacena IP |
| Location | Precise location | **No** | No hay permiso de ubicación |
| Health and fitness | Health info / Fitness info | **No** | Pasos y, en Android, datos del reloj leídos de Health Connect (pulso, sueño, pulso en reposo, entrenos y calorías) más el sensor del teléfono del widget en vivo: todo local y nunca se transmite (ver secciones 3.2 y 5) |
| Personal info | Name, email, user IDs, etc. | **No** | Solo local; no hay cuenta |
| Photos and videos | Photos | **No** | Solo local; galería por acción del usuario |
| Files and docs | Files and docs | **No** | Backup por acción del usuario |
| Financial info | Cualquiera | **No** | Sin anuncios ni compras en este build |
| Messages, contacts, calendar, audio, web browsing | Cualquiera | **No** | No se accede |

> **Tipos de salud que la app lee en el dispositivo (no «Collected»):** pasos,
> frecuencia cardíaca, sueño, pulso en reposo, entrenos, calorías activas y calorías
> totales. Play define «collect» como transmitir datos fuera del dispositivo; estos
> datos se leen de Health Connect o de los sensores del teléfono y se guardan solo en
> el dispositivo y en las copias que el usuario exporte. La justificación por tipo
> para la declaración de Health Connect está en 5.1; en Data Safety, **Health and
> fitness sigue en No**.
>
> PostHog tiene `capture_performance: false` y `capture_performance_opt_in: false`;
> no se declara **Diagnostics**. Solo quedan App interactions + Crash logs + Device IDs.

### 4.3 Data usage and handling (para cada tipo seleccionado)

Para **App interactions**, **Crash logs** y **Device or other IDs**:

| Pregunta | Respuesta |
|---|---|
| ¿Se recopila, se comparte o ambos? | **Collected** |
| ¿Se procesa efímeramente? | **No** |
| ¿Es obligatorio o el usuario puede elegir? | **Optional** (toggle de telemetría) |
| ¿Para qué? | **Analytics** |
| ¿Se comparte? | **No** (Sentry/PostHog son service providers) |
| ¿Cifrado en tránsito? | **Sí** |
| ¿Borrado? | **Sí** (ver 4.1) |

PostHog y Sentry descartan la IP; no se declara **Approximate location**.

### 4.4 Store listing preview esperado

- “Data may be collected: App activity, App info and performance, Device or other IDs.”
- “Data is optional and encrypted in transit.”
- “You can request data deletion.”
- “No health, fitness, photo or personal data is collected by the developer.”

---

## 5. Health Connect — declaración de salud

### 5.1 Qué declarar

| Pregunta | Respuesta |
|---|---|
| ¿La app usa Health Connect? | **Sí** |
| Tipos de dato | **Steps, Heart rate, Sleep, Resting heart rate, Exercise, Active calories burned, Total calories burned** (solo lectura) |
| Permisos | Ocho de lectura: los siete tipos anteriores + `READ_HEALTH_DATA_IN_BACKGROUND` (widget de pasos) |
| Lectura en segundo plano | **Sí**, para el widget de pasos (los wearables se leen con la app abierta tras «Conectar» en la pantalla Reloj) |
| ¿Escribe datos? | **No** |
| ¿Se transmiten fuera del dispositivo? | **No** |
| ¿Se guardan en la nube o se sincronizan? | **No**: solo IndexedDB del dispositivo y las copias de seguridad que el usuario exporta; fuera de la sincronización prevista |
| ¿Se comparten con terceros? | **No** |
| ¿Se usan para publicidad, perfiles o recomendaciones? | **No** |
| ¿Se venden? | **No** |
| Finalidad | Mostrar pasos, rachas, logros y widget (en vivo con el sensor del teléfono si se activa); en Android, mostrar el pulso de las sesiones, el sueño, el pulso en reposo y los entrenos del reloj (solo tras «Conectar» y permiso por tipo) |
| Revocación | Health Connect → Permisos (pasos y cada tipo del reloj); Ajustes del sistema → Actividad física (widget en vivo). Revocar detiene las nuevas lecturas de ese tipo y conserva lo ya guardado; la app sigue funcionando sin esos datos |
| Borrado | Reset de fábrica (también borra las tablas de wearables, las lecturas del sensor en vivo, el total en vivo del widget y las copias previas), desinstalación o limpiar datos |
| Política de privacidad | URL pública (ver 7.4); la versión F161 debe desplegarse antes de publicar |

**Justificación por tipo (borrador para la declaración de Health Connect):**

| Tipo de dato | Permiso | Uso y justificación | ¿Sale del dispositivo? |
|---|---|---|---|
| Pasos | `READ_STEPS` | Contar los pasos diarios para mostrar pasos, rachas, logros y el widget de pasos | No |
| Frecuencia cardíaca | `READ_HEART_RATE` | Calcular y mostrar el pulso medio, máximo y la curva durante las sesiones de entrenamiento (S4) | No |
| Sueño | `READ_SLEEP` | Mostrar la duración del sueño de la noche en la pantalla Reloj (S4, S7) | No |
| Pulso en reposo | `READ_RESTING_HEART_RATE` | Mostrar el pulso en reposo del día en la pantalla Reloj (S4, S7); no se estima si la app no lo escribe | No |
| Entrenos | `READ_EXERCISE` | Mostrar los entrenos del reloj y asociarlos a las sesiones; los que no solapan se muestran solo en Wearables y no cuentan para racha, logros ni historial (S4, S6) | No |
| Calorías activas | `READ_ACTIVE_CALORIES_BURNED` | Mostrar las calorías del entreno del reloj, separadas de las estimadas por pasos | No |
| Calorías totales | `READ_TOTAL_CALORIES_BURNED` | Mostrar las calorías del entreno del reloj cuando es el dato disponible, separadas de las estimadas por pasos | No |
| Lectura en segundo plano | `READ_HEALTH_DATA_IN_BACKGROUND` | Actualizar el widget de pasos con la app cerrada (permiso de acceso, no un tipo de dato adicional) | No |

Los datos se leen solo tras tocar «Conectar» en la pantalla Reloj y conceder cada permiso; la primera lectura abarca hasta 30 días atrás y no se usan para publicidad, perfiles ni recomendaciones.

### 5.1.1 Pulso en vivo por Bluetooth (F161 T8b, no usa Health Connect)

- **Plugin y permiso**: `GymLabHeartRate` (`src/data/liveHeartRateBridge.ts`, `src/data/liveHeartRateService.ts`) usa `CompanionDeviceManager` en Android 8+ y solo pide `BLUETOOTH_CONNECT` (Android 12+) o `BLUETOOTH` con `maxSdkVersion=30`. **Sin permiso de ubicación** y sin `BLUETOOTH_SCAN`; `uses-feature` de Bluetooth/companion con `required=false`.
- **Uso**: exclusivamente para conectar con el reloj, la pulsera o la banda que el usuario vincula y leer el pulso (servicio 0x180D/0x2A37). No se guarda ni se expone la dirección MAC ni el nombre del dispositivo; la asociación vive en prefs privadas. Se conecta solo con GymLab en pantalla (entreno activo o prueba en Reloj) y se detiene al salir, terminar, descartar o pasar a segundo plano.
- **Datos**: la captura temporal del entreno activo se guarda en `localStorage` (`gymlab.liveHeartRateCapture`, cubos de 10 s, tope 12 h, volcado cada 30 s) y al terminar en `workoutHeartRates` con `source: 'live:bluetooth'` y `coveredMinutes`. Los valores no salen del dispositivo; no hay llamadas de telemetría con estos datos.
- **Borrado**: el reset de fábrica desvincula el dispositivo a través del puente y borra la captura; descartar o terminar el entreno también la limpia. Los documentos `docs/legal/privacidad.html` y la política in-app lo declaran.

### 5.2 Permisos eliminados (8 en el manifest fuente; falta re-verificar el fusionado)

El manifest de la app elimina con `tools:node="remove"` estos **8** permisos de
`capacitor-health` que **no usa**:

```
health.READ_DISTANCE
health.READ_FLOORS_CLIMBED
health.READ_EXERCISE_ROUTE
health.READ_WEIGHT
health.READ_HEIGHT
health.READ_BODY_FAT
health.READ_LEAN_BODY_MASS
health.READ_NUTRITION
```

Implementación en `android/app/src/main/AndroidManifest.xml`: cada uno tiene
`tools:node="remove"` y el manifest propio declara los seis permisos de datos del
reloj (`READ_HEART_RATE`, `READ_SLEEP`, `READ_RESTING_HEART_RATE`, `READ_EXERCISE`,
`READ_ACTIVE_CALORIES_BURNED`, `READ_TOTAL_CALORIES_BURNED`). La unión con
`capacitor-health` (que aporta `READ_STEPS` y cuatro de los seis anteriores) deja
exactamente **8 permisos de Health Connect**: los siete tipos de lectura +
`READ_HEALTH_DATA_IN_BACKGROUND`. F135 agrega aparte
`android.permission.ACTIVITY_RECOGNITION` y `FOREGROUND_SERVICE_HEALTH`:

```xml
<uses-permission android:name="android.permission.health.READ_DISTANCE" tools:node="remove" />
<!-- repetir para los 7 restantes -->
```

Después:

```powershell
npm run android:sync
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\android\gradlew.bat -p .\android :app:processDebugMainManifest
# abrir android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml
```

Verificación histórica (2026-10-29, build F135): `adb shell dumpsys package
com.gymlab.app` listaba solo `READ_STEPS` + `READ_HEALTH_DATA_IN_BACKGROUND`. Con
F161 hay que re-verificar el manifest fusionado y `dumpsys package` en T7 antes de
publicar; la lista de 8 permisos de Health Connect de arriba sale de los manifests
fuente del repo.

F135 suma al manifest propio:

```xml
<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_HEALTH" />
<service android:name=".LiveStepsService"
    android:exported="false"
    android:foregroundServiceType="health" />
```

y el manifest fusionado de debug del build de F135 contenía `READ_STEPS`,
`READ_HEALTH_DATA_IN_BACKGROUND`, `android.permission.ACTIVITY_RECOGNITION`,
`FOREGROUND_SERVICE_HEALTH`, `FOREGROUND_SERVICE`, `POST_NOTIFICATIONS`,
`RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `SCHEDULE_EXACT_ALARM`, `INTERNET`,
`ACCESS_NETWORK_STATE` y `VIBRATE`; no contenía ninguno de los permisos de Health
Connect eliminados, ni `com.google.android.gms.permission.ACTIVITY_RECOGNITION`, ni
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `CAMERA` o `RECORD_AUDIO`. El widget
en vivo no depende de Play services ni de `play-services-location`. Con F161 debe
seguir sin contener los 8 permisos eliminados y sumar los seis del reloj.

Si en el futuro se leen más tipos, hay que actualizar la declaración de Health Connect
y el Data Safety **antes** de publicar.

---

## 6. Otras declaraciones de Play Console

| Sección | Respuesta para este build |
|---|---|
| **Ads** | **No**; no hay SDK de AdMob en `package.json` |
| **In-app purchases** | **No**; no hay SDK de Billing en `package.json` |
| **Target audience** | 14+ (la política dice 14+); no está diseñada para niños; no marcar Families |
| **Health apps** | **Sí** (Health Connect: pasos + datos del reloj en Android en solo lectura; podómetro en vivo opcional con sensor del teléfono, local) |
| **Health Connect declaration** | **Sí**: lectura de 7 tipos (pasos, pulso, sueño, pulso en reposo, entrenos, calorías activas y totales) + lectura en segundo plano; justificación por tipo y respuestas en 5.1 — **el owner debe enviar la declaración actualizada antes de publicar este build** |
| **Foreground service (`health`)** | **Sí**: `LiveStepsService`, uso «step counter», corre continuamente mientras «Widget en vivo» está activado y con opt-in en Ajustes › Permisos; borrador listo en `docs/play/play-fgs-health-declaration.md` — **lo envía el owner en Play Console** |
| **Photo/video permissions** | Photo Picker / intent de cámara; no hay permiso `CAMERA`; acceso solo cuando el usuario elige una foto |
| **Exact alarms** | `SCHEDULE_EXACT_ALARM` para timers/recordatorios; completar la declaración si Play la pide |
| **Data deletion** | Reset de fábrica (incluye las tablas de wearables, las lecturas del sensor de pasos en vivo, el total en vivo del widget y las copias previas) + desinstalación + correo |
| **Privacy policy URL** | Ver 7.4; debe ser pública y coincidir con la app; **la versión F161 debe desplegarse antes de publicar este build** |

---

## 7. Bloqueantes antes de enviar

### 7.1 Permisos de Health Connect — actualizado en F161, falta re-verificar el fusionado

El manifest de la app elimina con `tools:node="remove"` los 8 permisos de
`capacitor-health` que no se usan y declara los seis permisos de datos del reloj. La
unión con `capacitor-health` deja exactamente 8 permisos de Health Connect (los siete
tipos de lectura + `READ_HEALTH_DATA_IN_BACKGROUND`), más
`android.permission.ACTIVITY_RECOGNITION` y `FOREGROUND_SERVICE_HEALTH` de F135.
Pendiente antes de publicar: re-verificar el manifest fusionado
(`:app:processDebugMainManifest`) y `dumpsys package` en T7; la verificación histórica
del 2026-10-29 (solo `READ_STEPS` + background) corresponde al build F135.

### 7.2 Auto Backup — resuelto

**Corregido:** `android:allowBackup="false"` y
`android:dataExtractionRules="@xml/data_extraction_rules"` excluyen root, file,
database, sharedpref y external tanto en `cloud-backup` como en `device-transfer`.
La app ya tiene su propio export/import. Verificado en el manifest fusionado.

### 7.3 IP en PostHog y Sentry — resuelto

**PostHog:** proyecto 316300 con `anonymize_ips: true` (MCP, 2026-10-29).
**Sentry:** proyecto `gymlab-app` (org `yvesdefaria`, región DE) con **Prevent Storing
of IP Addresses** activo (confirmado por el usuario el 2026-10-29). Ninguno almacena
IP; no se declara **Approximate location**.
**DPA:** mantener contratos de encargado de tratamiento con Sentry y PostHog; sin DPA,
Play podría considerarlos terceros y habría que declarar **Shared**.

### 7.4 Política de privacidad — PENDIENTE de desplegar la versión F161

La URL pública es **`https://gymlab.dev/privacidad`** y hoy sirve la versión
**29/10/2026** en ES/EN (pseudónimos, telemetría OFF por defecto). La copia in-app
(`src/i18n/locales/{es,en}/features.ts`) y `docs/legal/privacidad.html` ya están
alineadas con F161 (fecha 24/12/2026): declaran los datos del reloj leídos de Health
Connect, el permiso por tipo, el almacenamiento solo local con copias exportadas, la
exclusión de la nube y el borrado. Además declaran a Sentry/PostHog como encargados
en la UE y la retención (Sentry errores hasta 30 días; PostHog eventos hasta 1 año).
**El owner debe desplegar esta versión pública antes de publicar el build F161**;
si la web sigue en 29/10/2026 la política publicada no menciona los datos del reloj.
Falta también el nombre/NIF del titular en la política.

### 7.5 Avatares locales — resuelto

**Corregido:** los 12 presets viven en `public/avatars/avatar-01.jpg`..`avatar-12.jpg`;
`AvatarPicker` usa paths locales y `isSafeAvatarUri` acepta
`/avatars/avatar-NN.jpg`. Smoke nativo: **12 presets, 0 requests a Unsplash**, avatar
renderizado (`naturalWidth=200`).

### 7.6 GPS de cardio — resuelto

**Corregido:** `src/domain/cardio.ts` expone `isGpsModeAvailable(platform, hasApi)` y
solo devuelve `true` en `platform === 'web'`; `useCardioTracking` usa ese gate y
`CardioTracker` oculta el botón GPS en Android/iOS nativo. En nativo quedan podómetro
o manual. No se declara `ACCESS_FINE_LOCATION` ni ubicación en Data Safety.
Test: `cardio.test.ts` (web true; Android/iOS false).

### 7.7 Firma y versionado (release, no Data Safety)

- Falta `android/keystore.properties` + keystore; el AAB actual está sin firmar.
- `versionCode 1` / `versionName 1.0.0`: confirmar antes de subir. Si ya existe un
  build en Play, subir el `versionCode`.
- El AAB pesa ~111 MB; está dentro del límite, pero conviene revisar el tamaño de los
  assets (94 MB de fotos de ejercicios) antes de la primera subida.

### 7.8 F161 — declaraciones y política antes de publicar (owner)

**Bloqueante de publicación.** Antes de subir el AAB con F161:

1. **Enviar la declaración actualizada en Play Console**: Data safety (sin cambios en
   los tipos seleccionados: Health and fitness sigue en **No**) y declaración de
   Health Connect con los 8 permisos de lectura y la justificación por tipo de 5.1.
   Lo envía el owner; el agente no accede a Play Console.
2. **Desplegar la política pública actualizada** en `https://gymlab.dev/privacidad`
   desde `docs/legal/privacidad.html` (versión 24/12/2026, con los datos del reloj).
   La versión publicada hoy (29/10/2026) no los menciona.
3. **Probar con un reloj real** (T7) antes del release: conectar en la pantalla Reloj,
   conceder permisos por tipo, ver pulso, sueño, pulso en reposo y entrenos, y
   comprobar revocación y borrado.
4. **Re-verificar el manifest fusionado** y `dumpsys package` (7.1 y 5.2).
5. **Política de Google Play Health Connect**: no verificada contra el texto vigente
   el 2026-12-24 (las páginas de ayuda consultadas no devolvieron el contenido);
   revisar los requisitos actuales de permisos y declaración antes de enviar.

---

## 8. Checklist de completado

- [x] Quitar los permisos de Health Connect no usados (12 en F135; 8 en F161) y declarar los 6 tipos del reloj en el manifest fuente.
- [ ] Re-verificar el manifest fusionado y `dumpsys package` con F161 (T7).
- [x] `allowBackup="false"` + `dataExtractionRules`; rebuild + smoke.
- [x] PostHog `anonymize_ips: true` y Sentry “Prevent Storing of IP Addresses” ON.
- [x] PostHog sin `$web_vitals`; no se declara Diagnostics.
- [x] URL pública confirmada (`https://gymlab.dev/privacidad`).
- [x] Avatares locales en `public/avatars/` (12 presets, sin Unsplash).
- [x] Copy in-app/estática con “pseudónimos” y OFF por defecto; desplegado en WebGymLab (ES/EN).
- [x] GPS oculto en nativo; solo web.
- [x] Completar Data Safety con la tabla de la sección 4 — **falta cargarlo en Play Console**.
- [x] Completar Health apps declaration con la sección 5 — **falta cargarlo en Play Console**.
- [ ] **F161: enviar en Play Console la declaración actualizada de Data safety y Health Connect (8 permisos y justificación por tipo de 5.1) — owner, antes de publicar este build.**
- [x] Ads: No; IAP: No; Target audience: 14+ — **falta cargarlo en Play Console**.
- [x] Documentación F135 actualizada (3.2.1, 3.5, 5.2 y `docs/play/play-fgs-health-declaration.md`).
- [ ] Cargar la declaración de servicio en primer plano tipo `health` (uso «step counter», video del flujo) y `android.permission.ACTIVITY_RECOGNITION` en Play Console — **lo envía el owner**.
- [x] Política in-app (ES/EN) y estática actualizadas con F135.6 y F161 T6 (2026-12-24).
- [ ] **F161: desplegar la política pública actualizada en `https://gymlab.dev/privacidad` — owner, antes de publicar este build.**
- [ ] **F161: probar con un reloj real en la pantalla Reloj (T7) — antes de publicar.**
- [x] Firmar el AAB y el APK release; [ ] subir el AAB al track interno.
- [ ] Revisar la vista previa de la ficha y probar el flujo de borrado.

---

## 9. Evidencia consultada

> Rutas de la app relativas a `gymlab-app/`; `docs/legal/privacidad.html` está en `docs/legal/` (raíz del repo).

| Archivo | Qué se verificó |
|---|---|
| `src/domain/settings.ts:93` | `telemetry: false` por defecto |
| `src/domain/telemetry.ts:17-18` | Gate prod + claves + consentimiento |
| `src/lib/telemetry.ts:88-113` | PostHog EU, sin grabación, Sentry sin trazas/replays |
| `src/data/healthBridge.ts` | Pasos: solo `READ_STEPS` y `dataType: 'steps'` |
| `src/data/wearableBridge.ts`, `src/data/wearableService.ts`, `src/data/wearableSync.ts` | Wearables solo en Android; permisos tras «Conectar»; 30 días iniciales y 3 de relectura; nunca borra lo ya leído |
| `android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt`, `HealthWearableReader.kt`, `WearableReading.kt` | Seis permisos de datos del reloj; solo `readRecords`, sin escrituras en Health Connect |
| `src/domain/wearables.ts` | `FIRST_SYNC_DAYS = 30`, `REREAD_DAYS = 3`; tipos y reglas de origen |
| `src/domain/tableRegistry.ts` | `wearableDays`, `wearableSessions` y `workoutHeartRates`: `backup: true`, `sync: null` |
| `tests/unit/data/wearables/wearableBackup.test.ts` | Export/restore incluye las tres tablas; copia vieja importa sin romper |
| `src/data/stepsSync.ts:49-118` | Backfill/merge local de pasos |
| `android/app/src/main/AndroidManifest.xml` | `tools:node="remove"` para 8 permisos; 6 permisos de datos del reloj + `READ_STEPS`/background; `allowBackup=false`; `dataExtractionRules`; `android.permission.ACTIVITY_RECOGNITION`, `FOREGROUND_SERVICE_HEALTH` y `LiveStepsService` tipo `health`; sin permisos de Play services |
| `android/app/src/main/res/xml/data_extraction_rules.xml` | Exclusión total de cloud-backup y device-transfer |
| `android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml` | Verificación histórica F135 (`READ_STEPS` + background + permisos y servicio); con F161 pendiente de re-verificar en T7 |
| `adb shell dumpsys package com.gymlab.app` | Histórico 2026-10-29 (solo 2 permisos de Health Connect, build F135); con F161 pendiente de re-verificar en T7 |
| `android/app/src/main/java/com/gymlab/app/LiveStepsService.kt`, `LiveSteps.kt`, `LiveStepsSamples.kt` | Servicio tipo `health` y lecturas del sensor en SharedPreferences locales |
| `android/app/build.gradle` | Sin `play-services-location` para el widget en vivo (F135.6 retira la API de transiciones) |
| `docs/play/play-fgs-health-declaration.md` | Borrador de declaración FGS (`health`, «step counter») y guion del video |
| `src/i18n/locales/{es,en}/features.ts` | Política in-app F161 T6: `salud` y `permisos` de privacidad y términos con los datos del reloj |
| PostHog proyecto 316300 (MCP) | `anonymize_ips: true`, `autocapture_opt_out: true`, `session_recording_opt_in: false`, `capture_performance_opt_in: false`, `capture_console_log_opt_in: false`, `surveys_opt_in: false`, `heatmaps_opt_in: false` |
| Sentry org `yvesdefaria` / proyecto `gymlab-app` | **Prevent Storing of IP Addresses** ON (confirmado por el usuario) |
| `node_modules/capacitor-health/android/src/main/AndroidManifest.xml` | 13 permisos de lectura |
| `src/data/maintenance/reset.ts` | Wipe de las 33 tablas reales de Dexie (incluidas las 3 de wearables), copias previas y datos del widget |
| `src/components/profile/AvatarPicker.tsx` + `public/avatars/` | 12 presets locales; sin requests a Unsplash |
| `tests/unit/lib/avatar.test.ts` | `isSafeAvatarUri` acepta `/avatars/avatar-NN.jpg` y rechaza traversal |
| `src/hooks/useCardioTracking.ts` | Gate `isGpsModeAvailable`; GPS solo web |
| `src/domain/cardio.ts` + `tests/unit/domain/cardio.test.ts` | `isGpsModeAvailable`: web true; Android/iOS false |
| `src/config/contact.ts` | `gymlab@gymlab.dev` |
| `src/i18n/locales/es/features.ts` | Política in-app F161 T6: salud y permisos con datos del reloj; telemetría pseudónima y OFF por defecto |
| `docs/legal/privacidad.html` | Copia estática actualizada (24/12/2026): datos del reloj, pulso en vivo por Bluetooth sin permiso de ubicación, permisos, borrado, pseudónimos y email canónico |
| `src/data/liveHeartRateBridge.ts`, `src/data/liveHeartRateService.ts`, `src/data/liveHeartRateCapture.ts` | `GymLabHeartRate`: `BLUETOOTH_CONNECT`/`BLUETOOTH` sin ubicación; captura local y guardado `live:bluetooth` con `coveredMinutes` |
| `package.json` | Sin AdMob/Billing; Sentry/PostHog/Camera/Media/Share |

---

## 10. Riesgo

**Riesgo del release si se envía sin corregir: alto.** 7.2, 7.3, 7.5, 7.6 y 7.7
siguen vigentes; para F161 quedan como bloqueantes de publicación: enviar la
declaración actualizada de Data safety/Health Connect (7.8), desplegar la política
pública F161 (7.4), re-verificar el manifest fusionado (7.1) y probar con un reloj real
(T7). Si se publica con la declaración o la política viejas, o sin la prueba real, la
declaración de salud queda inexacta y el release puede rechazarse. Sigue pendiente
cargar la declaración del servicio en primer plano `health` y su video
(`docs/play/play-fgs-health-declaration.md`, owner).

**Riesgo del cambio nativo:** item 2 (seguridad/permisos) y item 5 (entrega). Para F135
se verificó con `assembleDebug`, manifest fusionado, `dumpsys package` y smoke nativo
de 7 rutas; para F161 la lectura nativa tiene tests JVM y de unidad, pero el manifest
fusionado y la prueba en emulador/reloj real quedan para T7. No se publicó ni se firmó
nada.
