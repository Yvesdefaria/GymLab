# Contrato de métricas — GymLab

> **Qué es este documento.** La definición única de cada número que la app muestra o
> persiste. Si una pantalla calcula un número, debe salir de la función listada acá; si
> cambia una fórmula, cambia este contrato y su test en el mismo commit.
>
> **Estado.** 2026-12-24. Cubre los cálculos de entrenamiento, recuperación y salud.
> Los hallazgos abiertos están al final, con la corrección deseada.

---

## Reglas

1. **Un dueño por métrica.** Una función, un archivo, un test. Si hay dos implementaciones,
   una debe desaparecer.
2. **`null` es un valor.** "No hay datos suficientes" no es `0`; la UI puede mostrar "—".
3. **Warmups fuera.** `isWorkingSet` (`domain/setFilters.ts`) es la única definición de
   serie de trabajo: `completed && !isWarmup && weightKg > 0 && reps > 0`.
4. **Hecho vs estimación.** Un PR es un hecho (peso, reps, fecha). El e1RM es una
   estimación derivada; nunca se guarda dentro del récord.
5. **Todo derivado es recomputable.** PRs, volumen, e1RM, fatiga y rachas se pueden
   reconstruir desde `workoutSets` y `workouts`.
6. **El volumen legacy no manda.** `Workout.totalVolume` solo se lee como fallback para
   filas o seeds sin series; si hay series, gana `buildVolumeByWorkout`.

---

## 1. Entrenamiento

| Métrica | Definición | Filtros | Redondeo | Dueño | Pantallas | Test |
|---|---|---|---|---|---|---|
| Serie válida | `completed && !isWarmup && weightKg > 0 && reps > 0` | — | — | `domain/setFilters.ts` | Todas | `setFilters.test.ts` |
| PR | Mayor `weightKg` por ejercicio y reps (1–12) | Serie válida | — | `domain/prs.ts` `detectPRsFromSets` / `bestPRsFromSets` | Sesión, perfil, detalle | `prs.test.ts` |
| e1RM | Brzycki: `w × 36 / (37 − reps)`; `reps = 1 → w`; `reps > 12 → null` | Serie válida | 0,1 kg | `domain/prs.ts` `estimate1RMValue` | Fuerza, calculadora, PR | `prs.test.ts` |
| Volumen de serie | `weightKg × reps` | Serie válida | 1 decimal | `domain/volume.ts` `calcSetVolume` | Sesión | `volume.test.ts` |
| Volumen de entrenamiento | Suma de series válidas | Serie válida | Entero al mostrar | `domain/volume.ts` `calcTotalVolume` / `buildVolumeByWorkout` | Home, stats, perfil, calendario, comparador | `volume.test.ts` |
| Volumen total informativo | Suma de series completadas, incluye warmups | `completed` | 1 decimal | `domain/volume.ts` `calcSessionVolume` | Solo si se muestra rotulado | `volume.test.ts` |
| e1RM medio | Media de e1RM de series válidas | Serie válida | 0,1 kg | `domain/prs.ts` `averageE1rm` | Estancamiento, objetivos | `prs.test.ts` |
| Racha | Semanas con `≥ min(3, daysPerWeek)` sesiones | Workouts por semana local | — | `domain/streak.ts` `calcStreak` | Home, perfil, logros | `streak.test.ts` |
| Fatiga | Horas reales desde `finishedAt ?? startedAt`; `<18 sore`, `<48 fatigued`, `<72 warm`, resto fresh | Serie válida | — | `domain/muscleFatigue.ts` | Cuerpo | `muscleFatigue.test.ts` |
| Discos | Greedy → DP → más cercano por debajo + `missingKg` | Inventario del usuario | 0,25 kg | `domain/calculators/plates.ts` | Calculadora | `plates` (pendiente de oráculo) |
| Comparador | Volumen, series, reps, e1RM, PRs y duración por sesión | Serie válida | Según métrica | `domain/sessionComparison.ts` | Historial | `sessionComparison.test.ts` |

### PR: definición operativa

Un PR es el **mayor peso levantado para un número de repeticiones dado**, no el mejor
e1RM. La tabla `prs` guarda `{ exerciseId, reps, weightKg, date, uid, updatedAt }` con
clave `[exerciseId + reps]`. Un set de 13+ reps no crea récord; uno de 0 reps tampoco.
El e1RM de un PR se muestra derivado (`estimate1RMValue`), nunca persistido.

### Volumen: definición operativa

`buildVolumeByWorkout(sets)` devuelve `Map<workoutId, kg>` sumando solo series válidas.
`volumeOf(workout, volumes)` devuelve el valor derivado; si el workout no tiene entrada
en el mapa, cae al `totalVolume` legacy (filas viejas o seeds sin series). La migración
v18 borra esa cache de la cabecera.

---

## 2. Recuperación

| Métrica | Definición | Dueño | Estado |
|---|---|---|---|
| Readiness | Media ponderada de días/sueño/dolor/racha/pasos, renormalizada sobre los factores disponibles | `domain/recoveryScore.ts` | Fuente: heurística de producto |
| Fatiga por músculo | Horas reales desde el último entreno; umbrales 18/48/72 h | `domain/muscleFatigue.ts` | H7 corregido |
| Deload score | 30/25/25/10/10, umbral 60 | `domain/deload.ts` | Fuente: producto; H5 de double counting pendiente |
| Estancamiento | e1RM medio < 2 % en 28 días vs 28 anteriores; alerta a las 3 semanas | `domain/plateauDetector.ts` | Fuente: heurística |

---

## 3. Salud

