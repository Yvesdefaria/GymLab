# GymLab App — Plan de implementación

Stack: **Vite + React 18 + TypeScript + Tailwind + Dexie + Zustand + Recharts + PWA → Capacitor (Android)**

Prototipo HTML en `../GymLab/` = solo referencia de marca. No modificar.

Fuente de contenido offline: `../content/training-library/`.

> **Fases totalmente cerradas → `COMPLETED.md`** (no requieren revisión).
> **Este archivo contiene SOLO lo pendiente o por revisar.**

---

## Play Store — revisión de políticas (2026-10-19 · código cerrado 2026-10-21)

Contexto: la web ya publica la política de privacidad y los términos en `https://gymlab.dev/privacidad` y `/terminos` (repo `WebGymLab`, T9/T10). Estado de cada punto para la revisión de Play Console:

> Detalle completo, specs y evidencia por tarea: `odd/tasks/play-store-revision.md`.

- [ ] **Health apps declaration** en Play Console (App content → Health apps) — **acción del usuario**. Declarar: acceso a Health Connect, tipo «Activity / steps», lectura diaria de pasos + lectura en segundo plano para el widget; uso solo en el dispositivo, sin publicidad, sin venta; permiso revocable por el usuario.
- [ ] **Data safety** — **acción del usuario**. Respuestas listas en `docs/PLAY-STORE-DATA-SAFETY.md`:
  - `App activity → App interactions` — recogido · **opcional** (toggle `telemetry`, **OFF por defecto**) · no compartido · cifrado.
  - `App info and performance → Crash logs` (Sentry) — recogido · opcional · no compartido · cifrado.
  - `Device or other IDs` (distinct_id pseudónimo de PostHog) — recogido · opcional · no compartido · cifrado.
  - **No** se declara `Diagnostics`: PostHog tiene `capture_performance` y `capture_performance_opt_in` en `false`.
  - `Health and fitness`, `Location`, `Personal info`, `Financial info`, `Photos` — **no recogidos** (todo queda en IndexedDB; PostHog no usa autocapture y el `before_send` borra texto, valores, hrefs y atributos).
  - Ads: **No** (AdMob no instalado). IAP: **No**.
  - Sentry y PostHog son encargados del tratamiento bajo DPA; ambos tienen IP descartada. Sin `Approximate location`.
- [ ] **Titular** — no bloquea Play; sí GDPR. Requiere nombre/razón social y NIF del responsable en la política (dato del usuario, no del código).
- Términos: no son requisito de Play; no bloquean.

---

## Fase 94 — Imágenes generadas por IA (sustituir emojis y símbolos de la UI) — PENDIENTE

**Objetivo**: eliminar de la UI renderizable todos los emojis/símbolos decorativos y sustituirlos por **assets estáticos generados con IA**, coherentes con el design system GymLab, manteniendo la app 100% offline-first (sin backend, sin API keys en runtime, sin costo por llamada).

**Decisión de pipeline (aprobada)**: assets estáticos en build. Las imágenes se generan fuera de la app (herramienta/prompt de IA), se guardan en `public/`, y se bundlan con Vite. La app nunca llama a una API de imágenes en runtime.

### Inventario (evidencia recolectada 2026-09-12)

Escaneo de `src/` + `public/` con rango Unicode de emojis/símbolos (fé1f0–fé1faff, 2600–27bf, 2b00–2bff, fe0f, etc.):
- Archivos escaneados: **474** (src) — archivos con emoji: **8** — total emojis: **10**
- `src/data/**` (seeds de ejercicios, rutinas, guías, logros): **0 emojis**

| Emoji/símbolo | Dónde | Renderiza | Acción propuesta |
|---|---|---|---|
| `💪` Flexed Biceps | `src/i18n/locales/es/features.ts` L77 — `footer: 'Entrena con GymLab 💪'` | Sí — footer de la app | Sustituir por imagen/marca IA o eliminar (marca limpia) |
| `💪` Flexed Biceps | `src/i18n/locales/en/features.ts` L77 — `footer: 'Train with GymLab 💪'` | Sí — footer (EN) | Ídem |
| `✓` Check mark | `src/components/workout/WorkoutExerciseBlock.tsx` L80 | Sí — marca de serie completada | Sustituir por icono lucide (`Check`) o image asset; **decisión pendiente en brainstorm de implementación** |
| `↔` Left Right Arrow | `src/i18n/locales/es/core.ts` L185, L216; `en/core.ts` L185, L216 | Sí — título del conversor (texto, no icono) | **Mantener** — es símbolo tipográfico de texto (flecha), no emoji; no renderiza como glifo emoji |
| `↔` (comentarios) | `src/domain/calculators/converter.ts` L1, `src/lib/duration.ts` L1, `src/pages/ConversorPage.tsx` L1 | No — comentarios | No tocar |

**Re-verificación 2026-10-08:** los 3 puntos renderizables siguen presentes (líneas actualizadas en la tabla); no se agregaron emojis nuevos en `src/`.

### Contexto de la convención

- `AGENTS.md` ya exige **"Iconos: lucide-react (nunca emoji como icono)"** — esta fase ejecuta esa regla donde aún hay huecos.
- El resto de la UI usa iconos lucide (la norma); no se reemplazan iconos lucide, solo emojis/símbolos residuales.
- **No confundir**: los 431 emojis que aparecen globalmente en el repo viven en `PLAN.md`, docs de auditoría y skills (`.agents/`, `.opencode/`) — **no son UI** y **no** entran en esta fase.

### Tareas

