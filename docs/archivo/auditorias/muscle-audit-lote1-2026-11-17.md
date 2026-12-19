> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Auditoría del lote 1 — los 114 ejercicios de las rutinas (F153.4)

- **Fecha:** 2026-11-17
- **Estado:** **APLICADA (2026-11-17)**. Los 59 repartos del lote están escritos como `muscles` en el catálogo y se sumaron los 2 base que quedaban sin precisión (50, 51): **61 manuales**. La cobertura de precisión pasó de **816/873 (93 %)** a **866/873 (99 %)** — 61 manuales, 805 por semilla, 7 por grupo (todos `neck`, diferidos a 157.1). Las tablas de abajo se conservan como registro de la propuesta aprobada.
- **Alcance:** los **114 ejercicios distintos** que usan las rutinas del seed (`seedRoutineItems`): 66 llegan con semilla y 48 no tienen semilla (18 resolvían por zonas y 30 por grupo).
- **Aplicación:** 48 manuales + 11 correcciones sobre la semilla = **59 `muscles`**; más 50 Remo al mentón y 51 Patada de tríceps (base, fuera del lote). `1767` queda como estaba (decisión #1: manda la semilla) y `1587` sigue sin auditar.
- **Runtime:** la base de 52 sale de `seedExercises`; los 821 ampliados salen de `public/catalog/exercises-v3.json`, que lleva los 11 `muscles` de los extras (antes faltaban: el explorador mostraba Oblicuos en cero). `SEED_VERSION` 26 fuerza la re-siembra y `tests/unit/data/catalogRuntime.test.ts` ata el JSON al catálogo que corre.
- **Contrato:** motor principal `1.0`, asistencia real `0.4`, `0` explícito solo donde el catálogo/nombre lo sugiere y el ejercicio no lo trabaja, omitido si es irrelevante.
- **Modelo:** un primario por ejercicio, como la semilla, porque el multi-primario sigue diferido (decisión #3). Los compuestos afectados quedan marcados.
- **Reproducción:** volcado temporal sobre `seedRoutines`/`seedRoutineItems`/`MUSCLE_SEED` + `musclesOf`. Sin cambios de código ni de datos.

## Resumen

| Conjunto | Total | Sin cambios | Cambios propuestos | Sin auditar | Decisión abierta |
|---|---:|---:|---:|---:|---:|
| Con semilla | 66 | 53 | 11 | 1 | 1 |
| Sin semilla | 48 | 0 | 48 | 0 | — |
| **Lote 1** | **114** | 53 | 59 | 1 | 1 |

**Lectura:** los 66 con semilla se aceptan casi enteros (53 sin cambios, 11 correcciones puntuales, 1 sin auditar); los 48 manuales son propuestas nuevas, 8 de ellas en compuestos que tocan la decisión #3 y 3 que dan los primeros pesos reales a músculos huérfanos (`obliques` y `hip-flexors`). `serratus` y `tibialis` siguen en cero (F153.8).

## 1. Los 66 con semilla

La columna «semilla» es lo que hoy pinta el mapa. «Propuesta» es lo que se escribiría como `muscles` si se aprueba. `usos` = veces que aparece en las rutinas del seed.

| id | Ejercicio | Grupo | Semilla | Propuesta | Usos | Estado |
|---:|---|---|---|---|---:|---|
| 1 | Press de pecho con barra | pecho | P: chest · S: deltoids, triceps | sin cambios | 47 |  |
| 2 | Press inclinado con mancuernas | pecho | P: chest · S: deltoids, triceps | sin cambios | 39 |  |
| 1006 | Bicicleta en el aire | abdomen | P: abs | abs 1 · obliques 0.4 | 1 | **cambio** |
| 1045 | Sentadilla hack con barra | pierna | P: quadriceps · S: calves, forearm, hamstring | quadriceps 1 · calves 0.4 · forearm 0.4 · gluteal 0.4 · hamstring 0.4 | 1 | **cambio** |
| 1046 | Press de banca medio agarre con barra inclinado | pecho | P: chest · S: deltoids, triceps | sin cambios | 5 |  |
| 1060 | Cuerdas de batalla | hombro | P: deltoids · S: chest, forearm | sin cambios | 1 |  |
| 1064 | Banca salto | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 1 |  |
| 1080 | Bicicleta, estacionario | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 7 |  |
| 1086 | Sentadilla con peso corporal | pierna | P: quadriceps · S: gluteal, hamstring | sin cambios | 3 |  |
| 1087 | Zancada caminando con peso corporal | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 2 |  |
| 1090 | Bottoms Up | abdomen | P: abs | sin cambios | 1 |  |
| 1099 | Puente de glúteo | gluteo | P: gluteal · S: hamstring | sin cambios | 2 |  |
| 1104 | Cadera adducción con polea | pierna | P: quadriceps | adductors 1 | 5 | **cambio** |
| 1111 | Tríceps extensión con polea un brazo | triceps | P: triceps | sin cambios | 2 |  |
| 1113 | Apertura posterior en polea | hombro | P: deltoids | sin cambios | 1 |  |
| 1125 | Gemelo press prensa de piernas máquina | pierna | P: calves | sin cambios | 1 |  |
| 1126 | Elevación de gemelos mancuernas | pierna | P: calves | sin cambios | 1 |  |
| 1149 | Dominada supina | espalda | P: upper-back · S: biceps, forearm | sin cambios | 3 |  |
| 1152 | Cargada | pierna | P: hamstring · S: calves, forearm, gluteal, lower-back, quadriceps, deltoids, trapezius | quadriceps 1 · calves 0.4 · deltoids 0.4 · forearm 0.4 · gluteal 0.4 · hamstring 0.4 · lower-back 0.4 · trapezius 0.4 | 1 | **cambio** |
| 1164 | Jalón al pecho de agarre cerrado frontal | espalda | P: upper-back · S: biceps, deltoids | sin cambios | 5 |  |
| 1169 | Crunch cruzado | abdomen | P: abs | abs 1 · obliques 0.4 | 3 | **cambio** |
| 1176 | Crunch | abdomen | P: abs | sin cambios | 9 |  |
| 1183 | Crunch declinado | abdomen | P: abs | sin cambios | 1 |  |
| 1184 | Press de banca declinado con mancuernas | pecho | P: chest · S: deltoids, triceps | sin cambios | 1 |  |
| 1185 | Aperturas declinado con mancuernas | pecho | P: chest | sin cambios | 1 |  |
| 1196 | Fondos - versión tríceps | triceps | P: triceps · S: chest, deltoids | sin cambios | 1 |  |
| 1197 | Elevaciones de gemelos burro | pierna | P: calves | sin cambios | 2 |  |
| 1208 | Press de banca con mancuernas | pecho | P: chest · S: deltoids, triceps | sin cambios | 3 |  |
| 1211 | Cargada con mancuernas | pierna | P: hamstring · S: calves, forearm, gluteal, lower-back, quadriceps, deltoids, trapezius | quadriceps 1 · calves 0.4 · deltoids 0.4 · forearm 0.4 · gluteal 0.4 · hamstring 0.4 · lower-back 0.4 · trapezius 0.4 | 1 | **cambio** |
| 1235 | Curl con barra z | biceps | P: biceps | sin cambios | 1 |  |
| 1241 | Elíptica con máquina | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 1 |  |
| 1281 | Buenos días | pierna | P: hamstring · S: abs, gluteal, lower-back | sin cambios | 1 |  |
| 1290 | Flexiones en pino | hombro | P: deltoids · S: triceps | sin cambios | 2 |  |
| 1307 | Hiperextensiones (extensiones lumbares) | espalda | P: lower-back · S: gluteal, hamstring | sin cambios | 3 |  |
| 1317 | Aperturas inclinado con mancuernas | pecho | P: chest · S: deltoids | sin cambios | 2 |  |
| 1321 | Flexión inclinado | pecho | P: chest · S: deltoids, triceps | sin cambios | 1 |  |
| 1330 | Remo invertido | espalda | P: upper-back | upper-back 1 · biceps 0.4 | 2 | **cambio** |
| 1344 | Trotar, cinta | pierna | P: quadriceps · S: gluteal, hamstring | sin cambios | 1 |  |
| 1390 | Pecho press con máquina inclinado | pecho | P: chest · S: deltoids, triceps | sin cambios | 2 |  |
| 1426 | Press de banca con máquina | pecho | P: chest · S: deltoids, triceps | sin cambios | 1 |  |
| 1540 | Jalones de rack | espalda | P: lower-back · S: forearm, gluteal, hamstring, trapezius | lower-back 1 · forearm 0.4 · gluteal 0.4 · hamstring 0.4 · trapezius 0.4 · upper-back 0.4 | 1 | **cambio** |
| 1553 | Aperturas posteriores | hombro | P: deltoids | sin cambios | 2 |  |
| 1573 | Remo, estacionario | pierna | P: quadriceps · S: biceps, calves, gluteal, hamstring, lower-back, upper-back | sin cambios | 1 |  |
| 1575 | Correr, cinta | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 6 |  |
| 1579 | Patada de tijera | abdomen | P: abs | abs 1 · hip-flexors 0.4 · obliques 0.4 | 1 | **cambio** |
| 1582 | Press militar sentado con barra | hombro | P: deltoids · S: triceps | sin cambios | 2 |  |
| 1587 | Bíceps sentado | biceps | P: biceps · S: chest, deltoids | — | 2 | **sin auditar** |
| 1588 | Remo sentado con polea | espalda | P: upper-back · S: biceps, deltoids | sin cambios | 20 |  |
| 1590 | Elevación de gemelos sentado | pierna | P: calves | sin cambios | 9 |  |
| 1593 | Curl con mancuernas sentado | biceps | P: biceps | sin cambios | 1 |  |
| 1597 | Press sentado con mancuernas | hombro | P: deltoids · S: triceps | sin cambios | 1 |  |
| 1606 | Curl femoral sentado | pierna | P: hamstring | sin cambios | 1 |  |
| 1657 | Smith press de banca con máquina | pecho | P: chest · S: deltoids, triceps | sin cambios | 1 |  |
| 1670 | Smith sentadilla con máquina | pierna | P: quadriceps · S: calves, gluteal, hamstring, lower-back | sin cambios | 2 |  |
| 1673 | Smith una pierna sentadilla dividida | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 1 |  |
| 1689 | Salto en tijera | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 1 |  |
| 1711 | Curl inverso de pie con mancuernas | biceps | P: biceps · S: forearm | sin cambios | 1 |  |
| 1742 | Paso al cajón rodilla elevación | gluteo | P: gluteal · S: hamstring, quadriceps | sin cambios | 1 |  |
| 1744 | Peso muerto piernas rígidas con barra | pierna | P: hamstring · S: gluteal, lower-back | sin cambios | 1 |  |
| 1745 | Peso muerto piernas rígidas con mancuernas | pierna | P: hamstring · S: gluteal, lower-back | sin cambios | 2 |  |
| 1748 | Brazo jalón recto | espalda | P: upper-back | upper-back 1 · triceps 0.4 | 1 | **cambio** |
| 1754 | Superman | espalda | P: lower-back · S: gluteal, hamstring | sin cambios | 1 |  |
| 1767 | Muslo abductor | pierna | P: gluteal | gluteal 1 | 17 | sin cambios · decisión #1 |
| 1768 | Muslo adductor | pierna | P: adductors · S: gluteal, hamstring | adductors 1 | 2 | **cambio** |
| 1776 | Extensión de tríceps en polea con cuerda | triceps | P: triceps | sin cambios | 2 |  |
| 1794 | Caminando, cinta | pierna | P: quadriceps · S: calves, gluteal, hamstring | sin cambios | 6 |  |

### Cambios propuestos sobre la semilla (11)

- **1006 · Bicicleta en el aire**: Añadir oblicuos 0.4: es un crunch en bicicleta, no un crunch recto puro.
- **1045 · Sentadilla hack con barra**: Se mantiene el antebrazo (en la hack squat con barra la barra se sostiene detrás del cuerpo) y se añade glúteo 0.4, que la semilla no trae.
- **1104 · Cadera adducción con polea**: Error del dataset ya documentado: es aducción de cadera; el primario es el grupo aductor, no el cuádriceps.
- **1152 · Cargada**: Error documentado: la cargada es extensión de rodilla/cadera; el primario es cuádriceps, no isquios. Se conservan las asistencias de la semilla.
- **1169 · Crunch cruzado**: Añadir oblicuos 0.4: el crunch cruzado lleva el codo a la rodilla contraria.
- **1211 · Cargada con mancuernas**: Mismo caso que la cargada con barra (1152).
- **1330 · Remo invertido**: Añadir bíceps 0.4: el remo invertido flexiona el codo de verdad.
- **1540 · Jalones de rack**: La evidencia deja el lumbar como primario (erector spinae es motor principal en el rack pull) y suma dorsal 0.4 por la estabilización escapular.
- **1579 · Patada de tijera**: Añadir oblicuos y flexores de cadera 0.4: la EMG de tijeras muestra recto, oblicuo externo y flexores activos. El dataset lo marca como estiramiento (nota de honestidad).
- **1748 · Brazo jalón recto**: Añadir tríceps 0.4: la cabeza larga extiende el hombro en el jalón recto.
- **1768 · Muslo adductor**: Quitar glúteo/isquios: la máquina aductora trabaja el grupo aductor, no la cadena posterior.

### Sin auditar (1)

- **1587 · Bíceps sentado**: las instrucciones del dataset original son un **estiramiento asistido por un compañero** (categoría `stretching`, fuerza `static`) y la ficha del catálogo no describe el movimiento. Queda listado y sin peso, según la regla de honestidad. De paso: es un estiramiento usado como ejercicio de rutina; conviene revisar si debe seguir ahí (fuera de 153.4).

## 2. Los 48 sin semilla

| id | Ejercicio | Grupo | Propuesta (`muscles`) | Usos |
|---:|---|---|---|---:|
| 3 | Aperturas con mancuernas | pecho | chest 1 · deltoids 0.4 | 6 |
| 4 | Aperturas en máquina (pec-deck) | pecho | chest 1 · deltoids 0.4 | 7 |
| 5 | Fondos en paralelas | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | 13 |
| 6 | Cruces en polea (cable fly) | pecho | chest 1 · deltoids 0.4 | 7 |
| 7 | Dominadas (pull-ups) | espalda | upper-back 1 · biceps 0.4 · forearm 0.4 | 32 |
| 8 | Remo con barra | espalda | upper-back 1 · biceps 0.4 · lower-back 0.4 · trapezius 0.4 | 31 |
| 9 | Remo con mancuerna a una mano | espalda | upper-back 1 · biceps 0.4 · lower-back 0.4 | 12 |
| 10 | Remo en máquina | espalda | upper-back 1 · biceps 0.4 | 2 |
| 11 | Jalón al pecho en polea | espalda | upper-back 1 · biceps 0.4 | 27 |
| 12 | Peso muerto convencional | espalda | hamstring 1 · forearm 0.4 · gluteal 0.4 · lower-back 0.4 · quadriceps 0.4 | 20 |
| 13 | Curl de bíceps con barra | biceps | biceps 1 | 25 |
| 14 | Curl con mancuernas (martillo) | biceps | biceps 1 · forearm 0.4 | 31 |
| 15 | Curl en banco inclinado | biceps | biceps 1 | 5 |
| 16 | Curl de bíceps en polea baja | biceps | biceps 1 | 3 |
| 17 | Curl concentrado | biceps | biceps 1 | 5 |
| 18 | Press francés (skull crusher) | triceps | triceps 1 | 21 |
| 19 | Extensión de tríceps en polea alta | triceps | triceps 1 | 34 |
| 20 | Fondos en banco (tríceps) | triceps | triceps 1 · chest 0.4 · deltoids 0.4 | 5 |
| 21 | Extensión de tríceps detrás de la cabeza | triceps | triceps 1 | 4 |
| 22 | Press militar con barra | hombro | deltoids 1 · trapezius 0.4 · triceps 0.4 | 29 |
| 23 | Press con mancuernas (hombro) | hombro | deltoids 1 · triceps 0.4 | 18 |
| 24 | Elevaciones laterales | hombro | deltoids 1 | 35 |
| 25 | Elevaciones frontales | hombro | deltoids 1 | 5 |
| 26 | Face pull / elevaciones posteriores | hombro | deltoids 1 · biceps 0.4 · trapezius 0.4 · upper-back 0.4 | 18 |
| 27 | Sentadilla con barra | pierna | quadriceps 1 · calves 0.4 · gluteal 0.4 · hamstring 0.4 · lower-back 0.4 | 63 |
| 28 | Sentadilla goblet con mancuerna | pierna | quadriceps 1 · gluteal 0.4 · hamstring 0.4 | 16 |
| 29 | Prensa de piernas | pierna | quadriceps 1 · adductors 0.4 · gluteal 0.4 · hamstring 0.4 | 24 |
| 30 | Extensión de piernas (máquina) | pierna | quadriceps 1 | 33 |
| 31 | Curl femoral | pierna | hamstring 1 | 31 |
| 32 | Zancadas con mancuernas | pierna | quadriceps 1 · gluteal 0.4 · hamstring 0.4 | 38 |
| 33 | Peso muerto rumano | pierna | hamstring 1 · gluteal 0.4 · lower-back 0.4 | 28 |
| 34 | Hip thrust | gluteo | gluteal 1 · hamstring 0.4 | 37 |
| 35 | Peso muerto sumo | gluteo | gluteal 1 · adductors 0.4 · hamstring 0.4 · lower-back 0.4 · quadriceps 0.4 | 9 |
| 36 | Plancha (plank) | abdomen | abs 1 · obliques 0.4 | 41 |
| 37 | Crunch en máquina | abdomen | abs 1 | 7 |
| 38 | Elevación de piernas colgado | abdomen | abs 1 · hip-flexors 0.4 · obliques 0.4 | 26 |
| 39 | Encogimientos con mancuernas | trapecios | trapezius 1 | 4 |
| 40 | Curl de muñeca con barra | antebrazo | forearm 1 | 3 |
| 41 | Press declinado | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | 3 |
| 42 | Flexiones | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | 7 |
| 43 | Pullover con mancuerna | espalda | chest 1 · triceps 0.4 · upper-back 0.4 | 4 |
| 44 | Curl Scott / predicador | biceps | biceps 1 | 4 |
| 45 | Press banca agarre cerrado | triceps | triceps 1 · chest 0.4 · deltoids 0.4 | 6 |
| 46 | Press Arnold | hombro | deltoids 1 · triceps 0.4 | 4 |
| 47 | Sentadilla búlgara | pierna | quadriceps 1 · gluteal 0.4 · hamstring 0.4 | 7 |
| 48 | Elevación de gemelos de pie | pierna | calves 1 | 28 |
| 49 | Crunch en polea | abdomen | abs 1 | 14 |
| 52 | Plancha lateral | abdomen | obliques 1 · abs 0.4 · gluteal 0.4 | 17 |

### Notas de las propuestas que tocan decisiones abiertas

- **5 · Fondos en paralelas**: Fondos en paralelas (versión pecho); la versión tríceps es el 1196. Candidato a tríceps primario con #3.
- **12 · Peso muerto convencional**: Peso muerto convencional: cadena posterior. El primario isquios alinea con el modelo de volumen de F137; el catálogo lo archiva como `espalda` (desacuerdo, ver §3).
- **26 · Face pull / elevaciones posteriores**: Face pull: deltoides posterior + trapecio + dorsal alto; bíceps asiste (NASM).
- **27 · Sentadilla con barra**: Sentadilla: cuádriceps primario. Compuesto candidato a segundo primario (#3).
- **28 · Sentadilla goblet con mancuerna**: Goblet: mismo criterio que la sentadilla. Compuesto candidato a segundo primario (#3).
- **29 · Prensa de piernas**: Prensa: cuádriceps + glúteo/isquios/aductor. Es el ejemplo citado para multi-primario (#3).
- **32 · Zancadas con mancuernas**: Zancada: cuádriceps + glúteo/isquios. Compuesto candidato a segundo primario (#3).
- **35 · Peso muerto sumo**: Sumo: glúteo + cuádriceps/aductor/isquios/lumbar. Compuesto candidato a segundo primario (#3).
- **36 · Plancha (plank)**: Plancha: recto + oblicuos (uno de los pocos manuales que cubre el huérfano).
- **38 · Elevación de piernas colgado**: Elevación de piernas colgado: recto >130 % MVC y oblicuo externo 88 % (McGill 2014); ExRx lo archiva como flexores de cadera. Cubre el huérfano.
- **43 · Pullover con mancuerna**: La EMG manda pecho sobre dorsal (Marchetti 2011; Muyor 2022) y el tríceps largo trabaja. El catálogo lo archiva como `espalda` (desacuerdo, ver §3).
- **45 · Press banca agarre cerrado**: Press cerrado: tríceps + pecho/hombro. Compuesto candidato a segundo primario (#3).
- **52 · Plancha lateral**: Plancha lateral: oblicuo externo alto y glúteo medio >69 % MVIC estabilizando la cadera (PMC4137676). Primer primario de oblicuos del lote (huérfano cubierto).

## 3. Evidencia consultada (2026-11-17)

Búsqueda pedida por el usuario para los casos con duda. La evidencia **revirtió dos propuestas** (pullover y rack pull) y **afinó varias más**. En todos los casos se cita la fuente y se distingue la evidencia fuerte del consenso.

| Tema | Fuente | Qué aporta | Efecto |
|---|---|---|---|
| Peso muerto convencional y sumo | Escamilla et al. 2002 (MSSE, PMID 11932579); Fletcher et al. 2025 (IUSCA); Frontiers 2025 | Convencional: bíceps femoral, glúteo y erectores con activación alta y comparable. Sumo: más cuádriceps (vastos) y aductor, glúteo similar | Confirma el reparto actual; **refuerza el multi-primario** (decisión #3) |
| Rack pull | Camara et al. 2014 (JSCR); consenso Healthline / The Workout Mag / RepDB / FORMA | Erector spinae y trapecio son primarios; dorsal y lats estabilizan; glúteo/isquios asisten | **Revirtió mi cambio**: el lumbar sigue primario; se suma dorsal 0.4 |
| Pullover | Marchetti & Uchida 2011 (J Appl Biomech, PMID 21975179); Muyor 2022 (Appl Sci); Pezarat-Correia 2020 | Pecho > dorsal de forma consistente; el tríceps largo trabaja | **Revirtió mi cambio**: primario `chest`; dorsal y tríceps 0.4 |
| Straight-arm pulldown | Muyor 2022 (Appl Sci) | Dorsal y tríceps más altos que en el pullover | Confirma `upper-back 1` + `triceps 0.4` |
| Dips en paralelas | Contreras 2011 (fine-wire) y Lauver 2012 (JSCR), citados en revisiones | Con inclinación de torso ~30°, pecho 87 % MVC y tríceps 74 %; erguido manda tríceps | Confirma pecho primario + tríceps/hombro 0.4 |
| Elevación de piernas colgado | McGill et al. 2014 (J Sports Sci); ExRx | Recto >130 % MVC y oblicuo externo 88 %; ExRx lo archiva en flexores de cadera | Suma oblicuos 0.4 al 38 |
| Plancha lateral | Youdas et al. (PMC4137676); Murofushi 2023 | Oblicuo externo ~63 % MVIC; glúteo medio >69 % MVIC estabilizando la cadera | Suma glúteo 0.4 al 52 |
| Bicicleta / crunch cruzado | ACE 2001 (Francis & Davis); Silva 2020 (JSCR) | La rotación la producen los oblicuos; el recto sostiene la flexión | Confirma oblicuos 0.4 en 1006 y 1169 |
| Patada de tijera | PMC9505236 (2022) | Recto inferior y oblicuo externo activos; los flexores mueven la pierna | Suma oblicuos 0.4 al 1579 |
| Máquina de abducción | ScienceDirect 2022 (GMed vs TFL) | El glúteo medio es el objetivo de la máquina | Confirma `gluteal` (decisión #1: semilla) |
| Máquina de aducción | Serner et al. 2014 (BJSM); PMC3867074 | Aductor longus alto; glúteos y abdominales bajos | Confirma quitar glúteo/isquios del 1768 |
| Face pull | NASM Exercise Library; Yoo 2017 | Deltoides posterior y romboides primarios; trapecio medio e infraespinoso secundarios; bíceps asiste | Suma bíceps 0.4 al 26 |
| Hack squat con barra | Free Exercise DB (instrucciones) | La barra se sostiene detrás del cuerpo: el antebrazo trabaja isométrico | **Revirtió** quitar el antebrazo; se suma glúteo |
| Seated Biceps | Free Exercise DB (instrucciones originales) | Es un estiramiento asistido por un compañero, no un ejercicio de fuerza | Confirma **sin auditar** |

**Límite honesto:** varias fuentes de rack pull y face pull son revisiones o bibliotecas de ejercicio, no ensayos con EMG del ejercicio exacto; se usan solo donde el consenso es claro. Los estudios de EMG citados son de poblaciones pequeñas y las comparaciones entre estudios no son directas.

**Fuentes (URLs):**
- Escamilla et al. 2002 — https://pubmed.ncbi.nlm.nih.gov/11932579
- Fletcher et al. 2025 (IUSCA) — https://journal.iusca.org/index.php/Journal/article/download/396/488
- Frontiers 2025 (convencional vs sumo) — https://www.frontiersin.org/journals/bioengineering-and-biotechnology/articles/10.3389/fbioe.2025.1597209/full
- Marchetti & Uchida 2011 — https://pubmed.ncbi.nlm.nih.gov/21975179
- Muyor et al. 2022 (pullover vs straight-arm) — https://www.mdpi.com/2076-3417/12/21/11138
- McGill et al. 2014 (hanging leg raise) — https://pubmed.ncbi.nlm.nih.gov/25111163
- Side bridge (PMC4137676) — https://pmc.ncbi.nlm.nih.gov/articles/PMC4137676/
- EMG de tijeras y crunches (PMC9505236) — https://pmc.ncbi.nlm.nih.gov/articles/PMC9505236/
- Serner et al. 2014 (aducción de cadera, BJSM) — https://bjsm.bmj.com/content/48/14/1108
- Hip adduction machine (PMC3867074) — https://pmc.ncbi.nlm.nih.gov/articles/PMC3867074
- Hip abduction machine (GMed vs TFL) — https://www.sciencedirect.com/science/article/abs/pii/S1360859222000018
- NASM Face Pull — https://www.nasm.org/resource-center/exercise-library/face-pull
- Rack pull (revisión) — https://theworkoutmag.com/training/rack-pulls-for-back-technique-programming
- Free Exercise DB (dataset original) — https://github.com/yuhonas/free-exercise-db

## 4. Lo que necesita decisión

| # | Tema | Caso del lote 1 | Recomendación |
|---|---|---|---|
| 1 | Abductores: catálogo `pierna` vs semilla `gluteal` | 1767 Muslo abductor | **Resuelta**: manda la semilla (`gluteal 1`); el mapa usa el dato fino |
| 3 | Multi-primario en compuestos | 5, 12, 27, 28, 29, 32, 35, 45 | **Abierta**: se aplicó un primario; sumar el segundo **solo** donde es motor real (prensa, cargada, peso muerto) cuando se cierre la decisión. La evidencia de peso muerto la respalda |
| — | Primario fuera del grupo del catálogo | 12 Peso muerto (grupo `espalda`, propuesta `hamstring`); 43 Pullover (grupo `espalda`, propuesta `chest`) | Misma clase que los 8 abductores: el dato fino manda; documentar como desacuerdo conocido |

## 5. Qué sigue

1. ~~Aprobación de esta tabla~~ **Hecha y aplicada el 2026-11-17**: 59 `muscles` en el catálogo, cobertura **864/873 (99 %)**; invariantes en `tests/unit/data/manualMuscles.test.ts`. Además se auditaron los dos base que quedaban sin precisión (50 Remo al mentón, 51 Patada de tríceps): **866/873 (99 %)**; los **7 de `neck`** (1335, 1336, 1414, 1415, 1446, 1605, 1627) quedan pendientes de la decisión #2, diferida a 157.1.
2. **153.5 — pase ciego del 20 %** sobre este lote: bloqueado, requiere un auditor independiente (el runtime denegó el permiso de subagentes).
3. 153.7 (lotes 2..N) y 153.8 (contenido para `serratus` y `tibialis`). Quedan 9 ejercicios sin precisión: todos resuelven por grupo y están fuera del lote 1.
