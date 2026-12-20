# 07b — Acoplamiento de plataforma: frontera web↔nativo (T2)

- **Fecha:** 2026-12-19
- **Tarea:** T2 · `odd/tasks/acoplamientos-2026-12.md` (rama `chore/saneamiento-proyecto`, HEAD `4d1cb6c1`)
- **Specs cubiertas:** **S1** (búsqueda de acoplamientos para optimizar) y **S2** (repaso read-only; este documento es el único cambio).
- **Alcance:** `gymlab-app/src/**` (TS/TSX), `gymlab-app/android/app/src/main/**` (22 archivos Kotlin/Java + `AndroidManifest.xml` + `res/**`), `gymlab-app/capacitor.config.ts`, plugins oficiales de Capacitor y plugins locales `GymLab*Plugin`, más la frontera PWA/web.
- **Fuera de alcance:** `ios/**` salvo mención de degradación (proyecto incompleto); no se tocó código, no se corrió Gradle, ni build, ni tests (auditoría de solo lectura). No hay archivos temporales ni cambios fuera de este documento.
- **Referencias:** `docs/auditoria-2026-12/06-acoplamientos.md` §4 (P1–P2), `docs/auditoria-2026-12/04-src-ui.md` (U06–U08), `docs/arquitectura.md`, `AGENTS.md` §2/§9.
- **Método:** grep dirigido sobre `gymlab-app/src` (`@capacitor`, `Capacitor.`, `isNativePlatform`, `getPlatform`, `registerPlugin`), lectura íntegra de los 22 archivos nativos y de los puentes/hooks/lib afectados, lectura de los 15 archivos de test JVM y de los tests JS de frontera. Recuento actual: **35 archivos TS/TSX** referencian plataforma (**106 líneas coincidentes**, incluye 1 comentario en `domain`), **31 importan `@capacitor/*`** (3 componentes, 2 páginas, 12 hooks, 9 módulos `data`, 5 `lib`), **5 `registerPlugin`** sobre **4 plugins locales**, **15 clases JVM / 133 `@Test`**, **14 tests JS mockean `@capacitor/core`** (de 345 archivos `.test.ts(x)` totales).

---

## 0. Resumen ejecutivo — top 10

| # | Hallazgo | Sev. | Evidencia ancla |
|---|---|---|---|
| 1 | **Contrato web↔nativo sin fuente única ni test cruzado.** Snapshot, claves de `SharedPreferences`, deep link, defaults y reglas de dominio viven duplicados en TS, Java/Kotlin, `AndroidManifest.xml` y `strings.xml`; los tests JS mockean el plugin y los JVM solo prueban helpers puros: renombrar un campo/clave/método en un lado no rompe ninguna suite. | **alta** | `gymlab-app/src/data/widgetBridge.ts:6-20` · `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabWidgetPlugin.java:11-24` · `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:22-37` |
| 2 | **Drift real de meta por defecto: 7 000 vs 10 000.** El dominio y el push JS usan 7 000; el widget nativo (worker/notificación/sin push) usa 10 000 como default de `goal`. | **alta** | `gymlab-app/src/domain/stepsTracker.ts:9` · `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:32` · `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:109-113` |
| 3 | **Reglas de producto reimplementadas en Java/Kotlin** (kcal `0.04/paso`, km `pasos×zancada/100/1000`, `%` redondeado, piso 0, guarda de día, default de zancada 70, piso del total en vivo) sin derivar de un contrato ni test contra el dominio TS. | **alta** | `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:120-128,271-301,345-362` · `gymlab-app/src/domain/stepsTracker.ts:9-23` |
| 4 | **Tres puertas de entrada comparten nombres y default de idioma divergente.** `LiveSteps` nativo arranca con `lang` default `"es"`; el producto arranca en `'en'` (`DEFAULT_SETTINGS.language`). El servicio puede nacer (boot receiver / `load()` / worker) antes de que la WebView empuje `i18n.language`. Además la normalización nativa solo acepta `"en"` exacto. | **alta** | `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveSteps.kt:27-38` · `gymlab-app/src/domain/settings.ts:61-62` · `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsReceivers.kt:13-24` |
| 5 | **Chequeos de plataforma y plugins dispersos en UI/hooks/lib/data.** 35 archivos; 5 componentes y 3 páginas referencian plataforma (3+2 importan `@capacitor/*` directo; 1+1 vía `lib/photoCapture`; `RestTimerOptions` por prop), 12 hooks, 9 `data`, 5 `lib`; `isNativePlatform` se pasa como prop booleano (`RestTimerOptions`). | **media** | `gymlab-app/src/components/workout/RestTimerOptions.tsx:25,43,144` · `gymlab-app/src/components/workout/RestTimer.tsx:6-7,97-104` · `gymlab-app/src/components/settings/PermissionsSection.tsx:7,49,89` |
| 6 | **Plugins locales sin test de contrato.** Solo `GymLabWidget` y `GymLabLiveSteps` fijan el nombre exacto en JS; `GymLabSettings` y `GymLabHealth` no. Ningún test JVM instancia ni llama a los `PluginMethod` (no hay tests de `GymLabWidgetPlugin`, `GymLabSettingsPlugin`, `GymLabHealthPlugin`, `GymLabLiveStepsPlugin`); ningún test lee las claves de `SharedPreferences` reales. | **media** | `gymlab-app/tests/unit/data/widget/widgetBridge.test.ts:24-30` · `gymlab-app/tests/unit/data/widget/liveStepsBridge.test.ts:61-73` · `gymlab-app/src/data/appSettings.ts:7-19` |
| 7 | **Deep link del widget triplicado** (`AndroidManifest.xml`, `WidgetRender.PASSOS_URL`, `widgetDeepLinks.ts` + ruta `/pasos` en `router.tsx`), sin test que cruce manifest↔TS↔Java; `WIDGET_PASSOS_URL` de TS solo se usa en tests. | **media** | `gymlab-app/android/app/src/main/AndroidManifest.xml:53-58` · `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:43,315-324` · `gymlab-app/src/data/widgetDeepLinks.ts:3,8-22` |
| 8 | **Fecha local duplicada y una discrepancia real en JS**: `usePhotoRestore` guarda la foto restaurada con fecha **UTC** (`toISOString().slice(0,10)`) mientras el resto de la app (y la captura web/nativa) usa fecha local `YYYY-MM-DD`. | **media** | `gymlab-app/src/hooks/usePhotoRestore.ts:27` · `gymlab-app/src/domain/dates.ts:5-7` · `gymlab-app/src/pages/ProgressPhotosPage.tsx:48` |
| 9 | **Reset de fábrica limpia prefs nativas solo en parte** (`enabled`/`lang`, muestras, total en vivo del widget) y no el snapshot del widget (`steps/goal/date/strideCm/updatedAt`) ni `gymlab_telemetry.consent`; el reinicio depende de que la WebView recargue y vuelva a empujar/aplicar consentimiento. | **media-baja** | `gymlab-app/src/data/factoryReset.ts:99-106` · `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:213-225` · `gymlab-app/android/app/src/main/java/com/gymlab/app/NativeTelemetry.java:15-16,36-45` |
| 10 | **Rutas web-only explícitas pero sin matriz de capacidades**: service worker (con guard nativo y limpieza legacy), notificaciones locales (`NULL_BACKEND`), health nulo, backup/share/galería/cámara con ramas, hápticas, GPS solo web. La degradación está repartida en cada módulo en vez de declarada en un `PlatformCapabilities`. | **media-baja** | `gymlab-app/src/lib/serviceWorker.ts:110-142` · `gymlab-app/src/data/localNotificationsBackend.ts:73-90` · `gymlab-app/src/data/backup.ts:126-144` |

---

## 1. Verificación de 06 §4 sobre el árbol actual

### 1.1 P1 — Inventario completo de chequeos de plataforma e imports (`35 archivos`, `106 líneas`)

Leyenda: `directo` = importa `@capacitor/*` en el archivo; `check` = usa `Capacitor.isNativePlatform()`/`getPlatform()`; `vía lib` = recibe/importa la función de `lib/photoCapture`; `prop` = recibe booleano por props.

#### Componentes (5 archivos; 3 importan `@capacitor/*` directo)

| Archivo | Líneas | Qué hace | Tipo |
|---|---|---|---|
| `gymlab-app/src/components/profile/AvatarPicker.tsx` | `10-15,12,126` | Decide entre `PhotoSourceSheet` nativo o `<input type=file>` web usando `isNativePlatform` de `lib/photoCapture` | vía lib |
| `gymlab-app/src/components/session/SessionImageExport.tsx` | `3,19,144-147,171-172,191-197,341-345` | `Capacitor.isNativePlatform()` para elegir share nativo/web y «Descargar» vs galería | directo (`@capacitor/core`) |
| `gymlab-app/src/components/settings/PermissionsSection.tsx` | `7,49,57,70,89,209` | `getPlatform()==='android'` para filas de batería; `isNativePlatform()` para ocultar toda la sección en web | directo (`@capacitor/core`) |
| `gymlab-app/src/components/workout/RestTimer.tsx` | `6-7,60,97-104,108,265` | `App.addListener('appStateChange'/'resume')` directo en componente; pasa `isNativePlatform` como prop a `RestTimerOptions` | directo (`@capacitor/app`, `@capacitor/core`) |
| `gymlab-app/src/components/workout/RestTimerOptions.tsx` | `25,43,144` | Prop booleana `isNativePlatform` que reenvía a `RestAlertNotice` | prop |

#### Páginas (3 archivos; 2 importan `@capacitor/*` directo)

| Archivo | Líneas | Qué hace | Tipo |
|---|---|---|---|
| `gymlab-app/src/pages/AjustesPage.tsx` | `6,38-44` | `App.getInfo()` sin guard para mostrar la versión nativa; catch cae a `WEB_VERSION` | directo (`@capacitor/app`) |
| `gymlab-app/src/pages/ProgressPhotosPage.tsx` | `20-29,23,48,83-90` | `isNativePlatform()` de `lib/photoCapture` para abrir sheet nativo o input file web | vía lib |
| `gymlab-app/src/pages/StepsPage.tsx` | `7,118` | `Capacitor.isNativePlatform()` para `canConnect` del gráfico horario | directo (`@capacitor/core`) |

#### Hooks (12 archivos; todos importan `@capacitor/*` directo)

| Archivo | Líneas | Qué hace |
|---|---|---|
| `gymlab-app/src/hooks/useActiveSession.ts` | `6,139-151` | `isNativePlatform()` para registrar back handler de sesión |
| `gymlab-app/src/hooks/useCardioTracking.ts` | `7,31-34,40` | `getPlatform()` para habilitar GPS solo en web (`isGpsModeAvailable`) |
| `gymlab-app/src/hooks/useHardwareBack.ts` | `6-7,10-28,12,14,22` | `isNativePlatform()` + `App.addListener('backButton')` + `App.exitApp()` |
| `gymlab-app/src/hooks/useHealthBackgroundPermission.ts` | `4,34-41,35` | `getPlatform()==='android'` para escuchar `visibilitychange` |
| `gymlab-app/src/hooks/useHealthSync.ts` | `7,79-83,81` | `isNativePlatform()` para no arrancar el loop de 3 s en web |
| `gymlab-app/src/hooks/useHealthSyncHost.ts` | `6-7,32-45,33,36` | `isNativePlatform()` + `App.addListener('appStateChange')` global |
| `gymlab-app/src/hooks/useLiveSteps.ts` | `5,29-37,31,44-62` | `getPlatform()==='android'` para re-consultar al volver |
| `gymlab-app/src/hooks/useNotifications.ts` | `15,61-67,64,75-108,110-168,126` | `isNativePlatform()` expuesto como `isSupported` y pasado a `syncTrainingReminder` |
| `gymlab-app/src/hooks/usePhotoRestore.ts` | `3,17-43,19` | `App.addListener('appRestoredResult')` sin guard de plataforma |
| `gymlab-app/src/hooks/useRestAlert.ts` | `5,64-69,68` | `isNativePlatform()` devuelto para la UI |
| `gymlab-app/src/hooks/useWidgetDeepLinks.ts` | `4-5,17-29,17,23,26` | `getPlatform()==='android'` + `App.getLaunchUrl()` + `App.addListener('appUrlOpen')` |
| `gymlab-app/src/hooks/useWidgetSyncHost.ts` | `5-6,13-23,30-42,31,32-39` | `getPlatform()==='android'` + `App.addListener('appStateChange')` + push snapshot |

