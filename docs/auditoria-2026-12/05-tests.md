# Auditoría 2026-12 — `gymlab-app/tests`, configuración de pruebas y tests Android (T6)

> Auditoría **solo lectura** (S5): no se modificó, movió ni borró ningún archivo de tests, código, config ni git. Sin ejecutar la suite e2e. Se consultó `npx vitest list --json` una vez (3067 casos listados; baseline informado 3067 passed / 1 skipped).
>
> **Specs cubiertas:** **S2** (inventario archivo a archivo), **S3** (posibles errores y archivos fuera de lugar), **S5** (solo lectura y documentado), **S9** (duplicados / mismo propósito + propuesta de unificación, sin ejecutar).

## Alcance, métricas y configuración

- **478 archivos versionados en `gymlab-app/tests`**: `tests/unit` 347 (344 `*.test.ts(x)` + 1 snapshot + 2 helpers), `tests/e2e` 130 (115 `test_*.py` + 12 `scripts/*.py` + 1 fixture HTML + `shots/.gitignore` + `__init__.py`), `tests/__init__.py` 1.
- **Unit (Vitest):** 3067 casos (`vitest list`); 1 `it.skip` estático; 0 `.only`; 0 archivos sin `expect(`. 83 archivos declaran `// @vitest-environment jsdom`; 33 importan `fake-indexeddb`.
- **Config Vitest:** no existe `vitest.config.*` ni `tests/setup*` ni `setupFiles`. La config vive embebida en `gymlab-app/vite.config.ts:21-27` (`include: tests/unit/**/*.test.{ts,tsx}`, `testTimeout: 20_000`) sin `environment` global ni setup compartido; cada test instala su entorno (`jsdom` / `fake-indexeddb`) por archivo.
- **Config e2e:** no hay `playwright.config.*`, `pytest.ini`, `pyproject.toml` ni `conftest.py`; los 115 `test_*.py` son scripts Python independientes con `sync_playwright` (no funciones `test_*` para pytest). 92 leen `E2E_PORT` con default `5173`; 23 usan `scripts/e2e_utils.base_url()` (también default 5173); solo 9 documentan `scripts/with_server.py`. `test_f120w6_lazy_tab.py:29` usa default `4173`.
- **CI (`/.github/workflows/ci.yml`):** job `quality` corre `npm run lint`, `npm test` (Vitest) y `npm run build`; job `e2e-migration` corre **solo** `tests/e2e/test_calculos_migracion_v18.py` vía `with_server.py --port 5173`. Los otros **114 e2e** y los **18 tests Android** no se ejecutan en CI. No hay job Gradle ni medición de cobertura.
- **Android (solo listado; ver `docs/auditoria-2026-12/02-gymlab-app-fuera-de-src.md` §1.2 y C3):** 18 archivos versionados en `android/app/src/{test,androidTest}` — 16 JVM (`src/test`, 15 en `com.gymlab.app` + `ExampleUnitTest.java` de plantilla) y 2 instrumentados (`LiveStepsServiceTest.kt` propio + `ExampleInstrumentedTest.java` de plantilla).

## 1. Inventario

### 1.1 Unit tests (`tests/unit`) por carpeta — 344 test files + 3 soporte

| Carpeta | Archivos test | Notas |
|---|---:|---|
| `tests/unit/` (raíz) | 1 | `notificationsWiring.test.ts` (guard de fuente; fuera de carpeta temática) |
| `tests/unit/app/` | 5 | composition root / `snapshotBlocksMigration` (importa `db` real) |
| `tests/unit/components/` | 74 | desglose abajo |
| `tests/unit/data/` | 69 | repos, backup, migraciones, seed; 1 snapshot (`__snapshots__/seedRoutineIds.test.ts.snap`) |
| `tests/unit/domain/` | 131 | dominio/calculadoras; + 2 helpers no-test (`seedQuality.baseline.ts`, `seedQuality.rules.ts`) |
| `tests/unit/hooks/` | 28 | hooks de datos/sync/widget/logros |
| `tests/unit/i18n/` | 9 | catálogos/registro ES-EN |
| `tests/unit/lib/` | 15 | utilidades de plataforma |
| `tests/unit/pages/` | 5 | solo 5 páginas con test unitario |
| `tests/unit/store/` | 5 | stores |
| `tests/unit/styles/` | 1 | fuentes self-hosted (lee CSS/HTML/woff) |
| `tests/unit/worker/` | 1 | worker |
| **Total** | **344 (+3 soporte = 347)** | |

`components/` (74): `workout` 11, `routines` 7, `settings` 6, `body` 5, `nutrition` 4, `ui` 4, `photos` 3, `profile` 3, `supplements` 3, `home` 2, `stats` 2, y 1 cada uno en `calendar`, `charts`, `exercise`, `journal`, `steps`, `strength`; 18 sueltos en `components/` (tests transversales con lectura de fuente).

### 1.2 E2E (`tests/e2e/test_*.py`) — 115 archivos, uno por uno

Leyenda de Estado: `válido` = contrato aún vigente según código/docstring (**no verificados por ejecución**, S5); `seed legacy` = además siembra `meta.unlockedAchievements` (ver §2.1); `roto F158` = aserta persistencia en meta legacy; `revisar` = solapado con rediseño posterior o aserto obsoleto; `sonda` = script de diagnóstico one-off, sin asserts ni exit code de falla.

