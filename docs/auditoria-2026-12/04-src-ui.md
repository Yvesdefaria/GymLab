# Auditoría 2026-12 — `src` UI: componentes, páginas, hooks, i18n y resto (T5)

> Auditoría **solo lectura** (S5): no se modificó, movió ni borró código; este documento es el único cambio. Inventario y análisis de la capa UI de `gymlab-app/src`. Referencias: `gymlab-app/PLAN.md` › «Arquitectura de carpetas», «Capas», «Site map», «Design system»; `gymlab-app/AGENTS.md`; cruces con `docs/auditoria-2026-12/03-src-datos-dominio.md` (§3/§4).
>
> **Specs cubiertas:** **S2** (inventario archivo a archivo), **S3** (posibles errores y archivos fuera de lugar), **S5** (solo lectura y documentado), **S9** (duplicados / módulos con el mismo propósito + propuesta de unificación, sin ejecutar).

## Alcance y método

- **Incluido:** `src/components/**` (288), `src/pages/**` (48), `src/hooks/**` (100), `src/i18n/**` (40), `src/App.tsx`, `src/main.tsx` y `src/index.css`. Total **479 archivos / 51 666 líneas** (478 `.ts/.tsx` + 1 CSS). `src/styles/**` y `src/assets/**` **no existen**: todo el CSS vive en `src/index.css` (985 L) y las fuentes/imágenes están en `public/` (fuera de alcance, T3).
- **Excluido:** capas no-UI ya auditadas en T4 (`src/data`, `src/domain`, `src/lib`, `src/worker`, `src/config`, `src/store`, `src/app`); sus hallazgos se referencian, no se repiten.
- **Método:** análisis estático (parser propio de imports/exports/resolución de alias `@/` sobre el árbol real, grafos de importadores y alcanzabilidad desde `src/main.tsx`, escaneo de claves i18n contra los bundles `es`/`en` generados en el directorio temporal del OS, reglas estáticas de a11y y de limpieza de efectos). No se ejecutó `tsc`/`npm test`/`npm run build` (auditoría de solo lectura, sin escribir caches del repo).
- **Criterio «Test»:** `sí` = algún test de `gymlab-app/tests` importa el módulo directamente (alias o ruta relativa); `no` = solo se ejerce de forma transitiva o no tiene test directo.
- **Criterio «Ruta / página que sirve»:** en páginas es la ruta real del router (`src/app/router.tsx`); en componentes/hooks es la página(s) que los consumen transitivamente (colapsando `*Route` + `*Page`), `shell (global)` si cuelgan de `AppShell`/`App`/`main`, o `—` si es una utilidad sin consumidor de página.
- **Criterio «Estado»:** `ok` · `dead` (sin importadores y no ruteado) · `duplicado` · `fuera de lugar` · `sospechoso` (incluye violación de capa, tamaño/lógica mezclada, casts masivos o deuda concreta). Los `⚠` en «Importa de» señalan import desde `data` en componentes/páginas (`⚠data`) o `db` (`⚠data/db`).

| Capa / carpeta | Archivos | Líneas | Con test directo |
|---|---:|---:|---:|
| `src/components/**` | 288 | 26 180 | 89/288 (31 %) |
| `src/pages/**` | 48 | 7 072 | 6/48 (12 %) |
| `src/hooks/**` | 100 | 5 810 | 25/100 (25 %) |
| `src/i18n/**` | 40 | 11 544 | 14/40 (35 %) |
| `src/App.tsx`, `src/main.tsx`, `src/index.css` | 3 | 1 060 | 1/3 |
| **Total alcance** | **479** | **51 666** | **135/479 (28 %)** |

**Señales globales:** 0 archivos UI muertos: los 479 son alcanzables desde `src/main.tsx` y las 48 páginas están ruteadas (43 por `lazy` en el router + 5 páginas internas detrás de `*Route`). 0 `<img>` sin `alt`; 0 `TODO/FIXME/HACK` reales; 0 `console.*` en UI; solo 1 `dangerouslySetInnerHTML` (`components/achievements/MedalSvg.tsx:215`, SVG interno) y 1 `window.alert` (`hooks/useActiveSession.ts:245`, con clave i18n). Puntos débiles: 10 componentes/páginas importan `@/data` en runtime, 201 claves i18n definidas pero sin uso, 53 `as any`/`as never` (mayoría en `t()`), 11 archivos no-i18n >300 L, 1 clave i18n usada que no existe, 13 sheets/modales con shell duplicado.

### Frontera con T4 (no-UI) y cruces

- No se detectaron componentes con queries Dexie (`db`) directas: las `useLiveQuery` viven en `hooks/` (permitido por PLAN › «Capas»). Sí hay **imports directos a `@/data/*` (orquestación)** desde componentes/páginas (U06), que el baseline `scripts/architecture-baseline.json` no mide porque solo cuenta `db`/repositorios (`uiDb=0`, `uiRepoBypass=0`).
- Duplicados/fuera de lugar ya señalados en T4 con impacto UI: `src/i18n/catalog/routinesEn.ts:2-3` importa `data/seed/routines` (i18n → data); `src/domain/theme.ts`, `src/domain/chartTokens.ts` y las etiquetas ES/EN de `domain/catalog.ts` son presentación; `FOOD_SEED`/`SUPPLEMENT_SEED` viven en `domain/` y los hooks UI (`useFoods.ts:5`, `useSupplements.ts:3-13`) los consumen. Se mantienen las propuestas de T4 sin duplicarlas.

## 1. Inventario archivo a archivo

Leyenda de Estado: ver «Criterio Estado» arriba. `Importa de` enumera capas internas (`ui`, `hooks`, `store`, `i18n`, `lib`, `domain`, `data`, `app`, `pages`, `config`, `worker`) y solo paquetes externos relevantes para la arquitectura (`Capacitor`, `Dexie`/`Dexie-hooks`, `Sentry`, `PostHog`, `Recharts`, `router`, `React`, `i18next`, `react-i18next`, `lucide`, `zustand`, `animejs`, `virtual`). Para componentes/páginas, `⚠data` marca import de capa data (violación de capa; ver U06).

### 1.1 Entrada, shell raíz y estilos (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/App.tsx` | Componente raíz: providers, enrutador y hooks globales de UI. | shell (global) | app, hooks | sí | ok |
| `src/main.tsx` | Punto de entrada: monta la app React en el DOM con StrictMode. | — | ui, lib | no | ok |
| `src/index.css` | Estilos globales: fuentes self-hosted, tokens/paletas por tema, utilidades (scrollbar oculto, drag-scroll) y animaciones base. | shell (global) | — | no | ok |

**Notas de shell:** `AppShell.tsx` monta skip-link accesible (`#contenido`), `TabBar`, onboarding lazy, `TourHost`/`SectionTipHost`, `AchievementsHost` diferido y `DataHosts` (`useNotificationScheduling`, `useHealthSyncHost`, `useWidgetSyncHost`, `useLiveStepsLanguage`) dentro de `AchievementsDataProvider`; `App.tsx` añade `useGlobalDragScroll` y `usePhotoRestore` dentro de `Providers`; `main.tsx` registra manejo de `vite:preloadError` (una recarga), service worker solo web y `AppErrorBoundary` global.