#### `data/` (9 archivos; todos importan `@capacitor/*` directo; 5 contienen los 5 `registerPlugin` sobre 4 plugins)

| Archivo | Líneas | Qué hace |
|---|---|---|
| `gymlab-app/src/data/appSettings.ts` | `4,7-16,19,22,24-33,37-44,57-79,85-94` | Plugin `GymLabSettings`; `canOpenSystemSettings()` = `getPlatform()==='android'`; consentimiento nativo |
| `gymlab-app/src/data/backup.ts` | `5-7,118-123,126-144,131` | `Filesystem` + `Share` en export/backup; rama web con `<a download>` |
| `gymlab-app/src/data/healthBackgroundBridge.ts` | `3,10-13,17-21,26-34,37-46` | Plugin `GymLabHealth` (lazy); `getPlatform()==='android'` |
| `gymlab-app/src/data/healthBridge.ts` | `4,73-75,77-81,96-162,143-151,172-173` | `capacitor-health` dinámico; `registerPlugin('GymLabHealth')` para `readStepsByHour`; `isNativePlatform()` |
| `gymlab-app/src/data/healthSyncController.ts` | `4,124-130,127` | `isNativePlatform()` para el arranque de sync |
| `gymlab-app/src/data/liveStepsBridge.ts` | `4,39-47,58-64,78-88,81,107-115,108,118-127,132-139` | Plugin `GymLabLiveSteps` (lazy); guard `getPlatform()==='android'` por método |
| `gymlab-app/src/data/localNotificationsBackend.ts` | `11,36-71,37,41-49,43,51-66,73-90,84` | Import dinámico de `@capacitor/local-notifications`; `isNativePlatform()` y `getPlatform()==='android'` para alarmas exactas |
| `gymlab-app/src/data/restAlertBridge.ts` | `6,44-78,83-85,84` | `isNativePlatform()` para crear bridge o no-op |
| `gymlab-app/src/data/widgetBridge.ts` | `3,6-13,16,18-23,25-42,45-52,46` | Plugin `GymLabWidget`; guard `getPlatform()==='android'` para push |

#### `lib/` (5 archivos; todos importan `@capacitor/*` directo)

| Archivo | Líneas | Qué hace |
|---|---|---|
| `gymlab-app/src/lib/haptics.ts` | `6-7,45-59,81-98,88` | `@capacitor/haptics` nativo vs `navigator.vibrate` web; `isNativePlatform()` |
| `gymlab-app/src/lib/photoCapture.ts` | `2-3,12,23-28,32-39,87-95` | `@capacitor/camera`; `isNativePlatform()` exportado; `convertFileSrc`; clave localStorage de ángulo |
| `gymlab-app/src/lib/saveToGallery.ts` | `4-5,15-23,16,25-29,35-56,41-50` | `@capacitor-community/media`; álbum Android; `isNativePlatform()` + `getPlatform()==='android'` |
| `gymlab-app/src/lib/serviceWorker.ts` | `4,110-142,111,116-123` | Registra SW solo si no es nativo; en nativo limpia registros legacy |
| `gymlab-app/src/lib/shareImage.ts` | `4-5,37-49,53-59` | `@capacitor/filesystem` + `@capacitor/share` para compartir PNG nativo; Web Share API en web |

#### `domain/` (1 archivo, solo comentario)

| Archivo | Línea | Qué hace |
|---|---|---|
| `gymlab-app/src/domain/restAlert.ts` | `10` | Comentario: cita el tipo `PermissionState` de `@capacitor/core`; sin import |

**Totales verificados:** `35` archivos con referencias (5+3+12+9+5+1). **31** importan `@capacitor/*` (3 componentes + 2 páginas + 12 hooks + 9 data + 5 lib). **No hay** `@capacitor/*` en `src/app/`, `src/store/`, `src/i18n/`, `src/worker/` ni en `src/domain/` (salvo el comentario).

#### 1.1.2 Llamadas a plugins / API nativa desde UI (directas o vía un helper que importa plugins)

| UI | Llamada / dependencia | Evidencia | Riesgo de acoplamiento |
|---|---|---|---|
| `SessionImageExport.tsx` | `Capacitor.isNativePlatform()` + `shareCanvasNative`/`savePhotosToGallery` (plugins Filesystem/Share/Media importados en libs) | `gymlab-app/src/components/session/SessionImageExport.tsx:3,144-157,171-172,341-345` · `gymlab-app/src/lib/shareImage.ts:4-5` · `gymlab-app/src/lib/saveToGallery.ts:4-5` | La vista conoce la decisión de plataforma y arrastra plugins al bundle de la página |
| `PermissionsSection.tsx` | `getPlatform()`, `isNativePlatform()`;做的事 de salud notificaciones vía hooks/data | `gymlab-app/src/components/settings/PermissionsSection.tsx:7,49,57,70,89,209` | UI decide si existe la sección según plataforma |
| `RestTimer.tsx` | `App.addListener('appStateChange'/'resume')` directo; prop `isNativePlatform` | `gymlab-app/src/components/workout/RestTimer.tsx:6-7,60,97-104,265` | Listener nativo en componente presentacional |
| `RestTimerOptions.tsx` | Prop `isNativePlatform: boolean` reenviada a `RestAlertNotice` | `gymlab-app/src/components/workout/RestTimerOptions.tsx:25,43,144` | Prop drilling de plataforma |
| `StepsPage.tsx` | `Capacitor.isNativePlatform()` para `canConnect` | `gymlab-app/src/pages/StepsPage.tsx:7,118` | Página importa core directo |
| `AjustesPage.tsx` | `App.getInfo()` | `gymlab-app/src/pages/AjustesPage.tsx:6,38-44` | Página importa `@capacitor/app` directo |
| `ProgressPhotosPage.tsx` / `AvatarPicker.tsx` | `isNativePlatform()` desde `lib/photoCapture` (que importa `@capacitor/camera` eagerly) | `gymlab-app/src/pages/ProgressPhotosPage.tsx:23,84` · `gymlab-app/src/components/profile/AvatarPicker.tsx:12,126` · `gymlab-app/src/lib/photoCapture.ts:2-3,12` | El árbol de UI depende del módulo de cámara para un booleano |

### 1.2 P2 — Contrato de plugins: nombres, métodos y payloads

| Plugin local | TS (interfaz + registro) | Nativo (`@CapacitorPlugin` + métodos) | Métodos / payload / respuesta | Test que fija nombre | Test JVM |
|---|---|---|---|---|---|
| `GymLabWidget` | `gymlab-app/src/data/widgetBridge.ts:6-20,23` | `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabWidgetPlugin.java:9,11-24` | TS `update(options: WidgetSnapshot)` con `{steps:number, goal:number, date:string, strideCm:number}`. Java lee `getInt("steps")`, `getInt("goal")`, `getString("date")`, `getDouble("strideCm")` (`:13-16`); rechaza si falta `steps/goal/date` con `"steps, goal and date are required"` (`:17-19`); `strideCm` opcional → `0f` y `WidgetRender` aplica 70 (`:22`); resuelve sin valor (`:24`). `getInt` de `PluginCall` solo acepta `Integer` (no `Long`/`Double`), así que un entero fuera de int32 o un decimal rechazaría el snapshot. | Sí: `gymlab-app/tests/unit/data/widget/widgetBridge.test.ts:24-30` | No existe test de `GymLabWidgetPlugin`; solo helpers puros |
| `GymLabLiveSteps` | `gymlab-app/src/data/liveStepsBridge.ts:39-47,58-64` | `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabLiveStepsPlugin.kt:16-19,24-113` | TS: `getStatus()`, `getPermissionState()`, `requestPermission()`, `enable()`, `disable()`, `clearData()`, `setLanguage({lang})`. Nativo: `getStatus` (`:34-37`), `getPermissionState` (`:42-45`, devuelve `{state}` con `PermissionState.toString()`), `requestPermission` (`:50-62`), `enable` (`:66-75`), `disable` (`:77-84`), `setLanguage` (`:87-92`, lee `getString("lang")`), `clearData` (`:96-106`). `status()` devuelve `{enabled, permission, sensor, running}` (`:108-113`). TS acepta `error:'transitions'` legado que el nativo ya no emite (`liveStepsBridge.ts:27-34,66-76`). | Sí: `gymlab-app/tests/unit/data/widget/liveStepsBridge.test.ts:61-73` | No existe test de `GymLabLiveStepsPlugin`; solo helpers puros |
| `GymLabSettings` | `gymlab-app/src/data/appSettings.ts:7-16,18-19` | `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabSettingsPlugin.java:18,22-103` | TS: `openNotificationSettings()`, `setTelemetryConsent({enabled})`, `getManufacturer()→{manufacturer?}`, `openBatterySettings()→{opened?}`, `isIgnoringBatteryOptimizations()→{ignoring?}`. Nativo implementa exactamente esos 5 métodos (`:22-43`, `:47-52`, `:56-78`, `:82-94`, `:98-103`), leyendo `getBoolean("enabled", false)`. | **No**: no hay test que verifique `registerPlugin('GymLabSettings')`; `appSettings.test.ts` mockea `registerPlugin` genérico | No existe test JVM |
| `GymLabHealth` | Dos interfaces sobre el mismo nombre: `gymlab-app/src/data/healthBackgroundBridge.ts:10-13,19` (background) y `gymlab-app/src/data/healthBridge.ts:73-75,79` (horario). `capacitor-health` aparte (`healthBridge.ts:97`). | `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt:28,33-125` | TS background: `getBackgroundReadStatus()`, `requestBackgroundRead()` → `{granted, available}`. TS horario: `readStepsByHour()` → `{available, hours?: number[]}`. Nativo: `getBackgroundReadStatus` (`:48-65`), `requestBackgroundRead` (`:69-88`), `readStepsByHour` (`:93-107`), `result()` `{granted, available}` (`:118-125`). | **No**: `healthBridge.test.ts` y `healthSyncController.test.ts` no afirman el nombre `'GymLabHealth'` | No existe test JVM (`HealthStepsReader` sin test) |

**Otros plugins Capacitor usados (no locales):**

