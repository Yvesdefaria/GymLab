> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Auditoría OpenGym → GymLab — mapa muscular (dummy)

- **Fecha:** 2026-11-16
- **Alcance:** lectura completa de `opengym-main/frontend/src` (237 archivos, ~50.000 líneas) cruzada contra GymLab.
- **Estado:** auditoría cerrada. **No se modificó código de ningún proyecto.**
- **Salida de este documento:** inventario de lo que existe, decisión legal, matriz de los 18 músculos y **backlog obligatorio** (§8).

---

## 0. Cómo leerlo

| Si buscás | Ir a |
|---|---|
| Qué se puede copiar y qué no | §1 |
| Qué hay en el proyecto de ellos | §2, §3 |
| Qué nos falta | §4 |
| Qué tenemos y no hay que perder | §5 |
| Qué me dijo un subagente que era falso | §6 |
| Los 18 músculos, uno por uno | §7 |
| **Lo que hay que hacer** | **§8** |
| **Cómo auditar a mano con ayuda** | **§9** |
| Cuánto falta realmente | §10 |

---

## 1. Bloqueante legal

### 1.1 Licencias

`LICENSE` de OpenGym: **GNU AGPL v3.0**. `NOTICE.md:4-11`: existe una excepción de app store (§7) que permite distribuir en Google Play / App Store **manteniendo el código disponible bajo AGPL**.

GymLab: `package.json` → `"license": "UNLICENSED"`. Propietario, publicación en ambas stores.

| Pieza | Licencia | ¿Copiable? | Uso permitido |
|---|---|---|---|
| `lib/body-paths.js` — geometría SVG | **MIT** (MuscleMap, Melih Colpan, `NOTICE.md:15-27`) | **Sí** | Copiar conservando el aviso de copyright |
| `components/BodyMap.jsx` | AGPL v3 | **No** | Leer como referencia |
| `lib/muscles.js` — 18 slugs, ALIAS, pesos, `loadOf`, `levelsOf` | AGPL v3 | **No** | Leer como especificación |
| `lib/recovery.js` — motor fatiga/fuerza | AGPL v3 | **No** | Leer como especificación |
| `lib/structuralBalance*.js` | AGPL v3 | **No** | Leer como especificación |
| `exercise-muscle-map.json` + 3 lotes (485 curados) | AGPL v3 | **No** | Leer como criterio de auditoría |
| `exercise-muscle-batch-1.js` (overrides, ceros explícitos) | AGPL v3 | **No** | Leer como criterio |
| `frontend/src/lib/exercises-data.js` (catálogo 5.632) | generado; ver `NOTICE.md` | **No asumir** | Verificar antes de tocar |

### 1.2 Qué significa en la práctica

- **Se copia:** el archivo de geometría, íntegro, con su header MIT y el aviso reproducido en la app (pantalla legal o `NOTICE`).
- **No se copia:** nada más. Ni el componente, ni las tablas, ni los JSON.
- **Se reimplementa:** fórmulas y constantes. Los métodos y las matemáticas no son expresables como propiedad intelectual; un **port literal línea a línea sí es obra derivada**. La diferencia es escribir desde el problema, no desde su archivo.
- **Los 485 ejercicios curados no se importan.** Se leen para entender el criterio (primario 1.0 / secundario 0.4 / cero explícito) y se produce nuestro propio mapa.

### 1.3 La fuente legal que sí existe

**Free Exercise DB** (`yuhonas/free-exercise-db`) — verificado vía API de GitHub:

```
"license": { "key": "unlicense", "name": "The Unlicense", "spdx_id": "Unlicense" }
"description": "Open Public Domain Exercise Dataset in JSON format, over 800 exercises…"
```

**Dominio público.** Trae `primaryMuscles` y `secondaryMuscles` por ejercicio.

Y nuestros ejercicios **son de ahí**:

| Evidencia | Dato |
|---|---|
| `externalId` en nuestra seed | **823 de 873** (94 %) |
| Grafía | idéntica a la del dataset (`3_4_Sit-Up`, `Ab_Roller`, `Incline_Dumbbell_Press`) |
| `imageUrls` | `/exercises/<slug>/0.jpg` — mismas rutas que el dataset |

Conclusión: **la semilla de la auditoría es legal, gratuita y ya está indexada a nuestros ejercicios.** Es el camino B de §11, y deja de ser una incógnita legal.

---

## 2. Inventario del proyecto auditado

