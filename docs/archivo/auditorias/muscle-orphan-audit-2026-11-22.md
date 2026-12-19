> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Revisión de los músculos huérfanos — F153.8

- **Fecha:** 2026-11-22
- **Estado:** auditoría con evidencia; no se añadieron ejercicios nuevos. El usuario aprobó para 1302 `hip-flexors: 1` como único primario.
- **Catálogo revisado:** 873 ejercicios (52 base + `exercises-v7.json`); fuentes del dataset fijadas en `docs/muscle-seed-join-audit-2026-11-22.md`. El candidato aplicado es v8.

## Resultado por slug

| Slug | Candidato revisado | Hallazgo | Propuesta |
|---|---|---|---|
| `tibialis` | `1021 Anterior Tibialis-SMR`, `1513 Estiramiento de tibial posterior` | Son SMR/estiramiento; no hay un ejercicio activo de dorsiflexión en el catálogo. | Mantener sin dato por ahora. Si se quiere cubrirlo, proponer un ejercicio nuevo de dorsiflexión de tobillo con banda; no se crea sin aprobación. |
| `hip-flexors` | `1302 Flexión de cadera con banda` | Es fuerza: eleva la rodilla contra banda. La fuente declara `quadriceps` primario; la decisión de producto aprobada cambia el override manual. `attributeVolume` lo excluye por el patrón `hip-flexion`. | Aplicado: `{ 'hip-flexors': 1 }` como único primario; sin secundarios. La exclusión de volumen no cambia. |
| `serratus` | `1578 Dominada escapular` | No es una asignación primaria de serrato: el canónico declara `traps` primario y `lats`/`middle back` secundarios; describe una depresión escapular tipo reverse shrug. No se encontró un push-up plus ni un ejercicio explícito de protracción escapular en el catálogo. | No mapear `1578` a `serratus`. Un push-up plus sería un candidato de contenido nuevo, sujeto a aprobación. |

## Corrección de estiramientos detectada

`1371 Flexor de cadera de rodillas` y `1720 Flexores de cadera de pie` son `stretching` en el dataset canónico y sus instrucciones describen mantener un estiramiento. La detección de movilidad de volumen ya los excluía, pero `isStretchExercise` no los reconocía por nombre; el runtime los trataba como fuerza y `musclesOf` devolvía `quadriceps: 1`.

**Corrección aplicada en el árbol** — coherente con la decisión ya aprobada de que los estiramientos no cuentan como entreno: ambos IDs se añaden a `STRETCH_IDS`. Ahora `musclesOf` devuelve `{ weights: {}, source: 'none' }` y `musclesForWorkoutExercise` devuelve `{}` incluso con snapshot histórico. No cambia volumen, datos persistidos ni el catálogo/semilla.

| Métrica | Antes | Actual |
|---|---:|---:|
| Catálogo | 873 | 873 |
| Estiramientos/SMR excluidos | 66 | **68** |
| Denominador elegible | 807 | **805** |
| Precisión | 802 | **800** |
| Manual / semilla / grupo | 90 / 712 / 5 | **91 / 709 / 5** |

## Evidencia

### Fuente canónica (`free-exercise-db`, commit `f00c92c7`)

- [`Hip_Flexion_with_Band`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Hip_Flexion_with_Band.json): categoría `strength`, flexiona la cadera elevando la rodilla contra banda; `quadriceps` primario.
- [`Kneeling_Hip_Flexor`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Kneeling_Hip_Flexor.json) y [`Standing_Hip_Flexors`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Standing_Hip_Flexors.json): categoría `stretching`, instrucciones de sostener la posición.
- [`Scapular_Pull-Up`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Scapular_Pull-Up.json): `traps` primario; `lats` y `middle back` secundarios.
- [`Anterior_Tibialis-SMR`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Anterior_Tibialis-SMR.json) y [`Posterior_Tibialis_Stretch`](https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/Posterior_Tibialis_Stretch.json): ambos son movilidad/SMR, no resistencia de dorsiflexión.

### Anatomía y activación

- [Juan et al., 2024 — revisión sistemática de activación del iliopsoas](https://pmc.ncbi.nlm.nih.gov/articles/PMC11546833/): 9 estudios, 109 adultos; el iliopsoas presenta mayor activación con flexión de cadera de 30–60° y al añadir resistencia externa. Apoya 1302 como candidato, pero no resuelve por sí sola el reparto `1.0`/`0.4`.
- [Baldim et al., 2024 — EMG de tobillo y pie](https://pubmed.ncbi.nlm.nih.gov/39593687/): midió tibialis anterior durante dorsiflexión con banda y ejercicios funcionales.
- [Casolo et al., 2020 — entrenamiento de dorsiflexión](https://pubmed.ncbi.nlm.nih.gov/31688652/): 4 semanas de dorsiflexiones isométricas con EMG de tibialis anterior; la fuerza isométrica máxima aumentó 14.1%.
- [Kang et al., 2019 — revisión sistemática/meta-análisis del push-up plus](https://pmc.ncbi.nlm.nih.gov/articles/PMC6863690/): 19 estudios, 356 participantes; push-up plus estable y ejercicios de protracción favorecieron actividad de serrato anterior. No evalúa directamente el ID 1578; junto con el movimiento y el canónico, no justifica asignarle serrato como primario.

## Estado de aprobación

- Los estiramientos `1371` y `1720` quedan excluidos según la decisión de producto ya aprobada.
- **1302:** aprobado y aplicado el 2026-12-02 como `hip-flexors: 1` único primario; no se añadió secundario.
- `tibialis` y `serratus` no reciben asignación automática. Cualquier alta de ejercicio nuevo requiere aprobación previa.
- La resembra v31 conserva, dentro de la transacción, ejercicios existentes con IDs ausentes del seed y del catálogo nuevo. `reseeder.test.ts` verifica una fila personalizada conservada y la asignación runtime de 1302.
- Tests fijan la exclusión histórica, cobertura y reparto en `exerciseMuscles.test.ts`, `stretchExercise.test.ts`, `catalogRuntime.test.ts`, `manualMuscles.test.ts` y `reseeder.test.ts`.