- [ ] **94.1 — Inventario definitivo por componente** (detalle fino)
  - [ ] Verificar con grep/script el estado de los 3 puntos de emoji reales (footer es/en, check set), confirmando que no haya nuevos emojis añadidos desde este inventario.
  - [ ] Decidir caso a caso: (a) sustituir por asset IA, (b) sustituir por icono lucide, (c) mantener (símbolo tipográfico).
  - [ ] Documentar la lista final en esta sección (checkboxes).

- [ ] **94.2 — Generación de assets IA** (fuera de la app, una sola vez)
  - [ ] Definir prompt y estilo: coherente con tema GymLab (`#121214`, acento `#D9B384`/`#FDDDB4`), trazo simple, fondo transparente o SVG, para uso en icono de footer y check.
  - [ ] Generar los assets necesarios (mínimo: marca/footer + check de set), formato WebP/SVG, nombres descriptivos en `public/images/` (p. ej. `public/images/brand/footer-mark.webp`).
  - [ ] Registrar en esta sección qué herramienta/prompt se usó (reproducibilidad) y licencia de uso.

- [ ] **94.3 — Integración en la UI**
  - [ ] Footer: reemplazar `💪` en los strings i18n (`features.ts` es/en) por el componente de imagen/marca (con `alt` accesible o `aria-hidden` según sea decorativo).
  - [ ] Check de set (`WorkoutExerciseBlock.tsx`): sustituir `✓` por icono lucide `Check` (alineado con la norma del repo) o por el asset IA según decisión de 94.1.
  - [ ] i18n: si el emoji vive en strings, mover el asset fuera del texto traducible (la imagen no se traduce).
  - [ ] Accesibilidad: `alt` descriptivo para imágenes informativas; `aria-hidden` + rol decorativo si es puramente decorativo; preservar estados `aria-pressed`/`aria-live` existentes.

- [ ] **94.4 — Verificación y cierre**
  - [ ] `npx tsc --noEmit` → 0 errores.
  - [ ] `npm run build` → exit 0.
  - [ ] Escaneo de regresión: repetir el inventario de emojis y confirmar 0 emojis/símbolos residuales renderizables (salvo los decididos como tipográficos tipo `↔`).
  - [ ] Playwright (Python): smoke visual del footer y de la sesión activa (check de set) según `tests/e2e/` — sin regresiones, 0 errores de consola.
  - [ ] `CHANGELOG.md` bajo `[Unreleased] → Added/Changed`.
  - [ ] Commit sin push (`feat: imágenes IA sustituyen emojis de footer y check (F94)` o similar; separado por tarea según convención).

### Criterio de aceptación

1. **0 emojis renderizables** en la app (escaneo fuente repetible, excluyendo símbolos tipográficos acordados).
2. Accesibilidad preservada o mejorada (alt/aria correctos, touch targets intactos).
3. Peso acotado: assets pequeños (< 50 KB cada uno salvo justificación), sin afectar el bundle crítico (lazy/`preload` según criterio de 91).
4. Offline-first intacto: sin llamadas de red en runtime para imágenes; todo en `public/` bundlado.
5. CHANGELOG al día y build limpio.

### Riesgos / decisiones abiertas

- Decidir si el footer conserva alguna marca visual IA o queda texto limpio (la marca «GymLab 💪» es copy histórica — validar con el usuario si quiere mantener el gesto visual).
- Decidir el reemplazo del `✓`: probablemente lucide `Check` es lo correcto (norma del repo), y el asset IA se reserva para elementos de marca — confirmar en el brainstorm de implementación.
- Los `↔` del conversor son flechas tipográficas en strings (no iconos); mantenerlos salvo que el usuario pida pasarlos a icono lucide `ArrowLeftRight`.
- Herramienta de generación IA: elegir y fijar en 94.2 (reproducibilidad) — fuera de este repo, no requiere backend.

---

## Fase 100 — Con cuentas: telemetría + sync nube (post-cuentas)

*(Origen: 26 notas de prueba ordenadas y agrupadas en 6 clusters. La exploración de cada fase puede reestructurar estos ítems en tareas concretas; cuando una fase se cierra, marcar sus checkboxes y actualizar CHANGELOG.md.)*

**NOTA: hacerlo más adelante.** Depende de crear cuentas/backend (hoy la app es 100% local-first: Dexie/IndexedDB, PWA, Capacitor; AGENTS.md prohíbe backend en MVP — Supabase futuro sería "nueva impl del mismo interface"). Esta fase se retoma cuando exista el modelo de cuentas. **Actualización 2026-10-31:** el modelo de cuentas se diseña en la **Fase 133** (`docs/superpowers/specs/2026-10-31-cuentas-sync-design.md`); 100.2/100.3/100.4/100.6 se implementan ahí; 100.1 y 100.5 siguen después.

Notas origen: **#3, #5**

