# Play Store — Data Safety y declaraciones de salud

> Documento de trabajo para completar **Play Console → App content**.
> No es asesoramiento legal. Las respuestas deben reflejar el build que se publica,
> no una versión futura.
>
> Build de referencia: **1.0.0 (versionCode 1)** + F135 (widget en vivo), Android, AAB y APK release firmados.
> Última revisión: **2026-12-15** (F135.6: widget en vivo siempre encendido mientras está activado).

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
| ¿Se accede a salud? | **Sí**, solo pasos: Health Connect y, si se activa el «Widget en vivo», sensor de pasos del teléfono (todo local) |
| ¿Se accede a actividad física? | **Sí**, permiso `android.permission.ACTIVITY_RECOGNITION` opcional (apagado por defecto) para el podómetro en vivo (local) |
| ¿Se accede a ubicación? | **No** (ver bloqueante de GPS más abajo) |

**No seleccionar** en Data Safety: Health and fitness, Personal info, Photos, Files
and docs, Financial info, Messages, Contacts, Calendar, Audio, Web browsing, Precise
location. Esos datos existen en el dispositivo, pero no se transmiten fuera de él.
Play define “collect” como **transmitir datos fuera del dispositivo**; el
procesamiento local no se declara como recolección. El podómetro en vivo de F135
(`ACTIVITY_RECOGNITION` + `LiveStepsService`) entra en este mismo caso: lee el
sensor de pasos en el dispositivo y no transmite nada.

Los tres bloqueantes de configuración ya están corregidos y verificados: permisos de
Health Connect, Auto Backup y almacenamiento de IP en PostHog/Sentry. Queda **un
bloqueante** que no es del formulario pero lo vuelve inexacto: deploy de la política
en WebGymLab. Está detallado en la sección 7.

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

---

## 3. Qué hace el build (evidencia)

### 3.1 Datos locales (no salen del dispositivo)

| Dato | Dónde vive | Sale del dispositivo |
|---|---|---|
| Entrenamientos, series, reps, pesos, PRs | IndexedDB (Dexie) | No |
| Peso corporal, medidas, pliegues, composición | IndexedDB | No |
| Nutrición, calorías, pasos, rachas, logros | IndexedDB | No |
| Fotos de progreso | IndexedDB; galería solo si el usuario toca “Guardar” | No por la app |
| Diario, notas, benchmark, ajustes | IndexedDB / localStorage | No |
| Lecturas del sensor de pasos en vivo (podómetro F135) | SharedPreferences (`gymlab_live_steps`, `gymlab_live_steps_samples`) | No |
| Backup JSON/CSV | Archivo/share que elige el usuario | Solo por acción del usuario |

Evidencia: `src/data/repositories/dexie/db.ts` (28 tablas), `src/data/factoryReset.ts`
(wipe de todas las tablas), `src/lib/saveToGallery.ts` (guardado en galería por acción
del usuario), `android/app/src/main/java/com/gymlab/app/LiveSteps.kt` y
`LiveStepsSamples.kt` (preferencias locales del podómetro).

### 3.2 Health Connect: solo pasos

En Health Connect la app **solo pide `READ_STEPS`** y el permiso de lectura en segundo plano:

- `src/data/healthBridge.ts:82-91` — `checkHealthPermissions` y
  `requestHealthPermissions` con `permissions: ['READ_STEPS']`.
- `src/data/healthBridge.ts:93-123` — `queryAggregated` con `dataType: 'steps'`.
- `android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt:78` — pide
  `READ_HEALTH_DATA_IN_BACKGROUND` para el widget.
- `src/i18n/locales/es/features.ts:508` — la política in-app dice, correctamente, que
  el único dato de salud es el recuento de pasos.

**Resuelto:** el manifest del plugin `capacitor-health` declara 13 permisos de lectura
(`node_modules/capacitor-health/android/src/main/AndroidManifest.xml`), pero
`android/app/src/main/AndroidManifest.xml` elimina los 12 que no se usan con
`tools:node="remove"`. El manifest fusionado solo tiene, en permisos de Health
Connect, `READ_STEPS` + `READ_HEALTH_DATA_IN_BACKGROUND` (verificado el 2026-10-29);
F135 suma `android.permission.ACTIVITY_RECOGNITION` y
`FOREGROUND_SERVICE_HEALTH` (más el servicio `LiveStepsService` tipo `health`).
Ver 3.2.1, 5.2 y 7.1.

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
| `health.READ_HEALTH_DATA_IN_BACKGROUND` | Widget de pasos | Salud (local) |
| `ACTIVITY_RECOGNITION` (`android.permission`) | Podómetro en vivo: sensor de pasos (solo con opt-in) | Actividad física (local) |
| `FOREGROUND_SERVICE_HEALTH` | Servicio en primer plano tipo `health` (`LiveStepsService`) mientras «Widget en vivo» está activado | No |
| `INTERNET`, `ACCESS_NETWORK_STATE` | Assets, telemetría | IP en las salidas |
| `POST_NOTIFICATIONS` | Descanso, recordatorios y notificación «Pasos de hoy» | No |
| `SCHEDULE_EXACT_ALARM` | Timers/recordatorios exactos | No |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `FOREGROUND_SERVICE` | Widget/worker y arranque del servicio en vivo tras reinicio o actualización | No |
| `VIBRATE` | Feedback | No |

