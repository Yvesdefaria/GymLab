> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Contradicciones del dataset muscular — propuesta para 157.4

- **Fecha:** 2026-11-21
- **Estado:** **aplicada (2026-11-21)** — catálogo runtime **v7**, `SEED_VERSION 30`, manuales **90**. Build limpio; suite **279 / 2452 + 1 skipped**; assess **medium / under_budget**.
- **Fuente canónica:** `yuhonas/free-exercise-db` (The Unlicense), commit **`f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5`** (2026-09-27). Se leyó el JSON por ejercicio (`exercises/<externalId>.json`); el recorte local (`scripts/data/free-exercise-db.trim.json`) no trae nombre ni instrucciones.
- **Método:** para cada caso se comparó el **runtime real** (`applyCatalogNames(withCategory(...))` + `musclesOf`) contra el canónico: nombre, instrucciones, `primaryMuscles`/`secondaryMuscles`, mecánica, fuerza y categoría. El dataset es **evidencia, no autoridad**: tiene errores conocidos (p. ej. `Cable_Hip_Adduction` declara `quadriceps`).
- **Alcance:** los 7 casos listados en 157.4. No se tocan los otros desacuerdos secundarios del pase ciego (153.5) ni se re-audita el catálogo.

## Resumen

| id | Nombre runtime | Contradicción | Propuesta | Evidencia canónica |
|---:|---|---|---|---|
| 1104 | Aducción de cadera con polea | Instrucciones de crunch | Reescribir instrucciones | `Cable_Hip_Adduction`: aislamiento de aducción con polea |
| 1767 | **Aductor** de muslo | Instrucciones de crunch **y nombre invertido** | Instrucciones + fix de traducción | `Thigh_Abductor`: abducción en máquina, `abductors` |
| 1573 | Remo, estacionario | Instrucciones de remo con polea | Reescribir instrucciones | `Rowing_Stationary`: ergómetro, 3 fases piernas→espalda→brazos |
| 1742 | Paso al cajón rodilla elevación | Instrucciones genéricas y «carga» con peso corporal | Reescribir instrucciones | `Step-up_with_Knee_Raise`: subida + rodilla, `glutes` primario |
| 1403 | Curl lumbar | Instrucciones de curl de bíceps; grupo `abdomen`; `abs` | Nombre + instrucciones + grupo `espalda` + `lower-back 1` | `Lower_Back_Curl`: extensión de espalda boca abajo |
| 1098 | Elevaciones de glúteo | Nombre y instrucciones genéricas | Renombrar + instrucciones | `Butt-Ups`: plancha en pico, `abdominals` |
| 1152 | Cargada | Primario `quadriceps` vs. `hamstrings` del dataset | **Sin cambio**: se documenta la decisión | `Clean`: olímpico, compuesto |

## Casos

### 1104 — Cadera adducción con polea

- **Hoy:** `muscles { adductors: 1 }`, grupo `pierna`, instrucciones «Flexiona el tronco llevando el pecho hacia la pelvis; baja controlado» (son de un crunch).
- **Canónico:** `Cable_Hip_Adduction`, polea, aislamiento, fuerza. Instrucciones: tobillera + polea baja, llevar la pierna hacia la línea media. `primaryMuscles: quadriceps` — **error del dataset**: el movimiento es aducción; el override `adductors` ya lo corrige y se mantiene.
- **Propuesta (instrucciones):** «De pie frente a una polea baja con la tobillera en el tobillo, lleva la pierna hacia la línea media cruzándola por delante de la otra usando los aductores; vuelve con control.»

### 1767 — Muslo abductor

- **Hoy:** `muscles { gluteal: 1 }`, grupo `pierna`, instrucciones de crunch. **Y el nombre runtime es «Aductor de muslo»**: `CATALOG_NAME_OVERRIDES['thigh-abductor']` lo traduce igual que `thigh-adductor`, así que la app muestra dos ejercicios con el mismo nombre y el significado invertido.
- **Canónico:** `Thigh_Abductor`, máquina, aislamiento, `abductors` primario + `glutes` secundario. La abducción es glúteo medio/menor; `abductors` y `glutes` caen en el mismo slug `gluteal`, así que `gluteal 1` es correcto sin duplicar. La zona `gluteo:medio` (157.5) queda para esa decisión.
- **Propuesta:**
  - Traducción: `'thigh-abductor': 'Abductor de muslo'`.
  - Instrucciones: «Sentado en la máquina de abducción con las piernas en los apoyos, sepáralas contra la resistencia manteniendo el torso quieto; vuelve con control.»
  - Músculos y grupo: **sin cambios**.

### 1573 — Remo, estacionario

- **Hoy:** categoría `cardio` (correcta), instrucciones «Tira de la carga hacia ti apretando las escápulas; baja con control» (remo con polea).
- **Canónico:** `Rowing_Stationary`, cardio, `quadriceps` + `biceps, calves, glutes, hamstrings, lower back, middle back`. **Los `muscles` actuales coinciden exactamente con el canónico**; no se tocan.
- **Propuesta (instrucciones):** «Sentado en el ergómetro con los pies sujetos, empuja con las piernas extendiéndolas y lleva el mango al abdomen; vuelve flexionando las rodillas con control.»

### 1742 — Paso al cajón rodilla elevación