| Plugin / paquete | Import | Uso | Guard web/nativo |
|---|---|---|---|
| `@capacitor/app` | `useWidgetDeepLinks`, `useWidgetSyncHost`, `useHealthSyncHost`, `useHardwareBack`, `RestTimer`, `AjustesPage`, `usePhotoRestore` | `getLaunchUrl`, `appUrlOpen`, `appStateChange`, `resume`, `backButton`, `exitApp`, `getInfo`, `appRestoredResult` | Guards por `isNativePlatform`/`getPlatform()==='android'` salvo `AjustesPage` (catch) y `usePhotoRestore` (sin guard) |
| `@capacitor/camera` | `lib/photoCapture.ts:3` | `takePhoto`, `chooseFromGallery` | UI elige input file si no nativo; iOS nativo usa cámara igual |
| `@capacitor/filesystem` + `@capacitor/share` | `data/backup.ts:6-7`, `lib/shareImage.ts:4-5` | Backup JSON a Cache + share; PNG a Cache + share | `Capacitor.isNativePlatform()` en backup; `pickShareTarget` en shareImage |
| `@capacitor/haptics` | `lib/haptics.ts:7` | `Haptics.vibrate` | `decideHaptics` (`:24-36`) |
| `@capacitor/local-notifications` | `data/localNotificationsBackend.ts:37` (dinámico) | Permisos, `checkExactNotificationSetting`, `schedule`, `cancel` | `NULL_BACKEND` fuera de nativo (`:74-90`) |
| `@capacitor-community/media` | `lib/saveToGallery.ts:5` | `getAlbums`, `createAlbum`, `savePhoto` | `isNativePlatform()` y `getPlatform()==='android'` para álbum |
| `capacitor-health` | `data/healthBridge.ts:97` (dinámico) | `isHealthAvailable`, `checkHealthPermissions`, `requestHealthPermissions`, `queryAggregated` | `isNativePlatform()` → bridge nulo en web (`:172-173`) |
| Config nativa | `gymlab-app/capacitor.config.ts:4,10-28` | `appId com.gymlab.app`, `webDir dist`, plugins `SplashScreen`/`StatusBar` (sin import JS) | — |

### 1.3 P2 — Contrato de `SharedPreferences` y snapshot

**Regla de oro verificada:** no hay lectura de IndexedDB/Dexie desde nativo ni de `SharedPreferences` desde JS; todo cruza por plugins. El nativo **sí** escribe y lee sus propias prefs entre servicios/worker/plugins.

#### 1.3.1 Archivos/keys de `SharedPreferences` compartidos o nativos

| Prefs (archivo) | Clave | Tipo / default | Escribe | Lee | Fuente de verdad |
|---|---|---|---|---|---|
| `gymlab_widget` (`WidgetRender.java:22`) | `steps` (`:23`) | `int` / `0` (`:157,275`) | JS vía `GymLabWidget.update` → `saveSnapshot` (`:131-146`); nativo `saveSteps` (`:109-113`), `recordLiveRender` (`:187-207`) | `WidgetRender.resolve` (`:271-276`), `snapshotForToday` (`:151-162`), providers/worker/servicio | Compartida: JS/Dexie es dueño del dato de usuario; el worker/servicio nativo solo escribe pasos de Health Connect/sensor |
| `gymlab_widget` | `goal` (`:24`) | `int` / `DEFAULT_GOAL=10000` (`:32,158,191,203,275,288`) | JS `buildWidgetSnapshot` (`widgetBridge.ts:38`, fallback `DEFAULT_STEPS_GOAL=7000`) → `saveSnapshot` (`:143`); nativo `recordLiveRender` (`:203`, fallback 10000) | `WidgetRender` (`:111,158,191,275,288`), `LiveStepsText.body` vía `currentValues` (`:544`) | JS para el valor normal; nativo inventa 10000 si falta (drift H2/H3) |
| `gymlab_widget` | `date` (`:25`) | `String` `YYYY-MM-DD` local / `null` | JS snapshot (`widgetBridge.ts:39`) y nativo (`WidgetRender.java:144,204`); `saveSteps` usa `todayLocalDate()` (`:113`) | Guarda de día: `resolve` exige `date==hoy` si no `steps=0` (`:273,287`); `snapshotForToday` (`:151-162`) | JS al empujar; nativo al refrescar; mismo formato |
| `gymlab_widget` | `strideCm` (`:27`) | `float` / `70f` (`:34,144,159,205,274,289`) | JS (`widgetBridge.ts:16,35,40`) y nativo preserva/valida | `WidgetRender` para km (`:299-301`) | JS/Dexie (`stepRepo.getStrideLengthCm`, `stepRepo.ts:93-98`); nativo conserva último valor |
| `gymlab_widget` | `updatedAt` (`:26`) | `long` ms / `0L` (`:161,206`) | Nativo (`saveSnapshot`, `recordLiveRender`); JS no lo envía | `WidgetRender.snapshotForToday` (`:161`) como referencia de base del servicio | Nativo (reloj del dispositivo) |
| `gymlab_widget` | `liveSteps` (`:30`) | `int` clamp ≥0 / `0` (`:171`) | Solo nativo: `recordLiveTotal` (`:176-180`), `recordLiveRender` (`:199-207`) | `liveStepsToday` (`:167-172`), piso `stepsForSnapshotSave` (`:120-128`), reset `clearLiveTotal` (`:213-225`) | Nativo (servicio en vivo); se limpia en reset de fábrica |
| `gymlab_widget` | `liveDate` (`:31`) | `String` `YYYY-MM-DD` / `null` | Solo nativo (`:179,201`) | `liveStepsToday` (`:170`) | Nativo |
| `gymlab_live_steps` (`LiveSteps.kt:15`) | `enabled` (`:16`) | `boolean` / `false` (`:19-24`) | JS vía plugin `enable/disable/clearData` (`GymLabLiveStepsPlugin.kt:72-73,79,98`) | `LiveStepsService.start`, `LiveStepsBootReceiver` (`LiveStepsReceivers.kt:16`), `GymLabLiveStepsPlugin.kt:24-31`, `WidgetSyncWorker.kt:29` | JS (decisión de ajustes); nativo persiste |
| `gymlab_live_steps` | `lang` (`:17`) | `String` `"es"|"en"` / `"es"` (`:27-30`) | JS vía `setLanguage({lang})` (`gymlab-app/src/hooks/useLiveStepsLanguage.ts:9-12` → `liveStepsBridge.ts:132-139` → `GymLabLiveStepsPlugin.kt:87-92`) | `LiveStepsService.currentNotification` (`:528`), `ensureChannelOnce` (`:121,519-523`), `refreshLanguage` (`:734-742`) | JS empuja `i18n.language`; nativo normaliza `raw=="en" → "en"` si no `"es"` (`LiveStepsRender.kt:100`) y persiste |
| `gymlab_live_steps_samples` (`LiveStepsSamples.kt:13-14`) | `samples` | `String` `horaMs:contador;…` / `null` (`:120-137`) | Solo nativo (`:26-32`, servicio `:491-493`) | Solo nativo (`:19-24` al arrancar servicio); JS solo lo limpia vía `clearData` (`GymLabLiveStepsPlugin.kt:101`) | Nativo |
| `gymlab_telemetry` (`NativeTelemetry.java:15`) | `consent` (`:16`) | `boolean` / `false` (`:26-27`) | JS vía `GymLabSettings.setTelemetryConsent({enabled})` (`gymlab-app/src/data/appSettings.ts:37-44` → `GymLabSettingsPlugin.java:98-102`) | `GymLabApplication.onCreate` (`GymLabApplication.java:12`) → `NativeTelemetry.initIfConsented` (`:31-33`); toggle `setConsent` (`:36-45`) | JS (gate calculado en `lib/telemetry.ts:44-49,146-150`); nativo confía en el booleano |
| `gymlab_widget_debug` (`WidgetRender.java:36`) | `steps` (`:37`) | `int` / ausente; solo debug (`:79-94`) | Solo nativo (broadcast debug E2E `StepsWidgetProvider.java:16,48-54`) | `WidgetSyncWorker.kt:54` | Nativo, solo builds debug |

#### 1.3.2 Snapshot JSON (`WidgetSnapshot`) campo a campo

| Campo TS (`widgetBridge.ts:6-13`) | Tipo TS | Emisor / guardas JS | Receptor Java | Default/guardas nativos | Unidad / formato |
|---|---|---|---|---|---|
| `steps` | `number` | `buildWidgetSnapshot` redondea y clampa ≥0; no finitos → 0 (`widgetBridge.ts:33,37`) | `call.getInt("steps")` (`GymLabWidgetPlugin.java:13`); `saveSnapshot` (`WidgetRender.java:131-146`) | `clampSteps` ≥0 (`WidgetRender.java:61,287`); `stepsForSnapshotSave` (piso live, `:120-128`) | pasos enteros |
| `goal` | `number` | `Math.round`; si no finito o ≤0 → `DEFAULT_STEPS_GOAL` 7 000 (`widgetBridge.ts:34,38`) | `call.getInt("goal")` (`GymLabWidgetPlugin.java:14`) | `goal<=0` → `DEFAULT_GOAL` **10 000** (`WidgetRender.java:32,288`) | pasos/día enteros |
| `date` | `string` | `toLocalDateStr()` fecha local `YYYY-MM-DD` (`gymlab-app/src/domain/dates.ts:5-7`; host `useWidgetSyncHost.ts:14,23,38`) | `call.getString("date")` (`GymLabWidgetPlugin.java:15`) | Compara contra `todayLocalDate()` `SimpleDateFormat("yyyy-MM-dd", Locale.US)` (`WidgetRender.java:99-105,273`); si no es hoy muestra 0 | `YYYY-MM-DD` local |
| `strideCm` | `number` | `Number.isFinite && >0` si no `70` (`widgetBridge.ts:16,35,40`) | `call.getDouble("strideCm")` (`GymLabWidgetPlugin.java:16`); ausente → `0f` (`:22`) | `strideCm>0 ? : 70f` (`WidgetRender.java:34,289,300`) | centímetros (float); km = pasos×cm/100/1000 |

**Estado del contrato:** los 4 campos coinciden hoy en nombre y tipo JSON, pero **no existe fixture ni test que lo garantice**: `widgetBridge.test.ts` mockea `registerPlugin` y `buildWidgetSnapshot`; `WidgetRenderTest.java` nunca lee el `PluginCall` ni las prefs. Renombrar `strideCm` en Java, o cambiar `update` por otro `@PluginMethod`, deja el push fallando en silencio porque `pushWidgetSnapshot` traga el error (`widgetBridge.ts:47-51`).

### 1.4 P2 — Deep links e intents

| Eslabón | Evidencia | Comportamiento |
|---|---|---|
| Manifest (declaración) | `gymlab-app/android/app/src/main/AndroidManifest.xml:41-59,46,53-58` | `MainActivity` `launchMode="singleTask"`; intent-filter `VIEW` + `DEFAULT` + `BROWSABLE` con `scheme=com.gymlab.app`, `host=pasos` (`:57`) |
| Nativo (emisor) | `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:43,315-324` | `PASSOS_URL = "com.gymlab.app://pasos"` (`:43`); `openAppIntent` crea `Intent(MainActivity)` `ACTION_VIEW` con `Uri.parse(PASSOS_URL)` (`:316-319`), `FLAG_ACTIVITY_NEW_TASK|SINGLE_TOP` y `PendingIntent` inmutable/update current (`:320-323`); se usa en ambos widgets (`:251,260`) y en la notificación del servicio en vivo (`LiveStepsService.kt:534`) |
| TS (parser) | `gymlab-app/src/data/widgetDeepLinks.ts:3,8-22` | `WIDGET_PASSOS_URL` (`:3`); `extractWidgetRoute` exige `protocol === 'com.gymlab.app:'` (`:8,14`), normaliza host minúsculas, acepta `host==='pasos'` o `host==='' && path==='/pasos'` y una sola barra final (`:15-19`); resto `null` |
| TS (consumidor) | `gymlab-app/src/hooks/useWidgetDeepLinks.ts:17-29` | Solo Android (`:17`); `App.getLaunchUrl()` en arranque frío (`:23`) y `App.addListener('appUrlOpen')` en caliente (`:26`); navega con `replace` a `/pasos` (`:19-20`) |
| Router | `gymlab-app/src/app/router.tsx:56,86` | `StepsPage` lazy (`:56`) en `path="pasos"` (`:86`) |
| Tests | `gymlab-app/tests/unit/data/widget/widgetDeepLinks.test.ts:6-45`; `gymlab-app/tests/unit/hooks/widget/useWidgetHosts.test.tsx:262-311` | Prueban el parser puro y la navegación con plugin mockeado (lanzamiento frío, `appUrlOpen`, rechazo de scheme/host ajenos). No leen `AndroidManifest.xml` ni `WidgetRender.PASSOS_URL` |

