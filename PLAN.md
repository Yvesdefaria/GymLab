# GymLab App — Plan de implementación

Stack: **Vite + React 19 + TypeScript + Tailwind + Dexie + Zustand + Recharts + PWA → Capacitor (Android)**

Prototipo HTML en `../GymLab/` = solo referencia de marca. No modificar.

Fuente de contenido offline: `../content/training-library/`.

> **Fases totalmente cerradas → `COMPLETED.md`** (no requieren revisión).
> **Este archivo contiene SOLO lo pendiente o por revisar.**

## Acciones del owner (fuera del código) — verificado 2026-12-11

Lo que bloquea la publicación o la seguridad y solo puede hacer el dueño de las cuentas. Cada ítem se marca en su fase.

- [ ] **Cuenta de organización de Play + D-U-N-S** (F130) — exime del closed testing con 12 testers. **En espera (2026-12-12)**: el owner está constituyendo una empresa para publicar como organización («estoy intentando hacerlo mediante empresa para poder saltarme los 12 testers, pero de momento está en espera»). Verificado en Play Console Help (answer/14151465): la prueba de 12 testers × 14 días aplica a **cuentas personales creadas después del 13/11/2023**. El owner tiene una cuenta personal **posterior** a esa fecha (Q21 B), así que no lo exime. **Decisión Q22 A**: **esperar a la empresa**; mientras tanto la app queda en **pruebas internas** (sin revisión ni regla 12×14) y se publica cuando llegue el D-U-N-S.
- [ ] **Declaraciones de Play Console** (F130; el contenido lo prepara F126): Health apps, Data safety, content rating y público objetivo. *Crash logs* espera la verificación de Sentry (F124).
- [ ] **Verificar el transporte de Sentry** en su dashboard (F124) — excepción sintética con el gate ON; OFF sin eventos.
- [ ] **Play App Signing, subida del AAB a testing interno y de la ficha** (`release/play-store/`) (F130).
- [ ] **Segunda copia del keystore** fuera de KeePass (F130) — decisión Q18 A: **archivo cifrado en un pendrive** guardado en otro lugar físico **y** otra copia cifrada en una nube distinta de la de KeePass (dos lugares independientes; es la única pérdida irreversible).
- [ ] **Titular de la política** (nombre/razón social y NIF) en app y web (F126) — más urgente con cuentas (C13). Será **la empresa** cuando esté constituida (Q17).
- [ ] **Estado de los reviews nativos (ronda 2026-12-15/17)** — cada unidad en un worktree desprendido (`.worktrees/rv-*`) en su commit final; `GENTLE_PI_REVIEW_RELAY_PI_TIMEOUT_MS=3600000`. Con el equipo saturado el proveedor agotaba su tiempo; con el equipo libre funcionó.
  - **Aprobados (12)**: 148.5 (a) `review-1b3578c5e50814c2`, (b) `review-d36c536e413dcfa4`, (c) `review-0e3a38ffef0820e9`, (d) `review-351f6132d25e8e50`; cuentas `review-4ffe0304ac3581a0`; motor de identidad `review-49eddfcdb5adb774` (2 BLOCKER corregidos, `b046f5d5`); restaurar `review-470759c54b0ef46e`; F135 tramo 1 `review-c9574b6cb7df51db`, tramo 2 `review-225d91bec514a466`, tramo 3 `review-efc94a11db8c7f32`, tramo 4b `review-14b37e68d1c0b9f9` (corregido: refresco inmediato del widget); copia v3 `review-f629212e4930da6d` (corregido: lectura en una transacción, `a0f65383`); arreglos `1832b8bd..8cfb9665` `review-8588d1f6aee4796d`; arreglos `8cfb9665..a0f65383` `review-f3f15c351f386061`. **No requerían review** (riesgo medio): 148.5 (f) y `2f718e8c..28bae9ee` (guardián «tú», política, reloj). Avisos aplicados: `e00a6fc3`, `70bb11c5`, `3af75dd1`, `8cfb9665`.
  - **RDD desactivado para este clon (2026-12-17, decisión del usuario)**: `gentle-ai review mode disable --scope clone` → `off (decided by clone_local)`; global sigue `on`. Motivo: (e) y 4c quedaron escalados y no se pueden abandonar ni reparar (`native-abandon-ineligible`, `repair` `unsupported`). Los aprobados siguen registrados; el push y el PR los decide el usuario con la política normal del repo.
  - **Estado final por linaje**:
    - (e) `review-7e34aeeb67182c2c` (rango `a047faa4..0486c7cd`, worktree `.worktrees/rv-e`): escalado `native_stop_required` (R3-001 de causalidad desconocida). Inspección de solo lectura hecha (2026-12-17): el texto del hallazgo no se expone y no hay continuación; no se puede abandonar (escalado). Solo queda desactivar RDD para el clon o dejarlo abierto.
    - ~~(g)~~ **Resuelto (2026-12-17)**: abandonado (`operator_disposition`, decisión del usuario: «debe tener un español neutro como el resto de la app/proyecto») y re-revisado con el diseño de la ventana legacy como contexto → **aprobado** `review-3254eec775d5484b`. Follow-ups (2026-12-18): ~~el reset borra `GymLabBackup` best-effort (sin registro ni reintento si otra pestaña la bloquea)~~ **resuelto (S3, `2884047f`)**: registra el error con `console.error` y conserva el tope de 3 s; ~~`backfillCatalogRefs` saltea `dayIndex` si ya hay slug~~ **resuelto (S4, `0afc108c`)**; ~~el resolver exige `routineDays` aunque no haya día~~ **resuelto (S5, `36f56efe`)**.
    - ~~F135 tramo 4a~~ `review-27da6b3d22a9a049`: **abandonado (2026-12-17, decisión del usuario: «abandonalo y documentalo para mas tarde solucionarlo/refactor del codigo»)**. El hallazgo R3-001 (no re-agendar el refresco de Health Connect al encender la pantalla) no se cumplía en el candidato (sí llama `scheduleNextBaseRefresh()`, línea 213) y ese timer ya no existe tras `02b05416`. ~~**Pendiente para un refactor posterior**~~ **Hecho (2026-12-18, T1, `cbf711f3`)**: `LiveStepsScreenCycle` extrae el ciclo de pantalla como decisión pura (acciones ordenadas, arranque repetido y `SCREEN_OFF` perdido) con `LiveStepsScreenCycleTest` en JVM; 101 tests Android en verde.
    - F135 tramo 4c `review-4beb81685521ff8b`: escalado; el helper ya se renombró en su definición (`7b961c1e`, `openAppDetailsSettings`, sin review requerido). **Abandonar no es posible** en linajes escalados (`native-abandon-ineligible`) y el `repair --preflight` dice `unsupported`: solo queda desactivar RDD para el clon o dejarlo abierto.
  - **Follow-ups técnicos**: ~~pico de memoria al crear la copia previa~~ **cerrado 2026-12-18: consistencia sobre memoria por decisión del usuario, límite conocido fijado por test en `migrationSnapshot.findings.test.ts` (S2)**; `3af75dd1` sin review (chico); ~~rechazo sin capturar del listener de primer plano en `useHealthSyncHost`~~ **resuelto (2026-12-18, `92b3e53f`)**; ~~ventana legacy con reloj monótono~~ **hecho 2026-12-18: `legacyWindowStateNow` (`src/data/legacyWindowClock.ts`), comparte `gymlab.sessionClockHighest`**; reset con cuenta (148.8).
