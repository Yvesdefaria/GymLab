> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Auditoría reproducible del join de la semilla muscular

- **Fecha:** 2026-11-22
- **Fases:** 153.1–153.3
- **Estado:** join y conversión verificados; el informe de 153.2 queda presentado para revisión. No se modificaron `muscleSeed.ts`, el catálogo ni los pesos de ejercicios.
- **Fuente de entrada:** `scripts/data/free-exercise-db.trim.json`, 876 registros, licencia Unlicense, descargado 2026-11-16. Snapshot fijado en el commit del repo `38a946c42a920d0ef53392992d25e47ad5564c79`; SHA-256 `51023B71D35458D1695FC223850F4824428F6553BA25AE74F238CF7626CA19F3`.
- **Generador:** `scripts/build-muscle-seed.mjs`; salida actual: `src/data/seed/muscles/muscleSeed.ts`.

## Política de coincidencia

**Exact-only:** `externalId === dataset.id`. No se normalizan cadenas ni se usa fuzzy matching. Por tanto, exactos, candidatos fuzzy, ambiguos y no-match son categorías disjuntas: un registro solo es exacto por igualdad; no se propone automáticamente un candidato parecido; empate o colisión no se resuelve adivinando.

Los IDs del dataset son únicos (**876/876**) y los `externalId` presentes en GymLab también (**823/823**). Resultado del generador:

| Categoría | Cantidad |
|---|---:|
| Ejercicios parseados | 873 |
| Con `externalId` | 823 |
| Match exacto | **823 (100 %)** |
| Candidatos fuzzy | **0** (el algoritmo no los genera) |
| Ambiguos / colisiones de ID | **0** |
| Sin match entre los que tienen `externalId` | **0** |
| Sin `externalId` | 50 (base curada; no son no-match) |

El sample siguiente usa los 20 matches distribuidos uniformemente por `id` ascendente entre los 823 exactos. “Candidato” es el ID exacto hallado en el snapshot; la razón es siempre la igualdad de strings. No hay una decisión fuzzy escondida en la salida.

| ID GymLab | Ejercicio | `externalId` de entrada | ID candidato en el dataset | Razón |
|---:|---|---|---|---|
| 1 | Press de pecho con barra | `Barbell_Bench_Press_-_Medium_Grip` | `Barbell_Bench_Press_-_Medium_Grip` | igualdad exacta |
| 1041 | Barbell Curls Lying Against An Incline | `Barbell_Curls_Lying_Against_An_Incline` | `Barbell_Curls_Lying_Against_An_Incline` | igualdad exacta |
| 1085 | Remo medio con peso corporal | `Bodyweight_Mid_Row` | `Bodyweight_Mid_Row` | igualdad exacta |
| 1128 | Estiramiento de gemelos con codos contra la pared | `Calf_Stretch_Elbows_Against_Wall` | `Calf_Stretch_Elbows_Against_Wall` | igualdad exacta |
| 1171 | Cruce bandas | `Cross_Over_-_With_Bands` | `Cross_Over_-_With_Bands` | igualdad exacta |
| 1214 | Hombro elevación con mancuernas inclinado | `Dumbbell_Incline_Shoulder_Raise` | `Dumbbell_Incline_Shoulder_Raise` | igualdad exacta |
| 1258 | Patadas de tijera | `Flutter_Kicks` | `Flutter_Kicks` | igualdad exacta |
| 1301 | Cadera extensión bandas | `Hip_Extension_with_Bands` | `Hip_Extension_with_Bands` | igualdad exacta |
| 1344 | Trotar, cinta | `Jogging_Treadmill` | `Jogging_Treadmill` | igualdad exacta |
| 1387 | Peso muerto con máquina | `Leverage_Deadlift` | `Leverage_Deadlift` | igualdad exacta |
| 1431 | Pase de pecho con balón medicinal | `Medicine_Ball_Chest_Pass` | `Medicine_Ball_Chest_Pass` | igualdad exacta |
| 1474 | Patada trasera en polea a una pierna | `One-Legged_Cable_Kickback` | `One-Legged_Cable_Kickback` | igualdad exacta |
| 1517 | Press parciales | `Power_Partials` | `Power_Partials` | igualdad exacta |
| 1560 | Tríceps press de banca inverso | `Reverse_Triceps_Bench_Press` | `Reverse_Triceps_Bench_Press` | igualdad exacta |
| 1604 | Isquiotibial gemelo estiramiento sentado | `Seated_Hamstring_and_Calf_Stretch` | `Seated_Hamstring_and_Calf_Stretch` | igualdad exacta |
| 1647 | Patinar | `Skating` | `Skating` | igualdad exacta |
| 1690 | Split Snatch | `Split_Snatch` | `Split_Snatch` | igualdad exacta |
| 1733 | Palmas mancuernas press de pie | `Standing_Palms-In_Dumbbell_Press` | `Standing_Palms-In_Dumbbell_Press` | igualdad exacta |
| 1777 | Extensión de tríceps en polea con barra v | `Triceps_Pushdown_-_V-Bar_Attachment` | `Triceps_Pushdown_-_V-Bar_Attachment` | igualdad exacta |
| 1820 | Zottman Preacher Curl | `Zottman_Preacher_Curl` | `Zottman_Preacher_Curl` | igualdad exacta |

## Conversión de vocabulario

El alias map del generador es explícito; no hay fallback por similitud. Los valores soportados incluyen los slugs directos (`quadriceps`, `chest`, `triceps`, `biceps`, `calves`, `adductors`) y estos aliases:

| Token del dataset | Resultado |
|---|---|
| `shoulders` | `deltoids` |
| `abdominals` | `abs` |
| `hamstrings` | `hamstring` |
| `forearms` | `forearm` |
| `lats`, `middle back` | `upper-back` |
| `lower back` | `lower-back` |
| `glutes`, `abductors` | `gluteal` |
| `traps` | `trapezius` |
| `neck` | descartado: no existe un slug dibujable |

Un token desconocido se reporta en `droppedVocabulary` y se descarta, no se transforma en otro músculo. Si dos aliases producen el mismo slug, se deduplica; por ejemplo, `abductors` + `glutes` genera un solo `gluteal`. `tests/unit/data/buildMuscleSeed.test.ts` ejecuta el generador con fixtures controlados para los 17 tokens, el alias duplicado, un token desconocido, un ID casi igual que debe quedar sin match y dos corridas idénticas. También comprueba que el generador reproduce byte por byte la semilla versionada.

## Verificación

- Generación real contra el snapshot versionado: **823/823 exactos**, 0 sin match.
- Dos salidas del generador con la misma entrada: SHA-256 idéntico; coincide con el `muscleSeed.ts` versionado.
- Dirigido: `npx vitest run tests/unit/data/buildMuscleSeed.test.ts` — **3/3**.
- No se escribió nada al catálogo ni se asignaron músculos a ejercicios.