> Verificado: el manifest fusionado tiene los dos permisos de salud de la tabla y los
> dos nuevos de F135 (`android.permission.ACTIVITY_RECOGNITION` y
> `FOREGROUND_SERVICE_HEALTH`); la app elimina los 12 de Health Connect que no usa con
> `tools:node="remove"`. El servicio no usa Play services ni `play-services-location`
> (sin API de transiciones de actividad). El detalle y cómo re-verificar están en 5.2.

**No hay** `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `CAMERA`,
`RECORD_AUDIO`, contactos, calendario ni SMS.

---

## 4. Data Safety — respuestas exactas

### 4.1 Data collection and security

1. **Does your app collect or share any of the required user data types?**
   → **Yes**.
2. **Is all of the user data collected by your app encrypted in transit?**
   → **Yes**. PostHog y Sentry usan HTTPS; el resto no sale.
3. **Do you provide a way for users to request that their data is deleted?**
   → **Yes**:
   - Ajustes → Zona de peligro → Reset de fábrica: borra las 28 tablas de Dexie,
     localStorage/sessionStorage, notificaciones y también, en el dispositivo, las
     lecturas del sensor de pasos en vivo (`gymlab_live_steps_samples`), las
     preferencias `gymlab_live_steps` y el total en vivo del widget
     (`src/data/factoryReset.ts:101-118`).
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
| Health and fitness | Health info / Fitness info | **No** | Pasos locales (Health Connect y sensor del teléfono del widget en vivo); no se transmiten (ver sección 5) |
| Personal info | Name, email, user IDs, etc. | **No** | Solo local; no hay cuenta |
| Photos and videos | Photos | **No** | Solo local; galería por acción del usuario |
| Files and docs | Files and docs | **No** | Backup por acción del usuario |
| Financial info | Cualquiera | **No** | Sin anuncios ni compras en este build |
| Messages, contacts, calendar, audio, web browsing | Cualquiera | **No** | No se accede |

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
| Tipos de dato | **Steps** (lectura) |
| Lectura en segundo plano | **Sí**, para el widget de pasos |
| ¿Escribe datos? | **No** |
| ¿Se transmiten fuera del dispositivo? | **No** |
| ¿Se comparten con terceros? | **No** |
| ¿Se usan para publicidad? | **No** |
| ¿Se venden? | **No** |
| ¿Se usan para perfilar? | **No** |
| Finalidad | Mostrar pasos, rachas, logros y widget (en vivo con el sensor del teléfono si se activa) |
| Revocación | Health Connect → Permisos (pasos); Ajustes del sistema → Actividad física (widget en vivo); la app sigue funcionando sin pasos |
| Borrado | Reset de fábrica (también borra las lecturas del sensor en vivo y el total en vivo del widget en el dispositivo), desinstalación o limpiar datos |
| Política de privacidad | URL pública (ver 7.4) |

### 5.2 Permisos eliminados (verificado)

El manifest de la app elimina estos permisos que **no usa**; el fusionado ya no los
declara:

```
health.READ_EXERCISE
health.READ_DISTANCE
health.READ_ACTIVE_CALORIES_BURNED
health.READ_TOTAL_CALORIES_BURNED
health.READ_FLOORS_CLIMBED
health.READ_HEART_RATE
health.READ_EXERCISE_ROUTE
health.READ_WEIGHT
health.READ_HEIGHT
health.READ_BODY_FAT
health.READ_LEAN_BODY_MASS
health.READ_NUTRITION
```

Implementación: en `android/app/src/main/AndroidManifest.xml`, cada uno tiene
`tools:node="remove"`, dejando solo, en permisos de Health Connect, `READ_STEPS` y
`READ_HEALTH_DATA_IN_BACKGROUND` (F135 agrega aparte `android.permission.ACTIVITY_RECOGNITION` y
`FOREGROUND_SERVICE_HEALTH`):

```xml
<uses-permission android:name="android.permission.health.READ_EXERCISE" tools:node="remove" />
<!-- repetir para los 11 restantes -->
```

Después:

```powershell
npm run android:sync
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\android\gradlew.bat -p .\android :app:processDebugMainManifest
# abrir android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml
```

Verificado (2026-10-29): `adb shell dumpsys package com.gymlab.app` lista solo
`READ_STEPS` + `READ_HEALTH_DATA_IN_BACKGROUND` como permisos de Health Connect.

F135 suma al manifest propio:

```xml
<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_HEALTH" />
<service android:name=".LiveStepsService"
    android:exported="false"
    android:foregroundServiceType="health" />
