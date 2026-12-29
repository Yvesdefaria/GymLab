# Fase 160 — Cierre de pendientes (160.B, 160.D, 160.F y §160.P)

Rama `fix/f160-unidades-y-fechas` (apilada sobre `feat/f148-8-reset-cuenta`). Sin push ni merge sin OK del dueño.

## Specs (decisiones del dueño, 2026-12-28)

- **S1**: «Calculadoras y discos en libras»: «Todo sigue la unidad elegida; con libras, los discos usan medidas de gimnasio en libras». Reglas:
  - Con kg elegidos, nada cambia: mismos textos, valores, redondeos y sugerencias.
  - Lo guardado sigue en kg. Lo que el usuario escribe en libras se convierte una sola vez al guardar o calcular; volver a mostrarlo da el mismo número que escribió.
  - Con libras: barra de 45 lb y discos de 45, 35, 25, 10, 5 y 2,5 lb por defecto; los pesos que la calculadora propone se pueden montar con esos discos. El inventario de discos en kg y el de libras son independientes: cambiar de unidad y volver no pierde ninguno. Una copia de seguridad vieja sin inventario en libras se restaura sin error.
  - El conversor lb ↔ kg no cambia. Las fórmulas siguen calculando en kg.
- **S2**: «Un solo sitio, empezando en 1.0.0»: «Se cambia en package.json y la web y Android lo toman de ahí». `versionCode` de Android es otro número (sube con cada envío a Play) y no se toca. iOS no puede leer package.json: una prueba falla si no coincide.
- **S3**: «Sí, en cada propuesta de cambio»: GitHub corre el subconjunto `smoke` en cada pull request.
- **S4**: «Actualizarlas»: `docs/guias/MULTIPLATAFORMA.md` y `REQUISITOS-SO.md` con lo que hay hoy en el proyecto.

## Tasks

- [x] T1 (160.F) libras y fechas locales — `de5f0517`
- [x] T2 (160.F) nombre accesible en 13 campos, ficha de técnica como diálogo que se cierra con Atrás/Escape, y guarda `formFieldNames.test.ts` — `6ba71f68`
- [x] T3 (P2) retirar cuatro hooks sin uso (registro abajo)
- [x] T4 `liveHeartRatePageRender` fallaba de forma intermitente: se precarga el módulo diferido del chip antes de medir (L3)
- [x] T5 (S1) unidades en calculadoras y discos
- [x] T6 (S2–S4) versión única, smoke en CI y guías
- [x] T7 ventanas con envoltorio común, claves de texto con tipo y textos sin uso
- [x] T8 consumidores de la fachada ancha `useAchievementsData`

## Registro de código retirado (T3, 2026-12-28)

**Por qué**: la Ola 3 (07c H4) pasó a una sola lectura compartida. Antes cada pantalla abría su propia consulta viva sobre las mismas tablas, así que un cambio disparaba varias lecturas completas. Tras migrar a los consumidores, estos hooks quedaron «por compatibilidad» sin ninguno. Dejarlos invita a volver a la lectura duplicada.

| Retirado | Qué hacía | Lo sustituye | Se conserva en el mismo archivo |
|---|---|---|---|
| `usePRs()` — `src/hooks/usePRs.ts` | `useLiveList(prRepo.getAll)` + `derivePrIndexes`: `prs`, `bestPrs`, `prMap`, `prByKey`, `prMaxWeight` | `useTrainingStats()`: el proveedor llama al mismo `derivePrIndexes` | `derivePrIndexes`, `usePRsForExercise` |
| `useStreak(daysPerWeek?)` — `src/hooks/useStreak.ts` | `useLiveList(workoutRepo.getAll)` + `calcStreak` | `useTrainingStats()`, con `streakFromWorkouts` (mismo cálculo) | `streakFromWorkouts` |
| `useWorkouts()` — `src/hooks/useWorkouts.ts` | `{ workouts }`, lista completa viva | `useTrainingStats()` | `useWorkout(id)` |
| `useWorkoutSets()` — `src/hooks/useWorkoutSets.ts` | `{ sets }`, todas las series vivas (también incompletas) | `useCompletedSets()` (solo completadas) | `useWorkoutSetsByIds(ids)` |

**Comprobado**: ninguna referencia en `src/` ni en tests salvo la lista de permitidos de `exerciseCatalogSharing.test.ts` (entradas quitadas: si alguien los recrea con `getAll()`, esa prueba falla) y pruebas que ya prohibían usarlos. `tsc`, lint, arquitectura, 3857 tests y 5 e2e.