- [ ] **Reviews nativos de F148.5 (a)–(f) + instalación en el teléfono** — **(a)–(d) aprobados** (`review-1b3578c5e50814c2`, `review-d36c536e413dcfa4`, `review-0e3a38ffef0820e9`, `review-351f6132d25e8e50`); **(f)** no requería review; **(e)** escalado (`review-7e34aeeb67182c2c`, ver arriba; RDD desactivado para el clon el 2026-12-17). **Instalación hecha (2026-12-18, L2)**: build release instalada en el Realme del usuario (la firma coincide, `firstInstallTime` conservado) y el usuario confirmó la fila «Copia previa a la actualización» en Backup.
- [x] **Review nativo de 553bd647 (F148.5 a1)** — **cubierto** por el review nativo de (a) aprobado el 2026-12-15 (`review-1b3578c5e50814c2`, rango `207edfdd..05e498a0`, que incluye `553bd647`; ver arriba). El linaje viejo `review-8617a1496ab9fdad` quedó superado; con RDD desactivado para el clon (2026-12-17) ya no bloquea push/PR.
- [x] **Review nativo de las cuentas sin Supabase y del motor de identidad (2026-12-15/17)** — **aprobados**: cuentas `review-4ffe0304ac3581a0`, motor de identidad `review-49eddfcdb5adb774` (2 BLOCKER corregidos, `b046f5d5`), restaurar `review-470759c54b0ef46e` y F135 widget en vivo tramos 1/2/3/4b; ver «Estado de los reviews nativos». La declaración FGS health en Play Console (`docs/play/play-fgs-health-declaration.md`) sigue pendiente del owner (ver F135.6 y F130).
- [ ] **Proyecto de Supabase (F148.4)** — pasos concretos (decisiones del grilling 2026-12-12):
  1. Crear la cuenta de Supabase con **un correo del proyecto** (no personal) y activar la **verificación en dos pasos**.
  2. Crear la organización **«GymLab»** en el plan **Free**.
  3. Crear el proyecto en la región **EU Central (Frankfurt)**; guardar la contraseña de la base en un gestor de contraseñas.
  4. Dejar en las variables de entorno locales (nunca en el chat ni en el repo) `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. La clave `service_role` **nunca** va en la app.
  5. **Google**: crear las credenciales OAuth en Google Cloud Console (cliente web + Android) y cargarlas en Supabase › Auth › Providers.
  6. **Correo**: elegir un servicio transaccional (el agente verifica opciones y precios antes), verificar `gymlab.dev` con registros DNS en Cloudflare y cargar el SMTP en Supabase.
  7. Cuando lleguemos a los workflows: secretos de GitHub para el keepalive y el volcado cifrado (el agente indica cuáles).
- [ ] **MFA en la cuenta de Cloudflare** (F131).
- [ ] **DNSSEC** (F131): activar en Cloudflare **y** cargar el DS en DonDominio. Comprobado 2026-12-11: `gymlab.dev` no publica DS ni DNSKEY.
- [ ] **Bot Fight Mode: activar** en `gymlab.dev` (Q19 A) · **AI Labyrinth: no activar** (Q20 B, para que los asistentes de IA puedan leer y recomendar la web) (F131).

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

- [ ] **Data safety (contenido)**: que `docs/play/PLAY-STORE-DATA-SAFETY.md` declare exactamente lo que sale del dispositivo. **Hecho el 2026-12-11 para el heatmap**: el doc ya explica que el código activa `enable_heatmaps` con `autocapture` apagado y que las coordenadas entran en *App interactions*. Falta confirmar la declaración en Play Console (carga: F130) y sumar `$set_once` si algún día se usa `identify()` (F148.9).
- [ ] **Health apps (contenido)**: actualizado por F161 T6 (pasos + datos del reloj de Health Connect: 8 permisos y justificación por tipo en `docs/play/PLAY-STORE-DATA-SAFETY.md`); la **carga** de la declaración actualizada en Play Console es del owner/F130.
- [ ] **Política de privacidad con el heatmap**: **hecho en la app (es/en, 2026-12-11)** — la política explica el mapa de calor de toques y qué no se envía. **La web (`WebGymLab`) queda DIFERIDA A PROPÓSITO** (decisión del usuario, 2026-12-11): no se toca ahora porque el proyecto sigue cambiando; la alineación de la política web se hace **al final**, cuando el estado del producto esté cerrado y se sepa exactamente qué recolecta la versión publicada. No implementar antes de eso.
- [ ] **Titular de la política**: nombre/razón social y NIF del responsable en la política de la app y de la web (dato del owner; GDPR, más urgente con cuentas — C13).
- **iOS / HealthKit**: el texto de HealthKit se mantiene (iOS se publicará); su revisión contra la implementación vive en Mejoras → «Release iOS».
- **Cuentas (Fases 148–150)**: actualizar política, Data safety y App Privacy solo después de resolver C10 (148.9) y el contrato de borrado (148.8 + 150.2).

**Criterio de aceptación**: una fila de Data safety por cada dato que sale del dispositivo y ninguna que declare algo que el código no hace (incluido el heatmap de F159); la política nombra los hosts externos reales (`eu.i.posthog.com`, `ingest.de.sentry.io`). El backup del sistema desactivado ya se cumplió en F125.

---

## Fase 160 — Ordenar y sanear el proyecto (auditoría 2026-12) — EN CURSO: orden, errores y desacoplamiento (Olas 1–3) hechos 2026-12-21; **pendientes cerrados 2026-12-29** (`odd/tasks/fase-160-cierre.md`); solo queda iOS, para cuando se publique

Origen: auditoría de solo lectura en [`docs/auditoria-2026-12/`](docs/auditoria-2026-12/README.md) (inventario, errores, archivos fuera de lugar, duplicados y acoplamientos) y su spec `odd/tasks/auditoria-proyecto-2026-12.md`. Pedido del usuario: «agregalo como fase, usa brainstorming y grill me para arreglar el proyecto segun lo que has encontrado». **No se ejecuta nada hasta cerrar el diseño** (brainstorming → aprobación → grilling → spec en `docs/specs/2026-12-18-saneamiento-proyecto-design.md` → plan).

Frentes candidatos (alcance y orden se deciden en el diseño):
- [x] **160.A — Errores reales** — **hecho 2026-12-20** (`odd/tasks/fase-160-errores-y-ola1.md` T1–T3: los 4 de la auditoría + 5 del repaso de acoplamientos, cada uno con test). (comprobados): clave i18n `session.repsPesoCorporal` inexistente (`SessionProgress.tsx:56`, `SessionSummaryView.tsx:101`); GPS de cardio sin `clearWatch` efectivo (`useCardioTracking.ts:176`); meta de pasos por defecto 7 000 (web) vs 10 000 (`WidgetRender.java:32`); `public/test-animations.html` publicado.
- [x] **160.B — Tests**: estructura, nombres y cabeceras **hechos** (T5) y sondas fuera; **hechos** también e2e rotos, sondas y tests Android de plantilla (comprobado 2026-12-28); y el subconjunto `smoke` corre en cada pull request (2026-12-29; falta verlo correr en GitHub).
- [x] **160.C — Orden del repo** — **hecho 2026-12-18** (`odd/tasks/fase-160-saneamiento.md` T1–T6; skills en `~/.agents/skills`, restos en `Desktop/limpiezaproyecto`, docs a la raíz, `AGENTS.md` único, tests por capa/funcionalidad con cabecera, huérfanos de `public/`). Pendiente de este frente: duplicados referenciados de `public/`.: skills de agentes dentro del repo (`.opencode/skills`, duplicados en `gymlab-app/.agents/skills`, dos `skills-lock.json`), copias/backups locales, `.gitignore`, carpetas con el mismo propósito (`odd/tasks`, `scripts`, `legal`), duplicados y huérfanos en `public/`.
- [ ] **160.D — Publicación y docs**: **hechos** `AGENTS.md`, docs reorganizados, versión única en `package.json` (1.0.0) y guías `docs/guias/MULTIPLATAFORMA.md` y `REQUISITOS-SO.md` al día (2026-12-29); queda: iOS, que se repara cuando se decida publicarlo.
- [x] **160.E — Desacoplamiento** — **hecho 2026-12-21** en tres olas: **Ola 1** (registro de tablas, claves tipadas, contrato web↔nativo, capas y guardrail; `odd/tasks/fase-160-errores-y-ola1.md`), **Ola 2** (`data/maintenance` y rama `merge` retirada, adaptador `platform/`, fachadas de repositorios, `SettingsProvider`, `stepsService`; `odd/tasks/fase-160-ola2.md`) y **Ola 3** (contexto de logros partido por familias + `data/achievements/claimsWriter.ts`, `ExerciseCatalogProvider` con una sola consulta, `EntrenarPage` 423→93 L y `useActiveSession` 450→157 L, recharts aislado, locales perezosos y `npm run bundle:budget`; precarga de entrada 759,4→638,8 kB; `odd/tasks/fase-160-ola3.md`). Restos en §160.P.
- [x] **160.F — Calidad de UI y dominio** — **hecho 2026-12-29** (`odd/tasks/fase-160-cierre.md`): fechas locales, libras en toda la app, nombres accesibles, envoltorio común de diálogos, cierre con el back en calentamiento y tour, claves de texto con tipo (casts 64 → 11) y 65 textos sin uso retirados con su registro.

### 160.P — Pendientes y deuda registrada (para hacer si hace falta)

Nada de esto rompe la app hoy: son deudas medidas al cerrar las olas (2026-12-21) con la evidencia para retomarlas. Ramas locales sin subir: `chore/saneamiento-proyecto` → `refactor/fase-160-ola1` → `refactor/fase-160-ola2` → `refactor/fase-160-ola3` (apiladas; push y merge a `main` = decisión del dueño; merge a `main` despliega `app.gymlab.dev`).

**P1 — ✅ resuelto 2026-12-22 (`test/e2e-saneamiento`, `odd/tasks/e2e-saneamiento.md`): 107/108 + el restante pasa aparte; runner `run_suite.py`, smoke y niveles de verificación en `AGENTS.md` §3. Registro histórico:** **P1 — e2e rotos (45 de 108; todos ya fallaban en la base de la Ola 2 `a6fe0da1`, no son regresiones).** Hasta arreglarlos, la verificación habitual corre un subconjunto. Por causa:
- **Selectores en español viejos** (el idioma por defecto pasó a inglés en `17362c61` y los tests buscan textos ES): `idioma/test_catalog_overlay_en`, `idioma/test_ui_translations` («Ya entreno aquí»), `ajustes/test_legal_pages` (el diálogo «Initial setup» tapa el clic), `ajustes/test_report_bug_form` («Reportar un error»), `calculadoras/test_one_rm_record_compare`, `copias/test_csv_import_strong` («Importar datos»), `copias/test_factory_reset` («Resetear a estado de fábrica»), `entrenamiento/test_exercise_picker_flow` y `test_session_notes` («Añadir ejercicio»), `entrenamiento/test_session_suggestions` («Empiezas al 80%…»), `logros/test_medals_catalog` («¡Genial!»), `perfil/test_profile_streak` (pestaña «Rachas»), `rutinas/test_routine_clone_edit`, `ui/test_info_tip_accessibility` («Qué es el RPE»), `ui/test_pulido_home_mas_ajustes`. **Arreglo**: un helper común que fije el idioma (ES o EN) y complete el onboarding antes de cada test, o selectores por `data-testid`/rol en vez de texto.
- **Onboarding/modales que bloquean** (mismo origen): `onboarding/test_onboarding_data`, `sistema/test_perf`, `tour/test_guided_tour` (botón «3» no aparece), `perfil/test_profile_avatar_picker` (queda en «What language do you prefer?»), `ui/test_tab_nav` (modal «Primera vez aquí»/«Entendido»), `ui/test_chart_accessibility`. **Arreglo**: el mismo helper de arranque.
- **Carrera de IndexedDB** (la base se abre antes de tener el esquema: `NotFoundError: object stores was not found`): `aprender/test_learn_pages`, `entrenamiento/test_adaptive_progression` y `rutinas/test_planner_save_routine` (intermitentes, 5 de 6), `entrenamiento/test_daily_weight_suggestion`, `estadisticas/test_chart_tooltip_cursor` («seedVersion no persistió»), `sistema/test_router_smoke_empty_db`. **Arreglo**: esperar a que el sembrado termine (señal en `window`/`data-` del `SeedingProvider`) antes de escribir en la base desde el test.
- **Contenido o conteos que cambiaron**: `calculadoras/test_input_defaults_audit` (agua 2,9 L), `cuerpo/test_body_progress` (mapa muscular), `ejercicios/test_exercise_zone_filter` (esperaba 13 de 873, hay 75), `entrenamiento/test_calendario_nocturno`, `entrenamiento/test_session_card_photo`, `entrenamiento/test_session_memo_isolation`, `estadisticas/test_strength_gauge_bands` (`[data-gauge]`), `guias/test_guide_sections` (4 vs 5 secciones), `logros/test_achievement_modal` («1 OF 4»), `logros/test_achievements_goals_wearables` (contador ×3), `nutricion/test_supplements_seed`, `perfil/test_profile_deload_toggle`, `perfil/test_session_comparison` (`[data-tab="historial"]`), `rutinas/test_routine_detail_elevated` (`.panel-elevated`), `tour/test_tour_achievement_modal`. **Arreglo**: decidir test por test si cambió el producto (actualizar el test) o si es un fallo real (abrir error).
- **Import roto**: `logros/test_achievement_accumulation` (`No module named 'test_f158_claims'`; el módulo quedó en otra carpeta tras reordenar tests).
- **Simulación de chunk en dev**: `sistema/test_lazy_tab_recovery`, `sistema/test_preload_recovery` (en `vite dev` el chunk no se pide igual que en build): correrlos contra `vite preview` del build.
- **Después**: definir un subconjunto e2e estable para CI (160.B).

**P2 — Restos de la Ola 3.**
- **Disparo de la evaluación de logros**: la lógica está en `src/data/achievements/claimsWriter.ts`, pero se sigue disparando desde `AchievementsHost` (UI) vía `useAchievements`/`useClaimsWriter`, igual que antes; moverlo a un servicio que reaccione a eventos de datos cambia cuándo se evalúa → hacerlo con tests de orden y e2e de logros verdes (P1).
- **Consumidores en la fachada ancha**: `useAchievementProgress`, `useNotifications`, `CuerpoPage`, `PerfilPage`, `PerfilHistorialPage` siguen en `useAchievementsData()` (deprecada) y se re-dibujan con cualquier cambio; migrarlos a los selectores por familia y, al final, retirar la fachada.
- **Locale EN entero en el arranque** (114,5 kB, se espera antes del primer render): partirlo por namespaces (`common`, `home`, `stats`, …) obliga a tocar `t()` tipado en ~48 archivos con riesgo de ver claves sin traducir; hacerlo solo si el arranque en móvil lo pide (presupuesto actual en `scripts/bundle-budget.json`: entrada 660 kB, EN 116 kB, recharts 435 kB).
- ~~**Hooks de compatibilidad sin consumidores de app**~~ — **retirados 2026-12-28**; motivo, sustituto y cómo recuperarlos en `odd/tasks/fase-160-cierre.md`.
- **`src/data/importCsv.ts`** conserva su `exerciseRepo.getAll()` puntual (permitido en la allowlist); podría recibir el catálogo por parámetro.
- **Lectura extra al desmontar**: tras desmontar, `claimsWriter` hace un `getAll()` de claims que descarta (sin escrituras); cortar antes con la bandera `cancelled`.
- **Avisos de lint nuevos**: `only-export-components` en `src/hooks/achievements/AchievementsReadProvider.tsx` y pureza en `src/pages/entrenar/useHomeSummary.ts:130` (`formatDate(new Date())` dentro de `useMemo`, igual que antes).

**P3 — Resto de la auditoría de acoplamientos (`docs/auditoria-2026-12/07c-acoplamiento-capas-y-features.md`) no atacado en las olas.**
- **H2 (cadena de hosts de pasos)**: `stepsService` existe (Ola 2); revisar si `healthSyncController` sigue con estado de módulo (`let` globales) y pasarlo a servicio inyectable `createHealthSync(deps)`; test de que un doble `appStateChange` dispara un solo sync y un solo push al widget.
- **H10 (estado global mutable)**: `healthSyncController`, `stepsSync`, telemetría, `backHandlers`, `scrollMemory` guardan estado en el módulo; encapsularlo para poder testear sin reiniciar módulos.
- **H5 (barrel de repositorios)**: comprobar con `npm run build` si el chunk `repositories-*` sigue en la precarga de entrada pese a las fachadas; si sigue, importar repos concretos en vez del barrel.
- **Guardrail**: `scripts/architecture-audit.mjs` todavía no mide `lib→domain/data`, `i18n→data`, `hooks→app` ni el ancho de contextos; añadirlo si vuelve a crecer.
- **Tamaño de archivos**: 93 archivos >200 líneas y 63 con fan-out >10 (baseline en `scripts/architecture-baseline.json`, solo debe bajar).

**P4 — Pendientes de otros frentes de la fase.**
- **160.B**: sondas sin asserts, tests Android de plantilla/«Probe», subconjunto e2e para CI (tras P1).
- **160.C**: duplicados referenciados de `public/` (los no referenciados ya están en `Desktop/limpiezaproyecto`).
- **160.D**: fuente única de versión (hoy `package.json`, `build.gradle` y otros), iOS (reparar o suspender), docs operativos obsoletos (`MULTIPLATAFORMA.md`, `REQUISITOS-SO.md`, guías viejas), Site map/TabBar de este PLAN.
- **160.F**: completo (ver arriba).
- **Cuentas, avisos de la verificación pre-merge** (`odd/tasks/verificacion-cuentas-pre-merge.md` L7): (a) el deduplicado por día de v23 borra la fila perdedora y solo queda en la copia previa (restaurarla vuelve a deduplicar; `meta.migrationV23Dropped` no se muestra en la UI) — en bases reales no debería haber duplicados porque la app escribe con upsert por día; si apareciera algún caso, guardar las filas descartadas completas y avisar; (b) si la v23 falla al arrancar, el error reintentable no ofrece descargar la copia previa; (c) el resembrado regenera `uid` de rutinas sembradas (revisar antes de F150); (d) `accountsDormantBuild.test.ts` se salta sin `dist/` (correr tras `npm run build`).
- **Cuentas (F148)**: 5 módulos sin cablear (`accountSession`, `legacyWindowClock`, `sessionClock`, `legacyWindow`, `sessionValidity`) aceptados en el guardrail como «esperan F148»; cablear o borrar cuando se decida F148.

**P6 — Qué pasa al hacer merge a `main` (registrado 2026-12-22; evidencia en `odd/tasks/verificacion-cuentas-pre-merge.md`).**
- **Deploy**: Cloudflare compila `main` (`npm run build` + `wrangler deploy`) y publica `app.gymlab.dev` en minutos. Entran juntos ~250 commits: logros repetibles, widget en vivo (parte web), Fase 160 entera (saneamiento, Olas 1–3) y los tests de cuentas.
- **Usuarios web, al abrir**: primero se guarda la copia previa en `GymLabBackup`; después la base pasa de **v21 → v24** (`uid`/`updatedAt` por fila, un registro por día en peso/medidas/pliegues, logros desbloqueados → `achievementClaims`). Verificado sin pérdida en web y Android WebView (actualización real `f4095276` → rama). Con la PWA instalada puede entrar en la visita siguiente, según el service worker (no revisado).
- **Android: no cambia nada** con el merge: la app lleva la web empaquetada; los teléfonos solo cambian con una APK/AAB nueva desde Play (hoy solo pruebas internas). Widget en vivo y declaración FGS importan recién al subir a Play.
- **Riesgo principal: no hay vuelta atrás simple.** La migración es irreversible en el navegador: si tras el deploy se hace rollback del código, la versión vieja (esquema v21) no abre una base v24 (Dexie no abre una base más nueva que su esquema) y **la app no arranca** para quien ya actualizó. Los datos siguen ahí, pero la salida es arreglar hacia adelante.
- **A tener en cuenta**: 45 e2e fallan desde antes (P1); si la CI de GitHub los corre en `main` saldrá rojo (no revisado qué corre). Sin Sentry verificado no habría alertas de errores en producción. Avisos de cuentas (a)–(d) arriba en P4, raros en la práctica.
- **Camino recomendado**: PR de `refactor/fase-160-ola3` → `main` (diff revisable y preview de Cloudflare), probar el preview con datos reales, verificar Sentry antes y recién entonces merge. Decisión 2026-12-22: merge aplazado por el dueño.

**P5 — Pendientes fuera del código (dueño).**
- ~~**T10 del cierre de `feat/logros-repetibles`**~~ — **hecho 2026-12-22**: el servicio del widget en vivo aguantó 3 d 11 h sin caerse, con ≈1 s de CPU por hora y ≈0,4 mAh en 6 h de batería; apps de prueba desinstaladas y `com.gymlab.app` intacta (`odd/tasks/cierre-rama-pre-push.md` L13).
- Sentry, copia del keystore, Cloudflare (MFA y Bot Fight Mode), PostHog, declaración de servicio en primer plano en Play Console, proyecto Supabase para 148.4.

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
- [ ] **159.2b — Verificar en el dashboard (owner)**: **causa de la falta de eventos encontrada 2026-12-29**: `posthog-js` descarta los navegadores automatizados (`navigator.webdriver`, «HeadlessChrome» en `userAgentData`), que es como se probó en web en L18. Con un navegador que se presenta como una persona, el build de producción envía `screen_view` y `$$heatmap`. En el emulador falta repetirlo sin CDP. Queda verlo en el panel: con telemetría ON el heatmap se pinta y las URLs no llevan `?q=`; con OFF no sale nada.
- [x] **159.5 — Endurecer el redactor y el cableado (advisories del review)** — `34baaf7b` (session entry URLs, `$heatmap_data` en array, config completa), `d5526bf9` (`ph_keyword`/`$session_entry_ph_keyword` descartados, `$initial_current_url`/`$initial_referrer`/`$external_click_url` recortados, test del call site) y `327a806e` (el test ejecuta el redactor real y exige la config exacta + sin consentimiento no inicializa). Reviews `review-90a88a4d97aaa6ac` y `review-9580b94200325581` **approved + acknowledged**; el último commit es test-only (medium, sin review due): `ph_keyword`/`$session_entry_ph_keyword` se descartan y se recortan `$initial_current_url`, `$initial_referrer` y `$external_click_url`, con un test del **call site** (`initTelemetry` + `posthog-js` mockeado). Review nativo `review-90a88a4d97aaa6ac` **approved + acknowledged**; el follow-up del call site lleva su propio review.
- [x] **159.6 — `$set`/`$set_once` en el redactor (2026-12-11)** — `before_send` ahora limpia también los campos de persona de primer nivel (`$set`, `$set_once`), que llevan `$initial_current_url`, `$initial_referrer` y `$initial_ph_keyword`; se descarta además `$initial_ph_keyword`. Era inalcanzable mientras la app no llame a `identify()` (F148.9), pero queda cerrado antes de esa fase. 2 tests nuevos; `telemetry.test.ts` 26/26.
- [ ] **159.3 — Uso por función (ex 100.1, nota de prueba #3)** — origen: «telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse». Además del heatmap, un dashboard de qué pantallas y funciones se usan con los eventos existentes (`screen_view`, `calculator_opened`, `workout_started/completed`, `entry_saved`, `steps_synced`…), sumando eventos de función solo donde falten. Reportar siempre sobre la **cohorte opt-in** (telemetría OFF por defecto).
- [ ] **159.4 — Warehouse de PostHog (ex 100.5)** — origen: «recién con backend tiene sentido conectar Supabase/Postgres como fuente para cruzar producto con datos de cuenta». **Diferida**: depende de que exista el backend (F148–F150) y de la decisión C10 (identidad en telemetría), porque cruzar uso con cuenta deja de ser pseudónimo. No se empieza sin una pregunta de producto concreta.

---

## Fase 129 — Monetización — PROPUESTA (2026-10-22)

**Objetivo**: definir e implementar un modelo de ingresos que no rompa el local-first ni el posicionamiento de privacidad.

**Detalle completo**: `odd/tasks/monetizacion.md` — canales evaluados uno por uno, requisitos técnicos, esfuerzo, ingreso esperado, riesgos, fiscalidad (merchant of record vs IVA propio), legal por opción, métricas y preguntas abiertas.

**Decisión pendiente del owner**: qué opción se ejecuta primero. El documento recomienda afiliados → pack digital → Pro de pago único, y **no** anuncios antes de validar pago.

- [ ] **M1 — Afiliados + apoyo** (0 infraestructura): divulgación de enlaces, 5–10 enlaces contextualizados, página de apoyo, eventos `affiliate_click` / `support_click`. Estos eventos solo miden usuarios con telemetría consentida; reportar el denominador como cohorte opt-in y no cambiar el gate de privacidad.
- [ ] **M2 — Pack digital con merchant of record** (Lemon Squeezy/Paddle): un programa de 12 semanas, página de venta, entrega automática, términos de venta y reembolso.
- [ ] **M3 — Pro de pago único con Play Billing**: 3–5 extras (nunca el catálogo, las calculadoras ni el registro), restauración de compras, pruebas con licencia de prueba.
- [ ] **M4 — Suscripción**: bloqueada hasta que F148 (cuenta) y F150 (sync) estén entregadas; el único argumento honesto es backup/sync en la nube. Necesita fase propia de billing (entitlement, restore, compra anónima → reclamar; resolver C9 antes de implementar).
- [ ] **M5 — Anuncios AdMob**: condicional, solo si M3 falla y con revisión explícita del costo de marca (contradice la banda de privacidad).
- [ ] **Fase 126 absorbe el legal** de la opción elegida: términos de venta, reembolsos, renuncia al desistimiento, ID de publicidad si aplica.

## Fase 130 — Publicación en Play Store — PRIORIDAD ACTUAL (2026-10-22)

**Objetivo**: publicar en el track de producción desde una cuenta **de organización**.

**Detalle completo y check-list de salida**: `odd/tasks/play-publicacion.md`.

**Prioridad declarada por el owner**: esta fase pasa delante de la 129, que queda documentada pero no urgente.

**Estado (2026-10-30)**: keystore + properties + signingConfig + **AAB y APK release firmados** (`jarsigner`/`apksigner` OK). La ficha está preparada en `release/play-store/`; la subida a testing interno sigue bloqueada por la cuenta de organización/D-U-N-S y por las declaraciones.

**Bloqueadores actuales**: (1) cuenta de organización/D-U-N-S; (2) declaraciones (Health apps/Data safety/content rating/público); (3) subida y verificación desde testing interno. La política live 29/10 ya está desplegada.

- [ ] **Play App Signing**: activar/decidir al subir el AAB.
- [ ] **AAB probado desde testing interno**: instalación desde Play y verificación en dispositivo real.
- [ ] **Subir la ficha** (`release/play-store/`) a Play Console — activos y textos ES/EN listos (2026-10-30).
- [ ] **Declaraciones**: cargar en Play Console Health apps, Data safety (contenido de F126, en `docs/play/PLAY-STORE-DATA-SAFETY.md`, incluido el heatmap de F159), content rating y público objetivo.
- [ ] **Cuenta de organización** verificada (D-U-N-S si aplica): exime del closed testing con 12 testers que se exige a las cuentas personales nuevas.
- [ ] **Segunda copia del keystore fuera de KeePass** — la copia en KeePass está confirmada (2026-10-30).
- [ ] **Verificación final** en dispositivo real desde producción: instalación, onboarding, entreno completo, export de backup.
- [ ] **Cuentas (Fases 148–150)**: incluir account data/deletion en las declaraciones solo si login/sync se publican en este release. La verificación de cuenta depende de F148 y la de sync de F150; no declarar funciones que no estén en el candidato publicado.

## Fase 131 — Endurecimiento de Cloudflare — CASI CERRADA (quedan MFA/DNSSEC/Bot Fight Mode)

**Objetivo**: cerrar los hallazgos del audit de la zona `gymlab.dev` (incluye `app.gymlab.dev`), la cuenta y la landing.

**Detalle, evidencia y comandos de verificación**: `odd/tasks/cloudflare-endurecimiento.md`.

**Resumen**: 2 Moderate (MFA de la cuenta, Bot Fight Mode apagado), 2 de transporte (HSTS apagado, TLS mínimo 1.0), 3 de DNS/correo (DMARC y CAA ausentes, DNSSEC deshabilitado), 2 de código web (`security.txt` y headers en la landing) y 2 que no aplican o son decisión (Turnstile sin formularios, AI Labyrinth). **Aplicados 2026-10-24:** HSTS, TLS 1.2, DMARC, CAA, `security.txt` y headers.

- [ ] **MFA** en la cuenta de Cloudflare — detrás de ese login están DNS, Workers, certificados y el dominio. **(Requiere dashboard + teléfono; sigue abierto.)**
- [ ] **DNSSEC**: activar en Cloudflare **y** cargar el DS en DonDominio (sin DS el dominio deja de resolver). **(Sigue abierto: falta el DS en DonDominio.)**
- [ ] **Aplicar Bot Fight Mode (activar)** en `gymlab.dev` (Q19 A) · **AI Labyrinth: no activar** (Q20 B). **(Decisión tomada; acción del owner en Cloudflare pendiente.)**

**Límite de ejecución**: MFA, DNSSEC y Bot Fight Mode son acciones del owner en Cloudflare/DonDominio. No acceder ni modificar esas cuentas sin autorización explícita para el dominio, la operación y la sesión/credencial; registrar evidencia y comprobar resolución/TLS después del cambio.

---

## Fase 135 — Widget en tiempo real (podómetro + notificación) — EN CIERRE PRE-PUSH (2026-12-18): funciona en teléfono; 2 fallos de prioridad alta resueltos; quedan batería 24 h en curso, desinstalación de apps de prueba y Play Console (135.6)

**Objetivo**: que el widget de pasos (y la notificación del podómetro) se actualice casi al instante, como una app de podómetro, sin abrir la app.

**Origen (verbatim)**: «no se puede actualizar mas seguido? tengo una app que se llama podometro y se actualiza con cada paso detectado del healt connect, cada que se refresca el dato se refresca la app, por lo que me gustaria que fuera asi, dime que limitaciones tenemos y cuales son las posibles soluciones para que se refresque el wifget/notificacion(en un futuro) cada vez que healt connect actualiza el dato».

**Estado**: implementada (135.0–135.5 y 135.7 hechas; 135.6 solo espera la carga en Play Console); en cierre en el teléfono (T10).

**Punto de partida (ya resuelto, 2026-11-02)**: el refresco best-effort con la app cerrada funciona y está verificado en teléfono real (worker de WorkManager cada ~15 min + tick del widget cada 30 min + refresco inmediato al colocar el widget o en cada `APPWIDGET_UPDATE`; commit `d63b3620`). Esta fase baja la latencia de 15–60 min a segundos.

### Lo que ya existe (relevado 2026-12-14; no reinventarlo)

- **`/pasos`** (`src/pages/StepsPage.tsx`) muestra los pasos de **Dexie**, alimentados por `syncStepsFromHealth` (`src/data/stepsSync.ts`, `aggregate` diario vía `capacitor-health`) y registros manuales (`StepManualSheet`). Con `/pasos` visible ya consulta Health Connect cada 3 s (`useHealthSync`) y las horas cada 60 s (`useTodayHourlySteps`, `readRecords` nativo).
- **Widget** (F84d): contrato único en `WidgetRender.java` (prefs `gymlab_widget` `{steps, goal, date, strideCm, updatedAt}`, guarda de día, `saveSnapshot`, `refreshAll` redibuja los dos widgets). Dos escritores: la web (`widgetBridge.ts` + `useWidgetSyncHost`, debounce 1 s, empuja también meta y zancada) y el worker nativo (`WidgetSyncWorker` → `HealthStepsReader`, `aggregate` nativo, nunca escribe 0, no toca la meta).
- **Notificaciones**: todas pasan por `src/data/localNotificationsBackend.ts` (`@capacitor/local-notifications`: descanso y recordatorios). No hay canal propio, ni notificación fija, ni servicio en primer plano en la app.
- **Ajustes › Permisos** (`src/components/settings/PermissionsSection.tsx`): tres filas (salud, lectura en segundo plano para el widget, notificaciones) + «no volver a preguntar». El permiso de segundo plano se pide una sola vez (`healthSyncController.ts`).
- **Manifest**: `READ_STEPS` llega fusionado desde el plugin `capacitor-health` (el manifest propio quita los 8 permisos que no se usan; F161 suma los 6 de datos del reloj); `READ_HEALTH_DATA_IN_BACKGROUND` está en el propio; `FOREGROUND_SERVICE` (androidx.work) y `POST_NOTIFICATIONS` (local-notifications) ya llegan fusionados.
- **Otro podómetro**: el modo cardio usa `DeviceMotionEvent` en la web (`useCardioTracking.ts`), solo con la app abierta; no se toca.
- **Spec previa en conflicto**: `odd/tasks/f84d-widget-refresco-fondo.md` S10 («No se agrega notificación permanente ni foreground service») queda **reemplazada** por la decisión de esta fase.

### Decisiones

- **2026-12-14 (usuario)**: todo vive **dentro de GymLab** (servicio, sensor, widget y notificación); no es una app aparte.
- **2026-12-14 (usuario, alcance)**: «no quiero un podometro diferente, solo quiero lo que ya tengo pero que el widget se actualice en vivo». El número sigue siendo el de Health Connect; el sensor solo **adelanta** los pasos que Health Connect todavía no anotó, y el total converge al de Health Connect. No es un contador nuevo ni cambia los datos guardados. La notificación existe porque Android la exige para el servicio.
- **2026-11-02 (usuario)**: Plan A (podómetro con el sensor del teléfono) como principal. Reemplaza la S10 de F84d (sin servicio en primer plano ni notificación fija).
- **2026-12-14 (usuario, tras la auditoría)**: **Plan B descartado** (servicio que consulta Health Connect cada 30–60 s). Motivo: Health Connect no tiene push y anota los pasos del teléfono como mucho una vez por minuto; los pasos del reloj entran cuando sincroniza su app (minutos u horas), así que consultar más seguido no los adelanta. En un teléfono sin sensor tampoco Health Connect tiene pasos del teléfono. No reabrir sin evidencia nueva.
- **2026-12-15 (usuario, tras probar en el teléfono)**: **siempre encendido** mientras «Widget en vivo» esté activado; se quitan las transiciones de actividad y `play-services-location` (la detección de Google tardó 1–2 min y clasificó caminar como «bicicleta»). Reemplaza la decisión siguiente.
- ~~**2026-12-14 (usuario)**: el servicio corre **solo mientras el usuario camina** (recomendación aceptada). Arranca con la API de transiciones de actividad (Activity Recognition Transition, Google Play services: entrar en WALKING/RUNNING) y se apaga al quedarse quieto (STILL). Android permite arrancar un servicio en primer plano desde segundo plano por ese evento. Los pasos dados con el servicio apagado no se pierden, pero **no por el sensor**: el contador de pasos solo cuenta mientras alguien lo tiene activado ([tipos de sensor AOSP](https://source.android.com/docs/core/interaction/sensors/sensor-types)). Llegan por Health Connect (que en Android 14+ con extensión ≥ 20 mantiene el sensor activo y los anota) y entran en el total por la fórmula. Corregido 2026-12-14.

### Evidencia de la auditoría (2026-12-14)

- Play lista «step counter» como uso válido del servicio en primer plano de tipo **health**; la declaración pide descripción, impacto si se difiere o interrumpe y **video** del flujo ([política de Play](https://support.google.com/googleplay/android-developer/answer/13392821)).
- El tipo `health` exige `FOREGROUND_SERVICE_HEALTH` + un permiso como `ACTIVITY_RECOGNITION`; con `ACTIVITY_RECOGNITION` **no** aplica la restricción de «mientras se usa», así que puede arrancar en segundo plano. Android 15 prohíbe arrancar desde `BOOT_COMPLETED` solo dataSync, cámara, multimedia, proyección, llamadas y micrófono, no health ([tipos de servicio](https://developer.android.com/develop/background-work/services/fgs/service-types), [excepciones](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)).
- Guía oficial de Android para contar pasos: `TYPE_STEP_COUNTER` dentro de un servicio en primer plano ([guía](https://developer.android.com/health-and-fitness/fitness/basic-app/read-step-count-data)). Pacer y Accupedo hacen lo mismo (notificación fija; Accupedo «se despierta al caminar»).
- **Health Connect cuenta él mismo los pasos del teléfono** en Android 14+ con SDK Extension ≥ 20, con el mismo `TYPE_STEP_COUNTER`, en cuanto una app tiene `READ_STEPS` (GymLab lo tiene: llega fusionado desde `capacitor-health`). Los escribe en lotes, **no más de una vez por minuto**, con origen `android` o un nombre de paquete sintético por dispositivo ([pasos en Health Connect](https://developer.android.com/health-and-fitness/health-connect/features/steps)).
- Android 13+: el usuario puede detener el servicio desde el Administrador de tareas y, si negó `POST_NOTIFICATIONS`, la notificación no se ve. Android 14+: el usuario puede descartar la notificación del servicio.
- Realme/ColorOS: «Permitir actividad en segundo plano», «Inicio automático» y «Congelación rápida» pueden matar el servicio; no hay solución desde el código ([dontkillmyapp](https://dontkillmyapp.com/realme)).

### Diseño (Plan A, ajustado)

- **Fórmula del total del día** (evita el doble conteo): total = `aggregate` de Health Connect del día (todas las fuentes) + pasos del sensor **posteriores** al fin del último registro que Health Connect anotó desde el teléfono. El servicio guarda lecturas `(hora, contador)` para conocer el contador en ese instante. En teléfonos sin el conteo propio de Health Connect (Android < 14 o extensión < 20) se usa el último `aggregate` como base y el delta del sensor desde esa lectura. En ambos casos el total mostrado **nunca baja dentro del día**.
- **Render**: con la pantalla apagada solo se cuenta. Al encender la pantalla (receptor dinámico de `ACTION_SCREEN_ON` dentro del servicio) se redibuja al instante, y luego cada 1–2 s mientras siga encendida (como máximo un `RemoteViews` y una actualización de notificación por intervalo, aunque lleguen varios pasos). Con la pantalla apagada el sensor se registra con lote de hardware (`maxReportLatencyUs`) para no despertar al teléfono.
- **El widget es lo principal**; la notificación del servicio es un extra que puede no verse o ser descartada.
- **Tercer escritor del widget**: el servicio escribe con `WidgetRender.saveSnapshot` respetando la guarda de día, sin pisar meta ni zancada (las empuja la web) y sin escribir 0. Con la app abierta manda el push de la web, como hoy (S3 de F84d).
- **`/pasos` no cambia** (alcance del usuario): Dexie sigue guardando solo lo que viene de Health Connect y `/pasos` sigue igual. Los pasos del sensor nunca se guardan en Dexie (evita el doble conteo). El widget puede ir unos pasos por delante de `/pasos` hasta que Health Connect los anote (≥ 1 min).
- **Notificación del servicio**: se crea en Kotlin dentro del servicio, con canal propio de baja importancia; no pasa por `localNotificationsBackend` (el plugin de Capacitor no puede ser la notificación de un servicio en primer plano).
- **Manifest y dependencias nuevas**: `ACTIVITY_RECOGNITION`, `FOREGROUND_SERVICE_HEALTH`, `RECEIVE_BOOT_COMPLETED`, el `<service android:foregroundServiceType="health">` y el receptor de arranque (`BOOT_COMPLETED`/`MY_PACKAGE_REPLACED`). Las transiciones de actividad y `play-services-location` se quitaron el 2026-12-15 (siempre encendido). No volver a declarar `READ_STEPS`, `FOREGROUND_SERVICE` ni `POST_NOTIFICATIONS`.

### Subtareas

- [x] **135.0 — Decisiones cerradas (2026-12-14, usuario «ok dale»)**:
  - **Notificación**: título «Pasos de hoy», texto «6.240 pasos · 62 % de tu meta · 250 kcal» (kcal = pasos × 0,04, misma fórmula que el widget y `/pasos`); tocarla abre `/pasos`. Inglés: «Today's steps» — «6,240 steps · 62% of your goal · 250 kcal».
  - **Canal**: «Widget en vivo» — «Mantiene el widget de pasos actualizado al momento.»
  - **Widget**: mismo aspecto que hoy; solo se actualiza en vivo. Los estados se ven en Ajustes.
  - **Activación**: solo desde Ajustes › Permisos, fila nueva «Widget en vivo» (apagada hasta que el usuario la active). Textos: «Activo: el widget se actualiza al momento.» / «Apagado: el widget se actualiza cada 15–30 min.» / «Necesita el permiso de actividad física.» / «Requiere conectar Health Connect.» / «Este teléfono no tiene sensor de pasos.»; botones «Activar» / «Desactivar».
  - **Aviso Realme / OPPO / Xiaomi** (debajo de la fila; actualizado T9, 2026-12-18): «Para que el widget vuelva solo si el teléfono cierra GymLab, pon su uso de batería en «Sin restricciones».»; botón «Abrir ajustes de batería».
  - **Técnicas (agente)**: render al instante al encender la pantalla y **cada 1–2 s** mientras siga encendida (usuario: «dejalo 1*2 seg»; antes 30 s); nada con la pantalla apagada. Los textos de la notificación siguen el idioma elegido en la app (la web los empuja al nativo, como los datos del widget). Desactivar en Ajustes detiene el servicio y deja el refresco best-effort de hoy.
  - **Pendiente** (pasa a 135.1): leer por adb (solo consulta) la versión de Android y la SDK Extension del Realme `49IRZTYHUSDYLVZT` cuando esté conectado (2026-12-14 no estaba). ~~medir la demora real de detección al empezar a caminar~~ (ya no aplica: siempre encendido, 2026-12-15).
- [x] **135.1 — Servicio en primer plano** (`FOREGROUND_SERVICE_HEALTH` + `ACTIVITY_RECOGNITION`): arranque y parada por transiciones de actividad (WALKING/RUNNING → arranca; STILL → se detiene), interruptor en Ajustes, re-suscripción a las transiciones tras `BOOT_COMPLETED` y `MY_PACKAGE_REPLACED`, manejo del cierre desde el Administrador de tareas. Medir la demora real entre empezar a caminar y el arranque. **Hecho** (`8e3096ef`, arranque seguro `132b9007`, renovación `ecdb6508`): verificador independiente sin bloqueantes (manifest fusionado, permisos, receptores no exportados). **Nota (2026-12-15)**: reemplazado por siempre encendido mientras «Widget en vivo» está activo; se quitaron las transiciones de actividad y `play-services-location` (ver Decisiones).
- [x] **135.2 — Sensor**: dos sensores: `TYPE_STEP_DETECTOR` (demora < 2 s, AOSP) mueve el número en vivo con la pantalla encendida y `TYPE_STEP_COUNTER` (demora ≤ 10 s, más preciso) corrige el total; el detector nunca suma por encima de lo que el contador confirma más los pasos aún no confirmados. Comprobar que existe `TYPE_STEP_COUNTER` (si no, estado «sin sensor» y se queda el refresco best-effort actual). Lecturas `(hora, contador)` persistidas. Contador que baja = reinicio del teléfono → nueva base sin perder lo del día. Sin base de Health Connect todavía → conteo provisional, nunca presentado como total diario. **Hecho** (`04e9bc3e`): detector + contador, muestras del día cada ≥ 30 s.
- [x] **135.3 — Total del día y reconciliación**: la fórmula de arriba, idempotente y monótona dentro del día. Releer Health Connect al arrancar el servicio, cada ~5 min mientras corre y al encender la pantalla. Probar: arranque a mitad del día, datos del reloj que llegan tarde, doble conteo con el conteo propio de Health Connect, cruce de medianoche y cambio de zona horaria. **Hecho** (`25eaab7a` + `ecdb6508`: el ancla es la primera lectura posterior a la referencia, nunca cuenta dos veces).
- [x] **135.4 — Widget + notificación**: render solo con pantalla encendida (instantáneo al encenderla, luego cada 1–2 s), estados del widget, deep link a `/pasos`, copy es/en en «tú». La app sigue bien si la notificación se descarta o no tiene permiso. **Hecho** (`792f52c6`): render 1,5 s con pantalla encendida, base de Health Connect o snapshot, piso frente al push web, idioma. Verificador: el código compartido del widget con el servicio apagado es idéntico byte a byte al anterior.
- [x] **135.5 — Ajustes → Permisos**: cuarta fila en `PermissionsSection.tsx` para `ACTIVITY_RECOGNITION` + estado del podómetro, con el mismo patrón de «pedir una vez» y «no volver a preguntar», y una guía para fabricantes que matan procesos (Realme/OPPO/Xiaomi: actividad en segundo plano, inicio automático), como hace Pacer. **Hecho** (`29777288`; reset de fábrica lo apaga `ae0905f7`): fila verificada en emulador (4.ª fila, «Este teléfono no tiene sensor de pasos.»).
- [ ] **135.6 — Play Console y textos legales**: declaración del servicio de salud (uso «step counter», video del flujo), `ACTIVITY_RECOGNITION` y Data safety. Quedan desactualizados y hay que corregirlos: `docs/play/PLAY-STORE-DATA-SAFETY.md` (permisos, tabla y verificación del manifest fusionado) y la política dentro de la app (`src/i18n/locales/{es,en}/features.ts`, «datos de salud = solo pasos»). **Parcial** (`27094a5a`): `docs/play/PLAY-STORE-DATA-SAFETY.md` actualizado y borrador listo para pegar en `docs/play/play-fgs-health-declaration.md` (incluye guion del video). Falta solo: que el owner lo cargue en Play Console. Los textos de la política dentro de la app ya están aprobados y aplicados (`552de1ca`, es/en 15/12/2026: actividad física, servicio en primer plano de salud y lecturas del sensor en almacenamiento interno); comprobado en `src/i18n/locales/es/features.ts:449,519-525,560` (2026-12-18). **Actualizado F161 T6 (2026-12-24)**: la política in-app y la estática ya cubren los datos del reloj, y `docs/play/PLAY-STORE-DATA-SAFETY.md` quedó alineado; siguen pendientes la carga en Play Console y el deploy de la política pública.
- [x] **135.7 — Cierre**: extendidos `WidgetRenderTest.java` (23/23, +3: render/snapshot y piso en vivo), `useWidgetHosts.test.tsx` (9/9, +4: push en primer plano y deep link a `/pasos`) y `useHealthSync*.test.ts` (`useHealthSync` 17/17 + `useHealthSyncHost` 9/9, +9: backoff/recuperación, primer plano y arranque único); JVM 122/122, web 3064 + 1 skipped, `tsc -b` 0, `oxlint` 0. **Auditoría pre-push (2026-12-18)**: `c7195c38` (`LiveStepsAuditFixesTest` 12; 134 tests Android en verde) y `1ed3c318` (`permissionsSectionLiveWidget` 20/20, `restoreBackup` 10/10, `migrationSnapshot.findings` 7/7; web 3067 + 1 skipped, `tsc -b` 0, `oxlint` 0). Teléfono real y batería 24 h: ver T10 (S10) en «Pendiente de revisar».

### Pendiente de revisar (actualizado 2026-12-18, cierre pre-push)

Estado: «siempre encendido» funciona en el Realme del usuario con la app de prueba aparte `com.gymlab.app.f135test` (actualiza cada ~1 s caminando; CPU −83 % / −64 % tras la optimización `02b05416`). Hechos al cierre: «Desactivar» visible sin Health Connect (`ff2d73a8`); test instrumentado que se omite cuando el fabricante bloquea conceder permisos (`e1b0c3f7`); `LiveStepsServiceTest` en emulador OK (2 pasan, 2 omitidos sin sensor) y en el teléfono «activar arranca con notificación» y «desactivar detiene» **pasan**.

**Prioridad alta (encontrado en el teléfono al cierre):**
1. ~~**Cierre de la app al activar y desactivar muy rápido**~~ **Resuelto (`e88fef33`, verificado en el Realme: 3 corridas, 0 cierres).** (`ForegroundServiceDidNotStartInTimeException`, reproducido por `startThenImmediateStopKeepsProcessAlive` en el Realme, 2 crashes): `stopService` llega antes de que el servicio pase a primer plano. Diseño: `LiveStepsService.stop()` no llama a `stopService` si hay un arranque pendiente; marca «detener» y `onStartCommand` hace `startForeground` y enseguida `stopForeground(REMOVE)` + `stopSelf()`. El emulador no lo detecta (sin sensor no arranca).
2. ~~**El sistema del Realme mató el proceso y el servicio no volvió solo**~~ **Resuelto (T9, a+b, 2026-12-18)**: (a) el aviso de batería de Ajustes guía a «Sin restricciones» y se oculta si la app ya está exenta (se relee al volver con `visibilitychange`); (b) el refresco de 15 min relanza el servicio en vivo si `enabled`, hay permiso y sensor, no corre ni tiene un arranque pendiente; sin `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`. Tests: `permissionsSectionLiveWidget` 19/19 (7 nuevos), `LiveStepsRelaunchTest` 8/8, Android 119/119, web 3051 pasan + 1 omitida. **Verificado en el Realme (2026-12-18, L9)**: exención «Sin restricciones» OK, el aviso desaparece al volver, el servicio vuelve solo tras reiniciar el teléfono (~12 s) y tras `kill -9` (~12 s, reinicio propio del sistema, `restartCount=1`); el camino del worker de 15 min (parte b de T9) no se pudo aislar en el dispositivo (job forzado interrumpido por `ForceStopRunnable`), cubierto por `LiveStepsRelaunchTest`. El aviso ya no parpadea antes de leer la exención (`1ed3c318`). Queda la batería 24 h en curso (punto 6).

**Decisiones del usuario:**
3. ~~OK final de los dos textos nuevos~~ **Aprobados (2026-12-15)**: «Activo: el widget se actualiza al momento.» y canal «Mantiene el widget de pasos actualizado al momento.».
4. ~~Aprobar los textos de la política~~ **Aprobados y aplicados en la app (es/en, 15/12/2026), con el párrafo de las copias locales**; queda la web (diferida). Original: textos de la política y Términos para «siempre encendido» (borradores en el log L13 de `odd/tasks/fase-135-widget-en-vivo.md`); aplicarlos en `src/i18n/locales/{es,en}/features.ts`, después `docs/legal/privacidad.html` y la web (diferida).
5. ~~Arreglo chico (b) revertido~~ **Rehecho (T10)**: el plugin expone el estado del permiso y «Activar» abre los ajustes solo si ya estaba `denied` (tests web; el caso `denied` en el teléfono no se forzó). por mala experiencia (abría los ajustes del sistema también en la primera negativa): rehacerlo exponiendo el estado del permiso desde el plugin nativo (`granted` / `prompt` / `prompt-with-rationale` / `denied` de Capacitor) y abrir los ajustes solo si ya estaba `denied` antes de tocar «Activar».

**Teléfono (app de prueba `com.gymlab.app.f135test`; la GymLab del usuario ya tiene la build release instalada el 2026-12-18 10:55:04, L2, con `firstInstallTime` conservado):**
6. ~~Volver a activar el widget en vivo de «GymLab test» (quedó apagado por el crash del test), reiniciar el teléfono y confirmar que vuelve solo; batería 24 h; al final desinstalar `com.gymlab.app.f135test` y `com.gymlab.app.f135test.test` (solo esas, con OK).~~ **Hecho en parte (T10, 2026-12-18, L9)**: APK «GymLab test» instalada 12:33:46 con T1/T8/T9 y `92b3e53f`; widget en vivo activo, batería «Sin restricciones» y aviso desaparecido; reinicio 12:38: el servicio volvió solo en ~12 s; `kill -9` del proceso: volvió en ~12 s; el camino del worker de 15 min (parte b de T9) no se pudo aislar en el dispositivo. **Batería 24 h en curso** desde 12:39:55 (nivel 38 %, cargando por USB al tomarla; APK sin `c7195c38`). **Pendiente**: terminar las 24 h y desinstalar `com.gymlab.app.f135test` y `com.gymlab.app.f135test.test` (solo esas, OK del usuario dado en L8).

**Otros:**
7. ~~Reviews nativos del rango F135 `8e3096ef..e1b0c3f7` (riesgo alto) en la cola de «Acciones del owner» (relay timeout); bloquean push/PR.~~ **Cerrado en la ronda 2026-12-15/17**: tramos 1/2/3/4b **aprobados**, 4a **abandonado** (refactor hecho en T1, `cbf711f3`), 4c **escalado**; RDD **desactivado para el clon** (2026-12-17), así que ya no bloquea push/PR. Ver «Acciones del owner».
8. Owner en Play Console: declaración del servicio de salud con video (`docs/play/play-fgs-health-declaration.md`) y Data safety.
9. ~~Menores conocidos sin pérdida de datos: cambio de día con pantalla encendida y sin pasos se aplica con el siguiente paso; con reloj puede sumar de más hasta ~1 min; carrera `aggregate`/registros puede atrasar la referencia.~~ Resuelto (cierre pre-push T8): alarma de medianoche local con la pantalla encendida; con un registro del reloj (`Device.TYPE_WATCH`) de los últimos 30 min no se suma el sensor del teléfono; los registros se leen antes y después del `aggregate` y, si cambió el último del teléfono, se reintenta una vez (si sigue cambiando, se subcuenta). Tests: `LiveStepsMinorFixesTest`. **Ampliado en la auditoría pre-push (T12, `c7195c38`)**: cambio de día con 0 pasos redibuja el widget y la notificación; si falla la lectura de registros se conserva el `aggregate`; los registros se leen desde 30 min antes de medianoche; tras relanzar, el refresco de 15 min no hace lectura completa. Tests: `LiveStepsAuditFixesTest` (12).
10. ~~Instalar la build real en el teléfono del usuario sigue bloqueado hasta los reviews (migración v24).~~ **Hecho (2026-12-18, L2)**: build release instalada en el Realme del usuario (la firma coincide, `firstInstallTime` conservado); el usuario confirmó la fila «Copia previa a la actualización» en Backup.

### Criterios de aceptación

- Caminando, con la app cerrada, al encender la pantalla el widget muestra los pasos al instante y luego se actualiza cada 1–2 s mientras caminas; antes de tener base de Health Connect muestra estado provisional, no un total falso.
- El total del widget coincide con `/pasos` (Health Connect) en cuanto Health Connect anota los pasos, sin pasos contados dos veces y sin bajar dentro del día. `/pasos` y los datos guardados no cambian.
- Con «Widget en vivo» activado, el servicio y su notificación siguen encendidos también quieto (decisión 2026-12-15, «siempre encendido»); al reiniciar el teléfono o tras un cierre del proceso vuelven solos (verificado en el Realme, L9: ~12 s) y el refresco de 15 min los relanza si están exentos (parte b de T9).
- Apagar el podómetro en Ajustes devuelve el comportamiento best-effort de 15–30 min sin romper nada.
- Consumo: el servicio no aparece en el top de batería en 24 h.

---

## Fase 148 — Cuentas y migración de usuarios legacy — EN CURSO (2026-12-29): hechas 148.1–148.3, 148.5, 148.9; 148.4 login, 148.7 (ventana, solo lectura y gracia) y 148.8 en el teléfono, detrás del interruptor; faltan 148.6 adopción, 148.8 borrado en la nube y las acciones del owner (SMTP, Google)

### Antes de encender `ACCOUNTS_UI_ENABLED` (auditoría de huecos 2026-12-22, `odd/tasks/fase-150-sync-diseno.md` L8)
Todo lo de cuentas está detrás de un interruptor apagado; el merge a `main` no lo enciende. Para encenderlo faltan, en este orden de bloqueo:
1. **148.8 reset y borrado con cuenta** — en el teléfono **hecho y verificado en Android 2026-12-29** (`odd/tasks/fase-148-8-reset-cuenta.md`): borra todas las bases y claves, cierra sesión, avisa si otra cuenta tiene datos sin subir, resiste que se cierre la app a mitad y nunca borra datos creados después. Con sesión abierta no borra nada hasta que exista la subida (F150 U4/U7). Falta el borrado de la cuenta en la nube (C14).
2. **148.6 adopción (Task 5)**: no existe el flujo «guardar los datos de este teléfono en tu cuenta» ni nadie escribe `gymlab.legacyLinked` (`src/data/bootGateLinked.ts`); sin eso la regla L9b de la cuenta legacy vinculada no se cumple.
3. **Privacidad y Data safety**: la política, los textos de la app y Data safety dicen que los datos de entrenamiento no salen del dispositivo (`docs/legal/privacidad.html:91,148`, `src/i18n/locales/es/features.ts:513,522,567`, `docs/play/PLAY-STORE-DATA-SAFETY.md`); con cuentas sí salen (Supabase EU). Falta C13 (titular) y C14 (`delete-account` + página web).
4. ~~**148.7 gracia de 7 días y «Reintentar»**~~ — **hecho 2026-12-29** (`odd/tasks/fase-148-7-ventana-legacy-ui.md` L6); falta probarlo contra el Supabase real.
5. **Sincronización U4–U9**: hoy solo hay captura local (U3) y el SQL del servidor (U1, sin aplicar al proyecto real); sin U4–U9 la cuenta no sube nada.
6. **Acciones del owner**: SMTP (Brevo) y plantillas con `{{ .Token }}`, redirect `com.gymlab.app://auth-callback`, OAuth de Google, `npx supabase@3.8.0 login/link/db push`, variables `VITE_SUPABASE_*` en el build de producción, aprobar los textos pendientes.
**REQUISITO DEL DUEÑO antes del merge a `main` (2026-12-29)**: «antes de hacer el merge a main de las cuentas, tambien debemos tener los otros puntos como posthog y sentry perfectamente configurados para obtener datos sobre el uso y asi poder mejorarlo antes de que sea un problema». **No se hace el merge hasta cumplir todo:**
- [x] La app envía a PostHog y a Sentry con consentimiento, y nada sin él. Comprobado 2026-12-29 en el build de producción web, interceptando la red: `screen_view`, `$$heatmap` y un error de prueba salen; sin consentir, 0 envíos.
- [ ] Lo mismo en Android (WebView y Sentry nativo).
- [ ] `$opt_in` se envía en cada arranque: ruido que gasta cuota; enviarlo solo al volver a activar.
- [ ] Eventos de cuentas y sincronización sin datos personales ni ids de cuenta (C10): inicio de sesión correcto o fallido por tipo de error, sincronización terminada, fallida o atascada, y resultado de la actualización de la base (v21 → actual).
- [ ] Errores legibles en Sentry (mapas de código subidos y versión 1.0.0 asociada) y alertas por correo.
- [ ] **Dueño**: ver en los paneles de PostHog y Sentry un evento y un error reales de una versión de prueba, y confirmar que las claves están en Cloudflare.
- [ ] **Dueño**: elegir las preguntas que debe responder el panel de uso (159.3).