| Directorio | Archivos | Líneas | Qué es |
|---|---:|---:|---|
| `lib/` | 155 | 30.031 | cálculo, persistencia, import/export, sync, multimedia |
| `views/` | 25 | 9.694 | pantallas |
| `components/` | 39 | 5.008 | piezas de UI |
| `store/` | 2 | 2.529 | estado global: **un único JSON** `gym_state_v1` |
| `locales/` | 18 | 42.607 | traducciones (18 idiomas) |
| `exercise-desc/`, `exercise-names/`, `instr/` | 34 | 68 | artefactos generados, una línea por ejercicio |

Notas estructurales:

- **No hay backend obligatorio**: el estado vive en un JSON y se sincroniza opcionalmente. La app funciona local.
- **No hay versión de esquema.** La compatibilidad se sostiene con `Object.assign(clone(DEF), saved)` (`store/useStore.js:288, 537, 692, 1168`) y con la regla "campo ausente = valor por defecto", repetida en `lib/history.js:49-50, 69-71`.
- **No hay ORM ni tablas**: todo es un documento. GymLab usa Dexie con 20+ repositorios y migraciones versionadas — es superior para nuestro caso.

### 2.1 Archivos relevantes al dummy

| Archivo | Líneas | Rol |
|---|---:|---|
| `lib/muscles.js` | 336 | slugs, alias, pesos, `loadOf`, `levelsOf`, `rankOf` |
| `lib/recovery.js` | 551 | `fatigueOf`, `strengthOf`, decay, RIR, anclas |
| `lib/effort.js` | 212 | `rirOf`, `rirWeightFor`, bandas, histograma |
| `lib/onerm.js` | 196 | 7 fórmulas de 1RM, tope 12 reps |
| `lib/structuralBalance.js` | 293 | ratios entre lifts |
| `lib/structuralBalanceTemplates.js` | 240 | plantillas Poliquin / Thibaudeau / ATG |
| `lib/strength-exercises.js` | 174 | 1RM decaído por retención |
| `lib/exercise-muscle-map.json` | 3.298 | 246 ejercicios curados |
| `lib/exercise-muscle-batch-1.json` | 1.310 | 104 ejercicios |
| `lib/exercise-muscle-batch-2.json` | 1.293 | 119 ejercicios |
| `lib/exercise-muscle-olympic.json` | 82 | 16 ejercicios |
| `components/BodyMap.jsx` | 83 | render |
| `views/Stats.jsx` | — | monta los 3 modos |

---

## 3. Los seis bloques de cálculo

### 3.1 Músculo por ejercicio

**Base:** `exercises-data.js` — 5.632 ejercicios, **100 %** con `tg` (target), `mg` (grupo), `sm[]` (secundarios), `bp` (body part), `eq` (equipo), `cat`.

**Curado:** 485 entradas en 4 archivos con `{ bp?, primaries[], secondaries[] }` en vocabulario canónico de 18 slugs. **87** de ellas llevan además `muscleWeights` fraccional.

**Cascada de resolución** (`muscleWeightsOf`, `muscles.js:192-224`):

```
muscleWeights explícito (0..1, admite 0)
→ primaries[] / secondaries[]
→ muscleGroups / muscles / targetMuscles
→ tg + mg + sm[]  (texto libre, vía ALIAS)
→ bp (bodypart) con pesos que suman 1
→ {}
```

**Pesos:** primario `1.0`, secundario `0.4`. **Primarios múltiples permitidos**: prensa = cuádriceps 1, glúteo 1, aductor 1, isquio 0.4. **Ceros explícitos**: dominadas → tríceps 0; T-bar row → pecho 0.

**ALIAS**: ~60 grafías libres ("delts", "lats", "core", "quads", "abductors", "grip muscles") colapsadas a 18 slugs. Lo que no es dibujable (`hands`, `feet`, `ankles`, `sternocleidomastoid`) mapea a `null` y **se descarta en vez de adivinar**.

### 3.2 Carga (balance)

```js
loadOf(items): load[slug] += pesoMúsculo × cantidadSeries   // done && !warmup
```

Sin RIR, sin exclusión de basura, sin tonelaje. Deliberado: 100 kg de prensa y 12 kg de elevación lateral no dicen qué músculo trabajó más — la unidad es **series efectivas**, no kilos.

Variantes: `loadOfWorkouts` (con filtro opcional de series duras), `loadOfRoutine` (plan), `loadOfWeeklyPlan` (semana), `loadOfActive` (sesión en curso).

### 3.3 Niveles