**Riesgo concreto:** cambiar el host/scheme en el manifest (p. ej. `gymlab.app://pasos`), o agregar un deep link nuevo, exige tocar 4 lugares (manifest, `WidgetRender.PASSOS_URL`, `widgetDeepLinks.ts`, ruta del router) y **ningún test falla** si se olvida uno; `WIDGET_PASSOS_URL` de TS solo lo usan los tests (`widgetDeepLinks.test.ts:4,8`), no producción.

### 1.5 P2 — Reglas de producto y defaults nativos duplicados del dominio TS

| Regla | TS (fuente de verdad de producto) | Nativo (duplicado) | ¿Coincide hoy? |
|---|---|---|---|
| Meta por defecto | `DEFAULT_STEPS_GOAL = 7_000` (`gymlab-app/src/domain/stepsTracker.ts:9`), `stepRepo.getGoal` fallback (`gymlab-app/src/data/repositories/dexie/stepRepo.ts:84-87`), `buildWidgetSnapshot` (`gymlab-app/src/data/widgetBridge.ts:38`), `useStepData` loading (`gymlab-app/src/hooks/useStepData.ts:20`) | `DEFAULT_GOAL = 10_000` (`gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:32`), usado en `saveSteps` (`:111`), `snapshotForToday` (`:158`), `recordLiveRender` (`:191,203`), `resolveValues` (`:275,288`); documentado en `LiveStepsText.kt:12-13` | **No** (drift real) |
| Zancada por defecto | `defaultStrideFromHeight` → 70 cm (`stepsTracker.ts:22-23`); `DEFAULT_WIDGET_STRIDE_CM=70` (`widgetBridge.ts:16`); cardio 70 (`useCardioTracking.ts:40`) | `DEFAULT_STRIDE_CM = 70f` (`WidgetRender.java:34`, usado `:112,159,192,274,289,300`) | Sí (3 copias de 70) |
| Calorías | `calculateCalories = steps * 0.04` sin redondear (`stepsTracker.ts:17`) | `caloriesForSteps = Math.round(steps * 0.04f)` (`WidgetRender.java:294-295`); `LiveStepsText.body` muestra entero (`LiveStepsText.kt:14-21`) | Fórmula sí; redondeo es decisión de presentación solo en nativo |
| Distancia | `calculateDistance = steps*strideCm/100/1000` (`stepsTracker.ts:12-13`) | `distanceKmForSteps = steps*stride/100f/1000f` (`WidgetRender.java:299-301`) | Sí |
| % de meta | `StepCircularProgress` `clampPercent(Math.round(steps/safeGoal*100))` con `safeGoal=goal>0?goal:1` (`gymlab-app/src/components/steps/StepCircularProgress.tsx:27-28`); `StepWeekStrip` `done = goal>0 && steps>=goal`, `pct = steps/goal*100` (`gymlab-app/src/components/steps/StepWeekStrip.tsx:68-69`) | `met = steps >= goal` (`WidgetRender.java:357`); `fillPct = min(100, round(steps*100/goal))` (`:358`); `displayPct = round(steps*100/goal)` (`:359`) | Equivalente salvo `goal<=0`: nativo sustituye por 10 000 y TS por `safeGoal=1`/0 |
| Guarda de día | `toLocalDateStr()` local (`dates.ts:5-7`); día local en `useWidgetSyncHost.ts:14,23,38` y `usePhotoRestore.ts:27` (UTC, bug) | `WidgetRender.localDateOf`/`todayLocalDate` (`WidgetRender.java:99-105`), guarda `fresh` → 0 si `date!=hoy` (`:273,287`); `HealthStepsReader` `LocalDate.now(zone)` (`HealthStepsReader.kt:47-48,80-82,213-214`); `LiveStepsRender.msUntilNextLocalMidnight` (`LiveStepsRender.kt:24-28`) y `shouldApplyBase` (`LiveStepsRender.kt:83-84`; usado en `LiveStepsService.kt:356`) | Local sí; `usePhotoRestore` no |
| Piso del total en vivo | No existe en TS; el servicio es Android-only | `stepsForSnapshotSave` (`WidgetRender.java:120-128`), `recordLiveRender` (`:187-207`), `LiveStepsTotal.dayTotal` (`gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsTotal.kt:29-52`) | Regla exclusiva nativa; el push JS no debe bajarla mientras corre el servicio (documentado `widgetBridge.ts:1-2`, `WidgetRender.java:116-119`) |
| Formato de número | `formatStepNumber` usa `en-GB`/`es-AR` (`gymlab-app/src/lib/intl.ts:34-35`) | Widget usa `Locale.US` siempre (`WidgetRender.java:305-307,310-312`); notificación usa `Locale.US` + `.`/`,` según idioma (`LiveStepsText.kt:16-21`) | Decisión de copy del widget (inglés fijo, `strings.xml:13-20`), no bug |
| Idioma de notificación | `AppLanguage = 'es'|'en'` (`domain/onboarding.ts:30`), default producto `'en'` (`domain/settings.ts:61-62`), `i18n` arranca en `'es'` hasta `applyLanguage` (`i18n/index.ts:32-33,41-49`) | `LiveSteps.language` default `"es"` (`LiveSteps.kt:27-30`); `normalizeLanguage(raw) = raw=="en" ? "en" : "es"` (`LiveStepsRender.kt:100`); `LiveStepsText.isEnglish = lang=="en"` (`LiveStepsText.kt:8`) | Default diverge; normalización frágil ante locales con región |
| Copy/widget labels | App bilingüe; widget decide inglés fijo | `strings.xml:13-20` (`STEPS/KCAL/KM`, nombres `GymLab · Steps`) y `Locale.US` (`WidgetRender.java:304-312`) | Decisión de producto documentada en `strings.xml:13` |

### 1.6 PWA / web-only: qué existe solo en web, qué hace en nativo y cómo degrada

| Capacidad | Implementación web/PWA | En nativo (Android/iOS) | Evidencia |
|---|---|---|---|
| Service worker/PWA | `vite-plugin-pwa` precache shell+JSON (`vite.config.ts:79-153`); registro con `registerServiceWorker`; actualización `autoUpdate` + polling 30 min/visibilidad; `vite:preloadError` recarga una vez por sesión (`main.tsx:18-23`) | No registra SW (`serviceWorker.ts:111,116-123`); limpia registros/caches legacy (`:33-59`); assets locales | `gymlab-app/src/lib/serviceWorker.ts:110-142` · `gymlab-app/vite.config.ts:79-84` · `gymlab-app/src/main.tsx:18-23,33` |
| Notificaciones locales | `NULL_BACKEND` no-op (`checkPermission→denied`, `schedule` no-op) | `@capacitor/local-notifications` real (`localNotificationsBackend.ts:36-71`) | `gymlab-app/src/data/localNotificationsBackend.ts:73-90` |
| Alerta de descanso | `getRestAlertBridge` devuelve bridge con `isNative:false`; `planRestAlert` no programa | Bridge nativo con permiso/exactitud | `gymlab-app/src/data/restAlertBridge.ts:83-85` · `gymlab-app/src/domain/restAlert.ts:40-46` |
| Salud/pasos | `getHealthBridge` → `createNullBridge` (`isAvailable:false`, sin permiso) | `capacitor-health` + plugin local `GymLabHealth` | `gymlab-app/src/data/healthBridge.ts:164-173` |
| Widget de pasos | `pushWidgetSnapshot` no-op si `getPlatform()!=='android'`; `useWidgetSyncHost` no escucha foreground | Plugin `GymLabWidget` + widget providers/worker | `gymlab-app/src/data/widgetBridge.ts:45-51` · `gymlab-app/src/hooks/useWidgetSyncHost.ts:31` |
| Widget en vivo | Todos los métodos `call()` devuelven `LIVE_STEPS_UNAVAILABLE`; `getPermissionState` `unavailable` | Plugin `GymLabLiveSteps` + servicio foreground | `gymlab-app/src/data/liveStepsBridge.ts:78-139` |
| Deep link widget | `useWidgetDeepLinks` no registra nada fuera de Android | Manifest + `MainActivity` + Capacitor App | `gymlab-app/src/hooks/useWidgetDeepLinks.ts:17` |
| Ajustes del sistema | `canOpenSystemSettings()` false; todos devuelven false/''/null | Plugin `GymLabSettings` | `gymlab-app/src/data/appSettings.ts:22-94` |
| Backup | `<a download>` con Blob (`downloadBackup`) | Cache + `Share.share` (`downloadNative`) | `gymlab-app/src/data/backup.ts:114-144` |
| Compartir imagen de sesión | Web Share API con fallback descarga | `Filesystem.writeFile(Cache)` + `Share.share` | `gymlab-app/src/lib/shareImage.ts:37-59` |
| Guardar en galería | `<a download>` por foto | `@capacitor-community/media` (`Media.savePhoto`, álbum solo Android) | `gymlab-app/src/lib/saveToGallery.ts:25-56` |
| Captura de foto | `<input type=file>` | `@capacitor/camera` (`takePhoto`/`chooseFromGallery`) | `gymlab-app/src/lib/photoCapture.ts:32-39` · `gymlab-app/src/pages/ProgressPhotosPage.tsx:83-90` |
| Hápticas | `navigator.vibrate` si existe y no `reduced-motion` | `@capacitor/haptics` | `gymlab-app/src/lib/haptics.ts:24-36,45-59,88-98` |
| Cardio GPS | `isGpsModeAvailable('web', hasGeolocation)` | GPS deshabilitado en nativo (sin permiso de ubicación); DeviceMotion | `gymlab-app/src/hooks/useCardioTracking.ts:31-37` · `gymlab-app/src/domain/cardio.ts:49-50` |
| Botón back físico | No registra listener | `App.addListener('backButton')` | `gymlab-app/src/hooks/useHardwareBack.ts:12-27` |
| Restauración de foto | Listener `appRestoredResult` se registra igual (sin guard) | `App.addListener('appRestoredResult')` | `gymlab-app/src/hooks/usePhotoRestore.ts:17-43` |
| Cloudflare Worker | Sirve SPA/assets en `app.gymlab.dev` (no plataforma nativa) | No aplica | `gymlab-app/src/worker/index.ts:7-10` |

**iOS (proyecto incompleto):** la mayoría de los guards son `getPlatform()==='android'`, así que widget, widget en vivo, deep link de widget, `GymLabSettings` y `gymlab-health`-background degradan a no-op; pero `isNativePlatform()` sí es true en iOS y habilita cámara/galería (`photoCapture.ts:12`, `ProgressPhotosPage.tsx:84`), `Media` (`saveToGallery.ts:41`), `Share`/`Filesystem` (`backup.ts:131`, `SessionImageExport.tsx:145,172`) y `capacitor-health` (`healthBridge.ts:173`), sin que existan permisos/Info.plist verificados en este alcance. Es una asimetría a tener en cuenta al ampliar iOS.

### 1.7 Diagrama de la frontera web↔nativo

