> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Auditoría del lote 3 — grupos chicos (F153.7)

- **Fecha:** 2026-11-19
- **Estado:** **APLICADA**. 16 `muscles` escritos en `src/data/seed/exercisesExtra/abdomen.ts`; catálogo runtime **`exercises-v5.json`** (`CATALOG_VERSION = 'v5'`) y `SEED_VERSION = '28'`. Manuales 72 → **88**.
- **Alcance:** los **241 ejercicios sin auditar** de abdomen (85), tríceps (64), bíceps (47), antebrazo (24) y glúteo (21). Todos con semilla, ninguno con `muscles`.
- **Método:** mismo escaneo de alto signal del lote 2 (contradicciones nombre/primario, estiramientos/SMR, secundarios obvios) con vocabulario por grupo.

## Resumen

| Grupo | Sin auditar | Correcciones | Nota |
|---|---:|---:|---|
| Abdomen | 85 | **16** | Flexiones laterales, giros y crunches oblicuos con `abs` de primario |
| Tríceps | 64 | 0 | El seed es correcto; los avisos de «agarre cerrado» eran falsos positivos |
| Bíceps | 47 | 0 | El seed es correcto; todos los `curl` son bíceps |
| Antebrazo | 24 | 0 | Correcto: los curls de muñeca son antebrazo |
| Glúteo | 21 | 0 | Correcto: las patadas traseras son glúteo |
| **Total** | **241** | **16** | |

## Correcciones aplicadas (todas abdomen → obliques)

| id | Ejercicio | Semilla | Propuesta |
|---:|---|---|---|
| 1055 | Flexión lateral con barra | abs 1 | **obliques 1 · abs 0.4** |
| 1088 | Crunch en bosu con polea y flexiones laterales | abs 1 | ídem |
| 1109 | Giro de judo en polea | abs 1 | ídem |
| 1117 | Giros rusos en polea | abs 1 | ídem |
| 1188 | Oblicuo crunch declinado | abs 1 | ídem |
| 1228 | Flexión lateral con mancuerna | abs 1 | ídem |
| 1367 | Crunch alterno oblicuo giros de rodillas con polea | abs 1 | ídem |
| 1432 | Giro completo con balón medicinal | abs 1 | ídem |
| 1448 | Oblicuo crunch | abs 1 | ídem |
| 1449 | Oblicuo crunch suelo | abs 1 | ídem |
| 1454 | Flexiones laterales en polea alta a un brazo | abs 1 | ídem |
| 1508 | Disco giro | abs 1 | ídem |
| 1576 | Giro ruso | abs 1 | ídem |
| 1583 | Giro sentado con barra | abs 1 | ídem |
| 1623 | Navaja lateral | abs 1 | ídem |
| 1796 | Flexión lateral con balón con carga | abs 1 | ídem |

**Evidencia:** la flexión lateral y la rotación de tronco tienen a los oblicuos como motor principal; el dataset los archiva bajo «abdominals», que la semilla mapea a `abs`. Es la misma clase que las correcciones `1006`/`1045` del lote 1. `abs 0.4` se mantiene como estabilizador. El primario sigue siendo uno solo (multi-primario diferido, #3).

## Diferido

1. **Estiramientos/SMR** (7 en estos grupos: 1096, 1369, 1493, 1611, 1703, 1722, 1774, 1778, 1815, 1506) → decisión **157.6**.
2. **`forearm` en curls** (~25): misma decisión de producto que en tirones; no se toca acá.
3. **Falsos positivos del escaneo**: «Rodillo abdominal» (1039/1040/1050) son *ab rollouts*, no SMR; «agarre cerrado» en tríceps no es antebrazo.
4. **Dataset mal agrupado (157.4)**: `1098 Elevaciones de glúteo` está en abdomen con `abs` de primario (es extensión de cadera) y `1403 Curl lumbar` está en abdomen con instrucciones de curl de bíceps. Corregir solo `muscles` rompería el invariante «el primario cae en el grupo del ejercicio»; necesitan arreglo de `muscleGroup`, fuera de este lote.

## Cierre del resto del catálogo

Trapecios (**14** sin auditar: encogimientos con barra/polea/máquina, remos al mentón, cargada encogimiento, dominada escapular) se revisó aparte: **14/14 con la semilla correcta**, cero correcciones. Con esto, los **812** ejercicios sin muscles que quedaban tras el lote 1 están auditados: 557 + 241 + 14.

## Verificación

- Build limpio · suite **278 archivos / 2444 passed + 1 skipped**.
- Pixel_10: catálogo **v5 con 38 manuales** servido (200) y el explorador de **oblicuos** lista «Flexión lateral con barra», «Giro ruso», «Oblicuo crunch» y «Navaja lateral» como objetivo principal. El emulador se apagó antes del chequeo negativo sobre `abs`; ese lado queda cubierto por los pins de datos (`manualMuscles`/`catalogRuntime`), no por una lectura visual.