```js
// relativo
max = Math.max(...MUSCLES.map(m => load[m] || 0))
lv[m] = !v ? 0 : Math.max(1, Math.min(4, Math.ceil(v / max * 4)))

// absoluto
for (rule of thresholds) if (value > rule.at || >= rule.at) level = clamp(rule.level, 0, 4)
```

### 3.4 Fatiga — el motor real

Seis pasos (`recovery.js`):

1. **Peso por esfuerzo** (`rirWeightFor:217`): RIR ≤ 3 → `1.0`; RIR ≥ 6 → `0.3`; entre 3 y 6 lineal. Sin RIR → `1.0`. RIR se lee de `rir` → `rpe` (`10 - rpe`) → `failure: true` → `null` (`effort.js:27-28`). Calentamiento sin RIR registrado → `0.3` fijo (`:262-264`).
2. **Peso por músculo**: `musclesOf(exercise)` — primario 1.0, secundario 0.4.
3. **Tope por sesión**: `min(suma, 12)` series efectivas por músculo.
4. **Normalización**: `8 series efectivas = 1.0` unidad de estímulo.
5. **Ganancia agudo:crónico**: `(acute7d + 4) / (chronic28d/4 + 4)`, clamp `0.5..2.0`. Novato se amplifica; mantenimiento ≈ 1.
6. **Decaimiento + saturación**: acumulación cronológica con vida media por músculo (24 h brazos/core, 30 h torso, 48 h piernas/lumbar), y `1 - exp(-v)` para que nunca se dispare ni salte en el borde de la ventana.

Umbrales finales a 5 niveles: `0.15 / 0.25 / 0.40 / 0.55`.

Ventana de escaneo: 30 días (límite de cómputo, no semántico). Anclas de RIR: 90 días. Ventanas acotadas: 7 y 28 días.

### 3.5 Fuerza retenida

```js
sin series → 0.5
≤ 14 días desde la última exposición → 1.0
después → 0.5 ** ((edad - 14d) / 28d), piso 0.5
```

**No usa volumen.** Es "cuándo lo tocaste por última vez", por músculo. Nuestro modelo actual de fatiga es la versión por grupo de esto mismo.

### 3.6 Balance estructural

Tres plantillas publicadas con **15 ratios** y variantes femeninas:

- **Poliquin** (ancla: press banca agarre cerrado): inclinado `91`, fondos `117`, dominada supina `87`, curl barra `40`; (ancla: sentadilla alta): frontal `85`, peso muerto `125`, power clean `61`.
- **Thibaudeau** (ancla: sentadilla): banca `75`, peso muerto `120`, press militar `45`.
- **ATG** (ratios corporales con reps): RDL `100`/`80`F @12, good morning sentado `66`/`40`F @10, step-up `50`/`40`F @15, press inclinado mancuernas `40`/`20`F @8, press hombro mancuernas `33`/`15`F @8; por reps: nórdico `1`, dominadas `10`/`1`F, fondos `10`.

Clasificación con banda: `>= target` balanced, `>= target - 5 %` borderline, resto weak.

---

## 4. Lo que ellos tienen y GymLab no

### 4.1 Datos musculares — el núcleo

| Hallazgo | Detalle | Veredicto |
|---|---|---|
| Mapa curado | 485 entradas (246 + 104 + 119 + 16) | **No copiable.** Referencia de criterio |
| Cobertura de su curaduría | 485 / 5.632 = **8,6 %** | Referencia de sizing |
| Pesos fraccionales | 87 entradas con `muscleWeights` explícito | **Adaptar** |
| Primarios múltiples | prensa: cuádriceps 1 · glúteo 1 · aductor 1 · isquio 0.4 | **Adaptar** |
| Ceros explícitos | dominadas: tríceps 0 · T-bar row: pecho 0 | **Adaptar** |
| Secundario `0.4` | GymLab usa `0.5` → +25 % por secundario | **Decidir** |
| Sinergistas desde dato | GymLab los adivina con 4 regex sobre el nombre | **Cambiar la fuente** |

### 4.2 Motores