**Cómo volver atrás**: `git show 6ba71f68:gymlab-app/src/hooks/usePRs.ts` (igual para los otros tres) o revertir el commit `refactor(hooks): remove four unused full-table readers`. Antes de restaurar: un consumidor nuevo que necesite series **incompletas** no las tiene en `useCompletedSets()`; conviene ampliar el proveedor y no reabrir otra lectura completa.

## Registro de textos retirados (T7, 2026-12-29)

**Por qué**: ningún archivo de `src/` ni de `tests/` los pedía, ni directo ni con clave armada por partes; el compilador valida las claves y pasó sin ellos. Quedaron de pantallas ya rediseñadas. **Qué los sustituye**: nada; las pantallas actuales usan otros textos. **Efecto**: el inglés, que se descarga entero al abrir, baja de 126,8 a 124,6 kB. **Cómo volver atrás**: `git log -S"<clave>" -- gymlab-app/src/i18n/locales` da el commit; copiar la línea en `es` y `en`.

| Grupo | Clave: texto en español |
|---|---|
| `comun` | `sinDatos`: Sin datos |
| `achievements` | `stepsTitle`: Logros de pasos |
| `app` | `loading`: Cargando GymLab... |
| `home` | `subtitulo`: Registra series, reps y peso · `eligeRutinaSigueme`: Elige una rutina y síguela · `programaActivo`: Programa activo · `progreso`: Progreso · `ultimoEntreno`: Último entreno · `historialReciente`: Historial reciente · `sinSesiones`: Aún no hay sesiones. · `ultimoPeso`: Último peso registrado · `sesionCorto`: sesión · `calendario`: Calendario · `cuerpo`: Cuerpo · `deloadDescripcion`: Reduce volumen e intensidad esta semana para recuperarte y seguir progresando. · `semanaDeload`: Semana deload · `descanso`: Descanso |
| `home.recovery` | `title`: ¿Entreno hoy? |
| `seo` | `descMacros`: Calcula tu distribución de macros (proteína, carbohidratos y grasas) según tu objetivo con GymLab. |
| `weekly` | `title`: Resumen de la semana · `sessions`: Sesiones · `volume`: Volumen · `trendUp`: ↑ {{pct}}% vs semana pasada · `trendDown`: ↓ {{pct}}% vs semana pasada · `trendStable`: Volumen estable vs semana pasada |
| `plateau` | `title`: Estancamiento · `none`: Sin estancamientos detectados. Sigue así! |
| `pastSelf` | `none`: Registra entrenos y peso para ver tu evolución. · `e1rm`: Fuerza (e1rm) · `weeklyVolume`: Volumen semanal · `weight`: Peso corporal · `summary`: En {{period}} hiciste {{workouts}} entrenos (vs {{pastWorkouts}} antes). |
| `goalSetter` | `title`: Objetivos e1RM |
| `journal` | `energiaDesc`: ¿Cómo de energético te sientes? · `suenoDesc`: ¿Has dormido bien esta noche? · `animoDesc`: ¿Cómo de bien de ánimo estás? · `dolorDesc`: ¿Tienes dolor muscular? · `guardarOk`: Bitácora guardada |
| `quickTemplates` | `new`: Nuevo · `newTitle`: Crear template · `namePlaceholder`: Nombre del template · `descPlaceholder`: Descripción · `exerciseList`: Ejercicios · `warmup`: Calentamiento · `warmupHint`: Toca el icono de fuego para marcar ejercicios de calentamiento · `exerciseName`: Nombre del ejercicio · `addExercise`: Añadir ejercicio · `save`: Guardar template · `delete`: Eliminar template · `builtin`: Predefinido |
| `quickTemplates.exercises` | `burpees`: Burpees · `burpeesDesc`: Salta, flexión, salta de nuevo · `legRaises`: Elevaciones de piernas · `legRaisesDesc`: Sube las piernas acostado |
| `insights` | `volumenAlza`: Volumen al alza esta semana · `alzaCuerpo`: {{pct}}% más que la semana anterior ({{volumen}} {{unidades}}). Sigue así. · `volumenDescenso`: Volumen en descenso · `descensoCuerpo`: {{pct}}% menos que la semana anterior ({{volumen}} {{unidades}}). Mantén la constancia para seguir progresando. · `volumenEstable`: Volumen estable · `estableCuerpo`: {{volumen}} {{unidades}} esta semana. Mantén el ritmo. |
| `challenge` | `done`: ¡Completado! |
| `adaptive` | `title`: Sugerencias adaptativas |
| `technique` | `allChecked`: ¡Todos los puntos verificados! |
| `periodization` | `title`: Periodización · `current`: Mesociclo actual |

