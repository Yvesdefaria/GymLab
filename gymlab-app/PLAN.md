# GymLab App — Plan de implementación

Stack: **Vite + React 18 + TypeScript + Tailwind + Dexie + Zustand + Recharts + PWA → Capacitor (Android)**

Prototipo HTML en `../GymLab/` = solo referencia de marca. No modificar.

Fuente de contenido offline: `../content/training-library/`.

> **Fases totalmente cerradas → `COMPLETED.md`** (no requieren revisión).
> **Este archivo contiene SOLO lo pendiente o por revisar.**

## Acciones del owner (fuera del código) — verificado 2026-12-11

Lo que bloquea la publicación o la seguridad y solo puede hacer el dueño de las cuentas. Cada ítem se marca en su fase.

- [ ] **Cuenta de organización de Play + D-U-N-S** (F130) — exime del closed testing con 12 testers.
- [ ] **Declaraciones de Play Console** (F130; el contenido lo prepara F126): Health apps, Data safety, content rating y público objetivo. *Crash logs* espera la verificación de Sentry (F124).
- [ ] **Verificar el transporte de Sentry** en su dashboard (F124) — excepción sintética con el gate ON; OFF sin eventos.
- [ ] **Play App Signing, subida del AAB a testing interno y de la ficha** (`release/play-store/`) (F130).
- [ ] **Segunda copia del keystore** fuera de KeePass (F130).
- [ ] **Titular de la política** (nombre/razón social y NIF) en app y web (F126) — más urgente con cuentas (C13).
- [ ] **MFA en la cuenta de Cloudflare** (F131).
- [ ] **DNSSEC** (F131): activar en Cloudflare **y** cargar el DS en DonDominio. Comprobado 2026-12-11: `gymlab.dev` no publica DS ni DNSKEY.
- [ ] **Decidir** Bot Fight Mode y AI Labyrinth (F131).

---

## Fase 117 — Rediseño de flujo del planificador y onboarding (más allá de lo visual) — PENDIENTE

> **Nota (2026-12-06)**: las fases **114**, **115** y **116** de este bloque están archivadas en `COMPLETED.md`; esta es la única que sigue abierta.

**Objetivo**: repensar la **estructura** del wizard del planificador y del resumen del onboarding — menos pasos, todo en una pantalla, otra secuencia de decisión — no solo su piel.

**Overlap:** el pulido de F66/F67 es **solo visual** (dirección A: cards de día, pill de duración, encabezado con músculos) y mantiene el flujo de 3 pasos. Esta fase cambia la estructura y necesita su propio diseño (con mockups en el navegador) y e2e del flujo nuevo.

**Deuda que deja F114 (recomendación del onboarding)**

F114 no toca el onboarding, pero cambia el catálogo que alimenta la recomendación. Al cerrar F114 hay que revisar:

- **Matcher**: `findPredefinedRoutine` (`src/domain/routineResolution.ts:57`) exige objetivo y nivel exactos, equipamiento ⊆ el declarado y, si no hay días exactos, la más cercana. Nunca relaja nivel ni equipamiento. `planRoutine` cae a `generateRoutinePlan` si no hay match.
- **Datos que cambian con F114**: nivel de r40 (pasa a intermedio), contenido de r28/r10/r41, equipamiento de las rutinas de casa (dejan de pedir máquinas) y nombres/descripciones. La rutina recomendada puede cambiar aunque el código del matcher no.
- **Fences**: `routineResolution.test.ts` mide 30/75 combos exactos y 70/75 relajando días. T6 los actualiza a los valores medidos después de la curaduría; no son un objetivo de autoría.
- **Clon del onboarding**: al terminar, el onboarding guarda el plan como rutina custom con `basedOnId` (`OnboardingWizard.tsx:192-211`), no como referencia viva. Los usuarios que ya lo hicieron conservan su copia; los nuevos reciben el contenido corregido. T0 hace que ese clon se traduzca.
- **Decisión pendiente para F117**: ¿la recomendación debe priorizar casa, calidad o duración? ¿Debe evitar clonar y referenciar la predefinida? ¿Qué hacemos con los clones existentes? No se decide en F114.

- [ ] **117.1 — Diseño del flujo**: brainstorming + mockups del wizard y resumen; documentar pasos, estados vacíos/parciales, accesibilidad y decisiones de navegación. No implementar hasta aprobación del diseño.
- [ ] **117.2 — Implementación + e2e**: implementar exactamente el flujo aprobado; probar navegación atrás/adelante, no-match, errores y generación de plan en el e2e del flujo completo.
- [ ] **117.3 — Revisión de la recomendación del onboarding**: decidir prioridad casa/calidad/duración, clon vs referencia y tratamiento de clones existentes. Actualizar las fences con valores medidos tras F114 y fijar la decisión con tests del matcher; no cambiar el matcher por preferencia sin registrar la decisión.

---

## Fases 124 y 126 — Telemetría móvil y legal (2026-10-22)

> Origen (2026-10-22): verificación del build publicado en `app.gymlab.dev` y del contenedor Android. Estado de cada hallazgo al 2026-12-11: (1) build de producción sin claves de telemetría → **resuelto para PostHog** (eventos verificados en el release el 2026-12-06); Sentry sigue sin verificar (F124); (2) `android:allowBackup="true"` → **resuelto en F125** (`allowBackup="false"` + `dataExtractionRules`); (3) avatares pedidos a `images.unsplash.com` → **resuelto en F125** (12 presets locales en `public/avatars/`, 0 requests a Unsplash); (4) iOS sin HealthKit aunque la política lo menciona → bloque «Release iOS» en Mejoras.

### Fase 124 — Telemetría móvil activa: Sentry + PostHog — EN CURSO (red verificada 2026-12-06; queda el transporte de Sentry)

**Objetivo**: que el APK y el build web envíen telemetría pseudónima de verdad, con el gate de consentimiento intacto y verificable por red.

**Contexto técnico (verificado en código, 2026-10-22)**