**Antes del merge a `main` (independiente del interruptor)**: la migración v21 → v27 corre para todos. **Cubierta 2026-12-29** con una prueba en navegador real que GitHub corre en cada propuesta de cambio (`tests/e2e/migraciones/test_actualizacion_desde_publicada.py`): parte del esquema publicado con datos en todas las tablas y compara cada fila y campo, dos aperturas y la copia previa. Encontró y corrigió una pérdida real: los ejercicios añadidos a una rutina **predefinida** se borraban al actualizar el catálogo (`src/data/seed/reseeder.ts`). Al publicar, subir `PUBLISHED_VERSION` en ese archivo.

**Estado (2026-12-18): todavía no hay cuentas.** GymLab funciona solo con datos locales (IndexedDB en web, WebView en Android). Hecho: auditoría de las 30 tablas (148.1), decisiones C1–C14 (148.2), detección de cohorte (148.3), migración v23 con `uid` por fila y copias locales `GymLabBackup` (148.5, código hecho e instalado en el Realme; la revisión (e) quedó escalada), motor de fusión por identidad (148.6 Tasks 1–4) y telemetría sin identidad (148.9). Falta: **148.4** inicio de sesión con Supabase EU — **bloqueada hasta que el owner cree el proyecto** (pasos 1–7 de «Acciones del owner»: cuenta, organización, proyecto EU, OAuth Google/Apple, SMTP) y de riesgo alto (item 2: credenciales/sesión); el resto de 148.6 (adoptar datos al iniciar sesión, con mockups), 148.7 (ventana legacy y solo lectura; falta la fecha de corte) y 148.8 (borrado de cuenta). F149 (sin conexión) y F150 (multi-dispositivo) dependen de las cuentas.