- **Hoy:** `gluteal 1 · hamstring 0.4 · quadriceps 0.4`, grupo `gluteo`, instrucciones «Eleva la carga hasta la altura indicada con control, sin impulso» (genéricas y hablan de carga con peso corporal).
- **Canónico:** `Step-up_with_Knee_Raise`, peso corporal, compuesto, **`glutes` primario**, `hamstrings` y `quadriceps` secundarios. Los `muscles` actuales coinciden exactamente.
- **Decisión de primario:** el pase ciego propuso `quadriceps` primario, pero el canónico respalda `gluteal` y el caso estaba marcado `equal_primary`. **No se cambia**: sigue la decisión **#3 (multi-primario)**, diferida.
- **Propuesta (instrucciones):** «De pie frente a un cajón, sube apoyando un pie y extiende cadera y rodilla hasta quedar de pie; eleva la rodilla contraria y baja con control. Alterna las piernas.»

### 1403 — Curl lumbar

- **Hoy:** grupo `abdomen`, `abs 1` (semilla), instrucciones de curl de bíceps («Flexiona los codos llevando la carga hacia arriba…»), nombre «Curl lumbar».
- **Canónico:** `Lower_Back_Curl`, peso corporal, **categoría `stretching`**, fuerza estática; instrucciones: boca abajo, extender la espalda levantando el pecho sin ayuda de los brazos, 10-20 reps. `primaryMuscles: abdominals` es **otro error del dataset**: el motor es el erector espinal.
- **Lectura:** el movimiento es una **extensión lumbar activa** (tipo Superman), no un estiramiento: la etiqueta `stretching` del dataset no describe el gesto. Se trata como fuerza, no entra en la exclusión de estiramientos (157.6).
- **Propuesta:**
  - Nombre: «Extensión lumbar boca abajo».
  - Instrucciones: «Boca abajo con los brazos a los lados, extiende la espalda levantando el pecho del suelo sin ayudarte con los brazos; baja con control.»
  - Grupo: `espalda`.
  - `muscles`: `{ 'lower-back': 1 }` manual (override del `abs` de la semilla).
  - Test: añadir `1403` a `KNOWN_GROUP_MISMATCHES` en `muscleSeed.test.ts` con el motivo (el dataset dice `abdominals`; el movimiento y el grupo son lumbares). Es la única excepción nueva y queda documentada; la alternativa —saltar la coherencia para todo ejercicio con `muscles` manual— escondería errores futuros de semilla y no se recomienda.

### 1098 — Elevaciones de glúteo

- **Hoy:** grupo `abdomen`, `abs 1`, instrucciones genéricas («Ejecuta el movimiento con control…»), nombre que sugiere elevaciones de glúteo.
- **Canónico:** `Butt-Ups`, peso corporal, compuesto, `abdominals` primario. Instrucciones: plancha sobre antebrazos + elevar la cadera al techo apretando el abdomen. **Los `muscles` y el grupo actuales son correctos**; el nombre es una traducción literal del dataset (`butt` → glúteo) que describe mal el gesto.
- **Propuesta:**
  - Nombre: «Plancha en pico».
  - Instrucciones: «En plancha sobre los antebrazos con la espalda ligeramente arqueada, eleva la cadera hacia el techo apretando el abdomen; baja con control.»
  - Músculos y grupo: **sin cambios**.

### 1152 — Cargada (decisión, sin cambio)

- **Hoy:** `quadriceps 1` + `calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius` en 0.4 (auditoría del lote 1).
- **Canónico:** `Clean`, olímpico, compuesto, **`hamstrings` primario** + los mismos 7 secundarios (coinciden exactamente).
- **Decisión propuesta:** **mantener `quadriceps 1`**. Razón biomecánica: el segundo tirón y la recepción son extensión de rodilla/cadera con sentadilla frontal; los isquios son biarticulares y su longitud neta cambia poco en el tirón (se alargan en la rodilla y se acortan en la cadera), por lo que no son el motor principal. El `hamstrings` primario del dataset simplifica la cadena posterior. Si se quiere reflejar el aporte real, el camino es la decisión **#3 (multi-primario)**, no cambiar el primario solo. **Sin edición de datos.**

## Observación fuera de alcance

Muchos extras tienen instrucciones genéricas («Ejecuta el movimiento con control, técnica estable y rango completo»), no solo los 4 casos con instrucciones cruzadas. Corregirlas es un trabajo más amplio que 157.4; queda anotado, sin proponer ids.

## Procedimiento para futuras discrepancias

1. **Medir el runtime**, no el `.ts` suelto: `applyCatalogNames(withCategory(ex))` + `musclesOf(ex)` (nombre visible, categoría, estiramiento y pesos).
2. **Abrir el canónico** en `https://raw.githubusercontent.com/yuhonas/free-exercise-db/<sha>/exercises/<externalId>.json`, fijando el sha en el doc.
3. **Clasificar** la discrepancia: nombre/slug, instrucciones, grupo, músculos o categoría. Contrastar los cinco; un campo correcto no valida a los demás.
4. **Proponer el cambio mínimo** con el string completo y el efecto esperado (fatiga, volumen, explorador, cobertura). Sin pesos inventados: si la evidencia no alcanza, se deja como está y se documenta.
5. **Visto bueno del usuario** antes de editar; registro en este doc o en el de la fase.
6. **Aplicar en un solo candidato**: editar TS + regenerar `exercises-vN.json` + subir `CATALOG_VERSION`/`SEED_VERSION` + pins por id. Si cambia el grupo, revisar `KNOWN_GROUP_MISMATCHES` de `muscleSeed.test.ts`.
7. **Verificar**: build, suite completa y las pruebas de datos (`manualMuscles`, `muscleSeed`, `catalogRuntime`); después, la regresión de superficies (155.7) y la revalidación final (156.5).

## Qué no hace este cambio

- No aplica los 10 desacuerdos secundarios rechazados en 153.5.
- No resuelve #2 (`neck`), #3 (multi-primario), #4 (0,4 vs 0,5) ni 157.5 (`abductors` → glúteo/zona).
- No corrige las instrucciones genéricas del resto de los extras (fuera de alcance).