- `src/lib/telemetry.ts`: gate `producción && claves && consentimiento`. Los SDK se importan dinámicamente **dentro** del gate (`import('posthog-js')`, `import('@sentry/react')`): sin claves no se descargan.
- PostHog: `api_host: 'https://eu.i.posthog.com'`, `capture_pageview: false`, `autocapture: false`, `capture_performance: false` y `before_send` que borra `text`, `innerText`, `value`, `href`, `name`, `$el_text` y `attr__*`.
- Sentry: `tracesSampleRate: 0` y replays 0 — solo excepciones con contexto etiquetado.
- Transporte en Android: JS del WebView (origen `https://localhost`, default de `androidScheme`) → `fetch`/`XHR` de Chromium → permiso `INTERNET` → TLS a `eu.i.posthog.com` / `ingest.de.sentry.io`. **Sin SDK nativo, sin plugin Capacitor intermedio, sin servicio en background.**
- Identidad: `distinct_id` = UUID pseudónimo en `localStorage` del origen; sin GAID/AAID ni huella de dispositivo.

**Tareas**

- [x] **Verificar la red del build release (PostHog)** — hecho 2026-12-06; evidencia archivada en `COMPLETED.md` («Ítems resueltos de fases abiertas»).
- [ ] **Verificar el transporte de Sentry** con una excepción sintética sin datos personales y el gate ON: el evento debe verse en el dashboard de Sentry (`ingest.de.sentry.io`); con el toggle OFF no debe enviarse ningún evento. Bloquea declarar **Crash logs** en Data safety (F130).

> La analítica de producto (heatmap, uso por función, warehouse) se movió a **F159** el 2026-12-11: F124 solo cubre que la telemetría llegue y se cierra con la verificación de Sentry.

**Trampa de verificación (2026-10-22)**: `posthog-js` descarta eventos si el user-agent parece un bot, y `HeadlessChrome` está en esa lista. Con Chrome headless se ve `config.js` y `surveys.js` pero **cero POST**, aunque todo funcione. Hay que falsear el UA (`Network.setUserAgentOverride`) antes de concluir que la telemetría está rota.

**Criterio de aceptación**: con el toggle ON y claves válidas, Exportar produce `data_exported` visible en PostHog EU. Con OFF no se envía ese evento ni sale una captura nueva de PostHog. Sentry no recibe eventos de éxito; su transporte se verifica aparte con una excepción sintética sin datos personales y con el gate correspondiente. Sin claves, los builds de desarrollo no descargan ningún SDK.

### Fase 126 — Legal y Play alineados con el código — EN CURSO (contenido de Data safety con el heatmap y titular de la política)

**Objetivo**: que política, términos y declaraciones digan lo que el código hace, y nada más.

- [ ] **Data safety (contenido)**: que `docs/PLAY-STORE-DATA-SAFETY.md` declare exactamente lo que sale del dispositivo. **Hecho el 2026-12-11 para el heatmap**: el doc ya explica que el código activa `enable_heatmaps` con `autocapture` apagado y que las coordenadas entran en *App interactions*. Falta confirmar la declaración en Play Console (carga: F130) y sumar `$set_once` si algún día se usa `identify()` (F148.9).
- [ ] **Health apps (contenido)**: sin cambios por estas fases (pasos + Health Connect); la declaración ya está redactada en `docs/PLAY-STORE-DATA-SAFETY.md`. La **carga** en Play Console es de F130.
- [ ] **Política de privacidad con el heatmap**: **hecho en la app (es/en, 2026-12-11)** — la política explica el mapa de calor de toques y qué no se envía. **La web (`WebGymLab`) queda DIFERIDA A PROPÓSITO** (decisión del usuario, 2026-12-11): no se toca ahora porque el proyecto sigue cambiando; la alineación de la política web se hace **al final**, cuando el estado del producto esté cerrado y se sepa exactamente qué recolecta la versión publicada. No implementar antes de eso.
- [ ] **Titular de la política**: nombre/razón social y NIF del responsable en la política de la app y de la web (dato del owner; GDPR, más urgente con cuentas — C13).
- **iOS / HealthKit**: el texto de HealthKit se mantiene (iOS se publicará); su revisión contra la implementación vive en Mejoras → «Release iOS».
- **Cuentas (Fases 148–150)**: actualizar política, Data safety y App Privacy solo después de resolver C10 (148.9) y el contrato de borrado (148.8 + 150.2).

**Criterio de aceptación**: una fila de Data safety por cada dato que sale del dispositivo y ninguna que declare algo que el código no hace (incluido el heatmap de F159); la política nombra los hosts externos reales (`eu.i.posthog.com`, `ingest.de.sentry.io`). El backup del sistema desactivado ya se cumplió en F125.

---

## Fase 159 — Analítica de producto (PostHog) — EN CURSO (2026-12-11)

**Objetivo**: saber qué usan los usuarios para decidir en qué mejorar, sin romper el posicionamiento de privacidad.