**Objetivo**: cuentas reales y migración de los usuarios existentes **sin perder un solo dato**. Las instalaciones nuevas entran con cuenta; las existentes conservan sus datos y deciden cuándo guardarlos en una cuenta.

**Origen (verbatim)**: «añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon»

**Leé antes de tocar nada** (en este orden):
1. `odd/tasks/fase-148-2-decisiones.md` — **todas** las decisiones de diseño (C1–C14) con el dato duro del código. Es la fuente de verdad: si algo de esta fase parece contradecirla, gana ese documento y se avisa al usuario.
2. `odd/tasks/fase-148-cuentas-y-migracion-legacy.md` — specs S0–S10, tareas T1–T9 y Log (L1–L14).
3. `odd/tasks/fase-148-0-auditoria-tablas.md` — auditoría de las 29 tablas (la 30.ª es `achievementClaims`).
4. `docs/specs/2026-10-31-cuentas-sync-design.md` — diseño original (D1–D8). Donde choque con C1–C14, **ganan C1–C14**.

**Reglas que valen para toda la fase**:
- **Nadie pierde datos.** Toda migración es aditiva, con export previo disponible y sin `clear()` de tablas de usuario fuera de un flujo confirmado.
- **Riesgo alto (item 1: datos guardados)** en 148.3, 148.5, 148.6 y 148.8: cada una lleva su propio commit, `assess` con `escalate` item 1, review nativo y verificador independiente. Nunca juntar dos de ellas en un candidato.
- **TDD obligatorio**: RED observado antes de cada cambio de comportamiento (`AGENTS.md`). Las migraciones se prueban con una base real de la versión anterior abierta con fake-indexeddb.
- **`brainstorming` + aprobación del usuario** antes de implementar cualquier UI nueva (login, prompt de adopción, solo lectura). Las decisiones visuales se muestran con mockups en el navegador.
- **El prompt de cuenta nunca aparece durante un entrenamiento** (S7): cualquier aviso espera a que `useActiveSession` no tenga sesión activa.
- **Probar en el emulador** todo lo que toque arranque, rutas o nativo (incluida al menos una ruta multi-segmento).