```mermaid
flowchart LR
  subgraph WEB["WebView JS (src/)"]
    UI["components/ · pages/"]
    HOOKS["hooks/ (12 tocan Capacitor)"]
    LIB["lib/ (5 tocan @capacitor)"]
    DATA["data/ (9 tocan @capacitor; 5 registerPlugin)"]
    DOMAIN["domain/ (puro; 1 comentario)"]
    SW["serviceWorker.ts (solo web)"]
    UI --> HOOKS
    UI --> LIB
    UI --> DATA
    HOOKS --> DATA
    HOOKS --> LIB
    LIB --> DOMAIN
    DATA --> DOMAIN
    SW -. "solo si !isNativePlatform()" .-> PWA["SW + Cache API (web)"]
  end

  subgraph BRIDGE["Puentes Capacitor (registerPlugin)"]
    W["GymLabWidget.update"]
    L["GymLabLiveSteps: getStatus/getPermissionState/requestPermission/enable/disable/clearData/setLanguage"]
    S["GymLabSettings: openNotificationSettings/getManufacturer/openBatterySettings/isIgnoringBatteryOptimizations/setTelemetryConsent"]
    H["GymLabHealth: getBackgroundReadStatus/requestBackgroundRead/readStepsByHour"]
    OFF["@capacitor/{app,camera,filesystem,share,haptics,local-notifications} + capacitor-health + @capacitor-community/media"]
  end

  subgraph NATIVE["Android nativo (22 archivos)"]
    WP["GymLabWidgetPlugin.java"]
    LP["GymLabLiveStepsPlugin.kt"]
    SP["GymLabSettingsPlugin.java"]
    HP["GymLabHealthPlugin.kt"]
    WR["WidgetRender.java"]
    LV["LiveSteps.kt / LiveStepsService.kt / LiveStepsRender.kt / LiveStepsText.kt"]
    HS["HealthStepsReader.kt / LiveStepsTotal.kt"]
    TEL["NativeTelemetry.java + GymLabApplication"]
    WL["WidgetSyncWorker.kt + WidgetSyncScheduler.kt + StepsWidgetProvider.java (cada 15 min)"]
    MAIN["MainActivity.java + AndroidManifest.xml"]
  end

  subgraph PREFS["SharedPreferences"]
    PW["gymlab_widget (steps,goal,date,updatedAt,strideCm,liveSteps,liveDate)"]
    PL["gymlab_live_steps (enabled,lang)"]
    PS["gymlab_live_steps_samples (samples)"]
    PT["gymlab_telemetry (consent)"]
    PD["gymlab_widget_debug (steps, solo debug)"]
  end

  DATA --> W --> WP --> WR
  DATA --> L --> LP --> LV
  DATA --> S --> SP --> TEL
  DATA --> H --> HP --> HS
  DATA --> OFF --> WP
  WR --> PW
  WR --> PD
  LV --> PW
  LV --> PL
  LV --> PS
  TEL --> PT
  WL --> WR
  WL --> HS
  LV --> HS
  MAIN -->|"deep link com.gymlab.app://pasos"| UI
  WR -->|"openAppIntent (widget/notificación)"| MAIN
  MAIN -->|"appUrlOpen / getLaunchUrl"| HOOKS
```

---

## 2. Hotspots y propuestas

### H1 — Chequeos de plataforma y plugins dispersos en UI/hooks/lib/data (06 P1 re-verificado)

**(a) Re-verificación de 06 P1:** el hallazgo se confirma y empeora el recuento: 06 reportaba 31 archivos; hoy son **35** (106 líneas), 31 importan `@capacitor/*`; 5 componentes/páginas importan directo y 2 más dependen de `lib/photoCapture`; 12 hooks; 9 `data`; 5 `lib`; `RestTimerOptions` sigue recibiendo `isNativePlatform` como prop. Los 4 plugins locales siguen registrados en `MainActivity.java:12-19` y los nombres coinciden.

**(b) Evidencia exhaustiva:** ver §1.1 y §1.1.2. Puntos críticos: `gymlab-app/src/components/workout/RestTimer.tsx:6-7,97-104` (listener nativo en componente), `gymlab-app/src/components/workout/RestTimerOptions.tsx:25,43,144` (prop), `gymlab-app/src/pages/AjustesPage.tsx:6,38` (`App.getInfo` en página), `gymlab-app/src/components/session/SessionImageExport.tsx:3,145,172,192` (core en componente), `gymlab-app/src/components/settings/PermissionsSection.tsx:7,49,89` (core en componente), `gymlab-app/src/lib/photoCapture.ts:3,12` (`@capacitor/camera` eagerly importado por páginas/componentes que solo necesitan el booleano), `gymlab-app/src/lib/shareImage.ts:4-5` y `gymlab-app/src/lib/saveToGallery.ts:4-5` (plugins importados en libs consumidas por componentes), `gymlab-app/src/data/backup.ts:5-7,118-131` (plugins dentro de un orquestador de datos).

**(c) Escenario de fallo concreto:** en web/PWA, `ProgressPhotosPage.tsx:84` y `AvatarPicker.tsx:126` preguntan `isNativePlatform()` importado de `lib/photoCapture.ts:12`; ese módulo importa `Camera` de `@capacitor/camera` en su top-level (`photoCapture.ts:2-3`), así que cualquier ruta que muestre `/perfil` o `/progreso-fotos` carga el plugin de cámara aunque el usuario solo use el `<input type=file>`; si el plugin no está disponible (build web mínimo, test que mockea `@capacitor/core` sin `@capacitor/camera`, o futura plataforma sin cámara), el import del módulo falla antes de que el guard pueda devolver `false`. Igual patrón con `SessionImageExport.tsx:3` (core directo) y `RestTimer.tsx:6-7` (registra `App.addListener` en el efecto del componente; si un test/render nativo mockea solo `@capacitor/core` y no `@capacitor/app`, el render revienta en `App.addListener`). Además, la prop booleana `isNativePlatform` de `RestTimerOptions.tsx:25,43` desacopla la UI del hook real: un call site futuro que omita la prop deja `isNative` en `undefined` y `RestAlertNotice` recibe un valor falsy sin error de compilación (`RestTimerOptions.tsx:144`).

**(d) Refactor propuesto — `src/platform/` como única capa Capacitor:**

Forma objetivo:

```text
gymlab-app/src/platform/
├── platformAdapter.ts       # PlatformAdapter: isNative(), platform(): 'android'|'ios'|'web',
│                            # onAppStateChange(cb), onUrlOpen(cb), getLaunchUrl(),
│                            # exitApp(), onBackButton(cb), getAppInfo(), onAppRestored(cb)
├── capabilities.ts          # PlatformCapabilities tipadas (notifications, health, widget,
│                            # liveSteps, systemSettings, camera, gallery, share, haptics,
│                            # gps, serviceWorker, backupDelivery, widgetDeepLink)
├── files.ts / camera.ts / notifications.ts / health.ts  # puertos tipados por capacidad
└── index.ts                 # instancia por defecto + factory inyectable para tests
```

- `components/**` y `pages/**` **no** importan `@capacitor/*` ni `isNativePlatform`: consumen hooks (`usePlatformCapability('camera')`) o props ya resueltas por hooks de aplicación.
- Los bridges (`data/appSettings.ts`, `data/widgetBridge.ts`, etc.) dejan de importar `Capacitor` y reciben/usan `PlatformAdapter`; los listeners de `App` pasan a `platformAdapter` (un solo lugar con cleanup robusto).
- `lib/photoCapture.ts` separa `isNativePlatform` de la importación de `Camera` (import dinámico dentro de la función o adapter), de modo que las páginas no cargan cámara para decidir UI.
- `lib/serviceWorker.ts`, `lib/haptics.ts`, `lib/shareImage.ts`, `lib/saveToGallery.ts` usan `PlatformAdapter` inyectado.

Migración paso a paso (commits pequeños, cada uno verde):
1. **Solo adapter + tests:** crear `platform/platformAdapter.ts` con implementación Capacitor y doble `fakePlatform()`; tests unitarios de cada método (sin tocar consumidores).
2. **Guardrail primero:** añadir a `gymlab-app/scripts/architecture-audit.mjs` métricas/reglas: `uiToCapacitor`, `pagesToCapacitor`, `hooksToCapacitor` (allowlist temporal), y fallar si `components/**` o `pages/**` importan `@capacitor/*` (objetivo 0).
3. **UI directa:** migrar `AjustesPage.tsx` (`getAppInfo` por adapter/hook), `StepsPage.tsx` (`canConnect` desde capability), `PermissionsSection.tsx` (capability `systemSettings`), `SessionImageExport.tsx` (`shareTarget`/`mediaGallery` capability), `RestTimer.tsx` (listeners por `platformAdapter.onAppStateChange`/`onResume`), y eliminar `isNativePlatform` de `RestTimerOptions.tsx` reemplazándolo por `canScheduleRestAlert` derivado del hook `useRestAlert` (que ya devuelve `isNative`).
4. **Hooks:** sustituir `Capacitor` directo en los 12 hooks por `platformAdapter`/capabilities (`useWidgetDeepLinks`, `useWidgetSyncHost`, `useHealthSyncHost`, `useHardwareBack`, `useNotifications`, `useRestAlert`, `useLiveSteps`, `useHealthBackgroundPermission`, `useHealthSync`, `useActiveSession`, `useCardioTracking`, `usePhotoRestore`).
5. **Libs/data:** `photoCapture`, `shareImage`, `saveToGallery`, `haptics`, `serviceWorker`, `backup` usan adapter; los `registerPlugin` quedan solo en `data/bridges/*` o `platform/*`.
6. **Cierre:** bajar allowlist a 0 y borrar excepciones.

Tests existentes que protegen el comportamiento: `gymlab-app/tests/unit/hooks/widget/useWidgetHosts.test.tsx:116-221,262-311`; `gymlab-app/tests/unit/hooks/widget/useLiveSteps.test.tsx:91-135,137-270`; `gymlab-app/tests/unit/hooks/pasos/useHealthSync.test.ts:109-207`; `gymlab-app/tests/unit/hooks/pasos/useHealthSyncHost.test.ts:80-190`; `gymlab-app/tests/unit/pantallas/widget/permissionsSectionLiveWidget.test.tsx:111-334`; `gymlab-app/tests/unit/pantallas/cuerpo/photoCapture.test.ts:38-46,65-110`; `gymlab-app/tests/unit/pantallas/cuerpo/saveToGallery.test.ts:36-90`; `gymlab-app/tests/unit/data/copias/backup.test.ts` (mock `@capacitor/core` en `:74-94`). Tests nuevos: regla de arquitectura (imports prohibidos), `platformAdapter` con dobles, test de que `photoCapture` no importa `@capacitor/camera` hasta `capturePhoto` (mock de módulo no cargado), render de `RestTimer`/`AjustesPage`/`StepsPage` en web con adapter falso sin plugins.

**(e) Esfuerzo / riesgo / beneficio:** **M** (2–4 días) · riesgo **bajo–medio** (regresiones de listeners/cleanup y tests que mockean `@capacitor/core`; mitigado por guardrail y dobles del adapter) · beneficio **alto**: una sola frontera para web/nativo/iOS, tests de UI sin plugins reales, y base para el contrato de H2.

---

### H2 — Contrato web↔nativo sin fuente única ni test cruzado (06 P2 re-verificado)

