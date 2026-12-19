> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Auditoría del lote 2 — pasada de alto signal (F153.7)

- **Fecha:** 2026-11-19
- **Estado:** **APLICADA (2026-11-19)**. Los 11 `muscles` están escritos en `src/data/seed/exercisesExtra/*`, el catálogo runtime pasó a **`exercises-v4.json`** (`CATALOG_VERSION = 'v4'`) y `SEED_VERSION = '27'`. Manuales: 61 → **72**; cobertura de precisión sigue **866/873**. Verificado en Pixel_10: las dos patadas de glúteo aparecen como objetivo principal de `gluteal` y desaparecen de `quadriceps`; catálogo v4 con 22 manuales; 0 `pageerror`.
- **Alcance:** los **557 ejercicios sin auditar** de los 4 grupos grandes — pierna 261, hombro 120, espalda 98, pecho 78. Todos tienen semilla; ninguno tiene `muscles` manual.
- **Método:** volcado de semilla + escaneo por contradicciones nombre/primario, estiramientos/SMR con músculos asignados y secundarios obvios ausentes. Solo se propone cambio donde la anatomía lo respalda; el resto se acepta como semilla (no se reescribe lo que está bien).

## Resumen

| Conjunto | Total | Correcciones propuestas | Acepta semilla | Diferido |
|---|---:|---:|---:|---:|
| Lote 2 (4 grupos grandes) | 557 | **11** | 516 | 30 |

- **11 correcciones** en 9 ejercicios (tabla abajo).
- **516** quedan con la semilla tal cual: el mapeo del dataset es coherente con el nombre y el grupo.
- **30 diferidos**: estiramientos/SMR con músculos asignados → decisión **157.6** (el usuario ya la difirió; `1587` es el precedente). No se tocan acá.

## Correcciones propuestas

### Primario

| id | Ejercicio | Semilla | Propuesta | Evidencia |
|---:|---|---|---|---|
| 1203 | Patada de glúteo a dos piernas | quadriceps 1 · S: gluteal, adductors, calves, hamstring | **gluteal 1 · hamstring 0.4** | Extensión de cadera en cuadrupedia: el motor es el glúteo mayor, no el cuádriceps. |
| 1642 | Patada de glúteo a una pierna | quadriceps 1 · S: calves, hamstring | **gluteal 1 · hamstring 0.4** | Mismo patrón, unilateral. |

### Secundarios

| id | Ejercicio | Semilla | Propuesta | Evidencia |
|---:|---|---|---|---|
| 1171 | Cruce bandas | chest 1 · S: biceps, deltoids | **chest 1 · deltoids 0.4** | Un fly de pie con bandas no flexiona el codo: el bíceps no participa. |
| 1553 | Aperturas posteriores | deltoids 1 | **deltoids 1 · upper-back 0.4** | Pájaros: el deltoides posterior mueve y los romboides estabilizan la escápula. |
| 1554 | Aperturas posteriores rotación externa | deltoids 1 | **deltoids 1 · upper-back 0.4** | Ídem. |
| 1558 | Aperturas inverso con máquina | deltoids 1 | **deltoids 1 · upper-back 0.4** | Ídem. |
| 1501 | Inclinación pélvica hacia el puente | lower-back 1 | **lower-back 1 · gluteal 0.4** | La retroversión con puente activa glúteo. |
| 1602 | Buenos días sentado | lower-back 1 · S: gluteal | **lower-back 1 · gluteal 0.4 · hamstring 0.4** | Bisagra de cadera: isquios como motor secundario. |
| 1033 | Asistido dominada con banda | upper-back 1 · S: abs, forearm | **upper-back 1 · biceps 0.4 · forearm 0.4 · abs 0.4** | Tirón vertical: el bíceps flexiona el codo de verdad. |
| 1240 | Remos en polea elevados | upper-back 1 · S: trapezius | **upper-back 1 · trapezius 0.4 · biceps 0.4** | Remo: flexión de codo bajo carga. |
| 1389 | Alto remo con máquina | upper-back 1 | **upper-back 1 · biceps 0.4 · deltoids 0.4** | Remo alto: además de tracción, elevación de hombro. |

## Diferido (no se toca en este lote)

1. **Estiramientos y SMR con músculos asignados (30)**: 1062, 1142, 1147, 1234, 1238, 1007, 1021, 1128, 1129, 1130, 1138, 1259, 1284, 1288, 1289, 1310, 1327, 1328, 1333, 1383, 1451, 1452, 1502, 1503, 1513, 1535, 1536, 1574, 1591, 1599, 1604, 1626, 1686, 1715, 1717, 1718, 1737, 1790, 1813 (lista del escaneo; algunos son límite). Son la misma clase que `1587`: la decisión **157.6** define si se les pone `0` explícito o se excluyen.
2. **`forearm` sistemático en tirones (~45)**: remos y pesos muertos con barra/mancuerna/kettlebell/dominadas sin `forearm` en la semilla. Fisiológicamente el agarre trabaja, pero sumarlo cambia la fatiga de antebrazo en casi todos los días de tirón: **decisión de producto**, no de auditoría. Se propone tratarlo como lote propio.
3. **Multi-primario en compuestos**: sigue diferido (decisión #3).
4. **`hip-flexors` (F153.8)**: `1302 Flexión de cadera con banda` es el ejercicio que podría pintarlo, pero `attributeVolume` lo excluye por patrón de movilidad (`volumeGroup.ts`). Asignarle `muscles` mejora la ficha, no el volumen; el arreglo real es de `attributeVolume`, fuera de este lote.

## Reproducción

- Volcado temporal: `tests/unit/data/__dump-lote2.test.ts` (se borra antes del commit) → `%TEMP%\opencode\f15534\lote2-dump.json`.
- Escaneo: `%TEMP%\opencode\f15534\scan_lote2.py` (flags a `lote2-flags.json`).
- Se eligieron los 4 grupos grandes porque el lote 1 ya cubrió los 114 de las rutinas del seed.

## Si se aprueba

1. Escribir los 11 `muscles` en `src/data/seed/exercisesExtra/*` (ids ≥ 1000).
2. Regenerar **`public/catalog/exercises-v3.json`** y subir `CATALOG_VERSION` a `v4` + `SEED_VERSION` a `27` (si no, el runtime sigue pintando la semilla; lo exige `tests/unit/data/catalogRuntime.test.ts`).
3. Sumar pins en `tests/unit/data/manualMuscles.test.ts` (el ratchet de 61 sube a 72) y verificar invariantes.
4. Cobertura: 866/873 se mantiene (ya eran semilla); lo que cambia es la **precisión** de esos 11.