**Decisiones de diseño ya cerradas (resumen; detalle en el dossier)**:

| # | Decisión | Qué implica para el código |
|---|---|---|
| C1 | **Base local por cuenta + adopción al iniciar sesión** *(yo recomendé: bloquear el cambio de cuenta; se eligió el diseño del usuario, factible)* | Una base Dexie por cuenta (`GymLabDB__<userId>`); la base anónima actual (`GymLabDB`) queda intacta hasta que el usuario adopta. Cambiar de cuenta abre otra base. |
| C2 | Seed por `slug` + `dayIndex`; `uid` solo para filas del usuario *(recomendada)* | Las referencias a rutinas/días del catálogo viajan por `slug`+`dayIndex`; al fusionar se remapean las FK numéricas. |
| C3 | Filas únicas por **clave natural**; `meta` partida *(recomendada)* | `profile.id=1`, `activeProgram.id=1`, `exerciseNotes.exerciseId`; `meta` con allowlist sincronizable y claves del dispositivo que nunca viajan. |
| C4 | **Gana la última escritura del día** *(recomendada)* | `dailySteps`, `bodyWeight`, `bodyMeasurements`, `skinfolds`: una fila por día. `mealEntries` fuera (varias por día son hechos). |
| C5 | **La copia manda** al restaurar *(recomendada)* | Restaurar = diff + upserts + tombstones de lo ausente; confirmación destructiva y export previo automático. |
| C7 | **Gana lo más reciente** entre borrado y edición *(yo recomendé: el borrado gana siempre; el usuario eligió esta conociendo el riesgo del reloj)* | Hora del dispositivo, recortada por el servidor si viene del futuro; empate → borrado. |
| C6 | Cursor por **número de revisión del servidor** *(recomendada)* | El cliente avanza el cursor solo con el pull; no depende de relojes. (Aplica en F150.) |
| C8 | **Puntero único** al plan activo *(recomendada)* | `isActive` se deriva del puntero (clave sincronizable de `meta`). (Aplica en F150.) |
| C10 | Telemetría **pseudónima** *(recomendada)* | **No** se llama a `identify()`. |
| C14 | Borrado: **página web + app** *(recomendada)* | Edge Function `delete-account`; la página web se publica con la alineación final de la web. |
| Extra | `achievementClaims` **sincroniza** por `claimKey` *(recomendada)* | Entra a la lista de tablas que viajan. |
| C15 | Rollout | Instalación nueva → cuenta desde el primer arranque. Cohorte legacy → anónima hasta 3 meses después del corte; al día 91, solo lectura (ajustable en 148.7). |

**Pendientes de decisión** (no implementar lo que dependa de ellas): **C13** (titular de la política: nombre/razón social y NIF, dato del owner; va con la política al final) y **C9** (compra anónima; se decide con M4).

**Depende de**: 147 (cerrada 2026-12-06). **Supersede**: Fase 133. **Doc**: `odd/tasks/fase-148-cuentas-y-migracion-legacy.md`.

### Tareas

- [x] **148.1 — Auditoría de las 29 tablas** — hecha 2026-11-14 (la 30.ª, `achievementClaims`, quedó para 148.2); evidencia en `COMPLETED.md`.
- [x] **148.2 — Cerrar C1–C14** — hecha 2026-12-11. Decisiones con evidencia en `odd/tasks/fase-148-2-decisiones.md` y en el Log de F148 (L11–L14). Pendientes: C13 (dato del owner) y C9 (hasta M4).

- [x] **148.3 — Detección de cohorte: ¿instalación nueva o con datos del usuario?** — hecha 2026-12-11 (diseño aprobado por el usuario).
  - **Código**: `src/domain/accountCohort.ts` (`hasUserData`, `classifyCohort`, `parseStoredCohort`, listas `USER_DATA_TABLES` y `USER_META_KEYS`) y `src/data/repositories/dexie/accountCohortRepo.ts` (`snapshot()` con conteos, `getStored()`, `decideOnce(now, appVersion)` en transacción rw). `profileRepo` usa `DEFAULT_PROFILE_NAME`/`DEFAULT_WEEKLY_GOAL` del dominio para que «perfil editado» no se desincronice.
  - **Reglas**: cuentan como datos del usuario una fila en las 14 tablas de `USER_DATA_TABLES`, rutinas `id >= CUSTOM_ID_BASE`, un programa activado, más suplementos que la semilla, perfil editado y las claves de `meta` de onboarding/avatar/pasos (`onboardingDone` solo si vale `true`). El catálogo, `prs` y `achievementClaims` (derivadas de los entrenos) y las claves del dispositivo nunca cuentan. Los ejercicios propios no se miran: sin un entreno que los use no son datos que perder, y mirarlos exigiría cargar el catálogo.
  - **Decisiones del usuario (L15)**: instalación previa sin uso → `new` (login); onboarding completado sin entrenos → `legacy`.
  - **Tests**: `tests/unit/domain/accountCohort.test.ts` y `tests/unit/data/accountCohortRepo.test.ts` (38 tests; RED observado antes de implementar).
  - **Sin cablear a propósito**: `decideOnce` se llama recién desde el gate de arranque (149.1). Cablearlo antes clasificaría a usuarios en un release sin cuentas y les quitaría la ventana de C15.

- [ ] **148.4 — Auth con Supabase EU** · *Riesgo alto (item 2: credenciales/sesión)* · *requiere acción del owner*
  - **Decisiones del owner (grilling 148.4, 2026-12-12; datos verificados en supabase.com/pricing y docs oficiales)**:
    - **Q8 → plan gratis** «cuando vea su rentabilidad pasaré al pro, dependerá de la adopción de los usuarios». Riesgos del gratis verificados: **pausa tras 1 semana de poca actividad** (nadie podría iniciar sesión) y **sin backups automáticos** (Pro: 7 días). Mitigaciones en la ronda 2.
    - **Q9 → A**: en Android, **Google + enlace por correo**; «Iniciar sesión con Apple» se suma con iOS (regla 4.8 de Apple).
    - **Q10 → A**: correo transaccional con dominio propio (`noreply@gymlab.dev`, DNS en Cloudflare); el correo por defecto de Supabase solo envía a miembros del equipo. Servicio y precios se verifican al configurar.
    - **Q11 → A**: organización «GymLab» en Supabase (no requiere pago: cada organización tiene su plan, puede ser el gratis), correo del proyecto y verificación en dos pasos.
    - **Q12 → A (ronda 2)**: tarea automática gratuita que hace una consulta liviana **una vez por día** para evitar la pausa (GitHub Actions programado o cron de Cloudflare) + el aviso de pausa de Supabase llega a un correo revisado. Se elimina al pasar a Pro.
    - **Q13 → A**: **volcado automático diario** de la base a un almacenamiento privado, conservando 7 días (equivalente a los backups de Pro).
    - **Q14/Q15 → aviso, no cambio automático** (ronda 3): «q15a pero no con un disparador, sino más bien con un aviso (mensaje)». La tarea diaria le **avisa al owner** cuando se llega a **1.000 usuarios activos al mes**, cuando la base se acerca a 500 MB o con el primer ingreso; el paso a Pro lo decide él.
    - **Q16 → A**: los volcados diarios se guardan como artifacts privados de **GitHub Actions** (sin tarjeta; 500 MB en el plan gratis, retención 7 días), **cifrados** con una clave en los secretos del repositorio; aviso cuando los 7 volcados se acerquen a 400 MB → pasar a R2 (gratis 10 GB, pide medio de pago al activar) o a Pro.
    - **Implementación (agente, cuando exista el proyecto)**: workflows de GitHub Actions para keepalive diario, volcado cifrado diario y avisos (1.000 usuarios activos/mes, base cerca de 500 MB, volcados cerca de 400 MB).
  - **Bloqueo del owner**: crear el proyecto de Supabase en la región **EU (Frankfurt)** y pasar URL + anon key por variables de entorno (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), nunca en el repo. Sin eso la tarea no arranca.
  - **Subtareas**:
    0. **Protección contra crear una cuenta nueva sin querer (decisión del usuario 2026-12-13; es el problema de soporte más común de Strong)**: si el inicio de sesión crea una cuenta nueva, avisar antes de seguir («Esta cuenta es nueva. Si ya usabas GymLab con otro correo o con Google, entra con ese») y mostrar siempre en «Más» con qué cuenta estás (correo y método).
    1. Cliente Supabase detrás de una interfaz de repositorio (`src/data/repositories/authRepo.ts`), siguiendo la regla de capas de `AGENTS.md`: la UI no importa Supabase directo.
       - **Interfaz hecha sin Supabase (2026-12-13)**: `AuthRepository` en `src/data/repositories/types.ts` (`getSession`, `signInWithGoogle`, `sendMagicLink`, `signOut`, `onSessionChange`; hacia afuera solo viaja `AuthSession`, nunca tokens), tipos y validación de correo en `src/domain/auth.ts`, y `src/data/accountSession.ts` (`applySession`: otra cuenta o cerrar sesión → guarda el id y recarga; **la misma cuenta no recarga**, para que la renovación del token no cause un bucle). Tests `accountSession.test.ts` (6) y `auth.test.ts` (11). Falta la implementación real con Supabase y la pantalla de login (no se activa antes del proveedor real).
    2. Proveedores: Google, Apple (iOS se publicará) y magic link por email. **Decisión 2026-12-22**: por correo se entra con **código de 6 dígitos** (el correo trae también el enlace); **correo + contraseña** queda para el futuro como opción extra sobre la misma cuenta, sin quitar el código (`odd/tasks/fase-148-4-login-supabase.md` S10).
    3. Sesión persistida en almacenamiento seguro (Keychain/Keystore vía plugin de Capacitor; en web, almacenamiento del SDK). El refresh token **nunca** en IndexedDB en claro.
    4. Abrir la base de la cuenta (C1): `createDb(name)` con `GymLabDB__<userId>`. Hoy `db` es un singleton (`src/data/repositories/dexie/db.ts`) que importan los repos: el diseño debe resolver el cambio de base (la opción más simple es recargar la app al cambiar de cuenta).
       - **Hecho sin Supabase (2026-12-13)**: `src/domain/accountDb.ts` (`dbNameFor`/`backupDbNameFor`, solo ids con formato UUID; sin cuenta = `GymLabDB`/`GymLabBackup` exactos), `src/data/activeAccount.ts` (clave del dispositivo `gymlab.activeAccountId`, solo el id, nunca tokens; valor inválido o storage bloqueado → sin cuenta; escribir un id inválido lanza), `createDb(name)` y `db.ts` deciden la base **una vez al arrancar**; la copia previa usa la base y la copia de la cuenta activa (`currentAppDbName`/`currentBackupDbName`). Cambiar de cuenta = escribir el id + recargar (lo cablea el login). **Verificador independiente (f3e8a9d2)**: sin bloqueantes (A–E; 14 valores malformados nunca arman un nombre). Aplicado su follow-up 1: `bootAccountId()` resuelve la cuenta **una sola vez por arranque** y la usan `db.ts` y la copia previa (RED: dentro del mismo arranque la copia podía cambiar de base); regresión `tests/unit/domain/accountDbNames.regression.test.ts`. Pendientes: los helpers e2e en Python nombran `GymLabDB` (ajustar cuando exista el login). Tests `tests/unit/domain/accountDb.test.ts`, `tests/unit/data/activeAccount.test.ts`. **Pendiente de diseño en 148.8**: qué hace el reset de fábrica con la cuenta activa (hoy borra la base de la cuenta abierta y no toca `gymlab.activeAccountId`). **Doble check del 2026-12-13 (verificador independiente)**: con cuenta activa, el reset deja intactas la base anónima `GymLabDB` (con sus datos) y `GymLabBackup`; **decisión del usuario pendiente** para 148.8: si el reset con cuenta también borra los datos anónimos del teléfono (y las bases de otras cuentas) y si cierra la sesión.
    5. **Región (ex 100.6)**: verificar que la app apunta al proyecto EU antes de actualizar la política (F126). No declarar la región sin el proyecto activo como evidencia.
  - **Tests**: interfaz con un fake; login → abre `GymLabDB__<id>`; logout → vuelve a la anónima sin borrar nada; credenciales nunca en logs ni telemetría.
  - **Aceptación**: login y logout funcionan en web y en el emulador, y la base de cada cuenta queda aislada.