**(a) Re-verificación de 06 P2:** confirmado. El contrato sigue repartido en `widgetBridge.ts`/`liveStepsBridge.ts`/`healthBridge.ts`/`appSettings.ts`/`localNotificationsBackend.ts`, los `GymLab*Plugin`, `WidgetRender.java`, `LiveSteps*.kt`, `AndroidManifest.xml`, `strings.xml` y `router.tsx`. Los 4 plugins existen y los nombres/métodos coinciden **hoy**, pero no hay ningún test que cruce lados. Los 14 tests JS que mockean `@capacitor/core` y los 15 archivos JVM (133 `@Test`) prueban cada lado por separado; los JVM no instancian los plugins ni leen prefs, y solo 2 de 4 nombres de plugin están pineados en JS (`widgetBridge.test.ts:24-30`, `liveStepsBridge.test.ts:61-73`).

**(b) Evidencia exhaustiva:**
- Plugins/métodos/payloads: §1.2 (tabla completa); `registerPlugin` en `gymlab-app/src/data/appSettings.ts:19`, `gymlab-app/src/data/healthBackgroundBridge.ts:19`, `gymlab-app/src/data/healthBridge.ts:79`, `gymlab-app/src/data/liveStepsBridge.ts:62`, `gymlab-app/src/data/widgetBridge.ts:23`; anotaciones en `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabWidgetPlugin.java:9`, `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabSettingsPlugin.java:18`, `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabHealthPlugin.kt:28`, `gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabLiveStepsPlugin.kt:16-19`; registro nativo en `gymlab-app/android/app/src/main/java/com/gymlab/app/MainActivity.java:12-19`.
- Prefs/keys/defaults/tipos: §1.3 (`gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:22-37,131-146,151-172,187-225,271-291`; `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveSteps.kt:15-38`; `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsSamples.kt:13-14,19-29,120-137`; `gymlab-app/android/app/src/main/java/com/gymlab/app/NativeTelemetry.java:15-16,26-45`; `gymlab-app/src/data/widgetBridge.ts:6-20,25-42`; `gymlab-app/src/data/liveStepsBridge.ts:39-47,132-139`; `gymlab-app/src/data/appSettings.ts:7-16,37-44`).
- Deep link: §1.4 (`gymlab-app/android/app/src/main/AndroidManifest.xml:53-58`, `WidgetRender.java:43,315-324`, `widgetDeepLinks.ts:3,8-22`, `useWidgetDeepLinks.ts:17-29`, `router.tsx:56,86`).
- Tests existentes que bordean el contrato: `gymlab-app/tests/unit/data/widget/widgetBridge.test.ts:24-30,33-109` (nombre y snapshot JS, mock del plugin); `gymlab-app/tests/unit/data/widget/liveStepsBridge.test.ts:61-73,109-297`; `gymlab-app/tests/unit/data/widget/widgetDeepLinks.test.ts:6-45`; `gymlab-app/tests/unit/data/ajustes/appSettings.test.ts:29-80`; `gymlab-app/tests/unit/data/pasos/healthBridge.test.ts:36-260`; `gymlab-app/tests/unit/data/pasos/healthSyncController.test.ts:67-510`; `gymlab-app/tests/unit/data/pasos/stepsSync.test.ts:55-340`; `gymlab-app/tests/unit/hooks/pasos/useHealthSync.test.ts:109-325`; `gymlab-app/tests/unit/hooks/pasos/useHealthSyncHost.test.ts:56-190`; `gymlab-app/tests/unit/hooks/widget/useLiveSteps.test.tsx:91-283`; `gymlab-app/tests/unit/hooks/widget/useWidgetHosts.test.tsx:116-311`; `gymlab-app/tests/unit/hooks/widget/useLiveStepsLanguage.test.tsx:34-60`; `gymlab-app/tests/unit/data/ajustes/factoryResetLiveWidget.test.ts:83-135`; `gymlab-app/tests/unit/pantallas/widget/permissionsSectionLiveWidget.test.tsx:111-334`; `gymlab-app/tests/unit/data/notificaciones/localNotificationsBackend.test.ts:41-160`; `gymlab-app/tests/unit/data/copias/backup.test.ts`; `gymlab-app/tests/unit/data/notificaciones/restAlertBridge.test.ts`; `gymlab-app/tests/unit/pantallas/cuerpo/photoCapture.test.ts`; `gymlab-app/tests/unit/pantallas/cuerpo/saveToGallery.test.ts`. JVM: `gymlab-app/android/app/src/test/java/com/gymlab/app/WidgetRenderTest.java:18` (23 tests de helpers puros), `LiveStepsRenderTest.kt` (14), `LiveStepsTextContractTest.kt:8-17`, `LiveStepsTotalTest.kt` (16), etc. **Ninguno lee el fixture del otro lado.**

**(c) Escenario de fallo concreto (traza completa):** instalación nueva, usuario coloca el widget. `StepsWidgetProvider.onEnabled` agenda `WidgetSyncScheduler.enqueueImmediate` (`StepsWidgetProvider.java:21-22`); `WidgetSyncWorker.doWork` lee pasos de Health Connect (`WidgetSyncWorker.kt:54-55`) y llama `WidgetRender.saveSteps(context, steps, today)` (`WidgetSyncWorker.kt:62`). Si el snapshot aún no recibió push de la WebView (o el push falló porque el plugin se renombró/movió), `saveSteps` lee `prefs.getInt(KEY_GOAL, DEFAULT_GOAL)` con `DEFAULT_GOAL=10_000` (`WidgetRender.java:32,111`) y llama `saveSnapshot(..., goal, ...)` (`:113`). El widget pinta `displayPct = round(steps*100/goal)` (`:359`) y la notificación en vivo usa `currentValues`/`WidgetRender.resolveValues` (`LiveStepsService.kt:544`, `LiveStepsText.kt:15`): con 4 321 pasos muestra **43 %** y color `widget_accent`; la app, con `stepRepo.getGoal()` fallback `DEFAULT_STEPS_GOAL=7_000` (`stepRepo.ts:84-87`, `useStepData.ts:20`), muestra **62 %** y meta cumplida en `StepCircularProgress.tsx:28`. Cuando la WebView logra empujar, `buildWidgetSnapshot` manda `goal` 7 000 (`widgetBridge.ts:38`) y `saveSnapshot` lo corrige (`WidgetRender.java:143`); pero si el nombre del método/campo se desincronizó, `pushWidgetSnapshot` traga el rechazo (`widgetBridge.ts:47-51`), el snapshot queda con 10 000 para siempre y **ninguna suite falla**: JS mockea `registerPlugin`, JVM nunca ejecuta `GymLabWidgetPlugin` ni lee `gymlab_widget`. El mismo silencio aplica a `strideCm`: si se renombra en Java, `getDouble("strideCm")` devuelve null (`GymLabWidgetPlugin.java:16,22`) y `WidgetRender` cae a 70 cm (`:34`), mostrando km/kcal incorrectos sin error.

**(d) Refactor propuesto — fixture de contrato compartido `contracts/native/`:**

```text
gymlab-app/contracts/native/
├── plugins.json        # nombre, métodos y campos de cada plugin local + @CapacitorPlugin
├── widget-snapshot.json# campos {steps,goal,date,strideCm}, tipos/enteros, ejemplo y bordes
├── prefs-keys.json     # archivo por prefs, claves, tipos, defaults (incl. goal 7000/10000)
├── deeplink.json       # scheme/host/path y url canónica -> ruta
└── product-rules.json  # kcal/paso, zancada default, % regla, formato fecha
```

- **TS:** `gymlab-app/src/platform/contracts.ts` (o `src/contracts/native.ts`) importa los JSON (Vite/TS lo soportan; verificar `resolveJsonModule` en `tsconfig.base.json`) y exporta constantes tipadas (`WIDGET_PLUGIN_NAME`, `WIDGET_SNAPSHOT_FIELDS`, `WIDGET_PREFS_KEYS`, `DEEPLINK`, `DEFAULT_STEPS_GOAL`, etc.). `widgetBridge.ts`, `liveStepsBridge.ts`, `healthBridge.ts`, `healthBackgroundBridge.ts`, `appSettings.ts`, `widgetDeepLinks.ts` y `stepRepo.ts` consumen esas constantes en vez de literales.
- **Android JVM:** apuntar `sourceSets.test.resources.srcDirs += ["../../../contracts/native"]` en `gymlab-app/android/app/build.gradle` (ruta a verificar) y agregar tests JVM que lean el JSON (`org.json` está en el classpath de tests por `cape-plugin`? si no, `testImplementation("org.json:json:…")` o un parser mínimo de test) y verifiquen: anotaciones `@CapacitorPlugin`/`@PluginMethod` por reflexión, constantes puras de `WidgetRender`/`LiveStepsRender`/`LiveStepsText`, nombres de claves extraídos a un `object WidgetPrefs`/`object LiveStepsPrefs` testeable, formato de fecha (`WidgetRender.localDateOf(new Date(0))` contra `YYYY-MM-DD`) y defaults (`goal`, `stride`).
- **Vitest:** tests `tests/unit/platform/contracts.test.ts` leen el **mismo** JSON y verifican payloads/method sets/nombres de plugin (`registerPluginSpy` con nombre), claves incluidas en los snapshots, parseo de deep link y default de meta. Un solo fixture, dos suites.

Migración paso a paso:
1. **Agregar `contracts/native/*.json`** con los valores actuales (sin cambiar comportamiento) y tests de ambos lados que fallen si divergen; primero en modo informativo para detectar el drift de `goal` (7 000 vs 10 000) y dejarlo documentado como decisión de producto.
2. **Alinear el default de meta:** el dueño decide 7 000 (alinear Java a `DEFAULT_STEPS_GOAL`) o 10 000 (cambio de default de producto solo para instalaciones sin meta persistida; actualizar `stepsTracker.ts`, `stepRepo.ts` y `widgetBridge.ts`, y documentar la migración). Hacer que Java lea el valor del contrato (constante generada o `constants` en `build.gradle`/`res/values/integers.xml` testeada contra JSON). No tocar metas ya persistidas.
3. **Pinear nombres y métodos:** tests JS para `GymLabSettings`/`GymLabHealth` (hoy ausentes) y JVM para los 4 plugins (reflexión + constantes); renombrar `GymLabHealth` duplicado a interfaces separadas o helper común `registerHealthPlugin()` para un solo `registerPlugin`.
4. **Claves de prefs como constantes nativas testeadas:** extraer `WidgetPrefsKeys`, `LiveStepsPrefsKeys`, `TelemetryPrefsKeys` (Java/Kotlin puro) y `widget-snapshot.json`; los métodos de escritura de `WidgetRender` usan esas constantes; test JVM de `prefsEntriesFor(...)` (función pura que devuelve pares clave/valor) contra el fixture; los tests JS afirman que el fixture y `widget-snapshot.json` tienen los mismos campos.
5. **Deep link:** mover `PASSOS_URL` a constante compartida y test que compare `deeplink.json` con `WIDGET_PASSOS_URL`, `extractWidgetRoute`, `router.tsx` (ruta `/pasos`) y un test JVM con la URL del fixture; validar en emulador (multi-segmento no aplica a `/pasos`, pero AGENTS §9 exige probar al menos una ruta multi-segmento al tocar rutas).
6. **Guardrail:** agregar al `architecture-audit` una regla de que `contracts/native` no se modifica sin actualizar ambos lados (o test que falla si un JSON no es consumido por ambos).

Tests nuevos necesarios: fixture cruzado (Vitest + JVM), nombres/métodos de los 4 plugins, defaults de meta/zancada, claves de prefs, formato de fecha local, deep link manifest↔TS↔Java (reflexión/lectura de `AndroidManifest.xml` o recurso), y un test de que un rename en un lado rompe la suite.