| Hallazgo | Constante / fórmula | Veredicto |
|---|---|---|
| Fatiga por músculo | ver §3.4 | **Reimplementar** (~70 líneas útiles de 551) |
| Ganancia agudo:crónico | `(7d+4)/(28d/4+4)`, clamp 0.5–2 | **Fase 2** |
| Peso por RIR | `≤3 → 1.0`, `≥6 → 0.3` | **Reimplementar** (~12) |
| Fuerza retenida | 14 d + vida media 28 d + piso 0.5 | **Reimplementar** (~15) |
| 1RM decaído (`est × decay`) ranqueable | `strength-exercises.js:20-24` | **Traer** (~15) |
| `loadAtReps` (Epley inverso) | no inflar un estándar de 15 reps a 1RM | **Traer** |
| Caída por número de serie | qué serie se cae primero, ≥3 sesiones | **Traer** |
| Carga real en peso corporal / asistidas / unilaterales | `body + logged`, `body - logged`, lados | **Traer** (~15) |
| Balance estructural | 3 plantillas, 15 ratios | **No** — otro producto |
| Media semanal de pesajes + delta | `bodyweight.js:14-28` | **Ya lo tenemos** |

### 4.3 Modelo de datos

| Campo | Para qué | Veredicto |
|---|---|---|
| `Entry.muscleSnapshot` | congela el mapa al terminar: corregir el catálogo **no recolorea el pasado** | **Crítico** |
| `Entry.target` / `planned` | prescripción ejecutada, congelada; separa "plan" de "hecho" | **Traer** |
| `Workout.prs[]` | qué ejercicios dieron PR en esa sesión, congelado | **Traer** |
| `Workout.bw` | peso corporal de esa sesión, copiado | **Traer** |
| `Workout.routineIds[]` | vínculo plural sesión ↔ rutinas | **Traer** |
| `Entry.rid` | slot de rutina al que pertenece la ocurrencia | **Traer** |
| `Entry.noProg` / `excludeFromProgression` | excluir del progreso, congelado | **Traer** |
| `Entry.note` + `notePin` | nota por ejercicio + "mostrame esto la próxima" | **Traer** |
| `Set.type: dropset` + `drops[]` | series descendentes en la misma fila | **Fase aparte** |
| `Set.type: restpause` + `clusters[]` | rest-pause en la misma fila | **Fase aparte** |
| `Set.failure: true` | fallo sin RIR registrado | **Fase aparte** |
| `Set.sides{L,R}` | unilaterales asimétricos; el escalar es espejo con pérdida | **Fase aparte** |
| `Set.at`, `planSec`, `weightOrigin`, `incline` | tick, descanso planeado, peso manual, cinta | **Evaluar** |
| `exWeights` / `exNotes` | peso de trabajo confirmado + nota fija | **Traer** |
| `dayNotes` con tag | `sick/travel/rest/injured`, tombstone | **Traer** |
| `customMeasurements` | campos de circunferencia del usuario | **Traer** |
| Inventarios (barras, discos, mancuernas, `loadKind`) | redondeo real | **Ya lo tenemos** |
| Sin versión de esquema | overlay sobre defaults | **No** — Dexie versionado es superior |

### 4.4 Superficies

| Pantalla | Qué muestra | Veredicto |
|---|---|---|
| `RoutineEdit` | cobertura muscular **planeada** + top-6 músculos | **Traer** |
| `MuscleExplorer` | conteo de ejercicios por músculo, "Primary / Also trains", mejor peso histórico | **Traer** |
| `FinishSummary` | veredicto por ejercicio: subir / mantener / bajar / deload | **Traer** |
| `FocusView` | desglose de discos **por serie** + "te faltan X discos" | **Traer** |
| `Heatmap` | 52 semanas por tiempo o volumen, cuartiles | **Traer** |
| `ExerciseHistory` | toggle top-set vs e1RM + mejor serie histórica | **Parcial** |
| `WorkoutDetail` | duración desglosada + peso corporal de esa sesión | **Traer** |
| `StructuralBalance` | ratios publicados con estado | **No** |
| `Plan` (rotation loop) | "N de M hechas esta vuelta" | **No** — tenemos periodización |
| `CheckIn`, `Coach*`, `Admin*`, `Login` | QR de gym, IA, admin, auth | **No** |

### 4.5 Portabilidad

| Hallazgo | Veredicto |
|---|---|
| Pipeline CSV por alias de columna (Hevy/Strong/FitNotes), fechas multiidioma, unidades | **Traer el método** |
| **Ids determinísticos** de import → reimportar idempotente | **Traer** |
| Plan bundle JSON con unidad declarada + print/PDF | **Traer** |
| Zip de backup con media por SHA-256 verificado | **Traer** |
| FIT export (Garmin), ~400 líneas sin dependencias | **Evaluar** |
| Sync multi-dispositivo, tombstones, stamps por campo | **No** — sin backend |

---

## 5. Lo que GymLab tiene y OpenGym no

Para que no se pierda en la comparación:

- **Migraciones Dexie versionadas** (ellos no tienen versión de esquema).
- **Exclusiones por diseño** de movilidad, pliometría, strongman y cardio — con **reporte de cobertura**.
- **Targets de volumen** por banda con reglas de alerta (`VOLUME_TARGETS`).
- **Periodización** y deload score; `deloadSuggestedWeight` (×0.9) y `decideStep` (salto conocido + micro-paso 2,5 % + tope por PR).
- **`strengthStandards.ts`**: 4 niveles, tablas por sexo, percentil por lift.
- **i18n tipado** es/en; Capacitor nativo + PWA offline.
- **873 ejercicios en español** con instrucciones detalladas e imágenes.
- Nutrición, pasos, salud, logros, objetivos, guías, papers, fotos, calculadoras.

---

## 6. Correcciones verificadas

Tres afirmaciones de los exploradores que resultaron **falsas** al verificar el código de GymLab:

| Afirmación | Realidad verificada |
|---|---|
| "GymLab no prescribe peso de deload" | `deload.ts`: `deloadSuggestedWeight = peso × 0.9`; `decideStep` detecta el salto real en lugar de inventar 2,5 % |
| "GymLab no tiene capa de estándares de fuerza" | `strengthStandards.ts`: 4 niveles, tablas por sexo, percentil. Falta **ratios cruzados**, no estándares |
| "GymLab no tiene matemática de discos" | `domain/calculators/plates.ts` + `PlateCalculatorModal`. Falta el desglose **inline por serie** |

Regla para el futuro: los subagentes no ven el código de GymLab; sus comparaciones son propuestas hasta que se verifican.

---

## 7. Matriz de los 18 músculos

**El dummy no se recorta.** Los 18 se dibujan siempre.

| # | Slug | Vistas | `MuscleGroup` que lo cubre | Zona GymLab | ¿Pintable? |
|---:|---|---|---|---|---|
| 1 | `trapezius` | frente + espalda | `trapecios` | `trapecios:*` | ✅ |
| 2 | `deltoids` | frente + espalda | `hombro` | `hombro:*` | ✅ |
| 3 | `chest` | frente | `pecho` | `pecho:*` | ✅ |
| 4 | `upper-back` | espalda | `espalda` | `espalda:dorsal`, `:romboides` | ✅ |
| 5 | `serratus` | frente | **—** | **—** | ⚠️ huérfano |
| 6 | `biceps` | frente | `biceps` | `biceps:*` | ✅ |
| 7 | `triceps` | frente + espalda | `triceps` | `triceps:*` | ✅ |
| 8 | `forearm` | frente + espalda | `antebrazo` | `antebrazo:*` | ✅ |
| 9 | `abs` | frente | `abdomen` | `abdomen:superior/inferior` | ✅ |
| 10 | `obliques` | frente | `abdomen` | `abdomen:oblicuos` | ✅ |
| 11 | `lower-back` | espalda | `espalda` | `espalda:lumbar` | ✅ |
| 12 | `gluteal` | espalda | `gluteo` | `gluteo:*` + `pierna:abductor` | ✅ |
| 13 | `quadriceps` | frente | `pierna` | `pierna:cuadriceps` | ✅ |
| 14 | `hamstring` | espalda | `pierna` | `pierna:femoral` | ✅ |
| 15 | `adductors` | frente + espalda | `pierna` | `pierna:aductor` | ✅ |
| 16 | `hip-flexors` | frente | **—** | **—** | ⚠️ huérfano |
| 17 | `calves` | frente + espalda | `pierna` | `pierna:gemelo` | ✅ |
| 18 | `tibialis` | frente | **—** | **—** | ⚠️ huérfano |

### Estados legítimos de un músculo

1. **Con dato** — tiene valor, se pinta nivel 0–4.
2. **Sin datos** — nunca se entrenó / no hay ejercicio mapeado. Color base + etiqueta (ya existe: `fatigueLabels.ts:11`).
3. **Inerte** — solo partes del cuerpo.

"Sin datos" **no es contenido recortado**: es información verdadera. Lo que sí sería recortar es sacarlo del dibujo.

### Los tres huérfanos — evidencia medida

Medición heurística por nombre sobre los 873 ejercicios del seed:

| Músculo | Candidatos | Realidad |
|---|---:|---|
| `serratus` | 1 | `Dominada escapular` — único |
| `hip-flexors` | 12 | mayoría movilidad/estiramiento/pliometría; `attributeVolume` **excluye** `elevaciones de piernas` como movilidad (`volumeGroup.ts:144`) |
| `tibialis` | 2 | ambos estiramiento/SMR → **0 ejercicios reales** |