- [ ] **148.5 — Migración v23 sin pérdida** · *Riesgo alto (item 1)* · **diseño aprobado 2026-12-12**
  - **Leé antes**: spec `docs/specs/2026-12-12-migracion-v23-design.md` (hechos del código con citas) y plan `docs/specs/2026-12-12-migracion-v23.md` (tareas con tests RED, archivos e interfaces). El plan manda sobre este resumen.
  - **Decisiones del usuario**: aprobó las seis unidades; **las fotos de progreso no sincronizan por ahora** («Todo menos las fotos, por ahora»); grill omitido por recomendación del agente.
  - **Orden obligatorio** (un commit de riesgo alto por unidad, con assess `escalate` item 1, review y verificador):
    1. **(a) Backup automático previo** a cualquier migración: snapshot en la base aparte `GymLabBackup` (2 copias), sin copia no se migra (gate con descarga manual). Al diseñar (2026-12-12) no existía ningún backup previo.
       - **a1 hecha (2026-12-12)**: `src/data/migrationSnapshot.ts` (`ensurePreMigrationSnapshot`, `listSnapshots`, `latestSnapshot`) + arranque (`seedingStore` corre la copia antes del primer acceso a Dexie; si falla, error recuperable con `SNAPSHOT_FAILED_MESSAGE` y no se abre la base). Versión objetivo = `db.verno` (declarada, no abre la base; fijado por test). Tests: `tests/unit/data/migrationSnapshot.test.ts` (7) + 2 nuevos en `seedingStore.test.ts`.
       - **Verificador independiente (2026-12-12)**: A, C, F cumplidos; **bloqueante B/D** reproducido — con la copia fallida el provider montaba la app y `AppShell` → `useSettings` abría `db` y migraba sin copia. **Corregido**: estado `blocked` en `seedingStore` y `SeedingProvider` no monta hijos (solo `SeedingGate`); test de integración `tests/unit/app/snapshotBlocksMigration.test.tsx`. Mejoras incluidas: índice único `&[fromVersion+toVersion]` (chequeo con `count()` sin cargar copias; dos pestañas → una sola copia). Pendiente no bloqueante: Android WebView real sin verificar.
       - **Review nativo**: diferido en su momento; aprobado el 2026-12-15 (ver abajo y «Acciones del owner»).
       - **Review nativo de (a) APROBADO (2026-12-15)**: linaje `review-1b3578c5e50814c2`, rango `207edfdd..05e498a0`, lentes riesgo/resiliencia/fiabilidad, autoridad consumida. Un CRITICAL (R4-001) fue **refutado**; quedan 10 avisos no bloqueantes como trabajo aparte: **(1) memoria**: la copia lee toda la base en un solo objeto (R4-001, refutado como bloqueante pero real con muchas fotos) y abrir Ajustes › Datos deserializa las dos copias completas solo para mostrar la fecha (R3-001/R4-002) → guardar los metadatos aparte y leer por tabla; **(2) cuota**: la rotación agrega antes de borrar la copia vieja y necesita espacio para una tercera (R3-003/R4-003) → borrar primero dentro de la misma transacción; **(3)** copia reutilizada por `(from,to)` aunque la base cambió después (R4-004); **(4)** el `catch` descarta el error real (R4-005) → registrarlo; **(5)** la descarga de la fila no maneja errores ni doble toque (R3-004/R4-006); **(6)** al recuperarse tras un fallo se monta la app antes de terminar el arranque mínimo (R3-002); **(7)** R1-001 (reset no borraba `GymLabBackup`) ya resuelto en `510e441a`. **(1)–(6) resueltos (2026-12-15, commit «fix(data): make the pre-migration copy lighter…»)**: `GymLabBackup` v3; verificado: vitest 338/3001, build, lint y e2e de migración. El pico de memoria al crear la copia (leer toda la base en un objeto) queda como **límite conocido** por decisión del usuario (consistencia sobre memoria, S2, 2026-12-18; fijado por test en `migrationSnapshot.findings.test.ts`).
       - **a2 hecha (2026-12-12)** — textos aprobados por el usuario («ok, dale»). `src/components/layout/SnapshotFailedGate.tsx` (Reintentar / Descargar mis datos / Continuar sin copia, habilitado solo tras descargar; no monta nada que lea Dexie), `exportInstalledDatabase()` (export sin migrar, modo dinámico), `store.continueWithoutSnapshot()`, `src/components/settings/PreMigrationSnapshotRow.tsx` en Ajustes › Datos (solo si hay copia; descarga un backup importable vía `snapshotToBackupFile`). i18n es/en `snapshotGate.*` y `ajustes.preMigrationSnapshot*`. Tests: `snapshotFailedGate.test.tsx` (4), `preMigrationSnapshotRow.test.tsx` (2), +1 export, +2 store. **Unidad (a) completa**: review nativo aprobado (2026-12-15, ver arriba) y prueba en Android real hecha (2026-12-18, L2: build release instalada encima en el Realme del usuario con firma coincidente y `firstInstallTime` conservado; fila «Copia previa a la actualización» confirmada).
       - **Segundo verificador (553bd647..63a9c636)**: sin bloqueantes (A–G cumplidos; el test de integración falla si se quita la rama `blocked`). Corregido después: carrera «Continuar sin copia» durante un «Reintentar» en vuelo (`continueWithoutSnapshot` espera al reintento; test). **Follow-ups no bloqueantes**: (1) ~~`usePhotoRestore` fuera de `SeedingProvider`~~ **resuelto (2026-12-12)**: vive en `DataHooks` dentro de `Providers` (`src/App.tsx`); el evento nativo `appRestoredResult` se retiene hasta que haya listener (`AppPlugin.java`: `notifyListeners(…, true)`), así que montarlo después no pierde la foto; test `tests/unit/app/appDataHooks.test.tsx` (RED: el hook corría con la copia fallida); (2) ~~`exportInstalledDatabase` tira `NoSuchDatabaseError` si la base no existe~~ **resuelto (2026-12-13)**: sin base devuelve un backup vacío (`schemaVersion: 0`) y no la crea, así la pantalla de copia fallida no queda trabada (test; RED observado).
    2. **(b) v23 identidad**: **Review nativo APROBADO (2026-12-15)** `review-d36c536e413dcfa4` (único hallazgo R3-001 CRITICAL **refutado**: un merge con una copia sin `uid` podría borrar el `uid` de una fila existente — se cubre con el arreglo del merge por día, abajo en (c)). `SYNCABLE_TABLES` = las 7 de `SYNC_TABLES` + medidas, pliegues, pasos, comidas, alimentos, diario, benchmarks, planes, plantillas, suplementos y `achievementClaims`; **sin** `progressPhotos`, singletons, catálogo, `prs` ni social.
       - **Hecha (2026-12-12)**: `src/domain/syncableTables.ts` (`SYNCABLE_TABLES`, `NEW_SYNCABLE_TABLES`), `db.version(23)` en `migrations.ts` (índices `&uid, updatedAt` + upgrade `uid ??= newUid()`, `updatedAt ??= createdAt | testedAt | localDate | now`), hooks sobre `SYNCABLE_TABLES`. **Hallazgo**: los hooks corrían dentro del upgrade y pisaban con «ahora» el `updatedAt` calculado; Dexie informa `mode: 'readwrite'` en el upgrade, así que los hooks detectan la migración por `idbtrans.mode === 'versionchange'` y no re-estampan. `SYNC_TABLES` queda intacta (la usan v18/v21). Tests: `tests/unit/data/v23.migration.test.ts` (7); `uidV7.migration.test.ts` pasa a `verno >= 22`. **Verificador independiente (290e5469)**: sin bloqueantes (A–F); confirmó que el hook viejo también anulaba el relleno de `updatedAt` de v18 histórica (ahora un salto v17→v23 conserva las fechas). Follow-ups aplicados: test de cadena `tests/unit/data/v23.upgradeChain.test.ts`, `uid?`/`updatedAt?` en los 10 tipos, `SYNC_TABLES` reexporta `ORIGINAL_SYNC_TABLES` (fuente única). Advertencia: dos filas con el mismo `uid` en una tabla nueva (solo posible con un JSON editado a mano) abortarían v23 → la cubre la copia previa de (a). ~~**No instalar en el teléfono hasta cerrar (c) y (d)**: también van en v23 y un teléfono ya migrado no los volvería a correr.~~ **Cerradas (c) y (d); el teléfono se actualizó el 2026-12-18 (L2).**
    3. **(c) Un registro por día (C4)**: **Review nativo APROBADO (2026-12-15)** `review-0e3a38ffef0820e9`. R3-001 BLOCKER **refutado** (una base ya en v23 con duplicados no existe: v23 nunca se publicó sola). Avisos a arreglar: **R1-001** el merge pisa el día local con el de la copia sin mirar `updatedAt` (una copia vieja puede reemplazar un peso corregido después) → aplicar «gana el más reciente» como la migración; **R3-002** al pisar el día conserva solo el `id`, no el `uid` existente → conservarlo. **Ambos resueltos (2026-12-15)**: comparador único `isNewerPerDayRow`; vitest 3016, build y lint 0. dedupe en v23 (gana el más reciente; el resto queda en el snapshot y contado en `meta`) e índice `&localDate` en **v24** (en un solo paso IndexedDB aborta); import merge por `localDate`.
       - **Hecha (2026-12-12)**: `src/domain/perDayTables.ts` (`dedupeByLocalDate`: gana `updatedAt` → `createdAt` → id; `PER_DAY_TABLES` incluye pasos), dedupe en el upgrade de v23 con `meta.migrationV23Dropped`, `db.version(24)` con `&localDate` en peso/medidas/pliegues. `importBackup`: replace deduplica (un backup viejo con duplicados abortaría con v24) y merge actualiza el día existente conservando su id. **Bugs previos corregidos de paso** (RED los reprodujo): merge duplicaba el día, pisaba otro día con el mismo id y abortaba toda la importación con pasos del mismo día. Tests: `perDayTables.test.ts` (4), `v23.perDay.test.ts` (5), `backupPerDay.test.ts` (4); cadena v17→v24 actualizada. **Verificador independiente (44b6bf03)**: A–D cumplidos (confirmó en el código de Dexie que un salto v22→v24 corre el upgrade de v23 antes de crear el índice de v24); **bloqueante E** — en merge, una fila sin `localDate` abortaba toda la importación (`Invalid key`), regresión frente a antes. **Corregido**: las filas sin fecha nunca se agrupan ni se borran (migración e import) y en merge se guardan por id como antes; un `uid` que ya pertenece a otra fila se descarta (el hook asigna uno nuevo) en vez de abortar. Tests +4.
    4. **(d) Catálogo por slug (C2)**: **Review nativo APROBADO (2026-12-15)** `review-351f6132d25e8e50`. R3-001 (transacción restringida) ya resuelto en `7dc8ddf3`; pendientes R3-002/R3-003: al copiar un entreno o programa existente puede sobrevivir un `routineSlug`/`dayIndex` viejo → limpiar los campos derivados antes de aplicar la resolución. **Resuelto (2026-12-15)**; también el reloj fijo de los tests de (e). vitest 3024, build y lint 0. `routineSlug` + `dayIndex` en entrenos y programa activo; ids huérfanos sobreviven sin slug.
       - **Hecha (2026-12-12)**: `src/domain/catalogRefs.ts` (`CUSTOM_ID_BASE` movida al dominio para que la migración la use sin ciclo de imports; `routineRepo` la reexporta; `isSeededRoutineId`), backfill en el upgrade de v23 (`workouts` y `activeProgram`; huérfanos contados en `meta.migrationV23Unresolved`), `src/data/repositories/dexie/catalogRefs.ts` (`resolveCatalogRef`) usado por `workoutRepo.create` y `activeProgramRepo.set`; tipos `Workout.routineSlug?/dayIndex?` y `ActiveProgram.routineSlug?`. Tests: `tests/unit/data/v23.catalogRefs.test.ts` (5); cadena v17→v24 verifica el slug. **Verificador independiente (4fb4bdb3)**: sin bloqueantes (A–E); confirmó que la migración lee las rutinas **antes** del reseed (el slug es el de la rutina entrenada). Aplicado: bordes de la migración (dayIndex 0, día de otra rutina, slug existente) y `tests/unit/data/seedRoutineIds.test.ts` (snapshot del mapa id → slug del seed: cambiarlo exige revisar C2). **Follow-ups**: (1) ~~transacción restringida~~ **resuelto (2026-12-12)**: dentro de una transacción sin `routines`/`routineDays`, `resolveCatalogRef` devuelve `{}` y el entreno se guarda sin slug en vez de abortar (leer fuera con `Dexie.ignoreTransaction` provoca `PrematureCommitError`, restricción de IndexedDB); tests de ambos casos; (2) ~~restaurar un backup anterior a v23 deja entrenos sin slug~~ **resuelto (2026-12-13)**: `src/data/migrations/backfillCatalogRefs.ts` (lógica única de la migración v23, extraída) también corre al final de `importBackup`; completa sin re-estampar `updatedAt` (test con una copia v22; RED observado). El backfill del pull de F150 puede reutilizarla.
    5. **(e) Restaurar sin falsear fechas (C5)**: **Review nativo DETENIDO (2026-12-15)**: linaje `review-7e34aeeb67182c2c` (rango `a047faa4..0486c7cd`) escalado con `native_stop_required` por un hallazgo de causalidad desconocida (R3-001, texto no expuesto); parada terminal: el mantenedor inspecciona el linaje o se desactiva RDD para el clon; **RDD desactivado para el clon el 2026-12-17** (ver Acciones del owner). Avisos no bloqueantes: R3-002 los tests usan un corte fijo 2026-12-01 sin congelar el reloj; R3-003 herencia de la marca a transacciones anidadas (ya resuelto en `ade5a46b`). el hook `creating` solo respeta `updatedAt` dentro de una restauración marcada.
       - **Hecha (2026-12-12)**: `markRestoreTransaction(tx)` en `syncHooks.ts` (WeakSet de transacciones; también reconoce transacciones hijas) llamado al inicio de la transacción de `importBackup`; en una restauración, `creating` hace `updatedAt ??= now` y `updating` no re-estampa si la fila trae `updatedAt`. Fuera de una restauración, todo alta/edición sigue estampando la hora actual. Tests: `tests/unit/data/restoreTimestamps.test.ts` (5; RED: replace y merge perdían la fecha). Pendiente para F150.2: la parte «tombstones de lo ausente» de C5 (hoy `replace` hace `clear()`, que no genera tombstones). **Verificador independiente (d7e9d612)**: sin bloqueantes (A–E; confirmó en Dexie que la marca solo cubre la transacción de `importBackup`). Corregidos con RED dos bordes que reproducían el bug: una nota legacy de journal migrada dentro de la restauración re-estampaba el entreno, y un merge con el mismo `updatedAt` (Dexie pasa solo el diff) también → en restauración `updating` nunca re-estampa. Tests: `restoreTimestampsEdges.test.ts` (4). Advisories: ~~`isRestore` mira un solo nivel de `parent`~~ **resuelto (2026-12-13)**: recorre toda la cadena de padres (test con dos niveles de anidamiento; RED observado); el merge de claims (`claimIfAbsent`) usa `updatedAt: now`.
    6. **(f) `meta` partida (C3)**: `SYNCED_META_KEYS` / `DEVICE_META_KEYS` con test de clasificación.
       - **Hecha (2026-12-12)**: `src/domain/metaKeys.ts` (`SYNCED_META_KEYS`: nombre, altura, sexo, nacimiento, meta de pasos, zancada, respuestas y fin del onboarding, favoritos de ejercicios y rutinas; `DEVICE_META_KEYS`: `settings` —idioma y consentimiento—, tema, paleta, seed, cohorte, tours/tips, salud, notificaciones, recientes, `avatarUri` —foto, como las de progreso—, contadores v23 y claves legacy de logros; `isSyncedMetaKey` → desconocida = no sincroniza). Clasificación conservadora del agente («ante la duda, dispositivo»), revisable. Test `tests/unit/domain/metaKeys.test.ts` (5) recorre `src/` y falla con una clave sin clasificar (verificado sacando `tourDone`).
  - **Cierre**: e2e de upgrade desde v22 y upgrade real del APK con datos en el emulador. **Hecho**: emulador v22→v24 (2026-12-12) y build release instalada encima en el Realme del usuario (2026-12-18, L2; `firstInstallTime` conservado, fila «Copia previa a la actualización» confirmada).
  - **Prueba en dispositivo físico (decidida 2026-12-12)** — Realme RMX5085 (`49IRZTYHUSDYLVZT`) con **los datos reales del usuario**. Estado leído (solo lectura, `dumpsys package com.gymlab.app` el 2026-12-12, antes de la instalación del 2026-12-18): `1.0.0` (versionCode 1), build release no debuggable firmado con `gymlab-release.jks`, instalado por adb, última actualización 2026-12-07 10:30 → casi seguro base v22, así que la copia solo se probará con v23. Reglas del usuario: «solo puedes usar la app, cuidado con romper o descontrolar el dispositivo, si necesitas algo concreto pregunta antes».
    1. **Primero en emulador**: el usuario exporta un backup desde la app del teléfono (Ajustes › Datos); se importa en el emulador con la app v22 y se prueba ahí el salto a v23 (copia creada, datos intactos, fila en Ajustes).
       - **Hecho (2026-12-12) con v23 parcial (a+b)**: el agente exportó el backup desde la app del teléfono (pasos confirmados uno a uno; el usuario lo guardó en Drive y lo dejó en `Desktop/gymlab.json`, fuera del repo, `schemaVersion: 22`, 2757 filas). Emulador `Pixel_10` con release v22 (2026-12-11): restauración del backup → home igual al teléfono («Mejor descansa 37», «Último entreno: hace 41 días») → `adb install -r` del release v23 (build 21:03, firma de `keystore.properties`) → la app abre con los mismos datos y **Ajustes › Datos muestra «Copia previa a la actualización — Guardada el 12/12/2026, antes de actualizar.»**. No se pudo comparar el contenido de la copia byte a byte en el dispositivo (release no depurable y sin destino local en el menú de compartir); el contenido lo cubren los tests y los verificadores.
       - **Repetida con el código final v22 → v24 (2026-12-12)**: APK debug de v22 (commit `05e498a0`, worktree temporal ya eliminado) y de v24 (`f008fa27`); emulador: desinstalar → v22 → restaurar `gymlab.json` → `install -r` v24. Inspección por WebView DevTools (CDP, solo lectura): base en **v24**, `bodyWeight.localDate` único, 75/75 pasos con `uid`, 27 entrenos (3 con `routineSlug`, **2 apuntan a rutinas del catálogo que ya no existen** → `migrationV23Unresolved: {workouts: 2}`, sobreviven sin slug), copia `22 → 24` creada. **La copia es idéntica a la base pre-migración en las 30 tablas (2765 filas)** y la única diferencia con la base migrada es la fila de `migrationV23Unresolved` → la migración no perdió ninguna fila. Las diferencias copia ↔ `gymlab.json` (`meta` 25→28, claims 16→21) son escrituras de la app v22 entre la restauración y la actualización (tips, permiso de salud, logros recalculados).
       - **Hecho con el teléfono (2026-12-18, L2)** (con OK explícito del usuario y APK **release** firmado): instalada encima con `adb install -r`; la firma coincide, `firstInstallTime` se conservó y el usuario confirmó la fila «Copia previa a la actualización» en Backup.
       - **Tooling**: Gradle exige JDK 21 → `JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"`; con dos dispositivos conectados, siempre `adb -s <serial>`; en Git Bash, `MSYS_NO_PATHCONV=1` para rutas `/sdcard/...`.
    2. **Recién si sale bien, el teléfono**: el agente genera el APK release con la configuración de firma existente (sin ver ni copiar contraseñas; si falta algo, pregunta) e instala **encima** con `adb install -r`, previo OK explícito. **Nunca** desinstalar, `pm clear` ni tocar datos de la app fuera de su UI. **Hecho (2026-12-18, L2)**: build release instalada encima sin desinstalar ni `pm clear`.

