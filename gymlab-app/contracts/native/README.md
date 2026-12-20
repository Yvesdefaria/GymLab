# Contratos web ↔ nativo

Fuente única versionada de lo que cruza la frontera entre la WebView (`gymlab-app/src/data/*Bridge.ts`, `appSettings.ts`, `widgetDeepLinks.ts`) y Android (`gymlab-app/android/app/src/main/java/com/gymlab/app/`). Cada archivo lleva `"version": 1`; un cambio incompatible sube la versión.

| Archivo | Contenido |
|---|---|
| `plugins.json` | Los 4 plugins locales (`GymLabWidget`, `GymLabLiveSteps`, `GymLabSettings`, `GymLabHealth`): nombre de `@CapacitorPlugin`, clase Android, métodos `@PluginMethod` y campos/tipos de `request`/`response`. |
| `widget-snapshot.json` | Campos del snapshot de `GymLabWidget.update`: `steps`, `goal`, `date` (local `YYYY-MM-DD`) y `strideCm` (cm), con tipo, formato, unidad y obligatoriedad. |
| `prefs-keys.json` | Archivos y claves de `SharedPreferences` que escriben los plugins/JS o lee/escribe el nativo, con tipo y default efectivo (`gymlab_widget`, `gymlab_live_steps`, `gymlab_live_steps_samples`, `gymlab_telemetry`, `gymlab_widget_debug`). |
| `deeplink.json` | URL canónica del deep link del widget (`com.gymlab.app://pasos`), scheme, host, ruta (`/pasos`) y forma alternativa con path. |
| `defaults.json` | Defaults compartidos: meta de pasos `7000`, zancada `70` cm e idioma por defecto del producto/widget `"en"`. |

## Consumidores y guardas

- **Vitest:** `gymlab-app/tests/unit/data/contratos/pluginsContract.test.ts` y `boundaryValuesContract.test.ts` cargan estos JSON y verifican el lado TS (nombres de `registerPlugin`, métodos efectivamente invocados por los puentes, payloads, snapshot, deep link, defaults y alineación de prefs).
- **JVM:** `gymlab-app/android/app/src/test/java/com/gymlab/app/NativeBoundaryContractTest.kt` y `NativeStorageContractTest.kt` cargan los mismos JSON desde los test resources (configurados en `android/app/build.gradle` como `sourceSets.test.resources.srcDirs += ['../../contracts/native']`) y verifican el lado nativo por reflexión (`@CapacitorPlugin`, `@PluginMethod`), constantes de payload/prefs, formato de fecha, deep link y defaults.
- **Regla:** si cambia un nombre, método, campo, clave, URL o default de un lado, se actualiza el contrato y ambos lados; las dos suites fallan si algún lado diverge. Solo se documenta lo que existe hoy: no agregar campos ni métodos sin implementarlos en web y Android.
