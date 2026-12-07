# GymLab App — Plan de implementación

Stack: **Vite + React 18 + TypeScript + Tailwind + Dexie + Zustand + Recharts + PWA → Capacitor (Android)**

Prototipo HTML en `../GymLab/` = solo referencia de marca. No modificar.

Fuente de contenido offline: `../content/training-library/`.

> **Fases totalmente cerradas → `COMPLETED.md`** (no requieren revisión).
> **Este archivo contiene SOLO lo pendiente o por revisar.**

---

## Fase 158 — Logros repetibles por ciclo — COMPLETA (2026-12-07)

**Objetivo**: que un set acotado de logros de constancia se pueda ganar más de una vez, una vez por ciclo/período, con claims durables y progreso del ciclo actual; sin perder desbloqueos, contadores ni chapas existentes, y con un contrato portable a un futuro backend.

**Documentos de la fase**
- Spec aprobada: `docs/superpowers/specs/2026-12-06-logros-repetibles-por-ciclo-design.md`
- Plan de implementación: `docs/superpowers/plans/2026-12-06-logros-repetibles.md`
- Doc ODD, evidencia y follow-ups: `odd/tasks/logros-repetibles.md`
- Rama: `feat/logros-repetibles`

**Decisiones cerradas**
- El estado pasa a ser un registro de **claims** con clave natural determinista (`achievementId:cycleKey`); un ciclo no se cobra dos veces.
- El claim es **durable**: borrar/editar la actividad de origen no lo revoca. Reset de fábrica lo limpia; replace-import restaura el estado del backup.
- Los usuarios existentes reciben claims legacy que preservan `max(1, ×N)` y sus variantes; los ciclos nuevos cuentan desde la activación (sin premios retroactivos).
- Piloto: `volumen-semanal`, `diez-mil-dia`, `doscientos-mil-mes`, `consistencia-4s`, `nutricion-semana`.
- Fuera de alcance: `guias-completas` (sin señal de completado), `racha-4` (umbral dependiente del plan activo) y `entreno-5-dias` (premia días consecutivos); niveles/prestige quedan para otra fase.
- `SYNC_TABLES` solo instala hooks locales de `uid`/`updatedAt`: **no** implementa sync remoto. El backend sigue siendo trabajo futuro.