- [ ] **148.6 — Adopción al iniciar sesión** · *Riesgo alto (item 1)* · *requiere `brainstorming` + mockups*
  - **Plan escrito (2026-12-13)**: `docs/specs/2026-12-13-motor-identidad.md` — motor de identidad compartido con «añadir» al restaurar (F150.2 Q6): planificador puro + aplicador transaccional, identidad por `uid`/`localDate`/`claimKey`/singletons, catálogo por slug, remapeo de FKs, aborta si una relación no se puede remapear. **Hallazgo**: los ajustes del dispositivo (`meta.settings`: idioma, consentimiento) viven dentro de la base; la primera apertura de la base de una cuenta arrancaría con valores por defecto → Task 1 los copia. **Corregido tras el doble check (2026-12-13)**: el traslado corría en cada arranque, así que una preferencia borrada volvía y, tras un reset de fábrica con cuenta, se reinyectaban las preferencias anónimas; ahora corre **una sola vez por cuenta** con una marca en localStorage (`gymlab.deviceMetaCarried.<id>`, fuera de la base, sobrevive al reset); si falla no deja marca y se reintenta. **Task 2 hecha (2026-12-13)**: `src/domain/identityMerge.ts` (`planIdentityMerge(fuente, destino)` → `writes` con claves del destino, `counts` inserted/replaced/kept, `detached`, `blockers`; `MERGED_TABLES` cubre toda tabla sincronizable y `EXCLUDED_TABLES` el catálogo, `prs`, alias y social). Decisiones de implementación en el plan. Tests `tests/unit/domain/identityMerge.test.ts` (28, incluye idempotencia). **Task 3 hecha (2026-12-13)**: `src/data/identityMergeApply.ts` (`applyIdentityMerge(destino, fuente)` en una sola transacción marcada como restauración: con bloqueantes no escribe nada; verifica conteos —previas + insertadas— y aborta si no cierran; reconstruye `prs`; `readMergeSource(base)` lee la fuente sin modificarla). Tests `tests/unit/data/identityMergeApply.test.ts` (5: fusión real v24, bloqueo, falla inyectada a mitad deja el destino intacto, idempotencia, fuente desde otra base). **Verificador independiente (66fe14e6..6349c52a): sin bloqueantes, R1–R6 cumplidas**; aplicados sus seguimientos: rutina + días + ítems como unidad (gana la versión más reciente entera), bloqueante claro si uid y fecha apuntan a filas distintas, plan sin escrituras cuando hay bloqueantes, test de cobertura de tablas. **Task 4 hecha (2026-12-13)**: `src/data/restoreBackup.ts` (`restoreBackup('overwrite'|'add')`: sobrescribir descarga antes una copia de los datos actuales —C5— y si falla no sobrescribe; añadir usa el motor; `canAddBackup` exige uid en toda fila sincronizable, si no solo sobrescribir) y `src/components/settings/RestoreModeSheet.tsx` cableado en `DataSection.tsx`, con los textos aprobados (es/en). Tests `tests/unit/data/restoreBackup.test.ts` (9) y `tests/unit/components/settings/restoreModeSheet.test.tsx` (5, fija los textos aprobados). **Verificador independiente (fef90766): sin bloqueantes, S1–S6 cumplidas** (copia realista de otro teléfono añadida: 11 filas nuevas, nada local tocado, sin errores de índice, repetirla no cambia nada). **Seguimiento abierto F1**: en Android la copia previa a sobrescribir pasa por el menú de compartir (`downloadNative` → `Share.share`); si el usuario lo cierra sin guardar, la sobrescritura sigue igual y la copia queda solo en la caché de la app (se borra en la próxima exportación) → el texto «guardamos automáticamente una copia» no se cumple del todo. **F1 resuelto (decisión del usuario 2026-12-13: «Guardarla dentro de la app»)**: la copia previa a sobrescribir se guarda en la base de copias (`GymLabBackup`, nueva tabla `restoreCopies` en su versión 2, solo la última; el reset de fábrica la borra con el resto) y aparece en Ajustes › Datos como «Copia previa a restaurar» con «Descargar» (`PreMigrationSnapshotRow` generalizada con `titleKey`/`descKey`); si no se puede guardar, no se sobrescribe. **Cierre pre-push (2026-12-18, `1ed3c318`)**: la copia previa a restaurar (y cualquier export) lee todas las tablas en una sola transacción de lectura (`exportBackup`), así no mezcla instantes. **Añadir sin nada nuevo** (decisión del usuario): «Esta copia no tenía nada nuevo para añadir. Tus datos ya estaban al día.», sin recargar. **Verificador independiente (4029afd1): sin bloqueantes, R1–R5 cumplidas** (base de copias v1 con otra pestaña abierta sube a v2 sin perder copias; guardado fallido no sobrescribe ni borra la copia anterior; la copia descargada se vuelve a importar; regresiones en `tests/unit/data/restoreSafetyCopy.probes.test.ts`). Seguimientos: (1) **tamaño**: la copia ocupa lo mismo que los datos (prueba: 11,3 MiB con 3.000 entrenos, 12.000 series y 20 fotos) → el uso de IndexedDB se duplica; cuota real en Android sin verificar (si no entra, no se sobrescribe: no hay pérdida); (2) con cuenta activa el reset borra solo `GymLabBackup__<id>` — se alinea al implementar la decisión de 148.8 (borrar todo lo local). Menor: añadir siempre reconstruye `prs` (cambian ids, no contenido). Falta: Task 5 (adopción, depende de 148.4) y el aviso «afecta a todos tus dispositivos» cuando haya sesión (F150.2). **Task 1 hecha (2026-12-13)**: `CARRIED_DEVICE_META_KEYS` en `src/domain/metaKeys.ts` (settings, tema, paleta, tours/tips, preferencias de permisos de salud; **excluye** seed, cohorte, `healthLastSyncAt` —si se copiara, la cuenta nunca importaría esos pasos—, contadores de migración, logros legacy y avatar) y `src/data/deviceMetaCarry.ts` (copia solo claves ausentes, nunca crea la base anónima), cableado en el arranque después de la copia previa y antes de leer Ajustes; un fallo se registra y no bloquea.
  - **Flujo (C1)**: al iniciar sesión desde «Más» con datos en la base anónima:
    - **Cuenta vacía** → preguntar «¿Guardar los datos de este teléfono en tu cuenta?». Si acepta, los datos pasan a `GymLabDB__<userId>` y desde ahí pertenecen a esa cuenta.
    - **Cuenta con datos** (de otro dispositivo) → nunca adopción automática: elegir entre **fusionar** o **conservar lo local como copia exportada**.
  - **Subtareas**:
    1. Copia transaccional de la base anónima a la de la cuenta, con verificación de conteos antes de marcar la adopción como hecha.
    2. **Remapeo de FK** (C2): mapear cada FK numérica local al padre ya fusionado en una sola transacción (`workoutSets→workouts`, `routineDays→routines`, `routineItems→routineDays`, `sessionJournals→workouts`).
    3. Si una relación no puede remapearse sin pérdida, **detener la fusión** y ofrecer conservar/exportar.
    4. Después de adoptar, la base anónima queda vacía o se elimina (decidir en el diseño), y cambiar de cuenta no vuelve a mezclar datos.
  - **Tests**: dos bases con ids numéricos que coinciden y `uid` distintos; sin huérfanos, sin cruces entre usuarios y sin pérdida de filas; adopción interrumpida a la mitad no deja datos a medias.
  - **Aceptación**: cada cuenta ve solo lo suyo y lo adoptado conserva todas sus relaciones.

- [x] **148.7 — Ventana legacy y solo lectura** — **hecha 2026-12-29 detrás del interruptor** (`odd/tasks/fase-148-7-ventana-legacy-ui.md`) · *requiere `brainstorming` + mockups del aviso*
  - **UI hecha detrás del interruptor apagado (2026-12-22, rama `feat/f148-7-ventana-legacy`, `3943b765` guardia de solo lectura + `29752051` UI y login borrador; `odd/tasks/fase-148-7-ventana-legacy-ui.md`)**: `ACCOUNTS_UI_ENABLED = false` en `src/contracts/featureFlags.ts`; con el interruptor apagado la app es idéntica (verify independiente + e2e 63/108 = base P1). Falta para encenderlo: 148.4 (login real), fecha de corte, persistencia de la gracia y las preguntas abiertas del Log L2 de esa tarea.
  - **Regla (C15)**: la cohorte legacy usa la app sin cuenta hasta 3 meses después del corte, con recordatorios; al día 91, solo lectura con un mensaje que explique el motivo y la salida (iniciar sesión o exportar).
  - **Subtareas**: cálculo puro de la ventana en `domain/` a partir de `cohortDecidedAt` y la fecha de corte; recordatorios espaciados; modo solo lectura que bloquee escrituras sin ocultar datos; export siempre disponible.
  - **Restricciones**: nunca durante un entrenamiento (S7); el texto explica que Android no respalda los datos de la app (C12).
  - **Tests**: bordes del día 90/91, cambio de zona horaria y cohorte `new` que nunca ve la ventana.
  - **Decisiones del usuario (grilling, ronda 1, 2026-12-12)**:
    - **Q1 → B**: los 90 días se cuentan **por teléfono**, desde que abre por primera vez la versión con cuentas (`cohortDecidedAt`), no desde la fecha del release.
    - **Q2 → A**: en solo lectura se bloquea **todo lo que crea o modifica datos del usuario**; se permite ver todo, exportar, iniciar sesión, ajustes del dispositivo (idioma, tema) y resetear a fábrica.
    - **Q3 → A + home**: aviso fijo y discreto en «Más» con los días que quedan, ventana emergente los días 1, 60, 80, 87 y 90, **y un mensaje pequeño en la home** (pedido del usuario).
    - **Q4 → A**: avisos solo dentro de la app (sin notificaciones del sistema).
    - **Q5 → B**: si el día 91 el servidor de cuentas no responde (caída o sin red), **días de gracia** antes del solo lectura.
  - **Decisiones del usuario (grilling, ronda 2, 2026-12-12)**:
    - **Q6 → A**: el mensaje de la home es una línea compacta («Quedan N días para guardar tus datos en tu cuenta · Iniciar sesión»), visible los 90 días, no se puede cerrar, lleva a «Más › Cuenta» y no aparece durante un entreno.
    - **Q7 → directo a iniciar sesión con contexto** (el usuario propuso ir directo al login y delegó la variante: «la opción que me recomiendes … que evite la mayor cantidad de errores»): tocar algo bloqueado lleva a la pantalla de iniciar sesión, que muestra arriba el motivo («Tu app está en solo lectura: iniciá sesión para seguir registrando») y un enlace secundario «Exportar mis datos». Una sola pantalla de login para todos los casos; el motivo es un parámetro opcional.
    - **Q8 → A**: 7 días de gracia, **una sola vez**, desde el primer día (≥ 91) en que la app no logra comunicarse con el servidor de cuentas.
    - **Q9 → A**: exportar **no** saca del solo lectura.
    - **Q10 → A**: el reset de fábrica también borra las copias previas (`GymLabBackup`). **Hecho (2026-12-12)**: paso 2b de `performFactoryReset` (`deps.deleteBackups` → `deleteAllSnapshots()` = `Dexie.delete('GymLabBackup')`), best-effort y con tope de 3 s para no colgar el reset si otra pestaña tiene la base abierta; un fallo o el tope se registran con `console.error` (S3, `2884047f`). Tests en `tests/unit/data/factoryReset.test.ts` (orden congelado con `backups`, fallo no aborta, la dependencia real borra la base).
    - Efecto aceptado: tras un reset, una instalación con datos vuelve a decidirse como cohorte `new` y pide iniciar sesión (nadie consigue otros 90 días reseteando).
  - **Decisiones del usuario (grilling, ronda 3, 2026-12-12)**:
    - **Q11 → A**: el primer día en solo lectura (día 91) se muestra **una sola vez** una ventana que explica que la app quedó en solo lectura, que los datos siguen ahí y las salidas (iniciar sesión o exportar).
    - **Q12 → A**: durante los 7 días de gracia la línea de la home (y «Más») dice «No pudimos conectar con el servidor de cuentas. Tenés 7 días más para iniciar sesión»; la app sigue completa.
    - **Q13 → A**: textos y diseño se revisan con **mockups en el navegador** (compañero visual de `brainstorming`): línea de la home, aviso en «Más», ventanas de los días 1/60/80/87/90, ventana del día 91, línea de gracia y pantalla de iniciar sesión con motivo (borrador hasta 148.4).
  - **Diseño aprobado (2026-12-12)**: mockups v1 aprobados («ok dale»); spec con reglas y textos exactos en `docs/specs/2026-12-12-ventana-legacy-design.md` (manda sobre este resumen). **No activar la UI antes del login (148.4)**: se construye detrás de un interruptor apagado. ~~Pendiente aparte: el «podés» de la rutina `definicion-6-dias`~~ **resuelto (2026-12-13)**: el usuario eligió «Todo en tú»; 9 textos pasados de voseo a «tú» (8 de i18n + la rutina, con `SEED_VERSION` 33 → 34) y guardián `tests/unit/i18n/spanishRegister.test.ts` (falla si aparece voseo en `src/i18n/locales/es` o `src/data/seed`). Advisory documentado y no aplicado: el merge de logros inserta con `updatedAt: now` (los logros se identifican por `claimKey` y no se editan, así que la fecha no decide conflictos).
  - **Lógica pura hecha (2026-12-12)**: `src/domain/legacyWindow.ts` (`LEGACY_WINDOW_DAYS = 90`, `legacyWindowState({ cohort, cutoverLocalDate, todayLocalDate })` → `none | open | readOnly`, `day`, `daysLeft`, `readOnlyFrom`; reloj atrasado = día 1). Tests `tests/unit/domain/legacyWindow.test.ts` (9; días 1/90/91, cambio de horario, bisiesto, cohorte nueva) verdes en la TZ del sistema, `Europe/Madrid` y `America/Argentina/Buenos_Aires`. ~~**Pendiente (requiere al usuario)**: cadencia de los recordatorios, qué bloquea exactamente el solo lectura, textos y mockups (`brainstorming`)~~ **Resuelto en el grilling (rondas 1–3, 2026-12-12)**: Q3, Q2, Q13 y diseño aprobado. **Sigue pendiente**: la fecha de corte real (versión del release F148).

- [ ] **148.8 — Borrado de cuenta end-to-end (incluye ex 100.4)** · *Riesgo alto (item 1)*
  - **Decisión del usuario (2026-12-13): reset de fábrica con cuenta activa.** Borra **todo lo local del teléfono** (base de la cuenta y su copia, base anónima `GymLabDB` y `GymLabBackup`, bases de otras cuentas) y **cierra la sesión**; la nube no se toca. Usuario: «si, borra todo y cierra sesion, pero quiero añadir un tiempo de recuperacion en caso de hacerlo por error o arrepentimiento, se guardaria en la nube y no en el dispositivo, la copia». **Copia de recuperación en la nube**: **7 días**, **solo los datos de la cuenta activa** (incluidos los no sincronizados; ni anónimos ni otras cuentas), se recupera **solo desde Ajustes › Datos** (sin aviso al iniciar sesión). Necesita backend (Supabase Storage o tabla) → se implementa con 148.4/F150; hasta entonces el reset con cuenta no se activa.
  - **Cambio tras investigar apps similares (2026-12-13)**: la copia de recuperación de 7 días **se reemplaza** por **sincronizar lo pendiente antes de borrar**: el reset con cuenta primero sube a la nube lo que falte y **no borra hasta que la nube lo confirma**; sin red, avisa y no borra. Motivo: con la sincronización los datos de la cuenta ya sobreviven al reset (la nube no se toca) y la copia solo salvaba lo no sincronizado. Sin copia aparte ni servidor extra.
  - **Decisión (C14)**: página web propia que borra de verdad + el mismo borrado dentro de la app, vía Edge Function `delete-account` con service role.
  - **Subtareas**: borrado local (base de la cuenta) y remoto; revocar la sesión; tombstones coordinados con 150.2 para que nada resucite (C7 con empate → borrado); retirar contexto de PostHog/Sentry (con C10 no hay identidad vinculada, pero se borra el `distinct_id` local).
  - **Dependencia diferida**: la publicación de la página web va con la alineación final de la web (F126).
  - **Aceptación**: después de borrar y sincronizar desde otro dispositivo, ningún dato reaparece; flujo in-app y URL verificados.

- [x] **148.9 — Identidad en telemetría (ex 100.3)** · *decidida: no implementar* — **hecha 2026-12-12**: guarda `tests/unit/domain/telemetryIdentityGuard.test.ts` (falla si aparece `.identify(` o `.alias(` en `src/`; sin RED posible porque la regla ya se cumple, verificada con una mutación temporal que la hizo fallar).
  - **Decisión (C10)**: la telemetría sigue **pseudónima por dispositivo**; **no** se llama a `identify()`. El redactor ya limpia `$set`/`$set_once` (159.6) por si eso cambia.
  - **Única acción**: un test que falle si aparece una llamada a `posthog.identify` en `src/`, para que el cambio no entre por accidente. Reabrir solo con un análisis concreto que lo requiera, su consentimiento y la actualización de Data safety (F126).

### Decisiones C1–C14 (registro histórico)

La versión vigente, con opciones, evidencia y decisión, está en `odd/tasks/fase-148-2-decisiones.md`. El texto original de los conflictos (heredado de F133) queda abajo como contexto.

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

## Fase 149 — Modo sin conexión estilo Steam — EN CURSO (2026-12-22): 149.1 puerta de arranque, 149.2 revalidación y 149.6 token en Keystore hechos detrás del interruptor (`odd/tasks/fase-149-1-2-puerta-y-revalidacion.md`, `odd/tasks/fase-148-4-login-supabase.md` T3); 149.3/149.4 se cubren con la cola de F150 (U3 hecho)

**Objetivo**: después del primer login (con red), la app funciona completa sin conexión; los cambios quedan en cola y se suben solos cuando vuelve la red.

**Leé antes**: `odd/tasks/fase-149-offline-real.md` (specs y Log) y las decisiones C1, C5 y C7 de `odd/tasks/fase-148-2-decisiones.md`.

**Decisiones vigentes**: login online una sola vez (el primer login **requiere red**; una instalación nueva sin conexión ve «conectate para crear tu cuenta»); revalidación de la sesión cada 30 días con aviso a los 7; outbox persistida con `pending`/`sent`/`failed`; refresh token en Keychain/Keystore.

