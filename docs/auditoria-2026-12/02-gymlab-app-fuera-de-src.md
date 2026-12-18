# 02 — `gymlab-app/` fuera de `src/`: inventario, errores y unificación propuesta

- **Fecha:** 2026-12-18
- **Tarea:** T3 · `docs/auditoria-2026-12/02-gymlab-app-fuera-de-src.md`
- **Specs cubiertas:** **S2** (inventario), **S3** (fuera de lugar), **S5** (solo lectura), **S7** (`public/` agrupado + anomalías), **S8** (locales ignorados sin leer secretos), **S9** (duplicados / mismo propósito y layout unificado propuesto).
- **Alcance:** todo `gymlab-app/` **excepto** `src/`, `tests/`, `node_modules/` y tooling de agentes (`.agents/`, `.claude/`, `.atl/`, `.superpowers/`, `skills-lock.json`; auditados por T2).
- **Método:** `git ls-files`, `git status --ignored`, tamaños en disco, hashes SHA-256, lectura de configuración y docs; sin modificar, mover ni borrar nada. Los archivos sensibles locales (`.env*`, `keystore.properties`, `*.jks`, `local.properties`) se listan **solo por nombre/tamaño/estado**: no se leyó su contenido.

---

## 0. Resumen

- **2.172 archivos versionados** en el alcance (~114 MB). Desglose: `public/` 1.861 (98,3 MB), `docs/` 116 (2,2 MB), `android/` 102 (1,06 MB), `odd/` 24 (249 KB), `ios/` 20 (255 KB), `release/` 18 (10,2 MB), `scripts/` 10 (163 KB), `assets/` 2 (297 KB), raíz 24 archivos + `legal/` 1.
- **`public/`**: 873 carpetas de ejercicios completas (52 curados + 821 catálogo, 0 huérfanas y 0 medias faltantes), 69 rutinas y 12 avatares referenciados; **23 grupos de duplicados exactos** (27 archivos redundantes, ~0,81 MB), 11 placeholders SVG sin referencia en código y 5 SVG de marca sin referencia en código (4 logos + `icons.svg`).
- **iOS** está versionado pero **a medio sincronizar**: `Package.swift` generado en Windows con rutas `..\..\..\` (inválidas en macOS/SwiftPM), solo 4 de los 10 plugins Capacitor de `package.json` y sin claves HealthKit, aunque `PLAN.md` exige HealthKit antes del primer release iOS.
- **Versiones desalineadas**: `package.json` 0.0.0 · Android `versionCode 1` / `versionName 1.0.0` · iOS `1/1.0.0` · `docs/REQUISITOS-SO.md` cita PWA v1.3.0. No hay fuente única de versión.
- **Docs operativos desactualizados**: `MULTIPLATAFORMA.md` afirma que `android/`/`ios/` están gitignoreados y que `openspec/`/`docs/performance-*` son locales; `REQUISITOS-SO.md` cita TypeScript 6, JDK 17, API 35 y 827 tests. Ninguna de esas afirmaciones coincide con el repo actual.
- **Secretos:** `.env`, `android/keystore.properties`, `android/gymlab-release.jks` y `android/local.properties` están presentes y **correctamente ignorados**; el único hueco de `.gitignore` es `google-services.json` (línea comentada) si se llega a añadir.
- **Locales ignorados** ocupan ~1,7 GB extra (`android/app/build` 1,2 GB, `dist` 107 MB, `android/app/src/main/assets/public` 107 MB, `ios/App/App/public` 105 MB, `.tmp` 91 MB, `.gradle` 72 MB).

---

## 1. Inventario

### 1.1 Raíz de `gymlab-app/` (archivos individuales)

| Ruta | Propósito / quién lo usa | Git | Tamaño | Estado |
|---|---|---|---:|---|
| `package.json` | Manifest app, scripts npm, deps; build/test/CI | versionado | 2,0 KB | ok; `version: 0.0.0`, sin `engines`; todos los scripts apuntan a destino existente |
| `package-lock.json` | Lock npm; instalaciones reproducibles | versionado | 467 KB | ok |
| `vite.config.ts` | Build Vite + PWA (Workbox) + alias `@`; `dist` implícito | versionado | 8,6 KB | ok; excluye de precache `test-*.html` y catálogos v8/v9, pero siguen copiándose a `dist/` |
| `tsconfig.json` | Project references (`app` + `node`) | versionado | 0,1 KB | ok |
| `tsconfig.app.json` | TS de `src` + `tests`, `@/*` | versionado | 0,7 KB | ok |
| `tsconfig.node.json` | TS de `vite.config.ts` | versionado | 0,5 KB | ok |
| `wrangler.jsonc` | Worker Cloudflare: `main: src/worker/index.ts`, assets `./dist` | versionado | 0,6 KB | ok; coincide con salida Vite (`dist`), `src/worker/index.ts` existe |
| `capacitor.config.ts` | Config Capacitor: `com.gymlab.app`, `webDir: dist` | versionado | 0,8 KB | ok; coincide con `dist` y package Android/iOS |
| `index.html` | Shell PWA, `lang=en`, SEO/noindex, OG `logo.jpg` | versionado | 2,4 KB | ok |
| `.oxlintrc.json` | Config oxlint | versionado | 0,3 KB | **stale**: ignora `public/models/draco/*.js`, ruta inexistente (`public/models` no existe) |
| `.gitignore` | Ignora `dist`, `.env*` (excepto example), `test_*-*.png`, `fake-data.json`, logs | versionado | 0,5 KB | ok; no cubre `google-services.json` |
| `.env.example` | Plantilla de variables locales | versionado | 450 B | ok; **contenido no leído** (regla de secretos); `.env` real está ignorado |
| `AGENTS.md` | Guía operativa del agente en la app | versionado | 31,6 KB | ok; describe ODD en `odd/tasks/`, SDD en `docs/superpowers/` y `npm run android:sync` |
| `PLAN.md` | Plan de fases abiertas (Fase 148 etc.) | versionado · **modificado localmente** | 119,6 KB | cambio preexistente de T1; no tocar |
| `COMPLETED.md` | Archivo histórico de fases cerradas | versionado | 258,8 KB | cabecera con 296 archivos / 2.639 tests (2026-12-11); `PLAN.md` ya registra 2.645 → cifra histórica |
| `CHANGELOG.md` | Changelog Keep-a-Changelog (Unreleased) | versionado | 618,7 KB | ok (archivo grande; histórico activo) |
| `F88-rutinas-checklist.md` | Checklist antiguo F88 de rutinas (70/109) | versionado | 50,6 KB | **stale / fuera de lugar** en raíz de la app |
| `README.md` | Licencia + fuentes de imágenes (correcto: 873 ej., 1.746 fotos) | versionado | 2,4 KB | mixto: conserva plantilla genérica “React + TypeScript + Vite” |
| `legal/TERCEROS.md` | Avisos de terceros (versión app) | versionado | 1,4 KB | **duplicado divergente** de `legal/TERCEROS.md` en raíz; no referenciado por `src/` |
| `assets/icon-foreground.png` | Fuente de icono para `@capacitor/assets` | versionado | 152,2 KB | **sospechoso**: byte-idéntico a `icon-only.png` |
| `assets/icon-only.png` | Fuente de icono para `@capacitor/assets` | versionado | 152,2 KB | **duplicado exacto**; set de assets incompleto (no hay splash/background) |

> `node_modules/` no se inventaría (excluido por L4); `gymlab-app/.claude/` existe sin versionar pero queda fuera de este alcance (T2).

### 1.2 `android/` — 102 archivos versionados, 1.062 KB (agrupado)

| Grupo / ruta | Archivos | Tamaño | Propósito / consumidor | Git | Estado |
|---|---:|---:|---|---|---|
| Gradle raíz: `.gitignore` (1,8 KB), `build.gradle` (890 B), `variables.gradle` (498 B), `gradle.properties` (987 B), `settings.gradle` (208 B), `gradlew` (8,7 KB), `gradlew.bat` (2,9 KB), `gradle/wrapper/*` (2 archivos, 44 KB) | 9 | 59 KB | Build Android: AGP 8.13.0, Kotlin 2.2.20, Gradle 8.14.3; SDK min 26 / compile 36 / target 36 | versionado | ok; wrapper JAR binario normal |
| `capacitor.settings.gradle` | 1 | 1,6 KB | Incluye 11 proyectos Gradle (`capacitor-android` + 10 plugins) | versionado | generado por `cap sync`; se versiona por convención, puede derivar |
| `keystore.properties.example` | 1 | 245 B | Plantilla de firma release | versionado | ok (el `.properties` real y `.jks` están ignorados) |
| `app/build.gradle` (4,8 KB), `app/capacitor.build.gradle` (911 B), `proguard-rules.pro` (751 B), `app/.gitignore` (26 B) | 4 | 6,3 KB | App module: `com.gymlab.app`, `versionCode 1`, `versionName 1.0.0`, Sentry DSN desde `.env`, Java 21 | versionado | ok salvo versiones (ver §2.1); `capacitor.build.gradle` es generado |
| `app/src/main/AndroidManifest.xml` | 1 | 8,6 KB | Permisos Health Connect/pasos/widget, activities, receivers, FileProvider | versionado | ok; coherente con `PLAY-STORE-DATA-SAFETY.md` |
| `app/src/main/res/**` (drawable/splash 15, mipmaps 18 + 2 anydpi, layouts 3, values 4, xml 4; + `res/xml/config.xml` generado e ignorado en disco) | 46 | 782 KB | Recursos Android: iconos, splash, layouts widget, strings (`privacy_policy_url`) | versionado | ok |
| `app/src/main/java/com/gymlab/app/**` | 22 | 126,8 KB | Plugins nativos Kotlin/Java (health, pasos en vivo, widgets, telemetría) | versionado | ok; notables `LiveStepsService.kt` 32,9 KB, `WidgetRender.java` 17,4 KB |
| `app/src/test/java/com/gymlab/app/**` | 15 | 74,5 KB | Tests JVM (F135, LiveSteps, WidgetRender…) | versionado | ok en general; 3 con nombre de sonda (`F135Probe2Test`, `F135VerifierProbeTest`, `LiveStepsVerifierProbeTest`) |
| `app/src/androidTest/java/com/gymlab/app/LiveStepsServiceTest.kt` | 1 | 7,5 KB | Test instrumentado propio | versionado | ok |
| Plantilla Capacitor: `androidTest/.../com/getcapacitor/myapp/ExampleInstrumentedTest.java` (774 B) y `test/.../ExampleUnitTest.java` (402 B) | 2 | 1,2 KB | Restos de plantilla | versionado | **erróneo**: paquete `com.getcapacitor.myapp`; el instrumentado afirma `com.getcapacitor.app` frente a `applicationId com.gymlab.app` |

### 1.3 `ios/` — 20 archivos versionados, 255 KB (archivo a archivo)

| Ruta | Propósito | Git | Tamaño | Estado |
|---|---|---|---:|---|
| `ios/.gitignore` | Ignora build, Pods, `App/App/public`, config generada | versionado | 206 B | ok |
| `ios/debug.xcconfig` | `CAPACITOR_DEBUG = true` (solo configs Debug del pbxproj) | versionado | 23 B | ok |
| `ios/App/App.xcodeproj/project.pbxproj` | Proyecto Xcode: target iOS 15.0, bundle `com.gymlab.app`, `1/1.0.0` | versionado | 14,9 KB | parcial; config Debug/Release separadas correctas |
| `ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist` | Metadato workspace | versionado | 238 B | ok |
| `ios/App/App/AppDelegate.swift` | Delegate UIKit de plantilla | versionado | 2,5 KB | ok (plantilla Capacitor) |
| `ios/App/App/SceneDelegate.swift` | Scene delegate | versionado | 899 B | ok |
| `ios/App/App/Info.plist` | Permisos cámara/fotos, orientaciones; sin claves HealthKit | versionado | 2,6 KB | **incompleto** para el plan iOS (HealthKit pendiente, §2.4) |
| `ios/App/App/Base.lproj/LaunchScreen.storyboard` | Splash | versionado | 2,0 KB | ok |
| `ios/App/App/Base.lproj/Main.storyboard` | Storyboard principal | versionado | 1,0 KB | ok |
| `ios/App/App/Assets.xcassets/Contents.json` | Catálogo de assets | versionado | 62 B | ok |
| `ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json` | Set de icono | versionado | 218 B | ok |
| `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` | Icono app | versionado | 110,5 KB | ok |
| `ios/App/App/Assets.xcassets/Splash.imageset/Contents.json` | Set de splash | versionado | 403 B | ok |
| `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png` | Splash | versionado | 41,3 KB | ok |
| `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-1.png` | Splash | versionado | 41,3 KB | **duplicado exacto** (mismo SHA-256 que los otros 2) |
| `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-2.png` | Splash | versionado | 41,3 KB | **duplicado exacto** |
| `ios/App/CapApp-SPM/.gitignore` | Ignora caché SwiftPM | versionado | 165 B | ok |
| `ios/App/CapApp-SPM/Package.swift` | Dependencias SwiftPM de Capacitor | versionado | 1,4 KB | **roto/obsoleto**: rutas con `..\..\..\` (generado en Windows), 4 de 10 plugins (faltan Camera, Filesystem, LocalNotifications, Share, media, health), `capacitor-swift-pm` 8.5.0 vs lock 8.5.3 |
| `ios/App/CapApp-SPM/README.md` | Nota de plantilla CapApp-SPM | versionado | 162 B | ok |
| `ios/App/CapApp-SPM/Sources/CapApp-SPM/CapApp-SPM.swift` | Fuente vacía de plantilla | versionado | 33 B | ok |

### 1.4 `release/` — 18 archivos versionados, 10.474 KB (archivo a archivo)

| Ruta | Propósito | Git | Tamaño | Estado |
|---|---|---|---:|---|
| `release/play-store/.gitignore` | Ignora `raw/` | versionado | 5 B | ok |
| `release/play-store/README.md` | Kit de subida Play (specs, orden, regeneración) | versionado | 2,1 KB | ok |
| `release/play-store/feature-graphic-en.png` | Feature graphic EN (1024×500 RGB verificado) | versionado | 148,1 KB | ok; binario en git (decisión editorial) |
| `release/play-store/feature-graphic-es.png` | Feature graphic ES (1024×500 RGB verificado) | versionado | 147,3 KB | ok; binario en git |
| `release/play-store/listing-en.md` | Ficha EN (873 ej., local-first, sin cuentas) | versionado | 2,5 KB | ok; revisar “sin cuentas” cuando salga Fase 148 |
| `release/play-store/listing-es.md` | Ficha ES | versionado | 2,7 KB | ok; misma observación |
| `release/play-store/screenshots/en/01-home.png` | Captura EN (1080×1920 RGB verificado) | versionado | 892,4 KB | ok |
| `release/play-store/screenshots/en/02-estadisticas.png` | Captura EN | versionado | 795,9 KB | ok |
| `release/play-store/screenshots/en/03-rutinas.png` | Captura EN | versionado | 986,1 KB | ok |
| `release/play-store/screenshots/en/04-ejercicios.png` | Captura EN | versionado | 864,5 KB | ok |
| `release/play-store/screenshots/en/05-calculadoras.png` | Captura EN | versionado | 834,2 KB | ok |
| `release/play-store/screenshots/en/06-perfil.png` | Captura EN | versionado | 830,9 KB | ok |
| `release/play-store/screenshots/es/01-home.png` | Captura ES | versionado | 895,6 KB | ok |
| `release/play-store/screenshots/es/02-estadisticas.png` | Captura ES | versionado | 794,0 KB | ok |
| `release/play-store/screenshots/es/03-rutinas.png` | Captura ES | versionado | 989,1 KB | ok |
| `release/play-store/screenshots/es/04-ejercicios.png` | Captura ES | versionado | 860,9 KB | ok |
| `release/play-store/screenshots/es/05-calculadoras.png` | Captura ES | versionado | 846,4 KB | ok |
| `release/play-store/screenshots/es/06-perfil.png` | Captura ES | versionado | 832,6 KB | ok |

- `release/play-store/raw/` (12 PNG, 7,6 MB) existe local e ignorado (ver §1.9).
- **Sin secretos** en los 18 archivos: solo textos públicos (contacto `gymlab@gymlab.dev`, URLs) y capturas con datos demo («Alex»). Binarios: 10,2 MB de los 18 archivos; no hay APK/AAB/keystore versionado.

### 1.5 `scripts/` — 10 archivos versionados, 163 KB (archivo a archivo)

| Ruta | Propósito / consumidor | Git | Tamaño | Estado |
|---|---|---|---:|---|
| `scripts/architecture-audit.mjs` | Guardrail de arquitectura; `npm run audit:architecture` | versionado | 11,8 KB | ok |
| `scripts/architecture-baseline.json` | Línea base del audit de arquitectura | versionado | 802 B | ok |
| `scripts/build-muscle-seed.mjs` | Genera semilla muscular desde Free Exercise DB | versionado | 8,9 KB | ok; ejecución manual (no hay script npm) |
| `scripts/data/free-exercise-db.trim.json` | Recorte Free Exercise DB (Unlicense), insumo de build | versionado | 104 KB | ok; atribuido en `legal/TERCEROS.md` raíz |
| `scripts/play_store_assets.py` | Genera feature graphics/screenshots Play; requiere preview en 4173 | versionado | 17,2 KB | ok; documentado en `release/play-store/README.md` |
| `scripts/qa/f87_detect_overflow.py` | QA Playwright fase F87 | versionado | 6,6 KB | histórico F87; utilidad dudosa actual |
| `scripts/qa/f87_responsive_test.py` | QA Playwright fase F87 (capturas por viewport) | versionado | 1,6 KB | histórico F87 |
| `scripts/tools/genCatalog.cjs` | Empaqueta `exercisesExtra/` → catálogo JSON | versionado | 1,3 KB | ok; ejecución manual |
| `scripts/tools/generateFakeData.cjs` | Genera `fake-data.json` (ignorado) para importar en Ajustes | versionado | 13,9 KB | ok; comentario de cabecera con ruta antigua (`scripts/generateFakeData.cjs`) |
| `scripts/tools/migrateEquipmentToArray.cjs` | Migración one-off `equipment` string → array | versionado | 691 B | **obsoleto** (one-off ya aplicado; candidato a archivo/borrado) |

### 1.6 `docs/` — 116 archivos versionados, 2.277 KB (agrupado por carpeta)

| Carpeta | Archivos | Tamaño aprox. | Propósito / consumidor | Estado |
|---|---:|---:|---|---|
| `docs/` (raíz) | 33 | ~544 KB | Docs estables + auditorías/handoffs de sesión | mixto: ver tabla siguiente |
| `docs/design/` | 2 | 1 KB | Punteros a `docs/DESIGN.md` | ok (stubs intencionales, referenciados) |
| `docs/mejoras/` | 7 | ~292 KB | Estudio openGym/arquitectura/planes de mejora (2026-08/09) | histórico; `ARQUITECTURA-Y-CALCULOS.md` cita logos |
| `docs/superpowers/` | 74 | ~1.440 KB | SDD: 26 `plans/` (~1.024 KB bloques) + 48 `specs/` (~616 KB bloques) | ok histórico/activo; solapa propósito con `odd/tasks/` |

**`docs/` raíz, archivo a archivo (33):**

| Archivo | Propósito | Tamaño | Estado |
|---|---|---:|---|
| `DESIGN.md` | Fuente única de diseño (tokens, paletas, tipografía) | 38,6 KB | ok; referenciado por `design/` y `AGENTS.md` |
| `METRICS-CONTRACT.md` | Contrato único de métricas/cálculos | 6,8 KB | ok (estado 2026-10-28) |
| `MULTIPLATAFORMA.md` | Guía Linux ↔ Windows | 6,3 KB | **stale** (ver §2.2) |
| `PLAY-STORE-DATA-SAFETY.md` | Data Safety / Health Connect | 29,2 KB | ok; coherente con manifest (solo pasos + background + activity recognition) |
| `PRODUCT.md` | Producto/roadmap | 5,8 KB | **stale** (Capacitor como “futura fase 30”, `.interface-design/system.md` inexistente) |
| `RELEASE-SIGNING.md` | Firma AAB Android | 4,6 KB | ok; recordatorio de bumpear `versionCode` |
| `REQUISITOS-SO.md` | Requisitos/versiones/verificación | 7,0 KB | **stale** (ver §2.2) |
| `f115-equipment-audit.csv` | Auditoría de equipamiento F115 (datos) | 90,1 KB | ok histórico |
| `f115-equipment-audit.md` | Informe F115 | 10,3 KB | ok histórico |
| `f115-f116-audit-2026-12-05.md` | Auditoría F115/F116 | 10,8 KB | ok histórico |
| `f115-handoff-2026-12-04.md` | Handoff F115 | 6,6 KB | ok histórico |
| `f116-handoff-2026-12-04.md` | Handoff F116 | 6,5 KB | ok histórico |
| `f155-session-handoff-2026-11-17.md` | Handoff F155 | 12,1 KB | ok histórico; cita `catalog/exercises-v3.json` ya inexistente |
| `f156-heatmap-session-handoff-2026-11-18.md` | Handoff F156 | 6,6 KB | ok histórico |
| `f94-handoff-2026-12-03.md` | Handoff F94 (assets/Android) | 7,3 KB | ok histórico |
| `handoff-2026-11-19.md` | Handoff sesión F155/156 | 15,4 KB | ok histórico |
| `i18n-audit-2026-12-05.md` | Auditoría i18n ES↔EN | 5,3 KB | ok histórico |
| `muscle-audit-blind-pass-2026-11-21.md` | Auditoría muscular pase ciego | 10,6 KB | ok histórico |
| `muscle-audit-lote1-2026-11-17.md` | Auditoría muscular lote 1 | 23,9 KB | ok histórico |
| `muscle-audit-lote2-2026-11-19.md` | Auditoría muscular lote 2 | 5,4 KB | ok histórico |
| `muscle-audit-lote3-2026-11-19.md` | Auditoría muscular lote 3 | 4,1 KB | ok histórico |
| `muscle-dataset-contradictions-2026-11-21.md` | Contradicciones dataset muscular | 10,2 KB | ok histórico |
| `muscle-dummy-audit-2026-11-16.md` | Auditoría mapa muscular dummy | 29,3 KB | ok histórico |
| `muscle-dummy-handoff-2026-11-17.md` | Handoff mapa muscular | 15,1 KB | ok histórico |
| `muscle-orphan-audit-2026-11-22.md` | Músculos huérfanos F153.8 | 5,9 KB | ok histórico |
| `muscle-seed-edge-cases-2026-12-03.md` | Candidatos multi-primario/oblicuos | 83,2 KB | ok histórico |
| `muscle-seed-join-audit-2026-11-22.md` | Auditoría join semilla muscular | 5,7 KB | ok histórico |
| `muscle-seed-report-2026-11-16.md` | Informe semilla muscular | 7,3 KB | ok histórico |
| `performance-audit-2026-09-11.md` | Auditoría rendimiento inicial | 18,1 KB | histórico |
| `performance-audit-2026-10-05-features-nuevas.md` | Re-auditoría rendimiento F91 | 24,9 KB | histórico |
| `performance-tasks.md` | Plan de tareas rendimiento F91 | 8,2 KB | histórico |
| `play-fgs-health-declaration.md` | Declaración FGS `health` Play Console | 13,8 KB | ok (pendiente owner según PLAN) |
| `sesion-2026-12-05-i18n-equipamiento-deploy.md` | Informe de sesión i18n/deploy | 8,5 KB | ok histórico |

- **`docs/mejoras/`** (7): `ANALISIS_OPENGYM.md` 58,3 KB · `ARQUITECTURA-Y-CALCULOS.md` 55,3 KB · `COMPARATIVA-Y-PLAN-MEJORA.md` 58,8 KB · `ESTADO-ACTUAL-Y-DECISIONES.md` 20,4 KB · `GYMLAB-VS-OPENGYM.md` 22,2 KB · `PLAN-IMPLEMENTACION-DETALLE.md` 39,9 KB · `PLAN-MEJORAS.md` 37,2 KB. Todos versionados, documentación de fase temprana.
- **`docs/superpowers/`** (74, agrupado):
  - `plans/` 26 archivos (~1.024 KB en bloques de disco), desde `2026-09-01-f93-…` hasta `2026-12-13-motor-identidad.md`, `2026-12-12-migracion-v23.md`, `2026-12-06-logros-repetibles.md`.
  - `specs/` 48 archivos (~616 KB en bloques), desde `2026-08-08-routine-images-design.md` hasta `2026-12-12-ventana-legacy-design.md`, `2026-12-12-migracion-v23-design.md`, `2026-12-06-logros-repetibles-por-ciclo-design.md`.
  - Estado: ok como archivo SDD; convive con `odd/tasks/` y `docs/*handoff*` (ver §3.2).

### 1.7 `public/` — 1.861 archivos versionados, 98,3 MB (S7, agrupado + anomalías)

| Carpeta | Archivos | Tamaño | Propósito / uso | Estado |
|---|---:|---:|---|---|
| `public/` (raíz) | 12 | 0,7 MB | Iconos PWA/manifest, `_headers` y `robots.txt` de Cloudflare, logos, `test-animations.html` | mixto (ver anomalías) |
| `public/avatars/` | 12 | 0,1 MB | Avatares `avatar-01..12.jpg`; 12/12 referenciados en `AvatarPicker.tsx` | ok |
| `public/catalog/` | 3 | 0,8 MB | `exercises-v8.json`, `v9`, `v10` (821 filas cada uno) | `v10` activo; `v8`/`v9` legacy (ver abajo) |
| `public/exercises/` | 1.757 | 94,1 MB | 873 ejercicios × `0.jpg`+`1.jpg` (1.746 JPG) + `placeholders/` (11 SVG) | carpetas ok; placeholders huérfanos |
| `public/fonts/` | 7 | 0,1 MB | Barlow 400/500/600/700 + Oswald 500/600/700 (woff2) | **Oswald 500=600=700 byte-idénticos** |
| `public/images/` | 1 | 0,1 MB | `home-hero.jpg` (precache PWA) | ok |
| `public/images/routines/` | 69 | 2,3 MB | Portadas de rutinas + `default.jpg`; 69/69 referenciadas en seed | ok |

**Integridad y huérfanos:**

| Chequeo | Resultado |
|---|---|
| Carpetas de ejercicio vs catálogo/seed | 873 carpetas = 52 slugs curados (`src/data/seed/exercises.ts`) + 821 slugs `exercises-v10.json`; **0 huérfanas, 0 faltantes**; todas con `0.jpg` y `1.jpg` |
| Rutinas | 69 archivos, 69 referencias `/images/routines/…`; 0 huérfanas, 0 faltantes |
| Avatares | 12 archivos, 12 referencias `/avatars/…`; 0 huérfanos, 0 faltantes |
| `placeholders/*.svg` | 11 SVG (~6,4 KB: abdomen, antebrazo, biceps, cardio, espalda, gluteo, hombro, pecho, pierna, trapecios, triceps) **sin ninguna referencia** en `src/`, `index.html` ni catálogos JSON; solo citados en README |
| Logos SVG | `logo.svg` (297,4 KB), `logo_completo.svg` (7,2 KB), `logo_letras.svg` (2,7 KB), `logo_simbolo.svg` (4,8 KB), `icons.svg` (5,0 KB): **sin referencias en código**; solo listados en `docs/mejoras/ARQUITECTURA-Y-CALCULOS.md`. `logo.jpg` sí se usa (OG/Twitter en `index.html` y `useSeo.ts`) |
| `test-animations.html` | 4,0 KB, página de prueba de animaciones, 0 referencias; `vite.config.ts` solo la excluye del precache: **se copia a `dist/test-animations.html` (verificado) y se sirve en producción/APK** |
| Catálogos legacy | `exercises-v8.json` (296.461 B) y `v9` (296.562 B) no se piden por código (`CATALOG_VERSION = 'v10'`); `v8→v9` cambia 28 filas y `v9→v10` 9 filas; el comentario de `vite.config.ts` los conserva como rollback, pero **también se copian a `dist/catalog/` y viajan en el APK** |
| `_headers`, `robots.txt` | Config de despliegue Cloudflare (intencional en `public/`); `robots` permite crawl porque el noindex está en `index.html` | ok |

**Duplicados exactos por SHA-256 (23 grupos, 27 archivos redundantes, 852.408 B ≈ 0,81 MB):**

| Bytes c/u | Archivos idénticos |
|---:|---|
| 59.927 | `exercises/reverse-grip-bent-over-rows/{0,1}.jpg` |
| 37.257 | `exercises/seated-floor-hamstring-stretch/{0,1}.jpg` |
| 35.727 | `exercises/the-straddle/{0,1}.jpg` |
| 35.465 | `exercises/brachialis-smr/{0,1}.jpg` |
| 33.541 | `exercises/standing-hamstring-and-calf-stretch/{0,1}.jpg` |
| 29.145 | `exercises/one-arm-against-wall/{0,1}.jpg` |
| 35.374 | `exercises/90-90-hamstring/0.jpg` = `exercises/leg-up-hamstring-stretch/0.jpg` |
| 33.364 | `exercises/90-90-hamstring/1.jpg` = `exercises/leg-up-hamstring-stretch/1.jpg` |
| 35.002 | `exercises/latissimus-dorsi-smr/0.jpg` = `exercises/lower-back-smr/0.jpg` |
| 34.371 | `exercises/side-lying-groin-stretch/0.jpg` = `exercises/windmills/0.jpg` |
| 34.137 (×4) | `exercises/all-fours-quad-stretch/0.jpg` = `cat-stretch/0.jpg` = `one-half-locust/0.jpg` = `rear-leg-raises/0.jpg` |
| 34.066 | `exercises/downward-facing-balance/0.jpg` = `exercises/pyramid/1.jpg` |
| 33.462 | `exercises/hamstring-stretch/0.jpg` = `exercises/quad-stretch/0.jpg` |
| 31.621 | `exercises/standing-hip-flexors/1.jpg` = `exercises/worlds-greatest-stretch/0.jpg` |
| 31.320 | `exercises/seated-calf-stretch/0.jpg` = `exercises/upper-back-leg-grab/0.jpg` |
| 30.001 | `exercises/intermediate-hip-flexor-and-quad-stretch/0.jpg` = `exercises/it-band-and-glute-stretch/0.jpg` |
| 29.457 | `exercises/standing-hip-flexors/0.jpg` = `exercises/standing-soleus-and-achilles-stretch/0.jpg` |
| 28.112 | `exercises/ankle-on-the-knee/0.jpg` = `exercises/hug-knees-to-chest/0.jpg` |
| 25.646 | `exercises/standing-pelvic-tilt/0.jpg` = `exercises/upper-back-stretch/0.jpg` |
| 25.160 | `exercises/elbows-back/0.jpg` = `exercises/standing-toe-touches/0.jpg` |
| 23.141 | `exercises/middle-back-stretch/0.jpg` = `exercises/overhead-stretch/0.jpg` |
| 22.947 (×3) | `exercises/shoulder-stretch/0.jpg` = `tricep-side-stretch/0.jpg` = `triceps-stretch/0.jpg` |
| 21.472 (×3) | `fonts/oswald-500.woff2` = `oswald-600.woff2` = `oswald-700.woff2` (**verificar si es error de copia**; Barlow no es idéntico) |

**Archivos muy grandes (top):**

| Tamaño | Ruta | Observación |
|---:|---|---|
| 0,88 MB | `exercises/cable-judo-flip/1.jpg` | carpeta de 1,8 MB total; muy por encima de la mediana (~50–80 KB por foto) |
| 0,87 MB | `exercises/cable-judo-flip/0.jpg` | ídem |
| 297 KB | `logo.svg` | no referenciado en código |
| 296 KB × 3 | `catalog/exercises-v{8,9,10}.json` | v8/v9 legacy; los 3 se despliegan |
| 242 KB | `logo.jpg` | usado en OG |
| 223 KB × 2 | `exercises/inchworm/{0,1}.jpg` | grande para el promedio |
| 143 KB | `exercises/sentadilla-bulgara/1.jpg` | — |
| 131 KB | `exercises/cable-russian-twists/1.jpg` | — |
| 123 KB | `exercises/calf-press/1.jpg` | — |
| 126 KB | `icon-512.png` | icono PWA |

**Extensiones y nombres:** `.jpg` 1.829 (98,3%), `.json` 3, `.svg` 16, `.png` 3, `.woff2` 7, `.html` 1, `.txt` 1, sin extensión 1 (`_headers`). Solo 13 archivos pesan <2 KB (11 placeholders + `robots.txt` + `_headers`). Los nombres `0.jpg`/`1.jpg` son uniformes por diseño; los slugs de ejercicios mezclan ES (52 curados: `sentadilla-bulgara`, `peso-muerto`…) y EN (821 importados), tal como documenta el README (nombres híbridos). Nombres con snake_case aislados en marca (`logo_completo.svg`, `logo_letras.svg`, `logo_simbolo.svg`).

### 1.8 `odd/` — 24 archivos versionados, 249 KB (archivo a archivo)

| Archivo (`odd/tasks/`) | Propósito | Tamaño | Estado |
|---|---|---:|---|
| `132-6-nutricion.md` | Rediseño F132.6 | 7,9 KB | histórico/activo de fase |
| `132-7-aprender-nocturno.md` | Rediseño F132.7 | 10,6 KB | histórico |
| `134-estado-persistente.md` | F134 estado persistente | 13,7 KB | histórico |
| `cierre-rama-pre-push.md` | Cierre rama `feat/logros-repetibles` | 11,9 KB | activo (rama actual) |
| `cuerpo-progreso.md` | Rediseño F132.5 | 8,6 KB | histórico |
| `f116-equipment-followup.md` | Follow-up equipamiento F116 | 2,2 KB | histórico |
| `f132-4-actividad.md` | F132.4 actividad | 7,3 KB | histórico |
| `f70-review-fixes.md` | Fixes review F70 | 5,6 KB | histórico |
| `fase-148-2-decisiones.md` | Decisiones C1–C14 F148.2 | 15,7 KB | activo |
| `handoff-2026-12-11.md` | Traspaso sesión | 14,8 KB | activo/histórico |
| `handoff-2026-12-13.md` | Traspaso sesión | 6,6 KB | activo/histórico |
| `handoff-2026-12-14.md` | Traspaso sesión | 5,7 KB | activo/histórico |
| `handoff-2026-12-15.md` | Traspaso sesión | 4,7 KB | activo/histórico |
| `handoff-2026-12-17.md` | Handoff ronda reviews | 5,5 KB | activo |
| `home-nocturno-minimal.md` | Rediseño Home | 10,8 KB | histórico |
| `i18n-auditoria-traduccion.md` | Auditoría i18n | 3,8 KB | histórico |
| `logros-repetibles.md` | Tarea rama actual | 43,6 KB | activo |
| `muscle-multi-primary-audit.md` | Auditoría músculos | 2,4 KB | histórico |
| `onboarding-perfil.md` | Onboarding | 7,7 KB | histórico |
| `perfil-redesign.md` | Rediseño Perfil | 9,0 KB | histórico |
| `pwa-auto-update.md` | PWA auto-update | 5,1 KB | histórico |
| `rutinas-redesign.md` | Rediseño Rutinas | 10,0 KB | histórico |
| `saneamiento-plan.md` | Saneamiento PLAN.md | 27,0 KB | activo/referenciado |
| `security-audit-fixes.md` | Fixes auditoría seguridad | 15,2 KB | histórico |

### 1.9 Locales no versionados / ignorados (S8, nombres y tamaños; sin leer secretos)

No hay archivos **untracked no ignorados** dentro del alcance (solo `gymlab-app/.claude/`, excluido por T2).

| Ruta local | Tipo | Tamaño | Estado Git | Nota |
|---|---|---:|---|---|
| `gymlab-app/.env` | archivo | 660 B | ignorado (`.gitignore` app) | secreto local; **no leído** |
| `gymlab-app/.tmp/` | dir | 91 MB | ignorado (`**/.tmp/` raíz) | `validacion/` 73 MB, `132.10-audit/` 18 MB (capturas iPad/iPhone), `release-backup/` 760 KB, `.log` de builds y scripts `.py` de verificación |
| `gymlab-app/.tmp-f47.log` | log | 8,0 KB | ignorado (`*.log`) | — |
| `gymlab-app/.tmp-f75.log` | log | 1,0 KB | ignorado (`*.log`) | — |
| `gymlab-app/dev-1327-main.log` | log | 385 B | ignorado (`*.log`) | — |
| `gymlab-app/dev.log`, `dev_err.log` | logs | 0 B | ignorados (`*.log`) | vacíos |
| `gymlab-app/fake-data.json` | datos demo | 188 KB | ignorado | salida de `scripts/tools/generateFakeData.cjs` |
| `gymlab-app/test_*.png` (27) | capturas | 6,3 MB | ignorados (`test_*-*.png`) | evidencia e2e, no producto |
| `gymlab-app/.wrangler/` | caché | 616 KB | ignorado | estado local dev |
| `gymlab-app/dist/` | build | 107 MB | ignorado | build Vite local (incluye `test-animations.html` y catálogos v8/v9) |
| `gymlab-app/node_modules/` | deps | no medida | ignorado | excluida del inventario por L4 |
| `gymlab-app/android/app/build/` | build | 1,2 GB | ignorado (`build/`) | APK/AAB/intermediates locales |
| `gymlab-app/android/build/` | build | 132 KB | ignorado | — |
| `gymlab-app/android/.gradle/` | caché | 72 MB | ignorado | — |
| `gymlab-app/android/.idea/` | IDE | 148 KB | ignorado parcial | — |
| `gymlab-app/android/.kotlin/` | caché | 8 KB | ignorado | — |
| `gymlab-app/android/capacitor-cordova-android-plugins/` | generado | 66 KB | ignorado | generado por Capacitor |
| `gymlab-app/android/app/src/main/assets/public/` | copia web | 107 MB | ignorado | copia de `dist` hecha por `cap sync` |
| `gymlab-app/android/gymlab-release.jks` | keystore | 2.249 B | ignorado (`*.jks`) | secreto; **no leído** |
| `gymlab-app/android/keystore.properties` | credenciales | 141 B | ignorado | secreto; **no leído** |
| `gymlab-app/android/local.properties` | config SDK | 64 B | ignorado | ruta local Android SDK; no leído |
| `gymlab-app/ios/App/App/public/` | copia web | 105 MB | ignorado (`App/App/public`) | generado por `cap sync` |
| `gymlab-app/ios/App/App/capacitor.config.json` | generado | 489 B | ignorado | — |
| `gymlab-app/ios/App/App/config.xml` | generado | 185 B | ignorado | — |
| `gymlab-app/ios/capacitor-cordova-ios-plugins/` | generado | 7 KB | ignorado | — |
| `gymlab-app/release/play-store/raw/` (12 PNG) | capturas crudas | 7,6 MB | ignorado (`raw/`) | no se suben a Play |

---

## 2. Posibles errores

### 2.1 Configuración / build

| # | Hallazgo | Evidencia | Impacto | Prioridad |
|---|---|---|---|---|
| C1 | Versión no centralizada ni coherente | `package.json` `0.0.0`; `android/app/build.gradle:35-36` `versionCode 1` / `versionName "1.0.0"`; iOS `project.pbxproj` `CURRENT_PROJECT_VERSION=1` / `MARKETING_VERSION=1.0.0`; `REQUISITOS-SO.md` cita “PWA v1.3.0” | Riesgo de subir a Play sin bumpear o publicar versión 0.0.0/1.0.0 inconsistente | P1 |
| C2 | iOS versionado pero roto/incompleto | `CapApp-SPM/Package.swift:15-18` rutas `..\..\..\node_modules\…`; solo App/Haptics/SplashScreen/StatusBar vs 10 plugins runtime en `package.json` (faltan Camera, Filesystem, LocalNotifications, Share, `@capacitor-community/media`, `capacitor-health`); `capacitor-swift-pm exact "8.5.0"` vs lock 8.5.3; `Info.plist` sin claves HealthKit; `PLAN.md:568-570` exige HealthKit antes del primer release iOS | Imposible compilar en macOS con estado actual; falsa sensación de proyecto iOS listo | P1 |
| C3 | Test instrumentado de plantilla fallaría | `android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java:24` espera `com.getcapacitor.app`; `applicationId` real `com.gymlab.app` (`app/build.gradle:32`); ambos en paquete `com.getcapacitor.myapp` | Falla si se ejecuta la suite instrumentada; confusión de paquetes | P2 |
| C4 | `google-services.json` no ignorado | `android/.gitignore:66` tiene `# google-services.json` comentado; `app/build.gradle:100-106` aplica el plugin si el archivo existe; hoy está ausente | Un archivo de configuración local podría commitearse por error | P2 |
| C5 | `.oxlintrc.json` ignora ruta inexistente | `ignorePatterns: ["public/models/draco/*.js"]`; `public/models` no existe | Ruido de configuración; no rompe lint | P3 |
| C6 | Sin `engines` en `package.json` | `REQUISITOS-SO.md` dice “ver package.json engines si existe”; no existe; Vite 8 exige Node ≥20.19/22.12 | Instalaciones con Node viejo fallan sin mensaje claro | P3 |
| C7 | Generados Capacitor versionados | `android/capacitor.settings.gradle` (1,6 KB) y `android/app/capacitor.build.gradle` (911 B) dicen “DO NOT EDIT… GENERATED”; se versionan por convención (`docs/superpowers/plans/…`), pero pueden derivar como ya ocurrió con iOS | Deriva si `cap sync` se ejecuta con otro lock/plugins | P2 |
| C8 | Scripts manuales sin entrada npm | `build-muscle-seed.mjs`, `genCatalog.cjs`, `generateFakeData.cjs`, `play_store_assets.py`, `qa/f87_*` no están en `package.json`; comentario de `generateFakeData.cjs:2` cita `node scripts/generateFakeData.cjs` (ruta real `scripts/tools/…`) | Descubrimiento y reproducibilidad pobres | P3 |
| C9 | Assets fuente duplicados/incompletos | `assets/icon-foreground.png` y `assets/icon-only.png` tienen el mismo SHA-256 y tamaño (152.233 B); no hay `icon-background`/splash fuente; nada en `package.json`/scripts invoca `@capacitor/assets` | Iconos podrían generarse mal o no regenerarse | P2 |
| C10 | `wrangler.jsonc` vs Vite vs Capacitor | `wrangler.jsonc` assets `./dist`, `main: src/worker/index.ts` existe; `capacitor.config.ts webDir: dist`; Vite usa `dist` por defecto | Consistente; sin error | — |
| C11 | `assets` de `release/` binarios en git | 12 capturas + 2 feature graphics = 10,2 MB versionados; dimensiones/color verificadas (1024×500 y 1080×1920 RGB) conforme a README | Peso de repo; decisión de política (LFS/archivo) | P3 |

