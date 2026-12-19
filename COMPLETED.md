# GymLab — Fases Completadas (Archivo)

> Archivo de fases **100% cerradas** y de los ítems ya resueltos de fases que siguen abiertas.
> Las fases con pendientes o por revisar están en `PLAN.md`.
> Última actualización: 2026-12-11 | Tests (última corrida registrada): 2639 passed + 1 skipped (296 archivos) | Build: limpio

---

## Era 1 — MVP (Fase 0–7)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 0–7 | MVP completo | Arquitectura modular, domain puro, DX excellence, TDD, PWA, 60+ tests |
| 8 | Capacitor Android | Build Android con hot-reload |
| 9 | Content archive | Archivos de contenido estático |
| 10 | Domain v2 | Modelos de dominio extendidos |
| 11 | Catálogo ampliado | +500 ejercicios, seeds importados |
| 12 | Guías | Guías de ejercicio con texto |
| 13 | Calendario | Vista de calendario de sesiones |
| 14 | Anillo de progreso | Visualización circular de stats |
| 15 | Dummy + fatiga | Señales de fatiga y dummy data |
| 16 | UX sesión | Mejoras UX en sesión de entrenamiento |
| 17 | Rutinas custom | Creación y edición de rutinas |
| 18 | Cimiento red social | Base para funciones sociales |
| 19 | Mini-calendario | Calendario compacto en home |
| 20 | Modo noche/día | Tema claro/oscuro completo |

## Era 2 — Utilidad (Fase 22–30)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 22 | Ajustes, unidades | Sistema de ajustes con unidades métricas/imperiales |
| 23 | Catálogo búsqueda | Búsqueda y filtros en catálogo de ejercicios |
| 24 | Sesión inteligente | Sugerencias y autocompletado en sesión |
| 25 | Builder avanzado | Editor de rutinas drag-and-drop |
| 26 | Progreso, PRs | Tab de progreso y récords personales |
| 27 | Backup + PWA | Exportación de datos y Progressive Web App |
| 28 | Catálogo JSON | Catálogo basado en archivos JSON |
| 29 | Dummy rojo + a11y | Estados de error y accesibilidad |
| 30 | Capacitor Android (v2) | Build Android mejorado |

## Era 3 — Calidad UI/UX (Fase 31–37)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 31 | Pasadas mobile-app-ui-design | Auditoría con metodología mobile-app-ui-design |
| 32 | Tier S restante | Pantallas prioritarias pulidas |
| 33 | Tier A content→seeds | Contenido movido a seeds reutilizables |
| 34 | Tier B utilidad media | Pantallas de utilidad media mejoradas |
| 35 | 5 paletas | Sistema de 5 paletas de color |
| 36 | Asistente de carga | Sugerencia de peso automática |
| 37 | Insights de progreso | Panel de insights y tendencias |

## Era 4 — Auditoría + Performance (Fase 40–50, parcial)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 40 | Pulido sesión | UX de sesión refinada |
| 41 | Medidas corporales | Tracking de medidas corporales |
| 42 | Tab Estadísticas | Pestaña de estadísticas completa |
| 43 | Animaciones + mejoras UX | Animaciones fluidas y micro-interacciones |
| 44 | Onboarding datos útiles | Onboarding que captura datos relevantes |
| 45 | i18n completa | Internacionalización es/en completa |
| 47 | DRY | Eliminación de código duplicado |
| 48 | Muñeco 3D | Visualización 3D del cuerpo humano |
| 49 | Clean UI | Limpieza visual general |
| 50 | Premium Chart System | Sistema de gráficos premium con Recharts |

> **39** (Lote D) y **46** (U3) tenían subtareas opcionales P3; quedaron archivadas en «Subtareas opcionales (P3) en fases cerradas» (más abajo).

## Era 5 — Funciones Premium (Fase 51–62)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 51 | Journal de sesión | Diario de notas por sesión |
| 52 | Recovery Score | Score de recuperación post-entrenamiento |
| 53 | Notificaciones push | «Push» de la PWA con la Web Notifications API — nunca funcionó en el WebView nativo; reemplazada por las notificaciones locales del SO (F96/F111). No hay push remoto |
| 54 | Vista semanal | Vista semanal de entrenamiento |
| 55 | Resumen semanal | Resumen automático semanal |
| 56 | Dashboard progreso | Dashboard completo de progreso |
| 57 | Detección estancamiento | Detección automática de plateau |
| 58 | Comparación yo del pasado | Benchmark contra rendimiento pasado |
| 59 | Proyección objetivos | Proyección de alcanzar objetivos |
| 60 | Workout timer | Cronómetro de entrenamiento |
| 61 | Rest timer | Timer de descanso configurable |
| 62 | Calentamiento guiado | Flujo de calentamiento guiado |