**Origen**: F100 («telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse», nota de prueba #3), separada de F124 el 2026-12-11 por decisión del usuario («Fase propia de analítica»).

**Depende de**: F124 (que la telemetría llegue). **Las declaraciones** (Data safety, política) las actualiza F126; su carga, F130.

**Reglas que no cambian**: solo con telemetría consentida (OFF por defecto); `autocapture` apagado (no salen textos ni atributos de la UI); todo pasa por el redactor de `domain/telemetry.ts`; los números se reportan sobre la cohorte opt-in.

### Estado (2026-12-11)

| Qué | Estado | Evidencia |
|---|---|---|
| Código del heatmap (`enable_heatmaps: true`, `autocapture` apagado, redactor de `$heatmap_data`) | **Implementado y aprobado** | commits `355869e7` + `498eec99`; review nativo `review-af2794b04b7b9313` **approved + acknowledged** (autoridad consumida); verificador independiente: A–F cumplidos, sin regresiones |
| Configuración en el build de producción | **Verificado** | `telemetry-*.js` emite `enable_heatmaps:!0`, `autocapture:!1`, `capture_performance:!1` |
| En el emulador Android (release firmado, API 37) | **Verificado que arranca e inicializa; sin eventos** | SDK pide `config.js`, `surveys.js` y `dead-clicks-autocapture.js`, consentimiento en `true`, pero **ningún evento de captura** en 7 intentos al endpoint (L18) |
| Entrega de eventos al endpoint | **Sin verificar** | Se decide en 159.2b (dashboard) |
| Data safety y política | **Pendientes por decisión del usuario** | F126 |

### Tareas

- [x] **159.1 — Heatmap de clics: implementado y aprobado (2026-12-11)** — decisión del usuario: «si la quiero, ya despues lidiamos con data safety». Commits `355869e7` (heatmap + redactor de `$heatmap_data` + tests) y `498eec99` (tipado `Partial<PostHogConfig>` que pidió el review). Review nativo `review-af2794b04b7b9313`: **approved + acknowledged**, autoridad consumida; verificador independiente con A–F cumplidos y sin regresiones. Suite 296 archivos / 2.645 passed + 1 skipped; build limpio. Detalle: L17–L19 de `odd/tasks/saneamiento-plan.md`.
- [x] **159.2 — Verificar la configuración y el arranque (2026-12-11)**: el bundle de producción emite `enable_heatmaps: true`, `autocapture: false` y `capture_performance: false` (chunk `telemetry-*.js`); con la telemetría consentida el SDK inicializa y descarga su módulo de heatmap (*dead clicks*) tanto en el build web como en el **WebView de un release Android firmado en el AVD `Pixel_10` (API 37)**, sin `pageerror`. Los tests cubren la config y el redactor. **No cubre** la entrega de eventos: ver 159.2b. Detalle: L17–L18 de `odd/tasks/saneamiento-plan.md`.
- [ ] **159.2b — Verificar en el dashboard (owner)**: el emulador (release, API 37) y el build web **no emitieron eventos de captura** con el consentimiento encendido (L18 de `odd/tasks/saneamiento-plan.md`), así que esta verificación decide si el heatmap funciona: con la telemetría ON en `app.gymlab.dev` o el release Android, el overlay del toolbar pinta el heatmap y las URLs no llevan `?q=`; con OFF no sale nada.
- [x] **159.5 — Endurecer el redactor y el cableado (advisories del review)** — `34baaf7b` (session entry URLs, `$heatmap_data` en array, config completa), `d5526bf9` (`ph_keyword`/`$session_entry_ph_keyword` descartados, `$initial_current_url`/`$initial_referrer`/`$external_click_url` recortados, test del call site) y `327a806e` (el test ejecuta el redactor real y exige la config exacta + sin consentimiento no inicializa). Reviews `review-90a88a4d97aaa6ac` y `review-9580b94200325581` **approved + acknowledged**; el último commit es test-only (medium, sin review due): `ph_keyword`/`$session_entry_ph_keyword` se descartan y se recortan `$initial_current_url`, `$initial_referrer` y `$external_click_url`, con un test del **call site** (`initTelemetry` + `posthog-js` mockeado). Review nativo `review-90a88a4d97aaa6ac` **approved + acknowledged**; el follow-up del call site lleva su propio review.
- [x] **159.6 — `$set`/`$set_once` en el redactor (2026-12-11)** — `before_send` ahora limpia también los campos de persona de primer nivel (`$set`, `$set_once`), que llevan `$initial_current_url`, `$initial_referrer` y `$initial_ph_keyword`; se descarta además `$initial_ph_keyword`. Era inalcanzable mientras la app no llame a `identify()` (F148.9), pero queda cerrado antes de esa fase. 2 tests nuevos; `telemetry.test.ts` 26/26.
- [ ] **159.3 — Uso por función (ex 100.1, nota de prueba #3)** — origen: «telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse». Además del heatmap, un dashboard de qué pantallas y funciones se usan con los eventos existentes (`screen_view`, `calculator_opened`, `workout_started/completed`, `entry_saved`, `steps_synced`…), sumando eventos de función solo donde falten. Reportar siempre sobre la **cohorte opt-in** (telemetría OFF por defecto).
- [ ] **159.4 — Warehouse de PostHog (ex 100.5)** — origen: «recién con backend tiene sentido conectar Supabase/Postgres como fuente para cruzar producto con datos de cuenta». **Diferida**: depende de que exista el backend (F148–F150) y de la decisión C10 (identidad en telemetría), porque cruzar uso con cuenta deja de ser pseudónimo. No se empieza sin una pregunta de producto concreta.

---

## Fase 129 — Monetización — PROPUESTA (2026-10-22)

**Objetivo**: definir e implementar un modelo de ingresos que no rompa el local-first ni el posicionamiento de privacidad.

**Detalle completo**: `../odd/tasks/monetizacion.md` — canales evaluados uno por uno, requisitos técnicos, esfuerzo, ingreso esperado, riesgos, fiscalidad (merchant of record vs IVA propio), legal por opción, métricas y preguntas abiertas.

**Decisión pendiente del owner**: qué opción se ejecuta primero. El documento recomienda afiliados → pack digital → Pro de pago único, y **no** anuncios antes de validar pago.

- [ ] **M1 — Afiliados + apoyo** (0 infraestructura): divulgación de enlaces, 5–10 enlaces contextualizados, página de apoyo, eventos `affiliate_click` / `support_click`. Estos eventos solo miden usuarios con telemetría consentida; reportar el denominador como cohorte opt-in y no cambiar el gate de privacidad.
- [ ] **M2 — Pack digital con merchant of record** (Lemon Squeezy/Paddle): un programa de 12 semanas, página de venta, entrega automática, términos de venta y reembolso.
- [ ] **M3 — Pro de pago único con Play Billing**: 3–5 extras (nunca el catálogo, las calculadoras ni el registro), restauración de compras, pruebas con licencia de prueba.
- [ ] **M4 — Suscripción**: bloqueada hasta que F148 (cuenta) y F150 (sync) estén entregadas; el único argumento honesto es backup/sync en la nube. Necesita fase propia de billing (entitlement, restore, compra anónima → reclamar; resolver C9 antes de implementar).
- [ ] **M5 — Anuncios AdMob**: condicional, solo si M3 falla y con revisión explícita del costo de marca (contradice la banda de privacidad).
- [ ] **Fase 126 absorbe el legal** de la opción elegida: términos de venta, reembolsos, renuncia al desistimiento, ID de publicidad si aplica.

## Fase 130 — Publicación en Play Store — PRIORIDAD ACTUAL (2026-10-22)

**Objetivo**: publicar en el track de producción desde una cuenta **de organización**.

**Detalle completo y check-list de salida**: `../odd/tasks/play-publicacion.md`.

**Prioridad declarada por el owner**: esta fase pasa delante de la 129, que queda documentada pero no urgente.

**Estado (2026-10-30)**: keystore + properties + signingConfig + **AAB y APK release firmados** (`jarsigner`/`apksigner` OK). La ficha está preparada en `release/play-store/`; la subida a testing interno sigue bloqueada por la cuenta de organización/D-U-N-S y por las declaraciones.

**Bloqueadores actuales**: (1) cuenta de organización/D-U-N-S; (2) declaraciones (Health apps/Data safety/content rating/público); (3) subida y verificación desde testing interno. La política live 29/10 ya está desplegada.

- [ ] **Play App Signing**: activar/decidir al subir el AAB.
- [ ] **AAB probado desde testing interno**: instalación desde Play y verificación en dispositivo real.
- [ ] **Subir la ficha** (`release/play-store/`) a Play Console — activos y textos ES/EN listos (2026-10-30).
- [ ] **Declaraciones**: cargar en Play Console Health apps, Data safety (contenido de F126, en `docs/PLAY-STORE-DATA-SAFETY.md`, incluido el heatmap de F159), content rating y público objetivo.
- [ ] **Cuenta de organización** verificada (D-U-N-S si aplica): exime del closed testing con 12 testers que se exige a las cuentas personales nuevas.
- [ ] **Segunda copia del keystore fuera de KeePass** — la copia en KeePass está confirmada (2026-10-30).
- [ ] **Verificación final** en dispositivo real desde producción: instalación, onboarding, entreno completo, export de backup.
- [ ] **Cuentas (Fases 148–150)**: incluir account data/deletion en las declaraciones solo si login/sync se publican en este release. La verificación de cuenta depende de F148 y la de sync de F150; no declarar funciones que no estén en el candidato publicado.

## Fase 131 — Endurecimiento de Cloudflare — CASI CERRADA (quedan MFA/DNSSEC/Bot Fight Mode)

**Objetivo**: cerrar los hallazgos del audit de la zona `gymlab.dev` (incluye `app.gymlab.dev`), la cuenta y la landing.

**Detalle, evidencia y comandos de verificación**: `../odd/tasks/cloudflare-endurecimiento.md`.

**Resumen**: 2 Moderate (MFA de la cuenta, Bot Fight Mode apagado), 2 de transporte (HSTS apagado, TLS mínimo 1.0), 3 de DNS/correo (DMARC y CAA ausentes, DNSSEC deshabilitado), 2 de código web (`security.txt` y headers en la landing) y 2 que no aplican o son decisión (Turnstile sin formularios, AI Labyrinth). **Aplicados 2026-10-24:** HSTS, TLS 1.2, DMARC, CAA, `security.txt` y headers.

- [ ] **MFA** en la cuenta de Cloudflare — detrás de ese login están DNS, Workers, certificados y el dominio. **(Requiere dashboard + teléfono; sigue abierto.)**
- [ ] **DNSSEC**: activar en Cloudflare **y** cargar el DS en DonDominio (sin DS el dominio deja de resolver). **(Sigue abierto: falta el DS en DonDominio.)**
- [ ] **Decidir** Bot Fight Mode y AI Labyrinth (el primero puede desafiar scrapers y previews). **(Decisión de producto pendiente.)**

**Límite de ejecución**: MFA, DNSSEC y Bot Fight Mode son acciones del owner en Cloudflare/DonDominio. No acceder ni modificar esas cuentas sin autorización explícita para el dominio, la operación y la sesión/credencial; registrar evidencia y comprobar resolución/TLS después del cambio.

---

## Fase 135 — Widget en tiempo real (podómetro + notificación) — PLANIFICADA (2026-11-02)

**Objetivo**: que el widget de pasos (y, más adelante, una notificación) se actualice casi al instante, como una app de podómetro, sin abrir la app.

**Origen (verbatim)**: «no se puede actualizar mas seguido? tengo una app que se llama podometro y se actualiza con cada paso detectado del healt connect, cada que se refresca el dato se refresca la app, por lo que me gustaria que fuera asi, dime que limitaciones tenemos y cuales son las posibles soluciones para que se refresque el wifget/notificacion(en un futuro) cada vez que healt connect actualiza el dato».

**Estado**: planificada para otra sesión. No se escribe código hasta cerrar 135.0.

**Punto de partida (ya resuelto, 2026-11-02)**: el refresco best-effort con la app cerrada funciona y está verificado en teléfono real (worker de WorkManager cada ~15 min + tick del widget cada 30 min; commit `d63b3620`). Esta fase baja la latencia de 15–60 min a segundos.

**Orden decidido por el usuario (2026-11-02)**: **Plan A como principal, Plan B como alternativa.**

### Plan A — Podómetro (principal)

Servicio en primer plano con `Sensor.TYPE_STEP_COUNTER`: un evento por paso, la misma vía que usa una app de podómetro. La notificación permanente del servicio **es** el vehículo de la notificación futura.

- **Latencia**: por paso (con throttle de render).
- **Costo**: notificación permanente, permiso `ACTIVITY_RECOGNITION`, declaración de foreground service de salud en Play Console.
- **Limitación**: cuenta solo el sensor del teléfono; Health Connect agrega reloj y otras apps → reconciliar cada 15 min.
- **Throttle**: actualizar widget/notificación cada 30–60 s o cada N pasos; nunca un `RemoteViews` por paso.

### Plan B — Servicio en primer plano + polling a Health Connect (alternativa)

Servicio en primer plano que consulta `aggregate` cada 30–60 s y actualiza el widget.

- **Latencia**: ~1 min.
- **Costo**: notificación permanente + batería (IPC a Health Connect cada minuto) + declaración de FGS.
- **Ventaja**: refleja todas las fuentes (reloj + teléfono), no solo el sensor del teléfono.
- **Cuándo usarlo**: si el Plan A no cubre pasos de reloj/otras apps, o si el dispositivo no expone el sensor.

### Límites de plataforma (no negociables)

- Health Connect **no tiene push**: `aggregate`/`getChanges` son consultas; nada despierta la app cuando entra un paso.
- WorkManager periódico: mínimo **15 min**, best-effort (Doze / App Standby / gestores OEM).
- `updatePeriodMillis` de widget: mínimo **30 min**.
- Alarmas exactas (<15 min): restringidas por Play desde Android 14; no fiables para esto.
- **Solo Android**. En iOS, WidgetKit no permite refresco continuo (15–60 min); Live Activities no es equivalente.

### Subtareas

- [ ] **135.0 — Cerrar decisiones restantes** (próxima sesión): Plan A ya es el principal y Plan B el fallback según las condiciones de arriba; no reabrir esa decisión sin evidencia nueva. Definir throttle de render, lectura inicial/reconciliación con Health Connect, copy de la notificación permanente y comportamiento si el usuario apaga el servicio.
- [ ] **135.1 — Servicio en primer plano** (`FOREGROUND_SERVICE_HEALTH`): ciclo de vida, `START_STICKY`, arranque desde Ajustes, parada explícita, sobrevivir a reinicio si quedó activo.
- [ ] **135.2 — Sensor** (`TYPE_STEP_COUNTER` + `ACTIVITY_RECOGNITION`): obtener primero el total de Health Connect del día como baseline, luego sumar el delta desde el arranque del servicio. Si todavía no hay baseline, marcar el conteo como provisional y no mostrar el delta como total diario. Probar arranque a mitad del día y reinicio/reset del contador.
- [ ] **135.3 — Reconciliación**: `aggregate` de Health Connect cada 15 min para incluir reloj/apps; usarlo como fuente de verdad y reconciliar idempotentemente, sin sumar dos veces datos ya contados por el sensor. Probar llegada tardía de datos y el cruce de medianoche.
- [ ] **135.4 — Widget + notificación**: render throttled, estados (activo / inactivo / sin permiso), deep link a `/pasos`, copy es/en.
- [ ] **135.5 — Ajustes → Permisos**: sumar `ACTIVITY_RECOGNITION` y el estado del servicio al lugar único ya existente.
- [ ] **135.6 — Play Console**: declaración de FGS de salud y de `ACTIVITY_RECOGNITION`; actualizar Data safety.
- [ ] **135.7 — Cierre**: verificación en teléfono real (app cerrada, pantalla apagada, Doze), CHANGELOG, PLAN, commit.

### Criterios de aceptación (borrador)

- Con el servicio activo y baseline establecido, el widget refleja un nuevo paso en ≤60 s con la app cerrada y la pantalla apagada; antes del baseline muestra estado provisional, no un total falso.
- El número del widget converge con `/pasos` (Health Connect) después de la reconciliación.
- Apagar el servicio devuelve el comportamiento best-effort de 15–30 min sin romper nada.
- Consumo: el servicio no aparece en el top de batería en 24 h.

---

## Fase 145 — Convivencia con ponytail — EN CURSO (145.1 hecha, 2026-12-05)

**Objetivo**: fijar el contrato de precedencia entre ponytail (cómo se escribe), ODD (alcance, specs y tests) y RDD (aprobación), y verificarlo en una tarea real.

**Origen (verbatim)**: «ver la compatibilidad en el flujo de la skill ponytail en el proyecto»

**Trabajo previo ya hecho**: `ponytail 5.3.3` instalado global (`opencode plugin add @dietrichgebert/ponytail`) con sus seis skills. Análisis de compatibilidad: ~90%. El único roce estructural es la doble autoridad de review — `/ponytail-review` nunca reemplaza `gentle-ai review`.

**Doc**: `../odd/tasks/fase-145-convivencia-ponytail.md`

### Tareas

- [x] **145.1 — Verificar la instalación existente** — hecho 2026-12-05; evidencia en `COMPLETED.md`.
- [ ] **145.2 — Escribir el contrato de precedencia** en el `AGENTS.md` del proyecto: ponytail gobierna la autoría, ODD el alcance/los `S#`/la política test-first, RDD la aprobación. `/ponytail-review` y `/ponytail-audit` son consejo, nunca reemplazo de `gentle-ai review`.
- [ ] **145.3 — Verificación en una tarea real**: ejecutar un cambio chico con las dos reglas activas y registrar si ponytail recortó un `S#`, si salteó el RED de ODD o si generó ruido.

---

## Fase 148 — Cuentas y migración de usuarios legacy — EN CURSO (2026-11-14): T1 hecha, T2 pendiente

**Objetivo**: cuentas reales y migración de los usuarios existentes **sin perder un solo dato**, con ventana de tres meses y solo-lectura al final.

**Origen (verbatim)**: «añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon»

**Decisiones base**: las versiones anteriores a F148 permiten uso anónimo; en el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque y la cohorte legacy conserva el modo anónimo **solo** durante tres meses. Migración aditiva con backup previo/export disponible; adopción automática si la cuenta está vacía y elección explícita si ya tiene datos; al día 91 solo-lectura con explicación. Auditar las 30 tablas y cerrar C1–C14 antes de escribir código.

**Rollout confirmado por el usuario (C15)**: desde el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque; la cohorte legacy conserva el uso anónimo durante tres meses desde el corte. Registrar en el release la versión/fecha exacta y probar ambas cohortes.

**Depende de**: 147 (cerrada 2026-12-06). **Supersede**: Fase 133.

**Doc**: `../odd/tasks/fase-148-cuentas-y-migracion-legacy.md`

### Tareas

- [x] **148.1 — Auditoría de las 29 tablas** — hecha 2026-11-14 (la 30.ª, `achievementClaims`, queda para 148.2); evidencia en `COMPLETED.md`.
- [x] **148.2 — Cerrar C1–C14 (2026-12-11)** — decisiones registradas con su evidencia en `odd/tasks/fase-148-2-decisiones.md` y en el Log de `../odd/tasks/fase-148-cuentas-y-migracion-legacy.md` (L11–L14). Resumen: base local **por cuenta** con adopción al iniciar sesión (sin datos → login primero; con datos → app normal y login en «Más»); seed por `slug`+día; singletons por clave natural y `meta` partida en allowlist; LWW por día; la copia manda al restaurar; **gana lo más reciente** entre borrado y edición (hora del dispositivo, recortada si viene del futuro); cursor por revisión del servidor; puntero único al plan activo; telemetría **pseudónima**; logros sincronizados por `claimKey`; borrado por página web + app. **Pendientes**: C13 (titular, dato del owner) y C9 (diferida hasta M4).
- [ ] **148.3 — Detección legacy/nueva**: no usar la mera existencia de filas como detector, porque el seed crea ejercicios y rutinas en una instalación nueva. Detectar la cohorte antes del seed o distinguir filas de usuario de filas sembradas con un marcador fiable. Aplicar C15: desde el release F148, las instalaciones nuevas requieren cuenta; la cohorte legacy mantiene acceso anónimo tres meses desde el corte. Probar base limpia después del seed y base legacy con datos reales; ninguna debe clasificarse como legacy por filas de catálogo.
- [ ] **148.4 — Auth**: Supabase EU, Google/Apple/magic-link, sesión persistida en almacenamiento seguro. **Región (ex 100.6)**: crear el proyecto en Supabase EU (Frankfurt) y comprobar que la app apunta a esa región antes de actualizar la política (F126); no declararla implementada sin el proyecto activo como evidencia.
- [ ] **148.5 — Migración sin pérdida**: backup previo exportable, export siempre disponible y migración aditiva a **v23** (la v21 es de F147 y la v22 de F158: `achievementClaims`).
- [ ] **148.6 — Adopción**: cuenta vacía → adopción automática; cuenta con datos → elegir entre fusionar por `uid` o conservar lo local como copia exportada. Antes de habilitar merge, mapear cada FK numérica local al padre ya fusionado y remapear las relaciones en una transacción. Probar dos bases con ids numéricos coincidentes pero `uid` distintos, incluyendo `workoutSets→workouts`, `routineDays→routines` y `routineItems→routineDays`; no debe haber huérfanos, cruces entre usuarios ni pérdida de filas. Si una relación no puede remapearse sin pérdida, detener el merge automático y usar la opción explícita de conservar/exportar.
- [ ] **148.7 — Ventana y cierre**: tres meses con recordatorios; al día 91, solo-lectura con un mensaje que explique el motivo y la salida. El prompt nunca aparece en medio de un entrenamiento.
- [ ] **148.8 — Borrado de cuenta end-to-end (incluye ex 100.4)**: borrar datos locales y remotos, revocar/invalidar la sesión y retirar la identidad/contexto de PostHog y Sentry. Coordinar tombstones con F150.2 y publicar la URL web de eliminación para Play. Probar que una sincronización posterior no resucita registros borrados; no declarar el borrado terminado hasta verificar el flujo in-app y la URL.
- [ ] **148.9 — Identidad en telemetría (ex 100.3)**: implementar **solo** la decisión C10 de 148.2 — vincular `distinct_id` a `user.id` (`identify` al loguear, `reset` al cerrar sesión o borrar la cuenta) o mantenerlo pseudónimo por dispositivo. El gate de consentimiento no cambia (sin opt-in no sale nada). Si se vincula, actualizar política y Data safety («vinculado a la identidad») en F126 antes del release.

### Decisiones abiertas C1–C14 (se cierran en 148.2; origen: F133, archivada en `COMPLETED.md`)

- **C1 — Cambio de cuenta en el mismo dispositivo**: la spec conserva lo local al hacer logout (S8) y sube todo en el primer login (S6). Entrar con otra cuenta subiría los datos de A a B, y el cursor de A saltearía los de B. Decidir: particionar Dexie/outbox/cursor por cuenta, o bloquear el cambio hasta borrar lo local.
- **C2 — FKs al seed**: `workoutSets.workoutId`, `routineDays.routineId`, `routineItems.routineDayId` y `sessionJournals.workoutId` son ids numéricos locales; `workouts.routineId`/`routineDayId` y `activeProgram.routineId` apuntan a rutinas del seed, que no viajan y cuyo `uid` se regenera en cada `SEED_VERSION`. Decidir: traducir todo a uid o usar `slug` + `dayIndex` para el seed.
- **C3 — Singletons**: `profile` (id=1), `activeProgram` (id=1), `meta` (PK=key) y `exerciseNotes` (PK=exerciseId). `activeProgramRepo.set` hace `clear()`+`add`, así que cada activación genera un `uid` nuevo. Decidir: uid determinístico por singleton/clave, o apply por clave ignorando el uid.
- **C4 — Tablas por día**: `dailySteps` tiene índice único `&localDate`; `bodyWeight`, `bodyMeasurements`, `skinfolds` y `mealEntries` también son por día. La spec los trata como hechos que se suman, pero dos dispositivos el mismo día chocan con el índice único. Decidir: merge por día (LWW) o unión por uid quitando el índice.
- **C5 — Restore de backup con sync**: `importBackup` hace `clear()`+`bulkAdd`; `clear()` no dispara hooks `deleting`, así que no hay tombstones y `bulkAdd` encola todo. Decidir: restore solo local (y el pull revive lo borrado), “verdad local” (push + tombstones de lo que falta) o exigir logout/wipe antes.
- **C6 — Contrato de revisión/cursor**: el `revision` del push no debe avanzar el cursor (saltearía registros de otros dispositivos), y un UPDATE debe generar revisión nueva (hoy el default `nextval` solo aplica en INSERT). Definir el RPC y el loop.
- **C7 — Tombstone vs edición posterior**: la spec define la regla solo para series. Para workouts, rutinas y notas: ¿una edición posterior resucita? Es la garantía central de S5.
- **C8 — `periodizationPlans.isActive`**: dos dispositivos activan planes distintos → dos filas `isActive: true`; el LWW por fila no lo resuelve. Decidir si activar uno desactiva el resto.
- **C9 — Compra anónima (M4)**: si la cuenta es opcional, un usuario puede comprar sin cuenta. Definir el flujo de “reclamar compra” al registrarse.
- **C10 — Identidad en telemetría**: `identify` con `user.id` cambia Data safety de “pseudónimo” a “vinculado a la identidad”. Confirmar la decisión y el gate de consentimiento.
- **C11 — Stub social obsoleto**: `socialProfiles`/`posts`/`postMedia` con `remoteId`/`syncedAt` no se sincronizan en esta fase; no construir sobre ese stub.
- **C12 — Auto Backup apagado**: la Fase 125 dejó `allowBackup="false"`; los anónimos no tienen respaldo. Mitigación: prompt de cuenta + export. Confirmar que se mantiene.
- **C13 — Titular de la política**: el titular de la Fase 126 sigue pendiente; con cuenta pasa a ser más urgente (GDPR).
- **C14 — Borrado de cuenta en Play**: requiere URL web además del flujo in-app.

---

## Fase 149 — Modo sin conexión estilo Steam — PLANIFICADA (2026-11-13)

**Objetivo**: app completa sin red después de un login online, con revalidación diferida y cola de salida que se vacía sola.

**Decisiones**: login online una vez; revalidación cada 30 días con aviso a los 7; escritura offline limitada a entrenos terminados (append-only, sin editar rutinas); outbox con `pending`/`sent`/`failed`; refresh token en almacenamiento seguro (Keychain/Keystore).

**Depende de**: cerrar F148.2–148.5 y tener sesión/token persistidos de forma segura en 148.4. **Doc**: `../odd/tasks/fase-149-offline-real.md`. No empezar el flujo offline antes de aprobar el gate de cuenta y la detección legacy/nueva.

### Tareas

- [ ] **149.1 — Gate de arranque**: con sesión local válida, la app abre sin red.
- [ ] **149.2 — Revalidación**: ventana de 30 días, aviso a los 7 y flujo de reconexión.
- [ ] **149.3 — Escritura offline**: registrar entrenos terminados sin red (append-only), con RED previo. Editar rutinas offline queda fuera de alcance.
- [ ] **149.4 — Outbox**: `pending`/`sent`/`failed` persistida, reintento acotado, nada se descarta en silencio.
- [ ] **149.5 — Listener de conectividad**: transición de modo automática que no interrumpe un entreno en curso.
- [ ] **149.6 — Token**: refresh token en Keychain/Keystore y validación local por expiración.

---

## Fase 150 — Sincronización multi-dispositivo — PLANIFICADA (2026-11-13)

**Objetivo**: dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.

**Decisiones**: LWW con `updated_at` asignado por el servidor; `client_updated_at` guardado aparte y usado solo para mostrar; tombstones para borrados; push/pull con cursor; cierre con prueba de dos dispositivos reales.

**Depende de**: 147 (cerrada), 149 y los contratos de merge/borrado de 148.6/148.8. **Doc**: `../odd/tasks/fase-150-sync-multidispositivo.md`.

### Tareas

- [ ] **150.1 — Contrato de escritura**: `updated_at` lo asigna el servidor; `client_updated_at` queda local y solo informa.
- [ ] **150.2 — Tombstones (incluye ex 100.4)**: borrados que se propagan como marca, con test de no-resurrección; cubre el borrado a pedido junto con 148.8.
- [ ] **150.3 — Push/pull con cursor**: subida de la outbox y bajada desde el último cursor, idempotente por `uid`. **Cuándo se sincroniza (ex 100.2, nota de prueba #5: «sincronizar los datos de usuario con Supabase manualmente o por periodo»)**: automático al reconectar (listener de 149.5) y periódico con la app abierta, más un botón «Sincronizar ahora» en Ajustes con estado visible (pendientes / última sincronización / error). Ningún disparador interrumpe un entreno en curso.
- [ ] **150.4 — Colisiones**: resolución por `uid`; solo ante colisión real se ofrece el flujo de elección de 148.6.
- [ ] **150.5 — Prueba de dos dispositivos**: ambos offline, ambos escriben y reconectan; comparar la misma proyección normalizada de datos de usuario sincronizados por `uid` y sus relaciones. Excluir `client_updated_at`, ids locales, cursores, outbox y estado propio del dispositivo; no exigir igualdad byte a byte de las bases Dexie. Verificar además que no queden FKs huérfanas ni tombstones que resuciten.

---

## Fase 154 — follow-ups diferidos (motor de fatiga por músculo)

La fase quedó entregada y archivada en `COMPLETED.md`. Quedan fuera de alcance, por decisión: **154.3** RIR, **154.4** `strengthOf`, **154.5** re-indexar `attributeVolume` a 18 slugs, **154.7** modo fuerza y **154.6** kg real en peso corporal/asistidas/unilaterales (el único que mejora exactitud; afecta volumen y 1RM, no la fatiga). No hay trabajo asignado: se retoman solo si se piden.

---

## Mejoras identificadas (sin fase asignada)

- **Chapas — forma independiente del metal:** hoy la forma se deriva del tier. Para un oro-rectángulo (dificultad ≠ nivel) hace falta un campo de dificultad en el dominio (`AchievementMedal` ya acepta `shape`).
- **Release iOS (sin fase hasta decidir la fecha de publicación; iOS sí se publicará — decisión del 2026-12-11):**
  - **HealthKit (pasos)**: implementarlo en el build iOS antes del primer release.
  - **Abrir ajustes del sistema**: el botón se oculta en iOS; falta el plugin Swift y su verificación en Xcode/Mac (no se puede compilar en este equipo).
  - **Política**: revisar `privacidad.secciones.salud`, `permisos` y Términos (app y web) contra la implementación real de HealthKit.
  - **App Store**: completar App Privacy (equivalente de Data safety) y, si hay cuentas, el login con Apple de F148.4.

---

## Referencia del proyecto

## Producto

App web mobile-first de entrenamiento:
- Seguimiento de series/reps/peso
- Catálogo de rutinas + programa activo
- Calendario (días hechos vs programados)
- Anillo de progreso (sesión + programa)
- Dummy muscular con fatiga
- Papers científicos + **Guías** (nutrición/entrenamiento)
- Perfil, calculadoras, biblioteca de ejercicios con media
- Offline PWA → Capacitor Android
- **Cimiento** de red social (schema/repos; UI feed futura)

Datos: **local-first (Dexie)**. Repositorios desacoplados → Supabase entra en las **Fases 148–150** (cuentas, offline y sync); la fase social puede reutilizarlo.

---

## Arquitectura de carpetas

```
ProyectoGymLab/
├── content/training-library/   # fuente offline seeds/guías
└── gymlab-app/
    ├── PLAN.md, AGENTS.md, CHANGELOG.md
    ├── public/exercises/     # media free-exercise-db + SVG
    └── src/
        ├── domain/           # puro: dates, streak, calendar, fatigue, progress, social types
        ├── data/seed + repositories/
        ├── store/            # sesión activa
        ├── pages/ components/
        └── ...
```

### Capas

| Capa | Regla |
|------|-------|
| `domain/` | Sin React/Dexie |
| `data/repositories/` | Interfaces; hoy Dexie, mañana API |
| `pages/` + `components/` | Cero queries Dexie directas preferible (hooks OK) |
| `store/` | Solo sesión efímera |

---

## Site map

```
/
├── Entrenar (/)                         # stats, anillo programa, mini-calendario bajo racha, CTA
│   ├── Sesión (/entrenamiento/active)   # anillo % sesión, finalizar ejercicio
│   └── Calendario (/calendario)         # vista mes completa (comparte MonthCalendar)
├── Rutinas (/rutinas)                   # Mis rutinas (custom) + Predefinidas
│   ├── Nueva (/rutinas/nueva)           # builder rutina custom
│   ├── Editar (/rutinas/:slug/editar)   # solo custom
│   └── Detalle (/rutinas/:slug)         # play, ETA, seguir programa
├── Papers (/papers)
├── Más (/mas)
│   ├── Ajustes (/ajustes)               # toggle modo noche/día
│   ├── Perfil (/perfil)
│   ├── Guías (/guias, /guias/:slug)
│   ├── Cuerpo (/cuerpo)                 # dummy + fatiga
│   ├── Calculadoras (/calculadoras/*)
│   ├── Ejercicios (/ejercicios/*)
│   └── [futuro] Comunidad
```

Tab bar: `Entrenar · Rutinas · Papers · Más`

---

## Design system

Tema **dual** (modo noche/día), acento dorado en ambos:

| Token | Noche | Día |
|-------|-------|-----|
| `--bg` | `#121214` | `#FFFFFF` |
| `--bg-elevated` | `#242422` | `#F5F3EE` |
| `--fg` | `#F8FAFC` | `#17171A` |
| `--accent` / `--cta` | `#D9B384` | `#B07F2E` (dorado oscuro p/ contraste) |
| `--accent-soft` | `#FDDDB4` | `#8A6620` |
| `--success` | `#22C55E` | `#15803D` |
| `--danger` | `#EF4444` | `#B91C1C` |
| `--border` | `#3A352B` | `#E3DACB` |

- Se aplica vía `data-theme="night|day"` en `<html>`; gold-gradient/text se mantienen dorados.
- Persistencia: `localStorage` (primer paint sin flash) + `meta.theme` (Dexie).

Oswald + Barlow · Lucide · motion 150–300ms · `prefers-reduced-motion`

---

## Modelo Dexie (v2+)

```
meta, exercises, routines, routineDays, routineItems,
workouts, workoutSets, papers, guides, profile, activeProgram, prs,
exerciseAlias, socialProfiles, posts, postMedia,        # social stub (sin uso)
bodyWeight, bodyMeasurements, skinfolds, exerciseNotes,
dailySteps, sessionJournals, benchmarkResults,
foods, mealEntries, supplements,
progressPhotos, workoutTemplates, periodizationPlans, achievementClaims
```

- **30 tablas**. El sync de F150 cubre las tablas de usuario + `meta`; no viajan catálogo, `prs`, `exerciseAlias`, social ni `progressPhotos`.
- **F158/T2/T4 implementado**: `achievementClaims` (v22, índice único `claimKey`) ya está en el schema y en `ALL_TABLES`; `achievementClaimRepo` hace inserción idempotente; el backup/restore ya restaura claims en replace y los une por clave natural en merge, reconstruyendo legacy desde el meta si el archivo es viejo. La tabla no está en `SYNC_TABLES` porque `backfillUidV7` (v21) itera esa lista y la tabla nace en v22; el repo setea `uid`/`updatedAt`.

- Fechas de negocio en **local** `YYYY-MM-DD`.
- Seed versionado (`meta.seedVersion`).
- IDs seed < 10000; user/custom ≥ 10000 o UUID en social.

### Media ejercicios

- Fuente primaria: **free-exercise-db** (Unlicense).
- Campos: `imageUrls[]`, `externalId`, fallback SVG por grupo.
- Componente `ExerciseMedia` (2 frames inicio/fin).

---

## Verificación

| Check | Método |
|-------|--------|
| Dev | `npm run dev` |
| Build | `npm run build` |
| Typecheck + production build | `npm run build` (ejecuta `tsc -b`; no usar `npx tsc --noEmit` como evidencia) |
| Streak/calendario | fechas locales correctas |
| Media | offline en public/exercises |
| Mobile | 375×812 |

---

## Skills

`.opencode/skills/`: frontend-design, ui-ux-pro-max, site-architecture, software-architecture, accessibility, seo, webapp-testing.

Skills remota (*installed on demand*): **`mobile-app-ui-design`** (https://github.com/ceorkm/mobile-app-ui-design) — metodología de UI/UX móvil (paleta 60/30/10, grid 8-pt, sombras tintadas, Peak-End, Trojano Horse/Vanity Mirror/Comfort Trap). Referenciada desde la Fase 31.