### 2.2 Docs desactualizados (spot check contra código)

| Doc | Afirmación | Realidad observada | Efecto |
|---|---|---|---|
| `docs/MULTIPLATAFORMA.md:97-100` | `android/` + `ios/` “gitignore (`.gitignore:42-43`)”; `openspec/` untracked; `docs/performance-*.md` y `COMPLETED.md` locales | `android/` e `ios/` están **versionados** (comentario explícito en `.gitignore` raíz); no existe `openspec/`; `COMPLETED.md` y `docs/performance-*` están versionados | Guía de onboarding errónea; riesgo de borrar/ignorar archivos que sí se versionan |
| `docs/MULTIPLATAFORMA.md:16,29,127,147` | Ramas F96–F99, rama `chore/cross-platform @ b9f8098`, `npm test` 75 files/827 tests | Rama actual `feat/logros-repetibles`; suite con miles de tests (`COMPLETED.md`: 296 arch./2.639; `PLAN.md`: 2.645) | Referencias obsoletas de flujo |
| `docs/REQUISITOS-SO.md:7,21-22,113,129,172,238` | “TypeScript 6”, “JDK 17”, “Android platform 35+”, “75 files / 827 tests”, “Android SDK no instalado” | `package.json` TS `~7.0.2`; `capacitor.build.gradle` Java 21; `variables.gradle` compile/target 36; suite >2.600 tests | Setup nativo puede fallar por JDK/SDK incorrectos |
| `docs/PRODUCT.md:9,41,55` | “futura app nativa Android (Capacitor, fase 30)”, roadmap MVP sin Capacitor; `.interface-design/system.md` | Android con release/AAB en curso (`release/play-store`, `PLAN.md` F130); `.interface-design/` no existe | Doc de producto contradice estado real |
| `docs/f155-session-handoff-2026-11-17.md:146` | Menciona `public/catalog/exercises-v3.json` | Solo existen v8/v9/v10 | Referencia histórica rota (aceptable en handoff) |
| `README.md` | Sección genérica “React + TypeScript + Vite” | No es específica del proyecto; la parte de licencia/fuentes sí es correcta | Ruido de onboarding |
| `COMPLETED.md:5` vs `PLAN.md:136` | 2.639 tests vs 2.645 tests (296 archivos) | Conteos de fechas distintas | Menor; cifras históricas divergentes |

