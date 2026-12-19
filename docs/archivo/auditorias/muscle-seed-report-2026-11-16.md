> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Semilla de músculos — informe definitivo

- **Fecha:** 2026-11-16
- **Fase:** 153.1 / 153.2 del `PLAN.md`
- **Estado:** artefacto generado y verificado. **No se modificó el catálogo ni el código de la app.**
- **Script:** `scripts/build-muscle-seed.mjs`
- **Fuente versionada:** `scripts/data/free-exercise-db.trim.json` (102 KB, 876 ejercicios)
- **Salida:** `src/data/seed/muscles/muscles-batch-0.json` (203 KB, 823 ejercicios)

---

## 1. Fuente y licencia

| Dato | Valor |
|---|---|
| Repositorio | `yuhonas/free-exercise-db` |
| Licencia | **The Unlicense** (dominio público) — `"spdx_id": "Unlicense"` vía API de GitHub |
| Archivo | `dist/exercises.json` · 0,96 MB · 876 ejercicios |
| Descargado | 2026-11-16 |

Evidencia:

```
https://api.github.com/repos/yuhonas/free-exercise-db
  "license": { "key": "unlicense", "name": "The Unlicense", "spdx_id": "Unlicense" }
  "description": "Open Public Domain Exercise Dataset in JSON format, over 800 exercises…"
```

Los 485 ejercicios curados de OpenGym son **AGPL v3** y no se usan. Esta es la fuente legal.

---

## 2. Resultado del join (salida real del script)

```
dataset      876 ejercicios
parseados    873
externalId   823
matcheados   823 (100.0%)
sin match    0
sin primario 8
compuestos a revisar 464
```

| Métrica | Resultado |
|---|---:|
| `externalId` nuestros | **823** |
| Encontrados en el dataset | **823** |
| **Tasa de match** | **100,0 %** |
| Sin match | **0** |

Join por igualdad de strings (`externalId === dataset.id`). Sin fuzzy, sin normalización.

### Cobertura por archivo del seed

| Archivo | Con semilla / total |
|---|---:|
| `exercises.ts` (base curada) | **2 / 52** |
| `exercisesExtra/abdomen.ts` | 88 / 88 |
| `exercisesExtra/antebrazo.ts` | 24 / 24 |
| `exercisesExtra/biceps.ts` | 47 / 47 |
| `exercisesExtra/espalda.ts` | 101 / 101 |
| `exercisesExtra/gluteo.ts` | 21 / 21 |
| `exercisesExtra/hombro.ts` | 120 / 120 |
| `exercisesExtra/pecho.ts` | 76 / 76 |
| `exercisesExtra/pierna.ts` | 266 / 266 |
| `exercisesExtra/trapecios.ts` | 14 / 14 |
| `exercisesExtra/triceps.ts` | 64 / 64 |

**El trabajo manual son los 50 ejercicios de la base curada.** Los 823 restantes llegan resueltos.

---

## 3. Cobertura del catálogo y de las rutinas

| Conjunto | Cantidad |
|---|---:|
| Catálogo total | **873** |
| Con semilla | **823** |
| Sin semilla (base curada) | **50** |
| Ejercicios distintos que usan las rutinas del seed | **114** |
| De esos, con semilla | **66** |
| De esos, sin semilla (base curada) | **48** |

**El lote 1 (Fase 153.4) son 114 ejercicios: 66 llegan con semilla, 48 se auditan a mano.**

---

## 4. Vocabulario del dataset → 18 slugs

Primarios que produce la semilla, por slug:

| Slug | Primarios | | Slug | Primarios |
|---|---:|---|---|---:|
| `quadriceps` | 142 | | `calves` | 27 |
| `deltoids` | 120 | | `lower-back` | 26 |
| `abs` | 88 | | `forearm` | 24 |
| `chest` | 78 | | `trapezius` | 14 |
| `hamstring` | 76 | | `adductors` | 13 |
| `upper-back` | 67 | | `obliques` | **0** |
| `triceps` | 64 | | `serratus` | **0** |
| `biceps` | 47 | | `hip-flexors` | **0** |
| `gluteal` | 29 | | `tibialis` | **0** |

### Mapeo aplicado

| Dataset | → Slug |
|---|---|
| `quadriceps` · `chest` · `triceps` · `biceps` · `calves` · `adductors` | directo |
| `shoulders` | `deltoids` |
| `abdominals` | `abs` |
| `hamstrings` | `hamstring` |
| `forearms` | `forearm` |
| `glutes` · `abductors` | `gluteal` |
| `lats` · `middle back` | `upper-back` |
| `lower back` | `lower-back` |
| `traps` | `trapezius` |
| `neck` | **descartado** (no dibujable) |