**(e) Esfuerzo / riesgo / beneficio:** **M–L** (3–5 días con fixtures + Gradle resources + tests JVM de plugins; núcleo M) · riesgo **medio** (configuración de Gradle/test resources, decisión de default 7 000 vs 10 000 que toca producto; sin pérdida de datos si se limita a defaults) · beneficio **alto**: elimina la clase de fallo silencioso que motiva el 06 P2 y deja una base reutilizable para widget, salud, notificaciones e iOS.

---

### H3 — Reglas de producto y defaults duplicados en nativo (parte del 06 P2, detalle)

**(a) Re-verificación:** confirmado y ampliado; ya no es solo el default de meta: están duplicadas kcal, km, `%`, guarda de día, piso en vivo y idioma.

**(b) Evidencia:** tabla §1.5; anclas: `gymlab-app/src/domain/stepsTracker.ts:9,12-13,17,22-23`; `gymlab-app/android/app/src/main/java/com/gymlab/app/WidgetRender.java:32,34,99-105,120-128,271-301,345-362`; `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsRender.kt:24-28,83-84,100`; `gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsText.kt:8-31`; `gymlab-app/android/app/src/main/java/com/gymlab/app/HealthStepsReader.kt:47-48,80-82,213-214`; `gymlab-app/src/components/steps/StepCircularProgress.tsx:27-28`; `gymlab-app/src/components/steps/StepWeekStrip.tsx:68-69`; `gymlab-app/src/lib/intl.ts:34-35`.

**(c) Escenario de fallo concreto — idioma:** el teléfono reinicia con el widget en vivo activado. `LiveStepsBootReceiver` (`gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsReceivers.kt:13-24`) llama `LiveStepsService.start` (`:21`) antes de que exista WebView. `LiveStepsService.onCreate` crea el canal con `LiveSteps.language(this)` (`gymlab-app/android/app/src/main/java/com/gymlab/app/LiveStepsService.kt:121`), que devuelve `"es"` por default (`LiveSteps.kt:27-30`), y `currentNotification()` (`LiveStepsService.kt:527-532`) usa `LiveStepsText.title("es")` (`LiveStepsText.kt:10`). En una instalación nueva el producto arranca en inglés (`domain/settings.ts:61-62`); hasta que la WebView monte `useLiveStepsLanguage` (`useLiveStepsLanguage.ts:9-12`) y el plugin llame `LiveSteps.setLanguage` (`GymLabLiveStepsPlugin.kt:87-92`), la notificación/canal está en español. Si el idioma de i18n llegara con región (`en-US`) o el push falla, `normalizeLanguage` lo convierte en `"es"` (`LiveStepsRender.kt:100`) y queda español permanente aunque la app esté en inglés. **Escenario de fallo — kcal/km:** el worker nativo recalcula con `caloriesForSteps`/`distanceKmForSteps` redondeando kcal (`WidgetRender.java:294-295,299-301`) mientras el dominio devuelve `steps*0.04` sin redondear (`stepsTracker.ts:17`); para `steps=1`, nativo 0 kcal y dominio 0.04 → UI 0/0; para `steps=125`, nativo 5 y TS 5; el redondeo solo difiere en presentación, pero cualquier cambio futuro de la fórmula en `stepsTracker.ts` (p. ej. peso) no llega al widget/notificación. **Guardar fecha:** `usePhotoRestore.ts:27` usa `new Date().toISOString().slice(0,10)`; en zona UTC-3 a las 23:30 locales de 2026-12-19, UTC es 2026-12-20, la foto restaurada se guarda con `localDate:"2026-12-20"` (`progressPhotoRepo.upsert` en `:29-33`) mientras `ProgressPhotosPage.tsx:48` busca `today=toLocalDateStr()="2026-12-19"`, por lo que la foto restaurada aparece en otro día / no en el slot de hoy.

**(d) Refactor propuesto:** además del contrato JSON de H2:
- **Reglas nativas como constantes de contrato:** `contracts/native/product-rules.json` con `kcalPerStep:0.04`, `strideDefaultCm:70`, `goalDefault:7000|10000` (decisión), `percentRule` documentada; `WidgetRender`/`LiveStepsText` consumen constantes generadas/testeadas; el test JVM compara resultados de `WidgetRender.caloriesForSteps`/`distanceKmForSteps`/`Resolved` contra casos calculados en TS exportados al fixture (mismos inputs → mismos outputs, tolerancia de redondeo definida).
- **Idioma:** contrato `languages:["es","en"]`, `default:"en"` (o decisión de producto); `LiveSteps.language` sin default hardcodeado `"es"` antes del primer push (o default tomado del contrato); `normalizeLanguage` normaliza por prefijo (`raw.startsWith("en")` → `en`, `startsWith("es")` → `es`, resto default) y test JVM de `es-ES`, `en-US`, null, `"fr"`. Alternativa: mover el arranque del servicio en boot a esperar el primer `setLanguage`? No: preferible contrato de default y normalización; test de que el servicio nativo usa el default del producto.
- **Fecha:** cambiar `usePhotoRestore.ts:27` por `toLocalDateStr()` (import de `@/domain/dates`), agregar test de integración con `appRestoredResult` mockeado y fecha local inyectada; alinear `useNotifications.ts:165-167` a `toLocalDateStr()` (hoy la reimplementa).
- **Migración pasos:** (1) fixture `product-rules.json` + tests JVM de fórmulas contra casos TS; (2) `DEFAULT_GOAL` desde contrato y decisión owner; (3) `LiveSteps` default/normalización de idioma + tests JVM `es-ES/en-US/fr`; (4) `usePhotoRestore` fecha local + test; (5) `useNotifications` usa `toLocalDateStr`; (6) guardrail de arquitectura: prohibir `toISOString().slice(0,10)` fuera de `domain/dates.ts`.

Tests existentes: `WidgetRenderTest.java:20-...` (clamp, resolveValues, default meta/zancada, kcal/km, snapshot piso), `LiveStepsTextContractTest.kt:8-17` (copy y meta inválida → 10 000, un millón de pasos), `LiveStepsRenderTest.kt`, `LiveStepsTotalTest.kt:16-...`. Tests nuevos: fixtures cruzados de fórmulas, normalización de idioma, default de meta, fecha local de restauración, y caso de medianoche/DST (`LiveStepsRender` ya cubre medianoche en `LiveStepsMinorFixesTest.kt`; sumar el lado TS `usePhotoRestore`).

**(e) Esfuerzo / riesgo / beneficio:** **M** (2–4 días; depende de H2 para el fixture) · riesgo **medio** (cambiar el default de meta afecta a instalaciones sin meta persistida; hay que decidir 7 000 vs 10 000 con producto; el resto es bajo riesgo) · beneficio **alto**: una sola definición de reglas de producto, sin porcentajes/kcal/km divergentes ni notificaciones en idioma incorrecto.

---

### H4 — Rutas web-only y degradación PWA sin matriz de capacidades

**(a) Re-verificación:** 06 §4.3 mencionaba PWA y degradación; se verificó que los guards existen y que la degradación es intencional, pero están dispersos y hay casos con guard incorrecto/asimétrico (iOS).

**(b) Evidencia:** tabla §1.6. Anclas: `gymlab-app/src/lib/serviceWorker.ts:33-59,110-142`; `gymlab-app/vite.config.ts:12-20,79-153`; `gymlab-app/src/main.tsx:18-23,33`; `gymlab-app/src/data/localNotificationsBackend.ts:1-13,73-90`; `gymlab-app/src/data/restAlertBridge.ts:83-85`; `gymlab-app/src/domain/restAlert.ts:40-46`; `gymlab-app/src/data/healthBridge.ts:164-173`; `gymlab-app/src/data/widgetBridge.ts:45-51`; `gymlab-app/src/data/liveStepsBridge.ts:81,108,133`; `gymlab-app/src/hooks/useWidgetDeepLinks.ts:17`; `gymlab-app/src/data/appSettings.ts:22`; `gymlab-app/src/data/backup.ts:126-144`; `gymlab-app/src/lib/shareImage.ts:15-19,37-59`; `gymlab-app/src/lib/saveToGallery.ts:15-56`; `gymlab-app/src/lib/photoCapture.ts:32-39`; `gymlab-app/src/lib/haptics.ts:24-36`; `gymlab-app/src/hooks/useCardioTracking.ts:31-37`; `gymlab-app/src/hooks/usePhotoRestore.ts:17-19`.

**(c) Escenario de fallo concreto:** en el WebView nativo Android, `localNotificationsBackend` no usa la implementación web de `@capacitor/local-notifications` porque `typeof Notification === 'undefined'` (comentario verificado en código `localNotificationsBackend.ts:1-10`); si en el futuro se agrega una notificación web o se cambia el guard, `getLocalNotificationsBackend` devuelve `NULL_BACKEND` (`:84`) y `schedule` no agenda nada silenciosamente; `useNotifications.isSupported` es `false` (`useNotifications.ts:64`) pero `syncTrainingReminder` se ejecuta igual con `isNative` false (`useNotifications.ts:124-132`), y `planRestAlert` devuelve `shouldSchedule:false` sin aviso. En web/PWA, `backup.ts:131` usa `<a download>`; en el WebView Android esa rama no funciona (por eso existe `downloadNative`), así que un cambio de guard `isNativePlatform` (p. ej. un mock/plataforma nueva que devuelva false en nativo) haría que el backup “se descargue” sin efecto y el usuario crea que guardó el archivo. Lo mismo para `saveToGallery.ts:41` (descarga `<a>` en WebView) y `shareImage.ts` (`navigator.share` ausente). Para iOS, `isNativePlatform()` es true y `saveToGallery` usa `Media.savePhoto` incluso aunque el álbum solo se crea en Android (`saveToGallery.ts:15-23`); si iOS se completa, hay que verificar permisos/Info.plist.

**(d) Refactor propuesto:** declarar `PlatformCapabilities` (en el `platform/` de H1) con booleanos tipados por plataforma (`serviceWorker`, `webShare`, `webDownload`, `nativeFilesystemShare`, `localNotifications`, `nativeHealth`, `widget`, `liveSteps`, `systemSettings`, `camera`, `gallery`, `haptics`, `gps`, `widgetDeepLink`) y una tabla de decisión pura testeable en Vitest (`capabilitiesFor(platform)`), usada por cada rama. Documentar la matriz web/Android/iOS en este doc/README de plataforma. Migración: (1) `capabilitiesFor` + tests de matriz; (2) reemplazar guards ad-hoc en `backup`, `shareImage`, `saveToGallery`, `photoCapture`, `haptics`, `cardio`, `notifications`; (3) agregar tests de degradación web por capacidad (sin tocar plugins); (4) verificar en emulador el flujo de backup/share/galería (AGENTS §9). Tests existentes: `localNotificationsBackend.test.ts:135-160` (web NULL_BACKEND), `backup.test.ts` (mock `@capacitor/core` `:74-94`), `saveToGallery.test.ts:36-90`, `photoCapture.test.ts:38-46,65-110`, `useHealthSync.test.ts:181-190` (web sin timers), `useHealthSyncHost.test.ts:159-165` (web sin listeners), `useLiveSteps.test.tsx:125-135` (web no escucha), `widgetBridge.test.ts:85-95` (web no-op), `healthBridge.test.ts:122-133` (web nulo), `liveStepsBridge.test.ts:75-97,229-260,268-290` (web/iOS no-op). Tests nuevos: matriz de capacidades y un test de que cada rama de entrega usa la capability (no `isNativePlatform` directo).