**Decisión cerrada:** los 18 deben poder pintarse alguna vez ⇒ hay que **agregar contenido** (§8, D8). No alcanza con mapeo.

---

## 8. Backlog obligatorio

Lo que falta y **hay que hacer**. Ordenado por dependencia, no por prioridad de negocio.

### Fase 0 — Base legal y geometría

| ID | Tarea | Depende | Criterio de aceptación | Tamaño |
|---|---|---|---|---|
| **D1** | Copiar la geometría a `src/lib/body-paths.ts` (renombrar `.js` → `.ts`) | — | `npm run build` pasa; el header MIT queda intacto | S |
| **D2** | Aviso MIT de MuscleMap en `legal/` + pantalla legal | D1 | El aviso es visible en la app distribuida | S |

> `import` de un `.js` sin tipos rompe `tsc -b` (`TS7016`, reproducido). No hay opción de dejarlo `.js`.

### Fase 1 — Modelo de datos muscular

| ID | Tarea | Depende | Criterio de aceptación | Tamaño |
|---|---|---|---|---|
| **D3** | `domain/muscleMap.ts`: tipo `MuscleSlug` (18), `MUSCLES` en orden cabeza→pies, `ALIAS` | — | Test: 18 slugs, orden estable, alias colapsa grafías libres | M |
| **D4** | `Exercise.muscles?: Partial<Record<MuscleSlug, number>>` con convención de **ceros explícitos** | D3 | Campo opcional; seed actual sigue compilando sin tocarlo | S |
| **D5** | Cascada `musclesOf(exercise)`: `muscles` → `muscleZones` → `muscleGroup` expandido | D3, D4 | 873/873 devuelven al menos un slug; test por cada uno de los 10 grupos | M |
| **D6** | Semilla desde Free Exercise DB (Unlicense) por `externalId` | D4 | Script reproducible + reporte de match / sin match + JSON generado versionado | M |
| **D7** | **Auditoría manual asistida** de los ejercicios (§9) | D6 | Cada ejercicio revisado con primario 1.0 / secundario 0.4 / ceros; medidor de cobertura | **XL** |
| **D8** | Contenido para los 3 huérfanos | D7 | Existe ≥1 ejercicio que entrene `tibialis`; `serratus` y `hip-flexors` ≥1 y aparecen en el mapa de fatiga | M |

### Fase 2 — Motor

| ID | Tarea | Depende | Criterio de aceptación | Tamaño |
|---|---|---|---|---|
| **D9** | `levelsOf(load, thresholds?)` | D3 | Relativo y absoluto; 0 cuando no hay carga | S |
| **D10** | `fatigueOf` por slug (sin ancla de RIR en fase 1) | D5, D9 | Determinista con `now` inyectado; rest no aumenta fatiga | L |
| **D11** | `strengthOf` por slug (modo fuerza) | D5 | 14 d a 1.0, decay 28 d, piso 0.5 | S |
| **D12** | Re-indexar `attributeVolume` de 12 `VolumeGroup` a 18 slugs | D5 | F137 sigue verde; `VOLUME_TARGETS` remapeados; cobertura igual o mejor | **XL** |
| **D13** | Resolver kg en peso corporal / asistidas / unilaterales | D5 | Un dominado +20 kg puntúa `body + 20` | M |

### Fase 3 — Persistencia

| ID | Tarea | Depende | Criterio de aceptación | Tamaño |
|---|---|---|---|---|
| **D14** | `muscleSnapshot` en el entreno terminado + migración Dexie | D5 | Corregir un ejercicio **no** cambia entrenos anteriores | M |
| **D15** | Congelar prescripción (`target`/`planned`) | D14 | Editar una rutina no reescribe sesiones pasadas | M |

### Fase 4 — UI

| ID | Tarea | Depende | Criterio de aceptación | Tamaño |
|---|---|---|---|---|
| **D16** | `BodyMap` propio con la geometría | D1, D3 | Frente/espalda, 2 cuerpos, teclado + ARIA, 5 niveles | L |
| **D17** | Selección 18 slugs → 10 grupos + leyenda existente | D16 | Tocar cualquier músculo selecciona su grupo; los 3 huérfanos también responden | M |
| **D18** | Medidor de cobertura visible en Ajustes | D7 | Muestra % de ejercicios con músculos auditados y cuántos faltan | S |

### Fase 5 — Superficies derivadas