```

y el manifest fusionado de debug del build contiene `READ_STEPS`,
`READ_HEALTH_DATA_IN_BACKGROUND`, `android.permission.ACTIVITY_RECOGNITION`,
`FOREGROUND_SERVICE_HEALTH`, `FOREGROUND_SERVICE`, `POST_NOTIFICATIONS`,
`RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `SCHEDULE_EXACT_ALARM`, `INTERNET`,
`ACCESS_NETWORK_STATE` y `VIBRATE`; no contiene ninguno de los 12 permisos de Health
Connect eliminados, ni `com.google.android.gms.permission.ACTIVITY_RECOGNITION`, ni
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `CAMERA` o `RECORD_AUDIO`. El widget
en vivo no depende de Play services ni de `play-services-location`.

Si en el futuro se leen más tipos, hay que actualizar la declaración de Health Connect
y el Data Safety **antes** de publicar.

---

## 6. Otras declaraciones de Play Console

| Sección | Respuesta para este build |
|---|---|
| **Ads** | **No**; no hay SDK de AdMob en `package.json` |
| **In-app purchases** | **No**; no hay SDK de Billing en `package.json` |
| **Target audience** | 14+ (la política dice 14+); no está diseñada para niños; no marcar Families |
| **Health apps** | **Sí** (Health Connect, solo pasos; podómetro en vivo opcional con sensor del teléfono, local) |
| **Foreground service (`health`)** | **Sí**: `LiveStepsService`, uso «step counter», corre continuamente mientras «Widget en vivo» está activado y con opt-in en Ajustes › Permisos; borrador listo en `docs/play/play-fgs-health-declaration.md` — **lo envía el owner en Play Console** |
| **Photo/video permissions** | Photo Picker / intent de cámara; no hay permiso `CAMERA`; acceso solo cuando el usuario elige una foto |
| **Exact alarms** | `SCHEDULE_EXACT_ALARM` para timers/recordatorios; completar la declaración si Play la pide |
| **Data deletion** | Reset de fábrica (incluye las lecturas del sensor de pasos en vivo y el total en vivo del widget) + desinstalación + correo |
| **Privacy policy URL** | Ver 7.4; debe ser pública y coincidir con la app |

---

## 7. Bloqueantes antes de enviar

### 7.1 Permisos de Health Connect — resuelto

**Corregido:** el manifest declara 13 tipos de lectura, pero la app los elimina con
`tools:node="remove"` y solo pide pasos. Verificado en el manifest fusionado y en
`dumpsys package`: en permisos de Health Connect, solo `READ_STEPS` +
`READ_HEALTH_DATA_IN_BACKGROUND`; F135 suma `android.permission.ACTIVITY_RECOGNITION` y
`FOREGROUND_SERVICE_HEALTH`. Build
`assembleDebug` y smoke nativo de 7 rutas OK.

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

### 7.4 Política de privacidad — resuelta

La URL pública es **`https://gymlab.dev/privacidad`** y ya sirve la versión **29/10/2026**
en ES/EN (pseudónimos, telemetría OFF por defecto). La copia in-app y
`docs/legal/privacidad.html` están alineadas; además declaran a Sentry/PostHog como
encargados en la UE y la retención (Sentry errores hasta 30 días; PostHog eventos
hasta 1 año). Falta solo el nombre/NIF del titular en la política.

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

---

## 8. Checklist de completado