**(e) Esfuerzo / riesgo / beneficio:** **S–M** (1–3 días) · riesgo **bajo** (solo reorganiza decisiones existentes; el mayor riesgo es cambiar el guard de backup/share sin emulador) · beneficio **medio**: degradación explícita, testeable y documentada, sin sorpresas en PWA/iOS.

---

### H5 — Reset de fábrica y prefs nativas: limpieza parcial y orden implícito

**(a) Re-verificación:** no estaba como hotspot en 06 §4; surge de cruzar §1.3 con el reset.

**(b) Evidencia:** `gymlab-app/src/data/factoryReset.ts:8,13-16,19-31,99-106` llama `clearLiveStepsData()` (`:104`); el plugin `GymLabLiveStepsPlugin.clearData` (`gymlab-app/android/app/src/main/java/com/gymlab/app/GymLabLiveStepsPlugin.kt:96-106`) apaga `enabled`, detiene el servicio, borra `gymlab_live_steps` (`LiveSteps.kt:43-45`), muestras (`LiveStepsSamples.kt:34`) y solo las claves live del widget (`WidgetRender.java:213-225`); **no** borra `steps/goal/date/strideCm/updatedAt` del snapshot (`WidgetRender.java:151-208`) ni `gymlab_telemetry.consent` (`NativeTelemetry.java:15-16,36-45`). El snapshot se pisa recién cuando la WebView re-siembra y `useWidgetSyncHost` empuja en el siguiente debounce (`useWidgetSyncHost.ts:22-23`, tras 1000 ms); el consentimiento nativo se corrige recién cuando `AppShell` aplica `applyTelemetryConsent(false)` tras la recarga (`AppShell.tsx:60-64`, `lib/telemetry.ts:146-150`).

**(c) Escenario de fallo concreto:** usuario hace “Borrar todos los datos” estando sin conexión o mata la app durante la recarga del reset. 1) El reset borra Dexie y `gymlab_live_steps*`/live widget, pero el widget en la home sigue mostrando los pasos de antes de reset (`gymlab_widget.steps/date` intactos) hasta que la WebView complete seed + debounce; si la app no vuelve a abrir, el widget queda mostrando datos borrados. 2) `gymlab_telemetry.consent` sigue `true` en `Application.onCreate` del proceso siguiente (`GymLabApplication.java:12` → `NativeTelemetry.java:31-33`), y `SentryAndroid.init` corre antes de que la WebView cargue y aplique el consentimiento por defecto `false` (`settings.ts:98`); si la app crashea durante ese arranque posterior al reset, el crash se reporta aunque el usuario haya reseteado. (Al revertir el consentimiento por ajustes normales, `applyTelemetryConsent` sí lo sincroniza en `lib/telemetry.ts:146-150` y `appSettings.ts:37-44`, así que el hueco es específicamente el reset/arranque.)

**(d) Refactor propuesto:** contrato de reset nativo completo, disparado antes del reload del reset: extender `GymLabLiveStepsPlugin.clearData` o agregar al contrato un método `GymLabSettings.clearLocalState()` / `resetAllNativeData()` que borre: `gymlab_live_steps` (enabled/lang), `gymlab_live_steps_samples`, claves `liveSteps/liveDate` **y** snapshot `steps/goal/date/strideCm/updatedAt` del widget (o dejar el widget en 0 con default del contrato) y `gymlab_telemetry.consent` (desactivando Sentry con `setConsent(false)` en el acto). Definir en `contracts/native/prefs-keys.json` el grupo `reset` y testear con función pura de claves de reset por prefs. Migración: (1) fixture `reset-keys` + función pura Java test JVM; (2) nuevo método de plugin y llamada desde `factoryReset.ts` (con fallo best-effort como hoy); (3) test JS `factoryReset` que verifica que se llama al método de reset nativo una vez y que un fallo no aborta; (4) prueba en emulador (widget vacío y consentimiento apagado tras reset). Tests existentes: `gymlab-app/tests/unit/data/ajustes/factoryResetLiveWidget.test.ts:83-135` (solo live widget), `factoryResetNativeClear.test.tsx`, `factoryReset.test.ts` (Dexie/localStorage). Tests nuevos: reset de snapshot/telemetry y contrato de claves.

**(e) Esfuerzo / riesgo / beneficio:** **S** (1–2 días) · riesgo **bajo–medio** (decisión de producto: si el widget debe quedar en 0 o conservar snapshot; el reset de consentimiento es coherente con `telemetry:false` por defecto) · beneficio **medio**: evita datos residuales tras “Borrar todos los datos” y cierra el hueco de telemetría en el arranque post-reset.

---

## 3. Prioridad propuesta (P1 / P2 / P3)

### Prioridad P1 (hacer primero; alto impacto, bajo riesgo de cambio)

1. **H2 paso 1–3:** crear `contracts/native/*.json`, tests cruzados mínimos (nombres de los 4 plugins, campos del snapshot, claves de prefs) y pinar los nombres faltantes `GymLabSettings`/`GymLabHealth`. Sin cambio funcional.
2. **H3 default de meta 7 000 vs 10 000:** llevar la decisión al owner con evidencia (tabla §1.5) y, una vez aprobada, derivar el default del contrato en ambos lados + test JVM/JS. Es el drift real ya presente.
3. **H3 fecha local en `usePhotoRestore.ts:27`:** cambiar a `toLocalDateStr()` + test (bug real, cambio de 1 línea).
4. **H1 paso 2–3:** introducir `platform/` y quitar `@capacitor/*` de `pages/` y `components/` (`AjustesPage`, `StepsPage`, `SessionImageExport`, `PermissionsSection`, `RestTimer`, `RestTimerOptions`) con guardrail de arquitectura.

### Prioridad P2 (siguiente ola; requiere más diseño/verificación)

5. **H2 paso 4–5 + H3 fórmulas:** extraer constantes puras nativas de prefs/fórmulas, fixtures de reglas de producto, tests JVM de plugins (reflexión) y deep link; alinear idioma por defecto/normalización (`LiveSteps` default y `es-ES/en-US`).
6. **H1 paso 4–5:** migrar hooks, `lib` y `data/backup` al `PlatformAdapter`; eliminar `isNativePlatform` como prop; allowlist de arquitectura a 0.
7. **H5 reset nativo:** método de reset de snapshot/telemetría + contrato de claves de reset + test/emulador.
8. **H4 matriz de capacidades:** `PlatformCapabilities` tipada, documentar web/Android/iOS y reemplazar guards ad-hoc.

### Prioridad P3 (higiene / follow-ups)

9. **H2 paso 6 y documentación:** README único de contrato web↔nativo (tabla §1.3), `WIDGET_PASSOS_URL` usado también por producción o eliminado, unificar registro duplicado de `GymLabHealth`, limpiar comentarios que citan `@capacitor/core` en `domain` si se mueve el tipo de permiso a contrato propio.
10. **iOS:** cuando se retome, aplicar `PlatformCapabilities` y revisar `Info.plist`/permisos de cámara/galería/Salud (hoy `isNativePlatform()` habilita ramas iOS sin proyecto verificado).
11. **Tests JVM de `HealthStepsReader`/`GymLabHealthPlugin`/`GymLabSettingsPlugin`** (hoy inexistentes) y test de instrumentación/emulador para `PluginCall` real.

---

## 4. Qué NO conviene tocar (y por qué)

- **No reemplazar `WidgetRender.java` por lógica JS ni mover el cálculo del widget a la WebView:** el widget y su worker corren con la app cerrada; sacar las fórmulas nativas rompería el refresco de fondo (`WidgetSyncWorker.kt:52-64`, `WidgetRender.java:131-147`). Lo correcto es derivarlas del contrato compartido (H2/H3), no eliminarlas.
- **No tocar el piso del total en vivo (`stepsForSnapshotSave`, `recordLiveRender`, `LiveStepsTotal`) ni la guarda de día sin tests JVM:** están cubiertos por 133 tests (`WidgetRenderTest.java`, `LiveStepsTotalTest.kt`, `LiveStepsEdgeCasesTest.kt`, etc.) y por reglas de producto verificadas en emulador (F135.4/135.8). Cualquier cambio ahí requiere suite JVM + prueba en dispositivo.
- **No quitar el service worker de golpe:** `vite.config.ts:62-78` documenta el plan ordenado (`selfDestroying: true` → publicar release → sacar `VitePWA`); sacarlo directo deja SW viejos pegados en dispositivos PWA. Tampoco tocar `base: '/'` (`vite.config.ts:12-20`): cambiar a relativo rompe las 17 rutas multi-segmento en nativo (pantalla negra).
- **No “arreglar” la rama web de notificaciones usando la Web Notifications API:** en el WebView nativo `Notification` no existe (documentado en `localNotificationsBackend.ts:1-10`); el backend nulo es intencional. La web/PWA no promete notificaciones en segundo plano (`restAlertBridge.ts`, `domain/restAlert.ts:40-46`).
- **No unificar a ciegas `gymlab_live_steps_samples` ni el override debug `gymlab_widget_debug` en el snapshot:** son estado nativo de servicio/E2E y se limpian/leen solo en nativo; mezclarlos con `gymlab_widget` cambiaría la guarda de día y el piso en vivo. Solo documentarlos en el contrato.
- **No cambiar el default de idioma del producto (`'en'` en `domain/settings.ts:61-62`) como efecto colateral de alinear `LiveSteps`:** los defaults de producto tienen regla propia (AGENTS §4: solo instalaciones nuevas o preferencias sin persistir; un cambio de default no pisa preferencia guardada). La decisión de `LiveSteps.language` default debe respetar esa regla y quedar explícita en el contrato (H3).
- **No tocar `lib/haptics.ts`/`lib/photoCapture.ts` en el mismo commit que el contrato o el adapter:** tienen tests propios y ramas iOS/web delicadas; migrarlos por separado con sus tests (`haptics` `decideHaptics` puro, `photoCapture.test.ts`, `saveToGallery.test.ts`).
- **No declarar permisos nuevos ni tocar `AndroidManifest.xml`/`strings.xml`/`res/xml/widget_*` en tareas de solo lectura:** el manifest está intervenido quirúrgicamente (12 permisos de salud removidos con `tools:node="remove"`, `gymlab-app/android/app/src/main/AndroidManifest.xml:17-28`; `allowBackup=false` en `:31`; `updatePeriodMillis` en `widget_steps_info.xml:9`). Cualquier cambio de manifest/permisos es cambio nativo y exige emulador (AGENTS §9), no parte de este saneamiento.
- **No sustituir `usePhotoRestore` por una lectura de `localStorage` distinta ni mover la clave `gymlab-pending-photo-angle`:** está acoplada al contrato de `appRestoredResult` de `@capacitor/app` (`pluginId:'Camera'`, `webPath`); solo corregir la fecha local y testear.

---

## 5. Cobertura de specs y verificación de referencias

- **S1:** inventario completo de acoplamientos de plataforma con evidencia `path:line`, cuantificación y propuesta por hotspot (§1, §2, §3).
- **S2:** revisión read-only; el único archivo escrito es este documento; no se ejecutó build/test/Gradle ni comandos que cambien estado.
- **S3 (documentar):** cubierta de facto por este documento; la tarea T2 pedía S1–S2, T4 consolidará S1–S3.
- **Comprobación de citas:** se validó con script (ejecutado fuera del repo, sin escribir archivos) que todos los `archivo:línea`/rangos citados existen y están dentro del número de líneas de cada archivo: **484 referencias archivo:línea sobre 90 archivos distintos, 0 inválidas**.
- **Estado del árbol al terminar:** `git status --short` solo muestra `?? docs/auditoria-2026-12/07b-acoplamiento-plataforma.md`.