## Era 6 — Cerradas sin pendientes (63, 64, 65, 66, 67, 68, 69, 70, 72, 74, 75, 77, 79, 82, 83)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 63 | Sugerencias inteligentes en sesión | Sugerencia por serie con auto-apply de peso; e2e `test_f63_suggestions.py` (ALL OK) |
| 64 | Repetir último workout | Reutilizar la última sesión rápida |
| 65 | Templates de sesión rápida | 5 plantillas built-in con flujo guiado, enlazadas a ejercicios reales del catálogo (F93 #22) y verificadas en emulador (33/33 checks, 0 pageerror). **Crear/editar/eliminar templates custom: NO HECHO** — removido de la UX en `0e28071` (el formulario no funcionaba en PWA) y no se rehízo; la persistencia Dexie `workoutTemplates` (v11) y 11 claves i18n quedan sin uso. Cierre por decisión del usuario (2026-09-22) |
| 66 | Selector por equipamiento | «Mi equipamiento» multi-selección que filtra el catálogo; e2e `test_f66_equipamiento.py` (ALL OK) |
| 67 | Planificador por objetivo + equipamiento | Equipamiento derivado, plan generado contra el catálogo, `PlanificadorPage` + ruta `/rutinas/planificador`; verificado en emulador por CDP y con review **APROBADO** (lineage `review-336782e7c5d7f7e2`) |
| 68 | Retos dinámicos adaptativos | 10 retos predefinidos (frecuencia, volumen, PR, consistencia) con barra de progreso, duración por reto y tabs accesibles; recompensa con el logro «Primera meta» (`primer-reto`) al completar un reto — conteo histórico `countEverCompletedChallenges`; 3 fixes reales tras revisión a fondo en emulador. Sin e2e propio; commits sin ciclo de review (tooling RDD bloqueado + declinación explícita del usuario) |
| 69 | Comparativa de sesiones (rediseño) | Orden cronológico anterior→posterior, 11 métricas + calorías estimadas (MET × peso × duración) como 12ª métrica; e2e `test_f69.py` ALL OK y emulador por CDP (107→160 kcal); review del rediseño **APROBADO** (lineage `review-e263f790da52d942`); el incremento de calorías quedó sin review por un defecto de runtime del transporte de review |
| 70 | Benchmark tests de fuerza | 4 compuestos (sentadilla, banca, peso muerto, press militar) con 1RM estimado (Brzycki) + percentil/nivel/gauge (F71) y tracking de mejora; tabla Dexie `benchmarkResults` (v6) + `BenchmarkTests`/`BenchmarkEvolutionChart`. Revisión 2026-09-22 en emulador por CDP (ALL OK: 0 chips en vacío, 1 con test vencido, stat del gráfico 123.8 kg, 0 pageerror) + 3 cierres de revisión (chip sin datos, redondeo del stat y 37 tests de dominio nuevos) con review **APROBADO** (lineage `review-1d0f3c1ece671c3c`; 2 advisory no bloqueantes). Sin e2e propio; fixes en `b9ca2fd` |
| 72 | Periodización visual | Mesociclos con drag & drop + auto-sugerencia (`autoPeriodization.ts`) |
| 74 | Balance push/pull/pierna | Análisis de balance entre patrones de movimiento |
| 75 | Exportar sesión como imagen | Resumen de sesión en canvas 1080×1080 con 3 plantillas (classic/hero/compact), nombre del entrenamiento y PRs reales por ventana; share nativo con fallback a descarga; e2e `test_f75.py` ALL OK (2026-09-25). La validación en teléfono físico (foto en móvil real) queda en la lista de validación física de `PLAN.md` |
| 77 | Suplementación | Tracking de suplementos |
| 79 | Fotos de progreso | Captura por ángulo (frente/lateral/espalda, resize 800 px), timeline y eliminación; tabla Dexie `progressPhotos`; evolucionada por F106 (cámara/galería nativas + comparador en página propia). La validación en teléfono físico (foto en móvil real) queda en la lista de validación física de `PLAN.md` |
| 82 | Calculadora Navy | Calculadora de grasa corporal (método Navy) |
| 83 | Checklist de técnica (panel de referencia) | Checklist visual de 3-5 puntos clave por ejercicio en la sesión: 20 patrones por slug/grupo (`src/domain/techniqueData.ts`) + fallback a pasos derivados para las 873 fichas, con tips/warnings (F93 #20: `459db61`, `819bf89`, `013e877`). La interacción con checks era efímera (`useState` local) y se retiró a propósito en `64081b9`: el panel quedó como referencia. El ítem «persistir puntos completados por sesión en Dexie» se cierra como **obsoleto** por decisión del usuario (2026-10-08) — no se persisten checks ni hay superficie de traza; el [x] histórico «Persistir última sesión mostrada» era stale (el panel siempre fue de apertura manual). Archivada 2026-10-08 |

> Nada pendiente en esta era: **83** archivada 2026-10-08 (cierre como obsoleto). (73 archivada 2026-10-08; solo queda su validación física.)

## Era 7 — Cerradas (84, 85, 86, 87)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 84 | Wearables / contador de pasos (84a–84g) | Contador de pasos completo: **84a** dominio+datos (`dailySteps` v13, `stepsTracker`, 8 logros), **84b** dashboard `/pasos` (anillo, stats, semana, heatmap, logros, registro manual; e2e `test_f84b_pasos.py`), **84c** puente de salud HealthKit/Health Connect (`stepsFusion`/`healthBridge`/`stepsSync`; evolucionado por F108: permiso único al inicio, sync global, refresco 3 s), **84e** integraciones (recovery con factor pasos, reto «Camina 10k», calorías ajustadas) — **2026-10-08**: auto-log en bitácora descartado por obsoleto y, en su lugar, sheet post-entreno recuperado (fix de la regresión F86 del refactor del 26-ago) + nota de sesión unificada en `Workout.notes` (migración Dexie v15, edición inline en el detalle; 2 reviews approved+acknowledged; commits `97092d7`…`c61b9f0`), **84f** 8 logros de pasos (unificados a medallas por F109), **84g** limpieza; **84d** widget nativo Android (2026-10-09): «GymLab · Steps» 2×2 (STEPS/pasos/«of 10,000»/barra/%) + «GymLab · Steps mini» 2×1, push al escribir datos (debounce 1 s) + respaldo del sistema cada 30 min, verde `#22C55E` al cumplir meta, tap → `/pasos` (deep link), day-guard; E2E en emulador completo (21 screenshots) y reviews RDD por candidato + review final de branch; commits `503758f`…`26429cb`. Verificado 2026-10-08 en main: `npm test` 139/1403, smoke F103 43/43 rutas, e2e f98/f95/f105 ALL OK |
| 85 | Drag-and-drop builder | Builder de rutinas con drag-and-drop |
| 86 | Limpieza DRY split | Segunda pasada DRY post-reestructuración |
| 87 | Testing pantallas estrechas | Tests E2E en 375×812 (mobile-first) |

> **84**: completa. **84d (widget nativo, Android)** implementada y cerrada 2026-10-09 (commits `503758f`…`26429cb`; E2E en emulador completo: colocación de widgets, push, verde al cumplir, broadcasts, deep link warm/cold y day-guard; reviews RDD por candidato approved + acknowledged + review final de branch; endurecimientos **resueltos** en los lotes 27–29 y 32 (2026-10-13/14) — batch `84d.followups` completo; la sección «Seguimiento de reviews» de `PLAN.md` quedó **CERRADA** y archivada acá — ver «Seguimiento de reviews — resueltos y cerrados»). iOS sigue bloqueado (sin macOS).

## Era 8 — Legal + Auditing (89, 91, 92)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 89 | Términos y condiciones | T&C + Privacidad con legal.ts compartido |
| 91 | Reestructuración datos | Reorganización del domain layer |
| 92 | Auditoría páginas | Auditoría completa de todas las páginas |

## Era 9 — Fotos de progreso (106)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 106 | Fotos de progreso: cámara + comparador | Cámara y galería nativas (`@capacitor/camera@8.2.4` + sheet de fuente) en fotos de progreso y avatar; «Guardar en galería» con álbum propio (`@capacitor-community/media@9.1.0`; web = descarga); comparador en página propia `/progreso-fotos/comparar` (vista dividida A/B + alternar, i18n es/en). e2e `test_f106_camara/guardar/comparar.py` ALL OK y emulador (la ruta multi-segmento monta; foto verificada en la galería del dispositivo). Reviews nativos APROBADOS: `review-b630ad191031c12c` (T1), `review-8a38b0487553b6fd` (T2), `review-c6c44ed570fff762` (T3), `review-11e11256c0cf5b0e` (fix e2e). Commits `253f898`, `bf51738`, `e1282f2`, `2e16eba` |

## Era 10 — Cierres 2026-09 (66/67-pulido, 71, 76, 78, 80, 88, 90, 95, 96, 97, 98, 99, 101, 102, 104, 105, 107, 108, 109, 110, 111, 112, 113, 119)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 66/67 · pulido | Pulido de la rutina guiada por equipamiento (duración, días coherentes, rediseño visual) | Duración elegible (estimador + ajuste ±5 min aplicado siempre; chips 30/45/60/90 con default del onboarding), seed curado sin grupos en días consecutivos (test de coherencia con 32 exenciones documentadas, `SEED_VERSION '23'`), generador con split de 2 días / reorder de 4 / dedupe cross-day, dirección A en planificador y resumen (cards de día con músculos y `≈ N min`), advisories R3-001/002/003. SDD completo: 7 tareas + review final de fase (1 Critical corregido en fix wave). Verificado: `npm test` 96 archivos / 1071 tests, build limpio, e2e `test_f66_f67_planificador.py` + `test_f66_f67_rutina_guiada.py` ALL OK. Commits `6e8d7bb`…`229fc65` |
| 71 | Estándares de fuerza (percentiles) | `strengthStandards.ts` con datos reales (IPF/USAPL) + `StrengthGauge` (percentil por peso/sexo/edad), i18n es/en. Sin test dedicado propio: su percentil/gauge ya se integra en los benchmarks de F70 (archivada). Aprobada por el usuario (2026-09-26) |
| 76 | Nutrición | Domain `nutrition.ts` + tabla `mealEntries` + repo/hook + `/nutricion` (resumen diario, formulario, historial, integración TDEE); revisión UX mobile (Playwright 390×844). Tests: `nutrition.test.ts` + e2e `test_f76.py`. Aprobada por el usuario (2026-09-26) |
| 78 | Logros extendidos | +15 logros (cardio, volumen, rachas, metas) + `/logros` + chapas en el perfil; cobertura por las suites de logros (`achievements`/`achievementProgress`) y los e2e de chapas (F93 #16 / F95). Aprobada por el usuario (2026-09-26) |
| 80 | Smart Routines (rutinas adaptativas) | Toggle «Adaptativa» + sugerencias de peso al iniciar día + conexión con la periodización. **Superseded por F97**: el motor `adaptiveRoutine` fue retirado al unificar la carga en `recommendLoad`. Aprobada por el usuario (2026-09-26) |
| 88 | Rutinas predefinidas clonables | UI de edición (clonar → editor), editor de días y de ejercicios (drag & drop), guardado como «mi rutina», badge «Basada en…», persistencia en el mismo esquema, tests de dominio + flujo. Convención: i18n EN del seed verificada al 100% (`ROUTINES_EN` 68/68, `ROUTINE_DAYS_EN` 220/220; cada rutina/día nuevo suma su clave EN). Aprobada por el usuario (2026-09-26) |
| 90 | Tooltips de ayuda contextuales | `InfoTip` accesible (foco, cierre, 44 px) + catálogo central de ayudas (`help.*`) + tooltips en estadísticas, Recovery Score (rangos reales 0–39/40–69/70–100), Deload (copy corregido al 10%) y RIR/RPE (90.6; 90.5 descartado por decisión). Cadena `9591af3`…`c83b2e1` con verificación y emulador; el review RDD no completó (transporte roto) — cierre explícito del usuario |
| 95 | Gamificación y celebración | Celebración ampliada + variantes de chapa por re-logro (F95.1), foto de sesión estilo Strava con 3 plantillas (F95.2) y progreso de logros con barras accesibles (F95.3; hoy 16 ids, F68 sumó `primer-reto`). Commits `a6e4e0f`…`7111fe0` (+ `5ca6675` seeds e2e). Re-verificada (2026-09-27) en worktree aislado (`f95-verificacion`, HEAD `deb7ca4`): `npm test` 96 archivos / 1071 tests, `npm run build` limpio y e2e `test_f95.py` ALL OK (6 contextos, 0 errores de consola). Salvedades: haptics y confeti animado en modo normal sin aserción automatizada directa (cobertura estructural; reduced-motion sí cubierta por e2e); chapas del perfil sin cobertura e2e (solo `/logros`); arte IA de F94 diferido (no bloqueante, variantes CSS-first); `guias-completas` incompleta hasta que exista señal de guía completada (target dinámico, por diseño). Cierre con salvedades aceptado por el usuario (2026-09-27) |
| 96 | Timer, descanso y feedback físico: deadline, modo Auto, formato y alerta nativa | Cuenta atrás por deadline absoluto (`src/domain/countdown.ts`), descanso en curso persistido y reconciliación al volver (`visibilitychange`/`appStateChange`/rehidratación); modo **Auto** pegajoso (`src/domain/restSelection.ts`: preset explícito > `restSec` de rutina > heurística); formato `TimeFormat` (`clock`/`mm:ss`/`seconds` + ajuste en Ajustes) y haptics unificados (`src/lib/haptics.ts`); alerta nativa del SO vía `@capacitor/local-notifications` (id 9601; en web no-op con techo declarado). Re-verificada (2026-09-27) en worktree aislado: `npm test` 96 archivos / 1071 tests, `npm run build` limpio y e2e `test_f96_timer.py` ALL OK (5 escenarios). **Alerta nativa verificada en emulador API 37 (2026-09-27) con el proceso muerto** (`am kill`): el SO arranca el proceso solo para entregar la alarma (`Start proc … for broadcast TimedNotificationPublisher`) y publica la notificación (`id=9601`, «Rest finished»); dispara exacta (2 ms) con `SCHEDULE_EXACT_ALARM` allow y con el appop default cae al fallback inexacto (+29,5 s), sin duplicados al reanudar. Queda el smoke en dispositivo físico (F111 / validación de release) |
| 97 | Data unificada y sugerencias de carga | Parser decimal compartido `parseDecimal`/`DecimalInput` (coma y punto, nunca coacciona a 0) en sesión, calculadoras, medidas, ajustes e importación CSV; mensajería de descanso unificada (`restAdviceMinutes` sobre `calcRestRecommendation`); motor único de carga `recommendLoad` (media del top-set de las últimas 5 sesiones → sesión viva → PR; RIR que sólo des-amplifica; redondeo a placa y PR como techo estricto con `capped`). Re-verificada (2026-09-27) en worktree aislado: `npm test` 96 archivos / 1071 tests, `npm run build` limpio, 8 archivos unit de F97 (85 tests), e2e `test_f63_suggestions.py` ALL OK (13 checks, incl. F97.2/97.3/97.5) y regresión `test_f96_timer.py` ALL OK; seed del e2e reparado (el modal de F68 lo bloqueaba) con review nativo APROBADO `review-a8b86485703429f9`. **Smoke del teclado decimal en WebView (dispositivo real) y de la importación CSV con archivos reales sin verificar**: encolado a la validación de release |
| 98 | UX de la sesión activa: notas, sugerencia por bloque, picker de dos zonas, Enter y borrado con recálculo de PRs | Notas de sesión (`SessionHeaderNote`; debounce 400 ms + flush en `pagehide`, snapshot `notes`), chip de sugerencia por bloque (`useBlockSuggestions` + `SuggestionChip`; retiro del overlay y del gate de ≥2 series), filas selectoras de dos zonas (`ExercisePicker` en sesión/builder/GoalSetter + alta desde catálogo con `RoutineDestinationSheet` y undo), cadena de foco con Enter (`DecimalInput` + `setInputChain` puro + `resolveDraftCommit`, sin ceros), `SetRow` en dos líneas dentro de 343 px sin scroll horizontal, y borrado de sesión con `ConfirmSheet` + cascada transaccional (`workouts`/`workoutSets`/`sessionJournals`/`prs`) + recálculo idempotente de PRs (`bestPRFromSets`). Re-verificada (2026-09-27) en worktree aislado: `npm test` 96 archivos / 1071 tests, `npm run build` limpio y e2e F98 5/5 ALL OK (notas, cadena de foco, picker, borrado, memo). **Smoke en dispositivo real sin verificar** (teclado real con `enterKeyHint`, ergonomía de la cadena y fila en force-mode a 375 px): encolado a la validación de release; sdd-verify formal no ejecutado. Commits `7248bed`…`5ca6675` |
| 99 | Home y layout | Selector de día en el hero (99.1): «Empezar» abre siempre `DaySelectorSheet` (patrón `RoutineDestinationSheet`, filas de 44 px, cierre por backdrop/X/Escape) y botón «Cambiar día» solo sin sesión activa; días sin ejercicios filtrados en dominio puro (`selectableDays`/`resolveDayStart` + `useRoutineDaysWithItems`) y flujo de día vacío con `ConfirmSheet` + `EmptyDayToast` sin crear sesión. Landscape (99.2): manifest PWA `orientation: 'any'` + escalera del shell `max-w-lg`→`2xl:max-w-7xl` (`overflow-x-clip`) + hero `landscape:p-4`. Re-verificada (2026-09-27) en worktree aislado: `npm test` 96 archivos / 1071 tests, `npm run build` limpio (PWA v1.3.0), `check_manifest.py` OK y e2e `test_f99_home_layout.py` ALL OK (A.9/A.10/A.11 + 6 buckets landscape + TabBar). **Smoke nativo en emulador Pixel_10 (API 37)**: rotación real a landscape 923×411 con shell 768 px (md) centrado, sin overflow y hero p-4; selector de día (3 filas, día vacío ausente, fila de 44 px, cierre por Escape) y ruta multi-segmento `/calculadoras/imc` OK; 0 pageerror. sdd-verify formal no ejecutado (la change nunca se persistió; la verificación local + smoke es la evidencia de cierre). **Smoke en teléfono físico y PWA standalone instalada: encolados a la validación de release.** Commits `53c77dd`…`f1291e1`. Aprobada por el usuario (2026-09-27) |
| 104 | Gráficos: selección de barras + test de fuerza | Bar charts: fuera el fondo gris del cursor del tooltip de Recharts (`cursor={false}` en los 5) y barra activa con borde de alto contraste (`activeBar` con `colors.fg`, 2.5px — claro en tema noche / oscuro en día; ajustado tras feedback visual; verificado a 390 y 320 px sin overflow). Gauge de fuerza: bandas alineadas a los umbrales reales de nivel (helper puro `gaugeLayout.ts`: `[0,p50) [p50,p75) [p75,p90) [p90,maxVal]` + etiquetas centradas sobre su banda; el dominio `getStrengthLevel` era correcto) con e2e `test_f104_gauge.py`. e2e `test_f104.py` ALL OK; `npm test` 97 files / 1075 tests. Reviews APROBADOS: `review-4af04f03fc14f377` y `review-2234e3f2f02cab1e` (3 findings no bloqueantes cada uno; completados vía CLI con `OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=200000`). Commits `4a5094d`…`18167ed` (7; borde final `0ccac21`+`18167ed`) |
| 105 | Compartir sesión: share nativo real, guardar en galería y resumen sin recorte | El botón Compartir deja de ser un no-op en nativo: `@capacitor/share` + `@capacitor/filesystem` (v8) escriben el PNG de la tarjeta al `Directory.Cache` (base64 sin `encoding` — el camino binario documentado de v8, confirmado contra la doc oficial, la impl web y los issues del plugin) y abren el chooser de Android; en web `canShare` + fallback a descarga con `AbortError` distinguido de fallo real; «Descargar» pasa a «Guardar en galería» reusando `saveToGallery` (álbum «GymLab»); lógica pura en `src/lib/shareImage.ts` (13 tests). Layout: el recorte a 360 px era el `SwipeRow` del carrusel de stats (desbordaba 12 px por lado, medido) → `max-w-full` en su root + `w-full` en el bloque de compartir, con e2e nuevo `test_f105.py` (encaje a 360 + fallback a descarga). Verificado: `npm test` 101 files / 1114 tests (post-rebase sobre main), `npm run build` limpio, e2e F105/F75/F95 ALL OK (`--port 5181`) y **emulador Pixel_10**: chooser real con la tarjeta renderizada, `gymlab-<fecha>.png` en la galería del dispositivo (MediaStore), 0 `pageerror` y `navigator.share`=undefined en el WebView (confirma el diagnóstico). Review: 4/4 lentes capturados; cierre parkeado en `correction_required` por un falso positivo verificado del lente reliability (R3-001: el enum v8 no expone `Encoding.Base64`) con delta honesto aplicado (comentario + test de regresión del contrato) y decisión explícita del usuario ante la infra flaky. Commits `34c067f`, `51a6a87`, `9d83baa`, `0baf5fd`, `0881cf0`. |
| 107 | Icono y splash Android sin zoom, en negro y nítidos | Icono adaptativo con inset restaurado y foregrounds a 108dp regenerados desde `logo.svg`; splash de arranque 100% negro `#121214` (theme de launch + 11 PNG). Verificado en emulador API 37 (CDP: `root_children 1`, 0 pageerror). Commit `4dba4cf`. Aprobada por el usuario (2026-09-26) |
| 101 | Onboarding guiado: tour, tips de primera vez y fix del wizard | Tour guiado híbrido (overlay con spotlight sobre la UI real, 8 pasos con navegación guiada, Skip/Escape y arranque único tras «Empezar D1»; `1dc041f`/`102c0c4`), replay desde Ajustes → Ayuda con toggle de consejos (`09b2959`), tips de primera vez por apartado con sellado «visto» (`cac0111`) y wizard con scroll por gesto real en pantallas chicas (`5885e98`). El e2e de cierre destapó dos carreras de `SectionTipHost`/`TourOverlay` (el cierre del tour pisaba las secciones cubiertas y el tip aparecía con el tour abierto), corregidas en T8 con merge de lo último persistido + gate imperativo del store. Verificado: `npm test` 99 archivos / 1097 tests, `npm run build` limpio, e2e `test_f101_tour.py` + `test_f101_wizard_scroll.py` + `test_f44.py` ALL OK (`--port 5179`) y smoke nativo en emulador-5554 (0 pageerror; tip=0 durante el tour; las 5 secciones cubiertas marcadas; rutas multi-segmento montan; el IME flotante del AVD deja la validación completa del teclado para release). Commits `1dc041f`…`cac0111` + `6ca19c3` (cierre T8). **Pulido 2026-10-02 (commits `1a42cee`…`3410693`):** arranque del tour garantizado al cerrar el onboarding (el tip ya no le gana la carrera), foco robusto de `useTourAnchor` (ancla tardía, desconexión, re-medición, sin fantasma), anclas re-scopeadas (logros→primera medalla, rutinas→acciones/filtros, stats→tablist, más→enlaces, home-start estable), tour **8→13 pasos** (calendario, objetivos, plantillas, catálogo, frecuencia), copy es-ES neutro para principiantes (sin jerga: fuera RIR/volumen/PRs/periodización) + barrido de voseo del locale `es`, y Ayuda visible en Ajustes sin scroll. Reviews nativos por candidato aprobados + acknowledged; e2e con geometría del spotlight por paso; smoke nativo 13/13 con 0 `pageerror` en emulador-5554. Advisories no bloqueantes parkeados (pending residual en fallo+escape, rama disconnect sin test, e2e sin simular cambio de dueño del ancla de medalla) |
| 108 | Pasos: permiso al inicio y sync al abrir | El permiso de Health Connect se pide **una sola vez** en el primer arranque usable (wizard de onboarding fuera de pantalla) con `checkPermission()` sin diálogo; controlador global `healthSyncController` (estado único + dedupe `inFlight`) compartido por `AppShell` y `/pasos`; sync `auto` al abrir y al volver a primer plano (una consulta incremental por evento, sin timers en segundo plano ni batería extra — Health Connect ya acumula con la app cerrada); flag `meta.healthPermissionAskedAt` y reintento manual por el banner de `/pasos`; web degrada a `unavailable` como antes. Review de Gentle AI (linaje `review-b6ff2fbb2fa54c21`): el reviewer **completó** con el workaround sin reinicio documentado (cap de 32k de OpenCode; `OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=200000`) y emitió hallazgos — **R3-001 (CRITICAL, corregido en `949319a`)**: posible segundo diálogo de consentimiento si un reintento manual concluye durante la espera del arranque (ahora se re-chequean permiso y flag tras la espera y el reintento manual persiste el flag); **R3-002 (WARNING, follow-up en PLAN)**. **Cierre parkeado en `correction_required`**: el re-entry del STATUS exact-lineage resuelve 'unrelated' de forma determinista (defecto de infra del store compartido en multisesión; misma clase que F104) — linaje preservado y retomable tras reiniciar OpenCode. Verificado: TDD rojo→verde, `npm test` **97 archivos / 1096 tests**, `npm run build` limpio, e2e `test_f84b_pasos.py` ALL OK. Commits `9587753`, `ee6f292`, `8fc3d09`, `6e0f306`, `949319a` (+ spec `f32a949`). **Validación en dispositivo físico** (diálogo único al arrancar + pasos al abrir/volver sin entrar a `/pasos`): encolada a la validación de release. **Refresco rápido (2026-10-03, `b7b588c`)**: con `/pasos` visible el contador re-sincroniza cada 3 s (loop nativo encadenado, pausa al ocultar y backoff a 30 s; constantes ajustables; refresco silencioso sin parpadeo del banner); review `review-849aa77ac2535884` **approved + acknowledged**; residuales no bloqueantes en PLAN (`108.refresco-rapido-followups`) |
| 111 | Verificar notificaciones | Sistema de notificaciones **locales** (no hay push remoto) verificado de punta a punta en **emulador API 37** (2026-09-27): toggle en Ajustes + diálogo de permiso reales; recordatorio de entrenamiento (**9602**) entregado por el SO con el proceso muerto (`HOME` + `am kill`; **`am force-stop` cancela las alarmas** — no sirve para simular el cierre) y reprogramación por id sin duplicados; descanso (**9601**) a ~7 s del deadline; racha (**9603**) e inactividad (**9604**) con datos sembrados y gate diario; apagado del toggle cancela el 9602; estado denegado correcto. Alarmas exactas denegadas por defecto en API 37 → entrega inexacta (9602 +4m37s; aviso en UI). **Fix de copy nativo** (`8d3f90e`: sin «push» ni «configuración del sitio») + limpieza de la rama muerta `training_reminder`/`isReminderDue` (`b6c123b`); review nativo **APROBADO** (`review-d5b7982b3720ee78`; 1 advisory informativo R3-001). `npm test` 96 archivos / 1068 tests, build limpio. **Smoke en dispositivo físico: pendiente para la validación de release** (decidido en sesión). Mejora futura anotada en PLAN (botón «Abrir ajustes del sistema») |
| 109 | Medallas unificadas y catálogo | Los 8 logros de pasos se unifican al sistema único de medallas (tier, barra de progreso, persistencia y celebración; retro-desbloqueo en cola): `/logros` pasa a ser una sola galería de **36** y `/pasos` muestra medallones (se eliminan `StepAchievementsGallery` y `StepAchievementCard`). **+12 medallas** (nutrición/cuerpo/entreno/cardio/pasos con `deriveMealStats` + 10 medidas nuevas) y **+4 retos** (`pasos-100k`, `cardio-45`, `vol-pierna-5000`, `dias-4`; motor con tipos `pasos`/`cardio` + `muscleGroup`). **Fix `pr-10kg`** (delta desde `workoutSets`; antes siempre 0 por la PK de `prs`). Follow-ups del review (`441a60c`): 11 findings arreglados (keys de memoización, contador histórico de retos, tests) + residuales anotados en PLAN (bug preexistente `prsInPeriod`; WARNING del helper de dismiss del e2e). Deuda declarada: `guias-completas` sigue sin señal (instrumentación futura). Verificado: `npm test` **104 archivos / 1172 tests** (post-rebase sobre main), `npm run build` limpio, e2e `test_f109.py` + regresiones (`f84b`/`f95`/`f93_16`/`t2`) ALL OK (`--port 5179`). Reviews nativos **6/6 aprobados + acknowledged (authority burned)** vía CLI (`OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=200000`; el cap de 32k sigue hasta reiniciar): `review-b4e7208927616e3e`, `review-d54ba1331d4851fb`, `review-3b9b97cf52446954`, `review-e9e9e02b3d7112aa`, `review-7fd052172801b078`, `review-fae8dc0d73c07225`. Commits `b449780`…`606e0ef` (10: spec + plan + fase + follow-ups + cierre); merge ff `72d24f2..606e0ef` |
| 110 | Logger de desarrollo | Logger de consola a **nivel de desarrollo** (no de usuario): política pura en `src/domain/logger.ts` (4 niveles; `error` sale **siempre** — también en prod, preserva logcat — y `debug/info/warn` solo con dev o el flag oculto) + `src/lib/logger.ts` (sink a consola con **gate memoizado** de 3 estados `gymlab.debug` — `'1'` on / `'0'` off / ausente auto; cero I/O por llamada apagada —, payload **thunk** evaluado solo si el log sale y helpers ocultos `window.__gymlabLog` enable/disable/reset/status para CDP). **11 fallos silenciosos instrumentados** (boundary, arranque, quota del entreno activo, guardado de sesión, stepsSync, meta, backup, catálogo —incluido el `res.ok===false` del fix wave—, notificaciones, alerta de descanso, galería) + **log de arranque** `[gymlab:boot]`; mensajes es `[gymlab:categoría]`, sin contenido de usuario. Tests: unit de `domain/logger` + `lib/logger` (memoización, thunk, helpers), stepsSync/galería actualizados y e2e `test_f110_logger.py` **ALL OK** (auto + boot log visibles, `disable()` → reload → silencio real, `reset()` vuelve; puerto propio 5179). Review final whole-branch «With fixes» → fix wave de 1 línea (`catalogLoader` no-ok) revisado y aprobado (0 findings). Verificado post-rebase: `npm test` **106 archivos / 1188 tests**, `npm run build` limpio (PWA v1.3.0; chunk `logger` 0.94 kB). Reviews nativos **7/7 aprobados + acknowledged (authority burned)**: `review-36e2fc0f15e5d1d9` (T1), `review-bcd519b67e4e67fb` (T2, **vía CLI** por el cap de 32k de OpenCode — receta en `~/.gentle-ai/opencode-output-cap-fix.md`), `review-cec01bfb6996d727` (T3), `review-2520cd1088495be5` (T4), `review-ac40bdab0bb78614` (T5), `review-004f3100df38aef9` (T6), `review-bfddc4455df5b7e9` (fix). Commits `5182860`…`72f4351` (11: spec + grilling + plan + T1–T7 + fix); merge ff `84b1da5..72f4351`. Follow-ups non-blocking anotados en las subtareas de PLAN (guard del thunk, tests de fallo de storage, e2e `--mode preview`) |
| 112 | Reset de fábrica y borrado parcial (reconciliación de logros) | **112.1 Reset de fábrica**: sección «Zona de peligro» al final de Ajustes (tras «Datos») con flujo de 3 pasos — sheet informativo (lista de lo que se borra + aviso de sesión activa + backup primario «Descargar backup» + «Continuar sin backup»; la entrega no se verifica: el copy pide guardar el archivo), type-to-confirm `BORRAR` (trim + case-insensitive) con haptics y ejecución busy/error reintentable. Wipe en orden congelado (D4): notificaciones del OS 9601–9604 → stores en memoria (`activeWorkoutStore`, `equipmentStore` y `goalStore.reset()` nuevo) → las **28 tablas reales** de Dexie (`db.tables`, nunca `ALL_TABLES`) en una única transacción `rw` → 7 claves exactas de localStorage + `gymLab-preloadReload` → `window.location.replace('/')` (re-siembra y onboarding solos). Módulo `src/data/factoryReset.ts` con deps inyectables (patrón `workoutDeletion`). **112.2 Borrado parcial + reconciliación global de logros**: el borrado por sesión no cambia (cascada F98.6 re-verificada sin residuos: web ×2, emulador con toques reales e inspección de DB sin huérfanos — el «residuo» percibido eran los logros persistidos); `reconcileAchievementState` pura integrada en `useAchievements` (re-bloqueo de no sostenidos, contadores frescos, chapas retrocedidas, `freshIds` pre-reconciliación, sin flood; pasos/guías intactos) + línea «también se recalcularán tus logros» en el confirm. **Backup**: `ALL_TABLES` 19→28 (+`dailySteps`, `sessionJournals`, `benchmarkResults`, `foods`, `mealEntries`, `supplements`, `progressPhotos`, `workoutTemplates`, `periodizationPlans`; import sin cambios) y entrega nativa por share sheet con `@capacitor/share@8.0.2` + `@capacitor/filesystem@8.1.3` (el WebView de Android no implementa `navigator.share`; el anchor previo era un no-op nativo — hallazgo compartido con F105). SDD completo (spec `e25f878` + plan `a7421be` + 5 tareas subagent-driven): reviews por tarea **5/5 aprobadas** y review final de rama **«Ready to merge»** (0 Critical/Important). Verificado post-merge en main: `npm test` **110 archivos / 1213 tests**, `npm run build` limpio, e2e `test_f112_reset.py` + `test_f112_reconcile.py` ALL OK y smoke en emulador (chooser nativo con `gymlab-backup-2026-09-29.json` en Cache, reset → onboarding + catálogo re-sembrado, 0 pageerror). Commits con `[no revisado]` (transporte RDD caído toda la sesión; 2 lineages abiertos, retomables). Commits `e25f878`, `a7421be`, `64dee86`, `d9e0b25`, `9637fbc`, `71e44f8`, `1762585`; merge ff `31a8090..1762585`. Follow-ups non-blocking en PLAN (`112.followups`) |

| 113 | Sesión activa: ejercicios en carrusel horizontal con barra fija | El apartado de ejercicios de la sesión activa pasa de lista vertical a **carrusel con snap**: un slide por grupo (suelto = 1 slide; superserie = 1 slide con sus bloques apilados y badge; cada bloque conserva su chip de sugerencia). Indicador nuevo: contador «N de M» sobre el slide en reposo + barra segmentada (actual resaltado, completados encendidos; sin click en v1). Auto-avance F34c conservado en semántica (transición grupo → completo) reimplementado con refs por slide + `scrollTo` del contenedor (`prefers-reduced-motion` → salto instantáneo; sin auto-salto al agregar al final). Arranque en el primer grupo incompleto y reposición al grupo válido más cercano si un borrado vacía el actual. Botones «Añadir ejercicio»/«Finalizar» a **barra fija** sobre la TabBar (patrón `RutinaDetailPage`, `z-40`, `pb-40` de contenido; `UndoToast` con `offsetClass` nuevo); sesión vacía conserva `EmptyState` + alta en flujo. Touch `pan-x pan-y` (sin el `touch-pan-x` de `HScroll`) para no bloquear el scroll vertical; sin virtualización; `SessionGroupList` retirado. Dominio puro nuevo (`firstIncompleteGroupIndex`/`nextIncompleteGroupIndex`/`clampGroupIndex`) + fix de bug latente: `groupExercises` ya no fusiona sueltos consecutivos (antes F34c solo avanzaba al completar una corrida entera de sueltos) + `uniqueGroupKeys` ante ejercicios duplicados (advisory R3-001). SDD completo (spec + plan + 5 tareas subagent-driven + fix round A6): reviews nativos **por tarea aprobados + acknowledged (authority burned)** — lentes vía CLI por el cap de 32k de OpenCode — y **review final de rama «Ready to merge»** (0 Critical/Important; 7 follow-ups). Verificado post-rebase en main: `npm test` **111 archivos / 1227 tests**, `npm run build` limpio, e2e nuevo `test_f113_carrusel.py` + `test_f93_t22_quick.py` re-scopeado ALL OK, sweep de la sesión activa 11/11, rutas multi-segmento en preview OK y **emulador Pixel_10 (CDP): 0 pageerror, swipe táctil real y scroll vertical desde dentro del carrusel**. Commits `49b92fc`…`e69f7e7` (9); merge ff `084033f..e69f7e7`. Follow-ups non-blocking en PLAN (`113.followups`). **Resueltos 2026-10-09** en `c63d92d` (clamp del contador en render, skip estructural por keys desaparecidas, constantes de barra/toast, guards de precondición en e2e; review `review-3800818cd2cebad0` approved + acknowledged). Residuales test-only en PLAN (`113.followups-2`) |
| 119 | Tarjeta de rutina: layout estable con nombres largos | La card del catálogo deja de romperse con nombres largos: `min-width: 0` en `.routine-card__link` (fix raíz del estirado por el `min-content` del título `nowrap`), título a ancho completo con hasta 2 líneas y «…» (`routine-card__title`), badges en fila propia sin wrap con truncado (`routine-card__badges`, cubre el «Basada en {título}» de los clones que desbordaba 182px) y altura uniforme de todas las cards (`min-height: 7.5rem`) con la estrella en el mismo punto. Verificado con prototipo medido en vivo + e2e `test_f119_rutina_card.py` (alturas iguales, estrella idéntica y clickeable, clamp, 0 desborde, 0 pageerror), `npm test` 111/1227, `npm run build`/`npm run lint` limpios y regresión `test_f47.py`/`test_f88.py` ALL OK. Review nativo aprobado + acknowledged (`review-c1d1840f88afc1af`); los follow-ups del review y el e2e pre-existente del planificador quedaron resueltos en `385b41f` (2ª review `review-cbb8039e9d3b5b20`, approved; residuales en `119.followups-2`). Commits `19332c7`, `385b41f`. |
| 102 | Auditoría de inputs (UX, formato y caracteres) | Filtro del borrador numérico **al teclear** (no al validar al confirmar): `sanitizeDecimalDraft`/`resolveSanitizedDraft` puros en `src/domain/numberGuard.ts` (modo `decimal` = dígitos + un separador `,`/`.`; `integer` = solo dígitos, corta en el primer separador; `duration` = solo dígitos con `:` automático) + `DecimalInput` descartando el draft inválido **antes de pintarlo** (el vacío real limpia; la basura no), **32 usos migrados** en 27 archivos (calculadoras, agua/1RM, medidas, pasos, benchmark, timer, comida, onboarding, discos, periodización, peso objetivo, target de rutina y ajustes) y duración cardio de `SetRow` con `:` automático. Commits vivos en `main` (los del ciclo original eran pre-rebase): `9151648`, `0489516`, `5024e62`, `35a7c4d`, `7621bf7`, `689d9f5`, `497de53`, `ad02c0b`. Reviews: **slice** `review-4df3dd70db021eb4` approved + acknowledged (vía CLI por el cap de 32 k de OpenCode); **R3-1** (modo entero `12,5`→`125`) corregido en 102.7 (`9e733b1`, review `review-51872f455c135a78` approved + acknowledged); **review formal del rango completo 102.8** `review-a260684302fb04cc` (medium, reliability, 2026-10-11) approved + acknowledged con 4 advisories informativos → parkeados en `PLAN.md` (`102.followups`). **Verificación de cierre (2026-10-11)**: `npm test` **144 archivos / 1455 tests**, `npm run build` exit 0 y los 6 e2e prioritarios **ALL OK** (`test_f93_t23_inputs.py`, `test_f98_enter_chain.py`, `test_f93_t12_agua_input.py`, `test_f93_t11_b_one_rm.py`, `test_f84b_pasos.py` y `test_f93_t27_telemetry.py` — este último con el walk del wizard actualizado a la UI vigente en `7fc2d07`, review `review-e2c64f9f9e1e9a95` approved + acknowledged). Archivada 2026-10-11. |

> **81** archivada 2026-10-08 (era la última pendiente de revisión; cierre completo del import). (73 archivada 2026-10-08; solo queda su validación física.)

## Era 11 — Cierres 2026-10 (73, 81, 91, 103, 118, 120, 121, 122, 123)

| Fase | Nombre | Entregable clave |
|------|--------|-----------------|
| 73 | Frecuencia muscular vs objetivo | Barras con alerta de desbalance (>20%) en Estadísticas (tab entreno): dominio `muscleFrequency.ts` + tests de dominio, `MuscleFrequencyView` con la revisión UX aplicada (tamaños, `h-2.5`, padding) y keys es/en. Commits `8b9853e`, `f20edd2`, `0686988`, `6784f57` (+ bookkeeping `41bd2f8`). **Validación en dispositivo físico: diferida a la validación de release** (único resto; sigue en la lista de validación física de `PLAN.md`). Archivada 2026-10-08. |
| 103 | Estabilidad: lentitud, cuelgues y crashes (ampliada: 11 fixes + re-auditoría F91) | 11 fixes de rendimiento/estabilidad en worktree aislado (`f103`), cada uno con review nativo aprobado + acknowledged (T7 con refuter): reseed no bloqueante (shell ~514 ms vs ~9 s bloqueado), fuentes self-host (sin Google Fonts render-blocking), precache PWA 102 MB → ≈4 MB + runtime cache + guard nativo sin SW, splash sin mínimo, hero sin preload, `DeferredMount` post-paint, capa única de logros (`useAchievementsData`, scan de series ×1), home sin derivaciones duplicadas, rest timer sin re-serializar por segundo, tabs lazy de /estadisticas (chunk de ruta 107 → 4,6 kB) y notificaciones con una sola lectura. Además la **re-auditoría F91 completa de features nuevas** → informe de 30 hallazgos (`docs/performance-audit-2026-10-05-features-nuevas.md`; sus fixes llegaron en F120). Commits `c4fc5ba`…`e7123e4` (10; merge ff-only a main). Verificado: build exit 0, suite 122/1287 al cierre, smoke 43/43, emulador OK. Lineages: `review-183270b053584aa3`, `review-b6b7a7507cce81a8`, `review-99ed423dc38439de`, `review-cba1356a2f7cf44e`, `review-0e778f8a29852181`, `review-26c3f65c45d3f2ff`, `review-a8e52f0717d29fa1`. Worktree deregistrado + rama `f103` borrada (resto físico: carpeta vacía con lock externo de Windows, pendiente de borrar tras reinicio). |
| 120 | Fixes de la re-auditoría F91 + advisories de F103 | Cierra los **30 hallazgos** del informe `docs/performance-audit-2026-10-05-features-nuevas.md` + advisories de F103–W5 + los 3 e2e rojos pre-existentes, en 6 lotes con review nativo aprobado + acknowledged (authority burned) cada uno. **W1** (`9b5deb7`): consumidores leen del proveedor único de logros (P1/A5/PH-2/CB-1/OB-1/PC-2/N1/H3; `useStepData(entries)`, `workoutRepo.count()`, `DataHosts` dentro del provider). **W2** (`ebd0622`): cleanup del pulse anime.js del modal (A3), foto de sesión sin doble `useWorkout` y PRs por ventana con índice `date` (S1/S2, schema v14), settings por props (CAR-2), `useTourMeta` + scroll del tour con rAF/bailout (T1/T2). **W3** (`1e04286`): A1/A2/A4/P2/P3 + `stepRepo.bulkUpsert` (backfill 90 días: ~180 roundtrips → 2 lecturas + 1 escritura) + caché de sesión del sync de salud. **W4** (`782d905`): planificador/onboarding con lecturas en lote, `requiredEquipmentByRoutine` en una pasada, gate liviano + `OnboardingWizard` + hook compartido `useRoutinePlan`. **W5** (`7f49bb0`): fotos por `count()` + `useProgressPhotoList` (PH-1), timeline paginado (PH-3), carrusel por firma + `SessionCarouselSlide` (CAR-1), peso sin dots masivos (PC-1); migración de blobs a Filesystem = follow-up documentado. **W6** (`c507fbd`): 10 advisories + reparación de `test_perf.py`/`test_f93_16_chapas.py`/`test_f66_f67_rutina_guiada.py` + smoke F103 endurecido + `TabErrorBoundary` por tab lazy. Verificado: build exit 0, `npm test` **135 archivos / 1372 tests**, smoke 43/43, e2e del área verdes (puertos 5182–5187). Lineages: `review-ab4187f3d5d441ba` (W1, con refuter), `review-19c5a6b3b5385737`, `review-9b58d1d448ba8067`, `review-bad901d3389c71d8`, `review-3ed8fc3af9de6454`, `review-acc1dfca090bf9c0`. Cierre docs `d756006`. |
| 81 | Importar datos de otras apps (Strong/Hevy/JEFIT) | Cierre completo: parser reagrupado (una sesión por fecha, `setNumber` 1..n, `totalVolume` solo de completadas; autodetección Hevy/JEFIT corregida), matcher puro de ejercicios contra el catálogo (`src/domain/exerciseMatch.ts`: `name`/`slug`/`externalId` normalizados + fallback por tokens; sin match se conserva y se reporta), orquestador nuevo `src/data/importWorkouts.ts` (una sola transacción `rw`: series enlazadas al **id real** de su sesión — arregla el bug crítico de series colgadas —, dedup por firma de sesión, PRs recalculados con `bestPRFromSets`), resumen i18n es/en («N importadas · M duplicadas · K sin coincidencia») y borrado del `ImportDataView.tsx` huérfano + keys muertas. Verificado: `npm test` **137 archivos / 1393 tests**, `npm run build` limpio y e2e `tests/e2e/test_f81_import.py` ALL OK (IndexedDB real: series ligadas; reimport = 0 importadas · 2 duplicadas). Review `review-55a850cd351e1fae` approved + acknowledged (authority burned; advisories R3-001..004 anotados en PLAN). Commit `20596b2`. Archivada 2026-10-08. **Advisories R3-001..004 resueltos 2026-10-09** en `75e4268` (espera del seed antes de resolver el catálogo + orquestación extraída a `src/data/importCsv.ts`; try/catch con `import.readError`; copy de «sin coincidencia» a «ejercicios»; test del id real de series; review `review-61618f1d18a201d6` approved + acknowledged). Residuales test-only en PLAN (`81.followups-2`). |
| 91 · rendimiento | Rendimiento y fluidez — 2ª ejecución de F91 (auditoría 2026-09-11; la 1ª, «Reestructuración datos», está en la Era 8) | Fluidez en uso real, sin bajones de frames, en todas las páginas. **91.1 Rutinas**: drag & drop sin jank (rAF-throttle + bailout + rects cacheados), N+1 de carga eliminado (`getByIds` en lote: ~1055 GETs → ~2-3), `bulkAdd` al guardar, virtualización del builder y del day panel, `memo` en `ExerciseItem`/`RoutineDayEditor`/`RoutineCard` + badges precalculados + `content-visibility` — `a96c32e`, `89a52bb`, `5bba29d`, `46762bf`, `f138438`, `3b2400c`. **91.2 Sesión activa**: keystroke storm resuelto (suscripciones finas por set, `memo` SetRow, persist debounced 400 ms con flush en `pagehide`/`visibilitychange`, callbacks estables, `useBodyWeight` hoisted) — `3798d63`, `ce49b49`. **91.3 Páginas**: lazy por tab en Estadísticas (Recharts fuera del chunk de ruta), home sin ~17 live queries duplicadas + `detectPlateaus` O(S+E·W), consultas acotadas en fichas, deload con ventana de ~14 días + streak único + logros streaming, nutrición día-acotada + fecha local unificada — `64862e7`, `157e2df`, `9d7b6c9`, `b3361ed`, `98487e5`. **91.4 Shell/global**: sin `background-attachment: fixed`, sin `backdrop-filter`/blends por card, drag-scroll con rAF, preconnect de fuentes, precache jpg (1995 entries / ~100 MB, decisión del usuario) — `4f8ce7f`. **91.5 Load/startup**: reseeder gateado (−239 kB JS en boot frío) + logros lazy — `c87534d`. **91.6 Cierre**: medición post-fixes con Performance panel (CPU 4x): builder 35 long tasks/3,36 s (máx 250 ms); sesión fluida 12 long tasks/876 ms (máx 80 ms). Verificado por bloque: `tsc` 0 · build exit 0 · 54 files/556 tests; su re-auditoría de features nuevas cerró vía F103 (T9) + F120. Handoff de la sesión preservado abajo. Único pendiente (follow-up de queries de sets) **cerrado** (2026-10-15): `/estadisticas` y su tab de periodización consumen la capa única de series completadas, sin lectura propia de `workoutSets`. |
| 118 | Sugerencia de carga adaptativa alcanzable (gaps G1–G5) | La señal de subir deja de pedirle permiso al RPE — con los defaults apagado, el chip era inalcanzable (`avgRpe ?? 7` contra una puerta de ≤6). Ahora la lleva el **motor**: `buildLoadTargets` (dominio puro, puerta de **historial real**) y el chip dispara con objetivo > top de trabajo de la sesión, oculto si las pendientes ya están en el objetivo o por encima; el esfuerzo cargado solo afina (sin datos reales no hay «sube»/«baja»/«descanso» inventados y el mensaje es neutro con el objetivo en vez de «tienes margen»); el **aviso del récord** se desacopla del botón y aparece también junto al chip («Estás en tu récord — superarlo es decisión tuya»); el **toggle** gobierna toda propuesta de peso y con **deload activo** no se propone subir; los calentamientos salen del motor (**G4**) y la acción del chip escribe el **objetivo absoluto** en las pendientes (**G5**, bug reportado en uso real: prensa a 200 kg con «+70» dejaba 70 en lugar de 270; el «bajar» gana guard simétrico para no subir series más livianas). Spec `177dd85` + plan `8513c13`; commits `8057051` (dominio + acción), `062678f` (superficies + freno de deload), `37cb3b0` (e2e + cierre), `b1d4161` (e2e determinista: fechas relativas + deload discriminante) y `7950d49` (esperas de auto-waiting; carrera reproducida en vivo). Verificado: suite **160 archivos / 1600 tests**, build limpio, e2e `test_f118_sugerencia_alcanzable.py` (4 escenarios) + regresión `test_f63_suggestions.py` ALL OK y **emulador Pixel_10 por CDP** (chip tras la primera serie, aplicar sobre vacías escribe 62,5, aviso del récord, 0 `pageerror`). Reviews: `review-f2fc0272d84fcd16`, `review-d3e23330a543b04c`, `review-d14ed90215259b31`, `review-c272acd8cb4de712`, `review-82b303f8a1bc5359` — todos approved + acknowledged (authority burned). Follow-ups abiertos (pulido de e2e, pre-existentes) en `odd/tasks/f118-sugerencia-carga-alcanzable.md`. Archivada 2026-10-16. |
| 121 | Actualización de dependencias mayores (una por una) | Las 5 mayores pendientes del barrido 2026-10-10/11, cada una con su ciclo completo (baseline → actualización → re-prueba → review nativo → commit propio, sin push): **121.1 `vite-plugin-pwa` 1.3.0 → 2.0.0** (`0aefe26`; `workbox-build`/`workbox-window` ^7.4.1 como peers explícitos; precache idéntico 206 entradas / 4229,89 KiB; e2e PWA `preload_recovery` + `supplements_seed` OK), **121.2 `@sentry/react` 10.76.2 → 11.6.0** (`54ee517`; uso local de API mínima intacto según la guía de migración v10→v11; `test_f93_t27_telemetry` OK), **121.3 `typescript` 6.0.3 → 7.0.2** (`36abbb1`; compilador nativo; `tsc -b` con project references limpio; guard `erasableSyntaxOnly` verificado con sonda `enum` → TS1294), **121.4 `animejs` 3.2.2 → 4.5.0** (`57c46cf`; migración a la API v4 en 14 archivos; reviewer + refuter + **1 corrección acotada** del finding R3-1 CRITICAL — `drawOn` descartaba selectores/NodeLists/HTMLCollections → helper `resolveElements` — validada por `review-validator` y approved; `@types/animejs` retirado), **121.5 `@types/node` 24.19.2 → 25.9.9** (`f5a652f`; alineado al runtime Node 25 local, nunca 26). **Método del usuario**: baseline con el código actual (suite 1555/1555, build limpio, smoke F103 preview 43/43) y re-prueba completa por dependencia; verificación funcional nueva de que v4 anima (estilos inline en `/timer` y home). **`test_f95.py` rojo pre-existente verificado por A/B** (worktree aislado en HEAD con `npm ci`: idénticos 5 errores de conteo de logros 5 vs 4 — test desactualizado de fase anterior; el modal funciona en v4). Lineages: `review-83e0f0544309c23b`, `review-6c7e694d070f84cd`, `review-2573a0431fcb4c1b`, `review-235383568b5b0827` (con refuter y validación dirigida), `review-a74957be1d629627`. **Follow-ups del review de 121.4 cerrados en la misma sesión (a–i, commits `c05ee19`, `aeedd5d`, `73e0626`, `59708cf`)**: `Array.from` en los 3 call-sites de `Element.children`, tests del contrato de animaciones (`drawOn` con las 4 formas de target, `onComplete`, `pulse` con borde de iteraciones, call-sites con target Array real y multiplicidad "exactly once" declarada como contrato — +15 casos, suite 1570/1570), paridad de iteraciones de `pulse()` con la semántica `loop` de v4, y el ciclo de advisories cortado por decisión en el punto de convergencia. Lineages adicionales: `review-dc41792b6aaa33c9`, `review-7cc472e3d5bf01a9`, `review-a763e2d82f43013a`, `review-b7b90b805ba8d97b`. **Sin pendientes abiertos.** |
| 122 | Progresión adaptativa v2: escalada del peso de trabajo + freno de tendones (capas 2 y 3) | El objetivo del día deja de empujar un peso uniforme: es una **escalada** hacia el próximo peso de trabajo, ganada por evidencia y protegida por un freno de ritmo. Dominio puro `src/domain/workingProgression.ts`: carril de **series de reps** (singles/tests de ≤3 reps y calentamientos fuera) → **doble progresión** (reps al mismo peso ±1 plato con +2 de media sostenidas; fallback e1RM ≥2 %; RPE ≤6 adelanta / ≥8 retiene) → escalón al **próximo peso ya entrenado** (≤15 %, ≥2 series en una sesión) o **micro +2,5 %** (sigue «Progresión (%)» de Ajustes) con el PR como techo (`capped`) → `buildEscalada` reparte el salto por serie a placa. **Freno** por ejercicio (2,5 %/semana, ventana 21 días) → **consolida** (repite, nunca baja) con mínimo de 3 sesiones por peso y layoff (~4 semanas → 2 sesiones frescas). Superficies: la propuesta reemplaza al «Sugerido» y se aplica **con un toque** (`applyEscalada` fija las pendientes de trabajo en orden, un undo); **sin evidencia = silencio** (se retiran el chip de subida, `useLoadSuggestion` y `buildLoadTargets`); el aviso del récord se re-originó en el `capped` de la propuesta; **botón de calentamiento a pedido** (una serie al 45 %, editable); aviso «Consolidando» inline; **aviso de zona** informativo en la ficha (`src/domain/zoneAdvisory.ts`). Spec `3196871` + plan `248c5b4`; commits `7bb73bb` (dominio), `1de710d` (freno), `5664b20` (cableado), `a7d74d1` (superficies), `0934ce9` (zona), `06456c5` (e2e + cierre), `b26f502` (fix de copy «kg kg», hallado por el review final y corregido con TDD vía e2e). Verificado: TDD rojo→verde, suite **163 archivos / 1637 tests**, build/lint limpios, e2e `test_f122_progresion_adaptativa.py` ALL OK + regresiones `test_f118`/`test_f63` re-escritas a las superficies nuevas ALL OK y **emulador Pixel_10 por CDP** (escalada aplicada en el device, consolidando, calentamiento, 0 `pageerror`). Reviews nativos: ninguno emitido (assess medium/under_budget en todos los cortes del slice); review final de rama auto (subagentes sin permiso en la sesión). Doc: `odd/tasks/f122-progresion-adaptativa-v2.md`. Archivada 2026-10-16. |

| 123 | Selector de ejercicios con paridad de lista con el catálogo (orden + rail A–Z) | El `ExercisePicker` (sesión, builder de rutina y objetivos) deja de renderizar la lista en el orden crudo del catálogo: usa `sortAndGroupExercises` (dominio compartido), monta **cabeceras de letra** (letra grande + «{letra} · N ejercicios») y el **rail A–Z** (`AlphaRail`) con letra activa por scroll y salto a la sección; con «Comunes» activo la lista también queda alfabética (antes seguía el orden canónico de `COMMON_EXERCISE_SLUGS`). Virtualización a filas mixtas cabecera/ejercicio con las alturas fijas del catálogo (36/64/8); sin cambios en filtros, favoritos, recientes, estados ni equipamiento (diferencias deliberadas documentadas en `ExerciseFilterBar`). Verificado: e2e nuevo `test_f123_selector_alfa.py` ALL OK (paridad de primera fila con `/ejercicios`, letras habilitadas/deshabilitadas, salto a «S» con encabezado + `aria-current`, «Comunes» alfabético, 0 errores de consola), regresiones `test_f98_picker_catalog.py` / `test_f93_t19_alpha_library.py` / `test_f98_enter_chain.py` ALL OK, `npm test` **163 archivos / 1637 tests**, `npm run build` limpio. Review `review-0583b3111ed8a76b` (medium, reliability) approved + acknowledged (authority burned); 3 advisories informativos → `123.followups` en PLAN. Commit `ebc7ca0` (feat + tests + CHANGELOG) + docs de archivo (`ef865e4`). Archivada 2026-10-16; validación final del usuario (2026-10-16) tras revisar la paridad visual con el catálogo (aceptadas las diferencias restantes del modal: filtros de equipo, recientes, sticky de letra grande). |

## Subtareas opcionales (P3) en fases cerradas

> Archivadas desde `PLAN.md` el 2026-10-26. **39.D** y **46.U3** no se ejecutaron (opcionales P3, descartadas/archivadas); **123.F** y **123.F-2** están cerradas con evidencia.

- **39.D (opc, P3) — Archivada sin ejecutar.** Split archivos >200 líneas: `AjustesPage` (489), `EntrenamientoPage` (449), `EntrenarPage` (415), `RutinaBuilderPage` (379).
- **46.U3 (opc, P3) — Archivada sin ejecutar.** Virtualizar listado de `RutinasPage` con `@tanstack/react-virtual`.
- [x] **123.F (opc, P3)** — Follow-ups del review de F123 cerrados (`9d0183ec`): guard del `getItemKey` (como el `estimateSize`), índice alfa extraído a dominio (`buildAlphabetRows`/`letterOffsetsFromRows`/`letterAtOffset`/`alphabetFor` + `INDEX_*` en `src/domain/exerciseIndex.ts`) con 9 tests unit nuevos y bordes e2e (eñe en el rail, sin resultados, encogimiento por búsqueda). Review `review-6dd3e5a423330734` approved + acknowledged (authority burned).
- [x] **123.F-2 (opc, P3)** — Advisory del review de F123.F: el fallback del `getItemKey` (índice fuera de rango) no tenía test que fallara si se volvía a la forma que lanza. **Cerrado** (`ff910f63`) moviendo la derivación de la clave al dominio (`alphabetRowKeyAt(rows, index)` en `src/domain/exerciseIndex.ts`, con test de índice fuera de rango) y usándolo en `ExercisePicker` y `EjerciciosPage`; el catálogo deja de tener la variante que lanzaba. Verificado: `npm test` 163/1652, `npm run build` limpio, `review assess` medium/under_budget.

## Fase 121 — Actualización de dependencias mayores (bloque completo, archivado 2026-10-15)

**Origen**: revisión de actualizaciones del 2026-10-10/11. Las menores y parches ya se habían aplicado (`npm update`, commit `10adb68`); quedaban SOLO las mayores, cada una con ciclo propio por riesgo de breaking changes.

**Regla de ejecución**: UNA por vez — actualizar → `npm run build` + `npm test` + e2e del área (+ emulador si toca nativo) → review del candidato → commit propio (sin push). Si rompe: revertir ese commit y quedarse en la versión actual, registrando el motivo. **Método del usuario (2026-10-15)**: baseline con el código actual (suite **1555/1555**, build limpio, smoke F103 preview **43/43**) y re-prueba completa por dependencia; el smoke F103 recorre las 43 rutas del router = «test de cada página» sobre el bundle real.

**Resultado (5/5 actualizadas)**:

| # | Dependencia | Actual → Objetivo | Commit | Verificación y review |
|---|---|---|---|---|
| 121.1 | `vite-plugin-pwa` | 1.3.0 → 2.0.0 | `0aefe26` | `workbox-build`/`workbox-window` ^7.4.1 como peers explícitos (v2); precache idéntico (206 entradas / 4229,89 KiB); e2e PWA `preload_recovery` + `supplements_seed` OK; review `review-83e0f0544309c23b` (risk+resilience) approved + burned, 0 findings |
| 121.2 | `@sentry/react` | 10.76.2 → 11.6.0 | `54ee517` | uso de API mínima intacto según guía v10→v11 (span streaming/OTel no afectan); `test_f93_t27_telemetry` OK; review `review-6c7e694d070f84cd` (reliability) approved + burned; 2 advisories informativos (engine floor Node ≥20.19 — local Node 25 OK; SDK fuera del candidato) |
| 121.3 | `typescript` | 6.0.3 → 7.0.2 | `36abbb1` | compilador nativo; `tsc -b` con project references limpio sin ajustes; guard verificado con sonda `enum` → TS1294; review `review-2573a0431fcb4c1b` (reliability) approved + burned; 3 advisories informativos (bin `tsserver` fuera del lock, binarios por plataforma, compatibilidad fuera del diff) |
| 121.4 | `animejs` | 3.2.2 → 4.5.0 | `57c46cf` | migración a la API v4 en 14 archivos; `@types/animejs` retirado; review `review-235383568b5b0827` (reliability) con **refuter + 1 corrección acotada** (R3-1 CRITICAL: `drawOn` descartaba selectores/NodeLists/HTMLCollections → helper `resolveElements`) validada por `review-validator`; approved + burned; verificación funcional de que v4 anima de verdad (estilos inline en `/timer` y home) |
| 121.5 | `@types/node` | 24.19.2 → 25.9.9 | `f5a652f` | alineado al runtime Node 25 local (v25.0.0; nunca 26); build + suite; review `review-a74957be1d629627` (reliability) approved + burned; 1 advisory informativo |

**Criterio de cierre (cumplido)**: las 5 filas resueltas (actualizadas o descartadas con motivo) + CHANGELOG al día.

**Follow-ups del review de 121.4 (a–i, cerrados en la misma sesión)**: `c05ee19` (a–c: `Array.from` en los 3 call-sites, paridad de iteraciones de `pulse()` con el `loop` de v4, tests del contrato de `drawOn`/`onComplete`), `aeedd5d` (d/e: contrato de `pulse` + call-sites con target Array real), `73e0626` (f/g/h: target y retorno passthrough de `pulse`, borde de iteraciones negativas, `findListCall` desacoplado del conteo total), `59708cf` (i: multiplicidad «exactly once» de llamadas de lista declarada como contrato). Reviews: `review-dc41792b6aaa33c9`, `review-7cc472e3d5bf01a9`, `review-a763e2d82f43013a`, `review-b7b90b805ba8d97b` — todos approved + acknowledged (authority burned). Ciclo de advisories cortado por decisión en el punto de convergencia (cada review de tests sugiere refinamientos más finos sin cambios de producción).

**Estado final verificado**: build limpio, suite **1570/1570**, smoke F103 `--mode preview` **43/43**. `test_f95.py` rojo **pre-existente** verificado por A/B (worktree aislado en HEAD con `npm ci`: idénticos 5 errores de conteo de logros 5 vs 4 — test desactualizado de fase anterior). Sin push: los 11 commits esperan push manual del usuario.

---

## Era 12 — Cierre 2026-10 (Fase 132 — Nocturno Minimal)

| Fase | Nombre | Entregable clave |
|------|--------|------------------|
| 132 | Rediseño Nocturno Minimal de las pantallas restantes | Migración visual completa de las **42 rutas** al lenguaje Nocturno Minimal en 10 subfases (132.1–132.10): 7 rutas previas + las 35 de 132.2–132.8, onboarding de 7 pasos, tour y modal de logros (132.9), TabBar dirección B y retiro de los 4 componentes legacy con `panel-*` (132.10). Verificado: `npm run build` limpio; `npm test` **202 archivos / 1877 tests** en el candidato y **202/1889** re-verificado el 2026-10-26 con el fix P0 local; e2e `test_132_10_cierre.py` **ALL OK — 42 rutas × 375/768** (contenido propio, 0 `pageerror`, 0 `panel-*`, TabBar visible, sin overflow; 84 capturas), más e2e relevantes verdes; review `review-c00ad77266b7f634` **approved + acknowledged** (7 advisories no bloqueantes de endurecimiento del e2e) y review `review-9d44060d62b5b833` (132.9) approved + acknowledged. Merge ff-only `eacc1692`; worktree `132.10-cierre` cerrado; push a `origin/main` (`6fb655ac`). Subfases documentadas: 132.2 `eac1676f`, 132.3 `600689ad`, 132.4 `04a2cfe0`, 132.6 `6c96004a`, 132.7 `71f0cdfa`, 132.8 `c287b7f8`, 132.9 `4730bf9d`, 132.10 `eacc1692`. Detalle completo en el bloque siguiente. Archivada 2026-10-26. |

## Fase 132 — Rediseño Nocturno Minimal de las pantallas restantes — CERRADA (2026-10-26; mergeada `eacc1692`; 132.9 mergeada)

**Objetivo**: completar la migración visual de la app al lenguaje **Nocturno Minimal** sin perder funcionalidad, datos ni cobertura offline.

**Referencias**: `docs/design/README.md` (estado y pautas), `docs/design/NOCTURNO-MINIMAL.md` §11 (mapa de migración) y §12 (checklist por pantalla).

**Criterio de estado**: `[x]` = pantalla ya migrada a Nocturno Minimal y mergeada; `[ ]` = pendiente. **Un rediseño anterior de otro estilo no cuenta**: Nutrición/Suplementos (F93 #14), legal (F93 #26), guía (F93 #8) y sesión activa (F31) siguen pendientes aunque ya tengan otra piel.

**Inventario real** (`src/app/router.tsx`, 2026-10-26): **42 rutas con pantalla** — **42 rediseñadas** (7 previas + las 35 de 132.2–132.8). No se listan el redirect `/calculadoras/macros` ni el catch-all `*`.

**Subpáginas**: se listan las rutas hijas. Las vistas internas sin URL (días de una rutina, pasos del planificador, tabs por comida de Nutrición, secciones de Ajustes) se rediseñan junto con su pantalla; solo los 4 tabs fijos de Estadísticas llevan checkbox propio.

**Lectura de las secciones**: 132.2–132.8 listan las rutas que estaban pendientes; 132.1 conserva las 7 previamente migradas. Todas están `[x]` al 2026-10-26.

**Orden ejecutado**: Entrenamiento → Rutinas restantes → Cuerpo y progreso → Nutrición → Aprender → Sistema → TabBar.

### 132.1 — Ya rediseñadas (solo regresiones)

- [x] `/` — Entrenar (dirección C · Editorial; mergeado 2026-10-24).
- [x] `/estadisticas` — Estadísticas C1 (mergeado 2026-10-23).
  - [x] Tab Entreno
  - [x] Tab Cuerpo
  - [x] Tab Fuerza
  - [x] Tab Periodización
- [x] `/rutinas` — Catálogo de rutinas (dirección E · tarjeta editorial; mergeado 2026-10-24).
- [x] `/perfil` — Perfil (dirección A · héroe de racha; mergeado 2026-10-23).
- [x] `/perfil/historial` — Historial completo (subpágina nueva del rediseño de Perfil).
- [x] `/pasos` — Pasos (dirección C · héroe circular; mergeado).
- [x] `/mas` — Hub Más (dirección A · cuenta + 17 filas en 4 secciones; mergeado).

### 132.2 — Entrenamiento (completado y mergeado 2026-10-25; `eac1676f`)

- [x] `/entrenamiento/active` — Sesión activa B2: tabla de una línea por serie, RPE/RIR on/off, sugerencias en bandas, `CAL`, deload tachado, PR pill/badge, descanso en barra + sheet y una sola barra de sesión. Commit `d68c4c3d`.
- [x] `/entrenamiento/:id` — Detalle guardado A: héroe de volumen, stat row y bloques hairline; nota/diario/share/delete sin tarjetas. Commit `5855a8f9`.
- [x] `/calendario` — Calendario A: lunes-primero, celdas circulares, intensidad por volumen, estrella de meta, navegación solo por meses con datos y resumen semanal. **No comparte `MonthCalendar` con Inicio** (Inicio usa `WeekCalendar`). Commit `5855a8f9`.
- [x] `/timer` — Timer A: anillo único de 214 px, tiempo/fase, chips, stats y custom en bottom sheet; trabajo dorado, descanso muted, últimos 3 s danger. Commit `5855a8f9`.

### 132.3 — Subpáginas de Rutinas (cerradas y mergeadas 2026-10-25; `600689ad`; el catálogo `/rutinas` está en 132.1)

- [x] `/rutinas/:slug` — Detalle de rutina: portada editorial, stats C1, tabs por día, filas hairline y «seguir programa» al final. `7598d185`.
- [x] `/rutinas/nueva` — Builder: formulario hairline, días numerados y filas compactas que se expanden. `be8bf761`.
- [x] `/rutinas/:slug/editar` — Mismo builder en modo edición (sin virtualización de ítems).
- [x] `/rutinas/planificador` — Wizard de una pregunta por pantalla y resultado en secciones hairline. `2e5bf0ad`.

**Evidencia**: e2e `test_132_3_rutinas_{detalle,builder,planificador}.py`; `npm test` 181/1780, `npm run build` limpio; reviews `review-0517425574d8af5b`, `review-3b9dbc6724c78c03`, `review-e81527bfd3d4ffd5` y `review-5f5354191860fb83` approved + acknowledged; commits de main `c908e440`, `d04e5260`, `079b10cc`, `600689ad` (merge ff-only `600689ad`). Spec y log: `odd/tasks/132-3-rutinas-nocturno.md`; detalle: `NOCTURNO-MINIMAL.md` §19.

### 132.4 — Actividad (completado 2026-10-25)

- [x] `/logros` — Galería de logros (desbloqueados/bloqueados). Vitrina de 2 columnas con medalla metálica de 48 px, héroe `X/36`, chips Todos/Desbloqueados/Pendientes (Todos por defecto), sheet de detalle y barras de progreso por logro preservadas (F95.3). Commit `b22b3914`; e2e `test_f132_4_actividad.py` (375 + 768) y `test_f101_tour` OK. Review `review-dca8c277d0821526` approved + acknowledged (corrección a11y R3-A11Y-PROGRESS).
- [x] `/wearables` — Wearables (placeholder de dispositivos). Estado vacío centrado (anillo punteado, «Nada que sincronizar todavía», dispositivos 2×2), solo visual, sin integración ni enlaces. Commit `b581c214`; e2e en 375 + 768. Review `review-575c75e5ee6c60fe` approved + acknowledged.
- [x] `/objetivos` — Objetivos y proyección. Héroe «próximo hito», filas hairline para todos los objetivos (con «Sin datos recientes»), alta/edición en sheet y borrado con confirmación; sin el autoenlace «Gestionar objetivos». Commit `c28f034b`; `test_f59_objetivos.py` actualizado (estaba rojo en `main` por el default inglés y la salida de Home) y e2e nuevo OK. Review `review-0be234602b58d558` approved + acknowledged.

Evidencia de cierre: `npm run build` limpio, `npx vitest run` **182 archivos / 1797 tests**, e2e nuevo `test_f132_4_actividad.py` (logros + objetivos + wearables, 375 y 768) y `test_f59_objetivos.py` verdes. Baseline: `test_f95`, `test_f93_16` y `test_f127` ya estaban rojos en `main` con el mismo set de fallos (idioma por default + Perfil + onboarding); no se agregaron fallos. **Mergeada en `main` el 2026-10-25 (`04a2cfe0`, fast-forward sobre `e2f03bcd`)**; post-rebase: build limpio y **1802 tests** verdes.

### 132.5 — Cuerpo y progreso (hecho 2026-10-24)

- [x] `/peso-corporal` — Peso corporal y evolución (héroe + rango 30/90/Todo + historial hairline).
- [x] `/cuerpo` — Mapa muscular frente/espalda + detalle por músculo (mapa redibujado, fatiga i18n).
- [x] `/progreso-fotos` — Fotos de progreso (héroe de última sesión + slots «Hoy» + sheet por fecha).
- [x] `/progreso-fotos/comparar` — Comparador de fotos (A/B, dividida/alternar y delta de peso).

### 132.6 — Nutrición (mergeado 2026-10-26; rama `132.6-nutricion`)

- [x] `/nutricion` — Resumen del día, tabs por comida y alta de comida. Héroe de kcal con objetivo real (TDEE + pasos) o estado honesto «Sin objetivo diario»; macros con reparto de kcal; tabs con subtotal y vacío real; alta en bottom sheet y filas hairline. Commit `f69ba505`; e2e `test_f132_6_nutricion.py` (375 + 768). RDD `medium / under_budget` (`review_due: false`).
- [x] `/suplementos` — Suplementos y check diario. Héroe de adherencia `X/N`, chips de frecuencia neutros, filas hairline con check verde solo al tomar y alta en sheet. Commit `ce0aa5fb`; e2e en el mismo archivo. Review medium/under_budget, sin ciclo.

**Evidencia**: `npm test` **199 archivos / 1865 tests**, `npm run build` limpio; e2e nuevo **ALL OK** en 375 y 768, `test_f76`, `test_f77`, `test_f93_t14_redesign` y `test_supplements_seed` (preview) **ALL OK**. `test_f103_smoke` mantiene el fallo pre-existente de reset de DB (también en `main`). Spec y log: `odd/tasks/132-6-nutricion.md`; detalle: `NOCTURNO-MINIMAL.md` §22; mockup: `.superpowers/brainstorm/132.6-nutricion-20261025/content/nutricion-suplementos-v1.html`. **Mergeada en `main` el 2026-10-26 (`6c96004a`, fast-forward); worktree `132.6-nutricion` cerrado.** Post-merge: build limpio, **199/1865** tests y e2e nuevo **ALL OK**.

### 132.7 ? Aprender (mergeado 2026-10-26; rama `132.7-aprender`)

**Merge**: `71f0cdfa` fast-forward sobre `65bee575` (2026-10-26); worktree cerrado; sin push. Post-merge: build limpio y `npm test` **202 archivos / 1876 tests**.

- [x] `/ejercicios` — Biblioteca (índice editorial A: letras A–Z, filas hairline, búsqueda/filtros, rail y alta a rutina). Commit `be17afe3`.
  - [x] `/ejercicios/:slug` — Ficha de ejercicio (media héroe, stat row, e1RM minimal, técnica/músculos/nota y CTA; `ExerciseMedia` acepta `videoUrl?` para el video corto futuro).
- [x] `/guias` — Guías por categoría con destacada y índice numerado. Commit `48e129d5`.
  - [x] `/guias/:slug` — Detalle de guía como artículo hairline con ideas clave numeradas.
- [x] `/papers` — Papers por tema con filas hairline y PubMed ghost. Commit `48e129d5`.
  - [x] `/papers/:slug` — Detalle de paper con resumen, puntos clave y fuente oficial.
- [x] `/calculadoras` — Hub con búsqueda, recientes y grilla 2×2 de tiles hairline. Commit `1373838d`.
  - [x] `/calculadoras/imc` — Result hero, escala OMS y rango saludable.
  - [x] `/calculadoras/calorias` (incluye el redirect `/calculadoras/macros`) — TDEE, rangos y macros.
  - [x] `/calculadoras/1rm` — Brzycki/Epley y comparación con el PR.
  - [x] `/calculadoras/agua` — Litros y vasos.
  - [x] `/calculadoras/conversor` — kg ↔ lb.
  - [x] `/calculadoras/medidas` — Zonas, ratios y evolución hairline.
  - [x] `/calculadoras/grasa` — Picómetro con % héroe, pliegues y evolución.
  - [x] `/calculadoras/navy` — % graso con método Navy y copy por sexo.

**Evidencia**: mockup `.superpowers/brainstorm/132.7-aprender-20261025/content/aprender-direcciones-v1.html` (1A · 2B · 3A · 4/5 OK); spec `docs/superpowers/specs/2026-10-25-f132-7-aprender-design.md`; task `odd/tasks/132-7-aprender-nocturno.md`; `npm run build` limpio y `npm test` **202 archivos / 1876 tests**; e2e `test_f132_7_aprender.py` (375 y 768, todas las rutas), más t7/t19/t20/t9/t10/t11b/t12/t13/t17/t18/t23 y las 5 suites de guías verdes. Reviews nativos `review-447cc5bcf49b8488`, `review-3f73178a86484730` y `review-9ee9c7c648695f43` **approved + acknowledged** (el último con corrección del copy femenino de Navy y validación targeted). `test_f103_smoke` sigue rojo en `main` por el reset de DB (pre-existente). Advisories no bloqueantes del último review: ids `picometro-*` del formulario de grasa, meta hardcodeada del conversor, recents del hub con overflow y tests de calculadoras con `data-testid` sin usar (anotados para otra pasada). **Riesgo 3 (componentes compartidos)** y los 5 follow-ups del review quedan documentados en `odd/tasks/132-7-aprender-nocturno.md` § «Riesgos y follow-ups».

### 132.8 — Sistema (completado 2026-10-25; mergeado 2026-10-26)

- [x] `/ajustes` — Grupos hairline: apariencia (tema segmentado + 6 paletas en discos), sesión, series, notificaciones, general, datos, ayuda, sistema (telemetría + reporte), legal y zona de peligro al final en rojo. Cero `panel-light`. Commit `a76673ee`; `test_132_8_sistema.py` (375 + 768) y `test_f101_tour` OK.
- [x] `/terminos` — Índice plegable hairline (`details`/`ol`), secciones numeradas `01`..`08` en Oswald y cuerpo Barlow. Se corrige «Permisos del dispositivo» → «Device permissions» en inglés y el email de contacto duplicado. Commit `a76673ee`.
- [x] `/privacidad` — Mismo visor, 11 secciones numeradas y contacto con un único link mailto. Commit `a76673ee`.

Evidencia de cierre: `npm run build` limpio, `npm test` **202 archivos / 1877 tests**, e2e nuevo `test_132_8_sistema.py` (Ajustes, Términos y Privacidad en 375 y 768, con esperas observables) y `test_f101_tour` + `test_f93_t27_telemetry` verdes. Review nativo `review-67e8784dca857616` (medium, reliability) **approved + acknowledged**: el único bloqueante (el helper de capturas anunciaba `--port` y no lo leía) se corrigió en una pasada acotada; las seis advisories quedan en `odd/tasks/132-8-sistema.md`. **Mergeada en `main` el 2026-10-26 (`c287b7f8`, fast-forward sobre `968816fd`); worktree `132.8-sistema` cerrado.** Post-merge: build limpio y **202/1877** tests. Sin push. Baseline rojo en `main` (no causado): `test_f93_t26_legal`, `test_f93_t29_report_bug`, `test_f81_import`, `test_f112_reset` y `test_pulido_home_mas_ajustes` por el default inglés del producto.

### 132.9 — Superficies sin ruta (mergeado 2026-10-26; `4730bf9d`)
- [x] **Onboarding** (`components/onboarding/OnboardingWizard.tsx`) — migrado a **7 pasos, una decisión por pantalla** (Idioma, Objetivo, Días, Sesión, Identidad, Medidas, Resumen) con shell full-screen, progreso en puntos + «Paso N de 7», filas hairline de 56 px, CTA fija y `prefers-reduced-motion`. Se parten `DaysStep`, `SessionStep`, `IdentityStep` y `MeasurementsStep`; el resumen deja el panel y usa secciones hairline con `PlanPreview`. El onboarding sigue siendo de una sola vez (sin replay); el tour repetible es el de Ajustes. Commit `9bb905f4`; e2e `test_f101_tour_autostart`, `test_f101_wizard_scroll` y `test_f127_tour_logros` actualizados al flujo de 7 pasos y verdes.
- [x] **Tour guiado** (F101) — globo hairline con eyebrow «Paso» + línea de progreso, cuerpo Barlow y «Saltar tour» a la izquierda; se conservan los 13 pasos, las anclas, el spotlight y `1 / 13`. Commit `1f9580e6`; e2e nuevo `test_132_9_superficies.py` (globo + spotlight + replay desde «Volver a ver el tour») y `test_f101_tour_autostart` verdes.
- [x] **Resumen post-entreno y sheets globales** — **revalidados, sin cambios**: ya se rediseñaron con su pantalla dueña en F132.2 (resumen de sesión), F132.6 (nutrición/suplementos) y F132.8 (ajustes/sheets); no se duplicaron checkboxes.
- [x] **Modal global de logros** (`components/achievements/AchievementModal.tsx`) — **celebración contenida**: sin tarjeta, backdrop `bg-black/70`, dos hairline doradas, eyebrow «Logro desbloqueado», medalla de 88 px (`AchievementMedal size="lg"`), título Oswald 300, cola en puntos con `data-queue-progress`, confeti de 12 piezas y `prefers-reduced-motion` estático. Se conservan `role="dialog"`, `aria-labelledby="achievement-modal-title"`, Escape, foco inicial y haptics. Commit `a1b275f6`; `test_f127_tour_logros` verde.

**Evidencia de cierre:** `npm run build` limpio; `npx vitest run` **202 archivos / 1877 tests** en el candidato de 132.9; e2e nuevo `test_132_9_superficies.py` y los tres e2e de onboarding/tour **ALL OK**; revisión visual del onboarding (7 pasos), modal y tour a 375 px con 0 `pageerror`; review nativo `review-9d44060d62b5b833` (medium, reliability) **approved + acknowledged** (0 blockers, 7 advisories no bloqueantes documentadas en `odd/tasks/132-9-superficies-sin-ruta.md`). Docs: spec `docs/superpowers/specs/2026-10-26-f132-9-superficies-sin-ruta-design.md`, task `odd/tasks/132-9-superficies-sin-ruta.md`, mockup `.superpowers/brainstorm/132.9-superficies-20261026/content/01-superficies-direcciones.html`, detalle `NOCTURNO-MINIMAL.md` §24. **Mergeada en `main` el 2026-10-26 (`4730bf9d`, fast-forward sobre `ff37d75a`); worktree `132.9-superficies` cerrado.** Post-merge en el checkout (con el fix P0 local sin commitear): build limpio y **202/1889** tests. Sin push.

### 132.10 — Reglas de ejecución y cierre (cerrada y mergeada 2026-10-26; `eacc1692`)

- [x] **Checklist por pantalla** (§12): aplicado a las 42 rutas en el barrido de cierre; sin violaciones fuera de la TabBar (migrada) y del legado sin uso (retirado).
- [x] **Reutilizar primitivas C1** (`StatsHero`, `StatsStatRow`, `StatsSection`, `ChartCard` minimal, `ChartSizing`, `TabNav` compact, `BottomSheet`, `InfoTip`) antes de crear nuevas: no se crearon primitivas nuevas; la TabBar usa tokens del sistema.
- [x] **Verificación por pantalla**: `npm run build` limpio; `npm test` **202 archivos / 1877 tests**; e2e nuevo `test_132_10_cierre.py` **ALL OK** en 375/768 (42 rutas, contenido propio, 0 `pageerror`, 0 `panel-*`, sin overflow); 84 capturas revisadas y muestra día/electric + noche/crimson; `test_f101_tour_autostart`, `test_f101_wizard_scroll`, `test_132_9_superficies`, `test_f99_home_layout`, `test_f113_carrusel` y `test_rutas_multi_segmento` (preview) verdes. `test_f101_tour.py` quedó stale con el onboarding de 7 pasos de 132.9 (espera el paso «3»); no es de 132.10.
- [x] **Cero `panel-light`/`panel-chart`/`panel-hero`** como contenedor principal en `src/pages/` de las pantallas migradas: 0 en páginas y 0 en el DOM de las 42 rutas; se retiran `Panel`, `SessionHero`, `PersonalDataCard` y `DeloadCard` (0 imports).
- [x] **Un work-unit commit por pantalla o grupo indivisible**; review nativo por candidato antes del commit: `f75f77a7` (legado), `ad7545dd` (TabBar), `91362a45` (e2e); review `review-c00ad77266b7f634` **approved + acknowledged** (7 advisories no bloqueantes de endurecimiento del e2e).
- [x] **Docs**: `docs/design/README.md` (estado y TabBar), `CHANGELOG.md`, `PLAN.md` y `NOCTURNO-MINIMAL.md` §11/§25 actualizados.
- [x] **TabBar** (§11): dirección **B · regla superior** aprobada en mockup; hairline, 4 destinos, 56 px táctiles, iconos 21 px, etiquetas Barlow 600 9 px y regla de 2 px en el activo.
- [x] **Cierre global**: build y suite verdes; las **42 rutas** del inventario marcadas `[x]`; sin rutas huérfanas (`router.tsx` vs `pages/`: 42 + redirect + catch-all); 132.9 ya mergeada antes (`4730bf9d`).

**Evidencia de cierre (2026-10-26)**: `npm run build` limpio; `npm test` **202 archivos / 1877 tests**; e2e nuevo `test_132_10_cierre.py` **ALL OK** (42 rutas × 375/768 con contenido propio, 0 `pageerror`, 0 `panel-*`, TabBar visible, sin overflow; 84 capturas en `.tmp/132.10-audit/`); muestra visual día/electric + noche/crimson; `test_f101_tour_autostart`, `test_f101_wizard_scroll`, `test_132_9_superficies`, `test_f99_home_layout`, `test_f113_carrusel` y `test_rutas_multi_segmento` (preview) **ALL OK**. `test_f101_tour.py` quedó stale con el onboarding de 7 pasos de 132.9; `test_f45b2` sigue rojo en `main` (no muestra «Ya entreno aquí»; A/B idéntico) y `test_f103_smoke` mantiene su reset de DB pre-existente: no son de esta fase. Review `review-c00ad77266b7f634` **approved + acknowledged**; 7 advisories no bloqueantes de endurecimiento del e2e (atribución de `pageerror`, timing de `panel-*`, TabBar sin asserts, captura no pytest, seed, quick session y contenido tautológico) quedan como follow-up de tests. **Mergeada en `main` el 2026-10-26 (`eacc1692`, ff-only); worktree `132.10-cierre` cerrado; push a `origin/main`.**

**Criterio de aceptación**: cumplido. Las 35 rutas pendientes quedaron `[x]` con evidencia (commit + e2e + verificación visual), la app conserva todas sus funciones y datos, y no queda ninguna pantalla con el lenguaje visual anterior.

## Era 13 — Cierre 2026-10-29 (Fase 125)

### Fase 125 — Salida de datos que la app no decide — CERRADA (2026-10-29)

**Objetivo**: eliminar las dos rutas por las que salían datos sin intervención de la app.

- [x] **Backup del sistema**: `android:allowBackup="false"` + `android:dataExtractionRules="@xml/data_extraction_rules"` con exclusión de `cloud-backup` y `device-transfer`. Verificado en el manifest fusionado de `assembleDebug`.
- [x] **Avatares de Unsplash**: los 12 presets viven en `public/avatars/avatar-01.jpg`…`avatar-12.jpg`; `AvatarPicker` usa paths locales y `isSafeAvatarUri` ya no acepta hosts remotos (solo data URLs y `/avatars/avatar-NN.jpg`).
- **Verificación**: smoke nativo por CDP: 12 presets, **0 requests a Unsplash**, avatar renderizado (`naturalWidth=200`); `avatar.test.ts` y suite **207 archivos / 1953 passed + 1 skipped**; build limpio. Commits `54b3469d` (backup/permisos), `c6e9be16` (avatares locales) y el cierre de allowlist en el commit de archivo.

## Era 14 — Cierre 2026-11-02 (Fase 134)

### Fase 134 — Estado persistente entre pantallas — CERRADA (2026-11-02)

**Objetivo**: que salir de una pantalla y volver no borre búsqueda, filtros, pestaña, día seleccionado, scroll ni un borrador a medio armar.

**Origen**: reporte del usuario sobre tres flujos concretos (buscar una rutina, crear una rutina, buscar un ejercicio) que se reseteaban al entrar y salir. La investigación ampliada encontró cinco causas distintas con el mismo síntoma.

- [x] **T1 — Back de Android**: pila LIFO de handlers (`src/lib/backHandlers.ts`) con un único `backButton` montado en `AppShell`; con un overlay abierto el back lo cierra y no abandona la pantalla. Migrados 13 overlays; la confirmación de salida de la sesión pasa a la misma pila con prioridad menor. Commit `a4f5e87c`.
- [x] **T2 — Borradores**: `routineDraftStore` y `plannerStore` con `persist` sobre el storage debounced extraído a `src/lib/debouncedPersistStorage.ts`; el borrador de rutina sobrevive a cambiar de apartado, al back, a inspeccionar un ejercicio y a una recarga, con aviso «Retomamos tu borrador» + «Descartar». Commits `1840da5c` y `6298feba`.
- [x] **T3 — URL como fuente de verdad**: `useUrlState` con validación y escritura `replace`; `BackLink` vuelve con `navigate(-1)` solo cuando `history.state.idx > 0`. 11 pantallas migradas (ejercicios, rutinas, detalle, estadísticas, guías, papers, cuerpo, pasos, logros, suplementos, calculadoras). Commit `407392bb`.
- [x] **T4 — Scroll**: `scrollMemory` + `useScrollRestoration` (listener pasivo con rAF, sin estado de React; reintento acotado mientras el contenido crece) y `useElementScrollMemory` para el panel de días. Commit `a0c7d0bf`.
- **Verificación**: `npm run build` limpio; suite **223 archivos / 2024 passed + 1 skipped**. e2e oficiales verdes: `test_132_3_rutinas_detalle.py`, `test_132_3_rutinas_builder.py`, `test_f84b_pasos.py`, `test_f132_4_actividad.py`; `test_f132_7_aprender.py` sigue rojo por dos fallos **preexistentes comprobados contra el base `495a419b`**. Emulador Pixel_10: `verify_back_overlay.py`, `verify_draft_persistence.py`, `verify_url_state.py` y `verify_scroll_restore.py` verdes, 0 `pageerror`.
- **Review nativo**: cuatro candidatos revisados con corrección acotada en dos de ellos. Encontró y se corrigieron cuatro defectos reales: un `StepSheet` cerrado consumía el back; el guard de sesión se re-registraba y se comía el back del sheet de confirmación; `BackLink` quedaba muerto en deep links porque `replace` cambia la key sin crear historial; el guardado del scroll interno en el cleanup leía el `scrollTop` ya recortado y borraba la posición del día anterior.
- **Advisories no bloqueantes** (documentados en `odd/tasks/134-estado-persistente.md`): restaurar explícitamente la posición 0 (hoy «0» = «sin memoria»), el reintento de scroll es por frames, un test llamado «navega» solo despacha `pagehide`, y el panel de días no tiene cobertura e2e (sí unitaria).
- **Cierre**: `PLAN.md` sin pendientes de la fase, `CHANGELOG.md` al día, doc de feature en `odd/tasks/134-estado-persistente.md` y espejo en Engram. Sin push: la entrega queda a cargo del usuario.

## Era 15 — Cierre 2026-11-03 (Fase 128)

### Fase 128 — Crashes nativos con el SDK de Sentry — CERRADA (2026-11-03)

**Objetivo**: que Sentry vea también los crashes del **contenedor nativo** (Kotlin/Java, ANR y fallos del NDK), no solo las excepciones JS del WebView.

**Decisión**: SDK nativo directo (`io.sentry:sentry-android:8.62.0`) en vez de `@sentry/capacitor`, que fija `@sentry/react@10.76.2` como peer y el repo corre `11.6.0`. Las líneas 8.x (Android) y 11.x (web) son independientes.

- [x] **DSN en build**: `BuildConfig.SENTRY_DSN` leído de `gymlab-app/.env` con `buildConfigField`; sin `.env` o sin clave queda vacío y el SDK no inicializa. Nunca hardcodeado. Commit `767d55a6`.
- [x] **Init condicionado**: `GymLabApplication` llama a `SentryAndroid.init` solo si el flag persistido está ON; `io.sentry.auto-init=false` desactiva el ContentProvider. Opciones alineadas con la web: `tracesSampleRate = 0`, `sendDefaultPii = false`, sin session tracking. Commit `9c23d23a`.
- [x] **Consentimiento JS→nativo**: el plugin local `GymLabSettings` persiste el gate completo (producción + claves + consentimiento) en SharedPreferences (`gymlab_telemetry`); el toggle aplica init/close en el acto (`Sentry.close()` al apagar). Desvío registrado: no se sumó `@capacitor/preferences` para no agregar una dependencia. Commit `d9f36920`.
- [x] **Legal**: política ES/EN, `legal/privacidad.html` y `docs/PLAY-STORE-DATA-SAFETY.md` declaran el reporte del contenedor nativo; Data safety sigue en `Crash logs`, sin filas nuevas. Commit `1a5102c5`.
- **Verificación**: `npm run build` limpio; suite **225 archivos / 2049 passed + 1 skipped**; `assembleRelease` BUILD SUCCESSFUL; `BuildConfig.SENTRY_DSN` con el DSN real del `.env` y manifest fusionado con `GymLabApplication` + `io.sentry.auto-init=false`.
- **Verificación en el RMX5085 (Android 16)**: con el toggle ON, `shared_prefs/gymlab_telemetry.xml` queda `consent=true` y el SDK inicializa (`cache/sentry/<installation-id>/{outbox,.options-cache,.scope-cache}`); un `kill -SEGV` produce un envelope nativo de **96.590 B** que se envía al relanzar. Con el toggle OFF, `consent=false`, el SDK se cierra y un segundo `kill -SEGV` **no** genera envelope. Release limpio reinstalado; datos del usuario intactos.
- **Review nativo**: `gentle-ai review assess` → `risk: medium`, `review_due: false` (`under_budget`), sin ciclo.
- **Cierre**: detalle completo en `odd/tasks/f128-crashes-nativos.md`; sin push (decisión del usuario).

## Era 16 — Cierre 2026-11-04 (Fases 136–138)

### Fase 136 — Hallazgos de la validación física de release — CERRADA (2026-11-04)

**Objetivo**: convertir en correcciones y decisiones de producto los siete hallazgos de la validación de la release 1.0.0 en el RMX5085 (Android 16), sin cerrar ninguno por suposición.

**Resultado (7/7 corregidos)**:

- [x] **136.1 — Frecuencia muscular**: la ventana arrancaba el domingo y se derivaba con `toISOString`; ahora es móvil de 7 días en fechas locales (`countMuscleFrequency`) y el copy dice «últimos 7 días» (es/en). Commit `6abb33a6`. Teléfono: Pecho/Espalda/Bíceps/Hombro/Pierna en 1/2.
- [x] **136.2 — Copy del detalle por hora**: ramifica por `source` y estado de salud (`todayEmptyTextKey`), sin atribuir a «alta manual» un día de Health Connect y con el botón Conectar solo si la salud no está conectada. Commit `d11c3982`. Teléfono (2026-11-04): con el permiso de Pasos revocado y una fila `source: phone`, `/pasos` mostró «Conectá tu sistema de salud para ver los pasos hora a hora.» + Conectar; al reconceder volvió a dibujar (448 pasos, pico 8 h · 257).
- [x] **136.3 — «HOY · por hora» nunca dibujaba**: el plugin solo acepta `bucket: 'day'`, así que la agregación horaria pasa al plugin propio (`HealthStepsReader.readTodayStepsByHour`). Commit `6e9350c1`. Teléfono: 12.683 pasos, pico 9 h · 2.181.
- [x] **136.4 — Foto de la card perdida en silencio**: `onerror` + timeout en el resize, fallback `Capacitor.convertFileSrc`, aviso visible y consumidores blindados (`AvatarPicker`, `ProgressPhotosPage`). Commit `318714d7`. Teléfono: la foto queda detrás de la tarjeta.
- [x] **136.5 — Encabezado de letra duplicado en `/ejercicios`**: era el índice sticky conviviendo con la cabecera real; `shouldShowStickyIndex` lo oculta por opacidad mientras la cabecera sigue a la vista. Commit `4088d522`. Teléfono + preview 390×844: sin duplicado y sticky visible al scrollear.
- [x] **136.6 — Anillo de programa congelado**: `programProgressPct` medía las primeras 8 semanas desde `startDate`; ahora evalúa `max(startDate, hoy − 27) … hoy` y el anillo muestra la etiqueta «programa». Commit `e6733d72`. Teléfono: 33 % el 3-11 y 25 % el 4-11.
- [x] **136.7 — «Salir sin guardar» dejaba la sesión viva**: `confirmLeaveConfirm` resetea `useActiveWorkoutStore` antes de navegar. Commit `0144c9a9`. Teléfono: la home vuelve a «Empezar hoy».

**Verificación**: `npm run build` limpio; suite **229 archivos / 2071 passed + 1 skipped**; los siete archivos de test de la fase verdes en aislamiento (68 tests). El APK de release instalado en el RMX5085 se comparó chunk por chunk con `dist/`: **192/192 idénticos**, o sea el teléfono corre exactamente el build con los siete fixes. Assess del rango `f1ee928d..HEAD`: **medium / under_budget**, `review_due: false`.

**AAB de release**: regenerado desde `main` el 2026-11-04 09:43 (`bundleRelease`, `jar verified`), 113.687.965 B, **SHA-256 `565FD6D6533968C9A7F82F2D4690B0F642128B54FA7CB2A1774EBCD0B4FE5F50`**. Sin push (decisión del usuario).

**Cierre**: detalle completo en `odd/tasks/fase-136-hallazgos.md`.


### Fase 137 — Volumen muscular con ventana mensual (v1) y señales avanzadas (v2) — CERRADA (2026-11-04)

**Objetivo**: reemplazar «frecuencia muscular» (días tocados en 7 días contra una cuota fija) por volumen semanal por músculo sobre 28 días móviles, con separación de los grupos grandes, volumen efectivo y alertas accionables.

**Resultado**:

- **v1 (dominio + UI)**: `volumeGroup` con 12 grupos y `attributeVolume` en tres estados (atribuido / excluido por diseño / sin datos); `volumeModel` cuenta directas y efectivas en la ventana móvil, mide cobertura y descarta cardio/movilidad; `volumeSignals` con abandono (>10 días), consistencia semanal, antagonistas (ratio 1,5 con mínimo 6 series) y distribución de reps. UI «Mapa de volumen» en Estadísticas → Entreno con toggle 7/28, banda en series directas, efectivas aparte, hasta 3 señales accionables y detalle con 4 semanas + reps + descanso. Se retiraron `MuscleFrequencyView` y `muscleFrequency.ts`. Commits `594f09b7`, `a89b390a`, `249a312f`, `549f8b77`, `b45b36e5`.
- **Ajustes post-validación**: el abandono dice «sin series directas» (no «sin entrenar») y los antagonistas usan volumen efectivo (bíceps/tríceps pasó de 10× a 1,6×). Commit `48754326`.
- **v2 (descanso)**: `restBetweenExposuresByVolumeGroup` mide la mediana de días entre exposiciones por grupo (`under` <2, `ok` 2–10, `detrained` >10) y la fila expandible muestra «Descanso mediano · 8 d entre 3 exposiciones». Commits `86989a83`, `01eebedd`.
- **137.8 — decisión de producto (2026-11-04)**: se mantiene **una única tabla global** de bandas. El modelo cuenta series, no intensidad ni RIR; en fuerza y resistencia el estímulo no se mide en series, así que bandas por `profile.objective` serían arbitrarias. Las bandas por objetivo quedan como idea futura, sin código.
- **137.9 — cubierta por F138**: el catálogo quedó sin ejercicios «sin datos» (pierna 116/116; hombro 102/120 + 18 excluidos por diseño).

**Verificación**: `npm test` **233 archivos / 2121 passed + 1 skipped**; `npm run build` limpio. Validación en RMX5085 (2026-11-04): «Volumen muscular · Últimos 28 días», toggle 7/28, señales («Sumá 11 series de Isquios», «Bíceps/Tríceps 1,6×», «Tríceps sin series directas hace 55 días»), detalle con «4 semanas», reps y descanso. Sin cambios de UI desde esa validación (F138 es solo dominio).

**Pendiente de release**: push (decisión del usuario).

**AAB de release (2026-11-04)**: regenerado desde `main` con `bundleRelease` (F138 incluida), 113.694.759 B (108,43 MB), **SHA-256 `0ADA0563B9194DF3E0591CB0EB44281DFFEF8DEB4BC05508FE5C59B371C111D3`**; `jarsigner -verify` → `jar verified` (exit 0). El `index.html` dentro del bundle coincide byte a byte con `dist/index.html`. Ruta: `android/app/build/outputs/bundle/release/app-release.aab`.


### Fase 138 — Segmentación por evidencia de los ejercicios restantes — CERRADA (2026-11-04)

**Objetivo**: completar la atribución de volumen de todo el catálogo con el mismo estándar que el peso muerto (primario + sinérgicos con factor), separando lo que no aporta series de hipertrofia.

**Origen (verbatim)**: «para otra fase debemos buscar como segmentar los demas ejercicios que quedan con evidencia cientifica al igual que este, anotalo y seguimos con esta» (2026-11-04).

**Resultado (138.1–138.4)**:

- [x] **138.1 — Inventario**: sobre el catálogo completo (873 = 821 ampliados + 52 curados), pierna quedaba en 122 con banda, 86 excluidos y **67 sin datos** (no 41: la medición previa era solo del seed ampliado). Hombro: 102/120 con banda + 18 excluidos por diseño.
- [x] **138.2 — Excluir no-hipertrofia**: saltos, olímpicos (cargada/arrancada/clean/snatch/env[ií][oó]n), strongman, arrastres, cardio y drills pasan a `excluded`. Commit `d4dafb45`.
- [x] **138.3 — Reglas de los restantes**: plurales (`sentadillas?`, `squats?`, `step[-_ ]?ups?`, `zancadas?`, `lunges?`, `b[úu]lgaras?`, `leg extensions?`, `pasos al cajón`) que eran la causa real de los sin datos; hiperextensión inversa, monster walk y elevaciones laterales de pierna al glúteo; sinérgico glúteo en plurales e isquios en la hiperextensión inversa; exclusión de estiramiento/SMR/yoga/cardio/pliometría/drills/halterofilia/strongman; excepción acotada para la sentadilla cargada con saco. Commit `5307c1c6` + correcciones `867d6c1e`.
- [x] **138.4 — Re-medición**: pierna **275 = 64 cuádriceps + 34 isquios + 13 gemelos + 5 glúteo (116 con banda) + 159 excluidos + 0 sin datos**. Cobertura de fuerza de pierna **100 %** (antes 64,6 %). La exclusión de movilidad también limpió el resto del catálogo (pecho 79→75, espalda 107→93, hombro 88→82, bíceps 53→51, tríceps 69→67, abdomen 91→89, antebrazo 23→22 con banda). Ninguna rutina del seed usa un ejercicio de pierna que haya quedado excluido.

**Verificación**: `npm test` **233 archivos / 2121 passed + 1 skipped**; `npm run build` limpio; review `review-639a27c1c50ee158` (medium, `reliability`) **approved + acknowledged** para `5307c1c6`; el follow-up `867d6c1e` quedó sin aprobación porque el review `review-a5466a2e2f574834` se bloqueó en la validación acotada (3 capturas del validador fallidas), sin hallazgos de código abiertos.

**Cierre**: tabla de fuentes, decisiones y log en `odd/tasks/fase-138-segmentacion.md`.


## Era 17 — Cierre 2026-11-05 (Fases 139–143)

### Fase 139 — Correctitud del dominio: bugs y contratos divergentes — CERRADA (2026-11-05)

**Objetivo**: corregir los defectos de `src/domain` detectados en la auditoría read-only del 2026-11-04, sin rediseñar métricas ni tocar UI.

**Resultado (18/18)**:

- **Fechas y ventanas**: `pastComparison.weeklyVolume` normaliza por 30/90/180 (139.1); `detectDeloadSignal` usa `localDateOf` + `weekStartKey` (lunes) + ventanas locales 21/42 con `now` inyectable (139.2); `deloadDayProgress` e `isCheckedToday` usan fecha local (139.3). Commits `c1574ace`, `3ec5e377`, `21269848`, `0ad6b2cf`, `bd13f2ed`.
- **Contrato semanal único**: `weekVolume.ts` (semana calendario, `previous = 0` neutro, umbrales 5/−10 en un solo lugar) consumido por `statsOverview`, `insights` y `weeklySummary`; `workouts.weeklyVolume` pasa de rolling de 7 días a semana calendario (139.4/139.15). Commits `df085ecd`, `deb7badd`.
- **Contratos duplicados**: `groupAllSetsByExercise` vs `groupSetsByExercise` (139.5); `isWorkingSet` única definición (139.6); `longestDailyRun` único (139.7); la home usa `weeklySummary.volume` (139.8); `weeklyGoalProgress` reutiliza `workoutsInCurrentWeek` (139.9). Commits `1c2ec1ac`, `11140fe9`, `92a391f7`, `2f4d2c42`, `e42606a3`.
- **Import CSV**: sin ids huérfanos, las series sin match se descartan y no se crean sesiones vacías (139.10); parser por registros con comillas escapadas y campos multilínea (139.11); `completed` normalizado (`no|false|0|n` / `yes|true|1|s`) (139.12). Commits `10a7104e`, `97dc96d3`.
- **Umbrales y tarjeta**: umbrales de deload compartidos (139.13); plantillas rápidas corregidas a ids reales (139.14); score de recuperación invertido corregido (139.16); tarjeta de sesión sin calentamientos (139.17). Commits `d28bf66e`, `fcbbd7d0`, `b37f84d0`, `3f7d8e9d`.
- **Remos como fuerza**: `CARDIO_RE` deja de incluir `\brow\b` (solo `rowing` es cardio); 31 filas pasan de cardio a fuerza; migración Dexie v19 `reclassifyRowExercises` para las categorías ya persistidas (139.18). Commits `84613486`, `c75a657d`, `57109c8c`.

**Verificación**: suite **241 archivos / 2204 passed + 1 skipped**; build limpio; `grep toISOString src/domain` solo devuelve comentarios; 11 linajes de review aprobados y quemados (uno con refuter + corrección acotada + validador).

**Cierre**: detalle, evidencia `archivo:línea` y log en `odd/tasks/fase-139-correctitud-dominio.md`; handoff `odd/tasks/sesion-2026-11-05-f139.md`.

### Fase 140 — Follow-ups de la Fase 139 (robustez) — CERRADA (2026-11-05)

**Objetivo**: cerrar los avisos no bloqueantes del review de la F139 con tests y robustez, sin tocar métricas ni producto.

**Resultado (6/6)**:

- **140.1**: test conductual de equivalencia de `weeklySummary.volume` con la última barra de `buildWeeklyVolumeSeries` (semana vacía, solo semanas previas, borde domingo/lunes). Commit `0d6911c8`.
- **140.2**: `useRecentLoadHistory` devuelve `allSetsByExercise`; consumidores actualizados. Commit `5d309287`.
- **140.3**: caso de un solo día en `longestDailyRun` y forwarder inline. Commit `c25270d4`.
- **140.4**: CSV con comillas sin cerrar: recuperación línea por línea, línea física en los errores y `completed` vacío = `true`. Commit `147df9de`.
- **140.5**: tests de tarjeta con un ejercicio solo de calentamientos y sesión solo de calentamientos. Commit `4c9d8e4e`.
- **140.6**: verificación.

**Verificación**: suite **241 archivos / 2204 passed + 1 skipped**; build limpio; review `review-9c23cad7798db0ee` (readability + reliability) aprobado y quemado. Avisos no bloqueantes que abrieron la F141: fallback de CSV con multilínea, `csv.trim()` desplaza la línea física, `CsvParse.records` sin usar, guard de la home matchea `volumePct`, resolver `undefined` sin test.

**Cierre**: `odd/tasks/fase-140-followups-139.md`.

### Fase 141 — Avisos no bloqueantes de la Fase 140 — CERRADA (2026-11-05)

**Objetivo**: cerrar los cinco avisos del review de la F140 con tests y robustez acotada, sin tocar producto ni métricas.

**Resultado (5/5)**:

- **141.1 — CSV multilínea + comilla sin cerrar**: la recuperación conserva los registros completos previos al tramo roto y solo re-parsea el resto. Commit `bfa26b1b`.
- **141.2 — Línea física con preámbulo en blanco**: el recorte conserva el offset de línea. Commit `bfa26b1b`.
- **141.3 — `CsvParse.records`**: se consume en la recuperación (consecuencia de 141.1). Commit `bfa26b1b`.
- **141.4 — Guard de la home**: `weeklySummary?.volume` ya no matchea el prefijo `volumePct`. Commit `5894c9b1`.
- **141.5 — Resolver `undefined`**: test de caracterización (la serie se descarta y el nombre queda en `unmatched`). Commit `bfa26b1b`.
- **141.6 — Verificación**: suite **241 archivos / 2207 passed + 1 skipped**; build limpio; assess **medium / under_budget** (`review_due: false`).

**Cierre**: `odd/tasks/fase-141-avisos-f140.md`.

### Fase 142 — Auditoría de tokens de cardio (`jump`/`run`/`ski`) — CERRADA (2026-11-05)

**Objetivo**: resolver los falsos positivos de `CARDIO_RE` de la auditoría asociada a F139.18 con decisiones de producto caso por caso.

**Decisiones de producto**:

- `chest-push-with-run-release` → **fuerza**: el token suelto `run` deja de implicar cardio (solo `running`/`treadmill`); el empuje suma volumen de pecho.
- `incline-push-up-depth-jump` → **fuerza**: una flexión/empuje de pecho con salto no es cardio; el salto es el componente pliométrico (F138 lo sigue excluyendo del volumen).
- Los **20 saltos de pierna/glúteo** y `rope-jumping` → **siguen cardio**; el volumen ya los excluye por F138. `ski` no matchea ningún ejercicio del catálogo.

**Resultado (4/4)**:

- **142.1–142.3**: `CARDIO_RE` sin `run`; `PUSH_STRENGTH_RE` para empujes/flexiones; los 20 saltos conservan cardio. Commit `0fb98ab7`.
- **142.4 — Migración Dexie v20** `reclassifyChestPushExercises`: corrige solo los dos slugs persistidos, idempotente. Commit `0fb98ab7`.
- **142.5 — Verificación**: suite **243 archivos / 2248 passed + 1 skipped**; build limpio; verificador independiente S1–S4 MET (873 filas seed + 821 remotas, exactamente 2 cambios); review nativo `review-43bcc95b6855a524` (reliability) **aprobado y quemado**. Avisos que abrieron la F143: upgrade real de Dexie no testeado, `PUSH_STRENGTH_RE` más amplio que S2, falta test durable de diff de catálogo y guards `db.verno` débiles.

**Cierre**: `odd/tasks/fase-142-auditoria-tokens-cardio.md`; commits `0fb98ab7`, `d9701abb`, `45fcb55c`.

### Fase 143 — Avisos del review de la Fase 142 — CERRADA (2026-11-05)

**Objetivo**: cerrar los cuatro avisos no bloqueantes de `review-43bcc95b6855a524`.

**Resultado (4/4)**:

- **143.1 (R3-002)**: estiramiento/movilidad explícitos ganan sobre `push-up`; `release` no descalifica un empuje de pecho. Commit `326bf75e`.
- **143.2 (R3-003)**: test durable `cardioTokenRegression.test.ts` que compara el heurístico actual con el previo a F142 sobre 873 filas seed + 821 remotas y exige exactamente los dos empujes; probado por mutación con un tercer slug. Commit `326bf75e`.
- **143.3 (R3-001, R3-004)**: `fake-indexeddb@6.2.7` (devDependency) y `dexieUpgrades.test.ts` con upgrades reales v19→v20 y v18→v19→v20; se retiraron los tres guards `db.verno`; probado por mutación vaciando los callbacks. Commit `232c8197`.
- **143.4 — Verificación**: suite **246 archivos / 2254 passed + 1 skipped**; build limpio; verificador independiente S1/S2 MET, blocker del guard residual corregido; test de paridad `f143HeuristicParity.test.ts` incorporado. Assess **medium / under_budget** (`review_due: false`).

**Cierre**: `odd/tasks/fase-143-avisos-review-f142.md`; commits `326bf75e`, `232c8197`, `65e426fa`, `4486252f`; handoff de la sesión `odd/tasks/sesion-2026-11-05-f141-f143.md`.


## Era 18 — Cierre 2026-11-05 (notas de cierre)

### Auditoría de `/domain` (2026-11-04) — COMPLETADA

**Objetivo**: auditoría read-only de `src/domain` para separar bugs de mejoras no-bug antes de abrir la Fase 139.

**Resultado**: 106 archivos y 11.502 líneas, con jscpd en **0,81 %** de duplicación textual. Los bugs y contratos divergentes se movieron a la Fase 139 (cerrada, Era 17) con evidencia `archivo:línea`; las mejoras no-bug (normalizadores de fecha, clones de timer, splits, una pasada por serie) quedaron inventariadas en `odd/tasks/fase-139-correctitud-dominio.md`. El caso `prs`/`benchmark` **no** era duplicación: `benchmark` delega en `prs`.

**Cierre**: inventario en `odd/tasks/fase-139-correctitud-dominio.md`; los defectos derivados se cerraron en la F139 y los tokens de cardio en la F142 (Era 17).

### Mejoras identificadas sin fase — RESUELTAS (2026-10-30/31)

- **e2e de la barra de acciones (2026-10-30):** `test_f105.py`, `test_f93_t22_quick.py` y `test_f123_selector_alfa.py` ya contemplan el descanso/idioma y dan **ALL OK**; `test_f47.py` también quedó verde. Evidencia en `odd/tasks/calculos-fase-0.md` L28 y commits `f818e42b`/`8aaaba44`.
- **Nombres de día de rutina sin localizar (2026-10-31):** se cableó `localizeRoutineDay`/`localizeRoutine` en home, selectores, plan predefinido (preview + persistencia) y clonado; sin tocar el seed ni migrar datos. Evidencia en `odd/tasks/mejoras-identificadas.md` (T1, commit `a0987779`).
- **Notificaciones, permiso bloqueado sin salida (2026-10-31):** Ajustes suma «Abrir ajustes del sistema» con plugin local Android `GymLabSettings`; verificado en emulador Pixel_10 (permiso denegado → `AppNotificationSettingsActivity`). Evidencia en `odd/tasks/mejoras-identificadas.md` (T2).

> El follow-up iOS de «Abrir ajustes del sistema» sigue abierto en `PLAN.md`: requiere plugin Swift y verificación en Xcode/Mac.

### Subtareas opcionales (P3) — ya archivadas (2026-10-26)

`39.D`, `46.U3`, `123.F` y `123.F-2` quedaron archivadas en la Era 11 (`COMPLETED.md`). `39.D` y `46.U3` no se ejecutaron; `123.F` y `123.F-2` se cerraron con `9d0183ec`.


## Era 19 — Cierre 2026-11-07 (ítems resueltos de fases abiertas)

> Archivo de los ítems ya cumplidos que vivían con checkbox en `PLAN.md`. Las fases siguen abiertas por sus pendientes; acá queda la evidencia de lo terminado.

### Play Store — revisión de políticas (2026-10-19 · código cerrado 2026-10-21)

- **Health Connect — link de privacidad roto:** `strings.xml` → `https://gymlab.dev/privacidad`. Verificado en emulador-5554: `PermissionsRationaleActivity` carga `https://gymlab.dev/privacidad/` (title «Política de Privacidad — GymLab»); el dominio viejo `gymlab.app/privacidad` responde **404** (comprobado con fetch).
- **Divulgación de Health Connect en la política web:** sección 6 «Salud y actividad física» en `WebGymLab/src/pages/privacidad.astro` (12 secciones) y en la política in-app (`privacidad.secciones.salud` + `permisos`, es/en). Deployada primero (`329ecb3`) y actualizada el 2026-10-30 (política 29/10, región UE y retención): `https://gymlab.dev/es/privacidad/` y `/en/privacidad/` verificados en producción.
- **Política live 29/10:** desplegada en WebGymLab “datos pseudónimos” + telemetría OFF por defecto (ES/EN verificados en producción, 2026-10-30).
- **Permisos/divulgación:** `PermissionsRationaleActivity` + alias declarados en el manifest y apuntando a la política correcta (verificado en emulador).
- **Email de contacto:** código unificado a `gymlab@gymlab.dev` (`src/config/contact.ts`). Buzón resuelto el 2026-10-21 con **Cloudflare Email Routing (gratis)**: `gymlab@gymlab.dev` → destino personal verificado; MX, SPF y DKIM propagados (verificados desde 1.1.1.1 y 8.8.8.8) y **prueba real de recepción OK**. Sin buzón pago. Nota: Email Routing es solo recepción; las respuestas salen desde el Gmail personal.
- **Hallazgo resuelto (2026-10-22) — `SITE_URL`:** `src/hooks/useSeo.ts` e `index.html` (canonical + `og:url` + `og:image`) apuntaban a `https://gymlab.app`, que no es propiedad del proyecto. Con el deploy en `app.gymlab.dev` pasaron a ese host y `wrangler.jsonc` declara el custom domain.
- **Hallazgo resuelto (2026-10-23) — `robots` de `app.gymlab.dev`:** se declaraba `robots: index, follow` y su `/robots.txt` respondía el HTML del SPA con `text/html`, así que competía con la landing sin aportar contenido. `index.html` pasa a `noindex, nofollow` y `public/robots.txt` (nuevo) responde como texto con `Allow: /`; el rastreo queda permitido **a propósito**, porque un `Disallow` impediría leer el `noindex` y la URL terminaría indexada sin contenido. La superficie indexable queda entera del lado de `gymlab.dev`. Verificado: `npm run build` limpio, `dist/robots.txt` presente, `dist/index.html` con el meta nuevo, `npm test` **167 archivos / 1666 tests**; review Gentle AI `review-11db9ea7edece812` (medium, 1 lente) **approved con 0 hallazgos**, autoridad quemada. Commit `d735a532`. Contexto y seguimiento SEO: repo `WebGymLab`, `odd/tasks/seo-copy-indexable.md` (T15.4).

### Fase 124 — Telemetría móvil (5 tareas cerradas; queda la verificación de red del release)

- **Proyectos creados (2026-10-22):** Sentry **EU** (`ingest.de.sentry.io`) y PostHog **EU Cloud** (proyecto 316300). Claves cargadas en `.env` local.
- **Cloudflare → Worker `gymlab-app` → Builds:** **Build variables** (`VITE_SENTRY_DSN`, `VITE_POSTHOG_PROJECT_KEY`) + **Retry build** (2026-10-22). Verificado en producción: `index-XXlCnQlq.js` lleva el DSN y la clave, y salen `POST https://eu.i.posthog.com/e/` y `/i/v0/e/`.
- **`gymlab-app/.env` local** con las mismas dos variables para el build del APK (`.env` está gitignoreado).
- **Verificado con el build de producción servido en local:** el gate abre y salen `POST https://eu.i.posthog.com/e/` y `/i/v0/e/`.
- **CHANGELOG** bajo `[Unreleased] → Changed`.

### Fase 126 — Legal y Play (3 tareas cerradas; faltan declaraciones y texto de HealthKit)

- **`/privacidad` + `/terminos` (ES/EN, repo `WebGymLab`):** “datos pseudónimos” y telemetría OFF por defecto desplegados y verificados en producción; Sentry/PostHog declarados.
- **Región y retención:** Sentry/PostHog como encargados en la UE (`ingest.de.sentry.io`, `eu.i.posthog.com`); Sentry errores hasta 30 días y PostHog eventos hasta 1 año; sin publicidad ni venta.
- **Backup del sistema:** la Fase 125 lo dejó en `false` (`allowBackup="false"` + `dataExtractionRules`); no hay backup que declarar en la política.

### Fase 130 — Publicación en Play Store (6 ítems cerrados; la subida sigue pendiente)

- **Keystore + signingConfig:** `android/gymlab-release.jks` + `android/keystore.properties` (gitignoreados) + `signingConfigs.release`; `bundleRelease` firmado y `jarsigner` verificado.
- **Backup del keystore en KeePass *(parcial)*:** el owner confirmó la copia en KeePass (2026-10-30). La segunda copia fuera de KeePass sigue pendiente en `PLAN.md`.
- **AAB firmado:** `app-release.aab` (111,7 MB) con `jar verified`.
- **APK release firmado:** `app-release.apk` verificado con `apksigner` (v2, `CN=GymLab`); copia en `Escritorio\GymLab-1.0.0-release.apk`.
- **Ficha preparada *(parcial)*:** feature graphic, screenshots PNG, textos ES/EN (la app ya arranca en inglés; la ficha no puede quedar solo en español) → `release/play-store/` (2026-10-30). La subida a Play Console sigue pendiente en `PLAN.md`.
- **Fase 126:** región de tratamiento (UE) y plazos de retención agregados a la política in-app/estática y web.

### Fase 131 — Endurecimiento de Cloudflare (4 tareas cerradas; quedan MFA, DNSSEC y Bot Fight Mode)

- **HSTS y Minimum TLS 1.2** en SSL/TLS → Edge Certificates — aplicados y verificados (`odd/tasks/cloudflare-endurecimiento.md`).
- **DMARC** (`_dmarc` TXT con `p=none` + `rua`) y **CAA** restringiendo las CAs — aplicados y verificados.
- **`security.txt` y headers de seguridad** en la landing (repo `WebGymLab`) — cerrados (`b61a333` + `public/_headers`), 200 en producción.
- **Verificación de cada fix** con los comandos del task doc — verificados los aplicados; MFA, DNSSEC y Bot Fight Mode siguen abiertos en `PLAN.md`.
- **Verificación 2026-10-24:** el MCP se re-autenticó con escritura y aplicó HSTS, TLS 1.2, DMARC, CAA y el WAF/rate limiting; el RUM de la zona sí está instalado (`siteTag 59ae492f…`). Los builds fallidos siguen sin un endpoint útil.


## Era 20 — Cierre 2026-11-07 (Fase 144 — Acoplamiento y ortogonalidad)

**Objetivo**: medir el acoplamiento real de `gymlab-app/src` y bajar los hotspots que encarecían agregar features, sin cambiar comportamiento.

**Resultado**:
- **Guardrail reproducible**: `npm run audit:architecture` con baseline versionado; falla solo por métricas de acoplamiento (no por crecimiento de archivos/aristas).
- **Charts**: 15 primitivos movidos de `components/stats` a `components/charts` (renames 100 %); `statsExternalImporters` 22→1 (solo `EstadisticasPage`).
- **Inversiones de capas**: `data→store(value)=0`, `domain→hooks|data|i18n=0`; reset inyectado desde `app/resetStores`; tipos y claves a `domain`.
- **Frontera de datos**: `ui→db=0`; `ui→repos=0` (18 archivos pasaron por hooks).
- **God files**: `db.ts` 597→9 líneas (schema/migrations/uid/syncHooks); `activeWorkoutStore` en slices; `onboarding/steps.tsx` 520→módulos por paso; `ExercisePicker` 371→225 + hook/fila; `RestTimer` 383→265 + `RestTimerOptions`; `ExerciseBlock` 429→362 + cabecera.
- **Limpieza**: 11 archivos muertos y sus 2 tests sin consumidores borrados; barrel `components/settings/index.ts` eliminado; `lib`/telemetría directa documentados como excepción.

**Decisiones de cierre**: `EntrenarPage` (composition root) y `useActiveSession` (fachada de hooks) no se parten sin tests de página; `domain/types`/`onboarding`/`settings` se mantienen como shared kernel type-only; dividirlos no reduce acoplamiento runtime.

**Línea base → cierre**: archivos 663→684, líneas 70.793→70.572, aristas 2.504→2.564; **cycles 0**, `domainExternal 0`, `data→store 0`, `domain→hooks|data|i18n 0`, `ui→db 0`, `ui→repos 0`, `statsExternal 22→1`, `deadFiles 12→0`, archivos >200 87→85, fanOut>10 57→56. Suite **250 archivos / 2297 passed + 1 skipped → 254 / 2323 + 1 skipped**; build limpio.

**Verificación**: audit verde; suite completa; e2e `test_f113_carrusel` y `test_supplements_seed` **ALL OK**. Los e2e `test_f101_tour`, `test_f104` y `test_f103_smoke` siguen fallando por drift previo (labels con descripción, `/perfil` sin VolumeChart, precondición de reset), no por esta fase.

**Cierre**: detalle, specs, decisiones y log en `odd/tasks/fase-144-acoplamiento-ortogonalidad.md` y `odd/tasks/fase-144-0-linea-base-funcional.md`; handoff de la sesión en `odd/tasks/sesion-2026-11-07-f144.md`. Sin push.


## Handoff de F91 · rendimiento (sesión 2026-09-11, histórico)

> Preservado desde `PLAN.md` al archivar la fase (2026-10-10). El «WIP F63» que describe ya se resolvió; los commits hoy están también en `origin`.

> **LEER PRIMERO por la próxima sesión.** Cómo retomar sin lagunas.

### Qué se completó (Fase 91, SIN push, commits en `main` local)

| Bloque | Estado | Commits |
|---|---|---|
| 91.1 Rutinas (rAF+bailout, getByIds N+1→batch, bulkAdd, virtualización builder+day panel, memo ExerciseItem/day, memo RoutineCard+badges+content-visibility) | ✅ PLAN.md marcado | `a96c32e`, `89a52bb`, `5bba29d`, `46762bf`, `f138438`, `3b2400c` |
| 91.2 Sesión activa (suscripciones finas por set, memo SetRow, persist debounced 400ms+flush, callbacks estables, bodyWeight hoisted) | ✅ PLAN.md marcado | `3798d63` (5 archivos limpios), `ce49b49` (hunk-split de 3 archivos compartidos) |
| 91.3 Estadísticas — lazy por tab (enfoque A aprobado) | ✅ PLAN.md marcado | `64862e7` |

### Estado del worktree (CRÍTICO)

- **WIP F63 sin commitear ni stagear** (lo tocan fases futuras; NUNCA stagear estos archivos, son de otro trabajo):
  - `.gitignore`, `gymlab-app/CHANGELOG.md`, `gymlab-app/PLAN.md`
  - `src/components/session/SessionSuggestions.tsx`, `src/domain/sessionSuggestions.ts`
  - `src/hooks/useActiveSession.ts`, `src/store/activeWorkoutStore.ts`, `src/pages/EntrenamientoPage.tsx` (quedan solo los hunks F63 tras `ce49b49`)
  - `src/i18n/locales/{en,es}/workout.ts`
- **Checkboxes de PLAN.md viven en el worktree sucio** (no se commitean hasta resolver el rewrite F63/F93).
- **Compromiso adquirido**: mientras exista WIP F63, cada tarea 91.x se commitea con **solo los archivos de código de esa tarea** (stage explícito por archivo, nunca `git add -A`). Si una tarea toca archivos compartidos con F63 → **hunk-split con `git apply --cached`** con patches filtrados en `%TEMP%\opencode\*-*.patch` (patrón usado en `ce49b49`).

### Convenciones del bloque (obligatorias)

1. **Restricción dura**: solo performance; patrones de render idénticos; si un fix cambia comportamiento → STOP y preguntar al usuario (con opciones y tradeoffs, una sola pregunta).
2. **Proceso por página**: explorar → **diseño corto en chat + aprobación del usuario** (skill `brainstorming`, ya acordada con el usuario: "página a página con brainstorming") → delegar a sub-agente `general` con handoff (skills `software-architecture` + `verification-before-completion` inyectadas) → verificar → commit solo código, sin push.
3. **Gates de verificación** (todos antes de commitear): `npx tsc --noEmit` (0 errores) + `npm run build` (exit 0) + `npm test` (54 files / 556 tests) + si aplica e2e `python tests/e2e/scripts/with_server.py tests/e2e/test_f88.py` (ALL OK).
4. **Commits**: `perf:` conventional (ver log: `perf: ... (F91.x)`), un commit por tarea, sin push (el usuario hace push manualmente).
5. **CHANGELOG.md**: NO tocarlo mientras sea WIP ajeno; se integra en el rewrite F63/F93.
6. **Engram**: guardar hitos al cerrar cada página (`engram_remember`, topic `fase91-rendimiento`), briefing al arrancar la sesión.
7. **Rate limit del provider al delegar**: puede fallar el primer intento de sub-agente; reintentar una vez con la misma tarea.

### Decisiones tomadas (no re-preguntar)

- Estrategia frente al choque WIP F63 ↔ 91.x: **stage por hunks** (elegida por el usuario).
- Shell/global (91.4) NO es página → **pase final** después de las páginas concretas (elegido por el usuario: "Páginas primero, shell al final").
- Tab `entreno` con datos corporales pero cero entrenos → mostrar **empty state con CTA** en vez del panel lleno de ceros (aceptado por el usuario).
- Rechazado por el usuario el bloque 91.3 "GLOBAL/SHELL muy general" → reorganizado **página a página** (esta sección 91.3).
- `using-workflow` NO se usa en este bloque (es para crear algo nuevo); se usa `brainstorming`.
- "Verificar con Performance panel" de 91.1.1/91.1.2 **sin marcar** → medición manual diferida a 91.6.

### Baseline (auditoría 2026-09-11, `docs/performance-audit-2026-09-11.md`)

JS inicial ~557 kB raw/~182 kB gz · posthog 274 kB y Sentry 475 kB gated · reseeder 232 kB por boot · PWA precache 3.7 MB, `.jpg` ejercicios 97.5 MB sin cachear (offline roto) · Google Fonts `@import` render-blocking.

### Próximos pasos (orden del checklist 91.3)

1. **Entrenar home (`/`)** — auditoría de hot paths y hooks compartidos (chunk lazy 42.21 kB).
2. Fichas de detalle (`/rutinas/:slug`, `/ejercicios/:slug`, `/guias/:slug`, `/papers/:slug`).
3. Histórico de sesión (`/entrenamiento/:id`).
4. Biblioteca de ejercicios (`/ejercicios` + ficha).
5. Calendario (`/calendario`).
6. Más / Perfil / Ajustes.
7. Calculadoras · Papers/Guías · Nutrición/Suplementos/Timer (probablemente solo confirmar limpio).
   Luego 91.4 Shell (4 items), 91.5 Load/startup, 91.6 cierre (medición + CHANGELOG + integrar PLAN commiteado).

## Fixes cerrados (2026-10)

| Fix | Nombre | Entregable clave |
|-----|--------|-----------------|
| Long-press de links | Sin bocadillo de URL al mantener pulsado un link (web + Android) | El WebView mostraba un bocadillo nativo con la URL interna (`https://localhost/…`) al mantener pulsado un `<a>`; no es DOM, es UI nativa (Android), así que el fix tiene dos capas. **Web/iOS**: `src/lib/suppressLinkLongPress.ts` cancela `contextmenu` solo sobre links y solo con `pointer: coarse` (init idempotente en `src/main.tsx`), CSS `a, a *` sin callout ni selección en `src/index.css`, `ios.allowsLinkPreview:false` en `capacitor.config.ts`; TDD 5 casos (`suppressLinkLongPress.test.ts`). **Android nativo**: `MainActivity.java` consume el long-press a nivel Vista solo sobre enlaces (`HitTestResult` = `SRC_ANCHOR_TYPE`/`ANCHOR_TYPE`/`SRC_IMAGE_ANCHOR_TYPE`) preservando la selección de texto fuera de links. **Verificado en emulador Pixel_10 (API 37 / Chromium 153)**: sin bocadillo en long-press del tab «Estadísticas» (650/750/1200 ms, dos métodos de inyección) y de un ítem de «Más»; selección de texto con handles+toolbar OK; tap navega; `logcat -b crash` vacío. `npm test` **112 archivos / 1244 tests**, build limpio. Review `review-891ec3b1101185b2` **aprobado + acknowledged (authority burned)**; 2 advisories informativos parkeados en PLAN (`long-press-links.followups`: R3-001 `mailto:` fuera del filtro nativo; R3-002 gate por `pointer: coarse`). Commit `926f61b`. **Follow-ups resueltos 2026-10-09** en `650224b` (filtro nativo + `EMAIL_TYPE`/`PHONE_TYPE`/`GEO_TYPE`; capa web gatea por el puntero del evento con fallback a `pointer: coarse`; verificado en emulador con screenshots pixel-idénticos + control positivo de selección; review `review-c6cd1b9543d6f449` approved + acknowledged). **Follow-ups-2 resueltos 2026-10-14 (lotes 30–31, `38890e9`/`f40e751`)**: R3-001 validado en emulador **sin cambio** (el consumo nativo NO suprime la selección de texto email/tel/dirección-like plano; `mailto:` sigue consumido sin bocadillo) y R3-002 fix (el gate web distingue el botón del evento: solo la punta del lápiz cancela; el botón secundario conserva su menú) + borde explícito del `button` ausente (lote 31). Review `review-2fa2fef2b1b39249` approved + acknowledged. |

## Seguimiento de reviews — resueltos y CERRADOS (2026-10-08/14)

> Los advisories no bloqueantes de los reviews de F108–F119, long-press-links, F81 y F84/84d quedaron resueltos (lotes 1–33; sesión multi-worktree `seguimiento-reviews` + `main` directo): un lote por unidad de review, cada uno con verificación propia (suite completa + build; e2e del área; emulador/device donde aplica) y review nativo **approved + acknowledged (authority burned)** — o assess `under_budget` cuando no aplicaba review nuevo. **La cola quedó CERRADA el 2026-10-14 (cero residuales): este es el archivo del bloque, que dejó de existir en `PLAN.md`.** El último (`84d.nota-ambiente`) se cerró en el lote 33 — SIGILL de Chromium del emulador preview, ajeno a la app (`com.android.chrome` crashea idéntico; device real Android 16 limpio). Nota: los «Residuales: …» de las tablas de esta sección son snapshots históricos de cada lote — todos quedaron resueltos en las secciones posteriores.

| Lote | Entregable clave |
|------|-----------------|
| 108 — refresco rápido + followups | 5 advisories de `review-849aa77ac2535884` resueltos en `5bc10fb` (dedupe por modo con espera + re-ejecución; `schedule` cancela el timer pendiente antes de reprogramar; catches del tick y del refresh por visibilidad; test de refresh lento; tests «vacíos» de `stepsSync` endurecidos) y followups-2 en `9559cf4` (la espera encadena `inFlight.catch(() => {}).then(...)`; tests del rechazo con conteo de notificaciones). Reviews `review-8299a7dac861b219` + `review-e236815a19b158f9`. Residual: `108.followups-3`. |
| 109 — prsInPeriod + R3-001 | `01a3e3b`: `isInPeriod` normaliza ambos lados con `dateKey` (las fechas ISO de PR ya no dan Invalid Date; `pr-1` completa y `primer-reto` desbloquea; e2e F109 a 12/36) + el helper de dismiss del e2e espera el detach del diálogo. Review `review-48529c5299db8494`. Residuales: `109.followups`. |
| 110 — logger | `b0a5280`: `write()` nunca rompe al caller (un `data` thunk que lanza se emite como dato; un sink que falla se traga), tests de storage roto y el e2e ramifica por `status.dev` corriendo también en `--mode preview`. Review `review-69a9c1486acfd521`. Residual: `110.followups-2`. |
| 112 — reset/backup | `110ee5c`: (a)–(g) del review final + **corrección del CRITICAL `R3-BACKUP-CLEANUP`** (barrido de exports viejos del Cache ANTES de escribir el nuevo — corroborado por refuter y validado por targeted-validator). Los 2 linajes históricos (`review-3dfa69d4f362d721`, `review-dbeeb4b540eb5645`) cerrados approved + acknowledged recreando el worktree por identidad. Review `review-fce0a052e4c932db`. Residuales: `112.followups-2`. |
| 113 — carrusel de sesión | `c63d92d`: clamp en render del contador («N+1 de N» fuera), `hasRemovedGroupKey` + skip estructural del auto-avance ante borrados/renombres, constantes de barra/toast, guards de precondición con diagnóstico en e2e f113/t22, assert subsumido fuera y JSDoc de precondiciones. Review `review-3800818cd2cebad0`. Residuales: `113.followups-2`. |
| 119 — e2e planificador/card | `9469f47`: el retry del seed conserva la última excepción; el tip se descarta con espera acotada a `visible` y el click de Guardar reintenta una vez; `badgeObjectiveTruncated` `None` pasa a ser error. Review `review-494e6e1a10b973fb`. Residuales: `119.followups-3`. |
| long-press-links | `650224b`: filtro nativo con `EMAIL_TYPE`/`PHONE_TYPE`/`GEO_TYPE` (mailto/tel/geo); capa web gatea por el puntero del EVENTO (`mouse` nunca, `touch`/`pen` sí, fallback exacto a `pointer: coarse`). Verificado en emulador: long-press del mailto pixel-idéntico (hash igual) + selección vacía, control positivo de selección de texto. Review `review-c6cd1b9543d6f449`. Residuales: `long-press-links.followups-2` → **resueltos 2026-10-14 (lotes 30–31)**. |
| 81 — import CSV | `75e4268`: espera de la readiness del seed antes de resolver el catálogo (contexto expone `prepare`; orquestación extraída a `src/data/importCsv.ts`), try/catch con `import.readError`, copy de «sin coincidencia» a «ejercicios», test del id real de series (`workoutSetRepo`). Review `review-61618f1d18a201d6`. Residuales: `81.followups-2`. |

### Consolidación de residuales — lotes 9 y 10 (2026-10-10)

> Segunda tanda: los residuales test-only y parciales de lotes anteriores cerrados en `main` directo (sin worktree), un lote por unidad de review. Cada uno con review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `108.followups-3` | lote 9 · `2c38429` · review `review-39fbd3f892a45e3e` | El test del rechazo aserta el rechazo exacto (`rejects.toThrow('listener roto')`, verificado con sonda) en vez de tragárselo con `.catch(() => {})`. |
| `109.followups` | lote 9 · `2c38429` · review `review-39fbd3f892a45e3e` | Helper e2e de logros multi→1: «contador desaparecido» también es avance; cola-de-1 espera el detach del diálogo. (b) ya estaba cubierto en `stepsSync.test.ts`. |
| `110.followups-2` | lote 9 · `2c38429` · review `review-39fbd3f892a45e3e` | El spy del `console.warn` que lanza se captura y se aserta `toHaveBeenCalledTimes(1)`. |
| `113.followups-2` | lote 10 · `0a3a048` · review `review-651d1fe508f2c023` | (a) decisión pura `nextAutoAdvance` + tests propios (E1–E12) + audit de cableado; (b) skip acotado por **huella estable de composición** (`CompletionRow` con set-ids): el reviewer halló R3-001 (guard vacuo + renombre del superviviente), el targeted-validator rechazó la corrección por texto (under-fix `#n` + regresión de conflación) y la huella lo cerró de raíz; (c) e2e escenario E (UndoToast con sesión vacía). Residual nuevo: `113.followups-3`. |
| `81.followups-2` | lote 10 · `0a3a048` · review `review-651d1fe508f2c023` | (a) `handleImportCSV` limpia el mensaje previo + e2e R3-001a/b (fallo de lectura → parseo OK limpia el error); (b) test del borde de tabla vacía (`lastRow: null` → id 1). |

> Cierre verificado: `npm test` **144 archivos / 1452 tests**, `npm run build` exit 0, e2e f113 (5214), f81 (5209), f112_reset (5212), f112_reconcile (5210), f98 (5211) y f99 (5213) **ALL OK**. Quedan abiertos en `PLAN.md`: `112.followups-2(b)` (parcial — T5-R3-1, R3-NOTIFY-BACKEND, R3-PARTIAL-WIPE, R3-DEFAULT-DEPS-UNPROVED), `113.followups-3`, `source-audit-gate`, `119.followups-3`, `long-press-links.followups-2` y los de F84 (`84.unificacion-nota.followups` ×2, `84d.followups`, `84d.nota-ambiente`).

### Consolidación de residuales — lotes 11–13 (2026-10-11)

> Tercera tanda: los residuales de F112, de la unificación de nota de sesión (F84) y las auditorías de test, cerrados en `main` directo (sin worktree), un lote por unidad de review. Cada uno con review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `112.followups-2(b)` | lote 11 · `ffa8500` · review `review-2cc491779abb9890` | (a) **R3-PARTIAL-WIPE**: el wipe limpia Dexie ANTES de resetear los stores (notificaciones → transacción → stores → storage → reload): un fallo de la transacción no deja nada a medias (spec D4/§4.2/§4.3 actualizada); (b) **R3-NOTIFY-BACKEND**: `cancelNotifications` best-effort total (la adquisición del backend incluida); (c) **R3-DEFAULT-DEPS-UNPROVED**: `tests/unit/store/goalStore.test.ts`; (d) **T5-R3-1**: persistencia de logros extraída a `evaluateAchievementPersistence` + 7 tests. Residual nuevo: `112.followups-3`. |
| `84.unificacion-nota.followups` + `-2` | lote 12 · `c92ce79` · review `review-1a8b3baa490fd782` | Sheet con `persistJournalEntry` (aviso `role="alert"` + reintento, no más «guardando» colgado); tests del par de guardado y de `saveWorkoutNote`; migración con guard de tipo también en `workout.notes`; `useWorkoutNote` con `ready` (cargando ≠ vacía) + `key={workoutId}` + catch con `session.notaError`; locator e2e acotado al panel. Residual nuevo: `84.unificacion-nota.followups-3`. |
| `source-audit-gate` + `113.followups-3` | lote 13 · `23e63b5` · review `review-44a6d1d7ac5440f9` | Auditorías de fuente → **conducta real** (decisión del usuario: jsdom + Testing Library como devDeps): gate de reset a DOM real (RED por mutación), carrusel con test conductual de auto-avance (scroll centrado / no-scroll por composición) y pairing campo↔clave en el guard de logros. Residual nuevo: `lote-13.followups`. |

> Cierre verificado por lote: L11 — `npm test` **145 archivos / 1468 tests**, build 0, e2e f112 reset+reconcile (5215); L12 — **146/1475**, build 0, e2e f98_notes (5216); L13 — **147/1479**, build 0, oxlint limpio. Quedan abiertos en `PLAN.md`: `112.followups-3`, `lote-13.followups`, `119.followups-3`, `84.unificacion-nota.followups-3`, `102.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lotes 14–19 (2026-10-12)

> Cuarta tanda: el endurecimiento del reset de fábrica y los advisories de las auditorías de test, cerrados en `main` directo, un lote por unidad de review. Cada uno con review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `112.followups-3` | lote 14 · `500852b` · review `review-0d6d58378549c354` | `defaultDeps.resetStores` best-effort por store (helper `bestEffort`; los 4 stores envueltos y `clearStorage` consolidado): con la DB ya wipeada, un store que lanza no bloquea storage ni reload — spec §4.3/D4 anotadas; 2 tests nuevos (RED→GREEN: dep aislado + camino completo). Residual nuevo: `112.followups-4`. |
| `lote-13.followups` + `112.followups-4` | lote 15 · `f5413c0` · review `review-6643203b49eed157` | (a) gate busy + `BORRAR` (RED por mutación: drop `|| busy`); (b) pairing de logros extraído a `persistAchievementPatch` + test de conducta con repo falso (`useAchievementsPersistence.test.ts`) + guard de delegación; (c) carrusel con reduced-motion (`behavior: 'auto'`) y último grupo (sin avance); (d) `resetStores` parametrizado por los 4 call-sites (`it.each`). Residual nuevo: `lote-15.followups`. |
| `lote-15.followups(a)` + `84.unificacion-nota.followups-3(a)` + `102.followups(b)` | lote 16 · `b76cd6c` · review `review-f393a9bf3b0e180e` | Consolidación test-only (jsdom, sin cambios de src): patch parcial por campo (`it.each`) + `unlocked`/`snapshot` con valores distintos; test nuevo del `SessionJournalSheet` (fallo + reintento + feliz) con hooks mockeados; test de cableado del `DecimalInput` con harness controlado (filtro/commit/Enter/vacío/integer/clamp). 3 demos de RED por mutación con restauración byte-exacta. Residual nuevo: `lote-16.followups`. **Los 3 ítems padre siguen abiertos** en PLAN con sus sub-partes restantes. |
| `lote-16.followups` + `84.unificacion-nota.followups-3(d)` | lote 17 · `b9317f6` · review `review-7c09035bfa14f2f2` | Cobertura test-only (jsdom + db fake, sin cambios de src): caso del journal con la PRIMERA escritura (ratings) rechazando (aviso + nota NO intentada por el corte secuencial + reintento); piso del clamp (`'0'` con min 1 → 1); idempotencia del `upsert` del journal contra la impl real con db fake (segundo `upsert` → mismo id y UNA fila actualizada). 3 demos de RED por mutación con restauración byte-exacta. `lote-16.followups` queda **completo** (archivado); `84.unificacion-nota.followups-3` sigue abierto con (b)(c). Review completado por CLI (2 refusals de transporte en sesión, **0 findings**). |
| `lote-15.followups(b,c)` | lote 18 · `cc2f9ef` · review `review-08b5885b45402e86` | (b) **R3-REL-002**: el wiring del hook de logros (delegación real + destino de cada delta) pasa de pins de texto a conducta: test nuevo `useAchievementsWiring.test.tsx` (jsdom + `renderHook` + fake timers; sin escrituras al montar, los 4 pares exactos a los 600 ms, `evaluate` una vez, setters por identidad) y se retiran los pins superseded de `achievementsDataSource.test.ts`; (c) **R3-REL-003**: best-effort silencioso por escritura en `persistAchievementPatch` (rechazo async y throw síncrono no escapan ni abortan las claves siguientes; criterio `factoryReset.bestEffort`) con tests RED→GREEN de captura determinística. `lote-15.followups` queda **completo** (archivado; (a) cerró en el lote 16). 3 demos de RED por mutación con restauración byte-exacta. Advisory nuevo: `lote-18.followups` (R3-REL-101). |
| `84.unificacion-nota.followups-3(b,c)` | lote 19 · `582e828` · review `review-ff54c372a1d26b74` | (b) **R3-2**: `useWorkoutNote` gana `failed` — querier con try/catch → sentinel (sin el rethrow de `dexie-react-hooks` al error boundary) + timeout de 4 s (`NOTE_LOAD_TIMEOUT_MS`) mientras no resuelve, con recuperación si resuelve tarde; el sheet muestra aviso `role="alert"`, deshabilita la textarea y su Guardar persiste SOLO ratings (sin clobber de la nota); el panel muestra el aviso en lugar del lápiz/copy «vacía». (c) **R3-3**: el panel gana `role="group"` + `aria-label` y el e2e `test_f98_notes.py` usa el locator accesible (sin `panel-light`+subtexto). i18n es/en (`session.notaNoCargada`, `journal.notaNoCargada`). `84.unificacion-nota.followups-3` queda **completo** (archivado; (a) lote 16, (d) lote 17). RED real + mutaciones byte-exactas; e2e f98 ALL OK. Advisories nuevos: `lote-19.followups` (R3-REL-001/002/003). |

> Cierre verificado por lote: L14 — `npm test` **147 archivos / 1481 tests**, build 0, oxlint limpio, e2e f112_reset (5215); L15 — **148/1489**, build 0, oxlint limpio, e2e f93_16_chapas (5217); L16 — enfocados **3 archivos / 15 tests**, `npm test` **150 archivos / 1502 tests**, build 0, oxlint limpio; L17 — enfocados **3 archivos / 13 tests**, `npm test` **151 archivos / 1506 tests**, build 0, oxlint limpio (sin e2e: no cambia comportamiento); L18 — enfocados **3 archivos / 16 tests**, `npm test` **152 archivos / 1509 tests**, build 0, oxlint limpio (sin e2e: no cambia comportamiento visible); L19 — enfocados **4 archivos / 14 tests**, `npm test` **154 archivos / 1516 tests**, build 0, oxlint limpio, e2e f98_notes ALL OK (5220); los seis con demos de RED por mutación y restauración byte-exacta. Quedan abiertos en `PLAN.md`: `lote-18.followups`, `lote-19.followups`, `119.followups-3`, `102.followups(a,c,d)`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 20 (2026-10-13)

> Quinta tanda (arranque de sesión): los advisories más frescos de los reviews de los lotes 18/19, cerrados en `main` directo, un lote por unidad de review. Review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-19.followups` (a,b,c) | lote 20 · `05fe4f1` · review `review-2549c7efa066233c` | (a) **R3-REL-001**: el latch `timedOut` de `useWorkoutNote` se resetea por carga con **ajuste durante el render** (`prevWorkoutId`; sin frame commiteado con `failed` stale y sin hueco al volver al id anterior): tras un timeout, cambiar `workoutId` rearma la ventana completa de 4 s (RED real: `expected true to be false`); (b) **R3-REL-002**: tests de cambio de `workoutId` en hook montado (`renderHook` + `initialProps`): ventana nueva a 3999/4000 ms y recuperación; (c) **R3-REL-003**: contrato de `dexie-react-hooks@4.4.0` pinneado por conducta (la rama «conserva el resultado previo al cambiar deps» queda ejercitada; `useObservable` conserva `monitor.current.result` — verificado en el vendor) y el test de contrato sobrevive a las mutaciones del latch. 3 demos de RED por mutación con restauración byte-exacta. Advisories nuevos: `lote-20.followups` (R3-REL-101 WARNING pre-existente: la clase «fallo stale al cambiar de id» también aplica al sentinel `loadFailed`; R3-REL-102/103 introducidos). |
| `lote-18.followups` (R3-REL-101) | lote 20 · `05fe4f1` · review `review-2549c7efa066233c` | Segunda evaluación en el hook montado (`savedIds` mutado + `rerender` + 600 ms) con `variantDelta: []` y los mismos `freshIds`: el guard `variantDelta.length > 0` no deja pisar el anuncio pendiente (`newGranted` intacto) y el dedupe `!prev.some(...)` no acumula duplicados en `achievements`. 2 demos de RED por mutación independientes (M1 mata solo `newGranted`; M2 solo los duplicados). |

> Cierre verificado: enfocados **3 archivos / 10 tests**, `npm test` **154 archivos / 1519 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos, e2e `test_f98_notes.py` **ALL OK** (5221). Quedan abiertos en `PLAN.md`: `lote-20.followups`, `119.followups-3`, `102.followups(a,c,d)`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 21 (2026-10-13)

> Sexta tanda (misma sesión): hardening de los e2e del área + el round-trip del campo de duración cardio. Review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `119.followups-3` (a,b,c) | lote 21 · `b784809` · review `review-ebfc9f51c02ee716` | (a) **R3-001**: el retry del click de Guardar queda acotado a `PlaywrightTimeoutError` y solo corre si el primer click NO navegó (helper `on_detail_page`; el error real ya no se enmascara ni se re-clickea la página nueva); (b) **R3-002**: los timeouts del tip/Guardar pasan a 10 s laxos y acotados (las esperas del tip ya eran por condición); (c) **R3-003**: el seed de f119 registra el último resultado no-True además de la última excepción (el assert los incluye). |
| `102.followups` (a,c,d) | lote 21 · `b784809` · review `review-ebfc9f51c02ee716` | (a) **R3-002 WARNING**: el campo de duración cardio muestra el valor guardado en `mm:ss` (mismo modelo del saneador; `2:00:00` llegaba a `200:00` = 12000 s con un keystroke — ahora `120:00` round-trips) + `select()` al enfocar (editar = reteclear); test de componente jsdom (display ≥1 h + selección al enfocar) + invariantes de round-trip por valores; (c) **R3-004**: locators por aria-label reales (`Altura en centímetros` / `Peso en kg`) en t27; (d) del walk: cierre tolerante por paso (`wizard_step` + espera acotada), `except` del walk que reporta siempre, sonda única de logros reutilizada y `button:text-is("4")` acotado al wizard. 2 demos de RED por mutación con restauración byte-exacta. Advisories nuevos: `lote-21.followups` (R3-001 WARNING introducido: strict-mode del `wait_for` de la sonda única con dos diálogos; R3-002/003 introducidos: `None` del `wizard_step` tratado como cierre fallido; fixed-point <10 min sin aserción). |

> Cierre verificado: enfocados **4 archivos / 54 tests**, `npm test` **155 archivos / 1526 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos en lo tocado, e2e `test_f119_rutina_card.py` (5222) / `test_f66_f67_planificador.py` (5223) / `test_f93_t27_telemetry.py` (5224) **ALL OK**. Quedan abiertos en `PLAN.md`: `lote-21.followups`, `lote-20.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 22 (2026-10-13)

> Séptima tanda (misma sesión): `lote-21.followups` + `lote-20.followups`. El review quedó primero bloqueado por un defecto upstream (gentle-ai 4.0.0: el slot `review-reliability` rechazaba toda captura con `output_refused`; trackers #4873/#5466, fix contenido en v4.1.0+), se resolvió actualizando gentle-ai a **4.1.1** + `sync`, y la captura entró a la primera. Review nativo **approved + acknowledged (authority burned)**.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-21.followups` (a,b,c) | lote 22 · `ccf4e08` · review `review-0fd9fe09a2f99a41` | (a) sonda `.first` del modal sin strict-mode; (b) `wizard_step` con re-observación acotada + mensaje distinguido de sonda + cierre best-effort ante error; (c) comentario del campo duración corregido (el VALOR round-trip; el texto <10 min se normaliza al editar) + aserción del rango corto (`65 s` → `01:05`). |
| `lote-20.followups` (a,b,c) | lote 22 · `ccf4e08` · review `review-0fd9fe09a2f99a41` | (a) **R3-REL-101**: el querier devuelve `{ forId, value }` y el hook enmascara resultados ajenos — sin `failed` stale tras un rechazo ni nota vieja al cambiar de id (ventana de 4 s también en el cambio); (b) **R3-REL-102**: sonda por commit que prueba que ningún frame commiteado ve `failed` stale; (c) **R3-REL-103**: fronteras `null` ↔ id probadas. Advisory nuevo: `lote-22.followups` (R3-001 WARNING: borde falsy `0` del enmascarado). |

> Cierre verificado: enfocados **3 archivos / 18 tests**, `npm test` **155 archivos / 1532 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos, e2e `test_f93_t27_telemetry.py` (5225) + `test_f98_notes.py` (5226) **ALL OK**. Incidente operativo completo (diagnóstico del transporte, recetas de withdraw/abandon, upgrade a 4.1.1) documentado en `odd/tasks/seguimiento-reviews.md` y en el runbook `~/.gentle-ai/opencode-output-cap-fix.md`. Quedan abiertos en `PLAN.md`: `lote-22.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 23 (2026-10-13)

> Octava tanda (misma sesión, ya sobre gentle-ai **4.1.1**): `lote-22.followups`. Review nativo **approved + acknowledged (authority burned)** con lente declarada (`review-reliability`).

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-22.followups` (R3-001) | lote 23 · `1bc4529` · review `review-f51f6e3136c5b8cc` | La rama sin-workout del querier estampa el propio valor (`{ forId: workoutId, value: '' }`): `null` matchea `null` y `0` matchea `0` → semántica base restaurada (ready con nota vacía) y cubierta con test del borde `0`. Advisory nuevo: `lote-23.followups` (R3-NaN-falsy-residual, WARNING pre-existente: `NaN === NaN` es false). |

> Cierre verificado: enfocados **2 archivos / 14 tests**, `npm test` **155 archivos / 1533 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos, e2e `test_f98_notes.py` **ALL OK** (5227). Nota operativa: tras el sync de 4.1.1, `permission.task` del orchestrator es deny-by-default con allow-list de `gentle-ai-*`/`review-*` — las delegaciones ahora usan `gentle-ai-worker`/`gentle-ai-explore`/`gentle-ai-verify` (`general` quedó denegado). Quedan abiertos en `PLAN.md`: `lote-23.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 24 (2026-10-13)

> Novena tanda (misma sesión, gentle-ai 4.1.1): `lote-23.followups`. Review nativo **approved + acknowledged (authority burned)** con lente declarada (`review-reliability`), captura admitida a la primera.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-23.followups` (R3-NaN-falsy-residual) | lote 24 · `2a1e9c8` · review `review-c240f58e79785fae` | El hook normaliza el id de carga con `Number.isFinite` (no finito → rama sin workout: `ready` con nota vacía, sin lectura de repo ni ventana) y todo el hook usa el id normalizado — cierra el stall por identidad (`NaN === NaN` es false) y la lectura de repo por ±Infinity, con paridad con la base; test `it.each` del borde (NaN/±Infinity) + docblock. Advisory nuevo: `lote-24.followups` (R3-REL-NAN-SCOPE SUGGESTION: `save()` con id no finito y el rerender finito→no finito quedan probados solo por equivalencia a la rama null). |

> Cierre verificado: enfocados **1 archivo / 14 tests**, `npm test` **155 archivos / 1536 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos, e2e `test_f98_notes.py` **ALL OK** (5228). Assess post-commit: desde `1bc4529` → **medium/under_budget** (`review_due=false`); desde `ccf4e08` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `2a1e9c8`. Quedan abiertos en `PLAN.md`: `lote-24.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 25 (2026-10-13)

> Décima tanda (misma sesión, gentle-ai 4.1.1): `lote-24.followups`. Test-only (sin cambios de src). Review nativo **approved + acknowledged (authority burned)** con lente declarada (`review-reliability`), captura admitida a la primera.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-24.followups` (R3-REL-NAN-SCOPE) | lote 25 · `d4441a2` · review `review-d96ed426476e831b` | Hoist del `updateSpy` + 2 casos: el `save` con id no finito es no-op (`update` no llamado) y la transición `id 1 → NaN` enmascara la nota vieja, emite vacía (`getById` ×1) y no arma ventana. 2 demos de RED por mutación byte-exactas (D1 save con id crudo → solo el save; D2 sin normalización → los 5 del contrato no finito). Advisory nuevo: `lote-25.followups` (R3-SAVE-NEGATIVE-ONLY: falta control positivo del save; R3-NAN-RECOVERY-UNCOVERED: falta rerender no finito → finito). |

> Cierre verificado: enfocados **1 archivo / 16 tests**, `npm test` **155 archivos / 1538 tests**, `npm run build` exit 0, `npx oxlint` limpio, sin e2e (no cambia comportamiento). Assess post-commit: desde `2a1e9c8` → **medium/under_budget** (`review_due=false`); desde `1bc4529` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `d4441a2`. Quedan abiertos en `PLAN.md`: `lote-25.followups`, `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 26 (2026-10-13)

> Undécima tanda (misma sesión, gentle-ai 4.1.1): `lote-25.followups`. Test-only (sin cambios de src). Review nativo **approved + acknowledged (authority burned)**, **0 findings**, tras un rechazo de transporte (`reviewer_result_not_admissible`) resuelto relanzando sobre el slot reofrecido.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-25.followups` (R3-SAVE-NEGATIVE-ONLY + R3-NAN-RECOVERY-UNCOVERED) | lote 26 · `8269a7a` · review `review-3815b61fcfed9c9f` | Control positivo del save del hook (id finito → `update` exacto con `(1, { notes })`) y recuperación no finito → id finito (la vacía se enmascara; `getById(2)` + nota real). 2 demos de RED por mutación byte-exactas: D1 save no-op incondicional → solo el positivo; D2 sin identidad → el caso nuevo + 5 de enmascarado. Sin advisory nuevo (0 findings). |

> Cierre verificado: enfocados **1 archivo / 18 tests**, `npm test` **155 archivos / 1540 tests**, `npm run build` exit 0, `npx oxlint` limpio, sin e2e (no cambia comportamiento). Assess post-commit: desde `d4441a2` → **medium/under_budget** (`review_due=false`); desde `2a1e9c8` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `8269a7a`. Quedan abiertos en `PLAN.md`: `long-press-links.followups-2` (emulador), `84d.followups` y `84d.nota-ambiente` (parkeado) — la cola de micro-advisories del hook de la nota queda cerrada (0 findings).

### Consolidación de residuales — lote 27 (2026-10-13)

> Duodécima tanda (misma sesión, gentle-ai 4.1.1): primer tramo del batch `84d.followups` — ítems web (a,b,c,f). Los nativos (d,e) quedan para el lote 28 con la validación en emulador. Review nativo **approved + acknowledged (authority burned)**, 0 correcciones.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `84d.followups` (a) | lote 27 · `329efed` · review `review-fce1a125a6700d15` | `extractWidgetRoute` estricto: scheme propio + host exacto `pasos` (o host vacío + path canónico); negativos de schemes ajenos y hosts parecidos; `WIDGET_PASSOS_URL` usado en tests. |
| `84d.followups` (b) | lote 27 · `329efed` · review `review-fce1a125a6700d15` | Guards de no-finitos en `buildWidgetSnapshot` (steps → 0; meta → default si no finita o redondea a 0). |
| `84d.followups` (c) | lote 27 · `329efed` · review `review-fce1a125a6700d15` | `.catch` del fresh read + limpiezas de listener en ambos hosts; test nuevo `useWidgetHosts.test.tsx` con captura determinística de unhandled rejections (RED real ×3). |
| `84d.followups` (f) | lote 27 · `329efed` · review `review-fce1a125a6700d15` | Mock de `registerPlugin` → spy + pin del nombre exacto `'GymLabWidget'`. |

> Cierre verificado: TDD RED real (5+3) + 3 demos de RED por mutación byte-exactas, enfocados **3 archivos / 17 tests**, `npm test` **156 archivos / 1549 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos. Assess post-commit: desde `8269a7a` → **medium/under_budget** (`review_due=false`); desde `d4441a2` → **medium/under_budget**; próximo límite revisado: `329efed`. Advisories nuevos → `lote-27.followups` (R3-1..R3-4). Quedan abiertos en `PLAN.md`: `84d.followups` (d,e → lote 28; (g) descartado), `lote-27.followups`, `long-press-links.followups-2` (emulador) y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 28 (2026-10-13)

> Decimotercera tanda (misma sesión, gentle-ai 4.1.1): segundo tramo del batch `84d.followups` — ítems nativos (d,e) + validación en emulador. Con este lote el batch `84d.followups` queda **completo** ((g) descartado por opcional sin requisito). Review nativo **approved + acknowledged (authority burned)**, 0 correcciones.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `84d.followups` (d) | lote 28 · `7793536` · review `review-3864ec69067d3b60` | Broadcast `REFRESH_WIDGETS` gateado al build debuggable (`WidgetRender.isDebuggable` — `FLAG_DEBUGGABLE`, sin `BuildConfig` de AGP 8); el refresh real llega por `onUpdate` + plugin. |
| `84d.followups` (e) | lote 28 · `7793536` · review `review-3864ec69067d3b60` | Colores únicos desde `colors.xml` (`getColor`; `widget_success` fuente única del verde) + clamp de pasos negativos en `resolve()`. |

> Cierre verificado (emulador-5554, APK debug): BUILD SUCCESSFUL; mount 0 `pageerror`; deep link real → `/pasos`; broadcast debug refresca (8.432 renderizado); clamp `-500` → «0»/«0%»; `npm test` **156 archivos / 1549 tests** (regresión). Assess post-commit: desde `75446c1` → **medium/under_budget**; desde `329efed` → **medium/under_budget**; próximo límite revisado: `7793536`. Advisories nuevos → `lote-28.followups` (R3-debug-refresh-contract, R3-negative-steps-clamp, R3-context-getcolor-api23 [inalcanzable: minSdk 26]). Quedan abiertos en `PLAN.md`: `lote-27.followups`, `lote-28.followups`, `long-press-links.followups-2` (emulador) y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 29 (2026-10-14)

> Decimocuarta tanda (sesión 2026-10-14, gentle-ai 4.1.1): micros consolidados de los lotes 27/28. Cierra las 4 R3 del review del lote 27 y las 3 del lote 28 (la de `getColor`, por documentación — inalcanzable con minSdk 26). Review nativo **approved + acknowledged (authority burned)**, 0 correcciones; 2 advisories informativos nuevos. **Hallazgo de harness**: el tracking de `vi.fn` absorbe los rechazos de las promesas que devuelve un spy — el caso R3-3 era inobservable hasta pasar el mock a función común + impl por ref.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-27.followups` (R3-1) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | El fresh-read test asertá el consumo (2 llamadas a `getByDate`); demo D1 por mutación (`!isActive`). |
| `lote-27.followups` (R3-2) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | Pin del nombre del plugin por re-registro fresco (`mockClear` + `resetModules` + import); verificado con `--sequence.shuffle` (2 seeds). |
| `lote-27.followups` (R3-3) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | Rechazo del propio `addListener` cubierto en ambos hooks: **fuga real** (el cleanup llega después) → `.catch` al crear; RED real pre-fix ×2. |
| `lote-27.followups` (R3-4) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | Forma host-vacío con UNA barra final (`com.gymlab.app:///pasos/`) normalizada → `/pasos`; validado en emulador desde `/`. |
| `lote-28.followups` (R3-debug-refresh-contract) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | `WidgetRender.shouldHandleManualRefresh` puro + test JVM del contrato release-ignora/debug-refresca; wiring en ambos providers. |
| `lote-28.followups` (R3-negative-steps-clamp) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | `WidgetRender.clampSteps` puro + aserción JVM (−500 → 0); sin Robolectric (el harness junit ya existía: Example + 4 tests, 5/5). |
| `lote-28.followups` (R3-context-getcolor-api23) | lote 29 · `4b946ff` · review `review-8ce6fc47606d2591` | Comentario del minSdk 26 junto a los `getColor` (inalcanzable → documentado). |

> Cierre verificado: RED real pre-fix (R3-3 ×2, R3-4) + 5 demos de RED por mutación byte-exactas (`git hash-object`), enfocados **3 archivos / 20 tests**, `npm test` **156 archivos / 1552 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos nuevos, `gradlew testDebugUnitTest` **5/5**, `assembleDebug` OK; **emulador-5554**: deep link host `com.gymlab.app://pasos` y **forma nueva** `com.gymlab.app:///pasos/` (entregada por `am start -n`) → `/pasos`, broadcast debug con prefs 4.321 → widgets «4,321»/«43%», 0 `pageerror`, prefs restauradas. Assess post-commit: desde `7793536` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `4b946ff`. Advisories nuevos → `lote-29.followups` (R3-widget-wiring-coverage: el suite prueba los helpers, no el wiring de producción; R3-deeplink-slash-boundary: con 2+ barras la forma host-vacío sigue null). Quedan abiertos en `PLAN.md`: `lote-29.followups`, `long-press-links.followups-2` (emulador) y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 30 (2026-10-14)

> Decimoquinta tanda (sesión 2026-10-14, gentle-ai 4.1.1): cierra `long-press-links.followups-2` (los 2 WARNING del review del fix del long-press de links). **R3-001 quedó validado SIN cambio de código**: la selección de texto email/teléfono/dirección-like PLANO no se ve suprimida por el consumo nativo (diagnóstico en emulador con el email real de `/privacidad` + tel/dirección inyectados + control). Review nativo **approved + acknowledged (authority burned)**, 0 correcciones; 1 advisory WARNING nuevo → `lote-30.followups` (resuelto enseguida en el lote 31 de la misma sesión).

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `long-press-links.followups-2` (R3-001) | lote 30 · `38890e9` · review `review-2fa2fef2b1b39249` | Validación en emulador: selección de email/tel/dirección plano funciona (el consumo nativo no la suprime); `mailto:` sigue consumido; coordenadas verificadas (`caretRangeFromPoint`/a11y + tap real → Gmail). Sin cambio de código. |
| `long-press-links.followups-2` (R3-002) | lote 30 · `38890e9` · review `review-2fa2fef2b1b39249` | Gate por botón del lápiz: solo la punta (`button 0`) cancela; el secundario (2/5) conserva su menú; RED real + D6 por mutación byte-exacta + despacho sintético en el bundle desplegado. |

> Cierre verificado: RED real + D6 por mutación byte-exacta, enfocados **1 archivo / 9 tests**, `npm test` **156 archivos / 1553 tests**, `npm run build` exit 0, `npx oxlint` sin hallazgos en el archivo, `assembleDebug` OK; **emulador-5554** (bundle nuevo): mount `children=1` + 0 `pageerror`, despacho sintético real (pen+2 no cancelado / pen+0 cancelado / touch cancelado / mouse intacto). Assess post-commit: desde `4b946ff` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `38890e9`. Advisories nuevos → `lote-30.followups` (R3-001: `pen` con `button` ausente flipea a no-cancelar; resuelto enseguida en el lote 31 de esta misma sesión). Quedan abiertos en `PLAN.md`: `lote-29.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 31 (2026-10-14)

> Decimosexta tanda (sesión 2026-10-14, gentle-ai 4.1.1): cierra `lote-30.followups` (el único advisory del review del lote 30). Borde explícito del gate del lápiz: un `pen` sin `button` (sintético/viejo) se cancela como la punta — restaura el baseline; solo un botón numérico ≠ 0 conserva el menú. **Sin review nuevo**: assess `under_budget` y contenido derivado del advisory ya revisado + tests + emulador.

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-30.followups` (R3-001) | lote 31 · `f40e751` · assess under_budget (sin review nuevo) | `typeof event.button === 'number' && event.button !== 0`; RED real + D7 por mutación byte-exacta; despacho sintético en el bundle desplegado (pen sin `button` → cancelado). |

> Cierre verificado: RED real + D7 por mutación byte-exacta, enfocados **1 archivo / 10 tests**, `npm test` **156 archivos / 1554 tests**, `npm run build` exit 0, `npx oxlint` limpio, `assembleDebug` OK; **emulador-5554** (bundle nuevo): mount + 0 `pageerror` + despacho sintético completo (pen+2 no cancelado / pen+0 cancelado / pen sin `button` cancelado / touch cancelado / mouse intacto). Assess post-commit: desde `38890e9` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `f40e751`. Quedan abiertos en `PLAN.md`: `lote-29.followups` y `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 32 (2026-10-14)

> Decimoséptima tanda (sesión 2026-10-14, gentle-ai 4.1.1): cierra `lote-29.followups` (los 2 SUGGESTION del review del lote 29). **(R3-deeplink-slash-boundary)** pin del borde: `com.gymlab.app:///pasos//` → null (la normalización quita UNA sola barra) con demo D8 por mutación. **(R3-widget-wiring-coverage)** el wiring de `resolve()` deja de ser invisible para el suite: extracción pura `WidgetRender.resolveValues(fresh, stepsRaw, goalRaw)` (clamp de la rama fresca + fallback de meta) con 3 tests JVM; un drop del clamp o del fallback ya no pasa verde (demos D9/D10 byte-exactos). **Sin review nuevo**: assess `under_budget` (test-only + extracción pura derivada del advisory ya revisado).

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `lote-29.followups` (R3-deeplink-slash-boundary) | lote 32 · `01ba2ea` · assess under_budget (sin review nuevo) | Pin de `:///pasos//` → null + demo D8 por mutación (`+`); borde deliberado documentado. |
| `lote-29.followups` (R3-widget-wiring-coverage) | lote 32 · `01ba2ea` · assess under_budget (sin review nuevo) | `resolveValues` puro + tests JVM de las ramas (fresco negativo/positivo, no-fresco, meta inválida/válida); demos D9/D10. Residual consciente: wiring de los `onReceive` sigue con evidencia de emulador (requeriría Robolectric). |

> Cierre verificado: demos D8/D9/D10 por mutación byte-exactas, enfocados **vitest 6/6 y JUnit 7/7**, `npm test` **156 archivos / 1555 tests**, `npm run build` exit 0, `npx oxlint` limpio, `assembleDebug` OK; **emulador-5554** (APK nuevo): prefs 4.321 + broadcast debug → widgets «4,321»/«of 10,000»/«43%» (render idéntico end-to-end), prefs restauradas y app relanzada. Assess post-commit: desde `f40e751` → **medium/under_budget** (`review_due=false`); próximo límite revisado: `01ba2ea`. Quedan abiertos en `PLAN.md`: `84d.nota-ambiente` (parkeado).

### Consolidación de residuales — lote 33 (2026-10-14) — CIERRE DE LA COLA

> Decimoctava tanda y cierre definitivo (sesión 2026-10-14, gentle-ai 4.1.1): `84d.nota-ambiente` — caracterización completa y archivo como **cuestión del entorno (emulador preview), NO de la app**. **Sin cambio de código** (no aplica fix: la crash ocurre en el Chromium/WebView del sistema).

| Residual | Cierre | Entregable clave |
|----------|--------|------------------|
| `84d.nota-ambiente` | lote 33 · `3ef951c` + cierre docs · sin fix ni review | El SIGILL (ILL_ILLOPN) histórico era real pero de **Chromium nativo del emulador API 17/16KB**: 3 tombstones de gymlab (2026-09-15 y 09-22 ×2, MISMO fault addr `0x…2ddac39`; `libwebviewchromium.so` + `WV.*.onTrimMemory`) + repro de hoy (4º, durante el barrido de trims); **`com.android.chrome` crasheó idéntico 2× el mismo día** en el mismo emulador ⇒ no es de la app. Device real (realme RMX5085, Android 16, 4KB, arm64, WebView 154): APK debug actualizado in-place, trims ×7 + background dwell + tour de navegación → **0 crashes** y dropbox sin crashes históricos. Evidencias rescatadas en `%TEMP%\opencode\lote30\`. |

> Cierre verificado: emulador (tombstone_02: `signal 4 SIGILL`, `libwebviewchromium.so`, `WV.rc1.onTrimMemory+0`; + arqueología de `/data/tombstones` comparando los 3 históricos con el fault addr idéntico) y device real (mount `rootChildren=1`, 0 `pageerror`, crash buffer vacío, 0 crashes en dropbox). **La cola de seguimiento queda CERRADA: cero residuales abiertos en `PLAN.md`.** CHANGELOG no se toca (sin cambio de producto).

## Estado verificado — 2026-10-04 (snapshot archivado 2026-10-11)

> Snapshot de la verificación read-only del plan contra el código/git/worktrees (2026-10-04) con sus re-verificaciones (10-08 → 10-11). Archivado al quedar resueltos o reubicados todos sus pendientes: los únicos abiertos de su tabla final (**F94**, **F118**) siguen vivos en sus secciones de `PLAN.md` («Fase 94», «Fase 118»); la lista de validación física y el ítem de firma release quedaron en «Pendientes de release» de `PLAN.md`. La tabla final traía una nota de poda (7 filas resueltas: 102.7 con review `review-51872f455c135a78` + los 6 de los lotes 1–10).

### Historial de verificación (relato original)

> Verificación read-only del plan contra el código, git y los worktrees (cada ítem con su evidencia). Foto: 73 casillas abiertas; 7 stale quedaron tildadas en este mismo pase. **Re-verificación 2026-10-08:** los 12 pendientes de la tabla siguen abiertos (evidencia actualizada); **F103/F120** ya archivadas; **F73** pasa a `COMPLETED.md` (solo queda su validación física); **F81** archivada 2026-10-08 (cierre completo del import); **F83** se cierra como obsoleta el mismo día (decisión del usuario: el panel de técnica queda de referencia, sin persistencia de checks — sale de la tabla y pasa a `COMPLETED.md`). **2026-10-09:** F84d (widget nativo, Android) implementada, revisada y cerrada — sale de la tabla y de `PLAN.md` (ver Era 7, y `84d.followups` en «Seguimiento de reviews»). **2026-10-10:** F91 (rendimiento y fluidez — 2ª ejecución de F91) cerrada y archivada — su bloque completo (91.1–91.6) y su handoff salen de `PLAN.md` hacia este archivo (Era 11); quedó en `PLAN.md` solo su follow-up de queries de sets. **2026-10-11:** verificación de las 9 filas de la tabla: 6 ya estaban resueltas en `main` (pr-1, 110a, R3-001 `mailto:`, 108 a/b/c, 112b, 113a — lotes 1–10; ver «Seguimiento de reviews») y se podaron; **102.7** corregido y revisado (`9e733b1`; review `review-51872f455c135a78`, approved + acknowledged). La tabla quedó con F94 y F118.

### En curso (al archivar)
- Nada activo: **F103** (estabilidad, ampliada) y **F120** (re-auditoría F91) quedaron cerradas y archivadas en este archivo (2026-10-07).

### Pendientes reales (tabla final, podada 2026-10-11)
| Ítem | Evidencia |
|------|-----------|
| F94 — emojis renderizables sin sustituir | `features.ts:77` es/en (`💪`); `WorkoutExerciseBlock.tsx:80` (`✓`) |
| F118 — gaps G1 + G4 | `sessionSuggestions.ts:147` (RPE por defecto 7) y `:84-96` (no filtra calentamientos) |

> Podadas el 2026-10-11 por resueltas (commits en `main`): 102.7 (`9e733b1`, review `review-51872f455c135a78`), reto `pr-1` (`2fcfb79`), 110a (`88f1aec`), R3-001 `mailto:` (`3537495`), 108 follow-ups a/b/c (`cd501db`, `af05ed8`), 112b (`6828df2`) y 113a (`bf7e736`) — evidencia y reviews en «Seguimiento de reviews» de este archivo.

### Corregidos en el pase del 2026-10-04 (checkboxes stale tildados)
- F83 «ampliar datos de técnica (curl, fondos, dominadas)» → cumplido por F93 #20 (`459db61`, `819bf89`, `013e877`: checklist ampliada + fallback de pasos para todas las fichas).
- 91.1.1/91.1.2 «verificar con Performance panel» → medición post-fixes realizada en 91.6.
- 91.6 «CHANGELOG por tarea» / «integrar este bloque en PLAN.md commiteado» → sin objeto (convención de commits; PLAN.md commiteado).
- 93 #21 (duplicado de F84) y 93 #15 «verificación + CHANGELOG + commit» → cerrados (F105: `651f350`, `c4debdd`).

### Listas para tu revisión / archivo
Nada pendiente (F81 y F83 archivadas el 2026-10-08).

### Otros abiertos (superseded — cada uno con su hogar actual)
Lista original: 102.8 (review opcional del rango F102) · 112c–g · 113b–f · 119-2 · 108d · 91.3 (acotar queries de sets) · F114–F117 (deuda con diseño pendiente) · F118 (diseño) · F100 (post-cuentas) · #30/#22/#8 (acciones o validaciones de usuario). Hogares: `Seguimiento de reviews` (112.followups-2 parcial, 113.followups-3, 119.followups-3, long-press-links.followups-2, 84.*), Fase 91 (follow-up queries de sets), F114–F117, F118, F100, F102 (102.8) y «Tareas de Fase 93 pendientes» (#30/#22/#8) en `PLAN.md`; los punteros abreviados 112c–g / 113b–f / 119-2 / 108d quedaron cubiertos o superseded por el «Seguimiento de reviews» (lotes 1–10).

## Fase 93 — ítems cerrados

| # | Nombre | Estado |
|---|--------|--------|
| #1–#12, #14, #16–#19 | Auditoría + fixes | Cerrados (formularios, rachas, búsqueda, categorías, calculadora agua) |
| #15 (entregable principal) | Card de sesión con foto de fondo estilo Strava | `SessionImageExport` gana el chip **Foto** (primero en `[Foto][Clásica][Hero][Compacta]`, `data-template="photo"`) que convierte la tarjeta 1080×1080 en un hero sobre la foto elegida: en nativo abre el `PhotoSourceSheet` de F106 (`capturePhoto` → `resizeImageToDataUrl` ~1080) y en web un input file; atajo «Cambiar foto / Quitar foto» (44 px) visible solo en modo foto, preview en vivo y foto que queda en memoria al cambiar de plantilla (se descarta con Quitar). Contrato puro nuevo `src/domain/sessionPhotoCard.ts` (`computeCoverCrop` cover centrado + `buildStatsLine` con PRs condicional/plural inyectado) y renderer nuevo `src/components/session/sessionPhotoTemplate.ts` (`drawPhotoHero`: degradado D2, fecha dorada en mayúsculas, duración héroe, línea volumen·PRs bicolor, GYMLAB con `letterSpacing` nativo + fallback por carácter). **Sin duplicar share/guardado**: se integra por rebase sobre F105 (`src/lib/shareImage.ts` + chooser nativo + Guardar en galería — el "Descargar" del card usa lo de F105). i18n es/en `share.photo|changePhoto|removePhoto|statsVolume|prsOne|prsMany`; e2e nuevo `tests/e2e/test_f93_15_card_foto.py` + ajuste `test_f95.py` (3→4 chips). Verificado: TDD rojo→verde (`tests/unit/domain/sessionPhotoCard.test.ts`, 9 casos), `npm run build` limpio, `npm test` **102 archivos / 1123 tests**, `npm run lint` exit 0, e2e `f93_15`/`f95`/`f75`/`f105` ALL OK. Review nativo **aprobado** vía CLI (`review-7fe52e973f2b281a`, lens reliability, authority burned; 3 findings informativos R3-001 WARNING / R3-002 / R3-003 anotados como follow-ups en el plan y **resueltos** en el fix de robustez posterior (`0709eb6`; review del fix aprobado `review-646812e73a075783`, 3 findings informativos en el plan)). Commits `3a4f89f` (spec), `1396287` (plan), `651f350` (T1), `c4debdd` (docs de cierre); merge ff `949f11c..c4debdd`. **Validación en móvil real: diferida a la validación de release** (cubre fotos + card shareable; sigue en la lista de validación física de `PLAN.md`) |
| #20 | Guías de técnica | Cobertura completa ES+EN para 873 ejercicios |
| #23 | Auditoría de inputs | E2E `test_f93_t23_inputs.py` (9 rutas), 297 tests |
| #24 | Auditoría rendimiento | Baseline medido, sin optimización necesaria |
| #25 | Limpieza código muerto | Dead code eliminado + unificación DRY, 411 tests |
| #26 | Términos y condiciones | Expansión y rediseño de T&C |
| #27 | Mapa de calor de uso | Telemetría local Sentry + PostHog con consentimiento |
| #28 | Grid «Más» 3 columnas | Grid de 2→3 columnas optimizado |
| #29 | Formulario reporte errores | Formulario en Ajustes con validación |
| #31 | Rediseño deload | DeloadCard con score y barras |
| #30 | Correo de la app | `gymlab@gymlab.dev` operativo vía Cloudflare Email Routing (2026-10-21): alias de reenvío a destino personal verificado, MX/SPF/DKIM propagados y prueba real de recepción OK. Unificado en `src/config/contact.ts` (Términos, Privacidad, ReportBug). Commits `7c1f858b`, `b370f98e` |
| #22 | Sesión rápida: revisión de uso real | **Validada por el usuario el 2026-11-03**: la sesión rápida mantiene el valor y el contexto esperado en uso real. Cierre por decisión del usuario |
| #8 | Guías: imágenes (hero) | **Cerrada como obsoleta (2026-11-03)**: el rediseño Nocturno Minimal de `/guias` (F132.7) reemplazó el hero por el artículo editorial hairline. Verificado en código: `Guide` no tiene `imageUrl` y `GuiaDetailPage` no renderiza ninguna imagen |

> **Fase 93 sin pendientes** (2026-11-03). #21 ya estaba cerrado como duplicado de F84 (F105); #15 y #30 cerrados antes; #22 y #8 cerrados hoy por decisión del usuario.

---

## Release 1.0.0 — validación física y firma (cerrado 2026-11-03)

> Bloque «Pendientes de release» de `PLAN.md`, **cerrado completo**. Los hallazgos de producto que no bloquean la release siguen vivos en la **Fase 136** de `PLAN.md` (136.1 ventana semanal de frecuencia muscular, 136.2 copy de «alta manual», 136.5 encabezado de letra duplicado). Detalle y capturas: `odd/tasks/release-validacion-fisica.md`.

| Ítem | Resultado | Evidencia |
|------|-----------|-----------|
| F73 frecuencia muscular | **Validado en teléfono real** (2026-11-03) | Release firmado con datos reales: Pecho 1/2, banner de desbalance (>20 %) y barras correctos. Semántica de ventana → Fase 136.1 |
| F84c detalle por hora de pasos | **Corregido y validado** (2026-11-03) | Agregación horaria nativa (`HealthStepsReader.readTodayStepsByHour` + `GymLabHealthPlugin.readStepsByHour`); el gráfico dibuja 12.683 pasos con «pico 9 h · 2.181». Commit `6e9350c1` |
| F93 #15 card con foto | **Corregido y validado** (2026-11-03) | `resizeImageToDataUrl` con `onerror` + timeout, fallback `Capacitor.convertFileSrc(path)`, aviso `share.photoError`; la foto queda detrás de la tarjeta en el teléfono. Commit `318714d7` |
| F101 teclado IME | **Validado (proxy)** | Gboard real sobre la búsqueda de `/ejercicios`: campo visible sobre el teclado, escritura y lista usables. El wizard de onboarding no es replayable |
| F84d widgets | **Validado en teléfono real** (2026-11-02) | El worker refresca con la app cerrada (`d63b3620`) |
| Firma release propia | **Completa** | Keystore + `signingConfigs.release` + APK/AAB con firma **v2 `CN=GymLab`**; APK reconstruido desde `7e0071dd` y verificado con `apksigner` |
| Migración debug → release | **Completa** (2026-11-03) | Backup JSON exportado y validado (schema 18) → `adb uninstall`/`install` → import OK: 27 entrenos, 64 PRs, perfil y plan restaurados (RMX5085, Android 16) |
| AAB para Play | **Completo** (2026-11-03) | Regenerado desde `main` con F84c, F93 #15 y **F128** (SDK nativo de Sentry): 113.687.573 B, `jar verified` (`CN=GymLab`), SHA-256 `88F6C831DE68F9EC183DDD82A9E8BB2072BA3AF5557AFE279CBD208BA4A6B0C0` |
| Copia de seguridad del keystore | **Completa** (2026-11-03) | `Escritorio\keystore gymlab\` con `gymlab-release.jks`, `keystore.properties` y `LEEME.txt`; copia verificada con `keytool` (SHA-256 del certificado correcto). Pendiente de importar a KeePass y borrar la carpeta: es un paso intermedio en texto plano |

---

## Cierre 2026-12-06 — índice de fases archivadas

> Movidas desde `PLAN.md` al consolidarlo el 2026-12-06 (queda solo lo pendiente o por revisar). Incluye **F94**, **F114**, **F115**, **F116**, **F147** y el bloque **151–157**. **F147** quedó 100 % cerrada al validarse en teléfono físico (`odd/tasks/fase-147-uuid-v7.md`, L13). **F154** se archiva como entregada; sus follow-ups diferidos (RIR, `strengthOf`, re-indexado a 18 slugs, modo fuerza y kg real) quedan anotados en `PLAN.md`. **F158** se archivó el 2026-12-07 tras su verificación en dispositivo físico.

---

## Fase 94 — Limpieza de emojis y checks textuales de UI — CERRADA (2026-12-05)

> **Handoff:** `docs/f94-handoff-2026-12-03.md`. La implementación del alcance identificado está cerrada; **94.6** se cerró el 2026-12-05 con el escaneo ampliado (0 coincidencias).

**Objetivo**: retirar los emojis y glifos de check usados como marca/icono en la interfaz, sin convertir flechas tipográficas en iconos ni cambiar el comportamiento accesible de los controles. No generar assets IA por defecto.

**Pipeline si se aprueba una marca gráfica**: únicamente asset local, incluido en build; nunca llamadas a una API de imágenes en runtime. Ese asset requiere aprobación explícita aparte.

### Inventario actualizado (escaneo de `src/`, 2026-12-03)

El inventario de 2026-09 quedó obsoleto. El escaneo actual encontró cuatro ocurrencias renderizables: dos `💪` en el texto localizado del footer de la imagen de sesión y dos `✓` usados como checks visuales. Los demás caracteres direccionales (`→`, `↔`, `↑`, `↓`) son contenido tipográfico y se mantienen.

| Glyph | Ubicación y contexto real | Tratamiento propuesto |
|---|---|---|
| `💪` ES/EN | `src/i18n/locales/{es,en}/features.ts:100`, `share.footer`; `SessionImageExport.tsx:58-65` lo pasa a `sessionTemplates.ts:80,150,203,248`, que dibuja el texto en un canvas exportable. No es un footer DOM. | **Aprobado y aplicado:** retirar `💪` y dejar texto limpio. No se agregó un asset ni se creó un `<img>` DOM. |
| `✓` serie completada | `src/components/workout/WorkoutExerciseBlock.tsx:81-84`, detalle de sesión guardada; el `span` ya conserva `aria-label`. No es la pantalla activa de entrenamiento. | Reemplazar el carácter por Lucide `Check` decorativo (`aria-hidden`), manteniendo el nombre accesible existente. |
| `✓` modo Auto | `src/components/workout/RestTimerOptions.tsx:54-75`, indicador del modo seleccionado; botón con `aria-pressed` y `aria-label`. | Reemplazar el carácter por Lucide `Check` (`aria-hidden`), manteniendo `aria-pressed`, etiqueta y lógica. |

**Fuera de alcance**: flechas en copy/conversor y comentarios; iconos Lucide ya existentes. No es objetivo eliminar todos los símbolos Unicode de prosa.

**Auditoría completada**: no se hallaron otros emoji pictográficos renderizables en `src/` en el escaneo de esta pasada. El conteo histórico global de emoji en `PLAN.md`, docs y skills no es parte de F94.

### Contexto de la convención

- `AGENTS.md` ya exige **"Iconos: lucide-react (nunca emoji como icono)"** — esta fase ejecuta esa regla donde aún hay huecos.
- El resto de la UI usa iconos lucide (la norma); no se reemplazan iconos lucide, solo emojis/símbolos residuales.
- **No confundir**: los 431 emojis que aparecen globalmente en el repo viven en `PLAN.md`, docs de auditoría y skills (`.agents/`, `.opencode/`) — **no son UI** y **no** entran en esta fase.

### Tareas

- [x] **94.1 — Reauditar el inventario real** (2026-12-03): 2 textos `💪` usados en el footer del canvas de compartir (ES/EN) y 2 checks textuales `✓` (`WorkoutExerciseBlock.tsx`, `RestTimerOptions.tsx`). El footer no es DOM; se dibuja con `fillText`. Los controles ya tienen `aria-label`/`aria-pressed`. Las flechas `→`, `↔`, `↑`, `↓` son copy tipográfico y no se convierten en iconos.

- [x] **94.2 — Resolver el copy del footer antes del código**: el usuario aprobó quitar `💪` y dejar `Entrena con GymLab` / `Train with GymLab`. No se generó ni agregó ningún asset; el canvas conserva una sola línea de texto localizada.
- [x] **94.3 — Tests RED de los símbolos que sí son iconos**: los tres tests nuevos/actualizados fallaron antes del cambio (footer con `💪`, y checks sin `svg.lucide-check`). Ver `workoutExerciseBlock.test.tsx`, `restTimerOptions.test.tsx` y `f94ShareFooter.test.ts`.
- [x] **94.4 — Reemplazo mínimo**: `WorkoutExerciseBlock` y `RestTimerOptions` usan `Check` de Lucide con `aria-hidden`; se preservaron `aria-label`, `aria-pressed` y la lógica de selección. El footer ES/EN quedó en texto limpio.
- [x] **94.5 — Verificación y cierre**: `git grep -n -e '💪' -e '✓' -- src` sin coincidencias; tests focalizados **6/6**; `npm run build` exit 0; suite **284 archivos / 2479 passed + 1 skipped**; `test_f75.py` **ALL OK** (copy EN; el test unitario fija ES/EN). Se ajustó `test_f75.py` para abrir el disclosure «Share as image», que ya existía y hacía fallar la expectativa antigua del canvas inline. `CHANGELOG.md` actualizado.

- [x] **94.6 — Auditoría ampliada (otra sesión)**: re-escanear `src`, `public` e `index.html` para emoji pictográficos y `✓`, excluyendo flechas tipográficas y assets binarios; revisar UI nueva desde 2026-12-03 y strings de canvas. No usar `android/app/src/main/assets/public` como evidencia de fuente: ya fue sincronizada el 2026-12-03 y quedó limpia, pero es una copia generada. El release quedó construido; el `adb install -r` sigue pendiente porque no hay dispositivo conectado. Si aparece un caso, clasificarlo, añadir test RED→GREEN, ejecutar focalizados/build/suite/e2e y actualizar plan/changelog. Detalle: `docs/f94-handoff-2026-12-03.md`. **Hecho (2026-12-05)**: escaneo de `src/`, `public/` e `index.html` (excluyendo `public/catalog/*.json`) con regex de rangos pictográficos + `✓` → **0 coincidencias**. Sin cambios de código.

### Criterio de aceptación

1. No queda `💪` en los dos textos ES/EN; los dos checks de UI se dibujan con Lucide, no con el carácter `✓`.
2. Se preservan el `aria-label` del set, `aria-pressed`/`aria-label` del modo Auto y su lógica de selección.
3. Las flechas tipográficas permanecen intactas; el footer del canvas conserva su localización y disposición.
4. No se añadió peso/asset ni petición de red; la marca visual queda fuera de esta fase.
5. Tests, build, suite y e2e indicados pasan; `CHANGELOG.md` actualizado; commit sin push.

### Riesgos / decisiones abiertas

- **Decisión cerrada:** footer de texto limpio; no se conserva el gesto `💪` ni se agrega una marca visual en esta fase.
- El check de serie completada aparece en el historial/detalle de sesión, no en la pantalla activa; el otro check marca Auto en la hoja del temporizador.
- Las flechas `→`, `↔`, `↑`, `↓` se mantienen como texto, no son iconos de esta fase.
- No se generó ningún asset IA; si en el futuro se quiere una marca visual, requiere una fase/aprobación aparte.

---

## Fase 114 — Re-autoría del contenido de las rutinas predefinidas — COMPLETADA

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
- [x] **114.7 — Sincronizar el handoff**: actualizar `odd/tasks/f114-reautoria-rutinas.md` para quitar el “Próximo: T3” ya completado y enlazar el estado actual. No reabrir tareas de contenido ni cambiar la semilla. **Hecho (2026-12-03)**: el doc cierra con L27 y enlaza `odd/tasks/sesion-2026-11-16-f114.md`; sin cambios de contenido ni semilla.

---

## Fase 115 — Equipamiento v2: clasificación, disponibilidad y catálogo — CERRADA (2026-12-05; merge y deploy en `main`)

**Objetivo**: representar con precisión el equipo que requiere cada ejercicio y dejar de agrupar casos distintos bajo `otro`, sin cambiar silenciosamente qué ejercicios aparecen en el catálogo, en los filtros ni en los planes.

**Estado de ejecución (2026-12-04)**: implementación completa y verificada localmente. El usuario levantó la pausa («ahora con f115 corregida, empieza a implementar»); 115.2 y 115.3 se aplicaron. Handoff para revisión/entrega: `docs/f115-handoff-2026-12-04.md`. **Cierre (2026-12-05)**: auditoría de revisión F115/F116 sin blockers (`docs/f115-f116-audit-2026-12-05.md`), build + suite verdes y push a `origin/feat/f116-peso-corporal`.

**Línea base de F115.1**: `EQUIPMENT_OPTIONS` contiene nueve tokens: `barra`, `mancuernas`, `maquina`, `polea`, `peso corporal`, `banco`, `kettlebell`, `banda` y `otro`. El seed total combina 52 filas curadas de `src/data/seed/exercises.ts` y 821 filas ampliadas de `public/catalog/exercises-v8.json` (`CATALOG_VERSION = 'v8'`); `SEED_VERSION = '31'`. **Recuento, 2026-12-04**: 873 ejercicios totales; 237 contienen `otro` (27,1%). Los 52 curados contienen cero filas `otro`; las 237 están en el catálogo ampliado (28,9% de esas 821 filas). Ocurrencias por token en el total: `barra` 178, `mancuernas` 124, `maquina` 67, `polea` 81, `peso corporal` 112, `banco` 117, `kettlebell` 52, `banda` 20 y `otro` 237. Los conteos de tokens se solapan porque un ejercicio puede requerir varios equipos. Se comprobó paridad exacta de las 821 filas ampliadas entre `exercisesExtra/` y el JSON runtime por `id + slug + externalId`: 0 faltantes, extra o distintos; las 237 con `otro` coinciden exactamente. El valor antiguo ~237 / 29%, medido el **2026-09-16**, usaba el subconjunto ampliado, no el total de 873. `otro` mezcla casos distintos (por ejemplo, rodillo abdominal, pelota de ejercicio, balón medicinal y un estiramiento); son ejemplos, no el inventario completo.

**Contrato actual que no se debe confundir**

- `Exercise.equipment` es un conjunto de requisitos del ejercicio. `fits(required, available)` usa subconjunto: cada equipo requerido debe estar disponible; disponibilidad vacía significa “sin filtro”. No representa alternativas OR.
- Hay dos filtros distintos: la consulta puntual de equipo usa coincidencia exacta (`includes`); la disponibilidad guardada por el usuario usa el subconjunto anterior. No unificarlos ni invertir su semántica.
- La selección de disponibilidad persiste en Zustand/localStorage (`gymlab-equipment`). El reseeder preserva ejercicios y rutinas custom; por eso un cambio de seed no autoriza limpiar preferencias ni reescribir datos custom.
- La versión del catálogo público (`CATALOG_VERSION`, URL/archivo `exercises-vN.json`) y la versión de re-siembra local (`SEED_VERSION`) tienen propósitos distintos. Un cambio de valores no es por sí mismo una migración de esquema Dexie.

**Comparativa externa, fuentes oficiales consultadas (2026-12-03)**

- [Fitbod: cómo elige ejercicios](https://help.fitbod.me/hc/en-us/articles/43489509474455-How-does-Fitbod-choose-which-exercises-to-give-me) describe el equipo disponible como filtro duro; [sus ejercicios personalizados](https://help.fitbod.me/hc/en-us/articles/28062570249623-Custom-Exercises) permiten registrar movimientos que faltan, pero no los incorporan a las recomendaciones automáticas.
- [Hevy Trainer](https://www.hevyapp.com/features/workout-plan-generator/) toma el equipo disponible como entrada del plan; [Hevy Custom Exercises](https://www.hevyapp.com/features/custom-exercises/) documenta filtros de equipo y el campo “Required equipment (if any)”.
- Strong documenta crear ejercicios personalizados, pero la página consultada no establece un contrato de equipo. JEFIT menciona filtros de equipo en texto indexado, pero sus páginas devolvieron una pantalla de cookies; no usar ese texto como evidencia confirmada.
- La comparación respalda mantener separados **requisitos del ejercicio** y **disponibilidad del usuario**. No documenta una convención común para alternativas OR, equipo vacío, alias ni equipos personalizados; esas decisiones deben basarse en el contrato de GymLab y aprobarse aquí, no copiarse por inferencia.

**Fuera de alcance**: sustitución automática de ejercicios (F116), agregar ejercicios nuevos, cambiar el flujo del planificador/onboarding, redefinir reglas de fuerza/músculo o crear equipo personalizado. Si el catálogo actualizado cambia qué rutina coincide, medir y explicar el efecto; no esconderlo ajustando fences sin evidencia.

### Tareas

- [x] **115.1 — Inventario actual, propuesta y aprobación (solo documentación)** — **Hecho 2026-12-04**:
  1. Se fijó la entrada: `CATALOG_VERSION = 'v8'`, `SEED_VERSION = '31'`, 52 ejercicios curados + 821 ampliados = 873 en total.
  2. Se comparó `exercisesExtra/` con `public/catalog/exercises-v8.json` por `id + slug + externalId`: 821/821 coincidencias; 0 filas faltantes, extra o distintas. Las 237 filas con `otro` coinciden exactamente; los 52 curados no usan `otro`.
  3. Se produjo el inventario completo en `docs/f115-equipment-audit.csv` y el resumen/criterio en `docs/f115-equipment-audit.md`: 237 filas únicas, 84 grupos candidatos y 153 sin evidencia suficiente para proponer otro token.
  4. **Aprobación del usuario (2026-12-04)**: añadir `fitball` (5 IDs), `balón medicinal` (5), `trineo` (8) y `disco` (7); reasignar 3 IDs al token existente `banda`; conservar los otros 209 como `otro`, sin convertirlo en comodín y sin token genérico `rodillo`.
  5. La aprobación no incluye cambios a presets de casa ni a la clasificación “doméstico / solo gimnasio”. No se modificaron código, tipos, seeds, catálogo, preferencias ni datos persistidos.

- [x] **115.2 — Aplicar el contrato aprobado de extremo a extremo (código, datos y tests juntos)** — **Hecho 2026-12-04**:
  1. Preflight de solo lectura: se verificó que `Gimnasio` deriva de `EQUIPMENT_OPTIONS`; los presets de casa no cambian. La intersección entre los 28 IDs reasignados y los `exerciseId` de `items.ts` es **vacía**: el `1061` de `items.ts:1023` es un id de ítem, no un ejercicio, así que ninguna rutina predefinida cambia de elegibilidad.
  2. Se preservó `gymlab-equipment` sin migración: `selected=['otro']` no desbloquea los nuevos tokens; la persona debe elegir el equipo específico.
  3. RED observado en `equipmentMapping`, `catalogRuntime` y los nuevos casos de `filterExercises`; después GREEN con el mapeo, labels e iconos.
  4. Se añadieron `fitball`, `balón medicinal`, `trineo` y `disco`; `banda` se reutilizó. Labels ES/EN y mapa exhaustivo de iconos completos.
  5. Se reasignaron exactamente 28 IDs en `exercisesExtra/`; los otros 209 conservan `otro`. No se tocó `src/data/seed/exercises.ts`.
  6. `public/catalog/exercises-v9.json` generado con 821 filas (`$env:CATALOG_VERSION='v9'`); `exercises-v8.json` intacto.
  7. `CATALOG_VERSION='v9'`, `SEED_VERSION='32'`. La versión de esquema Dexie no cambió.
  8. Resultado: build limpio; suite completa **287 archivos / 2494 passed + 1 skipped**; reseed aislado preserva custom y aplica `[1147] → ['fitball']`.
  9. Commits de código/tests/catálogo: `ad4175e0` + probes durables `bc3685df`; verifier independiente: **0 blockers, 6 advisories corregidas**.

- [x] **115.3 — Verificación y cierre** — **Hecho 2026-12-04**:
  1. Focused, full suite y build verdes.
  2. Los tres e2e F66 pasan (`ALL OK`). Se fijó español en `test_f66_equipamiento.py` y se adaptó `test_f66_f67_rutina_guiada.py` al onboarding actual de 7 pasos; eran fallos preexistentes de infraestructura, no del cambio de equipamiento.
  3. Upgrade aislado comprobado desde seed 30/31: custom exercise, rutinas custom y `gymlab-equipment` se preservan; `1147` recibe `fitball`.
  4. Se regeneró el audit CSV con 237 filas, 28 implementadas y 209 conservadas; se actualizaron PLAN, CHANGELOG y task doc.
  5. Cierre: commits `ad4175e0` + `bc3685df`; assessment nativo `medium/under_budget`; verifier independiente **0 blockers**. Sin push/PR.

**Riesgo principal**: una reclasificación incorrecta puede ocultar un ejercicio disponible o recomendar uno imposible; una versión de seed omitida deja a usuarios existentes con el catálogo viejo. La aprobación previa, el test de subconjunto y la prueba de upgrade son las barreras para ambos casos.

**Criterio de aceptación de F115**

1. La propuesta auditó cada fila actual con `otro`, documentó los casos ambiguos y recibió aprobación explícita antes de tocar datos.
2. Todo token entregado tiene tipo, etiqueta ES/EN e icono; cada fila reclasificada coincide con el mapeo aprobado y todo `otro` restante aparece como excepción justificada.
3. La consulta exacta por equipo y la disponibilidad por subconjunto conservan su semántica; no se introducen alternativas OR ni sustituciones automáticas.
4. El catálogo generado concuerda con sus fuentes; versiones públicas/seed solo avanzan cuando sus datos cambiaron. Las preferencias existentes, ejercicios custom y rutinas custom sobreviven al upgrade simulado.
5. Las diferencias de selección de rutinas antes/después están medidas y explicadas; suites, build y e2e indicados pasan; `CHANGELOG.md` y este plan registran la evidencia.

---

## Fase 116 — Peso corporal implícito en la disponibilidad de equipamiento — CERRADA (2026-12-05; merge y deploy en `main`)

**Objetivo**: que la app no reporte como imposible un grupo que sí se puede entrenar sin material. `peso corporal` deja de ser un requisito de disponibilidad: no es equipo que se pueda no tener.

**Origen y corrección de alcance (2026-12-04)**: la fase se escribió como «sustitución automática por equipamiento faltante» con el criterio *mismo grupo muscular/subzona, categoría strength, equipamiento ⊆ disponible*. La verificación previa mostró que ese criterio es **tautológico**, así que quedó retirado:

1. El generador omite un grupo exactamente cuando no existe ejercicio con ese grupo, categoría strength y equipo ⊆ disponible (`routineResolution.ts:193-203`). Un sustituto con el mismo predicado no puede existir: no hay nada que sustituir.
2. `muscleZones` existe en **20 de 873** ejercicios (0 en el catálogo ampliado): la «subzona» no es un criterio utilizable.
3. Ningún ejercicio del seed declara `category`, así que el filtro de categoría es inerte en los 873.
4. «No repetir en el día» ya es más débil que el dedupe **plan-wide** de `fitPlanToDuration` (`66c14943`).

**Causa real medida**: `peso corporal` se modela como un token opcional. Medición sobre el catálogo v9 (821 + 52) antes del cambio: `maquina` omitía glúteo (8/9), `banda` bíceps (8/9) y `kettlebell` bíceps, tríceps y glúteo (6/9), aunque existen **8 ejercicios de glúteo a peso corporal**. Después: todo set con equipo real cubre 9/9 y solo queda el hueco genuino de **trapecios**, el único grupo sin ningún ejercicio sin implemento en el catálogo (queda fuera de alcance).

### Tareas

- [x] **116.1 — Decisión de producto (2026-12-04)**: el usuario eligió «peso corporal implícito» y descartó la sustitución entre grupos. Sin tocar datos: ningún ejercicio cambia de `equipment`.
- [x] **116.2 — Regla + tests**: `fits` (`src/domain/equipmentMatch.ts`) trata `peso corporal` como siempre disponible; `filterExercises` reutiliza `fits` en vez de duplicar el subconjunto. RED observado en 9 tests antes del cambio; GREEN después. Tests nuevos: `equipmentMatch.test.ts` (4) y `pesoCorporalImplicito.test.ts` (3, con filas reales `butt-lift-bridge` y `press-inclinado-mancuernas`); casos nuevos en `routineResolution` (matcher y generador) y expectativas actualizadas en `filterExercises`.
- [x] **116.3 — Verificación y cierre**: build limpio; suite **289 archivos / 2503 passed + 1 skipped**; e2e `test_f66_equipamiento.py` y `test_f66_f67_planificador.py` **ALL OK** en modo preview sobre el build.
- [x] **116.4 — Cierre del hallazgo de producto (2026-12-05)**: se agregaron los tokens `barra de dominadas`, `barras paralelas` y `cajón` y se re-etiquetaron las 12 filas que exigían un implemento real (dominadas/colgados, fondos, banco y cajón). Catálogo runtime **v10**, `SEED_VERSION 33`; `exercises-v8/v9` fuera del precache. Verificado en RMX5085: con `['maquina']` los 3 casos probados dan **0 resultados**; al agregar su soporte, **1**. Build limpio; suite **2524 passed + 1 skipped**. Detalle: `odd/tasks/f116-equipment-followup.md`.

**Verificación física (2026-12-04, RMX5085 · Android 16/API 36)**: release firmado instalado sobre el existente (misma firma, datos conservados) y medido por CDP con el bundle de F116:

- `[maquina]` → **171 de 873** ejercicios; `[maquina, peso corporal]` → **171 de 873**. Idénticos: el peso corporal dejó de ser un requisito real en el dispositivo.
- `[barra]` → **240**; `[barra, banco]` → **292**. Estrictamente mayor: el subconjunto de equipo real sigue vigente.
- Planificador con `[maquina]` en `/rutinas/planificador`: genera el plan y el aviso de cobertura queda **sin omisiones** (antes reportaba glúteo).
- **0 `pageerrors`** en las rutas medidas.
- La app quedó con el release limpio (sin `webContentsDebuggingEnabled`) instalado y funcionando.
- Efecto colateral: la verificación dejó `mi equipamiento` en `['maquina']`; sin debugging ya no se puede revertir por CDP, así que el usuario debe tocar «Mostrar todo» en los chips. El entreno #28 que creó una ruta mal escrita (`/planificador` en vez de `/rutinas/planificador`) se borró por el flujo de la app (28 → 27, 0 series huérfanas).

Detalle completo: `docs/f116-handoff-2026-12-04.md`.

**Criterio de aceptación**

1. Declarar solo un implemento no oculta los ejercicios que solo piden peso corporal; el equipo real sigue exigiendo el subconjunto completo.
2. `peso corporal` se conserva en datos y etiquetas: no se migran ejercicios ni preferencias.
3. Un grupo sin ningún ejercicio disponible sigue reportándose en `omittedGroups`.
4. Suite, build y e2e indicados pasan; `CHANGELOG.md` actualizado.

**Riesgo**: la regla es compartida por el generador, el matcher de predefinidas y el filtro del catálogo; el cambio amplía lo que aparece con cualquier selección no vacía. Cubierto por tests de la regla y por la medición antes/después.

**Pendiente declarado (no es F116)**: `trapecios` no tiene ningún ejercicio sin implemento en el catálogo; cubrirlo con peso corporal es una tarea de catálogo con fuente, no de matching.

---

## Fase 147 — UUID v7 para los identificadores de sincronización — CERRADA (2026-11-14; validación en teléfono 2026-12-06)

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
- [x] **147.6 — Validación en teléfono físico**: instalar la actualización con `adb install -r` sin desinstalar la app; comprobar que los `uid` v7 preexistentes se conservan, la migración v20→v21 no pierde ni duplica filas y un segundo arranque no reasigna ids. Guardar el resultado como evidencia de cierre; si no hay dispositivo disponible, mantener la fase como pendiente. **Intento 2026-12-05**: el APK release se compiló y se instaló, pero el dispositivo se desconectó antes de la inspección por CDP; queda pendiente reconectar y medir. **Hecho (2026-12-06)**: RMX5085 (Android 16/API 36), release firmado con `adb install -r` sin desinstalar. Base en **Dexie 210 (esquema v21)**, `seedVersion 33`; las 7 tablas de sync suman **1.643 filas** (`workouts` 27, `workoutSets` 199, `routines` 69, `routineDays` 223, `routineItems` 1120, `bodyWeight` 4, `profile` 1), **todas con `uid` v7 válido, 0 inválidos y 0 duplicados**, y **0 huérfanos** en `workoutSets→workouts`, `routineItems→routineDays` y `routineDays→routines`. Un `install -r` del mismo release y un segundo arranque dejaron **exactamente el mismo conjunto de `uid`** (hash SHA-256 `F0996B4C…1DF21A62` idéntico en los tres arranques): la migración no pierde filas ni reasigna ids. `root=1` y **0 `pageerror`**. Límite honesto: la v21 ya había corrido en este teléfono (datos desde agosto), así que se verificó el estado v21 y su idempotencia, no un upgrade desde v20; el upgrade real v18→v21 se validó en emulador (L12). La inspección por CDP usó un release temporal con `webContentsDebuggingEnabled`; se revirtió y se reinstaló el release limpio (sin socket `webview_devtools_remote`, `MainActivity` en primer plano, 0 `FATAL EXCEPTION`).

---

## Fases 151–157 — Mapa muscular anatómico (migración del dummy de OpenGym) — CERRADAS (2026-12-06; F154 entregada con follow-ups diferidos)

> **Estado y handoff:** `docs/muscle-dummy-handoff-2026-11-17.md`. Ahí está qué se hizo, los números de referencia, lo pendiente en orden, las decisiones abiertas y la receta del emulador. Leer eso primero.

**Entregado**: 151.1-151.9, 152.1-152.7, 153.1-153.10, 154.2/154.8, 155.1-155.7, 156.1-156.5 y 157.1-157.7. F153.8 aplicó únicamente la asignación aprobada para 1302.
**Pendiente de cierre**: ninguna tarea del bloque 151–157. Siguen abiertas, fuera de este bloque, las decisiones de producto `forearm` sistemático y #4 (0.4 vs 0.5).

**Objetivo**: sustituir el muñeco de rectángulos por un mapa anatómico de **18 músculos**, con el color significando **fatiga por músculo** — no por grupo. El dibujo deja de mentir: «pierna» deja de ser un solo color para cuádriceps, isquios, gemelos y aductores.

**Origen (verbatim)**: «vamos a cambiar nuestro dummy, tenemos que adaptar el codigo con el nuevo dummy a nuestro proyecto» · «que este mas detalla los musculos, ahora son solo rectangulos que no me dan informacion concreta ya que pierna ocupa mucho por ejemplo, ademas de visualmente es muy superior al nuestro» · «deben estar los 18 musculos» · «la fatiga» · «no podemos recortar contenido del dummy» · «solo tenemos 20 musculos con presicion, lo que debemos aumentar lo maximo posible, manualmente con ayuda» · «arrancamos desde la semilla como dices y me das un informe detallado para que yo lo revise, si me das evidencia que puedas buscar en internet mejor aun».

**Auditoría previa (cerrada)**: `docs/muscle-dummy-audit-2026-11-16.md` — lectura completa de `opengym-main/frontend/src` (237 archivos, ~50.000 líneas) con 5 auditorías paralelas. Contiene la matriz de los 18 músculos, las fórmulas heredadas y el backlog D1–D25 que este plan ejecuta.

### Bloqueante legal (no negociable)

`NOTICE.md:4` de OpenGym: **AGPL v3.0**; `NOTICE.md:15-27`: la geometría deriva de **MuscleMap (Melih Colpan) bajo MIT**.

| Pieza | Licencia | Acción |
|---|---|---|
| `body-paths.js` (geometría) | **MIT** | Se copia, conservando el aviso |
| `BodyMap.jsx`, `muscles.js`, `recovery.js`, 4 JSON de músculos, `structuralBalance*` | **AGPL v3** | **No se copian.** Se leen como especificación y se reimplementan |
| Mapa curado de 485 ejercicios de OpenGym | AGPL v3 | **No se importa** |

**Semilla legal verificada (2026-11-16)**: `yuhonas/free-exercise-db` → `"spdx_id": "Unlicense"` (API de GitHub), dominio público, >800 ejercicios con `primaryMuscles`/`secondaryMuscles`. **823 de nuestros 873** `externalId` son exactamente sus ids.

### Estado de partida (medido, no estimado)

| Métrica | Hoy | Meta mínima | Meta ideal |
|---|---:|---:|---:|
| Ejercicios con músculos de precisión (18 slugs) | **0** | 114 | 873 |
| Ejercicios con `muscleZones` explícitas | **20** (2,3 %) | — | — |
| Ejercicios usados por las rutinas del seed | 114 | — | — |
| Músculos pintables con dato | 15/18 (por grupo) | 18/18 | 18/18 |
| Geometría | importable | importada | importada |
| Motor de fatiga por músculo | no existe | ~70 líneas | + ancla RIR + agudo:crónico |

### Regla de no-recorte

Los **18 músculos se dibujan siempre**. Ningún músculo se quita del SVG. Cada uno tiene tres estados legítimos: **con dato** (nivel 0–4), **sin datos** (color base + etiqueta, ya existe en `fatigueLabels.ts`), **inerte** (solo partes del cuerpo). «Sin datos» es información verdadera, no contenido faltante.

---

### Fase 151 — Base legal y geometría — COMPLETADA

**Objetivo**: tener el cuerpo anatómico renderizando en la app, con la licencia en regla, antes de tocar datos.

#### Tareas

- [x] **151.1 — Aviso MIT**: `legal/TERCEROS.md` con el copyright de MuscleMap (Melih Colpan) y la nota de dominio público de Free Exercise DB. La pantalla in-app quedó entregada en F156.4.
- [x] **151.2 — Geometría como TypeScript**: `src/lib/body-paths.ts` (92,1 KB) con el header MIT intacto. El build confirma que importarlo como `.js` habría roto `tsc -b` (`TS7016`).
- [x] **151.3 — Carga diferida**: chunk propio `body-paths-*.js` de **93,27 kB / 40,92 kB gzip**, caché de módulo compartida y placeholder de 220 px para que el layout no salte.
- [x] **151.4 — Componente del mapa**: se reescribió `MuscleDummy.tsx` sobre la geometría (no se renombró, para no tocar los llamadores): 18 músculos + 7 partes inertes, 4 vistas (`male`/`female` × `front`/`back`), misma API pública de props.
- [x] **151.5 — Interacción y a11y**: `role="button"`, `tabIndex`, `aria-label` traducido por músculo, `aria-pressed`, Enter y Espacio; con `role="img"` y cero botones cuando no hay `onSelect`.
- [x] **151.6 — Cinco niveles con tokens de GymLab**: se reutiliza `fatigueColorClass`, que pasó a ser **solo relleno** (el contorno lo pone el mapa); hairline `stroke-bg` de 2,5 unidades separa músculos vecinos y el seleccionado sube a 6. Sin CSS copiado.
- [x] **151.7 — Test de componente**: 4 tests en `tests/unit/components/body/muscleDummy.test.tsx`, incluido el que exige que las dos vistas dibujen los 18 slugs (no recortar).
- [x] **151.8 — Completar pruebas de teclado y accesibilidad del mapa**: en `tests/unit/components/body/muscleDummy.test.tsx`, comprobar activación con Enter y Espacio, etiquetas accesibles por músculo, `aria-pressed` seleccionado/no seleccionado y modo no interactivo (`role="img"` sin botones). Probar las cuatro combinaciones `male`/`female` × `front`/`back` y verificar que la unión de cada par frontal/posterior conserva los 18 slugs. Ejecutar `npm test -- tests/unit/components/body/muscleDummy.test.tsx`. **Hecho (2026-11-21)**: 9 tests en el archivo; Enter y Espacio (con `preventDefault`), nombre accesible y `aria-pressed`, las 4 combinaciones con los 18 slugs y `role="img"` sin botones. Dirigido **9/9**.
- [x] **151.9 — Cerrar verificación visual pendiente**: en emulador o dispositivo, revisar las **6 paletas** (`gold`, `energy`, `crimson`, `electric`, `violet`, `gray`) × 2 temas; registrar evidencia de que los 18 músculos y sus contornos se distinguen, no se recortan y no producen saltos de layout. Incluir una comprobación de scroll fluido en el mapa. **Hecho (2026-11-21)** en Pixel_10 (API 37): 12 combinaciones, ambas vistas por combinación (24 capturas), unión frente/espalda = 18 slugs, los 18 paths dentro del `viewBox`, SVG entero en viewport, contorno visible y sin `pageerror`; scroll avanzó 216 px. `PerformanceObserver` registró **CLS 0** al cargar la geometría. Revisión visual de `night-matrix.jpg` y `day-matrix.jpg` en `%TEMP%\opencode\f1519`; los músculos se distinguen también en el tema claro.

#### Criterio de aceptación

- `npm run build` y `npm test` verdes: **259 archivos / 2345 passed + 1 skipped**, build limpio.
- El chunk de geometría no está en el bundle inicial: confirmado (93,27 kB / 40,92 kB gzip aparte).
- Aviso MIT: en el repo y en Ajustes → Acerca de (entregado en F156.4).
- **Pendiente de verificación visual**: las **6 paletas** × 2 temas y el detalle fino en pantalla real.

#### Riesgos

- Precarga PWA: +~25 KB comprimidos por instalación. Medirlo antes de aceptar.
- Nodos SVG: de ~30 a ~130 por render. Verificar scroll fluido en el emulador, no solo en dev.

---

### Fase 152 — Modelo muscular de 18 slugs — COMPLETADA

**Objetivo**: que exista el vocabulario de 18 músculos en el dominio y que **cualquier** ejercicio pueda resolver a slugs, con o sin dato fino.

#### Tareas

- [x] **152.1 — `domain/muscleMap.ts`**: tipo `MuscleSlug` (18 valores), `MUSCLE_SLUGS` en orden cabeza→pies, `MUSCLE_GROUP_SLUGS` (10 grupos → regiones) y `SLUG_GROUP` para la selección. Independiente de `MuscleGroup` (10) y de `VolumeGroup` (12).
- [x] **152.2 — `Exercise.muscles`**: `Partial<Record<MuscleSlug, number>>`, opcional, con la convención de **ceros explícitos** (dominadas → tríceps `0`). El seed actual compila sin tocarlo.
- [x] **152.3 — Cascada `resolveMuscles`**: `muscles` manual → semilla por `externalId` (primarios 1.0, secundarios 0.4) → `muscleZones` → `muscleGroup` expandido. Las dos últimas reparten **1.0 en total**, para no multiplicar el volumen por 4. 9 tests: de los 823 con semilla, **816 resuelven por semilla y 7 por grupo** (los de `neck`).
- [x] **152.4 — Selección 18 → 10**: `SLUG_GROUP` + prop `highlightMuscles`. La ficha de ejercicio ya resalta los músculos reales en vez del grupo entero.
- [x] **152.5 — `muscleSnapshot`**: `Workout.muscleSnapshot` congela `exerciseId → pesos` al terminar la sesión (`saveWorkoutSession` resuelve el catálogo con `exerciseRepo.getByIds`). La lectura pasa por `musclesForWorkoutExercise`, que usa el snapshot y, si no hay, resuelve en vivo con el catálogo actual.
- [x] **152.6 — Migración Dexie: no hace falta.** Dexie no indexa propiedades del objeto, así que un campo opcional no pide versión de esquema nueva; los entrenos previos usan el fallback en vivo. Se evita una migración de riesgo sobre datos que todavía no se leen.
- [x] **152.7 — Probar snapshot, fallback y exclusión histórica**: **crear** `tests/unit/data/exerciseMuscles.test.ts` (no existe) con los tres casos de `musclesForWorkoutExercise`. Caso A: un snapshot guardado gana aunque los músculos del catálogo cambien después. Caso B: sin snapshot, un entreno anterior a F152 resuelve con el catálogo actual. Caso C (absorbe 157.7): un snapshot viejo con músculos para el id `1587` o para un ejercicio reconocido por nombre como stretch/SMR debe devolver `{}`; «Rodillo abdominal con barra» conserva su resolución, y esos ejercicios no suman a fatiga, explorador ni denominador de cobertura. No introducir migración ni escribir datos de usuario. Ejecutar `npm test -- tests/unit/data/exerciseMuscles.test.ts tests/unit/data/workoutSession.test.ts tests/unit/domain/stretchExercise.test.ts tests/unit/domain/muscleMap.test.ts`. **Hecho (2026-11-21)**: archivo creado con 6 casos (snapshot gana, fallback, entreno viejo, 1587 con snapshot, stretch por nombre, «Rodillo abdominal con barra» de control). Dirigidos **27/27** con las otras tres suites.

#### Criterio de aceptación

- Test: recorrer el catálogo completo; cada ejercicio que cuenta como entreno resuelve ≥1 slug y estiramientos/SMR quedan explícitamente sin músculos por F157.6. Cada uno de los 10 grupos expande a sus slugs esperados.
- Test: un entreno terminado conserva su mapa aunque el catálogo cambie después; los entrenos sin snapshot usan el fallback en vivo.
- No se exige migración: el campo es opcional y los tests cubren snapshot, fallback y exclusión de estiramientos históricos.

#### Riesgos

- Si el snapshot se llena al vuelo en vez de al terminar, el primer render de un entreno viejo lo congela con datos posiblemente incompletos.

---

### Fase 153 — Semilla y auditoría de ejercicios — COMPLETADA

**Objetivo**: subir la cobertura de precisión de **0 → 114** ejercicios (meta mínima) y **maximizarla** hacia 873, con criterio consistente y evidencia revisable.

#### Tareas

- [x] **153.1 — Script de join** con Free Exercise DB por igualdad exacta `externalId === dataset.id` (sin normalización ni fuzzy matching). Snapshot reproducible: `scripts/data/free-exercise-db.trim.json`, descargado 2026-11-16, 876 entradas, commit local `38a946c42a920d0ef53392992d25e47ad5564c79`, SHA-256 `51023B71D35458D1695FC223850F4824428F6553BA25AE74F238CF7626CA19F3`. Verificado: 823 `externalId` únicos, 823/823 exactos, 0 sin match, dataset con 876 IDs únicos. `tests/unit/data/buildMuscleSeed.test.ts` comprueba salida determinista y que un ID casi igual no se una. **Hecho 2026-11-22**; no se escribió catálogo.
- [x] **153.2 — Informe de match** para revisión del usuario: conteos separados de exactos, candidatos fuzzy, ambiguos y sin semilla; documentar el criterio exact-only y una muestra reproducible de 20 pares con entrada, candidato y razón. Informe: `docs/muscle-seed-join-audit-2026-11-22.md` (823 exactos, 0 fuzzy/ambiguos/no-match entre los que tienen ID; 50 de la base curada no tienen `externalId`). **Aprobado por el usuario (2026-11-22)**; no hubo escrituras de catálogo en esta fase.
- [x] **153.3 — Conversión de vocabulario**: `primaryMuscles`/`secondaryMuscles` → `MuscleSlug` mediante la tabla explícita `MAP` del generador. Los alias desconocidos se descartan y reportan, nunca se adivinan; los alias que convergen al mismo slug se deduplican. `tests/unit/data/buildMuscleSeed.test.ts` fija los 17 tokens admitidos, `neck → null`, un token desconocido y la colisión `abductors`/`glutes`; el generador reproduce byte por byte `muscleSeed.ts` desde el snapshot versionado. Dirigidos **16/16**; suite **281 archivos / 2467 passed + 1 skipped**; sin cambios al catálogo.
- [x] **153.4 — Lote 1 (los 114)**: auditar los ejercicios que usan las rutinas del seed, arrancando de la semilla. Contrato del campo: motor principal `1.0` (admite varios), asistencia real `0.4`, «el catálogo lo sugiere pero no lo trabaja» `0` explícito, irrelevante omitido. **Aplicada 2026-11-17**: 114/114 auditados, **59 `muscles`** escritos (48 manuales + 11 correcciones), 1 sin auditar (1587), cobertura **864/873 (99 %)**; invariantes en `tests/unit/data/manualMuscles.test.ts`. Detalle y evidencia en `docs/muscle-audit-lote1-2026-11-17.md`.
- [x] **153.5 — Revisión a ciegas**: segundo pase sobre el 20 % del lote, sin ver la propuesta anterior. Se registra el desacuerdo; si supera el 20 %, se revisa el criterio antes de seguir. **Ejecutado 2026-11-21** sobre **23 de 114** (uno de cada cinco por id) con una sesión CLI independiente que solo vio metadatos e instrucciones: **13/23 de desacuerdo total (56,5 %) → umbral superado**, pero el **primario coincide en 22/23 (4,3 %)** — el único caso (1742, step-up) es la decisión #3 con el mismo conjunto. El desacuerdo es de **secundarios en 12 de 13 casos y en las dos direcciones**, así que lo que falta es el criterio (`forearm` sistemático, #4, #3), no reescribir el catálogo. **Nada se escribió al catálogo.** Hallazgo colateral para 157.4: instrucciones cruzadas en 1104, 1573, 1742 y 1767. Doc: `docs/muscle-audit-blind-pass-2026-11-21.md`. **Revisión con evidencia (2026-11-21)**: el umbral se mide sobre el **primario** → 1/23 (4,3 %; 1742 diferido a #3) y pasa; de los 12 desacuerdos de secundarios, 10 se rechazan con evidencia de convención interna y quedan **2 correcciones** (1006 `+hip-flexors 0.4`, 1344 `+calves 0.4`) más **4 instrucciones rotas** (1104, 1573, 1742, 1767) que se corrigen en 157.4. Las **2 correcciones de músculos quedaron aplicadas en 153.10** (catálogo v6 / seed 29). **Límite metodológico**: el pase usó el mismo modelo que la auditoría original; valida **consistencia del criterio**, no anatomía de forma independiente, y no habilita los secundarios sin su propio criterio.
- [x] **153.6 — Invariantes automáticos**: `tests/unit/data/muscleSeed.test.ts` (6 tests): slugs válidos, sin duplicados ni solapamiento primario/secundario, ≤4 primarios y ≤12 secundarios, pesos exactos 1.0/0.4, los únicos sin primario son los 8 de `neck`, todos los ids existen en el catálogo y **el primario cae en el grupo del ejercicio** salvo los 8 abreviados documentados (abductores que el catálogo archiva como `pierna` y la semilla como `gluteal`; `volumeGroup` ya los overridea al glúteo).
- [x] **153.7 — Lotes 2..N**: resto del catálogo por grupos de mayor uso. **Completo (2026-11-19)**: los **812** ejercicios sin `muscles` que quedaban tras el lote 1 quedaron auditados — 557 de los 4 grupos grandes (lote 2), 241 de grupos chicos (lote 3) y 14 de trapecios (lote 4, sin cambios). **27 correcciones** aplicadas: patadas de glúteo, bíceps fuera del cruce de bandas, `upper-back`/`biceps`/`hamstring` faltantes y **16 oblicuos** primarios. Catálogo `v5`, `SEED_VERSION 28`, manuales 61 → **88**. Lo que queda no es auditoría sino decisiones propias: estiramientos/SMR (**157.6**), `forearm` sistemático (producto), multi-primario (**#3**) y ejercicios mal agrupados por el dataset (**157.4**). Docs: `docs/muscle-audit-lote2-2026-11-19.md` y `...-lote3-...`.
- [x] **153.8 — Los 3 huérfanos**: auditoría con fuentes en `docs/muscle-orphan-audit-2026-11-22.md`. `tibialis`: solo hay SMR/estiramiento (1021/1513); no se inventa ejercicio nuevo. `serratus`: 1578 se rechaza como primario por su patrón de depresión escapular; un push-up plus requeriría aprobación aparte. **Aprobado por el usuario:** `1302 Flexión de cadera con banda → { 'hip-flexors': 1 }` como único primario, sin secundarios. `attributeVolume` conserva `excluded`; no cambia la regla de volumen. Catálogo **v8**, `SEED_VERSION 31`; el reseeder preserva en su transacción los ejercicios existentes cuyos IDs no pertenecen al seed ni al catálogo nuevo. Cobertura: **800/805**, ahora 91 manuales + 709 por semilla y 5 por grupo. Sin altas de ejercicios.
- [x] **153.9 — Medidor de cobertura** en Ajustes con `muscleCoverage`. **Línea base (v7): 802/807**; tras excluir 1371/1720 (F157.6): **800/805**, 68 fuera. Con la asignación aprobada de 1302 en v8: **91 manuales + 709 por semilla + 5 por grupo**; total **873 / 68 / 805 / 800**, fijado por `catalogRuntime.test.ts`.
- [x] **153.10 — Aplicar las correcciones aprobadas del pase ciego**: solo después del visto bueno del usuario, añadir `hip-flexors: 0.4` al id `1006` y `calves: 0.4` al id `1344`; no aplicar por inferencia los demás desacuerdos secundarios. Fijar ambos resultados en `tests/unit/data/manualMuscles.test.ts` y volver a ejecutar los invariantes. Si se aprueban y cambian datos de ejercicios ≥1000, regenerar el catálogo runtime como v6, subir `CATALOG_VERSION` y `SEED_VERSION` a 29, y comprobar paridad en `catalogRuntime.test.ts`. Ejecutar `npm test -- tests/unit/data/manualMuscles.test.ts tests/unit/data/muscleSeed.test.ts tests/unit/data/catalogRuntime.test.ts`. Las cuatro instrucciones rotas enumeradas en 157.4 se corrigen allí, no en esta tarea. **Hecho (2026-11-21)**: los dos `muscles` quedaron escritos en `exercisesExtra` y en `exercises-v6.json` (v5 retirado); `CATALOG_VERSION 'v6'`, `SEED_VERSION '29'`, manuales **89**, pins nuevos. Build limpio; dirigidos **14/14**; suite **279 archivos / 2449 passed + 1 skipped**; assess **medium / under_budget**.

#### Criterio de aceptación

- El informe de 153.2 está aprobado por el usuario antes de escribir datos.
- 114/114 del lote 1 auditados; el desacuerdo de primarios del pase ciego es ≤ 20 %. Registrar por separado los desacuerdos secundarios y aplicar únicamente las correcciones aprobadas.
- Invariantes verdes y medidor funcionando.
- Regla de honestidad respetada: todo ejercicio ambiguo queda **sin auditar y listado**, nunca con un peso inventado.

#### Riesgos

- Ciclo eterno: 873 sin criterio de parada. **La meta mínima son 114**; el resto es incremental.
- El join difuso puede meter errores silenciosos. Probado a mano: 1 de 4 nombres coincidió exacto; el resto necesitó normalizar.

---

### Fase 154 — Motor de fatiga por músculo — HECHA (2026-11-16) · 154.1 y 154.3-154.7 diferidas; criterio de datos pendiente

**Objetivo**: que el color signifique fatiga real por músculo, no horas desde el último entreno por grupo.

**Depende de**: 152 (modelo) y 153.4 (lote 1 auditado).

#### Tareas

- [~] **154.1 — `levelsOf(load, thresholds?)`**: **no se implementó y no hace falta para fatiga.** Solo sirve al modo volumen/balance, que no es el modo pedido; el corte de la leyenda lo cubre `muscleFatigueLevelOf`. Queda para cuando exista ese modo.
- [x] **154.2 — `fatigueByMuscle`**: por cada músculo, suma los pesos de cada serie de trabajo, topa la sesión en 12, normaliza 8 = 1.0, acumula cronológicamente con la vida media del músculo (24 h brazos/core, 30 h torso, 48 h piernas/lumbar) y satura con `1-exp(-v)`. Ventana de 30 días. Un músculo nunca entrenado devuelve **`null`**, no 0.
- [ ] **154.3 — Peso por esfuerzo (RIR)**: **diferido.** Con RIR apagado —el default— no cambia un solo número.
- [ ] **154.4 — `strengthOf` por slug**: **diferido.** Es un modo distinto (fuerza retenida), no pedido.
- [ ] **154.5 — Re-indexar `attributeVolume`** de 12 `VolumeGroup` a 18 slugs: **diferido.** Solo lo necesita el modo volumen y toca F137 entero (targets, cobertura, señales).
- [ ] **154.6 — kg real en peso corporal / asistidas / unilaterales**: **pendiente, sí es más exacto.** Pero afecta volumen y 1RM, no la fatiga.
- [ ] **154.7 — Modo fuerza**: **diferido.** No pedido.
- [x] **154.8 — Alinear y fijar el contrato de “sin datos”**: los tests de dominio ya fijan `null` sin historial y el decaimiento con el descanso (`tests/unit/domain/muscleFatigueByMuscle.test.ts`); esta tarea es la **presentación visible** de «Sin datos» en las superficies de fatiga (mapa, leyenda y detalle), sin duplicar el test de cálculo. Comprobar que `null` se pinta «Sin datos» y que una fatiga medida `0` se distingue. Ejecutar la prueba de presentación pertinente y `npm test -- tests/unit/domain/muscleFatigue.test.ts tests/unit/domain/muscleFatigueByMuscle.test.ts`. **Hecho (2026-11-21)**: el mapa pinta `fresh` (`fill-muted/25`) distinto de «sin datos» (`fill-muted/10`); la leyenda y el detalle ya estaban cubiertos (`cuerpoSelected`: «sin datos de fatiga no inventa un estado recuperado»). Test nuevo en `muscleDummy.test.tsx`.

#### Criterio de aceptación

- Determinista con `now` inyectado; descansar nunca aumenta la fatiga.
- Los slugs con historial devuelven su nivel calculado; los que no tienen historial devuelven `null` y se pintan como «Sin datos».
- F137 sigue verde y su cobertura no empeora.

#### Riesgos

- Doble modelo de volumen si 154.5 se parte: dos verdades sobre el mismo dato. Va en el mismo candidato de review que el tipo.
- Con RIR apagado el motor es «series × peso»; decirlo en la UI para no prometer precisión que el dato no tiene.

---

### Fase 155 — Superficies derivadas — COMPLETADA

**Objetivo**: que la nueva resolución se vea donde sirve, sin inventar producto nuevo.

**Depende de**: 152 y 154 (implementaciones centrales) y 153.4/153.7 (auditorías del catálogo).

#### Tareas

- [x] **155.1 — Cobertura planeada en el editor de rutina**: qué músculos toca la rutina **antes** de entrenarla, con el mapa y el top-6. Botón fijo en el footer + hoja; suma todos los días, top-6 por series directas y los 10 grandes sin series (neutro). Dominio `plannedMuscleSets` + `useRoutineCoverage`; spec en `docs/superpowers/specs/2026-11-17-f155-1-cobertura-planeada-design.md`.
- [x] **155.2 — Explorador de músculos**: conteo de ejercicios por músculo, «objetivo principal» vs «también trabaja», mejor peso histórico. Rutas `/musculos` + `/musculos/:slug`, entrada desde `/cuerpo`; dominio `countMuscles` + `useMuscleExplorer`; verificado en Pixel_10 (multi-segmento y slug inválido). Spec en `docs/superpowers/specs/2026-11-17-f155-2-explorador-musculos-design.md`.
- [x] **155.3 — Veredicto por ejercicio en el resumen de sesión**: subir / mantener / bajar / deload. Regla única en `domain/progression.ts`; plan congelado en `Workout.planSnapshot`; adaptador `useSessionVerdicts`; UI presentacional. Verificado con 12 tests de dominio + snapshot + lista y en Pixel_10: 4×8 @60 cumplido → «Subir» 62.5 kg · 5-8; sesión libre → «Sin plan registrado». Spec en `docs/superpowers/specs/2026-11-17-f155-3-veredicto-progresion-design.md`.
- [x] **155.4 — Desglose de discos inline por serie** + «te faltan X discos». Hoy solo existe como modal. Implementado con `PlateLine` bajo cada serie (barra de 20 kg, set estándar); el faltante se muestra en **kg** («faltan 1 kg»), no como número de discos: no hay inventario de discos. Verificado en Pixel_10: 61 kg → «faltan 1 kg», 60 kg → discos por lado, 20 kg → «Solo barra». Inventario de pares por tamaño = follow-up.
- [x] **155.5 — Heatmap anual** por tiempo o volumen, con umbrales por cuartiles. Implementado en `/calendario`: 53 semanas × 7 días, **minutos entrenados** (no volumen: peso corporal/cardio quedarían en 0), 4 niveles por cuartiles sobre los días activos y fallback nivel 2 con <4 días. Dominio `buildYearHeatmap` + `YearHeatmap` presentacional; verificado en Pixel_10 (371 celdas, selección con nivel, 0 pageerror). Spec en `docs/superpowers/specs/2026-11-18-f155-5-heatmap-anual-design.md`.
- [x] **155.6 — Inventario de discos (follow-up de 155.4)**: pares por medida en Ajustes → Discos. Sin inventario el faltante sigue en kg; con inventario dice **qué discos y cuántos faltan por lado** («faltan 2×20 kg por lado»). Dominio único `platesForWeight(..., inventory)` con búsqueda acotada (el greedy podía pedir 25+15 cuando 20+20 sí entra); `PlateLine` y el modal leen el inventario. Spec en `docs/superpowers/specs/2026-11-19-inventario-discos-design.md`.
- [x] **155.7 — Regresión después de corregir semilla/catálogo**: tras cerrar 153.10 y 157.4, volver a ejecutar las pruebas de cobertura planeada, explorador, progresión, discos y heatmap (`plannedCoverage`, `muscleExplorer`, `progression`, `plates`, `calendar` y sus pruebas de UI). Confirmar que las superficies siguen usando los helpers centrales y que los cambios de músculos no alteran superficies no relacionadas. Ejecutar `npm test -- tests/unit/domain/plannedCoverage.test.ts tests/unit/domain/muscleExplorer.test.ts tests/unit/domain/progression.test.ts tests/unit/domain/calculators/plates.test.ts tests/unit/domain/calendar.test.ts tests/unit/components/routines/routineCoverageSheet.test.tsx tests/unit/components/settings/platesSection.test.tsx tests/unit/components/workout/plateLine.test.tsx tests/unit/components/calendar/yearHeatmap.test.tsx`. **Hecho (2026-11-21)**: **9 archivos / 61 tests verdes**; build limpio y suite completa **279 / 2452 + 1 skipped** después de 157.4. Las superficies leen `musclesOf`/helpers centrales: no se tocó código de UI, solo datos del catálogo.

#### Criterio de aceptación

Las superficies que muestran atribución muscular (cobertura planeada y explorador) tienen test propio y no recalculan: leen `musclesOf`/helpers centrales. Progresión, discos y heatmap no muestran atribución muscular: solo corren su regresión.

---

### Fase 156 — Cierre y verificación — COMPLETADA

#### Tareas

- [x] **156.1 — Verificación en emulador** con al menos una ruta multi-segmento (`/ejercicios/:slug`, `/cuerpo`), criterio del repo: `root.children > 0`, body con texto, **0 `pageerror`**. Hecho el 2026-11-18 en Pixel_10 API 37 con el APK: `/cuerpo`, `/ejercicios/press-de-pecho-con-barra`, `/musculos/chest`, `/estadisticas` y `/calendario` con `root=1`, texto visible y 0 `pageerror`.
- [x] **156.2 — Rendimiento**: medir el render del mapa en un dispositivo real, no en dev. Hecho el 2026-11-19 en **RMX5085 (Android 16 / API 36, build release firmado)**: 5 corridas de `/mas` → `/cuerpo` dieron **331–435 ms, mediana 353 ms**, **0 longtasks**; las mismas 4 rutas con `root=1` y 0 `pageerror`. Referencia del emulador: mediana 217 ms. Para medir por CDP se habilitó `webContentsDebuggingEnabled` solo en ese build y se revirtió.
- [x] **156.3 — `CHANGELOG.md`** con lo entregado y **`PLAN.md`** con los checkboxes marcados. Hecho: entrada de cierre F156 en `[Unreleased] → Changed` y checkboxes 156.1/156.3 actualizados con la evidencia del emulador.
- [x] **156.4 — Nota de licencias** actualizada con lo efectivamente incorporado y **pantalla de licencias dentro de la app** (Ajustes → Acerca de): MIT de MuscleMap y Unlicense de Free Exercise DB, con el aviso de `legal/TERCEROS.md`. Hecho el 2026-11-18: `legal/TERCEROS.md` (MuscleMap MIT con su copyright, Free Exercise DB Unlicense, OpenGym AGPL **no** incorporado) y sección **«Acerca de»** al final de Ajustes con créditos, **texto MIT completo** desplegable y links a MuscleMap y a la Unlicense.
- [x] **156.5 — Revalidar el candidato de cierre en emulador/dispositivo**: candidato v8/seed 31 verificado el 2026-12-03: `npm run build` y `npm test` limpios (**282 archivos / 2472 passed + 1 skipped**); Pixel_10 smoke **12 rutas / 0 `pageerror`**. En RMX5085 (Android 16/API 36), release firmado instalado con `adb install -r`: smoke CDP de solo lectura **12 rutas / 0 `pageerror`**, mapa **18 slugs** (front 14/back 10), cobertura **/805**, Unlicense presente; DB observada con `seedVersion 31` y `1302 → { hip-flexors: 1 }`. Rendimiento `/mas` → `/cuerpo`: **299, 241, 262, 208, 280 ms**, mediana **262 ms**, peor **299 ms**, **0 longtasks**; 91 ms bajo la referencia de 353 ms, dato informativo sin gate. El smoke evitó `smoke_emulator.py` porque escribe preferencias y limpia SW/cache. `webContentsDebuggingEnabled` se habilitó solo para medir; luego se restauró, se generó el release normal sin el flag y se reinstaló con `adb install -r`. No se desinstaló ni se borraron datos.

#### Criterio de aceptación

Build + tests verdes, emulador sin pantalla negra, y ningún archivo AGPL en el repo.

---

### Fase 157 — Casos borde de la semilla muscular — COMPLETADA

**Objetivo**: cerrar las aristas que la semilla automática deja abiertas, sin frenar la migración. El usuario decidió explícitamente dejar estos puntos para una fase propia: «de momento lo vamos a dejar como pendiente, y lo haremos mas tarde si no hay problema» · «se verifica en una fase propia».

**Depende de**: 153.2 (informe de la semilla aprobado). **No bloquea** a 152 ni a 154: la cascada `muscleGroup → slugs` cubre estos casos mientras tanto.

**Origen**: `docs/muscle-seed-report-2026-11-16.md` §5 y §9.

#### Tareas

- [x] **157.1 — Los 8 ejercicios sin primario** (ids `1150, 1335, 1336, 1414, 1415, 1446, 1605, 1627`): **decisión del usuario (2026-11-22): no mapear `neck → trapezius`; conservar el fallback a `espalda` para los cinco ejercicios de fuerza y `{}`/fuera del cómputo para los tres de estiramiento/SMR (F157.6).** Motivo: trapecio superior puede contribuir a extensión/flexión lateral cervical con la clavícula fija, pero los ejercicios incluyen flexión cervical y reclutan SCM, escalenos, erectores y flexores profundos; una asignación uniforme inventaría precisión. Evidencia: Camargo & Neumann 2019 (PMC6849087) y Borisut et al. 2013 (PMC3818764); los ocho JSON canónicos de Free Exercise DB están en el commit `f00c92c7`. No se modificaron pesos ni catálogo. Pins por id en `tests/unit/data/muscleSeed.test.ts`: los cinco activos resuelven a `upper-back/lower-back` por grupo; `1150`, `1446` y `1627` devuelven `source: none`. Cobertura permanece **802/807**. Dirigidos **13/13**; suite **280 archivos / 2464 passed + 1 skipped**.
- [x] **157.2 — Multi-primario en los 464 compuestos**: auditoría en `docs/muscle-seed-edge-cases-2026-12-03.md`. El generador reproduce exactamente **464** candidatos (`mechanic=compound` y un primario tras `MAP`). Se revisó una fila por ID: **0 segundos primarios aprobados**, **0 cambios de datos**; los 464 quedaron aprobados, sin cambio, rechazados o diferidos con razón. 1152 conserva `quadriceps` (el canónico propone `hamstring`; falta EMG del Clean) y 1742 conserva `gluteal` (discrepancia con cuádriceps, sin evidencia independiente). No se infló ningún compuesto. `buildMuscleSeed.test.ts` fija los 464.
- [x] **157.3 — `obliques`**: criterio registrado en el mismo informe: rotación cargada o flexión lateral con oblicuo motor recibe `obliques:1`; un crunch sagital o combinado conserva `abs:1` y como máximo `obliques:0.4`. Se revisaron **19** overrides manuales con `obliques` (16 del lote 3 + 3 anteriores); **0 cambios de datos**. `manualMuscles.test.ts` fija los 16 directos, los tres casos de asistencia y un crunch sin override como frontera negativa.
- [x] **157.4 — Errores y contradicciones del dataset**: para cada caso, contrastar nombre, slug, `externalId`, grupo, instrucciones y músculos contra la fuente canónica; no forzar la semilla a coincidir con un grupo que también podría estar mal. Resolver y documentar con evidencia antes de editar:
  - `1104` («Cadera adducción con polea»): instrucciones de crunch; verificar y corregir instrucciones y grupo/músculo si corresponde.
  - `1767` («Muslo abductor»): instrucciones de crunch; verificar el patrón y conservar `gluteal` solo con evidencia.
  - `1573` («Remo, estacionario»): instrucciones de remo con polea para un remo ergómetro; sustituirlas por instrucciones del movimiento correcto.
  - `1742` (paso al cajón): reemplazar las instrucciones genéricas por instrucciones verificables; no cambiar el primario sin resolver la decisión #3.
  - `1403` («Curl lumbar»): resolver la contradicción entre el nombre y las instrucciones de curl de bíceps, además de revisar grupo y `abs`.
  - `1098` («Elevaciones de glúteo»): resolver la contradicción entre nombre, grupo `abdomen` y semilla `abs`; las instrucciones actuales son genéricas y no bastan como evidencia.
  - `Cargada` (id `1152`, externalId `Clean`): revisar el primario de cadena posterior y documentar la decisión; **decidido 2026-11-21: se mantiene `quadriceps`** (isquios biarticulares casi isométricos en el tirón; la cadena posterior va por #3).
  Después del visto bueno del usuario, corregir los campos necesarios, fijar cada corrección por id en pruebas, regenerar el catálogo runtime y subir versión de catálogo/semilla según la regla de ids ≥1000. Dejar un procedimiento breve para registrar futuras discrepancias sin inventar asignaciones. Ejecutar `npm test -- tests/unit/data/manualMuscles.test.ts tests/unit/data/muscleSeed.test.ts tests/unit/data/catalogRuntime.test.ts`. **Propuesta lista (2026-11-21)**: `docs/muscle-dataset-contradictions-2026-11-21.md` — los 7 casos contrastados contra free-exercise-db `f00c92c7`; **6 casos con cambio propuesto** (1104 instrucciones; 1767 instrucciones + bug de traducción «Aductor»; 1573 instrucciones; 1742 instrucciones; 1403 nombre + instrucciones + grupo `espalda` + `lower-back 1`; 1098 nombre + instrucciones) y **Cargada sin cambio** (se mantiene `quadriceps`, con la razón documentada). **Hecho (2026-11-21)**: aplicados los 6 casos con visto bueno — `1104`, `1767` (más el fix de traducción «Abductor de muslo»), `1573`, `1742`, `1403` (grupo `espalda`, `lower-back 1` y excepción en `KNOWN_GROUP_MISMATCHES`) y `1098` («Plancha en pico»); Cargada queda con `quadriceps`. Catálogo **v7**, `SEED_VERSION 30`, manuales **90**, pins en `manualMuscles`/`muscleSeed`/`catalogRuntime`. Build limpio; dirigidos 17/17; suite **279 / 2452 + 1 skipped**; assess **medium / under_budget**.
- [x] **157.5 — `abductors` → `gluteal`**: decisión registrada en el mismo informe: se mantiene **`gluteal`** porque el mapa de 18 músculos solo dibuja un glúteo y `gluteo:medio` ya es alias de ese slug; separar el glúteo medio exigiría un slug y geometría nuevos, fuera de esta fase. Los ocho IDs abreviados (`1300, 1309, 1310, 1412, 1437, 1719, 1767, 1812`) conservan la excepción documentada. `muscleSeed.test.ts` fija el mapa y que no aparece un noveno mismatch.
- [x] **157.6 — Procedimiento de reporte**: cualquier ejercicio ambiguo entra con nota, no con peso inventado. **Resuelto (2026-11-19)**: `isStretchExercise` reconoce nombres de estiramiento/SMR y el ID 1587. Los estiramientos no cuentan como entreno: `musclesOf` devuelve vacío y `musclesForWorkoutExercise` ignora snapshots históricos. Evidencia general: revisiones y consenso Delphi 2025 indican que el estiramiento no es una estrategia de masa con las duraciones del catálogo. **Corrección F153.8 (2026-11-22):** el dataset marca 1371 y 1720 como `stretching`, pero sus nombres no activan el patrón; se añadieron ambos a `STRETCH_IDS`. `catalogRuntime.test.ts` fija el recuento actual en **68/873 excluidos** y **800/805 de cobertura**.

- [x] **157.7 — Probar exclusión de ejercicios históricos**: añadir pruebas de `musclesForWorkoutExercise` con un snapshot antiguo que contenga músculos para el id `1587` y para un ejercicio reconocido por nombre como stretch/SMR. La función debe devolver `{}` incluso con snapshot; un ejercicio real como «Rodillo abdominal con barra» debe conservar su resolución. Comprobar también que estos ejercicios no suman a fatiga, explorador ni denominador de cobertura. **Absorbida por 152.7 (2026-11-21)**: los tres casos —snapshot, fallback y stretch histórico— viven en `tests/unit/data/exerciseMuscles.test.ts`; no se mantiene un archivo aparte.

#### Criterio de aceptación

- Ningún ejercicio del catálogo queda sin primario, o queda declarado como «sin datos» a propósito.
- Los multi-primario asignados tienen justificación anatómica escrita, no solo el nombre del ejercicio.
- El informe de la semilla queda actualizado con las decisiones tomadas.

#### Riesgos

- Si 157.2 se resuelve inflando primarios, el balance del mapa se aplana: todo compuesto pinta todo. El criterio tiene que ser «motor principal», no «músculo que participa».

---

## Fase 158 — Logros repetibles por ciclo — CERRADA (2026-12-07; verificada en RMX5085 físico)

> **Handoff completo**: `odd/tasks/logros-repetibles.md` (specs S1–S5, tareas T0–T7, log L1–L16, follow-ups). Spec: `docs/superpowers/specs/2026-12-06-logros-repetibles-por-ciclo-design.md`. Plan: `docs/superpowers/plans/2026-12-06-logros-repetibles.md`. Rama: `feat/logros-repetibles`.

**Objetivo**: que un set acotado de logros de constancia se pueda ganar más de una vez, una vez por ciclo/período, con claims durables y progreso del ciclo actual; sin perder desbloqueos, contadores ni chapas existentes, y con un contrato portable a un futuro backend.

**Decisiones cerradas**
- El estado es un registro de **claims** con clave natural determinista (`achievementId:cycleKey`); un ciclo no se cobra dos veces.
- El claim es **durable**: borrar/editar la actividad de origen no lo revoca. Reset de fábrica lo limpia; replace-import restaura el estado del backup y merge-import une por clave natural.
- Los usuarios existentes reciben claims legacy que preservan `max(1, ×N)` y sus variantes; los ciclos nuevos cuentan desde la activación (sin premios retroactivos).
- Piloto: `volumen-semanal`, `diez-mil-dia`, `doscientos-mil-mes`, `consistencia-4s`, `nutricion-semana`.
- Fuera de alcance: `guias-completas` (sin señal de completado), `racha-4` (umbral dependiente del plan activo) y `entreno-5-dias` (premia días consecutivos); niveles/prestige quedan para otra fase.
- `SYNC_TABLES` solo instala hooks locales de `uid`/`updatedAt`: **no** implementa sync remoto. La tabla `achievementClaims` queda fuera a propósito (`backfillUidV7` v21 itera esa lista y la tabla nace en v22).

**Tareas y commits**
| ID | Entrega | Commit |
|---|---|---|
| T0 | Spec revisada + builder-check + plan bite-sized | `1a62bbd0` |
| T1 | Dominio puro de claims: políticas, claves de ciclo/racha, progreso | `5660882d` |
| T2 | Dexie v22 `achievementClaims` (`&claimKey`) + `claimIfAbsent` idempotente + backup | `bb3e3368` |
| T3 | Bootstrap legacy + activación (preserva `legacy:1..N`, `once`, clamps) | `963cda49` |
| T4 | Backup replace/merge + rebuild legacy; merge une por `claimKey` sin colisiones de id/uid | `467c3a38` |
| T5 | Claims como único read model; evaluación por `claimIfAbsent`; −453 líneas netas | `0d0760e3` |
| T6 | Ciclo actual y intervalo de repetición en galería y detalle | `c65db29f` |
| T7 | E2E de claims durables + cierre de fase | `2a8c8df6` |

**Verificación**
- Suite **295 archivos / 2.561 passed + 1 skipped**; `npm run build` exit 0.
- E2E `test_f158_claims.py` **ALL OK**: la sesión completada registra `once`; borrar la sesión conserva los claims sin modal ni meta legacy; recargar no duplica; dos días elegibles suman ×2 y `/logros` lo muestra. Se eliminó `test_f112_reconcile.py` (asumía re-bloqueo) y se reparó `test_f98_delete.py`.
- **Dispositivo físico RMX5085 (Android 16/API 36), datos reales**: 16 logros legacy → 16 claims preservando ×N, activación `2026-12-07`, sin flood de modales; `/logros` con las 5 barras de ciclo y el intervalo en el detalle; rutas multi-segmento sin pantalla negra; 0 `pageerror`. Release restaurado sin debugging WebView.
- Review nativo bloqueado por Gentle AI **#6368** (5.1.0): se usó verificación independiente (`gentle-ai-verify`), que encontró 1 blocker en T5 (delta de chapas con counts viejo) corregido y rechequeado.

**Follow-ups abiertos (pulido opcional, sin hueco visible)**
- Ninguno: `T1.f1`, `T1.f3`–`f10` y `T3.f1` se cerraron el 2026-12-07 (recorte de runs pre-activación, última escritura por día, múltiplo exacto en 0, casos borde y `MetaRepository` en `data/repositories/types.ts`).

---

## Rediseño de chapas-medalla — 2026-12-07

**Estado:** implementado, verificado y commiteado en `9b799c35`. Assess nativo: **medium / under_budget** (sin review due).

### Hecho
- **Sistema de tres ejes**: forma = dificultad (rectángulo vertical → pentágono → hexágono → octágono → círculo), metal = tier (hierro, bronce, plata, oro, platino con paleta estilo League) y emblema sólido = logro. Cinta de tela + tope superior comunes a todas.
- **Dominio**: `AchievementTier` suma `iron`; los hitos de primera vez (`primer-paso`, `inaugural`, `primer-reto`, `primera-marca`, `primera-cardio`, `primeros-pasos`, `nutricion-primera`, `cuerpo-primer-peso`) pasan a hierro.
- **Arte**: `medalPalette.ts` (metales, formas, cintas por variante), `medalEmblems.ts` (25 siluetas sólidas) y `MedalSvg.tsx` (placa, bisel, cuenca, rayos, grano, tope, cinta y emblema). `AchievementMedal.tsx` reescrito a 72/88/112 px y sin ×N (el nivel se lee en el color).
- **Variantes F95.1**: re-tiñen la franja de la cinta, no el metal.
- **Tests**: contrato nuevo en `achievementMedal.test.ts`; `achievementTile` y `achievements.test` actualizados; e2e `test_f93_16_chapas.py` con entreno e idioma es sembrados. Build limpio; suite **295 archivos / 2.574 passed + 1 skipped**; e2e f93 **ALL OK**.

### Pendiente
- ~~`test_f95.py` rojo~~ **resuelto (2026-12-11, T5 de `odd/tasks/saneamiento-plan.md`)**: eran expectativas viejas (idioma, `primer-reto`, tarjeta detrás de «Compartir como imagen», variantes sobre claims, `pr-10kg` sin barra); **ALL OK**.
- ~~i18n del nombre del metal en el `aria-label`~~ **resuelto (2026-12-11, T6)**: sale de `achievements.tier.*`; se agregó la clave `iron` que faltaba.
- Forma independiente del metal: hoy se deriva del tier. Si se quiere un oro-rectángulo (dificultad ≠ nivel), hace falta un campo de dificultad en el dominio.
- Repaso visual en emulador: el cambio es sólo UI; el e2e web y las capturas de `/logros` y `/perfil` cubren el render.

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

### Conflictos / decisiones abiertas

Movidas a **F148** («Decisiones abiertas C1–C14») el 2026-12-11: siguen abiertas y se cierran en 148.2.

### Fuera de alcance

Fotos de progreso, feed social, Watch/Wear OS, tiempo real, CRDT, cuenta obligatoria y billing.

---

## Fase 146 — Movida al repo web (2026-11-14) — CERRADA (2026-12-11)

Las calculadoras en la web no son de este dominio. La fase vive en `WebGymLab/PLAN.md` → **Phase 9** (no «T18»): copia de las funciones puras, `calculators.vectors.json` y `scripts/check-calculators.mjs`.

**Hecho del lado web** (commit `3a5e38f`): 63 vectores escritos en la web (`src/data/calculators.vectors.json`) y el check enganchado a `npm run verify`. WebGymLab **no tiene CI** (no hay `.github/workflows`), así que el check corre en el `verify` local. Como los vectores se escribieron en la web —la app no tiene `calculators.vectors.json`— es una regresión de la web, **no** una paridad app ↔ web. Este repo solo mantiene puras las fórmulas de `src/domain/calculators/`.

**Cerrado (2026-12-11)**: el bug de la app que registró WebGymLab (`navy.ts` convertía cm a pulgadas antes de aplicar las constantes métricas) se corrigió en **T7** de `odd/tasks/saneamiento-plan.md`, con tests de referencia. La app ya coincide con la copia web.

---

## Repetición de logros — rediseño (pasos 1–3) — CERRADA (2026-12-11)

**Objetivo aprobado:** la mayoría de los logros se pueden ganar más de una vez. Reparto final: **24 repetibles y 12 de una sola vez**. La chapa no muestra número; el `×N` vive en el detalle/modal.

### Mapa aprobado

**Por período (8)** — se logra dentro de un día/semana/mes:
`diez-mil-dia` (día, 10k pasos), `volumen-semanal` (semana, 10k kg), `doscientos-mil-mes` (mes, 200k pasos), `nutricion-semana` (semana, 7 días de comidas), `cincuenta-mil-semana` (semana, 50k pasos), `nutricion-proteina` (día, 150 g), `maraton` (día, 42k pasos), `entreno-90min` (día, sesión ≥90 min).

**Por bloque/racha (6)** — cada bloque completo acredita:
`consistencia-4s` (4 semanas), `racha-4` (4 semanas cumplidas), `racha-7-dias` (7 días con 10k), `racha-30-dias` (30 días con 10k), `entreno-5-dias` (5 días seguidos), `entreno-12-semanas` (12 semanas).

**Por acumulación (9)** — cada N total:
`sesiones-50` (cada 50), `sesiones-500` (cada 500), `primer-ano` (cada 365 días), `millon-total` (cada 1M de pasos), `pasos-50km` (cada 50 km), `cardio-60min` (cada 60 min), `cuerpo-30-pesos` (cada 30 registros), `cuerpo-10-fotos` (cada 10), `nutricion-30-dias` (cada 30 días con comidas).

**Por evento (1)**:
`pr-10kg` — cada vez que un ejercicio sube 10 kg sobre su hito anterior. Clave por ejercicio e hito (`pr-10kg:exercise:<id>:<kg>`). **Sin barra de progreso**; `×N` en el detalle. Base: el récord actual al activar (sin retroactividad, para no inundar el modal).

**Una sola vez (12)**: las 8 de primera vez (`primer-paso`, `inaugural`, `primer-reto`, `primera-marca`, `primera-cardio`, `nutricion-primera`, `cuerpo-primer-peso`, `primeros-pasos`), `guias-completas` (catálogo finito), `racha-8`, `racha-16` (récords absolutos) y `ejercicios-100` (catálogo finito).

### Decisiones cerradas
- La base de las políticas acumulativas se captura **al activar** (`meta.achievementCumulativeBase`): no se premia el historial previo y se evita una cascada de reclamos.
- La base se rellena por política nueva sin pisar las existentes.
- `primer-ano` usa `daysSinceFirstWorkoutTotal` (días sin tope); la barra sigue capada a 365.
- `pr-10kg` es evento (sin barra) y arranca desde el récord actual.
- Sin número en la chapa; `×N` visible en el detalle (`data-times-earned`).

### Hecho (paso 1 · acumulación)
- Motor `cumulative` en `achievementClaims.ts` (`{ measure, step }`, claims `id:total:N`, `cumulativeBaseFromStats`, progreso al próximo múltiplo con `unit: 'total'`).
- Las 9 políticas de acumulación cargadas y con tests (base, múltiplos, progreso, snapshot de base).
- `meta.achievementCumulativeBase` leída/escrita por el hook; medidas nuevas `daysSinceFirstWorkoutTotal` y `readMeasure`.
- i18n `achievements.cycle.total` («Acumulado»/«Cumulative») y `achievements.detail.repeatCumulative`.
- Contrato e2e: `data-times-earned` en el detalle y `data-open-achievement` en la tarjeta.
- Verificación: build limpio; suite **295 archivos / 2.580 passed + 1 skipped**; e2e `test_f158_claims.py` **ALL OK**; assess committed-only **medium / under_budget**. Commit `80cc1725`.

### Hecho (pasos 2–3, copy y e2e · 2026-12-11)
- **Paso 2 · período y bloque**: T9a `c4041162` (`maraton`, `cincuenta-mil-semana`, `racha-7-dias`, `racha-30-dias`), T9b `4ccb37af` (`nutricion-proteina`), T9c `3ca5b377` (`entreno-90min`, `entreno-5-dias`, `entreno-12-semanas`, `racha-4` con umbral fijo de 3+ sesiones por semana). Activación propia por política (`meta.achievementPolicyActivation`) para no re-pagar días ya ganados como `:once`; la barra de las acumulativas pasa a usar la base persistida.
- **Paso 3 · evento PR**: `178ca89b` — `pr-10kg:exercise:<id>:<kg>` por ejercicio e hito, base en `meta.achievementPrBase` (récord al activar), solo series con peso > 0 (asistidos/unilaterales no son detectables en el modelo), sin barra.
- **Copy de repetición**: `20915626` — los 24 repetibles dicen «Cada…»/«Every…»; regla fijada por `tests/unit/domain/achievementRepeatCopy.test.ts`.
- **e2e de acumulación real**: `431bd0b9` — `tests/e2e/test_t11_acumulacion.py` (base persistida 49, `sesiones-50:total:1`, modal, ×1 y recarga idempotente).
- **Verificación final**: suite **296 archivos / 2.639 passed + 1 skipped**; build limpio; e2e `test_f95`, `test_f93_16_chapas`, `test_f158_claims` y `test_t11_acumulacion` **ALL OK**; assess committed-only **medium / under_budget** en cada commit (sin review due).
- **Detalle**: `odd/tasks/logros-repetibles.md` (T8–T11, L19–L24) y `odd/tasks/saneamiento-plan.md`.

---

## Play Store — revisión de políticas — CÓDIGO CERRADO (2026-10-21; archivada 2026-12-11)

Las respuestas de Data safety y Health apps están listas en `docs/PLAY-STORE-DATA-SAFETY.md`; el detalle por tarea vive en `../odd/tasks/play-store-revision.md`. Cargarlas es **acción del owner** (ver «Acciones del owner») y se sigue en **F130**; el titular de la política, en **F126**. Los términos no son requisito de Play.

---

## Ítems resueltos de fases abiertas (archivados 2026-12-11)

Las fases siguen en `PLAN.md`; acá queda el detalle y la evidencia de lo ya cerrado.

### Fase 124 — red del build release (PostHog)
- [x] **Verificar la red del build release** — *reformulada 2026-11-03*: `chrome://inspect` **no aplica** (la build release no es inspeccionable por CDP, comprobado en la validación física). En el APK release instalado: activar el toggle de telemetría → **Ajustes → Datos → Backup → Exportar** (emite `data_exported`) → el evento debe aparecer en **PostHog EU (proyecto 316300)**. Apagar el toggle, repetir el gesto → sin eventos nuevos (`telemetry.ts` ya expone `close()` para Sentry). **Hecho (2026-12-06)**: RMX5085 (Android 16/API 36), release firmado instalado con `adb install -r`; la telemetría ya estaba **ON** en el teléfono. Con el toggle ON, Exportar produjo **`data_exported` en PostHog EU proyecto 316300** (`2026-12-06T13:06:56Z`, `distinct_id` pseudónimo `01a1a2b0-…` UUID v7, `api_host eu.i.posthog.com`). Con el toggle **OFF**, el export terminó OK y el proyecto **no recibió ningún evento** desde `13:07:59Z`. El flag se restauró a **ON** (estado previo del dispositivo). Nota de método: el selector de compartir de este OEM rechaza al descartarse con BACK, así que el export se completó eligiendo **Quick Share** como destino y saliendo sin enviar el archivo; la inspección del DOM usó un release temporal con `webContentsDebuggingEnabled` (revertido y reinstalado el release limpio). **Pendiente de la fase**: el transporte de Sentry sigue sin verificarse aquí (requiere su dashboard; el guion de la spec lo trata aparte).

### Fase 145 — 145.1
- [x] **145.1 — Verificar la instalación existente**: `opencode plugin list` debe mostrar `ponytail 5.3.3`, y las seis skills (`ponytail`, `-review`, `-audit`, `-debt`, `-gain`, `-help`) deben cargar. Registrar el comando y el resultado; si ya están disponibles, cerrar la tarea sin reinstalar ni actualizar versiones. **Hecho (2026-12-05)**: `opencode plugin list` → `ponytail 5.3.3 @dietrichgebert/ponytail`; el modo ponytail está activo en la sesión. Sin reinstalar.

### Fase 148 — 148.1
- [x] **148.1 — Auditoría de las 29 tablas**: hecha (2026-11-14) sobre las 29 tablas que tenía el esquema entonces; **F158 agregó la 30.ª (`achievementClaims`, fuera de `SYNC_TABLES`)**, que no está cubierta por esa auditoría. Toda fila admite uid v7, las FKs sobreviven al upgrade pero no a un merge, y hay 3 mecanismos de huérfanos + 3 de duplicados. Detalle en `../odd/tasks/fase-148-0-auditoria-tablas.md`.

---

## Fase 145 — Convivencia con ponytail — DESCARTADA, NO SE LLEVÓ A CABO (2026-12-15)

> **Nota**: esta fase **no se completó**: se archiva aquí solo como registro. Decisión del usuario (2026-12-15): «olvidate de ponytail, ya no es necesario, todo lo que tenga que ver con ponytail, descartalo, y documentalo que se pretendia hacer y que se ha descartado, para asi tenerlo en los registros».

**Qué se pretendía**: usar la skill/plugin `ponytail` (`@dietrichgebert/ponytail`, opencode) junto al flujo del proyecto, fijando un contrato de precedencia — ponytail gobierna cómo se escribe el cambio (mínimo cambio necesario), ODD el alcance (`S#`) y la política test-first, RDD la aprobación (`/ponytail-review` y `/ponytail-audit` solo como consejo) — y verificarlo en una tarea real.

**Qué llegó a hacerse antes de descartarla**:
- 145.1 — instalación global verificada (`ponytail 5.3.3` con sus seis skills, 2026-11-13 / 2026-12-05).
- 145.2 — el contrato se escribió en `AGENTS.md` (`8550ba44`, 2026-12-15) y **se retiró** el mismo día con el descarte.

**Qué no se hizo**: 145.3 (verificación en una tarea real con las dos reglas activas). El análisis de compatibilidad (~90 %, con dos roces: doble autoridad de review y volumen de tests) queda en `../odd/tasks/fase-145-convivencia-ponytail.md`.

**Fuera del repo, sin tocar**: el plugin sigue instalado globalmente en opencode (`~/.config/opencode/opencode.json`); desinstalarlo es una acción del usuario.

<details><summary>Texto de la fase tal como estaba en PLAN.md</summary>

## Fase 145 — Convivencia con ponytail — EN CURSO (145.1 hecha, 2026-12-05)

**Objetivo**: fijar el contrato de precedencia entre ponytail (cómo se escribe), ODD (alcance, specs y tests) y RDD (aprobación), y verificarlo en una tarea real.

**Origen (verbatim)**: «ver la compatibilidad en el flujo de la skill ponytail en el proyecto»

**Trabajo previo ya hecho**: `ponytail 5.3.3` instalado global (`opencode plugin add @dietrichgebert/ponytail`) con sus seis skills. Análisis de compatibilidad: ~90%. El único roce estructural es la doble autoridad de review — `/ponytail-review` nunca reemplaza `gentle-ai review`.

**Doc**: `../odd/tasks/fase-145-convivencia-ponytail.md`

### Tareas

- [x] **145.1 — Verificar la instalación existente** — hecho 2026-12-05; evidencia en `COMPLETED.md`.
- [x] **145.2 — Escribir el contrato de precedencia** — hecho 2026-12-15: sección «Ponytail, ODD y RDD — quién decide qué» en `AGENTS.md`. en el `AGENTS.md` del proyecto: ponytail gobierna la autoría, ODD el alcance/los `S#`/la política test-first, RDD la aprobación. `/ponytail-review` y `/ponytail-audit` son consejo, nunca reemplazo de `gentle-ai review`.
- [ ] **145.3 — Verificación en una tarea real** (tiene que correr en **opencode**, donde ponytail está activo; en la sesión de Pi no se carga): ejecutar un cambio chico con las dos reglas activas y registrar si ponytail recortó un `S#`, si salteó el RED de ODD o si generó ruido.

</details>

## Notas

- **Tests**: 458 (42 archivos) + E2E 48/45 (10 scripts)
- **Build**: `tsc` limpio, `vite build` limpio, lint warnings preexistentes
- **Commits recientes**: `4a9c4c6` (auditoría), `20b7914` (F35-F46), `31c90d7` (F91-F92), `3f625df` (i18n), `31c90d7` (codebase graph)
- **Última auditoría**: 2026-09-09 — el catálogo, dominio, utils y hooks están en excelente estado

---

*Este archivo es un registro de referencia. Las fases activas, pendientes y por revisar están en `PLAN.md`.*