### 1.2 `src/pages/**` — 48 archivos

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/pages/AchievementsPage.tsx` | Logros extendidos (F132.4): vitrina de dos columnas con filtros por estado. | /logros | ui, hooks, domain | no | ok |
| `src/pages/AchievementsRoute.tsx` | Galería de logros: consume la capa única de datos (progreso y meta ya compartidos con el host global) para no repetir el scan de series… | /logros | pages, hooks, domain | no | ok |
| `src/pages/AguaPage.tsx` | Página «Agua diaria» (/calculadoras/agua): hidratación recomendada según peso y ejercicio. | /calculadoras/agua | ui, lib, domain | no | ok |
| `src/pages/AjustesPage.tsx` | Página /ajustes (Nocturno Minimal, §10.6 «grupos hairline»): apariencia, sesión, series, notificaciones, general, datos, ayuda, sistema… | /ajustes | ui | no | ok |
| `src/pages/CalculadorasPage.tsx` | Página hub «Calculadoras» (/calculadoras): búsqueda, recientes y grilla de tiles hairline. | /calculadoras | ui, hooks | no | ok |
| `src/pages/CalendarioPage.tsx` | Página «Calendario» (/calendario): mes circular Nocturno + resumen de la semana. | /calendario | ui, hooks, i18n, lib, domain | no | ok |
| `src/pages/CaloriasPage.tsx` | Página «Calorías y macros»: TDEE, rangos y macros con el patrón result hero. | /calculadoras/calorias | ui, hooks, lib, domain | no | ok |
| `src/pages/ConversorPage.tsx` | Página «Conversor lb ↔ kg» (/calculadoras/conversor): modo, cantidad y resultado héroe. | /calculadoras/conversor | ui, lib, domain | no | ok |
| `src/pages/CuerpoPage.tsx` | Página /cuerpo (F132.5): mapa muscular como héroe, selector frente/espalda, detalle del músculo en hairline y filas hacia peso y fotos. | /cuerpo | ui, hooks, domain, ⚠data | no | sospechoso: UI→data directo (exerciseMuscles) |
| `src/pages/EjercicioDetailPage.tsx` | Página ficha de ejercicio: media, stat row de marca, evolución 1RM, técnica, músculos y nota. | /ejercicios/:slug | ui, hooks, i18n, lib, domain, ⚠data | no | sospechoso: UI→data directo (exerciseMuscles) |
| `src/pages/EjerciciosPage.tsx` | Página catálogo «Ejercicios»: lista virtualizada alfabética, índice de letra y rail A–Z. | /ejercicios | ui, hooks, store, i18n, lib, domain | no | sospechoso: 476 L; virtualización+filtros+sticky+alta |
| `src/pages/EntrenamientoPage.tsx` | Página de sesión activa (/entrenamiento/active): composición B2; la lógica vive en useActiveSession. | /entrenamiento/active | ui, hooks, domain | no | ok |
| `src/pages/EntrenarPage.tsx` | Página home «Entrenar» (/): héroe editorial, semana, progreso y contexto del plan. | / | ui, hooks, store, i18n, lib, domain | no | sospechoso: 424 L; muchos agregados/useMemo en la página |
| `src/pages/EstadisticasPage.tsx` | Página /estadisticas: panel de rendimiento (entrenos) y composición corporal. | /estadisticas | ui, hooks, domain | no | ok |
| `src/pages/GrasaCorporalPage.tsx` | Página /calculadoras/grasa: % de grasa con picómetro (Jackson-Pollock + Siri), registro diario y gráficas. | /calculadoras/grasa | ui, hooks, i18n, domain | no | ok |
| `src/pages/GuiaDetailPage.tsx` | Página /guias/:slug: artículo editorial con ideas clave numeradas y secciones hairline. | /guias/:slug | ui, hooks, i18n, lib, domain | no | ok |
| `src/pages/GuiasPage.tsx` | Página /guias: índice editorial con una guía destacada y el resto numerado. | /guias | ui, hooks, i18n, domain | no | ok |
| `src/pages/ImcPage.tsx` | Página /calculadoras/imc: IMC (OMS) con result hero, escala de categorías y desglose. | /calculadoras/imc | ui, hooks, lib, domain | no | ok |
| `src/pages/MasPage.tsx` | Página /mas: hub «Más» con bloque de cuenta y un índice agrupado por dominio. | /mas | ui, hooks, i18n, lib, domain | sí | ok |
| `src/pages/MedidasCorporalesPage.tsx` | Página /cuerpo/medidas (vía /calculadoras): registro de medidas por zona con upsert diario. | /calculadoras/medidas | ui, hooks, i18n, domain | no | ok |
| `src/pages/MusculoDetailPage.tsx` | Detalle del explorador (F155.2): ejercicios donde el músculo es objetivo principal y donde solo trabaja de asistencia, con el mejor pes… | /musculos/:slug | ui, hooks, i18n, domain | sí | ok |
| `src/pages/MusculosPage.tsx` | Explorador de músculos (F155.2): los 18 slugs con cuántos ejercicios los tienen como objetivo principal y cuántos solo los trabajan. | /musculos | ui, hooks, domain | sí | ok |
| `src/pages/NavyPage.tsx` | Página /calculadoras/navy: calculadora Navy (sin picómetro) con shell y disclaimer. | /calculadoras/navy | ui | no | ok |
| `src/pages/NutritionPage.tsx` | Página /nutricion (F132.6): héroe de kcal, macros, tabs por comida y lista hairline. | /nutricion | ui, hooks, lib, domain | no | ok |
| `src/pages/NutritionRoute.tsx` | Ruta /nutricion: gate de datos + NutritionPage. | /nutricion | pages, hooks, domain | no | ok |
| `src/pages/ObjetivosPage.tsx` | Objetivos (/objetivos): héroe «próximo hito», una fila por objetivo del store y alta/edición en bottom sheet (F132.4). | /objetivos | ui, hooks, store, i18n, domain | no | ok |
| `src/pages/OneRepMaxPage.tsx` | Página /calculadoras/1rm: estimación de 1RM (Brzycki/Epley) y comparación con el PR. | /calculadoras/1rm | ui, hooks, lib, domain | no | ok |
| `src/pages/PaperDetailPage.tsx` | Página /papers/:slug: resumen de evidencia, puntos clave y enlace a la fuente oficial. | /papers/:slug | ui, hooks, i18n, domain | no | ok |
| `src/pages/PapersPage.tsx` | Página /papers: biblioteca de evidencia con filtros por tema y filas hairline. | /papers | ui, hooks, i18n, domain | no | ok |
| `src/pages/PerfilHistorialPage.tsx` | Subpágina /perfil/historial: marcas completas, timeline por mes paginado y el comparador de sesiones al final con su interna intacta. | /perfil/historial | ui, hooks, i18n, domain | sí | ok |
| `src/pages/PerfilPage.tsx` | Página /perfil: identidad, héroe de racha, secciones hairline y empty state. | /perfil | ui, hooks, i18n, lib, domain | sí | ok |
| `src/pages/PesoCorporalPage.tsx` | Página /peso-corporal (F132.5): héroe del último registro del rango, registro inline, evolución de 110 px y historial hairline. | /peso-corporal | ui, hooks, domain | no | ok |
| `src/pages/PlanificadorPage.tsx` | Página /rutinas/planificador: wizard (nivel → objetivo → días/duración/equipo) que genera y guarda una rutina. | /rutinas/planificador | ui, hooks, store, i18n, domain, ⚠data | no | sospechoso: UI→data directo; 358 L |
| `src/pages/PrivacidadPage.tsx` | Página /privacidad: Política de Privacidad en formato artículo (TOC + prosa). | /privacidad | ui, domain, config | no | ok |
| `src/pages/ProgressPhotosComparePage.tsx` | Comparador de fotos: fechas A/B y ángulo/modo con delta de peso y comparación lado a lado. | /progreso-fotos/comparar | ui, hooks, lib, domain | no | ok |
| `src/pages/ProgressPhotosCompareRoute.tsx` | Ruta /progreso-fotos/comparar: monta ProgressPhotosComparePage. | /progreso-fotos/comparar | pages, hooks | no | ok |
| `src/pages/ProgressPhotosPage.tsx` | Fotos de progreso (F132.5): última sesión como héroe, captura en tres slots, timeline hairline y sheet por fecha. | /progreso-fotos | ui, lib, domain | no | ok |
| `src/pages/ProgressPhotosRoute.tsx` | Ruta /progreso-fotos: monta ProgressPhotosPage. | /progreso-fotos | pages, hooks, lib | no | ok |
| `src/pages/RutinaBuilderPage.tsx` | Página /rutinas/nueva y /rutinas/:slug/editar: editor de rutinas propias (borrador en memoria). | /rutinas/nueva, /rutinas/:slug/editar | ui, hooks, domain | sí | sospechoso: 325 L; patch: any (L28,L70) |
| `src/pages/RutinaDetailPage.tsx` | Página /rutinas/:slug: detalle editorial de una rutina. | /rutinas/:slug | ui, hooks, store, i18n, lib, domain | no | ok |
| `src/pages/RutinasPage.tsx` | Página /rutinas: catálogo editorial con búsqueda, chips de objetivo, grupos colapsables y sheets de creación/filtros. | /rutinas | ui, hooks, i18n, domain | no | ok |
| `src/pages/SesionPage.tsx` | Ruta /entrenamiento/:id: sirve como puente entre el detalle de un entreno guardado (con id numérico) y la sesión activa (sin id o no nu… | /entrenamiento/:id | pages, ui | no | ok |
| `src/pages/StepsPage.tsx` | Página /pasos con estilo C: héroe circular, mini calendario, gráficas hoy/semana/mes/año, racha y logros. | /pasos | ui, hooks, lib, domain | no | ok |
| `src/pages/SupplementsPage.tsx` | Página /suplementos (F132.6): adherencia del día, filtros neutros y filas hairline. | /suplementos | ui, hooks, i18n, domain | no | ok |
| `src/pages/SupplementsRoute.tsx` | Ruta /suplementos: monta SupplementsPage (usa supplementRepo desde el hook). | /suplementos | pages, hooks | no | ok |
| `src/pages/TerminosPage.tsx` | Página /terminos: Términos y Condiciones en formato artículo (TOC + prosa). | /terminos | ui, domain, config | no | ok |
| `src/pages/TimerPage.tsx` | Página del timer de entrenamiento avanzado (F132.2/Q4): header con el modo activo. | /timer | ui, domain | no | ok |
| `src/pages/WearableSyncView.tsx` | Wearables (F132.4): estado vacío honesto y provisional. | /wearables | ui, domain | no | ok |

### 1.3 `src/components/**` — 288 archivos

#### `src/components/achievements/` (8 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/achievements/AchievementDetailSheet.tsx` | F132.4: detalle de un logro en bottom sheet (solo lectura). | AchievementsPage | ui, lib, domain | sí | sospechoso: 7 as never en t(); 204 L |
| `src/components/achievements/AchievementMedal.tsx` | Chapa-medalla de un logro: metal por tier, forma por dificultad, emblema sólido y cinta de tela. | AchievementsPage, PerfilPage (+1) | ui, domain | sí | sospechoso: 3 as never en t() |
| `src/components/achievements/AchievementModal.tsx` | Modal de logros: cola secuencial de un logro por pantalla (botón, Escape o clic fuera). | shell (global) | ui, hooks, lib, domain | sí | duplicado: shell modal propio (no BottomSheet); 2 as any |
| `src/components/achievements/AchievementTile.tsx` | F132.4: tarjeta de la vitrina de logros. | AchievementsPage | ui, lib, domain | sí | sospechoso: 4 as never en t() |
| `src/components/achievements/AchievementsHost.tsx` | Host global de logros: evalúa los logros desbloqueados y, si hay alguno nuevo, muestra el modal encima de cualquier página. | shell (global) | ui, hooks, store | sí | ok |
| `src/components/achievements/MedalSvg.tsx` | Chapa-medalla en SVG puro: placa con bisel, tope, cinta de tela y emblema sólido. | AchievementsPage, PerfilPage (+1) | ui, domain | no | ok |
| `src/components/achievements/medalEmblems.ts` | Emblemas sólidos (silueta blanca) de la chapa-medalla, uno por icono del catálogo de logros. | AchievementsPage, PerfilPage (+1) | — | no | ok |
| `src/components/achievements/medalPalette.ts` | Paleta y geometría de la chapa-medalla: forma por dificultad, metal por tier y cinta. | AchievementsPage, PerfilPage (+1) | domain | no | ok |

#### `src/components/balance/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/balance/PushPullBalanceView.tsx` | Balance push/pull/legs: filas hairline y barras finas con los colores categóricos de datos. | EstadisticasPage | ui, hooks, domain | no | ok |

#### `src/components/benchmark/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/benchmark/BenchmarkEvolutionChart.tsx` | BenchmarkEvolutionChart: gráfico de evolución de e1rm por ejercicio de benchmark. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/benchmark/BenchmarkTests.tsx` | Benchmark tests: tests de fuerza con percentil, mejora y recordatorio de re-test. | EstadisticasPage | ui, hooks, domain | no | sospechoso: LEVEL_LABELS local; 3 as any; 246 L |

#### `src/components/body-log/` (4 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/body-log/BodyLogLayout.tsx` | Estructura compartida de las páginas de registro corporal (medidas, grasa): cabecera, retroceso, estado vacío y disclaimer. | GrasaCorporalPage, MedidasCorporalesPage | ui | no | ok |
| `src/components/body-log/WeightEvolution.tsx` | Evolución del peso dentro del rango activo: área editorial de 110 px, sin grilla, con tres marcas por eje y la fila Mín./Máx./Cambio. | PesoCorporalPage | ui, hooks, lib, domain | no | ok |
| `src/components/body-log/WeightHero.tsx` | Héroe de /peso-corporal: último registro del rango, peso y delta contra el primer registro de la misma ventana. | PesoCorporalPage | ui, lib, domain | sí | ok |
| `src/components/body-log/WeightHistoryTimeline.tsx` | Historial de peso corporal en filas hairline (sin tarjeta), paginado de a 10. | PesoCorporalPage | ui, hooks, lib, domain | sí | ok |

#### `src/components/body/` (14 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/body/BodyFatResultCard.tsx` | Resultado en vivo de grasa corporal (Jackson-Pollock 7/3 + Siri): % héroe, categoría i18n, densidad, protocolo y masas. | GrasaCorporalPage | ui, domain | no | ok |
| `src/components/body/BodyMeasurementsChart.tsx` | BodyMeasurementsChart: medidas corporales con ChartCard, stats, zone selector integrado y trend. | EstadisticasPage, MedidasCorporalesPage | ui, hooks, lib, domain | no | sospechoso: 3 as any en t() |
| `src/components/body/BodyRatiosCard.tsx` | Ratios corporales de la última medición: cintura/altura, cintura/cadera y simetría. | MedidasCorporalesPage | domain | no | ok |
| `src/components/body/BodySaveButton.tsx` | Botón de guardado de los registros corporales (medidas/grasa): estilo gold compartido. | GrasaCorporalPage, MedidasCorporalesPage | — | no | ok |
| `src/components/body/CuerpoLinks.tsx` | Vínculos de /cuerpo hacia las pantallas del bloque: peso, fotos y explorador de músculos. | CuerpoPage | — | sí | ok |
| `src/components/body/CuerpoSelected.tsx` | Detalle del músculo seleccionado en /cuerpo: estado de fatiga, último entreno y hasta cinco ejercicios del grupo en filas hairline. | CuerpoPage | ui, i18n, domain | sí | ok |
| `src/components/body/LastSkinfoldCard.tsx` | «Último registro» de grasa corporal: % recalculado, fecha y cantidad de pliegues. | GrasaCorporalPage | lib, domain | no | ok |
| `src/components/body/MeasurementField.tsx` | Campo de una medida corporal (cm/mm): label compacto, badge mín/opcional e input hairline. | GrasaCorporalPage, MedidasCorporalesPage | ui | no | ok |
| `src/components/body/MeasurementsEntriesCard.tsx` | «Última medición» del registro corporal: fecha y zonas con su variación vs la anterior. | MedidasCorporalesPage | lib, domain | no | ok |
| `src/components/body/MuscleDummy.tsx` | Muñeco anatómico SVG para visualizar la fatiga por grupo muscular (frente/espalda). | CuerpoPage, EjercicioDetailPage (+1) | ui, lib, domain | sí | ok |
| `src/components/body/SexSelector.tsx` | Selector de sexo para la composición corporal: persistencia en meta, autocontenido. | GrasaCorporalPage, MedidasCorporalesPage | ui, hooks, domain | no | ok |
| `src/components/body/SkinfoldChart.tsx` | SkinfoldChart: evolución de % grasa con ChartCard, stats, RangeSlider y trend badge. | EstadisticasPage, GrasaCorporalPage | ui, hooks, lib, domain | no | ok |
| `src/components/body/fatigueLabels.ts` | Claves i18n de los niveles de fatiga. | CuerpoPage, EjercicioDetailPage (+1) | i18n, domain | no | ok |
| `src/components/body/muscleLabels.ts` | Claves i18n de los 18 músculos del mapa anatómico. | CuerpoPage, EjercicioDetailPage (+3) | i18n, domain | no | ok |

#### `src/components/calculators/` (13 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/calculators/CalculatorCard.tsx` | Tile del hub: borde hairline, icono dorado, nombre y descripción corta. | CalculadorasPage | ui | no | ok |
| `src/components/calculators/CalculatorDisclaimer.tsx` | Disclaimer común de las calculadoras: informativo, no consejo médico. | AguaPage, CalculadorasPage (+5) | — | no | ok |
| `src/components/calculators/CalculatorField.tsx` | Campo de entrada de una calculadora: fila hairline con label a la izquierda y valor a la derecha. | AguaPage, CaloriasPage (+5) | ui | no | ok |
| `src/components/calculators/CalculatorResult.tsx` | Resultado héroe de una calculadora: eyebrow, número Oswald liviano, unidad y clasificación. | AguaPage, CaloriasPage (+5) | — | no | ok |
| `src/components/calculators/CalculatorSearch.tsx` | Buscador del hub de calculadoras: input con icono de búsqueda y botón de limpiar. | CalculadorasPage | — | no | ok |
| `src/components/calculators/CalculatorSection.tsx` | Sección hairline de una calculadora: título eyebrow, meta opcional y contenido. | AguaPage, CaloriasPage (+6) | — | no | ok |
| `src/components/calculators/CalculatorShell.tsx` | Shell común de las calculadoras: cabecera con kicker, back a /calculadoras y contenido. | AguaPage, CaloriasPage (+4) | ui | no | ok |
| `src/components/calculators/NavyCalculator.tsx` | Calculadora Navy: estima % grasa corporal con el método de la Marina (sin picómetro). | NavyPage | ui, hooks, lib, domain | no | ok |
| `src/components/calculators/OneRmExerciseSelector.tsx` | Selector ligero de ejercicio para 1RM: búsqueda por nombre con resultados acotados y selección. | OneRepMaxPage | hooks, i18n, domain | no | ok |
| `src/components/calculators/OneRmRecordCard.tsx` | «Tu récord» de la calculadora de 1RM: PR guardado y comparación con la estimación nueva. | OneRepMaxPage | lib, domain | no | ok |
| `src/components/calculators/PlateCalculatorRow.tsx` | Utilidad «Calculadora de discos» del hub: fila hairline que abre el modal autocontenido. | CalculadorasPage | ui | no | ok |
| `src/components/calculators/RecentCalculators.tsx` | Chips «Recientes» del hub: enlazan a las últimas calculadoras abiertas (localStorage). | CalculadorasPage | ui | no | ok |
| `src/components/calculators/catalog.ts` | Catálogo del hub (rutas, claves i18n, iconos) y recientes persistidos en localStorage. | CalculadorasPage | — | no | fuera de lugar: catálogo+localStorage en components |

#### `src/components/calendar/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/calendar/MonthCalendar.tsx` | Calendario mensual lunes-primero: celdas circulares, intensidad por volumen, estrella de meta y navegación. | CalendarioPage | hooks, lib, domain | no | ok |
| `src/components/calendar/WeekCalendar.tsx` | Week strip de la home: 7 días con disco (verde + estrella si se entrenó, anillo si es hoy). | EntrenarPage | lib, domain | no | ok |
| `src/components/calendar/YearHeatmap.tsx` | F155.5 — heatmap anual del calendario: 53 semanas × 7 días, intensidad por minutos. | CalendarioPage | lib, domain | sí | ok |

#### `src/components/challenges/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/challenges/DynamicChallenges.tsx` | Retos dinámicos en filas hairline: conserva tabs y progreso, sin tarjetas 2×2. | EntrenarPage | ui, domain | sí | sospechoso: 4 as any |

#### `src/components/charts/` (15 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/charts/AnimatedCharts.tsx` | Wrappers de gráficos Recharts con animación de entrada (drawOn/fadeIn/staggerFade) al montar. | EjercicioDetailPage, EstadisticasPage (+4) | ui, hooks | no | ok |
| `src/components/charts/ChartCard.tsx` | ChartCard: shell premium glassmorphic que envuelve gráficos con stats, filtros y tendencias. | EjercicioDetailPage, EstadisticasPage (+2) | ui, i18n | sí | ok |
| `src/components/charts/ChartCardVariant.tsx` | Contexto que permite a /estadisticas renderizar todos sus ChartCard en modo minimal (sin tarjeta) sin tocar los charts de otras páginas. | EjercicioDetailPage, EstadisticasPage (+2) | — | sí | ok |
| `src/components/charts/ChartSizing.tsx` | Alturas de charts por contexto. | EjercicioDetailPage, EstadisticasPage (+4) | — | sí | ok |
| `src/components/charts/ChartTooltip.tsx` | ChartTooltip: tooltip Recharts con el estilo compartido de la app (glassmorphic, tonos del tema). | EjercicioDetailPage, EstadisticasPage (+4) | ui, domain | no | ok |
| `src/components/charts/DrillDownPanel.tsx` | DrillDownPanel: panel expandible que muestra detalles al tocar un punto del gráfico. | EstadisticasPage, GrasaCorporalPage (+1) | — | sí | ok |
| `src/components/charts/RangePills.tsx` | Selector de rango de fechas (30/90 días o todo) y helper de filtrado usado por varios gráficos de stats. | EstadisticasPage, GrasaCorporalPage (+2) | domain | sí | ok |
| `src/components/charts/StatRow.tsx` | StatRow + AnimatedCountUp: fila de métricas resumen con números que animan al valor real. | EjercicioDetailPage, EstadisticasPage (+2) | ui | sí | ok |
| `src/components/charts/StatsHero.tsx` | Héroe de una pestaña de Stats: eyebrow, número/palabra grande, unidad y delta. | EstadisticasPage, PesoCorporalPage | — | sí | ok |
| `src/components/charts/StatsRangeContext.tsx` | Rango compartido de Stats C1: el mockup muestra 30 d / 90 d / Todo arriba. | EstadisticasPage, GrasaCorporalPage (+1) | domain | sí | ok |
| `src/components/charts/StatsSection.tsx` | Sección de Stats C1 para contenido que no es un ChartCard: eyebrow + meta y una hairline superior, sin tarjeta. | EstadisticasPage, PesoCorporalPage | ui, i18n | sí | ok |
| `src/components/charts/StatsStatRow.tsx` | Fila de stats de Stats C1: 2 o 3 columnas con hairlines y un punto de color opcional (categoría de dato, no estado). | EjercicioDetailPage, EstadisticasPage (+3) | — | sí | duplicado: fila de métricas (vs StatRow/HomeStatRow) |
| `src/components/charts/TrendBadge.tsx` | TrendBadge: badge contextual que muestra tendencia con color adaptativo. | EjercicioDetailPage, EstadisticasPage (+2) | — | sí | ok |
| `src/components/charts/chartStyle.ts` | Mapa único de la infraestructura de gráficos Recharts (Fase 91 · WP5). | EjercicioDetailPage, EstadisticasPage (+4) | domain | sí | ok |
| `src/components/charts/muscleColors.ts` | Mapa único grupo muscular → color categórico de datos. | EstadisticasPage, PerfilHistorialPage (+1) | hooks, domain | no | ok |

#### `src/components/deload/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/deload/DeloadBanner.tsx` | Deload activo como fila hairline: contexto, no tarjeta que tape el héroe. | EntrenarPage | domain | no | ok |

#### `src/components/equipment/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/equipment/EquipmentFilter.tsx` | «Mi equipamiento»: chips multi-selección con el equipamiento declarado por el usuario. | EjerciciosPage, PlanificadorPage | ui, store, domain | no | ok |

#### `src/components/exercise/` (5 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/exercise/ExerciseMedia.tsx` | Medios visuales de un ejercicio: imágenes rotativas o un video corto (3 s) con la imagen como poster. | EjercicioDetailPage | domain | sí | ok |
| `src/components/exercise/ExerciseMuscleCard.tsx` | Bloque «músculo trabajado» de la ficha: mapa corporal + zonas como chips hairline. | EjercicioDetailPage | ui, i18n, domain | no | ok |
| `src/components/exercise/ExerciseNoteCard.tsx` | Bloque «Mi nota» de la ficha: textarea hairline; la persistencia vive en el hook de la página. | EjercicioDetailPage | — | no | ok |
| `src/components/exercise/ExercisePrCard.tsx` | Avisos de la ficha cuando todavía no hay marca: sin historial (CTA a entrenar) o con historial pero sin PR. | EjercicioDetailPage | — | no | ok |
| `src/components/exercise/ExerciseTechniqueCard.tsx` | Bloque «técnica» de la ficha: pasos numerados con tip/warning y fallback de instrucciones. | EjercicioDetailPage | lib, domain | no | ok |

#### `src/components/exercises/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/exercises/AlphaRail.tsx` | Rail vertical A–Z (patrón agenda iOS): slider continuo que salta a la letra tocada. | EjerciciosPage, EntrenamientoPage (+3) | — | no | ok |
| `src/components/exercises/ExerciseFilterBar.tsx` | Barra de filtros del catálogo de ejercicios (músculo, categoría, equipo, favoritos). | EjerciciosPage, EntrenamientoPage (+3) | ui, hooks, i18n, domain | no | ok |
| `src/components/exercises/MuscleGroupIcon.tsx` | Iconos lucide asociados a cada grupo muscular del catálogo. | EjerciciosPage, EntrenamientoPage (+3) | domain | no | ok |

#### `src/components/frequency/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/frequency/MuscleVolumeSection.tsx` | F137 — sección de volumen: conecta el dominio con la vista y arma el mapa de ejercicios. | EstadisticasPage | ui, hooks, domain | no | ok |
| `src/components/frequency/MuscleVolumeView.tsx` | F137 — Mapa de volumen (variante A): 12 grupos, banda semanal, directas/efectivas y hasta tres señales accionables. | EstadisticasPage | ui, hooks, lib, domain | no | sospechoso: as never y GROUP_LABEL_KEY local; 236 L |

#### `src/components/goals/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/goals/GoalHero.tsx` | F132.4: héroe de Objetivos. | ObjetivosPage | ui, lib, domain | sí | ok |
| `src/components/goals/GoalRow.tsx` | F132.4: fila de un objetivo. | ObjetivosPage | lib, domain | no | ok |
| `src/components/goals/GoalSheet.tsx` | F132.4: sheet controlado de alta/edición de objetivo. | ObjetivosPage | ui, domain | no | ok |

#### `src/components/home/` (11 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/home/ActiveSessionPreview.tsx` | Resumen de la sesión activa en la home: series hechas por ejercicio, sin duplicar el hero. | EntrenarPage | store | no | ok |
| `src/components/home/DaySelectorSheet.tsx` | Selector monocapa de día para iniciar sesión desde el hero del home (F99.1/D1): mismo shell, rows y patrón a11y que RoutineDestinationS… | EntrenarPage | hooks, i18n, domain | sí | duplicado: shell sheet propio (no BottomSheet) |
| `src/components/home/HeroCard.tsx` | Héroe editorial de la home: foto, estado del día, CTA principal y anillo de progreso. | EntrenarPage | ui, i18n, domain | sí | ok |
| `src/components/home/HomeEmptyNote.tsx` | Nota única del estado sin datos: reemplaza los empty states de cada widget. | EntrenarPage | — | no | ok |
| `src/components/home/HomeMiscLinks.tsx` | Atajos de navegación de la home: calendario completo y objetivos (ya viven en Más). | EntrenarPage | — | sí | ok |
| `src/components/home/HomeProgress.tsx` | Progreso semanal de la home: volumen de la semana + barras de las últimas 5 semanas. | EntrenarPage | lib, domain | sí | ok |
| `src/components/home/HomeStatRow.tsx` | Fila de 3 métricas de la home: racha, sesiones de la semana y volumen semanal. | EntrenarPage | lib, domain | no | duplicado: fila de 3 métricas (vs StatsStatRow) |
| `src/components/home/PastSelfView.tsx` | Comparación compacta con el yo del pasado: periodo + tres deltas, sin barras. | EntrenarPage | domain | sí | ok |
| `src/components/home/PlateauAlerts.tsx` | Estancamientos como filas hairline: si no hay alertas, el bloque no existe. | EntrenarPage | domain | sí | ok |
| `src/components/home/RecoveryScoreCard.tsx` | Recuperación en la home: fila hairline con score, clasificación y desglose expandible. | EntrenarPage | ui, domain | no | ok |
| `src/components/home/TodayRoutine.tsx` | «Rutina de hoy»: las primeras filas del día programado, con acceso a la rutina completa. | EntrenarPage | hooks, domain | no | ok |

#### `src/components/insights/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/insights/JournalInsightCard.tsx` | Insight del journal como fila hairline: sin tarjeta, con el icono como acento. | EntrenarPage | domain | no | ok |

#### `src/components/journal/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/journal/JournalChart.tsx` | JournalChart: tendencia de los 4 ratings del journal (energía, sueño, ánimo, dolor) en el tiempo. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/journal/SessionJournalSheet.tsx` | Hoja modal post-entreno para registrar energía, sueño, ánimo y dolor muscular. | EntrenamientoPage, SesionPage | ui, hooks, domain | sí | duplicado: shell sheet propio; 204 L |
| `src/components/journal/SessionJournalSummary.tsx` | Resumen de la bitácora post-entreno: muestra los 4 indicadores en el detalle de sesión. | SesionPage | hooks | no | ok |

#### `src/components/layout/` (8 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/layout/AppErrorBoundary.tsx` | Red de seguridad de último recurso: sin esto, una excepción no capturada durante el render de una ruta desmontaba TODO el árbol de Reac… | shell (global) | i18n, lib | no | ok |
| `src/components/layout/AppHeader.tsx` | Cabecera fija superior de página con kicker, título, subtítulo y acciones opcionales, sticky sobre el contenido. | global (43 páginas) | hooks | no | ok |
| `src/components/layout/AppShell.tsx` | Marco general de la app: shell siempre visible; el contenido y los hosts que dependen de datos esperan a que el seed termine (F103/T3). | shell (global) | app, ui, hooks, lib | no | ok |
| `src/components/layout/DeferredMount.tsx` | F103/T7: montaje diferido compartido para hosts que no necesitan el primer paint. | shell (global) | — | sí | ok |
| `src/components/layout/SeedingGate.tsx` | F103/T3: gate del área de contenido. | shell (global) | app, ui | sí | ok |
| `src/components/layout/SnapshotFailedGate.tsx` | F148.5 (a2): pantalla cuando no se pudo guardar la copia previa a la actualización. | AjustesPage | ⚠data | sí | ok (importa solo tipos de data) |
| `src/components/layout/TabBar.tsx` | Barra de navegación inferior fija (tab bar) con las secciones principales de la app. | shell (global) | ui | no | ok |
| `src/components/layout/shellWidth.ts` | Tope de ancho de la app. | EntrenamientoPage, PlanificadorPage (+3) | — | no | ok |

#### `src/components/legal/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/legal/LegalArticle.tsx` | Visor de páginas legales en Nocturno Minimal: índice plegable hairline (mismo <details>/<ol> que necesita el e2e), secciones numeradas … | PrivacidadPage, TerminosPage | ui | no | ok |
| `src/components/legal/LegalContact.tsx` | Párrafo de contacto legal: el cuerpo ya nombra el email, así que se parte por ese texto para que el propio email sea el link mailto sin… | PrivacidadPage, TerminosPage | config | no | ok |

#### `src/components/nutrition/` (8 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/nutrition/AddFoodSheet.tsx` | Sheet de alta de comida (F132.6): envuelve FoodAdder en el BottomSheet del catálogo; el alta queda abierta después de agregar para carg… | NutritionPage | ui, hooks, domain | no | ok |
| `src/components/nutrition/CustomFoodForm.tsx` | Formulario «alimento desde etiqueta nutricional» (F132.6): campos hairline y cálculo Atwater simplificado (4·P + 4·C + 9·G) sin tarjeta. | NutritionPage | ui, domain | no | ok |
| `src/components/nutrition/FoodAdder.tsx` | Alta de comida (F132.6): buscador + resultados hairline, gramos con vista previa de macros y alimento personalizado. | NutritionPage | ui, hooks, lib, domain | sí | ok |
| `src/components/nutrition/FoodResultsList.tsx` | Resultados del buscador de alimentos (F132.6): filas hairline, sin tarjeta. | NutritionPage | — | no | ok |
| `src/components/nutrition/MealList.tsx` | Lista de la comida seleccionada (F132.6): filas hairline con nombre, gramos, macros, kcal y borrado. | NutritionPage | lib, domain | sí | ok |
| `src/components/nutrition/MealTabs.tsx` | Tabs por comida (F132.6): nombre + subtotal del día; el activo filtra la lista y define el destino del alta. | NutritionPage | ui, domain | sí | ok |
| `src/components/nutrition/NutritionHero.tsx` | Héroe de Nutrición (F132.6): anillo de kcal con el objetivo real (TDEE + pasos) y reparto de macros sobre las kcal consumidas. | NutritionPage | i18n, lib, domain | sí | ok |
| `src/components/nutrition/mealTypeMeta.ts` | Metadatos de comidas: tipos y claves i18n tipadas (evita `t()` con claves dinámicas sin cast). | NutritionPage | i18n, domain | no | ok |

#### `src/components/onboarding/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/onboarding/Onboarding.tsx` | Gate liviano del onboarding (F120/ONB-1): decide si el wizard debe mostrarse. | shell (global) | ui, hooks | no | ok |
| `src/components/onboarding/OnboardingWizard.tsx` | Wizard de bienvenida (F132.9): 7 pasos, una decisión por pantalla y shell Nocturno Minimal. | shell (global) | ui, hooks, store, i18n, lib, domain | no | sospechoso: 403 L; wizard de 7 pasos en un archivo |

#### `src/components/onboarding/steps/` (11 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/onboarding/steps/DaysStep.tsx` | Paso 3 — Días por semana. | shell (global) | ui, domain | no | ok |
| `src/components/onboarding/steps/IdentityStep.tsx` | Paso 5 — Identidad: nombre, unidades y sexo. | shell (global) | ui, domain | no | ok |
| `src/components/onboarding/steps/LanguageStep.tsx` | Paso 1 — Idioma. | shell (global) | ui | no | ok |
| `src/components/onboarding/steps/MeasurementsStep.tsx` | Paso 6 — Medidas: fecha, altura y peso. | shell (global) | ui, domain | no | ok |
| `src/components/onboarding/steps/ObjectiveStep.tsx` | Paso 2 — Objetivo y nivel (la única pantalla con dos decisiones). | shell (global) | ui, domain | no | ok |
| `src/components/onboarding/steps/SessionStep.tsx` | Paso 4 — Duración, cardio y equipamiento. | shell (global) | ui, store, domain | no | ok |
| `src/components/onboarding/steps/SummaryStep.tsx` | Paso 7 — Resumen: plan, intereses y términos. | shell (global) | ui, i18n, domain | no | ok |
| `src/components/onboarding/steps/index.ts` | Re-export de los pasos del onboarding (F144.8): el wizard sigue importando desde './steps' sin conocer la división interna. | shell (global) | ui | no | ok |
| `src/components/onboarding/steps/labels.ts` | Constantes de labels/opciones de los pasos de onboarding (F144.8). | shell (global) | i18n, domain | no | ok |
| `src/components/onboarding/steps/shared.tsx` | Piezas visuales compartidas por los pasos de onboarding (F144.8). | shell (global) | — | no | ok |
| `src/components/onboarding/steps/types.ts` | Estado compartido del wizard de onboarding (F144.8). | shell (global) | domain | no | ok |

#### `src/components/periodization/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/periodization/PeriodizationSection.tsx` | Pestaña de periodización (C1): héroe de semana/fase + stats y el detalle del plan. | EstadisticasPage | ui, hooks, domain | no | sospechoso: 2 as any; 239 L |
| `src/components/periodization/PeriodizationView.tsx` | Vista editable del plan de periodización: mesociclos con tipo/duración y progreso por semana en Stats. | EstadisticasPage | ui, domain | no | sospechoso: 5 as any; sin comentario de cabecera; 241 L |

#### `src/components/photos/` (6 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/photos/CompareWeightDelta.tsx` | Delta de peso entre las dos fechas del comparador. | ProgressPhotosComparePage | domain | sí | ok |
| `src/components/photos/PhotoDateSheet.tsx` | Sheet de una fecha de fotos: tres ángulos grandes, guardar en galería y eliminar. | ProgressPhotosPage | ui, lib, domain | sí | ok |
| `src/components/photos/PhotoSourceSheet.tsx` | Sheet de elección de fuente de foto (cámara o galería) para flujos nativos. | EntrenamientoPage, PerfilPage (+2) | hooks, lib | no | duplicado: shell sheet propio |
| `src/components/photos/ProgressPhotosCapture.tsx` | Fila de captura «Hoy» de /progreso-fotos: tres slots de 64 px. | ProgressPhotosPage | lib, domain | no | ok |
| `src/components/photos/ProgressPhotosHero.tsx` | Héroe de /progreso-fotos: la última sesión de tres ángulos, con las fotos reales o placeholders honestos. | ProgressPhotosPage | lib, domain | no | ok |
| `src/components/photos/ProgressPhotosTimeline.tsx` | Historial de fotos de progreso en filas hairline: fecha, cantidad de fotos, tres miniaturas y apertura del sheet de la fecha. | ProgressPhotosPage | ui, hooks, lib, domain | sí | ok |

#### `src/components/profile/` (13 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/profile/AvatarPicker.tsx` | Selector de avatar de perfil: subida de foto (validada en cliente) o galería local de avatares predefinidos. | PerfilPage | ui, hooks, lib | no | duplicado: shell sheet propio |
| `src/components/profile/BestSessionCard.tsx` | Wrapper de la comparativa entre sesiones: exige al menos 2 workouts. | PerfilHistorialPage | ui, domain | no | ok |
| `src/components/profile/BodyWeightChart.tsx` | BodyWeightChart: evolución del peso con ChartCard, stats animados, comparativa y trend badge. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/profile/E1rmChart.tsx` | E1rmChart: evolución 1RM estimado con ChartCard, stats y PR marker. | EjercicioDetailPage, EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/profile/ProfileChapasRow.tsx` | Fila de chapas del perfil: medallones desbloqueados con contador ×N. | PerfilPage | ui, hooks, domain | no | ok |
| `src/components/profile/ProfileDataRows.tsx` | Filas «Tus datos» del perfil: edad de lectura y accesos a los editores reales (medidas para altura/sexo y peso corporal). | PerfilPage | lib, domain | sí | ok |
| `src/components/profile/ProfileDeloadRow.tsx` | Fila de recuperación: switch de deload + score combinado en una sola línea. | PerfilPage | ui, hooks, lib, domain | sí | ok |
| `src/components/profile/ProfilePrRows.tsx` | Filas de «Mejores marcas»: ejercicio, fecha, peso, reps y 1RM estimado. | PerfilHistorialPage, PerfilPage | ui, hooks, lib, domain | sí | ok |
| `src/components/profile/ProfileSection.tsx` | Sección hairline del perfil: eyebrow + meta/acción opcionales, sin tarjeta. | PerfilHistorialPage, PerfilPage | — | no | ok |
| `src/components/profile/ProfileStreakHero.tsx` | Héroe del perfil: racha actual en semanas, máximo histórico, tira de 30 días y el pie con la próxima insignia (o el último entreno si y… | PerfilPage | lib, domain | sí | ok |
| `src/components/profile/ProfileUserCard.tsx` | Identidad del perfil: avatar editable, nombre inline y resumen de actividad. | PerfilPage | ui, hooks, lib, domain | no | ok |
| `src/components/profile/ProfileWorkoutRows.tsx` | Filas de entrenos del perfil y del historial: fecha, volumen y duración. | PerfilHistorialPage, PerfilPage | lib, domain | sí | ok |
| `src/components/profile/VolumeChart.tsx` | Barras redondeadas del volumen semanal total — reemplaza el área plana, valor visible encima de cada barra. | EstadisticasPage | ui, hooks, lib, domain | no | ok |

#### `src/components/quick/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/quick/QuickTemplates.tsx` | Plantillas de sesión rápida en filas hairline: chips de categoría + arranque directo. | EntrenarPage | store, domain | no | sospechoso: 3 as any; claves quickTemplates parcialmente muertas |

#### `src/components/routines/` (20 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/routines/ExerciseItem.tsx` | Fila de ejercicio del builder: colapsada muestra nombre y carga; expandida deja editar series, reps, descanso y superserie. | RutinaBuilderPage | ui, domain | no | ok |
| `src/components/routines/NewRoutineSheet.tsx` | Sheet del «+»: elegir cómo crear la rutina (manual o con el planificador). | RutinasPage | ui | no | ok |
| `src/components/routines/PlanCoverageNote.tsx` | Aviso de cobertura del plan: grupos sin ejercicios disponibles y días que cayeron. | PlanificadorPage | — | sí | ok |
| `src/components/routines/PlanDayCard.tsx` | Día del resultado del plan: hairline + ejercicios en filas con la carga a la derecha. | PlanificadorPage | — | sí | ok |
| `src/components/routines/PlanPreview.tsx` | Preview del plan (dirección A): una card por día con los músculos derivados de sus ítems. | PlanificadorPage | ui, domain | sí | ok |
| `src/components/routines/RepeatLastButton.tsx` | Botón "Repetir última sesión" del detalle de rutina: carga el último workout del día, reconstruye la sesión con los mismos pesos/reps (… | RutinaDetailPage | hooks, store, i18n, domain | no | ok |
| `src/components/routines/RoutineCard.tsx` | Tarjeta editorial de rutina: portada con scrim, título Oswald y una hairline de métricas. | RutinasPage | ui, i18n, domain | sí | ok |
| `src/components/routines/RoutineCoverageSheet.tsx` | Hoja de cobertura planeada de la rutina (F155.1). | RutinaBuilderPage | ui, hooks, domain | sí | duplicado: shell sheet propio |
| `src/components/routines/RoutineDayEditor.tsx` | Día del builder en hairline: encabezado con grip/nombre/papelera y ejercicios en filas compactas que se expanden de a una (acordeón por… | RutinaBuilderPage | ui, domain | no | ok |
| `src/components/routines/RoutineDayPanel.tsx` | Ejercicios del día seleccionado: filas hairline con índice, nombre y series×reps · descanso. | RutinaDetailPage | ui, hooks, domain | no | ok |
| `src/components/routines/RoutineDestinationSheet.tsx` | Selector de destino para el alta desde catálogo sin sesión activa (F98.3/D7). | EjercicioDetailPage, EjerciciosPage | hooks, i18n, domain | sí | duplicado: shell sheet propio |
| `src/components/routines/RoutineFiltersSheet.tsx` | Sheet de filtros del catálogo: tipo y nivel en borrador, con conteo en vivo y "Ver N rutinas". | RutinasPage | ui, i18n, domain | sí | ok |
| `src/components/routines/RoutineFollowCard.tsx` | "Seguir esta rutina" como sección hairline: selector de días + guardado del programa activo. | RutinaDetailPage | hooks, domain | no | ok |
| `src/components/routines/RoutineHero.tsx` | Portada editorial del detalle: la tarjeta del catálogo se abre con la misma foto, el mismo scrim y el kicker objetivo · nivel. | RutinaDetailPage | ui, i18n, domain | no | ok |
| `src/components/routines/RoutineInfoForm.tsx` | Metadatos de la rutina en hairline: nombre, objetivo, nivel y descripción. | RutinaBuilderPage | i18n, domain | no | ok |
| `src/components/routines/RoutineObjectiveChips.tsx` | Chips de objetivo del catálogo: "Todos" + los 5 objetivos con su conteo de predefinidas. | RutinasPage | ui, i18n, domain | sí | ok |
| `src/components/routines/RoutineObjectiveGroup.tsx` | Fila de grupo por objetivo del catálogo: acordeón de una sola apertura, con conteo. | RutinasPage | — | no | ok |
| `src/components/routines/RoutineSection.tsx` | Encabezado de sección del catálogo: eyebrow en mayúsculas + meta opcional a la derecha. | RutinasPage | — | no | ok |
| `src/components/routines/TargetInput.tsx` | Input numérico de objetivo (series/reps/descanso) usando el borrador de DecimalInput: filtra al teclear, acota al rango y confirma el v… | RutinaBuilderPage | ui | no | ok |
| `src/components/routines/routineMeta.ts` | Metadatos visuales de rutinas: icono, color y portada. | RutinaDetailPage, RutinasPage | domain | sí | ok |

#### `src/components/session/` (8 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/session/ComparisonMetricTable.tsx` | Tabla de métricas de la comparativa: tres bloques (Carga, Intensidad, Alcance) con el valor de cada sesión y un chip de delta. | PerfilHistorialPage | domain | no | ok |
| `src/components/session/MuscleGroupBars.tsx` | Barras comparativas de volumen por grupo muscular (anterior vs posterior) con el valor visible. | PerfilHistorialPage | i18n, domain | no | ok |
| `src/components/session/SessionComparison.tsx` | Comparación de sesiones: selectores + carga de series + compareSessions + render. | PerfilHistorialPage | ui, hooks, i18n, domain | no | ok |
| `src/components/session/SessionHeaderNote.tsx` | Nota libre de la sesión activa (F98.1): escribe en activeWorkoutStore y el persist diferido del 91.2 (400 ms + flush al ocultar) la gua… | EntrenamientoPage, SesionPage | store | no | ok |
| `src/components/session/SessionImageExport.tsx` | Exportar sesión como imagen: tarjeta 1080×1080, plantillas, modo foto con recorte cover y vista previa. | EntrenamientoPage, SesionPage | ui, hooks, lib, domain | no | sospechoso: 360 L |
| `src/components/session/TechniqueChecklist.tsx` | Checklist de técnica: panel de referencia con puntos clave por ejercicio. | EntrenamientoPage, SesionPage | hooks, i18n, domain | no | sospechoso: modal sin role dialog/overlay dismiss; X sin aria-label; shell duplicado |
| `src/components/session/sessionPhotoTemplate.ts` | Pintado del card con foto de fondo (D2, 1080×1080): foto cover + degradado y bloque hero anclado al pie. | EntrenamientoPage, SesionPage | ui, domain | no | duplicado (menor): paleta/fuente redeclaradas vs sessionTemplates |
| `src/components/session/sessionTemplates.ts` | Pintado del canvas de la foto de sesión (1080×1080): un layout por plantilla. | EntrenamientoPage, SesionPage | domain | no | ok |

#### `src/components/settings/` (19 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/settings/AboutSection.tsx` | Acerca de (F156.4): créditos de terceros. | AjustesPage | ui | sí | ok |
| `src/components/settings/AppearanceSection.tsx` | Apariencia (Nocturno Minimal): tema en control segmentado, las 6 paletas como discos en una sola fila y los selectores de idioma/unidad… | AjustesPage | ui, hooks, i18n, domain | no | ok |
| `src/components/settings/DangerZoneSection.tsx` | Zona de peligro de Ajustes: aviso previo y reset de fábrica (rojo, sin relleno). | AjustesPage | ui, hooks, store | no | ok |
| `src/components/settings/DataSection.tsx` | Datos (Nocturno Minimal): backup e importación como filas que despliegan su panel debajo, sin caja propia. | AjustesPage | app, ui, lib, domain, ⚠data | no | sospechoso: UI→data directo (5 módulos); 284 L |
| `src/components/settings/GeneralSection.tsx` | General (Nocturno Minimal): preferencias sueltas de inicio y deshacer. | AjustesPage | ui, hooks | no | ok |
| `src/components/settings/HelpSection.tsx` | Ayuda (Nocturno Minimal): repetir el tour como fila con chevron y el toggle de tips. | AjustesPage | ui, hooks, store | no | ok |
| `src/components/settings/MuscleCoverageSection.tsx` | Cobertura de la auditoría muscular: cuántos ejercicios tienen los músculos de precisión (semilla o manual) y cuántos solo pueden pintar… | AjustesPage | ui, hooks, domain, ⚠data | no | sospechoso: UI→data directo |
| `src/components/settings/NotificationsSection.tsx` | Notificaciones (Nocturno Minimal): filas hairline, la hora como campo plano. | AjustesPage | ui, hooks, ⚠data | sí | sospechoso: UI→data directo |
| `src/components/settings/PermissionsSection.tsx` | Sección Permisos (Ajustes): un solo lugar para todo lo que la app pide al sistema. | AjustesPage | ui, hooks, i18n, ⚠data | sí | sospechoso: UI→data directo; 263 L |
| `src/components/settings/PlatesSection.tsx` | Inventario de discos (F155.6): pares por medida. | AjustesPage | ui, hooks, domain | sí | ok |
| `src/components/settings/PreMigrationSnapshotRow.tsx` | F148.5 (a2): Ajustes › Datos ofrece la copia guardada antes de la última actualización de la base. | AjustesPage | ui, ⚠data | sí | sospechoso: UI→data directo |
| `src/components/settings/ReportBugSection.tsx` | Reportar un error (Nocturno Minimal): tipo como chips hairline, descripción y email como campos planos subrayados. | AjustesPage | ui, i18n, lib, domain, config | no | ok |
| `src/components/settings/ResetConfirmSheet.tsx` | Confirmación fuerte del reset: type-to-confirm BORRAR con estado busy/error. | AjustesPage | ui, hooks, lib, domain | sí | duplicado: shell sheet propio |
| `src/components/settings/ResetInfoSheet.tsx` | Sheet informativo previo al reset: qué se borra, aviso de sesión activa y oferta de backup. | AjustesPage | ui, hooks, i18n, lib, ⚠data | no | sospechoso: UI→data directo + sheet duplicado |
| `src/components/settings/RestoreModeSheet.tsx` | Motor de identidad, Task 4: elegir cómo usar una copia al restaurar (F150.2 Q6/Q7). | AjustesPage | ui, hooks | sí | duplicado: shell sheet propio |
| `src/components/settings/SeriesSection.tsx` | Series (Nocturno Minimal): registro por serie y sugerencia de carga. | AjustesPage | ui, hooks | no | ok |
| `src/components/settings/SessionSection.tsx` | Sesión (Nocturno Minimal): comportamiento del entreno en filas hairline. | AjustesPage | ui, hooks, lib, domain | no | ok |
| `src/components/settings/SettingsUI.tsx` | Primitivas de Ajustes en Nocturno Minimal (§10.6 «grupos hairline»): eyebrow de 10 px, filas de 44 px, hairline superior y cero tarjeta… | AjustesPage | ui, hooks, i18n | no | ok |
| `src/components/settings/TelemetrySection.tsx` | Sistema · telemetría (Nocturno Minimal): una sola fila switch bajo el eyebrow. | AjustesPage | ui, hooks | no | ok |

#### `src/components/stats/` (19 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/stats/CardioProgressChart.tsx` | Gráfico de progreso de cardio: distancia, duración y ritmo por ejercicio a lo largo del tiempo. | EstadisticasPage | ui, hooks, domain | no | ok |
| `src/components/stats/CompositionChart.tsx` | CompositionChart: evolución grasa vs hueso vs músculo con ChartCard, stats, legend y range. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/CompositionDonut.tsx` | CompositionDonut: composición corporal desglosada en grasa, hueso, músculo y resto. | EstadisticasPage | ui, hooks, domain | no | ok |
| `src/components/stats/CuerpoStats.tsx` | Pestaña de composición corporal (C1): héroe de peso + stats y stack de secciones con hairlines. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/CuerpoTab.tsx` | Tab de composición corporal: solo monta hooks de cuerpo cuando está activo. | EstadisticasPage | ui, hooks, domain | no | ok |
| `src/components/stats/EntrenamientoStats.tsx` | Pestaña de entrenamiento (C1): héroe de volumen semanal, stats y stack de secciones con hairlines. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/EntrenoTab.tsx` | Tab de entrenamiento: solo monta hooks de entreno cuando está activo. | EstadisticasPage | ui, hooks, i18n, domain | no | ok |
| `src/components/stats/ExercisePills.tsx` | Selector horizontal de píldoras (tipo segmented control) para elegir una opción entre varias. | EstadisticasPage | — | no | ok |
| `src/components/stats/FrequencyChart.tsx` | FrequencyChart: sesiones por semana con ChartCard, stats, goal line y trend badge. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/FuerzaTab.tsx` | Pestaña de fuerza (C1): héroe de nivel/percentil, stats de los 3 levantamientos principales y tests + evolución. | EstadisticasPage | ui, hooks, domain | no | sospechoso: 2 as any en t() |
| `src/components/stats/ImcChart.tsx` | ImcChart: evolución IMC con ChartCard, stats, zonas de riesgo y trend. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/LoadRangeChart.tsx` | LoadRangeChart: progresión de carga por sesión con ChartCard, stats, PR marker y drill-down. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/RatiosChart.tsx` | RatiosChart: WHtR y WHR con ChartCard, stats, umbral de riesgo y trend. | EstadisticasPage | ui, hooks, lib, domain | no | ok |
| `src/components/stats/StatsMoreData.tsx` | Bloque “Más datos” de Stats C1: colapsable, con una hairline y chevron. | EstadisticasPage | — | no | ok |
| `src/components/stats/StatsRangeBar.tsx` | Barra de rango única de Stats C1: reemplaza los chips por sección del mockup. | EstadisticasPage | ui | no | ok |
| `src/components/stats/TabErrorBoundary.tsx` | Fallos recuperables por tab lazy (F103/T8-R3): un chunk que no resuelve en la primera visita offline no debe tumbar el boundary ancestr… | EstadisticasPage | ui | sí | ok |
| `src/components/stats/VolumeByMuscleChart.tsx` | VolumeByMuscleChart: barras horizontales de volumen por grupo muscular con ChartCard y drill-down. | EstadisticasPage | ui, hooks, i18n, domain | no | ok |
| `src/components/stats/VolumeByMuscleDonut.tsx` | VolumeByMuscleDonut: dona de reparto de volumen con ChartCard, centro animado y leyenda interactiva. | EstadisticasPage | ui, hooks, i18n, domain | no | ok |
| `src/components/stats/VolumeRangeChart.tsx` | VolumeRangeChart: barras de volumen semanal con ChartCard, stats animados, comparativa y goal line. | EstadisticasPage | ui, hooks, lib, domain | no | ok |

#### `src/components/steps/` (21 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/steps/HealthSyncBanner.tsx` | Banner de estado del puente de salud para estados visibles (syncing/denied/error). | StepsPage | ui, ⚠data | no | ok (importa solo tipos de data) |
| `src/components/steps/StepAchievements.tsx` | Logros de pasos en /pasos: fila hairline con medallones y conteo. | StepsPage | ui, domain | no | ok |
| `src/components/steps/StepActivityCalendar.tsx` | Calendario de actividad mensual de /pasos con intensidad dorada y estrella de meta. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepChartSection.tsx` | Sección de gráfica de /pasos sin tarjeta: eyebrow, meta, valor grande, gráfico y footer. | StepsPage | — | no | ok |
| `src/components/steps/StepCircularProgress.tsx` | Anillo de progreso circular del contador de pasos (dirección C): trazo fino dorado, número en blanco y meta en muted. | StepsPage | lib, domain | no | ok |
| `src/components/steps/StepDailyChallenge.tsx` | Reto diario de /pasos (dirección C): fila hairline, barra fina y progreso contra la meta real del usuario (no un 10k fijo). | StepsPage | lib, domain | no | ok |
| `src/components/steps/StepEmptyState.tsx` | Estado vacío honesto de /pasos: línea punteada, título, explicación corta y una acción ghost opcional. | StepsPage | — | no | ok |
| `src/components/steps/StepGoalSheet.tsx` | Sheet de meta diaria de /pasos: input entero, rango 1.000–50.000, atajos y validación visible. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepHero.tsx` | Héroe de /pasos: anillo, pasos de hoy, edición de meta y tiempo caminando estimado. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepManualSheet.tsx` | Sheet de alta manual de /pasos: reemplaza el total de hoy (no suma) y no crea detalle horario. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepMonthChart.tsx` | «Mes por día» (dirección C): área diaria del mes seleccionado, con línea de meta y corte en hoy para el mes vigente. | StepsPage | ui, hooks, lib, domain | no | ok |
| `src/components/steps/StepOptionsSheet.tsx` | Menú de acciones poco frecuentes de /pasos. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepSheet.tsx` | Bottom sheet compartido de /pasos (dirección C): scrim, foco inicial, trampa de Tab, Escape y bloqueo del scroll del fondo. | StepsPage | hooks | sí | duplicado: shell sheet propio (vs ui/BottomSheet) |
| `src/components/steps/StepStats.tsx` | Fila de 3 stats de /pasos (dirección C): distancia, calorías y racha en columnas con separadores hairline. | StepsPage | lib, domain | no | ok |
| `src/components/steps/StepSyncStatus.tsx` | Línea compacta de estado del sistema de salud cuando el permiso ya está concedido. | StepsPage | — | no | ok |
| `src/components/steps/StepTodayChart.tsx` | «Hoy por hora» (dirección C): área real de pasos por hora. | StepsPage | ui, hooks, lib, domain | no | ok |
| `src/components/steps/StepWeekChart.tsx` | Gráfica semanal de /pasos (dirección C): barras por día de la semana actual, sin tarjeta, con línea de meta y estado vacío. | StepsPage | ui, hooks, lib, domain | no | ok |
| `src/components/steps/StepWeekStrip.tsx` | Mini calendario semanal de /pasos (dirección C): 7 días de la semana actual. | StepsPage | ui, lib, domain | no | ok |
| `src/components/steps/StepYearChart.tsx` | «Año por mes» (dirección C): 12 barras del año calendario. | StepsPage | ui, hooks, lib, domain | no | ok |
| `src/components/steps/stepSeries.ts` | Moldes puros de datos del dashboard de pasos (F84b): convierten los registros del hook en series listas para los gráficos. | StepsPage | domain | sí | ok |
| `src/components/steps/todayEmptyCopy.ts` | F136.2 — el vacío del detalle por hora elige el copy según la fuente real del dato. | StepsPage | domain | sí | ok |

#### `src/components/strength/` (2 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/strength/StrengthGauge.tsx` | Estándares de fuerza: gauge compacto de bandas + marcador. | EstadisticasPage | ui, domain | no | ok |
| `src/components/strength/gaugeLayout.ts` | Layout puro del gauge de fuerza (F104.2): sin React para poder testearlo. | EstadisticasPage | domain | sí | ok |

#### `src/components/supplements/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/supplements/AddSupplementSheet.tsx` | Sheet de alta de suplemento (F132.6): nombre, dosis y frecuencia segmentada. | SupplementsPage | ui, i18n, domain | sí | ok |
| `src/components/supplements/SupplementRow.tsx` | Fila de suplemento (F132.6): check de 44 px, nombre, dosis y frecuencia en eyebrow; verde solo cuando está tomado. | SupplementsPage | i18n, domain | sí | ok |
| `src/components/supplements/SupplementsHero.tsx` | Héroe de Suplementos (F132.6): adherencia de hoy con barra fina. | SupplementsPage | domain | sí | ok |

#### `src/components/timer/` (4 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/timer/TimerConfigSheet.tsx` | F132.2/Q4 — configuración del timer custom en bottom sheet (Nocturno). | TimerPage | ui, domain | no | ok |
| `src/components/timer/TimerDisplay.tsx` | Valor numérico compartido por los temporizadores (F96, D1). | EntrenamientoPage, SesionPage | lib | no | ok |
| `src/components/timer/TimerRing.tsx` | Anillo de progreso compartido por descanso, rondas y calentamiento (F96, D1). | EntrenamientoPage, SesionPage (+1) | domain | no | ok |
| `src/components/timer/WorkoutTimer.tsx` | F132.2/Q4 — timer de entrenamiento Nocturno: un solo anillo de 214 px, tiempo/fase, stats, chips de modo y custom en bottom sheet. | TimerPage | ui, hooks, lib, domain | no | ok |

#### `src/components/tour/` (4 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/tour/SectionTipHost.tsx` | F101: tips de primera vez por apartado — tarjeta breve, una vez por sección. | shell (global) | hooks, store, i18n, domain | no | ok |
| `src/components/tour/TourHost.tsx` | F101: host del tour — dispara el arranque automático (una vez, tras el setup) y monta el overlay. | shell (global) | ui, hooks, store, domain | no | ok |
| `src/components/tour/TourOverlay.tsx` | F101: tour guiado de la app — atenúa la pantalla, resalta el ancla del paso (data-tour) y muestra el globo con la explicación. | shell (global) | ui, hooks, store, i18n, domain | no | ok |
| `src/components/tour/useTourAnchor.ts` | F101: espera el ancla del paso (data-tour) y devuelve su rect en viewport. | shell (global) | — | no | fuera de lugar (baja): hook dentro de components |

#### `src/components/ui/` (17 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/ui/BackLink.tsx` | Enlace de retroceso con flecha hacia la izquierda, reutilizable en fichas y detalles. | global (37 páginas) | lib | sí | ok |
| `src/components/ui/BottomSheet.tsx` | Bottom sheet modal del catálogo: backdrop, Escape y foco inicial en el panel. | AchievementsPage, EntrenamientoPage (+7) | hooks | sí | ok |
| `src/components/ui/Button.tsx` | Botones del sistema GymLab: una sola fuente de verdad para CTAs y acciones secundarias. | global (17 páginas) | — | no | ok |
| `src/components/ui/Chip.tsx` | Chip de filtro con estado activo reflejado en aria-pressed (usado en catálogo y guías). | EjerciciosPage, EntrenamientoPage (+7) | — | no | ok |
| `src/components/ui/ConfirmSheet.tsx` | Hoja de confirmación tipo bottom-sheet: sustituye a window.confirm con el lenguaje visual del tema. | EntrenamientoPage, EntrenarPage (+3) | ui, hooks | sí | ok |
| `src/components/ui/DecimalInput.tsx` | Input decimal controlado y reutilizable. | global (18 páginas) | domain | sí | ok |
| `src/components/ui/EmptyDayToast.tsx` | Toast informativo de cancelación del inicio (F99.1/R4): se auto-oculta y no ofrece acciones (role="status", lenguaje visual de UndoToas… | EntrenarPage | — | no | duplicado: toast propio vs UndoToast |
| `src/components/ui/EmptyState.tsx` | Estado vacío reutilizable: contenedor punteado con icono/título/mensaje/acción opcionales. | global (15 páginas) | — | no | ok |
| `src/components/ui/FilterChips.tsx` | Píldoras de filtro reutilizables: chip individual y grupo de selección exclusiva (con deselección). | AchievementsPage, GrasaCorporalPage (+3) | — | no | ok |
| `src/components/ui/HScroll.tsx` | Contenedor de scroll horizontal con soporte de arrastre con ratón/dedo (drag-to-scroll). | EjerciciosPage, EntrenamientoPage (+7) | hooks | no | ok |
| `src/components/ui/InfoTip.tsx` | Botón «?» que abre un popover flotante con una breve explicación. | AjustesPage, CuerpoPage (+7) | ui, hooks, i18n | no | ok |
| `src/components/ui/InstallBanner.tsx` | Aviso para instalar la app como PWA, ocultable por el usuario. | EntrenarPage | ui, hooks | no | ok |
| `src/components/ui/Loader.tsx` | Pantalla de carga a pantalla completa con icono de mancuerna pulsante. | shell (global) | — | no | ok |
| `src/components/ui/ProgressRing.tsx` | Anillo de progreso SVG circular que refleja un porcentaje (0-100). | EntrenarPage | — | no | ok |
| `src/components/ui/TabNav.tsx` | Tabs internos (TabNav): barra de pestañas con subrayado animado por CSS (translateX del indicador) y transición slideOut/slideIn del co… | EntrenarPage, EstadisticasPage (+1) | hooks, lib | no | ok |
| `src/components/ui/UndoToast.tsx` | Toast flotante para deshacer la última eliminación durante una sesión activa. | EjercicioDetailPage, EjerciciosPage (+2) | hooks, store | no | duplicado (par con EmptyDayToast; conservar como base) |
| `src/components/ui/popoverPosition.ts` | Geometría pura del popover de InfoTip: calcula top/left (fixed) y la altura máxima para que quepa dentro del viewport, con flip y clamp. | AjustesPage, CuerpoPage (+7) | — | sí | ok |

#### `src/components/warmup/` (1 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/warmup/WarmupFlow.tsx` | Flujo de calentamiento guiado: ejercicios dinámicos con temporizador. | EntrenamientoPage, SesionPage | ui, hooks, lib, domain | no | ok |

#### `src/components/workout/` (26 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/components/workout/CardioTracker.tsx` | CardioTracker: UI en tiempo real para tracking de cardio con GPS (solo web) o acelerómetro. | EntrenamientoPage, SesionPage | hooks | no | sospechoso: formatTime/formatPace locales; unidades hardcodeadas |
| `src/components/workout/ExerciseActionsSheet.tsx` | F132.2/B2 — acciones del ejercicio concentradas en un solo ⋯: técnica, calentamiento, finalizar y quitar. | EntrenamientoPage, SesionPage | ui | no | ok |
| `src/components/workout/ExerciseBlock.tsx` | Bloque de ejercicio de la sesión activa: cabecera con PR y acciones, tabla de series y controles. | EntrenamientoPage, SesionPage | ui, store, domain | sí | sospechoso: 391 L |
| `src/components/workout/ExerciseBlockHeader.tsx` | Cabecera del bloque de ejercicio (F144.8b3): nombre, PR, deload, notas y acciones. | EntrenamientoPage, SesionPage | domain | no | ok |
| `src/components/workout/ExercisePicker.tsx` | Selector a pantalla completa para añadir ejercicios a la sesión: búsqueda, filtros, favoritos, recientes y lista virtualizada. | EntrenamientoPage, ObjetivosPage (+2) | ui, hooks, domain | no | ok |
| `src/components/workout/ExercisePickerRow.tsx` | Fila individual del selector de ejercicios (F144.8b): cuerpo→ficha, «+»→alta y favorito. | EntrenamientoPage, ObjetivosPage (+2) | ui, i18n, domain | no | ok |
| `src/components/workout/PlateCalculatorModal.tsx` | Modal que calcula qué discos cargar por lado para alcanzar un peso objetivo (calculadora de discos). | CalculadorasPage, EntrenamientoPage (+1) | ui, hooks, domain | no | duplicado: modal propio vs BottomSheet |
| `src/components/workout/PlateLine.tsx` | Desglose de discos inline por serie (F155.4/F155.6): set estándar o inventario del usuario. | EntrenamientoPage, SesionPage | ui, hooks, domain | sí | ok |
| `src/components/workout/RestAlertNotice.tsx` | Aviso no bloqueante de la alerta de descanso: permisos/exactitud Android y techo de la web. | EntrenamientoPage, SesionPage | domain | no | ok |
| `src/components/workout/RestTimer.tsx` | Descanso en dos piezas: barra fija (idle/corriendo) y sheet de opciones. | EntrenamientoPage, SesionPage | ui, hooks, store, lib, domain | no | ok |
| `src/components/workout/RestTimerOptions.tsx` | Hoja de opciones del descanso (F144.8b2): modo Auto, presets y alertas. | EntrenamientoPage, SesionPage | ui, domain | sí | ok |
| `src/components/workout/SessionActionsSheet.tsx` | F132.2/B2 — acciones de sesión desde el ⋯ del header. | EntrenamientoPage, SesionPage | ui | no | ok |
| `src/components/workout/SessionCarousel.tsx` | Carrusel horizontal de la sesión activa: un slide por grupo (ejercicio suelto o superserie) con indicador y auto-avance al siguiente gr… | EntrenamientoPage, SesionPage | ui, store, domain | sí | ok |
| `src/components/workout/SessionCarouselIndicator.tsx` | Indicador V2 del carrusel: contador «N de M» (slide en reposo) + barra segmentada por grupo. | EntrenamientoPage, SesionPage | store, domain | sí | ok |
| `src/components/workout/SessionCarouselSlide.tsx` | Slide del carrusel de sesión (F120/CAR-1): un componente memoizado por grupo con comparador sobre IDENTIDADES, no sobre el objeto `grou… | EntrenamientoPage, SesionPage | ui, store, domain | sí | ok |
| `src/components/workout/SessionProgress.tsx` | F132.2/B2 — línea de progreso + stat row de la sesión activa. | EntrenamientoPage, SesionPage | domain | no | sospechoso: clave i18n inexistente (L56) |
| `src/components/workout/SessionSummaryView.tsx` | F132.2 — resumen post-entreno Nocturno: héroe volumen, stat row hairline y UNA acción primaria. | EntrenamientoPage, SesionPage | ui, hooks, domain | no | sospechoso: 6 as any/never; clave i18n inexistente (L101) |
| `src/components/workout/SessionVerdicts.tsx` | Veredictos de la próxima sesión (F155.3). | EntrenamientoPage, SesionPage | hooks, domain | sí | ok |
| `src/components/workout/SetRow.tsx` | F132.2/B2 — fila de una sola línea: # · peso/duración · reps/distancia · [RPE] · [RIR] · check. | EntrenamientoPage, SesionPage | ui, store, lib, domain | sí | sospechoso: calcPace local duplica domain/cardio; 341 L |
| `src/components/workout/SuggestionChip.tsx` | Chip compacto de sugerencia en vivo dentro del bloque de ejercicio (F98.2). | EntrenamientoPage, SesionPage | lib, domain | sí | ok |
| `src/components/workout/WorkoutDetail.tsx` | F132.2/Q2 — detalle de una sesión guardada: héroe de volumen, stat row y bloques hairline. | SesionPage | ui, hooks, i18n, lib, domain, ⚠data | no | sospechoso: UI→data directo (workoutDeletion); 216 L |
| `src/components/workout/WorkoutExerciseBlock.tsx` | F132.2/Q2 — fila de ejercicio read-only del detalle guardado: hairline, sin tarjeta. | SesionPage | lib, domain | sí | ok |
| `src/components/workout/WorkoutNotePanel.tsx` | Panel editable de la nota de sesión (F84): única fuente Workout.notes. | SesionPage | ui, hooks | sí | ok |
| `src/components/workout/plateLabels.ts` | Etiquetas compartidas del desglose de discos (F155.6): una sola forma de decir el faltante. | CalculadorasPage, EntrenamientoPage (+1) | domain | no | ok |
| `src/components/workout/setTableColumns.ts` | F132.2/B2 — grilla compartida entre el header del ejercicio y cada serie. | EntrenamientoPage, SesionPage | — | no | ok |
| `src/components/workout/useExercisePickerData.ts` | Datos y derivaciones del selector de ejercicios (F144.8b): catálogo, filtros, favoritos, recientes y secciones alfabéticas. | EntrenamientoPage, ObjetivosPage (+2) | hooks, i18n, domain | sí | fuera de lugar: hook dentro de components |

### 1.4 `src/hooks/**` — 100 archivos

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/hooks/useAchievementProgress.ts` | Facade de /logros sobre la capa única de datos: sin consultas ni derivación propias (stats/progreso vienen del proveedor montado en App… | AchievementsRoute | hooks, domain | no | ok |
| `src/hooks/useAchievements.ts` | Hook reactivo de logros (F158/T5): consume la capa única de datos y, cuando hay datos nuevos, evalúa candidatos de claim y persiste SOL… | shell (global) | hooks, domain, data | sí | ok |
| `src/hooks/useAchievementsData.tsx` | Capa única de datos de logros: fan-out de liveQueries y stats/progreso compartidos por contexto. | AchievementsRoute, AjustesPage (+9) | hooks, domain, data | sí | sospechoso: 291 L; provider con fan-out de repos |
| `src/hooks/useActiveProgram.ts` | Hook que expone el programa de entrenamiento activo y su rutina asociada. | CalendarioPage, EntrenamientoPage (+7) | data | no | ok |
| `src/hooks/useActiveSession.ts` | Lógica de la sesión activa: estado, guardas de salida/back, acciones de serie/ejercicio y guardado. | EntrenamientoPage, SesionPage | hooks, store, lib, domain | no | sospechoso: 421 L; mezcla flujo/guardas/guardado; window.alert |
| `src/hooks/useAgePrefill.ts` | Pre-rellena la edad de una calculadora desde el perfil solo cuando no hay valor guardado (o editado) en esa página, para no pisar lo qu… | CaloriasPage, GrasaCorporalPage | hooks | no | ok |
| `src/hooks/useAvatar.ts` | Hook del avatar de perfil: lee y guarda `meta.avatarUri` (URL HTTPS o dataURL). | MasPage, PerfilPage | data | no | ok |
| `src/hooks/useBenchmarkResults.ts` | Hook que consulta los resultados de benchmark tests de fuerza. | EstadisticasPage | hooks, domain, data | no | ok |
| `src/hooks/useBlockSuggestions.ts` | Sugerencia en vivo por bloque (F98.2): el motor F63 se calcula UNA vez a nivel de página y se reparte como Map<exerciseId, SessionSugge… | EntrenamientoPage, SesionPage | domain | sí | ok |
| `src/hooks/useBodyMeasurements.ts` | Hook que gestiona las medidas corporales registradas por día (cuello, bíceps, cintura, etc.). | EstadisticasPage, MedidasCorporalesPage | hooks, lib, domain, data | no | ok |
| `src/hooks/useBodyProfile.ts` | Datos personales que el onboarding dejó en el perfil, listos para precargar calculadoras y medidas: edad, altura, sexo y el último peso… | CaloriasPage, EstadisticasPage (+4) | hooks, domain, data | no | ok |
| `src/hooks/useBodyWeight.ts` | Hook que gestiona el registro de peso corporal por día. | EntrenamientoPage, EntrenarPage (+5) | hooks, lib, domain, data | no | ok |
| `src/hooks/useCardioTracking.ts` | Hook unificado de tracking de cardio: GPS (solo web) o acelerómetro/pedómetro (DeviceMotion API). | EntrenamientoPage, SesionPage | domain | no | sospechoso: watchPosition no guarda id (clearWatch no cancela) |
| `src/hooks/useCatalogAdd.ts` | Alta de un ejercicio desde el catálogo «Ejercicios» (F98.3 / #6). | EjercicioDetailPage, EjerciciosPage | hooks, store, domain, data | sí | ok |
| `src/hooks/useChartEntry.ts` | Hook que anima los elementos SVG de un gráfico Recharts al montar o cuando cambian los datos. | EjercicioDetailPage, EstadisticasPage (+4) | lib | no | ok |
| `src/hooks/useCloseOnEscape.ts` | Cierra un overlay/modal con la tecla Escape (lista keydown en window o document). | global (23 páginas) | — | no | ok |
| `src/hooks/useDataColors.ts` | Colores categóricos de datos de Stats (grupos musculares, composición, etc.) leídos de las variables --color-data-* del tema activo. | EstadisticasPage, GrasaCorporalPage (+2) | — | no | ok |
| `src/hooks/useDebouncedValue.ts` | Hook que retrasa un valor hasta que deja de cambiar, útil para buscadores y entrada de texto. | EjerciciosPage, RutinasPage | — | no | ok |
| `src/hooks/useDragReorder.ts` | Reordenar por arrastre con puntero: estado + handlers sin lógica de datos (la resuelve el padre vía callbacks). | RutinaBuilderPage | — | no | ok |
| `src/hooks/useDragToScroll.ts` | Hook que permite arrastrar horizontalmente (drag) un contenedor con scroll, sin interferir con clics. | EjerciciosPage, EntrenamientoPage (+11) | — | no | ok |
| `src/hooks/useElapsedClock.ts` | F132.2/B2 — reloj vivo de la sesión para el kicker del header. | EntrenamientoPage, SesionPage | domain | no | ok |
| `src/hooks/useElementScrollMemory.ts` | Memoria de scroll de un contenedor interno (F134/T4). | RutinaDetailPage | lib | sí | ok |
| `src/hooks/useExerciseCatalog.ts` | Hook y utilidades de filtrado para el catálogo de ejercicios. | global (17 páginas) | hooks, domain, data | sí | ok |
| `src/hooks/useExerciseDetail.ts` | Hook que reúne los datos de la ficha de un ejercicio: ficha, series registradas y workouts asociados. | EjercicioDetailPage | hooks, data | no | ok |
| `src/hooks/useExerciseFavorites.ts` | Hooks que gestionan favoritos y recientes de ejercicios (persistidos en la tabla meta). | EjercicioDetailPage, EjerciciosPage (+6) | hooks, data | no | ok |
| `src/hooks/useExerciseNote.ts` | Hooks que leen y guardan las notas personales asociadas a un ejercicio. | EjercicioDetailPage, EntrenamientoPage (+1) | data | no | ok |
| `src/hooks/useFactoryReset.ts` | Hook delgado del reset de fábrica (112.1): expone busy/error y dispara el wipe. | AjustesPage | app, data | no | ok |
| `src/hooks/useFinishWorkout.ts` | Hook que persiste la sesión activa del store como workout completado y la reinicia. | EntrenamientoPage, SesionPage | store, domain, data | no | ok |
| `src/hooks/useFoods.ts` | Alimentos (FOOD_SEED + custom de Dexie) con nombre resuelto por i18n. | NutritionPage | domain, data | sí | sospechoso: clave dinámica con as any; FOOD_SEED de domain |
| `src/hooks/useGlobalDragScroll.ts` | Hook global que permite arrastrar con el ratón cualquier contenedor con scroll de la página. | shell (global) | — | no | ok |
| `src/hooks/useGuides.ts` | Hooks que consultan las guías informativas de GymLab. | GuiaDetailPage, GuiasPage | hooks, data | no | ok |
| `src/hooks/useHardwareBack.ts` | Único listener del botón back físico de Android de toda la app. | shell (global) | lib | no | ok |
| `src/hooks/useHealthBackgroundPermission.ts` | Estado del permiso de salud en background para la sección Permisos de Ajustes: consulta sin diálogo, re-chequea al volver del sistema y… | AjustesPage | domain, data | no | ok |
| `src/hooks/useHealthSync.ts` | Estado del sync de pasos de salud para /pasos (F108): se suscribe al controlador global y refresca en modo auto al montar (NUNCA pide p… | StepsPage | data | sí | ok |
| `src/hooks/useHealthSyncHost.ts` | Host global del sync de salud (montado una vez en AppShell): pide el permiso UNA vez cuando el onboarding ya no está visible y refresca… | shell (global) | hooks, data | sí | ok |
| `src/hooks/useInstallPrompt.ts` | Hook que expone el evento beforeinstallprompt para ofrecer instalar la app como PWA. | EntrenarPage | — | no | ok |
| `src/hooks/useLastWorkout.ts` | Hook para repetir el último workout de un día de rutina. | RutinaDetailPage | hooks, data | no | ok |
| `src/hooks/useLiveList.ts` | Hook que consulta una lista reactiva con referencia estable: mientras la query no ha cargado devuelve el mismo array vacío (constante d… | global (31 páginas) | — | no | ok |
| `src/hooks/useLiveSteps.ts` | Estado del widget en vivo para Ajustes › Permisos (F135.5): consulta el puente nativo, lo re-consulta al volver a la app y expone activ… | AjustesPage | data | sí | ok |
| `src/hooks/useLiveStepsLanguage.ts` | F135.4 (S5): la notificación del widget en vivo sigue el idioma elegido en la app: empuja el idioma actual al montar y cada vez que i18… | shell (global) | data | sí | ok |
| `src/hooks/useMeals.ts` | Acciones de comidas (F144.6): la UI no importa mealRepo. | NutritionRoute | data | no | ok |
| `src/hooks/useMetaActions.ts` | Acciones de la tabla meta para la UI (F144.6): la lectura reactiva sigue en useMetaValue; las escrituras entran por este hook para no i… | GrasaCorporalPage, MedidasCorporalesPage (+1) | data | no | ok |
| `src/hooks/useMetaIdFavorites.ts` | Hook genérico de favoritos por ids: lee y alterna una lista de ids en la tabla meta. | EjercicioDetailPage, EjerciciosPage (+7) | hooks, data | no | ok |
| `src/hooks/useMetaValue.ts` | Hook genérico para leer un valor JSON de la tabla meta de forma reactiva. | CaloriasPage, CuerpoPage (+7) | data | no | ok |
| `src/hooks/useMuscleExplorer.ts` | Explorador de músculos (F155.2): conteos por slug y listas de ejercicios principales y secundarios, resueltas con `musclesOf`. | MusculoDetailPage, MusculosPage | hooks, i18n, domain, data | no | ok |
| `src/hooks/useMuscleVolume.ts` | F137 — estado de la sección de volumen muscular: ventana móvil (7/28 días), conteo directo/efectivo, cobertura, señales y grupos que pr… | EstadisticasPage | hooks, domain | no | ok |
| `src/hooks/useNotifications.ts` | Recordatorios: permisos (UI) y AGENDADO por el SISTEMA ÚNICO de notificaciones locales (data/localNotificationsBackend.ts). | AjustesPage | hooks, domain, data | sí | ok |
| `src/hooks/useOnboardingStatus.ts` | Hook que expone el estado del onboarding y los datos que lo condicionan. | shell (global) | domain, data | no | ok |
| `src/hooks/useOverlayBack.ts` | Cierra un overlay con el botón back físico de Android (F134/T1). | global (18 páginas) | lib | no | ok |
| `src/hooks/useOverlayDismiss.ts` | Cierre "de sistema" de un overlay: Escape y botón back físico de Android. | global (18 páginas) | hooks | no | ok |
| `src/hooks/usePRs.ts` | Hook que consulta los récords personales (PRs) registrados. | EjercicioDetailPage, EntrenamientoPage (+6) | hooks, domain, data | no | ok |
| `src/hooks/usePagedList.ts` | Paginación incremental «Ver más» (F93 #5 / F120/PH-3): recorta la lista ya ordenada por el consumidor a `pageSize` visibles y crece de … | PesoCorporalPage, ProgressPhotosPage | — | sí | ok |
| `src/hooks/usePapers.ts` | Hooks que consultan la biblioteca de papers de fitness. | PaperDetailPage, PapersPage | hooks, data | no | ok |
| `src/hooks/usePeriodization.ts` | Planes de periodización: lista reactiva, plan activo y acciones CRUD. | EstadisticasPage, MasPage | data | no | ok |
| `src/hooks/usePhotoRestore.ts` | Recupera la foto si Android mató la app con la cámara abierta (appRestoredResult). | shell (global) | lib, data | no | sospechoso: fecha UTC (toISOString) en vez de domain/dates |
| `src/hooks/usePlanNaming.ts` | Nombres del plan en el idioma de la UI (R3-003): lo que se persiste queda localizado. | PlanificadorPage | i18n, domain | no | ok |
| `src/hooks/useProfile.ts` | Hook que consulta el perfil del usuario de forma reactiva. | EstadisticasPage | data | no | ok |
| `src/hooks/useProfileActions.ts` | Acciones de perfil para la UI (F144.6): el perfil se lee con useProfile; las escrituras entran por este hook para no importar el reposi… | shell (global) | data | no | ok |
| `src/hooks/useProfileAge.ts` | Edad calculada desde meta.birthDate (guardada por el onboarding) para pre-rellenar las calculadoras sin obligar al usuario a repetirla. | CaloriasPage, EstadisticasPage (+5) | hooks, domain | no | ok |
| `src/hooks/useProfileName.ts` | Hook del nombre/alias del perfil: lee y guarda `meta.profileName` (texto plano). | MasPage, PerfilPage | domain, data | no | ok |
| `src/hooks/useProgressPhotos.ts` | F120/PH-1: conteo global en el proveedor y lista completa materializada solo en la pantalla de fotos. | ProgressPhotosCompareRoute, ProgressPhotosRoute | hooks, domain, data | sí | sospechoso: devuelve progressPhotoRepo a la UI |
| `src/hooks/useRecentLoadHistory.ts` | Historial de carga reciente: una consulta acotada por página y promedios por ejercicio. | EjercicioDetailPage, EntrenamientoPage (+1) | hooks, domain, data | sí | ok |
| `src/hooks/useRecoveryScore.ts` | Hook que calcula el score de recuperación combinando racha, journal y días sin entrenar. | EntrenarPage | hooks, domain, data | no | ok |
| `src/hooks/useRestAlert.ts` | Alerta de descanso: sincroniza la notificación local con el deadline y expone el aviso no bloqueante. | EntrenamientoPage, SesionPage | store, domain, data | no | ok |
| `src/hooks/useRestCountdown.ts` | Repintado local del descanso: deriva el restante del deadline y tickea a 1 Hz. | EntrenamientoPage, SesionPage | domain | sí | ok |
| `src/hooks/useRoutineActions.ts` | Acciones de rutina para la UI (F144.6): las lecturas reactivas siguen en useRoutines/useRoutineDetail; las mutaciones entran por este h… | RutinaDetailPage | data | no | ok |
| `src/hooks/useRoutineCoverage.ts` | Cobertura planeada de la rutina que se está editando (F155.1): resuelve los músculos de cada ejercicio con `musclesOf` y agrega todos l… | RutinaBuilderPage | hooks, domain, data | sí | ok |
| `src/hooks/useRoutineDraft.ts` | Borrador de rutina del builder: valores persistidos (F134/T2), carga en modo edición y guardado (crear/actualizar). | RutinaBuilderPage | hooks, store, i18n, domain, data | sí | sospechoso: 303 L |
| `src/hooks/useRoutineExerciseCounts.ts` | Conteo de ejercicios por rutina para el catálogo: una lectura agregada por tabla. | RutinasPage | data | no | ok |
| `src/hooks/useRoutineFavorites.ts` | Hook que gestiona las rutinas marcadas como favoritas (persistidas en la tabla meta). | RutinaDetailPage, RutinasPage | hooks | no | ok |
| `src/hooks/useRoutinePersistence.ts` | Persistencia de un plan generado como rutina propia (F144.6): el page no importa el repo ni la función de persistencia. | PlanificadorPage | data | no | ok |
| `src/hooks/useRoutinePlan.ts` | Arma el plan de rutina compartido por el planificador y el onboarding (F120/ONB-2): lecturas de días/ítems en LOTE (getAllDays/getAllIt… | PlanificadorPage | hooks, domain, data | no | ok |
| `src/hooks/useRoutines.ts` | Hooks que consultan rutinas, sus días e items, enriqueciendo los ejercicios con nombre y slug. | EjercicioDetailPage, EjerciciosPage (+7) | hooks, i18n, domain, data | no | sospechoso: 2 hooks exportados sin consumidores |
| `src/hooks/useScrollRestoration.ts` | Restauración de scroll por pantalla (F134/T4). | AchievementsPage, CalculadorasPage (+8) | lib | sí | ok |
| `src/hooks/useSeo.ts` | Hook que actualiza el SEO on-page (title, description, Open Graph y canonical) por ruta. | global (43 páginas) | i18n | no | ok |
| `src/hooks/useSessionJournal.ts` | Hook que gestiona la bitácora post-entreno (journal de sesión) por workout. | EntrenamientoPage, EntrenarPage (+2) | hooks, lib, data | no | ok |
| `src/hooks/useSessionPhotoData.ts` | Fuente de verdad de la foto de sesión para ambas superficies: el resumen post-guardado (prCount exacto del guardado) y el detalle del h… | EntrenamientoPage, SesionPage | hooks, i18n, domain, data | no | ok |
| `src/hooks/useSessionPreload.ts` | Hook que prepara los datos para iniciar una sesión: últimas cargas y borradores de series. | EjercicioDetailPage, EjerciciosPage (+4) | hooks, store, domain, data | no | ok |
| `src/hooks/useSessionVerdicts.ts` | Adaptador de datos del veredicto (F155.3): junta el plan congelado del workout, las series y el historial, y llama al dominio. | EntrenamientoPage, SesionPage | hooks, i18n, domain, data | sí | ok |
| `src/hooks/useSettings.ts` | Hooks de configuración de la app y de bloqueo de pantalla durante la sesión. | global (17 páginas) | lib, domain, data | sí | ok |
| `src/hooks/useSkinfolds.ts` | Hook que gestiona los registros de pliegues cutáneos para el cálculo de grasa corporal. | EstadisticasPage, GrasaCorporalPage | hooks, lib, domain, data | no | ok |
| `src/hooks/useStartSession.ts` | Hook que inicia sesiones de entrenamiento (libres o desde un día de rutina) con series precargadas. | EjercicioDetailPage, EjerciciosPage (+4) | hooks, store | no | ok |
| `src/hooks/useStepData.ts` | Hook del contador de pasos: hoy, semana, racha, meta y operaciones de escritura. | StepsPage | lib, domain, data | no | ok |
| `src/hooks/useStreak.ts` | Hook que calcula la racha actual de entrenamiento (días consecutivos) desde el dominio. | EntrenamientoPage, SesionPage | hooks, domain, data | no | ok |
| `src/hooks/useSupplements.ts` | Suplementos: siembra el repo, lista reactiva y expone supplementRepo. | SupplementsRoute | data | no | sospechoso: devuelve supplementRepo a la UI |
| `src/hooks/useTelemetryConsent.ts` | Consentimiento de telemetría pseudónima (Ajustes). | AjustesPage | hooks, lib | no | ok |
| `src/hooks/useTheme.ts` | Hook que gestiona el tema claro/oscuro y la paleta de color, sincronizando CSS, localStorage y meta. | AjustesPage | data | no | ok |
| `src/hooks/useThemeColors.ts` | Hook que expone los colores del tema actual como valores reactivos (para gráficos y estilos dinámicos). | EjercicioDetailPage, EstadisticasPage (+4) | domain | no | ok |
| `src/hooks/useTodayHourlySteps.ts` | Pasos de hoy por hora (24 posiciones) para /pasos. | StepsPage | domain, data | no | ok |
| `src/hooks/useTodayMeals.ts` | Comidas de hoy en vivo (Plan A N1): consulta indexada por localDate (mealRepo.getByDate → donde('localDate')) en vez de barrer getAll()… | NutritionRoute | domain, data | no | ok |
| `src/hooks/useTodayStepEntry.ts` | Registro de pasos de hoy en vivo (F84e): consulta indexada por localDate (stepRepo.getByDate → donde('localDate')) en vez de barrer get… | EntrenarPage | domain, data | no | ok |
| `src/hooks/useTourMeta.ts` | F120/W2 (T2): estado de meta del tour en UNA sola suscripción compartida por TourHost y SectionTipHost (antes cada host abría 3-4 liveQ… | shell (global) | domain, data | no | ok |
| `src/hooks/useUrlState.ts` | Estado de pantalla en la URL (F134/T3). | AchievementsPage, CalculadorasPage (+9) | — | sí | ok |
| `src/hooks/useWidgetDeepLinks.ts` | Deep link del widget (F84d): al abrir la app desde el widget, navega a /pasos. | shell (global) | data | sí | ok |
| `src/hooks/useWidgetSyncHost.ts` | Host global (F84d): empuja el snapshot de pasos al widget nativo cuando cambian los datos de hoy o la meta, y al volver a primer plano. | shell (global) | domain, data | sí | ok |
| `src/hooks/useWorkoutNote.ts` | Nota de sesión unificada (F84): vive SOLO en Workout.notes. | EntrenamientoPage, SesionPage | data | sí | ok |
| `src/hooks/useWorkoutSets.ts` | Hook que consulta todas las series registradas (para cálculos globales de volumen y PRs). | CalendarioPage, EntrenarPage (+3) | hooks, data | no | ok |
| `src/hooks/useWorkoutSummary.ts` | Fuente única de los KPIs de entrenamiento derivados (racha, volúmenes, frecuencia, PRs). | EstadisticasPage | hooks, domain | no | ok |
| `src/hooks/useWorkoutVolumes.ts` | Volumen de entrenamiento por workout, derivado de las series (sin columna cacheada). | CalendarioPage, EstadisticasPage | hooks, domain | no | ok |
| `src/hooks/useWorkouts.ts` | Hooks que consultan los workouts guardados y sus series asociadas. | CalendarioPage, EntrenamientoPage (+3) | hooks, data | no | ok |

### 1.5 `src/i18n/**` — 40 archivos

#### `src/i18n/` (3 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/i18n/help.ts` | Registro central de ayudas (F90): mapea cada id al par de claves i18n. | AjustesPage, CuerpoPage (+7) | i18n | sí | ok |
| `src/i18n/index.ts` | Configuración de i18next (react-i18next): sin detección automática. | global (43 páginas) | i18n, domain | sí | ok |
| `src/i18n/tour.ts` | F101: catálogo del tour guiado y de los tips de primera vez. | shell (global) | i18n, domain | sí | ok |

#### `src/i18n/catalog/` (11 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/i18n/catalog/bodyGuidesEn.ts` | Guías EN para medir zonas con cinta y pliegues cutáneos (los labels ya viven en i18n). | GrasaCorporalPage, MedidasCorporalesPage | domain | sí | ok |
| `src/i18n/catalog/curatedExercisesEn.ts` | Traducciones EN de los 52 ejercicios curados (clave = slug ES del seed). | global (23 páginas) | — | no | ok |
| `src/i18n/catalog/en.ts` | Módulo del catálogo EN (overlay en render). | global (23 páginas) | i18n, domain | sí | ok |
| `src/i18n/catalog/exerciseNamesEn.ts` | Nombres EN de los 821 ejercicios del catálogo (clave = externalId del free-exercise-db). | global (23 páginas) | — | no | ok |
| `src/i18n/catalog/exerciseSteps.ts` | Pasos de técnica (ES) por plantilla de instrucción del catálogo. | global (23 páginas) | domain | sí | ok |
| `src/i18n/catalog/exerciseStepsEn.ts` | Pasos de técnica (EN) por plantilla de instrucción ES del catálogo. | global (23 páginas) | domain | sí | ok |
| `src/i18n/catalog/index.ts` | Barrel del catálogo i18n: helpers localize* y overlay EN para datos de catálogo. | global (22 páginas) | i18n, domain | sí | ok |
| `src/i18n/catalog/instructionTemplatesEn.ts` | Instrucciones EN de las plantillas ES del catálogo (las instrucciones del seed son plantillas repetidas; aquí se traducen al inglés cad… | global (23 páginas) | — | no | ok |
| `src/i18n/catalog/papersEn.ts` | Traducciones EN de los 6 papers de la biblioteca (clave = slug ES). | global (23 páginas) | — | no | ok |
| `src/i18n/catalog/routinesEn.ts` | Traducciones EN del catálogo de rutinas y de los nombres de día. | global (23 páginas) | data | sí | sospechoso: i18n importa data/seed (cruce T4/T7) |
| `src/i18n/catalog/supplements.ts` | Nombres por defecto de los suplementos (seed en español) → clave i18n. | SupplementsPage | i18n | sí | ok |

#### `src/i18n/catalog/guidesEn/` (8 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/i18n/catalog/guidesEn/dietas.ts` | Traducciones EN de las guías del seed de dietas. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/entrenamiento.ts` | Traducciones EN de las guías del seed de entrenamiento. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/index.ts` | Barrel EN de guías: agrupa los seeds traducidos por sección. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/leyenda.ts` | Traducciones EN de las guías del seed de leyenda/mitos. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/mujer.ts` | Traducciones EN de las guías del seed de mujer. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/nutricion.ts` | Traducciones EN de las guías del seed de nutrición. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/recuperacion.ts` | Traducciones EN de las guías del seed de recuperación. | global (23 páginas) | i18n | no | ok |
| `src/i18n/catalog/guidesEn/suplementos.ts` | Traducciones EN de las guías del seed de suplementos. | global (23 páginas) | i18n | no | ok |

#### `src/i18n/locales/en/` (9 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/i18n/locales/en/core.ts` | Textos EN del namespace `core` (tipado contra `EsSchema`). | global (43 páginas) | — | sí | ok |
| `src/i18n/locales/en/features.ts` | Textos EN del namespace `features` (tipado contra `EsSchema`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/help.ts` | Catálogo central de ayudas contextuales (F90). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/index.ts` | Raíz del locale EN tipada contra `EsSchema`. | global (43 páginas) | i18n | sí | ok |
| `src/i18n/locales/en/nutrition.ts` | Textos EN del namespace `nutrition` (tipado contra `EsSchema`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/routines.ts` | Textos EN del namespace `routines` (tipado contra `EsSchema`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/stats.ts` | Textos EN del namespace `stats` (tipado contra `EsSchema`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/tour.ts` | F101: guided tour and first-time tips copy (en). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/en/workout.ts` | Textos EN del namespace `workout` (tipado contra `EsSchema`). | global (43 páginas) | — | no | ok |

#### `src/i18n/locales/es/` (9 archivos)

| Archivo | Responsabilidad | Ruta / página que sirve | Importa de | Test | Estado |
|---|---|---|---|---|---|
| `src/i18n/locales/es/core.ts` | Textos ES del namespace `core` (se fusiona en `es`). | global (43 páginas) | — | sí | ok |
| `src/i18n/locales/es/features.ts` | Textos ES del namespace `features` (se fusiona en `es`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/help.ts` | Catálogo central de ayudas contextuales (F90). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/index.ts` | Raíz del locale ES: fusiona namespace y exporta `EsSchema`. | global (43 páginas) | i18n | sí | ok |
| `src/i18n/locales/es/nutrition.ts` | Textos ES del namespace `nutrition` (se fusiona en `es`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/routines.ts` | Textos ES del namespace `routines` (se fusiona en `es`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/stats.ts` | Textos ES del namespace `stats` (se fusiona en `es`). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/tour.ts` | F101: copy del tour guiado y de los tips de primera vez (es). | global (43 páginas) | — | no | ok |
| `src/i18n/locales/es/workout.ts` | Textos ES del namespace `workout` (se fusiona en `es`). | global (43 páginas) | — | no | ok |

## 2. Posibles errores (`path:line` y severidad)

Leyenda: `alta` = bug visible/incorrecto para el usuario o fuga de recursos; `media` = violación de contrato/capa, a11y relevante o deuda que ya rompe algo; `baja` = higiene, consistencia o drift documental.

### 2.1 i18n

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U01 | Clave inexistente `session.repsPesoCorporal` usada en `src/components/workout/SessionProgress.tsx:56` y `src/components/workout/SessionSummaryView.tsx:101`, ambas con `as never`. Los locales solo definen `workout.repsPesoCorporal_one/_other` (`src/i18n/locales/es/workout.ts:58-59`, `src/i18n/locales/en/workout.ts:58-59`). | alta | El resumen/progreso de sesión muestra la clave cruda (o fallback) en ES y EN cuando hay reps a peso corporal; el `as never` oculta el error a TypeScript. |
| U02 | **201 claves definidas en `es` y `en` sin ninguna referencia** en `src/` (7 % de 2 867). Grupos: `perfil` 44 (p. ej. `src/i18n/locales/es/core.ts:1075` `tabResumen`, `:1106` `deloadRecomendado`), `stats` 24 (`src/i18n/locales/es/stats.ts:25` `volumenSem`, `:29` `objetivoAria`, `:183` `weekly`), `quickTemplates` 16 (`src/i18n/locales/es/routines.ts:227`), `home` 15, `calculadoras` 11, `cuerpo` 8, `workout` 8, `ajustes` 7, `session` 6, `weekly` 6, `insights` 6, `pastSelf` 5, `rutinas` 3, y 1–2 en 12 namespaces más (`comun`, `app`, `seo`, `timer`, `terminos`, `privacidad`, etc.). No incluye `nutrition.food.*` (171 claves resueltas dinámicamente con ``t(`nutrition.food.${foodKey}`)`` en `useFoods.ts`). | baja | pesos muertos al mantener ambos idiomas y ruido para buscar claves reales; fácil de podar con test de paridad. |
| U03 | Consistencia de trato: el locale ES usa **tú** de forma consistente (168 usos de `tu`/`tus`, imperativos «Registra/Elige»), con **1 única forma de voseo** en `src/i18n/locales/es/core.ts:164` («si cargás RPE/RIR»). | baja | Inconsistencia de tono en Ajustes › Sugerir carga. |
| U04 | Unidades hardcodeadas fuera de i18n: `src/components/workout/CardioTracker.tsx:130-131` (`km`/`m`), `:139` (`min/km`), `:145` (`kcal`). Resto de textos visibles están en i18n (`<Trans>` de `SummaryStep.tsx:95-98`, `PrivacidadPage.tsx:36`, `TerminosPage.tsx:35` usan fallback de Trans correctamente con clave). | baja | Copy no localizable en EN si se cambia el formato de unidades. |
| U05 | Paridad estructural `es`↔`en`: 2 867 claves en cada uno, 0 faltantes, 0 vacías, 148 valores idénticos (casi todos neutros: kg, kcal, siglas, nombres propios). `src/i18n/index.ts:26-34` tipa `t()` contra `EsSchema` y carga EN lazy. | ok | Base sólida; el problema es U01/U02, no la paridad. |

### 2.2 Capas y acoplamientos UI → data

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U06 | **10 componentes/páginas importan `@/data/*` en runtime** (viola AGENTS «UI → hooks → repositories»): `src/components/settings/DataSection.tsx:8,14-16,25` (`restoreBackup`, `backup`, `importWorkouts`, `importCsv`, `migrationSnapshot`), `ResetInfoSheet.tsx:9` (`backup`), `PreMigrationSnapshotRow.tsx:13` (`migrationSnapshot`), `PermissionsSection.tsx:16,24` (`healthSyncController`, `appSettings`), `NotificationsSection.tsx:6` (`appSettings`), `MuscleCoverageSection.tsx:7` (`exerciseMuscles`), `WorkoutDetail.tsx:19` (`workoutDeletion`), `src/pages/CuerpoPage.tsx:20` (`exerciseMuscles`), `EjercicioDetailPage.tsx:14` (`exerciseMuscles`), `PlanificadorPage.tsx:16` (`routinePersistence`). Solo tipos (aceptable): `SnapshotFailedGate.tsx:7`, `HealthSyncBanner.tsx:7`. | media | Acopla presentación a orquestación de datos y esquiva hooks; el baseline de arquitectura no lo detecta (`uiDb`/`uiRepoBypass` solo miran `db`/repos). |
| U07 | Hooks que **devuelven el repo a la UI**: `src/hooks/useSupplements.ts:14` (`return { supplements, supplementRepo }`) consumido con `supplementRepo.add/update/delete` en `src/pages/SupplementsRoute.tsx:5,9-11`; `src/hooks/useProgressPhotos.ts:17` (`return { progressPhotoRepo }`) consumido con `upsert/delete` en `src/pages/ProgressPhotosRoute.tsx:8,12-15`. | media | Rompe el contrato «la UI no importa el repo» por la puerta trasera: la página vuelve a conocer operaciones de persistencia. |
| U08 | `src/components/settings/DataSection.tsx` concentra flujo de backup/restore/import/migración (284 L), `window.location.reload()` a los 1200 ms (`:94`) y acceso al DOM por id (`document.getElementById('backup-file-input')` `:178`, `import-csv-input` `:233`) en vez de refs; `src/pages/PlanificadorPage.tsx:16,155` importa `planToRoutineDraft` directo. | media | Lógica de negocio y efectos de navegador dentro de un componente de presentación; difícil de testear y de mover a hooks/servicios. |
| U09 | `src/components/calculators/catalog.ts:41,53` persiste «recientes» en `localStorage` desde un módulo de `components/` (fuera de `meta`/ajustes y sin hook). Se considera fuera de lugar (ver §3). | baja | Estado de UI persistido en un lugar atípico; no sigue el patrón `metaRepo`/`useMetaValue` del resto. |

### 2.3 Hooks, efectos, listeners y promesas

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U10 | `src/hooks/useCardioTracking.ts:176` llama `navigator.geolocation.watchPosition(handlePosition, () => {}, …)` pero **no asigna el id devuelto a `watchIdRef`**; `stop()` (`:194-196`) y el cleanup (`:214`) solo hacen `clearWatch(watchIdRef.current)`, que nunca deja de ser `null`. El callback de error además es silencioso (`() => {}`). | media | Fuga de watcher GPS (batería/privacidad) tras cada stop/desmontaje y errores de geolocalización invisibles. |
| U11 | `src/hooks/usePhotoRestore.ts:27` calcula «hoy» con `new Date().toISOString().slice(0, 10)` (fecha **UTC**) en vez de `toLocalDateStr()` de `domain/dates` (regla de negocio: fechas locales `YYYY-MM-DD`). | baja | Alrededor de medianoche puede guardar la foto con la fecha equivocada (mismo tipo de bug H3/H4 de T4). |
| U12 | Auditoría de listeners/intervalos: todos los `addEventListener` tienen su `removeEventListener` (salvo el caso U10 y el `release` del WakeLock en `useSettings.ts:58`, que se libera con el sentinel en `:74`); `setInterval/setTimeout` con limpieza en `useElapsedClock`, `useDebouncedValue`, `useNotifications`, `useAchievements`, `useWorkoutNote`, `useTodayHourlySteps`, `useDragToScroll` (timer de 0 ms sin cleanup, solo muta ref), `WarmupFlow`, `WorkoutTimer`. `useHardwareBack` y `useOverlayBack`/`useCloseOnEscape`/`useOverlayDismiss` forman la pila única de back/Escape. | ok | No se encontraron fugas de listeners más allá de U10. |
| U13 | `src/hooks/useSettings.ts:40-77` mezcla dos hooks independientes (`useSettings` y `useWakeLock`) y `src/hooks/useAchievements.ts:210-216` + `useAchievementsData.tsx:110-123` combinan digests/repos en el mismo archivo que la UI; no es bug, pero complica el test unitario aislado. | baja | Mantenibilidad; separar `useWakeLock.ts` si se ordena `hooks/`. |

### 2.4 Componentes grandes, lógica de negocio y tipos

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U14 | **11 archivos no-i18n superan 300 líneas** (27 más están en 201–300): `src/pages/EjerciciosPage.tsx` (476; `ExerciseRow` en `:43` + virtualización + sticky + filtros + alta en un archivo), `src/pages/EntrenarPage.tsx` (424; 20+ `useMemo` de agregados en `:87-186`), `src/hooks/useActiveSession.ts` (421), `src/components/onboarding/OnboardingWizard.tsx` (403), `src/components/workout/ExerciseBlock.tsx` (391), `src/components/session/SessionImageExport.tsx` (360), `src/pages/PlanificadorPage.tsx` (358), `src/components/workout/SetRow.tsx` (341), `src/pages/RutinaBuilderPage.tsx` (325; `patch: any` en `:28` y `:70`), `src/pages/EntrenamientoPage.tsx` (303), `src/hooks/useRoutineDraft.ts` (303). | media | Mezclan presentación, derivación y estado; AGENTS recomienda archivos <~200 L y componentes <~80 L. |
| U15 | **53 coincidencias `as any`/`as never`** en UI (50 casts reales; 1 comentario), casi todas en `t()` con claves dinámicas. Mayores: `AchievementDetailSheet.tsx` (7: `:41,42,54,70,76,82,89`), `SessionSummaryView.tsx` (6, incluida la clave rota `:101`), `PeriodizationView.tsx` (5: `:146,152,153,171,174`), `DynamicChallenges.tsx` (4: `:102,105,110,113`), `AchievementTile.tsx` (4: `:56,74,84,93`), `QuickTemplates.tsx` (3), `BodyMeasurementsChart.tsx` (3), `BenchmarkTests.tsx` (3), `AchievementMedal.tsx` (3), `FuerzaTab.tsx` (2), `PeriodizationSection.tsx` (2), `SessionProgress.tsx` (1, U01). Existe ya el patrón correcto con mapas `Record<T, I18nKey>` en `components/nutrition/mealTypeMeta.ts` y `components/onboarding/steps/labels.ts`. | media | Los casts anulan el tipado de `EsSchema` y permitieron U01; centralizar mapas tipados elimina la mayoría. |
| U16 | Duplicación de lógica local/dominio: `src/components/workout/SetRow.tsx:48` define `calcPace` local (existe `calcPace` en `domain/cardio.ts`), `src/components/workout/CardioTracker.tsx:17,25` define `formatTime`/`formatPace` locales (existen `lib/duration.ts` y `domain/cardio.ts`), `src/components/benchmark/BenchmarkTests.tsx:24` `LEVEL_LABELS` duplica etiquetas de dominio/i18n, `src/components/frequency/MuscleVolumeView.tsx:29-36` `GROUP_LABEL_KEY` + fallback `muscle.${group}` con `as never`, `src/components/periodization/PeriodizationView.tsx:23` `MESOCYCLE_TYPES` local, `src/components/session/sessionPhotoTemplate.ts:12-16` redeclara `BG/GOLD/FONT` de `sessionTemplates.ts:25-32`. | baja | Drift de formato/etiquetas y tests duplicados; unificar según T4 §3.1 (duración/dominio) y §3 de este doc. |
| U17 | Uso directo de `store` desde componentes/páginas (`useActiveWorkoutStore`, `useEquipmentStore`, `useGoalStore`, `usePlannerStore`, `useTourStore`) en 17 archivos (p. ej. `EntrenarPage.tsx:10`, `EntrenamientoPage.tsx`, `RutinasPage`, `ExerciseBlock.tsx:15-16`, `UndoToast.tsx:5`). | baja | Aceptado por el patrón actual para sesión efímera; conviene documentarlo en PLAN/AGENTS para no confundirlo con bypass de repositorios (cruce T7). |

### 2.5 Accesibilidad estática

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U18 | `src/components/session/TechniqueChecklist.tsx:37` y `:53`: botones de cierre solo icono `<X />` **sin `aria-label`** (únicos 2 de toda la UI); además los paneles (`:33` y `:49`) no tienen `role="dialog"`/`aria-modal` ni usan `useOverlayDismiss` (sin Escape ni back físico). | media | Lector de pantalla anuncia botón sin nombre; overlay no se cierra con teclado/back como el resto. |
| U19 | Inputs/selects sin nombre accesible programático (solo placeholder o texto visual no asociado): `src/components/supplements/AddSupplementSheet.tsx:40,47`, `src/components/nutrition/CustomFoodForm.tsx:78`, `src/components/periodization/PeriodizationView.tsx:143-144`, `src/components/benchmark/BenchmarkTests.tsx:183`, `src/components/benchmark/BenchmarkEvolutionChart.tsx:79`, `src/components/settings/NotificationsSection.tsx:52` (input `time` junto a texto sin `<label htmlFor>` ni `aria-label`). | media | Controles sin nombre accesible; añadir `aria-label`/`<label>` o reutilizar `CalculatorField`/`MeasurementField` que ya lo resuelven. |
| U20 | 13 backdrops `<div onClick>` sin semántica (`BottomSheet.tsx:29`, `ConfirmSheet.tsx:36`, `AchievementModal.tsx:106`, `DaySelectorSheet.tsx:36`, `SessionJournalSheet.tsx:114`, `PhotoSourceSheet.tsx:20`, `AvatarPicker.tsx:102`, `RoutineCoverageSheet.tsx:31`, `ResetConfirmSheet.tsx:29`, `ResetInfoSheet.tsx:50`, `RestoreModeSheet.tsx:29`, `StepSheet.tsx:58`, `PlateCalculatorModal.tsx:48`). Todos (salvo TechniqueChecklist, U18) cierran con `useOverlayDismiss`; el backdrop no tiene `role="presentation"`/`aria-hidden` explícito. | baja | Patrón repetido fuera del componente base; centralizar en `BottomSheet` resuelve semántica y foco de una vez. |
| U21 | Positivo: **0 `<img>` sin `alt`** en toda la UI; iconos lucide normalmente con `aria-hidden`; `AppShell.tsx:88-96` tiene skip-link; `role="dialog"`/`aria-modal` presentes en los sheets revisados; `aria-pressed` en chips/filtros; textos de error y nav con `aria-label` desde i18n. | ok | La base a11y es buena; los huecos son puntuales (U18–U20). |

### 2.6 Rutas, Site map y navegación

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U22 | `gymlab-app/PLAN.md:622-646` (Site map) está desactualizado: el router (`src/app/router.tsx:59-123`) tiene 44 rutas + `index` y `*`; faltan en el PLAN: `/estadisticas`, `/pasos`, `/wearables`, `/perfil/historial`, `/peso-corporal`, `/musculos`, `/musculos/:slug`, `/guias`, `/guias/:slug`, `/calculadoras/imc`, `/calculadoras/calorias`, `/calculadoras/macros` (solo redirect), `/calculadoras/1rm`, `/calculadoras/agua`, `/calculadoras/conversor`, `/calculadoras/medidas`, `/calculadoras/grasa`, `/calculadoras/navy`, `/ejercicios`, `/ejercicios/:slug`, `/timer`, `/nutricion`, `/suplementos`, `/progreso-fotos`, `/progreso-fotos/comparar`, `/logros`, `/terminos`, `/privacidad`, `/objetivos`, `/papers/:slug`, `/rutinas/planificador`, `/rutinas/:slug/editar`. Todas las rutas del Site map sí existen; **0 enlaces estáticos rotos** (`to`/`navigate`/`backTo`/`href` internos comprobados). La tab bar real (`Entrenar · Rutinas · Estadísticas · Más`, `src/components/layout/TabBar.tsx:18-21`) no coincide con `PLAN.md:644` (`… · Papers · Más`); `AGENTS.md:95-105` también omite rutas. `Comunidad` sigue sin existir (marcada futuro, correcto). | baja | Documentación primaria engañosa para nuevos contribuidores/agentes; no rompe runtime. |
| U23 | 48/48 páginas están ruteadas: 43 carga directa del router + 5 páginas internas (`AchievementsPage`, `NutritionPage`, `ProgressPhotosPage`, `ProgressPhotosComparePage`, `SupplementsPage`) importadas por sus `*Route`. Sin páginas huérfanas ni rutas sin componente. | ok | Cobertura de rutas completa. |

### 2.7 Código muerto y exports sin consumidores

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U24 | Exports sin consumidor en `src/` ni en tests: `src/hooks/useRoutines.ts:109,115` (`useRoutineDayMuscleGroups`, `useRoutineDayItems`), `src/components/routines/routineMeta.ts:19,28` (`OBJECTIVE_ICONS`, `OBJECTIVE_COLORS`), `src/hooks/useAvatar.ts:6` (`AVATAR_META_KEY`, usado solo internamente), constantes de `src/components/ui/popoverPosition.ts` (usadas solo internamente/tests), helpers de `src/components/layout/DeferredMount.tsx` y `src/hooks/useAchievements.ts` (`stepDaysDigest`, `workoutTimesDigest`, `mealProteinByDayDigest`), `useBlockSuggestions.ts`, `useCatalogAdd.ts`, `useHealthSync.ts`, `useHealthSyncHost.ts`, `useRecentLoadHistory.ts`, `useRestCountdown.ts`, `useWorkoutNote.ts` (seams exportados solo para test). | baja | 2 hooks muertos y exports redundantes; los seams de test son aceptables si se documentan como contrato. No hay archivos muertos. |

### 2.8 Estilos y design system

| ID | Hallazgo (`path:line`) | Severidad | Por qué importa |
|---|---|---|---|
| U25 | `src/index.css` (985 L) es el único CSS: `@font-face` self-hosted (`:8-61`), tokens `@theme` (`:64-99`), paletas `html[data-palette=…]` (`:180-320`: `gold` base + `energy`, `crimson`, `electric`, `violet`, `gray`), temas `day` (`:149`), utilidades scrollbar oculto (`:103-108`), drag-scroll (`:110`) y `prefers-reduced-motion` (`:847`, `:908`). `PLAN.md:648-670` solo describe tema dual y `--accent` día `#B07F2E`, mientras `src/index.css:153` define `#7a4f10`; el diseño real ya es multi-paleta. | baja | Drift entre documentación de diseño y código; mantener `docs/DESIGN.md` como fuente única y actualizar PLAN. |
| U26 | No hay `src/styles/` ni `src/assets/`; fuentes en `public/fonts` y portadas en `public/images` (fuera de alcance T3, referenciadas desde `src/index.css` `:10-58` y `EntrenarPage.tsx:199-203`). | baja | Un solo archivo CSS grande es aceptable hoy; si crece, dividir en `src/styles/{tokens,palettes,base,utilities}.css` (no ejecutado). |

## 3. Duplicados / mismo propósito (S9) y archivos fuera de lugar (S3) — propuesta no ejecutada

### 3.1 Duplicados / mismo propósito (S9)

| Grupo | Archivos actuales | Problema | Estructura unificada propuesta |
|---|---|---|---|
| **Sheets/modales** | `ui/BottomSheet.tsx`, `ui/ConfirmSheet.tsx` + shell propio en `achievements/AchievementModal.tsx`, `home/DaySelectorSheet.tsx`, `journal/SessionJournalSheet.tsx`, `photos/PhotoSourceSheet.tsx`, `profile/AvatarPicker.tsx`, `routines/RoutineCoverageSheet.tsx`, `routines/RoutineDestinationSheet.tsx`, `settings/ResetConfirmSheet.tsx`, `settings/ResetInfoSheet.tsx`, `settings/RestoreModeSheet.tsx`, `steps/StepSheet.tsx`, `workout/PlateCalculatorModal.tsx`, `session/TechniqueChecklist.tsx` | 13 implementaciones repiten backdrop, panel, z-index, foco inicial y/o `useOverlayDismiss` (y TechniqueChecklist además omite diálogo/Escape). Distinto z-index y estilos entre `z-[100]/[120]/[130]`. | `components/ui/BottomSheet.tsx` como única base (props `variant: 'sheet' | 'center' | 'full'`, `zIndex` y `title`/`aria-labelledby`), con `ConfirmSheet` como wrapper declarativo; migrar los 13 a la base y dejar el contenido específico en cada carpeta. `StepSheet` desaparece (usar `BottomSheet`). |
| **Toasts** | `ui/UndoToast.tsx`, `ui/EmptyDayToast.tsx` | Dos toasts con temporizador propio, mismo posicionamiento/lenguaje visual; `EmptyDayToast` duplica markup. | `components/ui/Toast.tsx` (auto-cierre configurable + acción opcional, `role="status"`); `UndoToast` pasa a wrapper del store y `EmptyDayToast` a `<Toast>` sin acción. |
| **Filas de métricas** | `charts/StatRow.tsx` (animada + trend), `charts/StatsStatRow.tsx` (grilla hairline), `home/HomeStatRow.tsx` (3 métricas hardcodeadas) | Tres filas de stats con propósitos casi iguales; `HomeStatRow` fija labels/formato de home. | Mantener `charts/StatRow.tsx` para métricas animadas con trend; unificar `StatsStatRow` + `HomeStatRow` en `components/ui/StatGrid.tsx` (items `{value, label, color?}` con formatter/units), y usar `HomeStatRow` como composición de `StatGrid`. |
| **Ritmo/tiempo** | `workout/SetRow.tsx:48` `calcPace`, `workout/CardioTracker.tsx:17,25` `formatTime`/`formatPace` | Duplican `domain/cardio.ts:calcPace` y `lib/duration.ts` (T4 H7). | `lib/duration.ts` con `formatClock`/`formatPace` (o `formatPaceMinPerKm`) y reutilizar `domain/cardio.ts` para el cálculo; borrar copias locales. |
| **Etiquetas de dominio en UI** | `benchmark/BenchmarkTests.tsx:24` `LEVEL_LABELS`, `frequency/MuscleVolumeView.tsx:29-36` `GROUP_LABEL_KEY`, `periodization/PeriodizationView.tsx:23` `MESOCYCLE_TYPES`, `routines/routineMeta.ts` (`OBJECTIVE_ICONS/COLORS`), `body/fatigueLabels.ts`, `body/muscleLabels.ts`, `onboarding/steps/labels.ts`, `nutrition/mealTypeMeta.ts`, `settings/SettingsUI.tsx:135` `PALETTE_LABELS` | Cada componente re-declara mapas de etiquetas/claves i18n; los no mapeados usan `as any`/`as never`. | Un solo módulo `src/i18n/labels.ts` (o `src/i18n/labels/{domain}.ts`) con `Record<DomainUnion, I18nKey>` + iconos/colores por dominio; todos los `t()` de claves dinámicas pasan por el mapa tipado (elimina U15). |
| **Constantes de canvas** | `session/sessionTemplates.ts:25-32`, `session/sessionPhotoTemplate.ts:12-16` | Paleta/fuente canshare (`BG`, `GOLD`, `FONT`) redeclaradas en dos archivos de export de imagen. | `components/session/canvasTheme.ts` (o `lib/sessionImage/theme.ts`) con `BG`, `PANEL`, `GOLD`, `WHITE`, `MUTED`, `FONT` y `fitText`; ambos templates lo importan. |
| **Lectura de colores CSS** | `hooks/useThemeColors.ts`, `hooks/useDataColors.ts` | Dos hooks casi idénticos que leen CSS vars (`getComputedStyle`) con fallbacks y listener de tema. | Helper común `useCssColorVars(names, fallbacks)` en `hooks/` y dos hooks finos sobre él (opcional, no urgente). |
| **Rutas wrapper** | `pages/NutritionRoute.tsx`, `SupplementsRoute.tsx`, `ProgressPhotosRoute.tsx`, `ProgressPhotosCompareRoute.tsx`, `AchievementsRoute.tsx` | Todas repiten el patrón «cargar datos por hook y pasar props a la página». | Mantener (es el patrón lazy del router), pero normalizar el nombre `*Route` → `*Container` o documentar que el wrapper es el contenedor de datos; y devolver acciones en los hooks en vez de exponer repos (U07). |
| **No duplicados reales** | `useMeals` vs `useTodayMeals`, `useBodyWeight` vs `useBodyWeightMutations`, `useHealthSync` vs `useHealthSyncHost`, `useOverlayBack` vs `useHardwareBack`, `AchievementModal` vs `AchievementDetailSheet` | Diferencias reales de responsabilidad (lista vs día indexado; host global vs página; back de Android vs pila de overlays; cola de desbloqueo vs detalle de vitrina). | No consolidar; solo documentar en el JSDoc para evitar futuras fusiones erróneas. |

### 3.2 Archivos fuera de lugar (S3)

| Archivo (`path`) | Por qué está fuera de lugar | Destino propuesto | Severidad |
|---|---|---|---|
| `src/components/calculators/catalog.ts:1-58` | Catálogo de rutas + persistencia `localStorage` dentro de `components/`. | `src/components/calculators/registry.ts` (catálogo puro) + `src/hooks/useRecentCalculators.ts` (o `lib/storage.ts` con clave `gymlab.recentCalculators`). | baja |
| `src/components/workout/useExercisePickerData.ts` | Hook React dentro de `components/workout/`; el resto de hooks viven en `src/hooks/`. | `src/hooks/useExercisePickerData.ts` (y ajustar imports). | baja |
| `src/components/tour/useTourAnchor.ts` | Hook dentro de `components/tour/` (colocalizado, pero rompe la convención de carpeta). | `src/hooks/useTourAnchor.ts` o documentar excepción colocalizada. | baja |
| `src/i18n/catalog/routinesEn.ts:2-3` | i18n importa seeds de `data/seed/routines` (cruce T4/T7). | Extraer nombres/slugs traducibles a un mapa propio de i18n o a `content/` (coordinar con T4 §3.2 y T7). | baja |
| `src/hooks/useFoods.ts:5` | Hook UI importa `FOOD_SEED` desde `domain/nutrition` (seed en dominio; T4 ya propone `data/seed/foods.ts` o `content/`). | Cuando T4 mueva el seed, consumir `data/seed/foods` (o `content/`); el hook conserva la resolución i18n. | baja |
| `src/components/steps/stepSeries.ts` | Moldes puros de datos para gráficos dentro de `components/`; sin React (candidato a test unitario/dominio). | `src/domain/stepsSeries.ts` (o `lib/stepsSeries.ts`) si se quiere reutilizar fuera de UI. | baja |
| `src/components/session/sessionTemplates.ts`, `sessionPhotoTemplate.ts` | Pintado canvas puro (sin React) dentro de `components/session/` junto a componentes React. | Mantener si se acepta como «presentación de imagen»; alternativa `src/lib/sessionImage/` si otros módulos los consumen. | baja |
| `src/index.css` | Único CSS de 985 líneas; no existe `src/styles/`. | Opcional: `src/styles/tokens.css`, `palettes.css`, `base.css`, `utilities.css` importados desde `main.tsx`/`index.css` (no urgente). | baja |
| `src/components/calculators/RecentCalculators.tsx` + `catalog.ts` | Estado de «recientes» en UI (localStorage) en vez de `meta`/ajustes. | Mover la persistencia a `useMetaValue`/`metaRepo` o aceptar localStoragedocumentado como preferencia de dispositivo (no viaja con la cuenta). | baja |

## 4. Lista priorizada de acciones (propuesta, no ejecutada)

### P1 — Alta (corregir primero)

1. **Corregir la clave i18n rota (U01):** reemplazar `session.repsPesoCorporal` por `workout.repsPesoCorporal` en `src/components/workout/SessionProgress.tsx:56` y `src/components/workout/SessionSummaryView.tsx:101`, quitar los `as never` y añadir un test de integridad que falle si un literal `t('...')` no existe en `es`/`en`.
2. **Cerrar la fuga del watcher GPS (U10):** asignar `watchIdRef.current = navigator.geolocation.watchPosition(...)` en `src/hooks/useCardioTracking.ts:176`, limpiar en `stop()`/cleanup y dejar de silenciar el error callback; test con mock de `geolocation`.
3. **Cerrar el bypass UI→data (U06/U07/U08):** extraer hooks/servicios (`useBackupRestore`, `useAppPermissions`, `useExerciseMuscles`, `useRoutinePersistence` ya existe) o pasar props desde contenedores; devolver acciones en `useSupplements`/`useProgressPhotos` en vez del repo; añadir al `architecture-audit` la métrica `ui→data` para que no crezca.
4. **Unificar la base de sheets/modales (U18/U20, S9):** migrar los 13 shells propios a `ui/BottomSheet`/`ConfirmSheet` con una variante centrada; resolver de paso `role="dialog"`, `aria-modal`, Escape/back y nombres accesibles de `TechniqueChecklist`.

### P2 — Media (ordenar y reducir deuda)

5. **A11y de formularios (U19):** añadir `aria-label`/`<label>` a los inputs/selects de `AddSupplementSheet`, `CustomFoodForm`, `PeriodizationView`, `BenchmarkTests`, `BenchmarkEvolutionChart` y `NotificationsSection` (o reutilizar `CalculatorField`/`DecimalInput`/`MeasurementField`).
6. **Mapa tipado de claves dinámicas (U15):** crear `src/i18n/labels.ts` (o por dominio) con `Record<Union, I18nKey>` y eliminar los ~50 `as any`/`as never` en `t()`; conectar también `useFoods.ts` y `useProgressPhotos`/`useSupplements`.
7. **Podar i18n (U02/U03/U04):** eliminar las 201 claves sin uso (empezando por `perfil`, `stats`, `quickTemplates`, `home`, `calculadoras`), corregir el voseo de `core.ts:164`, mover `min/km`/`kcal`/`km`/`m` a claves o formateadores; mantener el test de paridad es/en.
8. **Dividir archivos >300 L (U14):** `EjerciciosPage` (extraer `ExerciseRow`/sticky/filtros a subcomponentes+hook), `EntrenarPage` (mover agregados a `useHomeSummary`), `useActiveSession`, `OnboardingWizard`, `ExerciseBlock`, `SessionImageExport`, `PlanificadorPage`, `SetRow`, `RutinaBuilderPage` (tipar `patch` en vez de `any`), `useRoutineDraft`.
9. **Unificar lógica duplicada (U16):** borrar `calcPace`/`formatTime`/`formatPace` locales usando `domain/cardio.ts` + `lib/duration.ts`; reemplazar `LEVEL_LABELS`, `GROUP_LABEL_KEY`, `MESOCYCLE_TYPES` por el mapa tipado de etiquetas; compartir tema de canvas (`sessionPhotoTemplate`).
10. **Fechas locales (U11):** cambiar `usePhotoRestore.ts:27` a `toLocalDateStr()` y revisar cualquier otro `toISOString` de UI.
11. **Limpiar exports muertos (U24):** retirar `useRoutineDayMuscleGroups`/`useRoutineDayItems`, `OBJECTIVE_ICONS/COLORS`, `AVATAR_META_KEY` (o hacerlos internos) y documentar los seams exportados solo para tests.

### P3 — Baja (higiene y documentación)

12. **Sincronizar documentación (U22/U25):** actualizar `PLAN.md` › Site map (44 rutas + `index` + `*`), TabBar real (`Entrenar · Rutinas · Estadísticas · Más`) y Design system (6 paletas, `--color-accent` día `#7a4f10`) o delegar en `docs/DESIGN.md`; actualizar la tabla de rutas de `AGENTS.md:95-105`.
13. **Mover archivos fuera de lugar (§3.2):** `calculators/catalog.ts` (+ localStorage), `useExercisePickerData.ts`, `useTourAnchor.ts`, `stepSeries.ts`; coordinar `routinesEn.ts` y `useFoods.ts` con T4/T7.
14. **Toasts y filas de métricas (S9):** unificar `EmptyDayToast`/`UndoToast` en `ui/Toast` y `HomeStatRow`/`StatsStatRow` en `ui/StatGrid`.
15. **Estilos y pruebas:** evaluar dividir `src/index.css` por tokens/paletas/utilidades; ampliar tests directos donde falta cobertura (páginas 6/48, hooks 25/100, componentes 89/288) priorizando hooks con repositorios y páginas de cálculo (calculadoras, nutrición, estadísticas).

---

*Documento generado en modo auditoría (S5). No se modificó código, config, tests ni git; solo se creó este archivo en `docs/auditoria-2026-12/`. Los duplicados y movimientos de §3 son propuestas no ejecutadas.*