### 2.3 iOS vs PLAN

- `PLAN.md:568-570` (“Release iOS (sin fase hasta decidir la fecha de publicación; iOS sí se publicará…)”) exige **HealthKit (pasos)** antes del primer release y el plugin Swift de ajustes; hoy `Info.plist` no tiene claves HealthKit y `Package.swift` solo lista 4 plugins. Estado coherente con “no se compila en este equipo”, pero el proyecto versionado **no es funcional tal cual** y arrastra ruido de Windows (`\`).
- Decisión recomendada (no ejecutada): o se completa el sync real en macOS y se corrige `Package.swift` (rutas `/`, plugins de `package.json`, `capacitor-swift-pm` alineado al lock), o se marca explícitamente iOS como **suspendido** en docs/CI para que nadie asuma que compila.

### 2.4 `release/` y artefactos binarios

- **Sin secretos** detectados; `README.md`, `listing-*.md` solo contienen datos públicos de contacto y ficha.
- Capturas con datos demo según README; no se encontró configuración de firma ni AAB/APK versionado.
- `listing-es/en` afirman “sin cuentas, local-first”; cuando llegue Fase 148 (cuentas) hay que actualizar la ficha antes de publicar.
- 10,2 MB de PNG versionados: aceptable para el kit de tienda, pero considerar LFS o mantener solo la versión final y regenerar `raw/` local (ya ignorado).

---

## 3. Archivos fuera de lugar (S3) y duplicados / mismo propósito (S9)

### 3.1 Fuera de lugar (propuesta, sin ejecutar)

| Archivo / carpeta | Ubicación actual | Problema | Destino propuesto |
|---|---|---|---|
| `test-animations.html` | `public/` (raíz) | Página de prueba de desarrollo desplegada a `dist/` y servida en producción/APK; solo excluida del precache | Mover a `gymlab-app/dev/` o eliminar; si se conserva, fuera de `public/` |
| `catalog/exercises-v8.json`, `exercises-v9.json` | `public/catalog/` | Rollback legacy que igual viaja en `dist/` y APK (~593 KB); código solo pide `v10` | Mover a `release/rollback/` o `docs/archive/catalog/`; o documentar que permanecen hasta próximo release |
| `placeholders/*.svg` (11) | `public/exercises/placeholders/` | Sin referencias en `src/` ni catálogos | Confirmar si se usan como fallback; si no, eliminar (o cablear en `ExerciseMedia`) |
| `logo.svg`, `logo_completo.svg`, `logo_letras.svg`, `logo_simbolo.svg`, `icons.svg` | `public/` | Sin referencias en código; solo listados en doc histórico | Mover a `gymlab-app/assets/brand/` o `docs/` si son fuentes de marca; conservar en `public/` solo lo servido (`logo.jpg`, iconos) |
| `gymlab-app/legal/TERCEROS.md` | `gymlab-app/legal/` | Duplicado divergente del `legal/TERCEROS.md` raíz; no referenciado por `src/` | Fuente única en `legal/` raíz; eliminar copia app o generarla sincronizada |
| `F88-rutinas-checklist.md` | raíz `gymlab-app/` | Checklist histórico de fase cerrada | `docs/archive/` o `odd/tasks/archive/` |
| `scripts/tools/migrateEquipmentToArray.cjs` | `scripts/tools/` | Migración one-off ya aplicada | Archivar/eliminar |
| `scripts/qa/f87_*.py` | `scripts/qa/` | QA de fase F87 (Q3 2026) | Archivar o documentar si sigue vigente |
| `android/…/com/getcapacitor/myapp/Example*Test` | tests Android | Plantilla Capacitor; paquete y assert incorrectos | Eliminar o corregir a `com.gymlab.app` |
| `gymlab-app/.tmp/` (91 MB) | raíz app | Artefactos locales de validación/build | Mantener ignorado; limpiar localmente cuando no se necesite (no es cambio de repo) |

### 3.2 Duplicados y directorios con el mismo propósito (S9)

| Par / solapamiento | Evidencia | Propuesta |
|---|---|---|
| `gymlab-app/legal/` vs `legal/` (raíz) | `TERCEROS.md` 1,4 KB vs 1,9 KB: el raíz tiene texto MIT completo + Free Exercise DB; el de la app añade tabla/OpenGym pero sin texto MIT; `legal/privacidad.html` solo está en raíz y coincide con `privacy_policy_url` (`https://gymlab.dev/privacidad`) | Un único `legal/` en raíz como fuente de verdad; si la app necesita copia, generarla o enlazarla en build |
| `gymlab-app/odd/tasks/` (24) vs `odd/tasks/` raíz (62) | Mismo propósito (tareas/handoffs ODD); **0 nombres y 0 contenidos duplicados**; `AGENTS.md:278` usa ruta relativa a la app | Un solo `odd/tasks/` en raíz; mover los 24 de la app (actualizar `AGENTS.md`) |
| `gymlab-app/docs/` (116) vs `docs/auditoria-2026-12/` (raíz, nuevo) | Docs de app e histórico + auditoría raíz; `docs/` raíz aún no existía | Mantener en `gymlab-app/docs/` solo docs estables de app o moverlos a `docs/` raíz por dominio; auditorías siempre en `docs/auditoria-2026-12/` |
| `gymlab-app/scripts/` (10) vs `scripts/` raíz (1: `worktree.ps1`) | Tooling de app (build/QA/assets) vs tooling de repo (worktrees) | Mantener `gymlab-app/scripts` para build/QA app; `scripts/` raíz para tooling de repo; documentar ambos en README/AGENTS |
| `docs/superpowers/{plans,specs}` (74) vs `odd/tasks` (24+62) vs `docs/*handoff*` | Tres formatos de planificación/handoffs; hay handoffs en `docs/` (p. ej. `handoff-2026-11-19.md`, `f115-handoff-…`, `muscle-dummy-handoff-…`) y en `odd/tasks/` (`handoff-2026-12-11..17.md`) | Definir convención: `odd/tasks` = tareas ODD activas; `docs/superpowers/specs|plans` = SDD aprobado; `docs/archive/handoffs/` = histórico |
| `docs/design/NOCTURNO-MINIMAL.md` + `README.md` vs `docs/DESIGN.md` | Son punteros explícitos a `../DESIGN.md` | Intencional; mantener (no es duplicado real) |
| `public/` 23 grupos de hash duplicados | 27 archivos redundant., 852 KB; 6 pares `0.jpg=1.jpg` dentro de la misma carpeta; 16 grupos entre ejercicios; Oswald 500/600/700 idénticos | Revisar si las fotos repetidas son legítimas (dataset) o error de importación; fuentes Oswald: verificar pesos reales; mantener dedupe solo si no rompe URLs de catálogo |
| `assets/icon-foreground.png` = `icon-only.png` | SHA-256 idéntico | Regenerar fuentes correctas (`icon-only` color, `icon-foreground` alpha) o eliminar una |
| `ios/.../Splash.imageset/splash-2732x2732*.png` (3) | SHA-256 idéntico en los 3 | Dejar una referencia o variantes reales 1x/2x/3x |
| `release/play-store/screenshots/**` vs `raw/**` | `raw/` ignorado (7,6 MB) y `screenshots/` versionado (10,2 MB) | Intencional (raw no se sube); evitar commitear ambos |
| `gymlab-app/docs/superpowers` vs `.superpowers/` raíz | Nombres casi homónimos: tracked (`gymlab-app/docs/superpowers`) vs ignorado visual (`.superpowers/`, T2) | Renombrar/alias documentado para evitar confusión (p. ej. `docs/specs/`) |

### 3.3 Layout unificado propuesto (no ejecutado)

```text
/
├─ legal/                        # fuente única: TERCEROS.md + privacidad.html
├─ docs/
│  ├─ auditoria-2026-12/         # auditorías puntuales (este set)
│  ├─ product/                   # ex gymlab-app/docs estables: PRODUCT, DESIGN, METRICS-CONTRACT, MULTIPLATAFORMA, REQUISITOS-SO, RELEASE-SIGNING, PLAY-STORE-*, play-fgs-health-declaration
│  ├─ specs/                     # ex docs/superpowers/specs (vigentes; histórico a archive/)
│  ├─ plans/                     # ex docs/superpowers/plans (vigentes; histórico a archive/)
│  └─ archive/                   # auditorías/handoffs/performance/mejoras/F88/catálogos legacy
├─ odd/tasks/                    # único store ODD (mover los 24 de gymlab-app/odd/tasks)
├─ scripts/                      # tooling de repo (worktree.ps1, auditoría, release)
└─ gymlab-app/
   ├─ docs/                      # ideal: vacío o solo punteros/índice de la app
   ├─ scripts/                   # solo build/QA app: architecture-audit, build-muscle-seed, genCatalog, generateFakeData, play_store_assets
   ├─ assets/                    # fuentes de marca/iconos completas
   ├─ public/                    # solo runtime: sin test-*.html ni catálogos legacy; placeholders solo si se usan
   └─ release/play-store/        # assets finales; raw/ ignorado; binarios según política LFS
```

Reglas de migración propuestas: (1) no romper URLs de `public/exercises`, rutinas ni avatares; (2) mover documentación con `git mv` en un commit dedicado y actualizar enlaces; (3) una sola ubicación para tareas/legal/scripts, documentada en `AGENTS.md` y README.

---

## 4. Acciones priorizadas (no ejecutadas)

### P1 — bloqueantes de publicación / onboarding

1. **Reparar o suspender iOS explícitamente** (`ios/App/CapApp-SPM/Package.swift`, `ios/App/App/Info.plist`): si se retoma, regenerar `cap sync ios` en macOS (rutas `/`, los 10 plugins runtime, `capacitor-swift-pm` 8.5.3, HealthKit); si no, marcar suspendido en docs y no tomarlo como base de build.
2. **Fuente única de versión** antes de Play: alinear `package.json` (`0.0.0`→`1.0.0`), derivar `versionCode`/`versionName` en Gradle (p. ej. `version.properties`) y `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` iOS; bumpear `versionCode` antes de cada subida.
3. **Actualizar docs operativos**: `MULTIPLATAFORMA.md` (quitar gitignore de `android/`/`ios/`, `openspec/`, “docs locales”, ramas F96–F99) y `REQUISITOS-SO.md` (TS 7.0.2, Java 21/JDK, compile/target 36, conteos de tests reales, SDK). Evita setups fallidos.
4. **Higiene de despliegue**: sacar `test-animations.html` y `catalog/exercises-v{8,9}.json` de `public/` (o mover rollback fuera de `dist`) para que no viajen a producción/APK.

### P2 — errores funcionales y deuda de orden

1. Corregir/eliminar tests de plantilla Android (`com.getcapacitor.myapp`, assert `com.getcapacitor.app`) y renombrar/unificar tests “Probe” (`F135Probe2Test`, `F135VerifierProbeTest`, `LiveStepsVerifierProbeTest`).
2. Añadir `google-services.json` a `android/.gitignore` (quitar comentario); confirmar que nunca se versiona.
3. Unificar legal: `legal/TERCEROS.md` raíz como fuente única; eliminar/derivar `gymlab-app/legal/TERCEROS.md`; verificar que el texto MIT completo esté en la pantalla Acerca de.
4. `public/`: confirmar y eliminar placeholders SVG sin uso; mover logos SVG no servidos a `assets/brand`; revisar duplicados de fotos (6 pares `0=1` y 16 grupos entre ejercicios); verificar Oswald 500/600/700 idénticos; revisar `cable-judo-flip` (1,8 MB).
5. `assets/icon-foreground.png` vs `icon-only.png`: corregir fuentes y documentar regeneración de iconos.
6. Consolidar `odd/tasks/` (mover 24 a raíz), archivar `F88-rutinas-checklist.md`, `scripts/tools/migrateEquipmentToArray.cjs`, `scripts/qa/f87_*` y `docs/mejoras/*`/auditorías históricas.
7. Revisar `release/play-store/listing-*.md` antes de publicar cuentas (Fase 148) y decidir política de binarios (LFS o solo finales).
8. `docs/PRODUCT.md`: quitar “futura app nativa/fase 30” y `.interface-design/system.md` inexistente; actualizar roadmap al estado Android/Play actual.

### P3 — limpieza y ergonomía

1. `.oxlintrc.json`: quitar `public/models/draco/*.js`; añadir `engines` a `package.json` (Node según Vite 8).
2. Añadir scripts npm para generadores manuales y corregir el comentario de ruta en `generateFakeData.cjs`.
3. Recortar la sección genérica de plantilla en `README.md`.
4. Limpiar localmente `.tmp/` (91 MB), `dist/` (107 MB), `android/app/build` (1,2 GB), `.gradle/` (72 MB), copias `assets/public` (107 MB+105 MB) cuando no se usen (ya están ignoradas; no requiere cambio de git).
5. Evaluar `CHANGELOG.md` (619 KB) / `COMPLETED.md` (259 KB) / `PLAN.md` (120 KB): mantener histórico o archivar por año si molesta al tooling.

---

## 5. Límites y evidencia de solo lectura

- No se modificó, movió, borró ni creó ningún archivo fuera de este documento; no se ejecutaron comandos de git que cambien estado.
- No se leyeron contenidos de `.env`, `keystore.properties`, `*.jks`, `local.properties` ni `google-services.json` (ausente); solo nombres, tamaños y estado de ignorado.
- Duplicados verificados con SHA-256; dimensiones de imágenes de `release/` verificadas por cabecera PNG; referencias de `public/` contrastadas contra `src/`, `index.html`, JSON de catálogo y seeds; estado de `dist/` verificado localmente.