**✅ Decisión cerrada (2026-12-11): escritura offline completa** — el usuario eligió «Todo, como hoy (recomendada)». La spec original (S3, L4 de 2026-11-13) limitaba la escritura offline a **entrenos terminados** y prohibía editar rutinas sin red; **ese recorte queda reemplazado**. Hoy la app es local-first y todo se edita sin conexión; con C1 (base por cuenta) y C7 (gana lo más reciente) ese recorte ya no hace falta para evitar conflictos, y aplicarlo sería una regresión. Opciones:
- **Elegida — escritura offline completa** *(recomendada)*: todo lo que hoy se edita sin red se sigue editando; cada cambio va a la outbox y los conflictos los resuelve C7.
- Descartada: mantener el recorte original (solo entrenos terminados offline).

**Depende de**: 148.3, 148.4 y 148.5 terminadas (gate de cuenta, sesión segura y v23). **Doc**: `odd/tasks/fase-149-offline-real.md`.

### Tareas

- [ ] **149.1 — Gate de arranque**: con sesión local válida, la app abre sin red y usa la base de la cuenta (C1). Sin sesión: cohorte `new` → login; cohorte `legacy` → app normal (148.3). **Precisión del usuario (2026-12-22, `odd/tasks/fase-148-4-login-supabase.md` L9b)**: cerrar sesión → solo la pantalla de login (sin entrar a la app) para toda cuenta nueva **y para la legacy que ya vinculó sus datos (148.6)**; solo la legacy sin vincular conserva la app durante su ventana de gracia (148.7). Con sesión: modo sin conexión y sincronización al volver la red (F150).
  - **Cableado de 148.3**: en el primer arranque del release F148, llamar `accountCohortRepo.decideOnce(new Date(), <versión de la app>)` **después** de abrir Dexie y antes de decidir qué pantalla mostrar.
  - **Red de seguridad obligatoria**: en cada arranque sin sesión, recalcular `hasUserData(await accountCohortRepo.snapshot())`; si da `true`, **nunca** mostrar un login bloqueante aunque la cohorte guardada diga `new`. Test explícito de ese caso.
  - **Tests**: arranque sin red con sesión válida, con sesión vencida y sin sesión; cada cohorte ve lo que corresponde.
- [ ] **149.2 — Revalidación**: ventana de 30 días desde la última validación online, aviso a los 7 días y flujo de reconexión que no borra nada. Vencida la ventana sin red, la app queda en solo lectura (nunca pierde datos).
  - **Tests**: bordes 23/30 días, cambio de zona horaria, revalidación exitosa que reinicia la ventana.
  - **Lógica pura hecha (2026-12-13)**: `src/domain/sessionValidity.ts` (`REVALIDATION_DAYS = 30`, `REVALIDATION_WARNING_DAYS = 7`, `sessionValidity({ lastValidatedAt, now })` → `valid | warning | expired` con `daysLeft` —un día parcial cuenta— y `expiresAt`; reloj atrasado no regala días; fecha inválida o ausente = vencida). Tests `tests/unit/domain/sessionValidity.test.ts` (8). Falta el cableado con la sesión real (148.4) y los avisos de UI.
  - **Reloj monótono hecho (2026-12-15)**: `monotonicNow` en `src/domain/sessionValidity.ts` y `observeNow` en `src/data/sessionClock.ts` (localStorage `gymlab.sessionClockHighest`, solo del dispositivo; storage bloqueado o corrupto no rompe). Tests: +5 en `sessionValidity.test.ts`, `tests/unit/data/sessionClock.test.ts` (7). Al cablear con 148.4, la validez se calcula con `observeNow()`.
  - **Requisito para el cableado (doble check 2026-12-13)**: con el reloj atrasado, una sesión vencida vuelve a quedar vigente (`sessionValidity` usa la hora del teléfono). Al cablear, guardar la hora más alta observada y usar `max(ahora, hora más alta vista)`.
- [ ] **149.3 — Escritura offline completa**: toda escritura local (entrenos, rutinas, comidas, peso, medidas, notas, planes) va a la outbox con su hora de dispositivo (C7). RED previo por cada tipo de escritura; ninguna pantalla debe pedir red para guardar.
- [ ] **149.4 — Outbox**: tabla persistida por cuenta con `pending`/`sent`/`failed`, reintento con backoff acotado y **nada se descarta en silencio** (un `failed` definitivo queda visible en Ajustes con opción de exportar).
  - **Tests**: corte de red a mitad de un envío, reintento idempotente, orden de envío estable.
- [ ] **149.5 — Listener de conectividad**: transición automática offline ↔ online que **nunca interrumpe un entreno en curso** (S7) y dispara el sync de 150.3.
- [ ] **149.6 — Token**: refresh token en Keychain/Keystore (plugin de Capacitor) y validación local por expiración; nunca en IndexedDB en claro. *Riesgo alto (item 2).*

---

## Fase 150 — Sincronización multi-dispositivo — EN CURSO (2026-12-22): diseño `docs/specs/2026-12-22-sync-supabase-design.md`; U1 servidor (113 pgTAP, sin aplicar al proyecto real), U2 base v25 y U3 cola local v26 hechos; faltan U4–U9 (`odd/tasks/fase-150-sync-diseno.md`)

**Objetivo**: dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.

**Leé antes**: `odd/tasks/fase-150-sync-multidispositivo.md` (S1–S6, Log L1–L6) y C2–C8 de `odd/tasks/fase-148-2-decisiones.md`.

**Decisiones vigentes (actualizadas con F148.2)**:

| Tema | Regla | Decisión |
|---|---|---|
| Conflictos entre ediciones y borrados | **Gana lo más reciente según la hora del dispositivo** (`client_updated_at` / `deletedAt`), recortada por el servidor si viene del futuro; empate → borrado | C7 *(yo recomendé: el borrado gana siempre)* |
| Cursor de descarga | **Número de revisión asignado por el servidor** en cada insert **y** update; el cliente avanza el cursor solo con el pull | C6 *(recomendada)* |
| Filas únicas | Por clave natural; `meta` solo con las claves de la allowlist | C3 *(recomendada)* |
| Datos por día | Una fila por día, gana la última escritura (pasos, peso, medidas, pliegues; comidas fuera) | C4 *(recomendada)* |
| Catálogo | Referencias por `slug` + `dayIndex`, remapeo al aplicar el pull | C2 *(recomendada)* |
| Plan activo | Puntero único en `meta` (allowlist) | C8 *(recomendada)* |
| Restaurar copia | La copia manda: upserts + tombstones de lo ausente | C5 *(recomendada)* |
| Logros | `achievementClaims` viaja por `claimKey` | Extra *(recomendada)* |

**⚠ Cambio respecto de la planificación original**: 150.1 decía que `updated_at` del servidor resolvía los conflictos. Con C7 eso cambia: **la hora del servidor queda solo para el cursor**; los conflictos se resuelven con la hora del dispositivo recortada.

**Depende de**: 147 (cerrada), F149 y los contratos de 148.5, 148.6 y 148.8. **Doc**: `odd/tasks/fase-150-sync-multidispositivo.md`.

### Tareas

- [ ] **150.1 — Contrato de escritura** · *Riesgo alto (item 1)*
  - Cada fila sincronizable lleva `uid`, `client_updated_at` (hora del dispositivo) y, en borrados, `deletedAt`.
  - El servidor **recorta** cualquier hora futura a su propia hora (guarda de reloj adelantado) y asigna `revision` en cada insert **y** update (trigger o RPC; el default `nextval` de la spec solo cubre INSERT, `cuentas-sync-design.md:157`).
  - **Tests**: reloj adelantado recortado; update genera revisión nueva; empate borrado/edición → gana el borrado.
- [ ] **150.2 — Tombstones (incluye ex 100.4)** · *Riesgo alto (item 1)*
  - **Decisiones del usuario (grilling F150.2, ronda 1, 2026-12-12)**:
    - **Q1**: al restaurar, el usuario elige **sobrescribir** o **añadir** («se le dará al usuario la opción de sobreescribir los datos o de añadir (sumar los datos) … si subo varias veces la misma copia, no se sumará infinitamente»). Añadir es **idempotente** por identidad (uid / claves naturales). Detalle en la ronda 2.
    - **Q2 → A**: con sesión iniciada, la confirmación dice «Esto reemplaza tus datos en todos tus dispositivos. Antes guardaremos una copia automática.»
    - **Q4 → A (ronda 2)**: al **añadir**, si un registro está en la copia y en los datos actuales con diferencias, gana **el editado más recientemente** (`updatedAt`, misma regla que C7). Repetir la misma copia no cambia nada.
    - **Q5 → A**: **sobrescribir** gana en la nube con **la hora de la restauración** (época de restauración): le gana a lo editado antes, lo ausente se borra en todos los dispositivos (tombstones, C5) y lo editado después en otro dispositivo le gana a la copia. Localmente cada fila conserva su fecha original para mostrar.
    - **Q6 → A**: **añadir** reconoce registros por identidad estable — `uid` (UUID v7), `localDate` en tablas de una fila por día, `claimKey` en logros, singletons por clave natural — y recalcula los ids numéricos (mismo motor de remapeo que 148.6/C2). Corrige el bug actual de combinar por id numérico, que con una copia de otro teléfono puede pisar registros ajenos.
    - **Q7 → B**: las copias **sin `uid`** (exportadas antes de v23) solo ofrecen **sobrescribir**.
  - ~~Decisión pendiente~~ (reemplazada por la ronda 1/2 del grilling) **⚠ Decisión pendiente (hallada al verificar 148.5 e)**: restaurar conserva el `updatedAt` viejo de cada fila (C5), pero con «gana lo más reciente» (C7) esas filas **perderían** contra la nube —o contra un tombstone— y se desharía la vuelta atrás que el usuario quiso («la copia manda»). Antes de implementar 150.2 hay que elegir una regla explícita: p. ej. *época de restauración* (las filas restauradas suben con la hora de la restauración solo hacia la nube), *bump al hacer push*, o *marca de sucias*. Preguntar al usuario.
  - Borrados como marca propagada; `clear()` de Dexie **no** dispara `deleting`, así que los borrados masivos (reset, restore) generan tombstones explícitos (C5).
  - Test de **no resurrección**: borrado en A + edición vieja en B → gana lo más reciente según C7, y un borrado nunca reaparece por un reloj atrasado.
  - Cubre el borrado de cuenta junto con 148.8.
- [ ] **150.3 — Push/pull con cursor**
  - Subida de la outbox y bajada desde la última `revision` (C6), idempotente por `uid` (y por clave natural en singletons, C3).
  - **Cuándo se sincroniza (ex 100.2, nota de prueba #5: «sincronizar los datos de usuario con Supabase manualmente o por periodo»)**: al reconectar (listener de 149.5), periódico con la app abierta y botón «Sincronizar ahora» en Ajustes con estado visible (pendientes / última sincronización / error). Nunca interrumpe un entreno.
  - Al aplicar el pull, remapear referencias al catálogo por `slug` + `dayIndex` (C2).
- [ ] **150.4 — Colisiones**: resolución automática por las reglas de la tabla; solo ante una colisión real que no cubra ninguna regla se ofrece el flujo de elección de 148.6.
- [ ] **150.5 — Prueba de dos dispositivos**: ambos offline, ambos escriben (incluido un borrado contra una edición) y reconectan. Comparar la misma proyección normalizada de datos de usuario por `uid`/clave natural y sus relaciones. Excluir `client_updated_at`, ids locales, cursores, outbox y estado propio del dispositivo; no exigir igualdad byte a byte de las bases Dexie. Verificar además que no queden FKs huérfanas ni tombstones que resuciten.

---

## Fase 161 — Wearables (datos del reloj por Health Connect) — EN CURSO (2026-12-24): T1–T9 hechos; pulso real del reloj del dueño visto en GymLab (2026-12-27); faltan sueño y medición automática, y lo de Play antes de publicar

**Objetivo**: leer de Health Connect (Android, solo lectura) los datos del reloj para mostrar el pulso de las sesiones, el sueño, el pulso en reposo y los entrenos del reloj, sin tocar rachas, logros ni historial y sin sacar los datos del dispositivo.

**Leé antes**: `odd/tasks/fase-161-wearables.md` (S1–S9, diseño aprobado 2026-12-22 y Log L1–L7).

**Decisiones vigentes**: solo Android por ahora (Apple Watch pendiente); cualquier origen que escriba en Health Connect sirve (sin marca ni paquete fijo, S9); permisos parciales con dato ausente explícito, nunca 0; pulso de sesión calculado con `HeartRateRecord` entre `startedAt` y `finishedAt`; entrenos del reloj sin pareja solo en Wearables (S6); sueño y pulso en reposo solo se muestran y la recuperación no cambia (S7); tablas de salud (Dexie v27) solo en el dispositivo + copia, fuera de Supabase; primera lectura de 30 días y relectura de 3.

**Tareas**

- [x] **T1 (S1–S5)** — mapa del código, compatibilidad por marca y diseño aprobado por el dueño
- [x] **T2 (S1–S7)** — mockups en `Desktop/design/gymlab-wearables/` (fuera del repo)
- [x] **T3 (S1, S4)** — lectura nativa Android: plugin Kotlin, manifest, contrato y tests
- [x] **T4 (S4, S6, S7)** — dominio, puente TS, Dexie v27 y servicio de sincronización, tests
- [x] **T5 (S2, S6, S8)** — pantalla Reloj, conexión, bloque de pulso en el detalle e i18n; e2e
- [x] **T6 (S4, S7, S9)** — política in-app y web (ES/EN, 2026-12-24), Data safety, declaración de Health Connect y este PLAN (hecho; el envío/deploy es del owner, ver abajo)
- [x] **T7** — prueba en emulador con datos de Health Connect + verificación independiente (seis hallazgos corregidos; `odd/tasks/fase-161-wearables.md` L8–L9)
- [x] **T8 (S3)** — pulso en vivo por Bluetooth (0x180D): plugin propio `GymLabHeartRate`, vinculación con el buscador de Android, sin permiso de ubicación; solo con GymLab en pantalla. Verificado con un periférico BLE virtual (Bumble) en API 37; sin probar en Android 8–11 ni con un reloj real
- [x] **T9** — teléfono y reloj reales (EF18, Android 17). Pulso real por EF18 → Gadgetbridge → Health Connect → GymLab. Hallazgos: el EF18 no ofrece 0x180D (sin pulso en vivo); FitCloudPro no escribe en Health Connect en Android 14+; al vincular se elige entre todos los aparatos y se ofrecen primero los ya conectados. Detalle: `odd/tasks/fase-161-wearables.md` L15–L21
- [ ] **T10** — con el reloj del dueño: sueño, pulso en reposo y cada cuánto mide solo (tras una noche con el reloj puesto). Después desinstalar `com.gymlab.app.f161test` del teléfono

**Acciones del owner (bloquean el release)**

- [ ] Enviar en Play Console la declaración actualizada de **Data safety** y **Health Connect** (8 permisos de lectura y justificación por tipo en `docs/play/PLAY-STORE-DATA-SAFETY.md` 5.1) — **antes de publicar este build**.
- [ ] Aprobar y desplegar la **política de privacidad pública** actualizada (`docs/legal/privacidad.html`, 24/12/2026) en `https://gymlab.dev/privacidad` — **antes de publicar este build**; la versión publicada (29/10/2026) no menciona los datos del reloj.
- [ ] **Probar con un reloj real** (T7): conectar en la pantalla Reloj, conceder permisos por tipo, ver pulso, sueño, pulso en reposo y entrenos, y comprobar revocación y borrado.
- [ ] Cargar la declaración del servicio en primer plano `health` y su video (`docs/play/play-fgs-health-declaration.md`) — sigue de F135.

**Bloques antes de publicar**: declaración de Play Console actualizada, deploy de la política pública y prueba con un reloj real (T7). Re-verificar además el manifest fusionado y `dumpsys package` (T7) y revisar la política vigente de Google Play Health Connect (no verificada el 2026-12-24).

**Límites conocidos**: la app del reloj debe escribir en Health Connect (GymLab solo lee; si no comparte nada, no hay datos); Apple Watch/iOS pendiente (puente nulo, falta lector Swift); los entrenos solo del reloj no tienen bpm si el reloj no escribe `HeartRateRecord` en ese rango; la política pública y la declaración de Play siguen pendientes del owner hasta el release.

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
## Referencia

- Producto: [docs/producto.md](docs/producto.md)
- Arquitectura y verificación: [docs/arquitectura.md](docs/arquitectura.md)
- Diseño: [docs/diseno.md](docs/diseno.md)
- Datos, modelo Dexie y métricas: [docs/datos.md](docs/datos.md)
- Play Store (Data safety, FGS, firma): [docs/play/](docs/play/)
- Legal: [docs/legal/TERCEROS.md](docs/legal/TERCEROS.md) y [privacidad.html](docs/legal/privacidad.html)
- Specs y planes vigentes: [docs/specs/](docs/specs/)
- Guías operativas: [docs/guias/](docs/guias/)
- Auditoría 2026-12: [docs/auditoria-2026-12/README.md](docs/auditoria-2026-12/README.md)
- Historial archivado (no usar como referencia vigente): [docs/archivo/README.md](docs/archivo/README.md)
- Índice de documentación: [docs/README.md](docs/README.md)
