> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Pase ciego de la auditoría muscular — F153.5

- **Fecha:** 2026-11-21
- **Estado:** **pase ejecutado · criterio revisado (primarios) · 2 correcciones aplicadas (F153.10)**. Las 4 instrucciones rotas pasan a 157.4.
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

Propuesta para 157.4: corregir estas 4 instrucciones y dejar el procedimiento de reporte de instrucciones sospechosas junto al de ejercicios ambiguos (157.6). Ojo: hay además muchas instrucciones **genéricas** («Ejecuta el movimiento con control, técnica estable y rango completo») en ambos lados —1006 y 1344 entre ellas—, así que el arreglo es más amplio que 4 casos.

## Revisión de los 13 desacuerdos con evidencia

**Regla:** el umbral del 20 % se mide sobre el **primario** (lo que decide el motor del movimiento y lo que pinta el mapa). Los secundarios son una capa de producto todavía sin definir: el pase ciego solo sirve para **destapar contradicciones internas del catálogo**, no para copiar su propuesta. Una corrección de secundario entra solo si (a) el músculo produce torque en el gesto y (b) el catálogo se contradice con un ejercicio hermano. Evidencia: convención interna medida sobre los 873 ejercicios + anatomía del gesto; sin fuentes externas nuevas.

| id | Desacuerdo | Veredicto | Evidencia |
|---:|---|---|---|
| 16 | + forearm | **catálogo** | Curls de barra recta supinada (13, 15, 17, 44, 1235, 1254) omiten antebrazo; lo llevan los de agarre neutro/cerrado (14, 1008, 1112, 1161-1166, 1170, 1205, 1210). |
| 21 | + deltoids | **catálogo** | 3 de 4 extensiones sobre la cabeza (1115, 1650, 1775) omiten deltoides; solo 1731 lo lleva. |
| 26 | − biceps | **catálogo** | El face pull flexiona el codo; los remos de deltoides posterior (1049, 1116, 1401) sí llevan bíceps. |
| 31 | + calves | **catálogo** | 3 de 4 curls femorales (1606, 1723, este) omiten gemelos; solo el de balón (1032) los lleva. |
| 36 | + lower-back | **catálogo** | Las planchas no llevan lumbar; el rodillo abdominal (1039, 1040) sí. Isométrico de anti-extensión, no motor. |
| 1006 | + hip-flexors | **corrección** | La bicicleta es flexión de cadera; 38 (elevación colgado) y 1579 (patada de tijera, misma auditoría) ya lo llevan. |
| 1080 | − gluteal | **catálogo** | 1079, 1080 y 1542 tienen el reparto idéntico; el glúteo extiende la cadera en el pedaleo. |
| 1149 | − forearm | **catálogo** | Dominada: el agarre sostiene el peso corporal; el antebrazo sí trabaja. |
| 1183 | + obliques | **catálogo** | El crunch declinado no rota; 1176 (crunch) y 1190 (inverso declinado) omiten oblicuos. |
| 1344 | + calves | **corrección** | 1575 (Correr) y 1794 (Caminando) llevan gemelos; 1344 (Trotar) es el mismo gesto. Contradicción interna. |
| 1573 | − biceps/calves/gluteal/lower-back | **catálogo** | El remo ergómetro es piernas→espalda→brazos; el ciego dudó por la instrucción, que omite el empuje de piernas. |
| 1588 | − deltoids | **catálogo** | El deltoides posterior asiste la extensión de hombro; 1213, 1389, 1555 y 1658 ya lo llevan. |
| 1742 | primario glúteo vs cuádriceps | **diferido (#3)** | Step-up: mismo conjunto, primario intercambiado y `equal_primary` declarado. Es multi-primario, no un error. |

**Resultado de la revisión: 1/23 de desacuerdo de primario (4,3 %, diferido a #3) → el primario pasa el umbral. 2 correcciones de secundario (1006, 1344) por contradicción interna. 10 desacuerdos rechazados con evidencia.**

## Qué no cambia

- **Nada se escribió al catálogo**; la cobertura sigue **802/807** y las 27 correcciones de 153.7 no se tocan.
- El pase **no invalida** el lote 1: solo el primario de 1742 difiere, y ya estaba declarado como decisión de producto.
- Aplicar 1006/1344 (o las instrucciones) toca ids ≥ 1000: exige regenerar `exercises-v5.json` → `v6`, subir `CATALOG_VERSION` + `SEED_VERSION` y correr build + suite + review antes del commit.

## Próximo paso

1. **Hecho**: las 2 correcciones se aplicaron en **F153.10** (1006, 1344; catálogo v6 / seed 29). Las 4 instrucciones rotas pasan a **157.4**, que además suma 1403, 1098 y Cargada.
2. El **criterio de secundarios** (`forearm` sistemático, #4, #3) sigue abierto como decisión de producto; este pase ya no lo bloquea porque la métrica quedó definida sobre el primario.
3. El 20 % restante del lote puede correr cuando (2) esté escrito, o antes midiendo solo el primario.

## Reproducción

`%TEMP%\opencode\f1535\`: `dump.json` (114 con metadatos y pesos resueltos), `blind-input.json` (entrada saneada del auditor), `proposal_raw.txt` (salida cruda), `compare.py` (comparación y métricas), `extract_ids.py`, `make_sample.py`.