- [x] Quitar los 12 permisos de Health Connect no usados; verificar manifest fusionado.
- [x] `allowBackup="false"` + `dataExtractionRules`; rebuild + smoke.
- [x] PostHog `anonymize_ips: true` y Sentry “Prevent Storing of IP Addresses” ON.
- [x] PostHog sin `$web_vitals`; no se declara Diagnostics.
- [x] URL pública confirmada (`https://gymlab.dev/privacidad`).
- [x] Avatares locales en `public/avatars/` (12 presets, sin Unsplash).
- [x] Copy in-app/estática con “pseudónimos” y OFF por defecto; desplegado en WebGymLab (ES/EN).
- [x] GPS oculto en nativo; solo web.
- [x] Completar Data Safety con la tabla de la sección 4 — **falta cargarlo en Play Console**.
- [x] Completar Health apps declaration con la sección 5 — **falta cargarlo en Play Console**.
- [x] Ads: No; IAP: No; Target audience: 14+ — **falta cargarlo en Play Console**.
- [x] Documentación F135 actualizada (3.2.1, 3.5, 5.2 y `docs/play/play-fgs-health-declaration.md`).
- [ ] Cargar la declaración de servicio en primer plano tipo `health` (uso «step counter», video del flujo) y `android.permission.ACTIVITY_RECOGNITION` en Play Console — **lo envía el owner**.
- [ ] Actualizar la política in-app y la estática con la propuesta de 135.6 (pendiente de aprobación de copy).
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
| `src/data/healthBridge.ts:82-123` | Solo `READ_STEPS` y `dataType: 'steps'` |
| `src/data/stepsSync.ts:49-118` | Backfill/merge local de pasos |
| `android/app/src/main/AndroidManifest.xml` | `tools:node="remove"` para 12 permisos; `allowBackup=false`; `dataExtractionRules`; `android.permission.ACTIVITY_RECOGNITION`, `FOREGROUND_SERVICE_HEALTH` y `LiveStepsService` tipo `health`; sin permisos de Play services |
| `android/app/src/main/res/xml/data_extraction_rules.xml` | Exclusión total de cloud-backup y device-transfer |
| `android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml` | `READ_STEPS` + background + permisos y servicio de F135; `allowBackup=false`; sin ubicación/cámara/micrófono |
| `adb shell dumpsys package com.gymlab.app` | Solo 2 permisos de salud de Health Connect, ambos granted (2026-10-29) |
| `android/app/src/main/java/com/gymlab/app/LiveStepsService.kt`, `LiveSteps.kt`, `LiveStepsSamples.kt` | Servicio tipo `health` y lecturas del sensor en SharedPreferences locales |
| `android/app/build.gradle` | Sin `play-services-location` para el widget en vivo (F135.6 retira la API de transiciones) |
| `docs/play/play-fgs-health-declaration.md` | Borrador de declaración FGS (`health`, «step counter») y guion del video |
| `src/i18n/locales/{es,en}/features.ts:517-525,556-561` | Política in-app a actualizar (propuesta 135.6; no editada) |
| PostHog proyecto 316300 (MCP) | `anonymize_ips: true`, `autocapture_opt_out: true`, `session_recording_opt_in: false`, `capture_performance_opt_in: false`, `capture_console_log_opt_in: false`, `surveys_opt_in: false`, `heatmaps_opt_in: false` |
| Sentry org `yvesdefaria` / proyecto `gymlab-app` | **Prevent Storing of IP Addresses** ON (confirmado por el usuario) |
| `node_modules/capacitor-health/android/src/main/AndroidManifest.xml` | 13 permisos de lectura |
| `src/data/factoryReset.ts:101-118` | Wipe de todas las tablas |
| `src/components/profile/AvatarPicker.tsx` + `public/avatars/` | 12 presets locales; sin requests a Unsplash |
| `tests/unit/lib/avatar.test.ts` | `isSafeAvatarUri` acepta `/avatars/avatar-NN.jpg` y rechaza traversal |
| `src/hooks/useCardioTracking.ts` | Gate `isGpsModeAvailable`; GPS solo web |
| `src/domain/cardio.ts` + `tests/unit/domain/cardio.test.ts` | `isGpsModeAvailable`: web true; Android/iOS false |
| `src/config/contact.ts` | `gymlab@gymlab.dev` |
| `src/i18n/locales/es/features.ts:508-543` | Política in-app: solo pasos, telemetría, permisos |
| `src/i18n/locales/es/features.ts:532-538` | Política in-app: datos pseudónimos y OFF por defecto |
| `docs/legal/privacidad.html:118-129` | Copia estática: pseudónimos, OFF por defecto y email canónico |
| `package.json` | Sin AdMob/Billing; Sentry/PostHog/Camera/Media/Share |

---

## 10. Riesgo

**Riesgo del release si se envía sin corregir: alto.** 7.1, 7.2, 7.3, 7.5 y 7.6 ya
están corregidos y verificados; queda 7.4 (deploy de la política), que puede producir
una declaración de privacidad inexacta si la live no se actualiza. Con F135 hay que
cargar la declaración del servicio en primer plano `health` y su video en Play Console
(`docs/play/play-fgs-health-declaration.md`) y aprobar el texto de política propuesto para
el permiso de actividad física; sin eso el release puede rechazarse o quedar con una
declaración inexacta.

**Riesgo del cambio nativo:** item 2 (seguridad/permisos) y item 5 (entrega). Se
verificó con `assembleDebug`, manifest fusionado, `dumpsys package` y smoke nativo de
7 rutas; no se publicó ni se firmó nada.