| ID | Tarea | Depende | Veredicto |
|---|---|---|---|
| **D19** | Cobertura muscular planeada en el editor de rutina | D5, D16 | Traer |
| **D20** | Explorador de músculos con conteo y "Primary / Also trains" | D5 | Traer |
| **D21** | Veredicto por ejercicio en el resumen de sesión | D10 | Traer |
| **D22** | Desglose de discos inline por serie | D16 | Traer |
| **D23** | Heatmap anual por tiempo o volumen | — | Traer |
| **D24** | `prs[]`, `bw`, `routineIds[]`, `rid`, `notePin`, `exWeights`, `exNotes`, `dayNotes`, `customMeasurements` | — | Traer |
| **D25** | Drops / rest-pause / failure / `sides` | — | Fase aparte |

**Ruta crítica:** D3 → D4 → D5 → **D6 → D7** → D10 → D16. Nada de motor ni de UI rinde antes de D7.

---

## 9. Método de auditoría manual asistida (D7)

El objetivo no es auditar 873 ejercicios: es **maximizar la cobertura con criterio consistente**.

### 9.1 Orden de prioridad

| Prioridad | Conjunto | Cantidad | Por qué |
|---:|---|---:|---|
| 1 | Ejercicios usados por las rutinas del seed | **114** | Es lo que el usuario ve el primer día |
| 2 | Ejercicios con `muscleZones` explícitas | 20 | Ya tienen intención; se convierten a slugs |
| 3 | Resto, por grupo con más volumen de catálogo | 739 | Cobertura de la ficha de ejercicio |
| 4 | Los que entrenan a los 3 huérfanos | ~14 | D8 |

**Medición verificada:** `routines/items.ts` referencia **114 ejercicios distintos** de los 873. Es decir: la cobertura útil arranca en 114, no en 873.

### 9.2 Insumos por ejercicio

1. **Semilla automática** (D6): `primaryMuscles` / `secondaryMuscles` de Free Exercise DB.
2. **Nombre + slug + externalId** (ya en la seed).
3. **`instructions`** (ya en la seed, en español).
4. **`muscleZones`** si existen (20 ejercicios).
5. **Criterio anatómico** para resolver lo que la semilla no sabe.

### 9.3 Criterios (contrato del campo `muscles`)

| Caso | Peso | Regla |
|---|---|---|
| Motor principal del movimiento | `1.0` | Puede haber **más de uno** (prensa: cuádriceps, glúteo, aductor) |
| Asiste de verdad | `0.4` | Fijo. No inventar `0.2` / `0.6` |
| El catálogo lo sugiere pero **no** lo trabaja | `0` **explícito** | Dominadas → tríceps `0`; T-bar row → pecho `0` |
| Irrelevante | omitido | No escribir `0` "por las dudas": el `0` es una afirmación |
| Suma | sin tope | Un multi-primario real suma > 1 y es correcto |

### 9.4 Ciclo por lote

- **Tamaño de lote:** 25–40 ejercicios (cabe en una revisión humana).
- **Salida:** JSON por lote (`muscles-batch-N.json`), versionado.
- **Revisión:** segundo pase sobre una muestra del 20 % del lote, a ciegas.
- **Invariantes automáticos:** slugs válidos; pesos ∈ {0, 0.4, 1.0}; ningún ejercicio sin al menos un `1.0`; los 3 huérfanos solo se asignan si el ejercicio realmente los trabaja.
- **Registro:** cobertura acumulada (`auditados / 873`) y por grupo.

### 9.5 Regla de honestidad

Si un ejercicio es ambiguo (máquina no identificable, nombre genérico), se deja **sin auditar** y se registra en una lista de pendientes. Es preferible un hueco declarado a un peso inventado: el mapa tiene el estado "sin datos" justamente para eso.

---

## 10. Cuánto falta realmente

| Métrica | Hoy | Meta mínima | Meta ideal |
|---|---:|---:|---:|
| Ejercicios con músculos de precisión (18 slugs) | **0** | 114 (usados en rutinas) | 873 |
| Ejercicios con zonas explícitas | **20** (2,3 %) | — | — |
| Músculos pintables con dato | 15/18 (por grupo) | 18/18 | 18/18 |
| Músculos sin `MuscleGroup` | 3 | 3 | 3 (con contenido nuevo) |
| Modos del dummy | 0 | fatiga | fatiga + balance + fuerza |
| Geometría | importable | importada | importada |
| Motor de fatiga por músculo | no existe | ~70 líneas | + ancla RIR + agudo:crónico |