## Log

- **L1** (2026-12-28): «vamos a continua por f160». Repaso de solo lectura de qué sigue vigente. Ya resuelto y sin marcar en PLAN: acceso UI→datos, sondas e2e sin asserts, tests Android de plantilla/«Probe», Site map/TabBar, estado global de `healthSyncController`.
- **L2** (2026-12-28): sobre el retiro: «ok, si no tienen uso , hazlo, pero documenta por que lo quitas, que hacia y que lo sustituye, asi en caso de retroceder , se tiene todo el contexto, motivos, etc, despues continua con lo que hacias». **Regla para futuros retiros**: misma tabla y forma de volver atrás.
- **L3** (2026-12-28): T4 falló 2 veces en pasadas completas y nunca aislada, ni con 20 procesos cargando el equipo; la línea exacta no quedó registrada. Causa probable: la primera transformación del módulo diferido agotaba los 10 s de `findByRole` compitiendo con toda la suite. Tras precargarlo, 2 pasadas completas con 3857 bien. Si reaparece, guardar el log antes de repetir.
- **L4** (2026-12-28): decisiones S1–S4 («recomendada» en las cuatro). 2026-12-29: «informame como van los cambios mientras continuas con la tarea»: el resto se hace en primer plano con avisos por paso.
- **L5** (2026-12-29): T5. Fallo encontrado al revisar y corregido: el redondeo en libras imponía 45 lb (barra) como mínimo a todo ejercicio, así que una mancuerna de 15 lb se precargaba con 45. Ahora no hay mínimo; la serie de trabajo repite el peso exacto a media libra y lo calculado va a saltos de 5 lb. En kg, resultados idénticos (`kgParity.test.ts`, valores generados con el código anterior). Siguen en kg a propósito: conversor, «35 ml/kg», umbrales de logros.
- **L6** (2026-12-29): T6. `VERSION_NAME` de Android comprobado en BuildConfig (1.0.0; `VERSION_CODE` sigue en 1). Smoke local: 9/10 en 12 min; `test_achievement_modal` medía el botón a mitad de su animación (31 px = 48 × 0,65), corregido y 3/3. Un test usa `vite preview`, por eso el job compila antes. Sin verificar: el job en GitHub (requiere subir la rama). Las guías no nombran los archivos locales de claves: la protección del entorno bloqueó el comando que los citaba.
- **L7** (2026-12-29): «si subelo pero sin hacer el merge a main, solo push sin prod despues continua con f160 y cuando termines avisame, para la verificacion independiente del borrado por un time out de 45 min, si en ese tiempo no termina la tarea entonces me avisas y vemos como corregirlo». Subidas las 8 ramas; `origin/main` sin cambios.
- **L8** (2026-12-29): T7. `ui/DialogShell.tsx` reúne el envoltorio de 9 diálogos idénticos (HTML comparado antes/después: igual byte a byte). Quedan aparte a propósito: `AvatarPicker` (abre otra ventana dentro), hojas inferiores, celebraciones y pantallas completas. Dos fallos corregidos: con el calentamiento o el tour abiertos, el back de Android actuaba sobre lo que había detrás. `dialogSemantics.test.ts` vigila rol, nombre y cierre de toda ventana. Casts de tipo: 64 → 11 (quedan los de la capa Dexie y datos guardados); `contracts/i18nKey.ts` tipa las claves que declara el dominio.
- **L9** (2026-12-29): T8. `CuerpoPage`, `PerfilHistorialPage` y `useNotifications` pasan a `useTrainingStats`/`useBodyData`: ya no se redibujan con cada paso contado. Siguen en la fachada ancha a propósito `PerfilPage`, `useAchievementProgress` y `useAchievements`, que usan casi todos sus datos. El estado de módulo de `stepsSync` se deja: es una caché de sesión con reinicio propio y probado. La precarga de entrada sube 1,9 kB (650,7/660). **Fuera de esta fase**: iOS (se repara cuando se publique), imágenes repetidas de `public/`, `importCsv` y división del idioma inglés; no afectan al uso.
