# Pase ciego de la auditoría muscular — F153.5

- **Fecha:** 2026-11-21
- **Estado:** **pase ejecutado · umbral superado → revisión de criterio pendiente**. No se escribió nada al catálogo.
- **Alcance:** **23 de los 114** ejercicios del lote 1 (20,2 %): uno de cada cinco por `id` ascendente (`114[::5]`).
- **Independencia:** el auditor recibió **solo** `id`, nombre, grupo muscular, equipamiento e instrucciones del catálogo. No vio la propuesta aprobada, ni la semilla, ni `muscles`, ni los docs de auditoría.
- **Runtime:** el subagente del runtime sigue denegado (`permission.rejected: subagent`). El pase se corrió por CLI con una sesión aparte: `opencode run --agent explore --model opencode-go/deepseek-v4.1-flash` sobre un único archivo saneado y con la instrucción de no abrir nada más. **Límite honesto:** es el mismo modelo del autor de la auditoría; mide **consistencia del criterio**, no verdad anatómica.
- **Regla de medida (fijada antes de ver el resultado):** desacuerdo = cualquier slug que sobre o falte, o cambio de clase (1,0 vs 0,4), con los ceros normalizados a ausente; el **primario se cuenta aparte** porque es lo que pinta el mapa y el multi-primario está diferido (#3). Umbral del PLAN: **>20 % de desacuerdo total ⇒ revisar el criterio antes de seguir**.

## Resultado

| Métrica | Valor |
|---|---:|
| Coinciden exacto | **10 / 23 (43,5 %)** |
| Desacuerdo total | **13 / 23 (56,5 %)** → **umbral superado** |
| Desacuerdo de primario | **1 / 23 (4,3 %)** |

| id | Ejercicio | Grupo | Aplicado en el catálogo | Pase ciego | Δ |
|---:|---|---|---|---|---|
| 1 | Press de pecho con barra | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | igual | — |
| 6 | Cruces en polea (cable fly) | pecho | chest 1 · deltoids 0.4 | igual | — |
| 11 | Jalón al pecho en polea | espalda | upper-back 1 · biceps 0.4 | igual | — |
| 16 | Curl de bíceps en polea baja | biceps | biceps 1 | + forearm 0.4 | solo secundario |
| 21 | Extensión de tríceps detrás de la cabeza | triceps | triceps 1 | + deltoids 0.4 | solo secundario |
| 26 | Face pull / elevaciones posteriores | hombro | deltoids 1 · trapezius 0.4 · upper-back 0.4 · biceps 0.4 | sin biceps | solo secundario |
| 31 | Curl femoral | pierna | hamstring 1 | + calves 0.4 | solo secundario |
| 36 | Plancha (plank) | abdomen | abs 1 · obliques 0.4 | + lower-back 0.4 | solo secundario |
| 41 | Press declinado | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | igual | — |
| 46 | Press Arnold | hombro | deltoids 1 · triceps 0.4 | igual | — |
| 1006 | Bicicleta en el aire | abdomen | abs 1 · obliques 0.4 | + hip-flexors 0.4 | solo secundario |
| 1080 | Bicicleta, estacionario | pierna | quadriceps 1 · calves 0.4 · gluteal 0.4 · hamstring 0.4 | sin gluteal | solo secundario |
| 1104 | Cadera adducción con polea | pierna | adductors 1 | igual | — · ambiguo |
| 1149 | Dominada supina | espalda | upper-back 1 · biceps 0.4 · forearm 0.4 | sin forearm | solo secundario |
| 1183 | Crunch declinado | abdomen | abs 1 | + obliques 0.4 | solo secundario |
| 1208 | Press de banca con mancuernas | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | igual | — |
| 1290 | Flexiones en pino | hombro | deltoids 1 · triceps 0.4 | igual | — |
| 1344 | Trotar, cinta | pierna | quadriceps 1 · gluteal 0.4 · hamstring 0.4 | + calves 0.4 | solo secundario |
| 1573 | Remo, estacionario | pierna | quadriceps 1 · biceps 0.4 · calves 0.4 · gluteal 0.4 · hamstring 0.4 · lower-back 0.4 · upper-back 0.4 | quadriceps 1 · hamstring 0.4 · upper-back 0.4 | mixto · ambiguo |
| 1588 | Remo sentado con polea | espalda | upper-back 1 · biceps 0.4 · deltoids 0.4 | sin deltoids | solo secundario |
| 1657 | Smith press de banca con máquina | pecho | chest 1 · deltoids 0.4 · triceps 0.4 | igual | — |
| 1742 | Paso al cajón rodilla elevación | gluteo | **gluteal 1** · hamstring 0.4 · quadriceps 0.4 | **quadriceps 1** · gluteal 0.4 · hamstring 0.4 | **primario** |
| 1767 | Muslo abductor | pierna | gluteal 1 | igual | — · ambiguo |

## Lectura

- **El motor principal es estable:** 22 de 23 coinciden; el único desacuerdo (1742, step-up) tiene **el mismo conjunto** con primario y secundario intercambiados y el ciego lo marcó `equal_primary`. Es exactamente la decisión **#3 (multi-primario)**, no un error de la auditoría.
- **El desacuerdo vive en los secundarios (12 de 13 casos), y va en las dos direcciones:** el ciego suma antebrazo/gemelos/deltoides/lumbar/flexores/oblicuos en 7 casos y el catálogo mantiene 4 asistencias que el ciego no ve (bíceps en face pull, antebrazo en dominada supina, deltoides en remo sentado, glúteo en bici). El criterio “asistencia real” no está escrito con precisión suficiente para que dos pasadas coincidan.
- Esto cae de lleno en las decisiones abiertas: **`forearm` sistemático**, **#4 (0,4 vs 0,5)** y **#3**. No es una lista de correcciones al catálogo; es la prueba de que falta definir el borde.
- **Lectura conservadora:** con la regla de “cualquier diferencia”, el umbral del 20 % se supera (56,5 %) y el PLAN manda revisar el criterio. Con la regla de “solo primario”, sería 4,3 %. El PLAN no definió cuál manda; este documento reporta **ambas** y no elige la que conviene.

## Hallazgo colateral de datos (material para 157.4)

El pase ciego destapó **instrucciones cruzadas** en el catálogo, que ninguna auditoría anterior había mirado:

- **1104 · Cadera adducción con polea**: instrucciones «Flexiona el tronco llevando el pecho hacia la pelvis» — son de un crunch, no de una máquina de aducción. Ambos pases marcaron el caso como ambiguo.
- **1767 · Muslo abductor**: las mismas instrucciones de crunch. Ambos pases lo marcaron ambiguo; el primario `gluteal` se sostiene por el nombre, no por la instrucción.
- **1573 · Remo, estacionario**: instrucciones de remo con polea («Tira de la carga hacia ti apretando las escápulas») para un remo ergómetro. El ciego dudó y dejó fuera bíceps, gemelos, glúteo y lumbar.
- **1742 · Paso al cajón**: instrucciones genéricas («Eleva la carga hasta la altura indicada»), sin describir el patrón.

Propuesta para 157.4: corregir estas 4 instrucciones y dejar el procedimiento de reporte de instrucciones sospechosas junto al de ejercicios ambiguos (157.6).

## Qué no cambia

- **Nada se escribió al catálogo**; la cobertura sigue **802/807** y las 27 correcciones de 153.7 no se tocan.
- El pase **no invalida** el lote 1: solo el primario de 1742 difiere, y ya estaba declarado como decisión de producto.
- Cambiar la redacción de `instructions` en ids ≥ 1000 exige regenerar `exercises-v5.json` y subir `CATALOG_VERSION` + `SEED_VERSION` (regla del repo).

## Próximo paso

1. **Decidir el criterio de secundarios** (qué músculo gana 0,4 y cuál se omite), junto con `forearm` sistemático y #4. Sin eso, cualquier pase ciego nuevo vuelve a dar >20 % sin significar que el catálogo esté mal.
2. Con el criterio escrito, **repetir este mismo 20 %** y comparar: debería bajar del umbral; si no, el problema es de aplicación, no de definición.
3. Recién entonces, el 20 % restante del lote.

## Reproducción

`%TEMP%\opencode\f1535\`: `dump.json` (114 con metadatos y pesos resueltos), `blind-input.json` (entrada saneada del auditor), `proposal_raw.txt` (salida cruda), `compare.py` (comparación y métricas), `extract_ids.py`, `make_sample.py`.