| Métrica | Definición | Dueño | Estado |
|---|---|---|---|
| IMC | `kg / m²` | `domain/calculators/imc.ts` | OMS |
| BMR | Mifflin-St Jeor | `domain/calculators/tdee.ts` | Fuente citada |
| TDEE | `BMR × factor` (1,2–1,9) | `domain/calculators/tdee.ts` | Fuente citada |
| Déficit | `20 %` con tope de 500 kcal | `domain/calculators/tdee.ts` | Fuente citada |
| Macros | Proteína 1,8/2,2 g/kg; grasas 0,8 g/kg; carbs resto | `domain/calculators/macros.ts` | Producto |
| Agua | `30 ml/kg + 0,6 L/h` | `domain/calculators/water.ts` | H16 corregido (ACSM 0,4–0,8) |
| Navy | Fórmula U.S. Navy | `domain/calculators/navy.ts` | Fuente citada |
| Jackson-Pollock | 3/7 pliegues + Siri | `domain/calculators/bodyComposition.ts` | Fuente citada |
| Masa ósea | `h×0,128 + peso×0,245 − 2,95` | `domain/calculators/bodyComposition.ts` | H14 corregido: altura obligatoria |
| Percentil de fuerza | Tablas por sexo, interpolación por peso corporal | `domain/strengthStandards.ts` | H13 corregido |

---

## 4. Hallazgos abiertos

| ID | Qué falta | Corrección deseada | Test |
|---|---|---|---|

> **Cerrados el 2026-10-29:** H8 (proyección sin fecha con tendencia negativa),
> H9 (e1RM por sesión), H11 (una sola serie de volumen semanal), H12 (Navy y JP
> comparten la tabla de Jackson-Pollock), H14 (altura obligatoria para hueso/músculo),
> H15 (pasos sin doble conteo en actividad moderada), H16 (agua a 0,6 L/h) y H17
> (peso corporal en reps separadas). Sus tests están activos en
> `characterizationH1H17.test.ts`.

---

## 5. Cómo cambiar una métrica

1. Escribir el test que falla (o el skip que documenta el hallazgo).
2. Cambiar la función dueña, no el consumidor.
3. Actualizar esta tabla y el `CHANGELOG.md` en el mismo commit.
4. Si cambia un dato persistido, agregar migración Dexie y probar una base real.
5. Si toca UI, verificar en 375 y 768 px; si toca rutas o nativo, probar en emulador.

**Regla de oro:** si un número aparece en dos pantallas, sale de la misma función. Si no,
el bug es de definición, no de UI.

---

## Modelo Dexie (v2+)

```
meta, exercises, routines, routineDays, routineItems,
workouts, workoutSets, papers, guides, profile, activeProgram, prs,
exerciseAlias, socialProfiles, posts, postMedia,        # social stub (sin uso)
bodyWeight, bodyMeasurements, skinfolds, exerciseNotes,
dailySteps, sessionJournals, benchmarkResults,
foods, mealEntries, supplements,
progressPhotos, workoutTemplates, periodizationPlans, achievementClaims,
wearableDays, wearableSessions, workoutHeartRates   # F161 v27 (salud del reloj, solo dispositivo + copia)
```

- **33 tablas**. El sync de F150 cubre las tablas de usuario + `meta`; no viajan catálogo, `prs`, `exerciseAlias`, social, `progressPhotos` ni las tres de wearables (`sync: null` en `domain/tableRegistry.ts`).
- **F161 (Dexie v27)**: `wearableDays`, `wearableSessions` y `workoutHeartRates` guardan sueño, pulso en reposo, entrenos del reloj y pulso por sesión. Se leen de Health Connect (Android, solo lectura) y viven solo en el dispositivo y en la copia de seguridad (`backup: true`); no entran en la sincronización con Supabase ni en la puntuación de recuperación.
- **F161 T8b (pulso en vivo, sin subir Dexie)**: `GymLabHeartRate` (Bluetooth 0x180D/0x2A37) alimenta el chip de la sesión y la sección Pulso en vivo de Reloj. La captura temporal del entreno activo vive en `localStorage` bajo `gymlab.liveHeartRateCapture` (cubos compactos de 10 s, volcado cada 30 s, tope 12 h; se borra al terminar, descartar o resetear) y al terminar se guarda en `workoutHeartRates` con `source: 'live:bluetooth'` y el campo opcional `coveredMinutes` (sin subir la versión de Dexie; se valida al importar). Entre fuentes gana la que cubre más `coveredMinutes` distintos de la sesión (empate: más muestras), nunca se mezclan orígenes; la curva del pulso en vivo rompe la línea en huecos > 2 min y conserva como mucho 120 puntos.
- **F158/T2/T4 implementado**: `achievementClaims` (v22, índice único `claimKey`) ya está en el schema y en `ALL_TABLES`; `achievementClaimRepo` hace inserción idempotente; el backup/restore ya restaura claims en replace y los une por clave natural en merge, reconstruyendo legacy desde el meta si el archivo es viejo. La tabla no está en `SYNC_TABLES` porque `backfillUidV7` (v21) itera esa lista y la tabla nace en v22; el repo setea `uid`/`updatedAt`.

- Fechas de negocio en **local** `YYYY-MM-DD`.
- Seed versionado (`meta.seedVersion`).
- IDs seed < 10000; user/custom ≥ 10000 o UUID en social.

### Media ejercicios

- Fuente primaria: **free-exercise-db** (Unlicense).
- Campos: `imageUrls[]`, `externalId`, fallback SVG por grupo.
- Componente `ExerciseMedia` (2 frames inicio/fin).