### Los 4 que la semilla no puede dar

| Sin cobertura | Motivo | Qué hacer |
|---|---|---|
| `obliques` | el dataset no tiene el concepto: todo cae en `abdominals` | Asignación manual en rotaciones y flexión lateral |
| `serratus` | no existe | Manual + contenido nuevo |
| `hip-flexors` | no existe | Manual + desbloquear en `attributeVolume` |
| `tibialis` | no existe | Contenido nuevo (hoy no hay ningún ejercicio real) |

---

## 5. Los 8 ejercicios que quedaron sin primario

Ids: **1150, 1335, 1336, 1414, 1415, 1446, 1605, 1627**.

Causa: el dataset los declara con `primaryMuscles: ["neck"]`, que no es dibujable y se descarta.

**Estado: DIFERIDO → Fase 157 del `PLAN.md`** (decisión del usuario, 2026-11-16). Mientras tanto, la cascada `muscleGroup → slugs` de la Fase 152 los cubre.

---

## 6. Datos extra que la semilla trae

Distribución sobre nuestros 823:

| Campo | Distribución | Qué reemplaza hoy |
|---|---|---|
| `mechanic` | `compound` 464 · `isolation` 273 · vacío 86 | `isCompoundExercise` por nombre (`exercisePattern.ts`) |
| `category` | `strength` 533 · `stretching` 123 · `plyometrics` 61 · `powerlifting` 36 · `olympic weightlifting` 35 · `strongman` 21 · `cardio` 14 | Las regex de exclusión de `attributeVolume`: **219 ejercicios clasificables por dato** |
| `force` | `pull` 347 · `push` 345 · `static` 102 · vacío 29 | `pushPullBalance`, que hoy usa un mapa fijo por músculo |

**464 compuestos** tienen un solo primario y son la cola de revisión manual (la prensa debería tener cuádriceps + glúteo + aductor).

---

## 7. Errores del dataset detectados

| Ejercicio | Semilla dice | Problema |
|---|---|---|
| Cadera adducción con polea | primario `quadriceps` | Debería ser `adductors` |
| Cargada (clean) | primario `hamstrings` | Una cargada es cuádriceps/glúteo/trapecio |

La semilla es punto de partida, no verdad. El pase ciego de 153.5 no es ceremonia.

---

## 8. Muestra para revisión

| Nuestro nombre | Primarios | Secundarios |
|---|---|---|
| Sentadilla hack con barra | `quadriceps` | `calves` `forearm` `hamstring` |
| Press banca medio agarre inclinado | `chest` | `deltoids` `triceps` |
| Cuerdas de batalla | `deltoids` | `chest` `forearm` |
| Puente de glúteo | `gluteal` | `hamstring` |
| Dominada supina | `upper-back` | `biceps` `forearm` |
| Elevación de gemelos mancuernas | `calves` | — |
| Apertura posterior en polea | `deltoids` | — |
| Tríceps extensión con polea un brazo | `triceps` | — |
| Bicicleta en el aire | `abs` | — |

---

## 9. Límites de la semilla

**Estado: verificación DIFERIDA → Fase 157 del `PLAN.md`** (decisión del usuario, 2026-11-16).

| # | Límite | A qué fase va |
|---|---|---|
| 1 | **Nunca hay más de un primario.** 0 de 823 con `primaryMuscles.length > 1` | 157.2 |
| 2 | **No hay ceros explícitos.** La distinción «no lo trabaja» vs «no listado» se pierde | 157.6 |
| 3 | **No cubre `obliques`, `serratus`, `hip-flexors`, `tibialis`** | 157.3 y 153.8 |
| 4 | **No cubre los 50 de la base curada** — que son 48 de los 114 que usan las rutinas | 153.4 |
| 5 | **`neck` deja 8 ejercicios sin primario** | 157.1 |

---

## 10. Qué sigue

1. Auditar los **114** del lote 1 (66 con semilla para revisar + 48 manuales). → 153.4
2. Las aristas de la semilla (`neck`, multi-primario, `obliques`, errores del dataset) quedaron **diferidas a la Fase 157**.
3. Pase ciego del 20 %. → 153.5
4. Invariantes y medidor de cobertura. → 153.6 / 153.9
5. Conectar `Exercise.muscles` (Fase 152) y recién después el motor (Fase 154).

**Nada de esto se ejecutó.** El artefacto existe pero no está importado por la app.