- [ ] **100.1 — Mapa de calor de uso (#3)**: telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse.
- [ ] **100.2 — Sync local ↔ nube (#5)**: al crear la cuenta real, sincronizar la base local con la nube (Supabase) manualmente o periodizado (tipo WhatsApp). **→ implementado por 133.3.**

### Qué cambia en telemetría y datos cuando exista backend (decidido 2026-10-22)

> Con cuentas, la telemetría deja de ser anónima por definición y aparecen obligaciones nuevas. Nada de esto se hace ahora; queda registrado para que la Fase 124 no se diseñe como si el backend no fuera a existir.

- [ ] **100.3 — Identidad en telemetría**: hoy `distinct_id` es un UUID anónimo en `localStorage`. Con cuentas hay que decidir si se manda el id de usuario (y entonces la política y Data safety pasan a «recogido y **vinculado a la identidad**») o si se mantiene un pseudónimo por dispositivo con `identify` separado. Cambia la redacción legal, no el SDK. **→ decidido en 133.4: `identify` con `user.id` solo con consentimiento; ver C10.**
- [ ] **100.4 — Borrado a pedido**: al eliminar la cuenta hay que borrar también la persona en PostHog y el contexto de usuario en Sentry. Sin eso, la vía de eliminación de Play queda a medias aunque la base propia esté limpia. **→ implementado en 133.2/133.4.**
- [ ] **100.5 — Warehouse de PostHog**: recién con backend tiene sentido conectar Supabase/Postgres como fuente para cruzar producto con datos de cuenta. Hoy no hay nada que conectar: los datos viven en el IndexedDB de cada teléfono.
- [ ] **100.6 — Región del backend**: elegir la región de Supabase a la par de Sentry y PostHog, que ya están en EU (Sentry `ingest.de.sentry.io`). Un backend en US obligaría a declarar transferencia internacional en la política. **→ 133.2: Supabase EU (Frankfurt).**


---

## Fases 114–117 — Deuda declarada del pulido de F66/F67 (sesión 2026-09-26)

> Al cerrar el diseño del pulido (`docs/superpowers/specs/2026-09-26-f66-f67-pulido-design.md`, commit `87a4f9c`) se declararon límites explícitos. Para que no se pierdan ni se cuelen como trabajo suelto, quedan acá como fases propias: cada una necesita su diseño (brainstorming → spec) cuando se tome. Los límites que ya estaban cubiertos quedaron anotados en su fase de origen (F88: i18n del seed; F97: recomendación de pesos).

### Fase 114 — Re-autoría del contenido de las rutinas predefinidas — COMPLETADA

**Objetivo**: subir la **calidad** del catálogo de rutinas predefinidas, no la cantidad. Contenido que cumple lo que promete, días coherentes con su nombre, sin duplicados internos, cobertura de casa en los tres niveles y rutinas del mismo combo **diferenciadas**. No se llenan los 75 combos de la matriz: se acepta el gap y se mide.

**Diseño aprobado**: `docs/superpowers/specs/2026-11-15-f114-reautoria-rutinas-design.md` (commit `bbf1984f`). **Detalle de ejecución**: `odd/tasks/f114-reautoria-rutinas.md`.

**Decisiones**

- **Opción B**: curaduría con fuente (artículos de `cambiatufisico.com`) + consolidación. Los 75 combos dejan de ser objetivo.
- **Mismo nombre o combo no implica duplicado**: se midió el solapamiento (r13/r61 0.26, r14/r62 0.17, r15/r63 0.23, r12/r66 0.29, r8/r32 0.75). Se diferencian con nombre y estructura; **no se fusiona ni se borra ninguna rutina**.
- **Casa = sin equipo de gimnasio**: peso corporal, parque (barra de dominadas), mobiliario, mancuernas, banco, bandas y carga improvisada (botellas/mochila). Sin máquinas, poleas ni barra olímpica.
- **Una sola categoría Casa** (opción A) con 4 rutinas: r10 principiante (mancuernas, 3d), r28 principiante (peso corporal/parque, 3d), r40 intermedio (mancuernas, 3d), r41 avanzado (calistenia, 4d). Las express r19/r23/r25 quedan de 1 día.
- **i18n obligatorio**: toda rutina y día en ES/EN. Se arreglan las fugas de runtime (clon de rutina, tarjeta para compartir y comparador de sesiones).
- **Criterio de calidad de 9 reglas**: veracidad, completitud, sin duplicados internos, equipamiento coherente, números sanos, fuente verificada, diferenciación, i18n y sin referencias muertas.
- **Slugs estables** e **ids de día reutilizados** para no orfanar `workouts.routineDayId`. `SEED_VERSION` se bumpea una sola vez, al cierre.

**Tareas**

- [x] **114.0 — i18n runtime**: clon traducible (`basedOnId`/`basedOnDayId`), `basedOnId` persistido, tarjeta y comparador localizados. Commit `d67693fc`.
- [x] **114.1 — Criterio y línea base**: test `seedQuality` con las 9 reglas y baseline (117 defectos), más test de cobertura i18n. Commit `593dcccd`.
- [x] **114.2 — Anexo de fuentes**: 68 rutinas → artículo/canónico/autoría + mapeo de ejercicios. Commit `01161a76`.
- [x] **114.3 — Reconstrucción desde fuente**: definición (r42–r48), deportes (r54–r60), mujer (r12–r15, r61–r69), full body (r26), cardio (r38, r39, r49–r53) y GZCLP (r33). Baseline de calidad: **0 defectos**. Commits `2f682ee9`…`7926b69a`.
- [x] **114.4 — Diferenciación**: nombres y estructura de las 19 rutinas de combos repetidos (r9, r12–r15, r40, r61–r63, r66, r69, r70). Commit `dec3e3af`.
- [x] **114.5 — Casa**: r10, r28, r40 y r41 con sustituciones ES/EN. Commit `9af53062`.
- [x] **114.6 — Cierre**: `SEED_VERSION` 24, claves EN, fences (30/75 y 70/75 medidos, sin cambios), CHANGELOG y re-siembra v23→v24 en emulador con custom preservada. Commit `89f8580d`.

### Fase 115 — Equipamiento v2: re-clasificar `otro` y ampliar la taxonomía — PENDIENTE

**Objetivo**: dejar de perder señal de equipamiento. `EQUIPMENT_OPTIONS` tiene 9 valores y ~237 ejercicios (29%, medido el 2026-09-16) están taggeados `otro` (estiramientos, movilidad, máquinas raras); fitball / pelota medicinal / rodillo no existen como valores.

**Overlap:** el pulido de F66/F67 excluyó explícitamente reclasificar `otro` y ampliar el enum (WP0 solo agregó `banco`). Consumidores a tocar: chips de `EquipmentFilter`, `filterExercises` (regla de subconjunto), i18n es/en y seed (reclasificación + `SEED_VERSION`).

- [ ] **115.1 — Medir de nuevo `otro`** y decidir los valores nuevos del enum con criterio de uso real (sin taxonomía infinita).
- [ ] **115.2 — Reclasificar los ejercicios afectados** + consumidores + migración/re-siembra.
- [ ] **115.3 — Test de cobertura** que fije que no quedan ejercicios sin clasificación real donde aplique.

### Fase 116 — Sustitución automática de ejercicios por equipamiento faltante — PENDIENTE

**Objetivo**: cuando el equipamiento declarado no cubre un grupo, hoy el generador **omite y reporta** (`coverage.omittedGroups`). Decidir e implementar si se ofrece una **sustitución** por un ejercicio equivalente disponible (mismo grupo muscular/subzona, categoría strength, equipamiento ⊆ disponible) en vez de omitir — y con qué UX (automática o sugerida en el plan).

**Overlap:** declarado fuera de alcance desde la spec original de F66/F67 y repetido en la del pulido. Toca `src/domain/routineResolution.ts` (contratos de `RoutinePlan`/cobertura) y las superficies del plan (planificador + resumen del onboarding).

- [ ] **116.1 — Decisión de producto**: automática vs sugerida; qué se reporta al usuario.
- [ ] **116.2 — Contrato de dominio + tests**: sustituto determinista, mismo grupo, sin repetir en el día.
- [ ] **116.3 — UI + e2e.**

### Fase 117 — Rediseño de flujo del planificador y onboarding (más allá de lo visual) — PENDIENTE

**Objetivo**: repensar la **estructura** del wizard del planificador y del resumen del onboarding — menos pasos, todo en una pantalla, otra secuencia de decisión — no solo su piel.

**Overlap:** el pulido de F66/F67 es **solo visual** (dirección A: cards de día, pill de duración, encabezado con músculos) y mantiene el flujo de 3 pasos. Esta fase cambia la estructura y necesita su propio diseño (con mockups en el navegador) y e2e del flujo nuevo.

**Deuda que deja F114 (recomendación del onboarding)**

F114 no toca el onboarding, pero cambia el catálogo que alimenta la recomendación. Al cerrar F114 hay que revisar:

- **Matcher**: `findPredefinedRoutine` (`src/domain/routineResolution.ts:57`) exige objetivo y nivel exactos, equipamiento ⊆ el declarado y, si no hay días exactos, la más cercana. Nunca relaja nivel ni equipamiento. `planRoutine` cae a `generateRoutinePlan` si no hay match.
- **Datos que cambian con F114**: nivel de r40 (pasa a intermedio), contenido de r28/r10/r41, equipamiento de las rutinas de casa (dejan de pedir máquinas) y nombres/descripciones. La rutina recomendada puede cambiar aunque el código del matcher no.
- **Fences**: `routineResolution.test.ts` mide 30/75 combos exactos y 70/75 relajando días. T6 los actualiza a los valores medidos después de la curaduría; no son un objetivo de autoría.
- **Clon del onboarding**: al terminar, el onboarding guarda el plan como rutina custom con `basedOnId` (`OnboardingWizard.tsx:192-211`), no como referencia viva. Los usuarios que ya lo hicieron conservan su copia; los nuevos reciben el contenido corregido. T0 hace que ese clon se traduzca.
- **Decisión pendiente para F117**: ¿la recomendación debe priorizar casa, calidad o duración? ¿Debe evitar clonar y referenciar la predefinida? ¿Qué hacemos con los clones existentes? No se decide en F114.

- [ ] **117.1 — Diseño del flujo** (brainstorming + mockups).
- [ ] **117.2 — Implementación + e2e.**
- [ ] **117.3 — Revisión de la recomendación del onboarding** (matcher, prioridad casa/calidad/duración, clon vs referencia, fences de cobertura).

---

## Fases 124 y 126 — Telemetría móvil y legal (2026-10-22)

> Origen: verificación del build publicado en `app.gymlab.dev` y del contenedor Android. Hallazgos: (1) el build de producción corre **sin** `VITE_SENTRY_DSN` ni `VITE_POSTHOG_PROJECT_KEY`, así que la telemetría está apagada y la declaración de Data safety redactada no coincide con el código; (2) `android:allowBackup="true"` sin reglas permite que Android Auto Backup suba el almacenamiento del WebView al Drive del usuario; (3) los avatares predefinidos se piden a `images.unsplash.com`, el único request a un tercero en runtime; (4) iOS es solo scaffolding de Capacitor y no implementa HealthKit, aunque la política lo menciona.

### Fase 124 — Telemetría móvil activa: Sentry + PostHog — EN CURSO (queda la verificación de red del release, reformulada)

**Objetivo**: que el APK y el build web envíen telemetría pseudónima de verdad, con el gate de consentimiento intacto y verificable por red.

**Contexto técnico (verificado en código, 2026-10-22)**

- `src/lib/telemetry.ts`: gate `producción && claves && consentimiento`. Los SDK se importan dinámicamente **dentro** del gate (`import('posthog-js')`, `import('@sentry/react')`): sin claves no se descargan.
- PostHog: `api_host: 'https://eu.i.posthog.com'`, `capture_pageview: false`, `autocapture: false`, `capture_performance: false` y `before_send` que borra `text`, `innerText`, `value`, `href`, `name`, `$el_text` y `attr__*`.
- Sentry: `tracesSampleRate: 0` y replays 0 — solo excepciones con contexto etiquetado.
- Transporte en Android: JS del WebView (origen `https://localhost`, default de `androidScheme`) → `fetch`/`XHR` de Chromium → permiso `INTERNET` → TLS a `eu.i.posthog.com` / `ingest.de.sentry.io`. **Sin SDK nativo, sin plugin Capacitor intermedio, sin servicio en background.**
- Identidad: `distinct_id` = UUID pseudónimo en `localStorage` del origen; sin GAID/AAID ni huella de dispositivo.

**Tareas**

- [ ] **Verificar la red del build release** — *reformulada 2026-11-03*: `chrome://inspect` **no aplica** (la build release no es inspeccionable por CDP, comprobado en la validación física). En el APK release instalado: activar el toggle de telemetría → **Ajustes → Datos → Backup → Exportar** (emite `data_exported`) → el evento debe aparecer en **PostHog EU (proyecto 316300)**. Apagar el toggle, repetir el gesto → sin eventos nuevos (`telemetry.ts` ya expone `close()` para Sentry).

**Trampa de verificación (2026-10-22)**: `posthog-js` descarta eventos si el user-agent parece un bot, y `HeadlessChrome` está en esa lista. Con Chrome headless se ve `config.js` y `surveys.js` pero **cero POST**, aunque todo funcione. Hay que falsear el UA (`Network.setUserAgentOverride`) antes de concluir que la telemetría está rota.

**Criterio de aceptación**: con el toggle ON hay eventos visibles en ambos paneles; con OFF no sale ningún request nuevo. Sin claves, los builds de desarrollo siguen sin descargar ningún SDK (comportamiento actual, que no debe cambiar).

### Fase 126 — Legal y Play alineados con el código — EN CURSO (faltan las declaraciones de Play y el texto de HealthKit)

**Objetivo**: que política, términos y declaraciones digan lo que el código hace, y nada más.

- [ ] **Data safety**: respuestas en `docs/PLAY-STORE-DATA-SAFETY.md` (App interactions, Crash logs, Device IDs; **sin Diagnostics**; telemetría **OFF por defecto**; Ads/IAP: no; eliminación: reset/desinstalar/email). Falta cargar en Play Console.
- [ ] **Health apps declaration**: sin cambios por estas fases (pasos + Health Connect); la declaración está en `docs/PLAY-STORE-DATA-SAFETY.md`; falta cargarla en Play Console.
- [ ] **iOS / HealthKit en la política**: el build iOS no implementa HealthKit y la política lo menciona en 4+ cadenas es/en (`privacidad.secciones.salud`, `permisos` y sus equivalentes de Términos). **Decisión 2026-11-03: ajustar el texto** — iOS no se publica — en vez de implementarlo.
- **Cuentas (Fase 133)**: no pertenece a este bloque; lo cubre **133.4** (política, Data safety y App Privacy con identidad + borrado).

**Criterio de aceptación**: una fila de Data safety por cada dato que sale del dispositivo y ninguna que declare algo que el código no hace; la política nombra los hosts externos reales (`eu.i.posthog.com`, `ingest.de.sentry.io`) y el backup del sistema está desactivado.

## Fase 129 — Monetización — PROPUESTA (2026-10-22)

**Objetivo**: definir e implementar un modelo de ingresos que no rompa el local-first ni el posicionamiento de privacidad.

**Detalle completo**: `odd/tasks/monetizacion.md` — canales evaluados uno por uno, requisitos técnicos, esfuerzo, ingreso esperado, riesgos, fiscalidad (merchant of record vs IVA propio), legal por opción, métricas y preguntas abiertas.

**Decisión pendiente del owner**: qué opción se ejecuta primero. El documento recomienda afiliados → pack digital → Pro de pago único, y **no** anuncios antes de validar pago.

- [ ] **M1 — Afiliados + apoyo** (0 infraestructura): divulgación de enlaces, 5–10 enlaces contextualizados, página de apoyo, eventos `affiliate_click` / `support_click`.
- [ ] **M2 — Pack digital con merchant of record** (Lemon Squeezy/Paddle): un programa de 12 semanas, página de venta, entrega automática, términos de venta y reembolso.
- [ ] **M3 — Pro de pago único con Play Billing**: 3–5 extras (nunca el catálogo, las calculadoras ni el registro), restauración de compras, pruebas con licencia de prueba.
- [ ] **M4 — Suscripción**: bloqueada hasta la Fase 133 (cuentas + sync); el único argumento honesto es backup/sync en la nube. Necesita fase propia de billing (entitlement, restore, compra anónima → reclamar; ver C9).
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
- [ ] **Declaraciones**: Health apps, Data safety con la telemetría activa, content rating, público objetivo.
- [ ] **Cuenta de organización** verificada (D-U-N-S si aplica): exime del closed testing con 12 testers que se exige a las cuentas personales nuevas.
- [ ] **Segunda copia del keystore fuera de KeePass** — la copia en KeePass está confirmada (2026-10-30).
- [ ] **Verificación final** en dispositivo real desde producción: instalación, onboarding, entreno completo, export de backup.
- [ ] **Cuentas (Fase 133)**: declaraciones de Play (account data, deletion) y verificación final de login/sync además de onboarding + entreno + export.

## Fase 131 — Endurecimiento de Cloudflare — CASI CERRADA (quedan MFA/DNSSEC/Bot Fight Mode)

**Objetivo**: cerrar los hallazgos del audit de la zona `gymlab.dev` (incluye `app.gymlab.dev`), la cuenta y la landing.

**Detalle, evidencia y comandos de verificación**: `odd/tasks/cloudflare-endurecimiento.md`.

**Resumen**: 2 Moderate (MFA de la cuenta, Bot Fight Mode apagado), 2 de transporte (HSTS apagado, TLS mínimo 1.0), 3 de DNS/correo (DMARC y CAA ausentes, DNSSEC deshabilitado), 2 de código web (`security.txt` y headers en la landing) y 2 que no aplican o son decisión (Turnstile sin formularios, AI Labyrinth). **Aplicados 2026-10-24:** HSTS, TLS 1.2, DMARC, CAA, `security.txt` y headers.

- [ ] **MFA** en la cuenta de Cloudflare — detrás de ese login están DNS, Workers, certificados y el dominio. **(Requiere dashboard + teléfono; sigue abierto.)**
- [ ] **DNSSEC**: activar en Cloudflare **y** cargar el DS en DonDominio (sin DS el dominio deja de resolver). **(Sigue abierto: falta el DS en DonDominio.)**
- [ ] **Decidir** Bot Fight Mode y AI Labyrinth (el primero puede desafiar scrapers y previews). **(Decisión de producto pendiente.)**

---

## Fase 133 — Cuentas + sync multi-dispositivo — PLANIFICADA, superada por la Fase 148 (2026-10-31)

> **2026-11-13 — Esta fase se parte en 147 (UUID v7), 148 (cuentas + legacy), 149 (offline) y 150 (sync).** El diseño, las decisiones base y los conflictos C1–C14 de acá **siguen vigentes** y son el punto de partida de la 148; lo que cambia es que deja de ser una sola fase. No ejecutar 133.0–133.5 tal cual.

**Objetivo**: que el usuario pueda crear una cuenta (Google, Apple o email) y ver **los mismos datos en cualquier dispositivo**, sin romper el local-first: la app sigue funcionando sin cuenta y sin red, y el servidor no es requisito para usarla.

**Origen (verbatim)**: «activa multisesion, vamos a pensar como implementar el backend y cuentas con oauth con gmail, etc, vamos a planificar».

**Diseño**: `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` (rama `cuentas-oauth`, worktree `.worktrees/cuentas-oauth`). Estado: diseño propuesto; **no se escribe código hasta cerrar los conflictos C1–C14** en la próxima sesión.

**Decisiones base**: Supabase (Postgres + Auth) región EU/Frankfurt; login Google + Apple + email link mágico; cuenta opcional con prompt después del primer entreno; sync bidireccional por outbox + cursor + LWW + tombstones; identidad global `uid` (UUID) con ids numéricos locales; referencias al catálogo por `slug`/`foodKey`; servidor con tabla genérica `sync_records` + RLS; privado por defecto; fotos, social y Watch/Wear fuera de esta fase.

### Subtareas

- [ ] **133.0 — Cerrar decisiones abiertas** (próxima sesión): resolver C1–C14 (C1–C8 son las 8 preguntas del builder check). Sin código hasta que estén cerradas.
- [ ] **133.1 — Preparación local (sin backend)**: Dexie v19; `uid`/`updatedAt` en las tablas que faltan; `exerciseSlug` en sets/ítems/notas; `visibility` default private; tablas `syncOutbox`, `syncTombstones`, `syncState`; hooks de creating/updating/deleting; tests de merge. Se puede mergear sin cambiar el comportamiento visible.
- [ ] **133.2 — Supabase + Auth**: proyecto EU; Google, Apple y email; deep links `gymlab://auth/callback`; sesión en almacenamiento seguro; UI de cuenta en Ajustes; logout; borrado de cuenta (Edge Function + limpieza local/PostHog/Sentry).
- [ ] **133.3 — Motor de sync**: RPC `sync_push`/`sync_pull`; outbox + cursor; merge LWW + unión; tombstones; estado visible y “forzar sync”; primer login con merge sin pérdida.
- [ ] **133.4 — Endurecimiento + legal**: refresh de token y `needs_reauth`; backoff; export/import con sync; identidad en telemetría (con gate de consentimiento); política/Data safety/App Privacy; prueba en emulador con deep links.
- [ ] **133.5 — Cierre**: verificación completa (build, tests, e2e de dos dispositivos, RLS, emulador), CHANGELOG, PLAN, merge `--ff-only` cuando las otras sesiones estén idle.

### Impacto en otras fases

| Ítem de PLAN.md | Qué pasa |
|---|---|
| 100.2 — Sync local ↔ nube | Implementado por 133.3 |
| 100.3 — Identidad en telemetría | Decidido en 133.4: `identify` con `user.id` solo con consentimiento; Data safety pasa a “vinculado a la identidad” (C10) |
| 100.4 — Borrado a pedido | Implementado en 133.2/133.4 (nube + local + PostHog + Sentry) |
| 100.6 — Región del backend | Implementado en 133.2: Supabase EU (Frankfurt) |
| 100.1 — Mapa de calor | Sigue después de 133; es analytics, no sync |
| 100.5 — Warehouse de PostHog | Sigue después de 133; recién tiene sentido con Postgres |
| M4 — Suscripción (Fase 129) | Desbloqueada por 133; necesita fase propia (billing, entitlement, restore, compra anónima → reclamar) |
| Fase 126 — Legal | Suma datos de cuenta vinculados y borrado in-app + URL web |
| Fase 130 — Play | Suma declaraciones de cuenta y verificación final de login/sync |
| Sección Producto — “Supabase en fase social” | Queda vieja: Supabase entra ahora para cuentas/sync; social lo reutiliza |
| Modelo Dexie (sección Producto) | Actualizado a las 29 tablas reales |
| AGENTS.md — “no auth/backend en MVP sin pedirlo” | Cumplido: esta fase lo pide explícitamente |

### Conflictos / decisiones abiertas (resolver en la próxima sesión)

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

### Fuera de alcance

Fotos de progreso, feed social, Watch/Wear OS, tiempo real, CRDT, cuenta obligatoria y billing.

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

- [ ] **135.0 — Cerrar decisiones** (próxima sesión): Plan A vs B definitivo, throttle de render, regla de reconciliación con Health Connect, alcance/texto de la notificación permanente, comportamiento si el usuario apaga el servicio.
- [ ] **135.1 — Servicio en primer plano** (`FOREGROUND_SERVICE_HEALTH`): ciclo de vida, `START_STICKY`, arranque desde Ajustes, parada explícita, sobrevivir a reinicio si quedó activo.
- [ ] **135.2 — Sensor** (`TYPE_STEP_COUNTER` + `ACTIVITY_RECOGNITION`): baseline del día, delta desde el arranque del servicio, throttle, batería.
- [ ] **135.3 — Reconciliación**: `aggregate` de Health Connect cada 15 min para no perder pasos de reloj/apps; Health Connect manda como fuente de verdad.
- [ ] **135.4 — Widget + notificación**: render throttled, estados (activo / inactivo / sin permiso), deep link a `/pasos`, copy es/en.
- [ ] **135.5 — Ajustes → Permisos**: sumar `ACTIVITY_RECOGNITION` y el estado del servicio al lugar único ya existente.
- [ ] **135.6 — Play Console**: declaración de FGS de salud y de `ACTIVITY_RECOGNITION`; actualizar Data safety.
- [ ] **135.7 — Cierre**: verificación en teléfono real (app cerrada, pantalla apagada, Doze), CHANGELOG, PLAN, commit.

### Criterios de aceptación (borrador)

- Con el servicio activo, el widget refleja un cambio de pasos en ≤60 s con la app cerrada y la pantalla apagada.
- El número del widget converge con `/pasos` (Health Connect) después de la reconciliación.
- Apagar el servicio devuelve el comportamiento best-effort de 15–30 min sin romper nada.
- Consumo: el servicio no aparece en el top de batería en 24 h.

---

## Fase 145 — Convivencia con ponytail — PLANIFICADA (2026-11-13)

**Objetivo**: fijar el contrato de precedencia entre ponytail (cómo se escribe), ODD (alcance, specs y tests) y RDD (aprobación), y verificarlo en una tarea real.

**Origen (verbatim)**: «ver la compatibilidad en el flujo de la skill ponytail en el proyecto»

**Trabajo previo ya hecho**: `ponytail 5.3.3` instalado global (`opencode plugin add @dietrichgebert/ponytail`) con sus seis skills. Análisis de compatibilidad: ~90%. El único roce estructural es la doble autoridad de review — `/ponytail-review` nunca reemplaza `gentle-ai review`.

**Doc**: `odd/tasks/fase-145-convivencia-ponytail.md`

### Tareas

- [ ] **145.1 — Verificar la instalación**: `opencode plugin list` debe mostrar `ponytail 5.3.3`, y las seis skills (`ponytail`, `-review`, `-audit`, `-debt`, `-gain`, `-help`) deben estar disponibles.
- [ ] **145.2 — Escribir el contrato de precedencia** en el `AGENTS.md` del proyecto: ponytail gobierna la autoría, ODD el alcance/los `S#`/la política test-first, RDD la aprobación. `/ponytail-review` y `/ponytail-audit` son consejo, nunca reemplazo de `gentle-ai review`.
- [ ] **145.3 — Verificación en una tarea real**: ejecutar un cambio chico con las dos reglas activas y registrar si ponytail recortó un `S#`, si salteó el RED de ODD o si generó ruido.

---

## Fase 146 — Movida al repo web (2026-11-14)

Las calculadoras en la web no son de este dominio. La fase vive en `WebGymLab/PLAN.md` → **T18**: copia de las funciones puras, `calculators.vectors.json` y test de paridad en su CI. Este repo solo mantiene puras las fórmulas de `src/domain/calculators/`.

---

## Fase 147 — UUID v7 para los identificadores de sincronización — CERRADA (2026-11-14) — validación en teléfono pendiente

**Objetivo**: `uid` y `accountId` con UUID v7 antes de que cuentas construya identidad encima.

**Origen (verbatim)**: «actualiza a uuid v7 en un fase para otra sesion» · «no es necesario sql entonces, uuid de cuenta»

**Decisiones**: ULID descartado (no entra en columna `uuid` nativa de Postgres); el `id` numérico local **no** se sincroniza; `deviceId` separado de `accountId`; sin SQLite, sigue IndexedDB/Dexie; migración v20→v21 idempotente.

**Doc**: `odd/tasks/fase-147-uuid-v7.md`

### Tareas

- [x] **147.1 — RED de orden temporal**: 3 de 4 tests fallaron con v4; GREEN 9/9 en `tests/unit/data/uid.test.ts`.
- [x] **147.2 — Cambiar la generación** de `uid`: `newUid()` v7 con contador de 12 bits. Un solo punto (`syncHooks.ts:12`); F144.7 ya había consolidado los siete.
- [x] **147.3 — Migración v20 → v21**: `backfillUidV7` reasigna los v4 y rellena los ausentes; upgrade real con `fake-indexeddb` + idempotencia probada.
- [x] **147.4 — Aislar el `id` numérico**: verificado que no existe serializador de sync, `id` sigue PK y `deviceId` aún no existe (F148).
- [x] **147.5 — Documentar la dependencia**: sin dependencia nueva; suite 256 / 2335 passed + 1 skipped; build 0.

---

## Fase 148 — Cuentas y migración de usuarios legacy — EN CURSO (2026-11-14): T1 hecha, T2 pendiente

**Objetivo**: cuentas reales y migración de los usuarios existentes **sin perder un solo dato**, con ventana de tres meses y solo-lectura al final.

**Origen (verbatim)**: «añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon»

**Decisiones**: instalaciones nuevas exigen cuenta desde el primer arranque; la cohorte legacy conserva el modo anónimo **solo** durante la ventana; migración aditiva con backup previo y export siempre disponible; adopción automática si la cuenta está vacía, elección explícita si ya tiene datos; al día 91 solo-lectura con mensaje que explica el motivo; auditoría de las 29 tablas y cierre de C1–C14 **antes** de escribir código.

**Depende de**: 147. **Supersede**: Fase 133.

**Doc**: `odd/tasks/fase-148-cuentas-y-migracion-legacy.md`

### Tareas

- [x] **148.1 — Auditoría de las 29 tablas**: hecha (2026-11-14); toda fila admite uid v7, las FKs sobreviven al upgrade pero no a un merge, y hay 3 mecanismos de huérfanos + 3 de duplicados. Detalle en `odd/tasks/fase-148-0-auditoria-tablas.md`.
- [ ] **148.2 — Cerrar C1–C14** contra `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` y registrar cada decisión.
- [ ] **148.3 — Detección legacy/nueva**: base con filas = legacy (conserva el modo anónimo durante la ventana); base vacía = instalación nueva (cuenta obligatoria desde el primer arranque).
- [ ] **148.4 — Auth**: Supabase EU, Google/Apple/magic-link, sesión persistida en almacenamiento seguro.
- [ ] **148.5 — Migración sin pérdida**: backup previo exportable, export siempre disponible y migración aditiva a **v22** (la v21 es de F147).
- [ ] **148.6 — Adopción**: cuenta vacía → adopción automática; cuenta con datos → elegir entre fusionar por `uid` o conservar lo local como copia exportada.
- [ ] **148.7 — Ventana y cierre**: tres meses con recordatorios; al día 91, solo-lectura con un mensaje que explique el motivo y la salida. El prompt nunca aparece en medio de un entrenamiento.

---

## Fase 149 — Modo sin conexión estilo Steam — PLANIFICADA (2026-11-13)

**Objetivo**: app completa sin red después de un login online, con revalidación diferida y cola de salida que se vacía sola.

**Decisiones**: login online una vez; revalidación cada 30 días con aviso a los 7; escritura offline limitada a entrenos terminados (append-only, sin editar rutinas); outbox con `pending`/`sent`/`failed`; refresh token en almacenamiento seguro (Keychain/Keystore).

**Depende de**: 148. **Doc**: `odd/tasks/fase-149-offline-real.md`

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

**Depende de**: 147, 149. **Doc**: `odd/tasks/fase-150-sync-multidispositivo.md`

### Tareas

- [ ] **150.1 — Contrato de escritura**: `updated_at` lo asigna el servidor; `client_updated_at` queda local y solo informa.
- [ ] **150.2 — Tombstones**: borrados que se propagan como marca, con test de no-resurrección.
- [ ] **150.3 — Push/pull con cursor**: subida de la outbox y bajada desde el último cursor, idempotente por `uid`.
- [ ] **150.4 — Colisiones**: resolución por `uid`; solo ante colisión real se ofrece el flujo de elección de 148.6.
- [ ] **150.5 — Prueba de dos dispositivos**: ambos offline, ambos escriben, ambos reconectan, ambas bases idénticas.

---

## Mejoras identificadas (sin fase asignada)

- **Follow-up iOS — Abrir ajustes del sistema:** el botón se oculta en iOS; falta el plugin Swift y la verificación en Xcode/Mac (no se puede compilar en este equipo).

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

Datos: **local-first (Dexie)**. Repositorios desacoplados → Supabase entra en la **Fase 133** (cuentas + sync); la fase social lo reutiliza.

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
progressPhotos, workoutTemplates, periodizationPlans
```

- **29 tablas**. El sync de la Fase 133 cubre las tablas de usuario + `meta`; no viajan catálogo, `prs`, `exerciseAlias`, social ni `progressPhotos`.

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
| Types | `npx tsc --noEmit` |
| Streak/calendario | fechas locales correctas |
| Media | offline en public/exercises |
| Mobile | 375×812 |

---

## Skills

`.opencode/skills/`: frontend-design, ui-ux-pro-max, site-architecture, software-architecture, accessibility, seo, webapp-testing.

Skills remota (*installed on demand*): **`mobile-app-ui-design`** (https://github.com/ceorkm/mobile-app-ui-design) — metodología de UI/UX móvil (paleta 60/30/10, grid 8-pt, sombras tintadas, Peak-End, Trojano Horse/Vanity Mirror/Comfort Trap). Referenciada desde la Fase 31.