**Estado por tarea**
- [x] **T0 — Diseño, builder-check y plan** (commit `1a62bbd0`): spec revisada, builder-check sin preguntas bloqueantes y plan bite-sized.
- [x] **T1 — Dominio puro de claims** (commit `5660882d`): `src/domain/achievementClaims.ts`, `src/domain/achievementCycleStats.ts` y 18 tests. Suite completa 292 archivos / 2.544 passed + 1 skipped; `npm run build` exit 0. Review `review-54fb5c536de3b1c2` aprobado tras 1 corrección acotada (racha semanal a mitad de semana) y acknowledged.
- [x] **T2 — Tabla Dexie + repositorio idempotente** (commit `bb3e3368`): `achievementClaims` v22 con `&claimKey`, `AchievementClaimRow`, `AchievementClaimRepository`/`ClaimInsertResult` y `achievementClaimRepo` con `claimIfAbsent` atómico; incluida en `ALL_TABLES`. 39 tests dirigidos y suite completa 293 / 2.553 passed + 1 skipped; build exit 0. El review nativo quedó bloqueado por el defecto de transporte de Gentle AI #6368 (comentario de ocurrencia publicado); los 2 hallazgos del reviewer se corrigieron antes del commit (backup + lote mixto/lista vacía).
- [x] **T3 — Bootstrap legacy + activación** (commit `963cda49`): `domain/achievementKeys.ts`, `data/achievementClaimsBootstrap.ts` con `legacyClaimsFromState` + `ensureAchievementClaimsBootstrapped`; repetibles preservan `legacy:1..N`, hitos únicos usan `once`, counts inválidos caen a 1 y se clampean a 100; activación escrita antes de los claims y reutilizada en reintentos. 18 tests dirigidos; suite **294 / 2.571 passed + 1 skipped**; build exit 0. Verificación independiente sin blockers (el review nativo sigue bloqueado por #6368).
- [x] **T4 — Backup, restore y reset** (commit `467c3a38`): `achievementClaims` fuera del loop genérico; replace de backup nuevo restaura sus filas (uid incluido) y merge une por `claimKey` con `claimIfAbsent` (sin copiar id/uid ajenos, sin `ConstraintError`); replace de backup viejo limpia claims, borra la activación y reconstruye legacy desde el meta importado; merge de backup viejo reconstruye y conserva la activación existente. Bootstrap endurecido contra meta corrupto. 41 tests dirigidos; suite **295 / 2.579 passed + 1 skipped**; build exit 0. Verificación independiente sin blockers (review nativo bloqueado por #6368).
- [x] **T5 — Provider y evaluación**: el read model (`savedIds`, `counts`, `collectibles`) sale de los claims vía `domain/achievementClaimReadModel.ts`; el provider corre el bootstrap una vez y expone `claims`/`activationLocalDate`/`cycleProgress`. El hook debounceado inserta solo candidatos faltantes con `claimIfAbsent` y anuncia solo los insertados (las repeticiones se celebran). Se borró el camino viejo (`achievementReconcile`, `persistAchievementPatch`, `nextAchievementCounts`, `ACHIEVEMENT_SNAPSHOT_KEY`): −453 líneas netas. Cierra `T3.f2`, `T3.f3` y `T1.f2`. Suite **295 / 2.557 passed + 1 skipped**; build exit 0; verificación independiente con 1 blocker corregido (delta de chapas en la adopción legacy).
- [ ] **T6 — UI y copy**: `/logros` muestra progreso del ciclo actual y el intervalo de repetición; conserva medallas, accesibilidad, tour y paridad es/en.
- [x] **T6 — UI y copy**: `AchievementTile` acepta `cycle` y muestra el progreso del ciclo actual con su etiqueta; el detalle muestra el ciclo, sus números y el intervalo de repetición (período o bloque de racha) manteniendo el `×N`, la accesibilidad y los anclas del tour. Claves nuevas es/en. 7 tests dirigidos con RED observado; suite **295 / 2.561 passed + 1 skipped**; build exit 0.
- [x] **T7 — E2E y cierre**: e2e `test_f158_claims.py` (claims durables, repeticiones ×2 y galería) **ALL OK**; se eliminó `test_f112_reconcile.py` (asumía re-bloqueo); `test_f98_delete.py` reparado (modal tardío + e1RM derivado) y verde. Suite **295 / 2.561 passed + 1 skipped**; build exit 0. **Verificado en RMX5085 físico con datos reales**: 16 logros legacy → 16 claims sin perder ×N, sin flood de modales, `/logros` con ciclo e intervalo, rutas multi-segmento OK, 0 pageerror. **Fase 158 completa.**

**Follow-ups abiertos del review de T1** (no bloquean T1; cerrar antes o durante T5/T6)
- `T1.f1` decidir si un run que empezó antes de la activación se recorta por bloque o se descarta entero.
- `T1.f2` alinear `currentCycleProgress` con `firstEligibleStart` (hoy puede mostrar progreso no cobrable).
- `T1.f3` alinear `stepsByDay` con el contrato una-fila-por-día/last-wins y probar 5.000+5.000.
- `T1.f4` casos sub-target (9.999 kg / 9.999 pasos / 199.999 pasos) sin claim.
- `T1.f5` exclusión de la semana/mes de activación con datos que cumplan la meta.
- `T1.f6` decidir qué muestra un múltiplo exacto de bloque (0 o bloque completo) y fijarlo con tests.
- `T1.f7` afirmar el set completo de candidatos (diario + mensual), no solo `toContain`.
- `T1.f8` bordes de calendario: diciembre→enero, mes de 31 días, febrero común/bisiesto.
- `T1.f9` entradas vacías: mapas/runs vacíos y longitud actual 0.
- `T1.f10` test de regresión de `currentCycleProgress` para la racha semanal a mitad de semana (pedido por el validador).

**Follow-ups abiertos de T3** (no bloquean T3; cerrar en T5)
- `T3.f1` mover el tipo `MetaRepository` a un módulo neutral cuando llegue el adapter de backend; hoy es type-only desde Dexie.
- `T3.f2` T5 debe congelar `achievementCounts` y usar claims como fuente de verdad; el bootstrap asume counts congelados.
- `T3.f3` cablear `ensureAchievementClaimsBootstrapped` en `AchievementsDataProvider` antes de evaluar.
- `T3.f4` el bootstrap no tiene caller de producción hasta T5.

**Notas operativas**
- El review nativo pide una declaración explícita de untracked cuando el repo tiene archivos no versionados: usar `--untracked-scope=select --intended-untracked=<ruta repo-relative> --expected-untracked-inventory=<hash>`.
- El review es informativo: no autoriza push, PR ni release. La entrega sigue siendo decisión del usuario.
- La suite completa y el build son la evidencia obligatoria antes de cada commit de tarea; el build es el typecheck real (`tsc -b`).

**Próximo paso**: F158 cerrada (T0–T7). Pendiente opcional: archivar la fase en `COMPLETED.md` y cerrar los follow-ups de T1 (`T1.f1`, `f3`–`f10`) si se retoma el pulido del dominio.

**Handoff para retomar (2026-12-07)**

- Rama: `feat/logros-repetibles`. Los untracked de la raíz (`.claude/`, `.config/`, `reports/`, etc.) son preexistentes y ajenos a esta fase.
- Últimos commits: `0d0760e3` (T5), `467c3a38` (T4), `963cda49` (T3), `4217609d` (docs T3), `bb3e3368` (T2), `3901164a` (docs T2), `5660882d` (T1), `baf4fbcc` (docs T1), `1a62bbd0` (plan), `9cfe8190` (spec).
- Evidencia vigente: suite **295 archivos / 2.557 passed + 1 skipped**; `npm run build` exit 0.
- Espejo en Engram: `odd/logros-repetibles/tasks` (doc completo) y `odd/logros-repetibles/progress` (hitos).

**T4 — cerrado (riesgo alto, backups/restore)**
- Decisión de producto (usuario, 2026-12-07): merge-import de un backup viejo **reconstruye** los legacy claims desde su meta y los une por `claimKey`.
- `src/data/backup.ts` saca `achievementClaims` del loop genérico; merge va por `claimIfAbsent` (une por clave natural y descarta filas sin clave); replace de backup viejo limpia, borra `achievementClaimsActivatedAt` y rearma legacy.
- Tests: `tests/unit/data/backupClaims.test.ts` (Dexie real) + mock actualizado en `backup.test.ts`; `src/data/factoryReset.ts` no cambia.

**T5 — cerrado**
- `src/domain/achievementClaimReadModel.ts` (nuevo) deriva ids/counts/chapas; el provider lee `achievementClaimRepo.getAll()` y corre el bootstrap una vez (gate `ready`); expone `cycleProgress` (`cycleProgressForAll`).
- `useAchievements` evalúa candidatos tras 600 ms y persiste con `claimIfAbsent`; anuncia solo insertados; sin escrituras a meta de logros.
- Borrados: `achievementReconcile.ts` (+ test), `useAchievementsPersistence.test.ts`, `nextAchievementCounts`, `ACHIEVEMENT_SNAPSHOT_KEY`.
- Comandos: `npx vitest run tests/unit/hooks/useAchievementsWiring.test.tsx tests/unit/domain/achievementClaimReadModel.test.ts`, `npm test`, `npm run build`.

**T6 — cerrado**
- `AchievementTile` recibe `cycle?: CycleProgress` y pinta el ciclo actual (label `Hoy`/`Esta semana`/`Este mes`) en lugar del máximo histórico; `AchievementsPage`/`AchievementsRoute`/`useAchievementProgress` lo cablearon. El detalle muestra el ciclo y el intervalo desde `REPEAT_POLICIES`.
- Claves nuevas: `achievements.cycle.*`, `achievements.cycleUnit.*`, `achievements.detail.repeatPeriod|repeatRunWeeks|repeatRunDays` (es/en).
- Comando: `npx vitest run tests/unit/components/achievementTile.test.tsx`.

**T7 — notas**
- e2e: ganar → reload sin duplicado → ciclo nuevo suma; suite/build; actualizar CHANGELOG/PLAN/ODD.

**Defecto de Gentle AI**
- El review nativo de OpenCode sigue bloqueado por #6368 (misma versión 5.1.0): `reviewer_result_not_admissible` y luego `lens_already_in_progress`. Ocurrencia publicada: https://github.com/Gentleman-Programming/gentle-ai/issues/6368#issuecomment-7466871461.
- No agregar otra ocurrencia por cada tarea. Seguir con verificación independiente (`gentle-ai-verify`) y documentar el resultado; el review es informativo y no autoriza entrega.

**Comandos de reanudación**

```bash
cd gymlab-app
git switch feat/logros-repetibles
git status --short
npx vitest run tests/unit/data/backupClaims.test.ts tests/unit/data/backup.test.ts tests/unit/data/achievementClaimsBootstrap.test.ts
npm test
npm run build
```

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

## Fase 100 — Con cuentas: telemetría + sync nube (post-cuentas)

*(Origen: 26 notas de prueba ordenadas y agrupadas en 6 clusters. La exploración de cada fase puede reestructurar estos ítems en tareas concretas; cuando una fase se cierra, marcar sus checkboxes y actualizar CHANGELOG.md.)*

**NOTA: hacerlo más adelante.** Depende de completar el modelo de cuentas y sync dividido entre F147–F150 (hoy la app es local-first: Dexie/IndexedDB, PWA, Capacitor). F133 conserva el diseño histórico, pero no es una fase ejecutable; no marcar trabajo de F147–F150 como hecho por referencia a F133.

Notas origen: **#3, #5**

- [ ] **100.1 — Mapa de calor de uso (#3)**: telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse.
- [ ] **100.2 — Sync local ↔ nube (#5)**: al crear la cuenta real, sincronizar los datos de usuario con Supabase manualmente o por periodo. Depende de Auth en F148 y se implementa/prueba en F150; no marcar como entregado hasta el test de dos dispositivos.

### Qué cambia en telemetría y datos cuando exista backend (decidido 2026-10-22)

> Con cuentas, la telemetría deja de ser anónima por definición y aparecen obligaciones nuevas. Nada de esto se hace ahora; queda registrado para que la Fase 124 no se diseñe como si el backend no fuera a existir.

- [ ] **100.3 — Identidad en telemetría**: resolver C10 en F148.2 antes de decidir si `distinct_id` se vincula a `user.id` o permanece pseudónimo por dispositivo. Implementar solo la decisión aprobada, mantener el gate de consentimiento y actualizar política/Data safety en F126.
- [ ] **100.4 — Borrado a pedido**: implementar el borrado local/remoto de cuenta en F148.8 y la propagación de tombstones en F150.2; verificar además borrado de persona/contexto en PostHog/Sentry. No marcarlo hecho hasta comprobar que datos borrados no reaparecen tras sync.
- [ ] **100.5 — Warehouse de PostHog**: recién con backend tiene sentido conectar Supabase/Postgres como fuente para cruzar producto con datos de cuenta. Hoy no hay nada que conectar: los datos viven en el IndexedDB de cada teléfono.
- [ ] **100.6 — Región del backend**: la decisión de diseño es Supabase EU (Frankfurt); crear/verificar el proyecto en F148.4 y comprobar que la app usa esa región antes de actualizar la política. No declarar la región como implementada hasta tener evidencia del proyecto activo.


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

> Origen: verificación del build publicado en `app.gymlab.dev` y del contenedor Android. Hallazgos: (1) el build de producción corre **sin** `VITE_SENTRY_DSN` ni `VITE_POSTHOG_PROJECT_KEY`, así que la telemetría está apagada y la declaración de Data safety redactada no coincide con el código; (2) `android:allowBackup="true"` sin reglas permite que Android Auto Backup suba el almacenamiento del WebView al Drive del usuario; (3) los avatares predefinidos se piden a `images.unsplash.com`, el único request a un tercero en runtime; (4) iOS es solo scaffolding de Capacitor y no implementa HealthKit, aunque la política lo menciona.

### Fase 124 — Telemetría móvil activa: Sentry + PostHog — EN CURSO (red verificada 2026-12-06; queda el transporte de Sentry)

**Objetivo**: que el APK y el build web envíen telemetría pseudónima de verdad, con el gate de consentimiento intacto y verificable por red.

**Contexto técnico (verificado en código, 2026-10-22)**

- `src/lib/telemetry.ts`: gate `producción && claves && consentimiento`. Los SDK se importan dinámicamente **dentro** del gate (`import('posthog-js')`, `import('@sentry/react')`): sin claves no se descargan.
- PostHog: `api_host: 'https://eu.i.posthog.com'`, `capture_pageview: false`, `autocapture: false`, `capture_performance: false` y `before_send` que borra `text`, `innerText`, `value`, `href`, `name`, `$el_text` y `attr__*`.
- Sentry: `tracesSampleRate: 0` y replays 0 — solo excepciones con contexto etiquetado.
- Transporte en Android: JS del WebView (origen `https://localhost`, default de `androidScheme`) → `fetch`/`XHR` de Chromium → permiso `INTERNET` → TLS a `eu.i.posthog.com` / `ingest.de.sentry.io`. **Sin SDK nativo, sin plugin Capacitor intermedio, sin servicio en background.**
- Identidad: `distinct_id` = UUID pseudónimo en `localStorage` del origen; sin GAID/AAID ni huella de dispositivo.

**Tareas**

- [x] **Verificar la red del build release** — *reformulada 2026-11-03*: `chrome://inspect` **no aplica** (la build release no es inspeccionable por CDP, comprobado en la validación física). En el APK release instalado: activar el toggle de telemetría → **Ajustes → Datos → Backup → Exportar** (emite `data_exported`) → el evento debe aparecer en **PostHog EU (proyecto 316300)**. Apagar el toggle, repetir el gesto → sin eventos nuevos (`telemetry.ts` ya expone `close()` para Sentry). **Hecho (2026-12-06)**: RMX5085 (Android 16/API 36), release firmado instalado con `adb install -r`; la telemetría ya estaba **ON** en el teléfono. Con el toggle ON, Exportar produjo **`data_exported` en PostHog EU proyecto 316300** (`2026-12-06T13:06:56Z`, `distinct_id` pseudónimo `01a1a2b0-…` UUID v7, `api_host eu.i.posthog.com`). Con el toggle **OFF**, el export terminó OK y el proyecto **no recibió ningún evento** desde `13:07:59Z`. El flag se restauró a **ON** (estado previo del dispositivo). Nota de método: el selector de compartir de este OEM rechaza al descartarse con BACK, así que el export se completó eligiendo **Quick Share** como destino y saliendo sin enviar el archivo; la inspección del DOM usó un release temporal con `webContentsDebuggingEnabled` (revertido y reinstalado el release limpio). **Pendiente de la fase**: el transporte de Sentry sigue sin verificarse aquí (requiere su dashboard; el guion de la spec lo trata aparte).

**Trampa de verificación (2026-10-22)**: `posthog-js` descarta eventos si el user-agent parece un bot, y `HeadlessChrome` está en esa lista. Con Chrome headless se ve `config.js` y `surveys.js` pero **cero POST**, aunque todo funcione. Hay que falsear el UA (`Network.setUserAgentOverride`) antes de concluir que la telemetría está rota.

**Criterio de aceptación**: con el toggle ON y claves válidas, Exportar produce `data_exported` visible en PostHog EU. Con OFF no se envía ese evento ni sale una captura nueva de PostHog. Sentry no recibe eventos de éxito; su transporte se verifica aparte con una excepción sintética sin datos personales y con el gate correspondiente. Sin claves, los builds de desarrollo no descargan ningún SDK.

### Fase 126 — Legal y Play alineados con el código — EN CURSO (faltan las declaraciones de Play y el texto de HealthKit)

**Objetivo**: que política, términos y declaraciones digan lo que el código hace, y nada más.

- [ ] **Data safety**: respuestas en `docs/PLAY-STORE-DATA-SAFETY.md` (App interactions, Crash logs, Device IDs; **sin Diagnostics**; telemetría **OFF por defecto**; Ads/IAP: no; eliminación: reset/desinstalar/email). Falta cargar en Play Console.
- [ ] **Health apps declaration**: sin cambios por estas fases (pasos + Health Connect); la declaración está en `docs/PLAY-STORE-DATA-SAFETY.md`; falta cargarla en Play Console.
- [ ] **iOS / HealthKit en la política**: el build iOS no implementa HealthKit y la política lo menciona en 4+ cadenas es/en (`privacidad.secciones.salud`, `permisos` y sus equivalentes de Términos). **Decisión 2026-11-03: ajustar el texto** — iOS no se publica — en vez de implementarlo.
- **Cuentas (Fases 148–150)**: actualizar política, Data safety y App Privacy solo después de resolver C10 y el contrato de borrado. F148.8 cubre la baja de cuenta y F150.2 la propagación de borrados; no usar F133 como fase ejecutable.

**Criterio de aceptación**: una fila de Data safety por cada dato que sale del dispositivo y ninguna que declare algo que el código no hace; la política nombra los hosts externos reales (`eu.i.posthog.com`, `ingest.de.sentry.io`) y el backup del sistema está desactivado.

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
- [ ] **Declaraciones**: Health apps, Data safety con la telemetría activa, content rating, público objetivo.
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
- [ ] **Decidir** Bot Fight Mode y AI Labyrinth (el primero puede desafiar scrapers y previews). **(Decisión de producto pendiente.)**

**Límite de ejecución**: MFA, DNSSEC y Bot Fight Mode son acciones del owner en Cloudflare/DonDominio. No acceder ni modificar esas cuentas sin autorización explícita para el dominio, la operación y la sesión/credencial; registrar evidencia y comprobar resolución/TLS después del cambio.

---

## Fase 133 — Cuentas + sync multi-dispositivo — REFERENCIA HISTÓRICA (reemplazada por F147–F150)

> **2026-11-13 — Esta fase se parte en 147 (UUID v7), 148 (cuentas + legacy), 149 (offline) y 150 (sync).** El diseño y C1–C14 se conservan como referencia para F148. No ejecutar ni marcar los ítems 133.0–133.5; el tracking vigente está en F147–F150.

**Objetivo**: que el usuario pueda crear una cuenta (Google, Apple o email) y ver **los mismos datos en cualquier dispositivo**, sin romper el local-first: la app sigue funcionando sin cuenta y sin red, y el servidor no es requisito para usarla.

**Origen (verbatim)**: «activa multisesion, vamos a pensar como implementar el backend y cuentas con oauth con gmail, etc, vamos a planificar».

**Diseño de referencia**: `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` (rama histórica `cuentas-oauth`, worktree `.worktrees/cuentas-oauth`). Las decisiones pendientes C1–C14 se cierran en F148.2; la implementación se divide entre F147–F150.

**Decisiones base**: Supabase (Postgres + Auth) región EU/Frankfurt; login Google + Apple + email link mágico; cuenta opcional con prompt después del primer entreno; sync bidireccional por outbox + cursor + LWW + tombstones; identidad global `uid` (UUID) con ids numéricos locales; referencias al catálogo por `slug`/`foodKey`; servidor con tabla genérica `sync_records` + RLS; privado por defecto; fotos, social y Watch/Wear fuera de esta fase.

### Desglose histórico (referencia, no ejecutable)

- **133.0 — Decisiones abiertas** → F148.2 (C1–C14).
- **133.1 — Preparación local** → F147 (UUID v7) y F148.5 (migración).
- **133.2 — Supabase + Auth** → F148.4; borrado de cuenta → F148.8.
- **133.3 — Motor de sync** → F150; modo offline → F149.
- **133.4 — Endurecimiento + legal** → F148.2/F148.4 y F126.
- **133.5 — Cierre** → F150.5 para sync multi-dispositivo y F156.5 para el smoke de release.

### Impacto en otras fases

| Ítem de PLAN.md | Qué pasa |
|---|---|
| 100.2 — Sync local ↔ nube | F150; requiere cuenta de F148 |
| 100.3 — Identidad en telemetría | Decidir C10 en F148.2; implementar con consentimiento y actualizar F126 |
| 100.4 — Borrado a pedido | F148.8 (cuenta/local/telemetría) + F150.2 (tombstones) |
| 100.6 — Región del backend | F148.4, después de cerrar decisiones de F148.2 |
| 100.1 — Mapa de calor | Sigue pendiente; es analítica de uso y requiere definir población opt-in |
| 100.5 — Warehouse de PostHog | Posponer hasta que el backend de F148–F150 exista y haya una pregunta de producto concreta |
| M4 — Suscripción (Fase 129) | Depende de F148/F150; necesita fase propia (billing, entitlement, restore, compra anónima → reclamar) |
| Fase 126 — Legal | Actualizar datos de cuenta/borrado después de decisiones y tareas de F148.2/F148.8 |
| Fase 130 — Play | Declaraciones y verificación de login/sync dependen de F148–F150 y del contenido del release |
| Sección Producto — “Supabase en fase social” | Actualizada: Supabase entra para cuentas/sync en F148–F150; social puede reutilizarlo después |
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

**Doc**: `odd/tasks/fase-145-convivencia-ponytail.md`

### Tareas

- [x] **145.1 — Verificar la instalación existente**: `opencode plugin list` debe mostrar `ponytail 5.3.3`, y las seis skills (`ponytail`, `-review`, `-audit`, `-debt`, `-gain`, `-help`) deben cargar. Registrar el comando y el resultado; si ya están disponibles, cerrar la tarea sin reinstalar ni actualizar versiones. **Hecho (2026-12-05)**: `opencode plugin list` → `ponytail 5.3.3 @dietrichgebert/ponytail`; el modo ponytail está activo en la sesión. Sin reinstalar.
- [ ] **145.2 — Escribir el contrato de precedencia** en el `AGENTS.md` del proyecto: ponytail gobierna la autoría, ODD el alcance/los `S#`/la política test-first, RDD la aprobación. `/ponytail-review` y `/ponytail-audit` son consejo, nunca reemplazo de `gentle-ai review`.
- [ ] **145.3 — Verificación en una tarea real**: ejecutar un cambio chico con las dos reglas activas y registrar si ponytail recortó un `S#`, si salteó el RED de ODD o si generó ruido.

---

## Fase 146 — Movida al repo web (2026-11-14)

Las calculadoras en la web no son de este dominio. La fase vive en `WebGymLab/PLAN.md` → **T18**: copia de las funciones puras, `calculators.vectors.json` y test de paridad en su CI. Este repo solo mantiene puras las fórmulas de `src/domain/calculators/`. Para cerrar F146, registrar el repo/commit de WebGymLab y el resultado del test de paridad en su CI; esta tarea no se cierra solo por cambiar el plan local.

---

## Fase 148 — Cuentas y migración de usuarios legacy — EN CURSO (2026-11-14): T1 hecha, T2 pendiente

**Objetivo**: cuentas reales y migración de los usuarios existentes **sin perder un solo dato**, con ventana de tres meses y solo-lectura al final.

**Origen (verbatim)**: «añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon»

**Decisiones base**: las versiones anteriores a F148 permiten uso anónimo; en el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque y la cohorte legacy conserva el modo anónimo **solo** durante tres meses. Migración aditiva con backup previo/export disponible; adopción automática si la cuenta está vacía y elección explícita si ya tiene datos; al día 91 solo-lectura con explicación. Auditar las 29 tablas y cerrar C1–C14 antes de escribir código.

**Rollout confirmado por el usuario (C15)**: desde el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque; la cohorte legacy conserva el uso anónimo durante tres meses desde el corte. Registrar en el release la versión/fecha exacta y probar ambas cohortes.

**Depende de**: 147 (cerrada 2026-12-06). **Supersede**: Fase 133.

**Doc**: `odd/tasks/fase-148-cuentas-y-migracion-legacy.md`

### Tareas

- [x] **148.1 — Auditoría de las 29 tablas**: hecha (2026-11-14); toda fila admite uid v7, las FKs sobreviven al upgrade pero no a un merge, y hay 3 mecanismos de huérfanos + 3 de duplicados. Detalle en `odd/tasks/fase-148-0-auditoria-tablas.md`.
- [ ] **148.2 — Cerrar C1–C14** contra `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` y registrar cada decisión antes de escribir código. C15 ya está confirmado; registrar la versión/fecha de corte al preparar el release F148.
- [ ] **148.3 — Detección legacy/nueva**: no usar la mera existencia de filas como detector, porque el seed crea ejercicios y rutinas en una instalación nueva. Detectar la cohorte antes del seed o distinguir filas de usuario de filas sembradas con un marcador fiable. Aplicar C15: desde el release F148, las instalaciones nuevas requieren cuenta; la cohorte legacy mantiene acceso anónimo tres meses desde el corte. Probar base limpia después del seed y base legacy con datos reales; ninguna debe clasificarse como legacy por filas de catálogo.
- [ ] **148.4 — Auth**: Supabase EU, Google/Apple/magic-link, sesión persistida en almacenamiento seguro.
- [ ] **148.5 — Migración sin pérdida**: backup previo exportable, export siempre disponible y migración aditiva a **v22** (la v21 es de F147).
- [ ] **148.6 — Adopción**: cuenta vacía → adopción automática; cuenta con datos → elegir entre fusionar por `uid` o conservar lo local como copia exportada. Antes de habilitar merge, mapear cada FK numérica local al padre ya fusionado y remapear las relaciones en una transacción. Probar dos bases con ids numéricos coincidentes pero `uid` distintos, incluyendo `workoutSets→workouts`, `routineDays→routines` y `routineItems→routineDays`; no debe haber huérfanos, cruces entre usuarios ni pérdida de filas. Si una relación no puede remapearse sin pérdida, detener el merge automático y usar la opción explícita de conservar/exportar.
- [ ] **148.7 — Ventana y cierre**: tres meses con recordatorios; al día 91, solo-lectura con un mensaje que explique el motivo y la salida. El prompt nunca aparece en medio de un entrenamiento.
- [ ] **148.8 — Borrado de cuenta end-to-end**: borrar datos locales y remotos, revocar/invalidar la sesión y retirar la identidad/contexto de PostHog y Sentry. Coordinar tombstones con F150.2 y publicar la URL web de eliminación para Play. Probar que una sincronización posterior no resucita registros borrados; no declarar el borrado terminado hasta verificar el flujo in-app y la URL.

---

## Fase 149 — Modo sin conexión estilo Steam — PLANIFICADA (2026-11-13)

**Objetivo**: app completa sin red después de un login online, con revalidación diferida y cola de salida que se vacía sola.

**Decisiones**: login online una vez; revalidación cada 30 días con aviso a los 7; escritura offline limitada a entrenos terminados (append-only, sin editar rutinas); outbox con `pending`/`sent`/`failed`; refresh token en almacenamiento seguro (Keychain/Keystore).

**Depende de**: cerrar F148.2–148.5 y tener sesión/token persistidos de forma segura en 148.4. **Doc**: `odd/tasks/fase-149-offline-real.md`. No empezar el flujo offline antes de aprobar el gate de cuenta y la detección legacy/nueva.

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

**Depende de**: 147 (cerrada), 149 y los contratos de merge/borrado de 148.6/148.8. **Doc**: `odd/tasks/fase-150-sync-multidispositivo.md`.

### Tareas

- [ ] **150.1 — Contrato de escritura**: `updated_at` lo asigna el servidor; `client_updated_at` queda local y solo informa.
- [ ] **150.2 — Tombstones**: borrados que se propagan como marca, con test de no-resurrección.
- [ ] **150.3 — Push/pull con cursor**: subida de la outbox y bajada desde el último cursor, idempotente por `uid`.
- [ ] **150.4 — Colisiones**: resolución por `uid`; solo ante colisión real se ofrece el flujo de elección de 148.6.
- [ ] **150.5 — Prueba de dos dispositivos**: ambos offline, ambos escriben y reconectan; comparar la misma proyección normalizada de datos de usuario sincronizados por `uid` y sus relaciones. Excluir `client_updated_at`, ids locales, cursores, outbox y estado propio del dispositivo; no exigir igualdad byte a byte de las bases Dexie. Verificar además que no queden FKs huérfanas ni tombstones que resuciten.

---

## Fase 154 — follow-ups diferidos (motor de fatiga por músculo)

La fase quedó entregada y archivada en `COMPLETED.md`. Quedan fuera de alcance, por decisión: **154.3** RIR, **154.4** `strengthOf`, **154.5** re-indexar `attributeVolume` a 18 slugs, **154.7** modo fuerza y **154.6** kg real en peso corporal/asistidas/unilaterales (el único que mejora exactitud; afecta volumen y 1RM, no la fatiga). No hay trabajo asignado: se retoman solo si se piden.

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