| Archivo | Qué cubre | Fase | Estado |
|---|---|---|---|
| `test_132_10_cierre.py` | Barrido de 42 rutas: monta React, sin `panel-*`, TabBar/overflow, capturas 375/768 | F132.10 | válido |
| `test_132_3_rutinas_builder.py` | Builder de rutinas hairline, barra fija, filas expandibles, edición de series y guardado | F132.3 | válido |
| `test_132_3_rutinas_detalle.py` | Detalle de rutina editorial, stats, tabs por día, seguir programa, borrar propia | F132.3 | válido |
| `test_132_3_rutinas_planificador.py` | Wizard del planificador (1 pregunta/pantalla), resultado, barra fija | F132.3 | válido |
| `test_132_8_sistema.py` | Ajustes, Términos y Privacidad Nocturno Minimal (grupos, touch, tema, TOC) | F132.8 | válido |
| `test_132_9_superficies.py` | Globo del tour y replay desde Ajustes (`1 / 13`, spotlight) | F132.9 | válido |
| `test_cache.py` | Sonda: SW+caches limpias y render de `/estadisticas` | sonda | sonda |
| `test_calculos_migracion_v18.py` | Migración Dexie v15→v18: PR por reps, warmup fuera, índice único, uid/updatedAt | Migración v18 | válido (único e2e en CI) |
| `test_calendario_nocturno.py` | Calendario Nocturno: lunes primero, celdas, meta, navegación meses con datos | F132.2/Q3 | válido · seed legacy |
| `test_dom.py` | Sonda DOM: truncación títulos, flex StatRow, focus-visible recharts, donut | sonda | sonda |
| `test_dom2.py` | Sonda: texto visible/charts/errores consola por página | sonda | sonda |
| `test_f101_tour.py` | Tour guiado: arranque único, recorrido, replay, tips y skip | F101 | válido |
| `test_f101_tour_autostart.py` | Tour arranca al cerrar onboarding real (sin sembrar `tourPending`) | F101 T1 | válido |
| `test_f101_wizard_scroll.py` | Scroll real por wheel/fondo en wizard onboarding 360×640 | F101.6 | válido |
| `test_f103_smoke.py` | Smoke de todas las rutas del router con DB vacía (incl. `/suplementos`) | F103 | válido · seed legacy |
| `test_f104.py` | Bar charts sin cursor gris; barra activa con borde | F104.1 | válido · seed legacy |
| `test_f104_gauge.py` | Marcador del gauge de fuerza cae en la banda de su nivel | F104.2 | válido · seed legacy |
| `test_f105.py` | Bloque de compartir del resumen 360×800 y fallback share web | F105 WP2 | válido |
| `test_f106_camara.py` | Captura web por input file tras refactor al plugin Camera | F106.1 | válido |
| `test_f106_comparar.py` | Comparador de fotos de progreso (fechas, ángulos, modos) | F106.2 | válido |
| `test_f106_guardar.py` | Guardar foto en galería web + toast | F106.2 | válido |
| `test_f109.py` | Catálogo unificado de medallas `/logros`, `/pasos`, retos nuevos y cola retro | F109 | válido · seed legacy (estado) · importa `/src` |
| `test_f110_logger.py` | Logger dev: boot log y switch de 3 estados (dev y preview) | F110 | válido |
| `test_f112_reset.py` | Reset de fábrica: backup, type-to-confirm, borrado de datos | F112.1 | revisar · seed legacy (aserto vacuo) · importa `/src` |
| `test_f113_carrusel.py` | Carrusel de sesión activa: superseries, primer grupo incompleto, reduced-motion | F113 | válido · seed legacy |
| `test_f118_sugerencia_alcanzable.py` | Superficies F118 bajo F122 (propuesta del día, evidencia) | F118/F122 | válido · seed legacy |
| `test_f119_rutina_card.py` | Tarjeta editorial de rutina estable con nombres largos | F119 | válido |
| `test_f120w5_fotos_paginadas.py` | Timeline de fotos paginado 10→15 sin montar todo | F120/W5 | válido |
| `test_f120w6_lazy_tab.py` | Fallback de error de tabs lazy de `/estadisticas` con reintento | F120/W6 | válido |
| `test_f122_progresion_adaptativa.py` | Progresión adaptativa v2: propuesta escalada y freno de ritmo | F122 | válido · seed legacy |
| `test_f123_selector_alfa.py` | Paridad del selector de ejercicios: orden alfabético + rail A–Z | F123 | válido |
| `test_f127_tour_logros.py` | El tour no compite con el modal de logros; logro retenido se celebra al cerrar | F127 | **roto F158** (aserta meta legacy) |
| `test_f132_4_actividad.py` | `/logros` vitrina 2 columnas/filtros/sheet, `/objetivos`, wearables | F132.4 | válido · seed legacy · importa `/src` |
| `test_f132_5_cuerpo_progreso.py` | Peso, cuerpo, fotos y comparador Nocturno Minimal | F132.5 | válido |
| `test_f132_6_nutricion.py` | Nutrición y Suplementos Nocturno Minimal (con/sin objetivo, vacíos) | F132.6 | válido · seed legacy |
| `test_f132_7_aprender.py` | Biblioteca, ficha, guías, papers y calculadoras Nocturno Minimal | F132.7 | válido |
| `test_f158_claims.py` | Claims durables de logros: once, borrado que no revoca, recarga sin duplicar, ciclos ×2 | F158 | válido (canónico F158) |
| `test_f43.py` | Helpers de animación anime.js visibles y `prefers-reduced-motion` | F43 | válido |
| `test_f44.py` | Onboarding escribe meta/peso/perfil/programa; saltar no escribe | F44 | válido |
| `test_f45.py` | i18n: inglés por defecto, selector cambia idioma y persiste | F45 | válido |
| `test_f45b2.py` | UI con claves `t()` en ES/EN, sin claves crudas | F45 B2 | válido |
| `test_f45b3.py` | Overlay EN del catálogo en ejercicios/rutinas/guías/papers sin alterar ES | F45 B3 | válido |
| `test_f47.py` | Smoke tras refactor DRY R1–R7 (estadísticas, rutinas, ejercicios, papers, guías) | F47 | válido |
| `test_f59_objetivos.py` | Proyecciones de objetivos en Home y `/objetivos`; sin datos recientes no proyecta | F59 | válido |
| `test_f63_suggestions.py` | Chips de sugerencia de sesión dentro del bloque (warmup/peso) | F63/F98.2 | válido · seed legacy |
| `test_f66_equipamiento.py` | “Mi equipamiento” persistido filtra catálogo y aviso de límite | F66 | válido |
| `test_f66_f67_planificador.py` | Planificador wizard 3 pasos genera y guarda rutina propia | F66/67 | válido · seed legacy |
| `test_f66_f67_rutina_guiada.py` | Onboarding entrega rutina a medida del equipamiento | F66/67 | válido |
| `test_f69.py` | Comparativa de sesiones rediseñada (orden, deltas, tabla a11y) | F69 | válido · seed legacy |
| `test_f75.py` | Screenshot de exportación de sesión mobile 390×844 | F75 | revisar (solapado por F105/F132) |
| `test_f75_verify.py` | Verify layout F75: tamaños de botón/texto y touch targets | F75 | revisar (solapado) |
| `test_f76.py` | NutritionPage mobile 390×844: layout, touch targets, font sizes | F76 | revisar (solapado por F93#14/F132.6) |
| `test_f77.py` | SupplementsPage mobile 390×844: seed, check, alta/baja, touch | F77 | revisar (solapado por F93#14/F132.6) |
| `test_f81_import.py` | Import CSV Strong desde Ajustes: resumen, IndexedDB, reimport dedup | F81 | válido |
| `test_f84b_pasos.py` | Rediseño `/pasos`: anillo, semana, calendario, meta, alta manual y claim `diez-mil-dia:day:<hoy>` | F84b (ACTUALIZADO 49338631) | válido (lee claims) · seed legacy de supresión |
| `test_f88.py` | Clonar rutina predefinida → editar → reordenar días → guardar → badge | F88 | válido |
| `test_f90.py` | InfoTip accesible y tips migrados (medidas, perfil, popover) | F90.1 | válido · seed legacy |
| `test_f93_15_card_foto.py` | Card de sesión con foto de fondo: chip, preview, cambiar/quitar, descarga | F93 #15 | válido · seed legacy |
| `test_f93_16_chapas.py` | Galería de chapas en `/logros` y miniaturas en `/perfil`; contador ×N | F93 #16 | válido · seed legacy (estado/count) |
| `test_f93_t07_zonas.py` | Filtro jerárquico de ejercicios por zona específica (13 de 873) | F93 #7 | válido |
| `test_f93_t10_tdee_macros_merge.py` | Unificación TDEE+macros en `/calculadoras/calorias`; redirect `/macros` | F93 #10 | válido |
| `test_f93_t11_b_one_rm.py` | Selector de ejercicio y comparación con récord en calculadora 1RM | F93 #11B | válido |
| `test_f93_t12_agua_input.py` | Input de ejercicio diario vacío (sin 0) y cálculo de agua correcto | F93 #12 | válido |
| `test_f93_t13_medidas_opcionales.py` | Campos mínimos vs opcionales en grasa (JP 3/7) y medidas | F93 #13 | válido |
| `test_f93_t14_redesign.py` | Rediseño suplementos y nutrición (seed, check, anillo, barras, filas) | F93 #14 | válido |
| `test_f93_t17_no_photo_filter.py` | Filtro “Con foto” eliminado del catálogo | F93 #17 | válido |
| `test_f93_t18_common.py` | Filtro “Comunes” (34) y orden alfabético | F93 #18 | válido |
| `test_f93_t19_alpha_library.py` | Biblioteca alfabética con letra grande y rail A–Z | F93 #19 | válido |
| `test_f93_t20_technique.py` | Técnica en ficha de ejercicio (derivada y propia), tips/warnings, modal | F93 #20 | válido |
| `test_f93_t22_quick.py` | Sesión rápida del home enlazada a catálogo real | F93 #22 | válido |
| `test_f93_t23_inputs.py` | Auditoría de inputs sin valores fijos; validación y 0 errores consola | F93 #23 | válido |
| `test_f93_t26_legal.py` | Términos y Privacidad como artículo (TOC, anclas, mailto, cross-links) | F93 #26 | válido |
| `test_f93_t27_telemetry.py` | Telemetría pseudónima: toggle en Ajustes y sección en Privacidad | F93 #27 | válido |
| `test_f93_t29_report_bug.py` | Formulario “Reportar un error” en Ajustes: validación y mailto | F93 #29 | válido |
| `test_f93_t2_warmup_persist.py` | Warmup de sesión no reaparece tras saltar/terminar/recargar | F93 #2 | válido |
| `test_f93_t3_deload.py` | DeloadCard en `/perfil`: visible, switch y persistencia | F93 #3 | válido |
| `test_f93_t4_streak.py` | Tab Rachas del perfil: racha en semanas, grid 30 días, insignia | F93 #4/#6 | válido |
| `test_f93_t5_weight_history.py` | Historial de peso paginado 10→15 y borrado | F93 #5 | válido |
| `test_f93_t8_guides_a.py` | Guías nuevas de lesiones + entrenamiento tras reseed por SEED_VERSION | F93 #8A | válido |
| `test_f93_t8_guides_article.py` | Detalle de guía como artículo continuo (summary, keyPoints, secciones) | F93 #8 | válido |
| `test_f93_t8_guides_b.py` | Guía de técnicas cortas + descripciones de rutinas de 1 día | F93 #8B | válido |
| `test_f93_t8_guides_c.py` | Guías de físicos de leyenda y categoría “Leyenda” | F93 #8C | válido |
| `test_f93_t8_guides_filter.py` | Filtro por categoría en `/guias` | F93 #8 | válido |
| `test_f93_t9_tdee_deficit.py` | Tope de déficit calórico a 500 kcal y hint | F93 #9 | válido |
| `test_f95.py` | Gamificación: progreso de logros, foto de sesión en dos superficies, variantes | F95 | válido · seed legacy + claims mixto |
| `test_f96_timer.py` | Descanso persistido por deadline y reconciliado tras recargar | F96 | válido |
| `test_f98_delete.py` | Borrado permanente de sesión: confirmación, cascada, recálculo PRs | F98.6 | válido |
| `test_f98_enter_chain.py` | Cadena de foco con Enter entre peso/reps/RPE/RIR y series | F98.4 | válido |
| `test_f98_memo_isolation.py` | Aislamiento de memo en sesión (CPU 4× por CDP, Long Tasks) | F98.6/91.2 | válido · seed legacy |
| `test_f98_notes.py` | Nota de sesión: debounce, flush en `pagehide`, detalle | F98.1 | válido |
| `test_f98_picker_catalog.py` | Filas de dos zonas (cuerpo→ficha, +→alta) y alta desde catálogo | F98.3 | válido · seed legacy |
| `test_f99_home_layout.py` | Home: selector de día 99.1 y landscape/TabBar 99.2 | F99 | válido |
| `test_full.py` | Sonda DB/stores/charts/overflow/flex/bordes/focus/CSS | sonda | sonda |
| `test_modules.py` | Sonda: módulos servidos por Vite y errores de consola | sonda | sonda |
| `test_perf.py` | Perf sobre build de producción: LCP/FCP/TTFB/navegación/long tasks | perf | válido (frágil; requiere build+preview) |
| `test_preload_recovery.py` | Recuperación ante chunk lazy que no carga (SW/HTML viejo) | F103/PWA | válido · seed legacy |
| `test_pulido_home_mas_ajustes.py` | Pulido Home/Más/Ajustes: sin hueco muerto y textos reubicados | pulido | válido |
| `test_rutas_multi_segmento.py` | Carga directa de rutas de 2 segmentos (base `/`) | F103/PWA | válido · seed legacy |
| `test_rutinas_nocturno.py` | `/rutinas` rediseño tarjeta editorial: base, filtros, creación, favorito | F132 | válido |
| `test_serve.py` | Sonda: scripts/SW/HTML/CSS servidos y marcadores | sonda | sonda |
| `test_supplements_seed.py` | `/suplementos` no tumba la app al sembrar (liveQuery) | F103/PWA | válido · seed legacy |
| `test_t10.py` | Hub `/mas`: una vista, 17 filas, Papers ausente | T10 | válido |
| `test_t11.py` | Guías con secciones, tipografía y fallback a keyPoints | T11 | válido |
| `test_t11_acumulacion.py` | Logros repetibles: base persistida 49, claim `sesiones-50:total:1`, recarga | T11/F158 | válido (F158) |
| `test_t11_mas_hub_layout.py` | `/mas` sin overflow 320/375/768, filas ≥44 px | T11 | válido |
| `test_t2.py` | Modal de logros: confeti, botón, persistencia y a11y | T2 | **roto F158** (aserta meta legacy) · importa `/src` |
| `test_t3.py` | Tabs internos TabNav: underline, slide, aria-selected, hit ≥44 px | T3 | válido · importa `/src` |
| `test_t5.py` | Avatar en Perfil: picker 4×3, persistencia, validación, tablet | T5 | válido |
| `test_t7.py` | Pasos detallados de técnica en ficha de ejercicio | T7 | válido |
| `test_t8.py` | Detalle de rutina `.panel-elevated` (sin glows) | T8 | válido |
| `test_t9.py` | `/mas` una sola vista; recargar no cambia composición | T9 | válido |
| `test_timer_nocturno.py` | Timer Nocturno: anillo 214 px, chips, stats, custom sheet, fases | F132.2/Q4 | válido |
| `test_u1.py` | Touch targets ≥44 px efectivos en botones solo-icono | U1 | válido |
| `test_u2.py` | Charts accesibles (`role="img"` + aria-label) en stats/perfil | U2 | válido · seed legacy |
| `test_ux.py` | Sonda: capturas de páginas y foco al click en chart | sonda | sonda |

### 1.3 E2E: scripts, fixtures y artefactos visuales

`tests/e2e/scripts/` (12 archivos; 0 tests):

| Archivo | Propósito | Uso / estado |
|---|---|---|
| `with_server.py` | Levanta Vite dev/preview, ejecuta un test y lo apaga | Referenciado por 9 tests / CI (migración) |
| `e2e_utils.py` | Harness dual iPhone/iPad + `base_url()` + `screenshot_path()` | Importado por 22 `test_*.py` |
| `seed_locale.py` | Seed compartido: onboarding hecho + idioma español | Importado por 15 `test_*.py` |
| `smoke_emulator.py` | Smoke nativo Android por CDP (emulador + `adb forward`) | Manual; no CI; fuera de la suite |
| `verify_back_overlay.py` | Verifica F134/T1 back físico cierra overlay | Manual/nativo; no CI |
| `verify_draft_persistence.py` | Verifica F134/T2 borrador de rutina sobrevive | Manual/nativo; no CI |
| `verify_muscle_map.py` | Verifica mapa muscular con datos reales en emulador | Manual/nativo; no CI |
| `verify_scroll_restore.py` | Verifica F134/T4 restauración de scroll | Manual/nativo; no CI |
| `verify_url_state.py` | Verifica F134/T3 estado de lista en URL | Manual/nativo; no CI |
| `check_manifest.py` | Verifica `orientation:"any"` en manifest construido | Manual one-off (0 referencias en tests) |
| `shoot_132_8.py` | Capturas de Ajustes/Términos/Privacidad | Manual one-off; escribe `tests/screenshots/132.8` |
| `__init__.py` | Paquete Python | Sin contenido |

- **Fixture:** `tests/e2e/fixtures/migration-seed.html` **sí se usa** (`test_calculos_migracion_v18.py:56`); no hay fixtures muertos.
- **Shots versionados:** **ninguno**. `tests/e2e/shots/` solo versiona `.gitignore` (`*.png`). En disco local hay 24 PNG ignorados. No hay PNG versionados en `tests/` (`git ls-files tests | grep png` = 0).
- **Artefactos visuales dispersos (S3):** 27 `test_*.png` ignorados en la raíz de `gymlab-app` (generados por `e2e_utils.screenshot_path`, que devuelve solo el basename → escriben en el CWD); 31 archivos en `tests/screenshots/` (ignorado por `/.gitignore:72`, incluye `f70-emulator/` y `f123/` sin referencias de test); 24 PNG en `tests/e2e/shots/`; 5 tests escriben en `tempfile.gettempdir()/opencode/*` (`test_132_3_rutinas_*`, `test_rutinas_nocturno.py`, `test_t8.py`). Cuatro destinos distintos para la misma evidencia.

### 1.4 Android JVM / instrumentados (listado; cross-ref 02)

| Ruta (bajo `gymlab-app/android/app/src/`) | Notas |
|---|---|
| `test/java/com/gymlab/app/F135OptimizationTest.kt` | JVM propio |
| `test/java/com/gymlab/app/F135Probe2Test.kt` | JVM con nombre de sonda |
| `test/java/com/gymlab/app/F135VerifierProbeTest.kt` | JVM con nombre de sonda |
| `test/java/com/gymlab/app/LiveStepsAuditFixesTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsMinorFixesTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsRelaunchTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsRenderTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsSamplesTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsScreenCycleTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsSensorStateTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsStopPendingTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsTextTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsTotalTest.kt` | JVM propio |
| `test/java/com/gymlab/app/LiveStepsVerifierProbeTest.kt` | JVM con nombre de sonda |
| `test/java/com/gymlab/app/WidgetRenderTest.java` | JVM propio |
| `test/java/com/getcapacitor/myapp/ExampleUnitTest.java` | Plantilla Capacitor (paquete ajeno) |
| `androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java` | Plantilla Capacitor con assert erróneo (`com.getcapacitor.app`); ver 02 C3 |
| `androidTest/java/com/gymlab/app/LiveStepsServiceTest.kt` | Instrumentado propio |

## 2. Posibles errores y hallazgos (S3)

### 2.1 F158 (`achievementClaims`) y los 29 e2e que tocan `meta.unlockedAchievements`

Contexto: F158 reemplazó `meta.unlockedAchievements` por la tabla `achievementClaims`. `src/data/achievementClaimsBootstrap.ts:82-108` importa el estado legacy una sola vez al arrancar (`ensureAchievementClaimsBootstrapped`, llamado desde `useAchievementsData.tsx:188` y `backup.ts:335`): **sembrar** `unlockedAchievements` antes de abrir la app sigue funcionando como seed de claims `legacy`/`once`; **aserta** su persistencia ya no puede funcionar porque el flujo nuevo no escribe `meta.unlockedAchievements` (`src` solo lo menciona en `achievementClaimsBootstrap.ts`, `achievementKeys.ts`, `achievements.ts:3` y `metaKeys.ts:42`). `test_f84b_pasos.py` quedó actualizado en el commit `49338631` para leer `achievementClaims` y fijar `achievementClaimsActivatedAt`.

| Archivo (línea) | Uso de `unlockedAchievements` | Clasificación | Estado tras F158 |
|---|---|---|---|
| `test_calendario_nocturno.py:113` | Semilla `achievements` | Solo supresión/estado | Válido vía import único |
| `test_f103_smoke.py:60` | `['primera-marca']` | Solo supresión de modal | Válido vía import único |
| `test_f104.py:44` | Lista de IDs | Solo supresión de modal | Válido vía import único |
| `test_f104_gauge.py:50` | Lista de IDs | Solo supresión de modal | Válido vía import único |
| `test_f109.py:132-134` | IDs + `achievementCounts` + snapshot | Semilla de estado visible (contador/logros) | Válido vía import único (no aserta meta) |
| `test_f112_reset.py:93,195` | Lee `unlocked` y exige `is None` tras reset | **Aserto de estado legacy obsoleto** | Pasa de forma vacua: tras F158 siempre es `null`; no verifica que `achievementClaims` quede vacío → debe asertar la tabla |
| `test_f113_carrusel.py:40` | Lista completa de IDs | Solo supresión de modal | Válido vía import único |
| `test_f118_sugerencia_alcanzable.py:72` | IDs | Solo supresión de modal | Válido vía import único |
| `test_f122_progresion_adaptativa.py:71` | IDs | Solo supresión de modal | Válido vía import único |
| `test_f127_tour_logros.py:70,103-105` | Lee meta y **exige** `cuerpo-primer-peso` en `meta.unlockedAchievements` | **Aserto de persistencia en meta legacy** | **Falla hoy** (el claim se guarda en `achievementClaims`) |
| `test_f132_4_actividad.py:37-39` | IDs + counts + snapshot | Supresión/estado | Válido vía import único |
| `test_f132_6_nutricion.py:29-31` | ID + snapshot + counts | Supresión/estado | Válido vía import único |
| `test_f158_claims.py:104,206-209` | Lee legacy para exigir que **no** se escriba | Verificación intencional del camino nuevo | Válido (canónico F158) |
| `test_f63_suggestions.py:99` | Lista completa | Solo supresión de modal | Válido vía import único |
| `test_f66_f67_planificador.py:39` | `['primera-marca']` | Solo supresión de modal | Válido vía import único |
| `test_f69.py:60,83` | IDs + counts + snapshot (dos seeds) | Supresión/estado | Válido vía import único |
| `test_f84b_pasos.py:85` | `['primeros-pasos']` + `achievementClaimsActivatedAt` | Supresión + lee claims (`READ_CLAIMS_JS`) | Válido (actualizado 49338631) |
| `test_f90.py:108` | Lista completa | Solo supresión de modal | Válido vía import único |
| `test_f93_15_card_foto.py:35` | IDs + counts + snapshot | Supresión/estado | Válido vía import único |
| `test_f93_16_chapas.py:48-50` | `primer-paso` + counts 3 + snapshot | Semilla de estado (chapa ×3) | Válido vía import único (revisar conteo/variantes si cambia el read model) |
| `test_f95.py:52-54,130-134` | Legacy+counts/snapshot y escenario de variantes ya usa claims | Mixto legacy/claims | Válido con reserva; migrar el primer seed a claims directos |
| `test_f98_memo_isolation.py:43` | `["primera-marca"]` | Solo supresión de modal | Válido vía import único |
| `test_f98_picker_catalog.py:42` | `["primera-marca"]` | Solo supresión de modal | Válido vía import único |
| `test_preload_recovery.py:43` | `["primera-marca"]` | Solo supresión de modal | Válido vía import único |
| `test_rutas_multi_segmento.py:50` | `["primera-marca"]` | Solo supresión de modal | Válido vía import único |
| `test_supplements_seed.py:46` | `["primera-marca"]` | Solo supresión de modal | Válido vía import único |
| `test_t11_acumulacion.py:28` | Borra claves legacy en reset | Reset de estado F158 | Válido |
| `test_t2.py:21,129-137` | `meta.delete('unlockedAchievements')` y **exige** su persistencia | **Aserto de persistencia en meta legacy** + reset incompleto (no limpia claims) | **Falla hoy** |
| `test_u2.py:56` | Lista completa | Solo supresión de modal | Válido vía import único |

**Resumen F158:** 28 archivos siguen sembrando meta legacy además de `test_f84b_pasos.py`; de ellos **2 fallan** (`test_t2.py`, `test_f127_tour_logros.py`), **1 queda con aserto vacuo** (`test_f112_reset.py`) y **25 siguen funcionando** por el import único (21 solo supresión, 4 estado). Ninguno de los 25 se ejecuta en CI.

### 2.2 Hallazgos con `path:line`

| # | Hallazgo | Evidencia (`path:line`) | Severidad |
|---|---|---|---|
| H1 | E2E con aserto de persistencia en meta legacy roto tras F158 | `tests/e2e/test_t2.py:21,129,133`; `tests/e2e/test_f127_tour_logros.py:103-105` | **Alta** |
| H2 | `test_f112_reset` ya no prueba que el reset borre logros | `tests/e2e/test_f112_reset.py:93,195` (espera `unlocked is None`; no mira `achievementClaims`) | **Alta** (falso verde) |
| H3 | 114 de 115 e2e fuera de CI; no hay runner común (sin pytest/playwright config; 92 asumen `localhost:5173`) | `.github/workflows/ci.yml` (solo `test_calculos_migracion_v18.py`); `tests/e2e/test_f110_logger.py:16`; `tests/e2e/test_132_3_rutinas_builder.py:15`; `tests/e2e/scripts/e2e_utils.py:25-27` | **Alta** |
| H4 | 7 sondas one-off sin assert ni exit code (nunca fallan): `cache`, `dom`, `dom2`, `full`, `modules`, `serve`, `ux` | `tests/e2e/test_dom.py:11-13` (`check()` solo imprime FAIL); `tests/e2e/test_full.py:14-16`; `tests/e2e/test_ux.py:1-80`; `tests/e2e/test_modules.py:45-60` | **Alta** (ruido/archivar) |
| H5 | 807 `wait_for_timeout` fijos en 111/115 e2e (esperas reales de debounce/animaciones/red) | p. ej. `tests/e2e/test_f127_tour_logros.py:96` (1600 ms para debounce 600 ms), `tests/e2e/test_f98_notes.py:94,119,158` (400/400/2000 ms), `tests/e2e/test_f158_claims.py:117,199`; top: `test_f101_tour.py` y `test_f95.py` (24 cada uno) | **Media** (flaky bajo carga) |
| H6 | 7 e2e importan módulos internos `/src/...` (solo funcionan con dev server; rompen preview/build) | `test_f109.py:120`; `test_f112_reset.py:66`; `test_f132_4_actividad.py:61`; `test_f59_objetivos.py:43`; `test_t2.py:16,128`; `test_t3.py:16`; `test_modules.py:11-16,46` | **Media** |
| H7 | Boilerplate e2e duplicado: 71/115 abren `indexedDB.open('GymLabDB')` inline; 15 copian `dismiss_overlays`/`dismiss_achievement_modal`; solo 22 usan `e2e_utils` y 15 `seed_locale` | `tests/e2e/test_f76.py:12-18` y `test_f77.py:12-18` (helpers idénticos); `tests/e2e/scripts/e2e_utils.py`; `tests/e2e/scripts/seed_locale.py` | **Media** (S9) |
| H8 | 20 tests unit leen `src/`/`public/` con `fs`; varios son regex sobre texto de implementación (frágiles y no prueban conducta) | `tests/unit/components/sessionLeaveReset.test.ts:16,21-24`; `ejerciciosSticky.test.ts:15`; `entrenoTabWindow.test.ts:17`; `statsSetsSingleLayer.test.ts:20`; `statsTabsLazy.test.ts:11,41`; `hooks/f120DataSharing.test.ts:19`; `f120w2/w3/w4/w6Regression.test.ts`; `homeDataSharing.test.ts`; `hooks/achievementsDataSource.test.ts:27`; `domain/metaKeys.test.ts:22` | **Media** |
| H9 | 44 unit importan `data/repositories/dexie/*` y 21 importan `db` directo; algunos son de UI/hook (acoplamiento a persistencia) | `tests/unit/app/snapshotBlocksMigration.test.tsx:46`; `hooks/achievementVariantCelebration.test.tsx:11`; `domain/accountDbNames.regression.test.ts:24,108`; resto son tests de repos (legítimos) | **Media/baja** |
| H10 | Esperas reales en unit (timers reales sin fake timers o `setTimeout` de 0/5/10/900 ms) | `tests/unit/hooks/achievementVariantCelebration.test.tsx:98` (900 ms real); `hooks/useHealthSyncHost.test.ts:75,186,189`; `hooks/useWidgetHosts.test.tsx:87,90`; `data/uidV7.migration.test.ts:182`; `components/settings/permissionsSectionLiveWidget.test.tsx:277` | **Media** |
| H11 | Fechas dependientes del reloj real sin `setSystemTime` en algunos unit | `tests/unit/domain/notifications.test.ts:78,86,96` (`new Date()`); `domain/characterizationH1H17.test.ts:89-91` (`weekStartKey(toLocalDateStr())` con hoy); `data/restoreTimestamps*.test.ts:19` (`Date.now()` como cota) | **Media/baja** |
| H12 | E2E con fechas fijas de 2026-08/09 y ventanas relativas a “hoy” (riesgo de envejecimiento si el contrato usa ventanas móviles) | p. ej. `test_f47.py:40-42`; `test_f69.py:59-64`; `test_f95.py:46-52`; `test_f99_home_layout.py`; `test_f112_reset.py:53` (fecha 2026-09-29) | **Baja** (revisar al cambiar ventanas) |
| H13 | 1 test skipped con `expect(true)` (placeholder) y 0 `.only` | `tests/unit/domain/characterizationH1H17.test.ts:160-163` | **Baja** |
| H14 | Aserciones redundantes/tautológicas: `getByText(...)` + `toBeTruthy()` (el getter ya lanza si falta); 2 archivos solo con `toBeTruthy`/`toBeInstanceOf` | `tests/unit/components/photos/compareWeightDelta.test.tsx:20-23,29`; `tests/unit/pages/musculoDetailPage.test.tsx:36-38,43-45,49`; `tests/unit/components/routines/routineDestinationSheetLocalized.test.tsx` | **Baja** |
| H15 | Títulos duplicados entre archivos unit (11 casos) y solape de cobertura | `tests/unit/data/catalogRuntime.test.ts:38,48,60` vs `manualMuscles.test.ts:27-83` (3 títulos); `countdown`/`roundTimer`/`warmup`; `routineCatalog`/`routineRepo`; `prs`/`setStats`; `characterizationH1H17`/`streak`; `bodyProgress`/`weightHero` | **Baja** |
| H16 | Sin config/setup Vitest central: `jsdom` (83 archivos) y `fake-indexeddb` (33) se declaran archivo por archivo; `vite.config.ts` mezcla config de app/PWA y test | `vite.config.ts:21-27`; ausencia de `vitest.config.*`/`tests/setup*` | **Baja** (S9) |
| H17 | Artefactos visuales en 4 ubicaciones; `screenshot_path` devuelve basename y ensucia la raíz | `tests/e2e/scripts/e2e_utils.py:30-33`; 27 `gymlab-app/test_*.png` (ignorados por `.gitignore:23`); `tests/screenshots/` (31 locales, ignorados por `/.gitignore:72`); `tests/e2e/shots/` (24 locales); `tempfile/opencode` en 5 tests | **Media** (S3/S9) |
| H18 | Scripts manuales/one-off mezclados con helpers e2e; 2 sin ninguna referencia en tests | `tests/e2e/scripts/check_manifest.py`; `shoot_132_8.py`; `smoke_emulator.py`; `verify_*.py` (6) junto a `with_server.py`, `e2e_utils.py`, `seed_locale.py` | **Baja** (S3) |
| H19 | Tests Android: 2 de plantilla con paquete/assert incorrectos y 3 con nombre de sonda; sin job Gradle en CI | `android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java`; `android/app/src/test/java/com/getcapacitor/myapp/ExampleUnitTest.java`; `F135Probe2Test.kt`, `F135VerifierProbeTest.kt`, `LiveStepsVerifierProbeTest.kt` (cross-ref 02 C3) | **Media** (heredada de 02) |
| H20 | `test_t8.py`/`test_t5.py` etc usan harness propio sin `e2e_utils`; no falla la ejecución, pero no hay contrato común de salida | `tests/e2e/test_f76.py:20-27`; `tests/e2e/test_f77.py:20-27` | **Baja** |

**Verificados sin hallazgo:** 0 `.only`/`test.todo`; 0 archivos unit sin `expect(`; los 3 `process.on('unhandledRejection')` hacen `process.off` en `finally`/`afterEach` (`hooks/useHealthSync.test.ts:215,237`; `useHealthSyncHost.test.ts:180,194`; `useWidgetHosts.test.tsx:94,111`); `test_calculos_migracion_v18.py` usa `assert` (falla con excepción aunque no llame a `sys.exit`); no hay PNG versionados bajo `tests/`.

## 3. Duplicados / mismo propósito (S9) y fuera de lugar (S3)

### 3.1 Duplicados y clusters

| Cluster | Archivos | Observación | Propuesta (sin ejecutar) |
|---|---|---|---|
| Boilerplate e2e (seed/dismiss/harness) | 71 e2e con `indexedDB.open` inline; 15 con `dismiss_overlays` local; 22 usan `e2e_utils`; 15 `seed_locale` | Cada test reinventa seed y cierre de overlays; `e2e_utils`/`seed_locale` existen pero no se adoptan | Módulo único de helpers (`tests/e2e/helpers/`): seed IndexedDB por dominio, `dismiss_overlays`, `run_views`, `base_url`, `exit_on_errors`; migrar seeds legacy a claims |
| Rediseño vs tests old mobile | `test_f75.py` + `test_f75_verify.py` vs `test_f105.py`; `test_f76.py` + `test_f77.py` vs `test_f93_t14_redesign.py` + `test_f132_6_nutricion.py` | Dos generaciones del mismo layout (390×844 F75–77 vs 375/768 F93/F132) | Archivar/retirar la generación F75–77 tras confirmar cobertura en F93/F132; conservar solo regresiones únicas |
| Logros | `test_f109.py`, `test_f93_16_chapas.py`, `test_f95.py`, `test_f132_4_actividad.py`, `test_f158_claims.py`, `test_t11_acumulacion.py`, `test_f84b_pasos.py`, `test_t2.py`, `test_f127_tour_logros.py` | 9 e2e solapan `/logros`/modal; 2 asertan meta legacy; semillas legacy mezcladas | Unificar seed de claims F158; separar contrato F158 (claims) de presentación (F109/F132/F95); actualizar t2/f127/f112 |
| Planificador/rutinas | `test_132_3_rutinas_*` vs `test_f66_f67_planificador.py`/`rutina_guiada.py` vs `test_f88.py`/`rutinas_nocturno.py` | Varias generaciones del builder/planificador | Mantener los del rediseño F132 como contrato actual; marcar F66/F88 como regresión histórica o archivar los flujos absorbidos |
| Hub `/mas` y tour | `test_t9.py`, `test_t10.py`, `test_t11.py`, `test_t11_mas_hub_layout.py`, `test_f132_8_sistema.py`, `test_f132_9_superficies.py`, `test_f101_tour*.py`, `test_f127_tour_logros.py` | Contratos solapados de hub/tour/tabs | Agrupar por superficie; conservar un test de layout y uno de contrato por ruta |
| Unit títulos/cobertura repetidos | `catalogRuntime.test.ts` vs `manualMuscles.test.ts`; `countdown`/`roundTimer`/`warmup`; `routineCatalog`/`routineRepo`; `prs`/`setStats`; `bodyProgress`/`weightHero`; `profileDeloadRow`/`profileStreakHero`; `characterizationH1H17`/tests de dominio | Casos con el mismo título y misma aserción en dos suites | Eliminar duplicados exactos y dejar el test junto a su módulo; mantener `characterizationH1H17` solo como red de contrato |
| Fuentes de evidencia visual | `gymlab-app/test_*.png` (27), `tests/screenshots/` (31), `tests/e2e/shots/` (24), `/tmp/opencode` (5 tests) | Cuatro salidas para capturas; `test_ux.py:10` y `shoot_132_8.py:34` usan `tests/screenshots`; el resto `shots`/raíz | Un solo `tests/e2e/artifacts/` ignorado en `.gitignore`; `screenshot_path` debe devolver ruta dentro de artifacts |

### 3.2 Archivos fuera de lugar (S3)

| Ruta | Por qué está fuera de lugar | Destino propuesto | Severidad |
|---|---|---|---|
| `gymlab-app/test_*.png` (27 locales ignorados) | Artefactos de `e2e_utils.screenshot_path` caen en la raíz de la app | `tests/e2e/artifacts/` (ignorado); corregir helper | **Media** |
| `tests/screenshots/` (31 locales ignorados: `01_home.png`, `f123/`, `f70-emulator*/`) | Evidencia vieja de pruebas manuales; solo `test_ux.py` y `shoot_132_8.py` apuntan ahí; `f70-emulator*`/`f123` sin test que las genere | Mover a artifacts o descartar; no versionar | **Baja** |
| `tests/e2e/scripts/verify_*.py`, `smoke_emulator.py` | Verificación manual nativa (requiere emulador/`adb`) conviviendo con helpers de la suite | `scripts/manual-native/` o documentar en `docs/`; fuera de `tests/e2e/scripts/` | **Baja** |
| `tests/e2e/scripts/check_manifest.py`, `shoot_132_8.py` | Utilidades one-off de build/capturas sin referencias en tests | Archivar en `scripts/` o eliminar tras revisión | **Baja** |
| `tests/unit/domain/seedQuality.baseline.ts`, `seedQuality.rules.ts` | Helpers de test dentro de `domain/` (no son tests; `include` los ignora) | `tests/unit/helpers/` | **Baja** |
| `tests/unit/notificationsWiring.test.ts` | Único test en la raíz de `unit/`; los demás están por carpeta temática | `tests/unit/guards/` junto a `telemetryIdentityGuard`/`metaKeys`/`scripts` guards | **Baja** |
| `tests/__init__.py`, `tests/e2e/scripts/__init__.py` | No hay pytest; `__init__.py` solo aporta paquete Python | Mantener si se usa como paquete; si no, retirar en limpieza | **Baja** |
| `tests/e2e/scripts/e2e_utils.py`, `seed_locale.py`, `with_server.py` | Correctos en `scripts/` pero mezclados con one-offs; nombres poco distinguibles | `tests/e2e/helpers/` con `fixtures/` al lado | **Baja** |

### 3.3 Layout unificado propuesto (no ejecutado)

```text
gymlab-app/tests/
  unit/                         # se mantiene; tests + helpers/ para *.baseline/rules
    guards/                     # notificationsWiring, telemetryIdentityGuard, metaKeys, fonts
  e2e/
    helpers/                    # with_server.py, e2e_utils.py, seed_locale.py, seed_*.py
    fixtures/                   # migration-seed.html (ya usado)
    artifacts/                  # único destino de screenshots (gitignored)
    archive/                    # sondas one-off (dom, dom2, cache, full, modules, serve, ux)
    test_*.py                   # suite vigente; seeds F158 en achievementClaims
  # android/app/src/{test,androidTest} se queda donde está (cross-ref 02)
```

## 4. Brechas de cobertura

- **Cruce con `docs/auditoria-2026-12/03-src-datos-dominio.md` §2.6 / H20 (no recomputado):** 64 de 265 archivos de `src` no-UI no tienen test que los importe directamente (data 36, domain 15, lib 3, store 7, app 1, config 1, worker 1). Riesgo priorizado allí: `data/repositories/dexie/base.ts` + 13 repos sin test directo (`benchmarkRepo`, `bodyMeasurementRepo`, `bodyWeightRepo`, `exerciseNoteRepo`, `foodRepo`, `guideRepo`, `mealRepo`, `paperRepo`, `periodizationRepo`, `prRepo`, `skinfoldRepo`, `socialRepo`, `workoutTemplateRepo`), `data/healthBackgroundBridge.ts`, `data/healthBackgroundPreference.ts`, `store/equipmentStore.ts`, `store/activeWorkout/*` (6 slices), `domain/session.ts`, `domain/autoPeriodization.ts`, `domain/periodization.ts`, `domain/journalInsights.ts`, `lib/body-paths.ts`, `lib/buzz.ts`, `lib/feedback.ts`.
- **UI (T5, `docs/auditoria-2026-12/04-src-ui.md`):** fuera de este alcance; en `tests/unit` solo hay 5 tests de páginas y 5 de `app/`. El smoke e2e `test_f103_smoke.py` cubre todas las rutas con DB vacía, pero no corre en CI.
- **F158:** hay buena cobertura unit (`achievementClaims`, `achievementClaimRepo`, `achievementClaimsBootstrap`, `backupClaims`) y e2e (`test_f158_claims.py`, `test_t11_acumulacion.py`, `test_f84b_pasos.py` actualizado), pero 2 e2e siguen asertando meta legacy y 25 dependen del import único; no se ejecutan en CI.
- **CI:** 114/115 e2e y los 18 tests Android quedan fuera; no hay job Gradle ni medición de cobertura (`@vitest/coverage` no instalado). Riesgo de podredumbre de los e2e y de que los tests Android no protejan el release.
- **Config:** sin `vitest.config.*`/`setup` global; sin config de Playwright/pytest; los e2e son scripts ad-hoc con `E2E_PORT` y `localhost`.

## 5. Lista priorizada de acciones (propuesta, no ejecutada)

### P1 — Alta

1. **Arreglar los e2e rotos por F158:** `test_t2.py:129-137` y `test_f127_tour_logros.py:103-105` deben leer `achievementClaims` (`claimKey`/`achievementId`) en lugar de `meta.unlockedAchievements`; en `test_t2.py:21` limpiar `achievementClaims` además de meta. En `test_f112_reset.py:195` asertar que `achievementClaims` quedó vacío y conservar la comprobación de meta legacy nula.
2. **Decidir política de la suite e2e:** 114/115 no corren en CI; definir un subconjunto smoke ejecutable (con `with_server.py`) o marcar explícitamente los obsoletos. Sin esto los e2e (incluidos los F158) no protegen nada.
3. **Sacar/archivar las 7 sondas one-off** (`test_cache.py`, `test_dom.py`, `test_dom2.py`, `test_full.py`, `test_modules.py`, `test_serve.py`, `test_ux.py`): no tienen asserts ni exit code; `test_dom.py:11`/`test_full.py:14` solo imprimen FAIL. Mover a `tests/e2e/archive/` o borrar tras revisar.

### P2 — Media

4. **Migrar los 25 seeds e2e que dependen del import legacy** a `achievementClaims` (patrón de `test_f84b_pasos.py:85-87` + `READ_CLAIMS_JS`) o, como mínimo, dejar un seed de supresión mínimo y explícito; retirar `achievementCounts`/`achievementSnapshot`/`collectibles` legacy donde ya no se usen.
5. **Unificar harness e2e:** centralizar `indexedDB.open`/seeds (71 archivos), `dismiss_overlays` (15) y salida `sys.exit` en `tests/e2e/helpers/`; aprovechar `e2e_utils.py`/`seed_locale.py`/`with_server.py`; reducir los 807 `wait_for_timeout` con locators/`expect`/`wait_for_function`.
6. **Corregir artefactos visuales:** cambiar `e2e_utils.py:30-33` para escribir en `tests/e2e/artifacts/` (ignorado) en vez del CWD; consolidar `tests/screenshots/`, `tests/e2e/shots/` y `tempfile/opencode`; dejar un único `.gitignore`.
7. **Reducir tests de inspección de fuente:** convertir a tests de comportamiento los que hacen regex sobre implementación (`sessionLeaveReset.test.ts:21-24`, `ejerciciosSticky`, `entrenoTabWindow`, `statsSetsSingleLayer`, `statsTabsLazy`, `f120*Regression`, `homeDataSharing`, `achievementsDataSource`); conservar como guardrails explícitos solo los de arquitectura/seguridad (`telemetryIdentityGuard`, `metaKeys`, `notificationsWiring`, `fontsSelfHosted`, `spanishRegister`, `seedQuality`).
8. **Estabilizar esperas unit:** usar `vi.useFakeTimers()`/`setSystemTime` donde aplique (`achievementVariantCelebration.test.tsx:98`, `useHealthSyncHost.test.ts`, `useWidgetHosts.test.tsx`, `notifications.test.ts`); revisar `Date.now()`/`new Date()` sin reloj fijado.
9. **Separar config de test:** valorar `vitest.config.ts` + `tests/setup` (jsdom/fake-indexeddb) o mantener `vite.config.ts` documentando el contrato; hoy no hay setup común.

### P3 — Baja

10. **Deduplicar unit:** resolver los 11 títulos repetidos (empezar por `catalogRuntime.test.ts` vs `manualMuscles.test.ts`, `countdown`/`roundTimer`/`warmup`, `prs`/`setStats`); eliminar expects redundantes `getByText(...).toBeTruthy()` y el placeholder `expect(true)` de `characterizationH1H17.test.ts:160`.
11. **Revisar/retirar tests solapados F75–F77** (`test_f75.py`, `test_f75_verify.py`, `test_f76.py`, `test_f77.py`) si F93/F105/F132 ya cubren su contrato.
12. **Ordenar archivos:** mover helpers `seedQuality.*` a `tests/unit/helpers/`; agrupar guards en `tests/unit/guards/`; separar scripts manuales nativos de helpers e2e en `tests/e2e/scripts/`; decidir si sobran `tests/__init__.py` y `scripts/__init__.py`.
13. **Android (coordinado con 02):** corregir/eliminar `ExampleUnitTest.java`/`ExampleInstrumentedTest.java` (`com.getcapacitor.myapp`), renombrar los 3 tests “Probe” y evaluar llevar los tests JVM a CI.
14. **Cerrar brechas H20:** priorizar repositorios sin test directo y helpers de `lib`/`store` según `03-src-datos-dominio.md` §2.6/H20; evaluar añadir cobertura cuando se decida política de CI.

---

*Documento generado en modo auditoría (S5). Solo se creó `docs/auditoria-2026-12/05-tests.md`; no se modificó código, tests, config ni git.*