**Lectura honesta:** hoy el dummy puede dibujarse entero y pintar **grupos**, no músculos. El salto de información depende de D6+D7, no de D16.

---

## 11. Decisiones

### Cerradas

| Decisión | Resuelto |
|---|---|
| Copiar código de OpenGym | **No.** Solo la geometría MIT |
| Los 18 músculos | **Se dibujan todos.** No se recorta |
| Músculos sin dato | Estado "sin datos" legítimo y visible |
| Los 3 huérfanos | **Agregar ejercicios** para que puedan pintarse (D8) |
| Modo del color | **Fatiga** |
| Orden de trabajo | Datos (D6-D7) antes que motor y UI |

### Abiertas

| Decisión | Opciones | Impacto |
|---|---|---|
| Secundario `0.4` vs `0.5` | Adoptar 0.4 (comparable con literatura) o mantener 0.5 | Recalcula todo el volumen efectivo |
| Alcance de D12 | Re-indexar F137 completo a 18 slugs, o mantener 12 bandas + mapa aparte | Dos modelos en paralelo vs refactor grande |
| Ancla de RIR | Fase 1 sin ancla / fase 2 con ancla | Costo en móvil; con RIR apagado no cambia nada |

---

## 12. Riesgos técnicos verificados

| Riesgo | Evidencia / mitigación |
|---|---|
| `body-paths.js` rompe `tsc -b` | `error TS7016: Could not find a declaration file for module` — reproducido. Se resuelve renombrando a `.ts` |
| CSS del dummy depende de variables inexistentes | `--acc`, `--label`, `--surface`, `--orange`. GymLab tiene `--color-gold`, que cambia por **8 paletas × 2 temas** ⇒ usar clases Tailwind |
| Precarga PWA | +~25 KB comprimidos; hoy el mapa son ~30 nodos SVG, pasaría a ~130 |
| Doble modelo de volumen | D12 toca F137 completo: targets, cobertura, señales |
| Recolorear el pasado | Sin `muscleSnapshot` (D14), corregir un ejercicio reescribe entrenos viejos |
| Join difuso con Free Exercise DB | Probados 4 nombres a mano: 1 exacto. Hay que medir el match real (D6) y normalizar |
| Ciclo de auditoría eterno | 873 ejercicios sin criterio de parada. La meta mínima son 114 |

---

## 13. Anexo — constantes heredadas (especificación)

```
SECONDARY                  = 0.4
FATIGUE_SETS_PER_UNIT      = 8
FATIGUE_MAX_SETS_PER_SESSION = 12
FATIGUE_SCAN               = 30 días
FATIGUE_RIR_WINDOW         = 90 días
FATIGUE_ACUTE_WINDOW       = 7 días
FATIGUE_CHRONIC_WINDOW     = 28 días
FATIGUE_RATIO              = 0.5 .. 2.0
FATIGUE_NOVICE_WEEKLY_SETS = 4
FATIGUE_RIR_FLOOR_WEIGHT   = 0.3
HARD_RIR                   = 3
HALF_LIFE                  = 24 h brazos/core · 30 h torso · 48 h piernas/lumbar
STRENGTH_FULL              = 14 días
STRENGTH_HALF_LIFE         = 28 días
STRENGTH_FLOOR             = 0.5
FATIGUE_THRESHOLDS         = 0.15 / 0.25 / 0.40 / 0.55
REP_CAP                    = 12   (idéntico a nuestro MAX_E1RM_REPS)
BORDERLINE_BAND_PCT        = 5
```

## 14. Anexo — trazabilidad de la auditoría

| Explorador | Alcance | Archivos clave |
|---|---|---|
| A | cluster muscular | `muscles` (excluido), `structuralBalance*`, `strength-exercises`, 4 JSON, `per-set`, `rep-range`, `bodyweight` |
| B | modelo de datos | `store/*` (2), `history.js`, `workout-model`, `dumbbells`, `units`, `measurements`, `day-notes` |
| C | progresión y sesión | `progression` (820), `pyramid`, `rotation`, `queue`, `routines`, `session-*`, `finish-*`, `plates` |
| D | superficies | 25 vistas, 39 componentes, `Heatmap`, `MuscleExplorer`, `StructuralBalance` |
| E | portabilidad | `import-csv` (818), `import-hevy`, `plan-share`, `fit-export`, `sync-merge` (1.139) |

Fuentes primarias citadas: `README.md`, `PIEZAS.md`, `FUNCIONES.md`, `CSS.md`, `NOTICE.md`, `LICENSE` de OpenGym; código de GymLab en `gymlab-app/src`.
