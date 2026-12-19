> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Spec — Explorador de músculos (F155.2)

- **Fecha:** 2026-11-17
- **Estado:** propuesta para aprobación
- **Depende de:** 152 (18 slugs), 153.4 (61 `muscles` manuales), 155.1 (cobertura)

## 1. Intención

Con la cobertura planeada ya visible en el editor, falta el paso siguiente: cuando un músculo queda flojo, **encontrar con qué entrenarlo**. El explorador responde tres cosas por músculo:

- cuántos ejercicios lo tienen como **objetivo principal** y cuántos **también lo trabajan**;
- cuál es el **mejor peso histórico** en cada ejercicio;
- cómo abrir la ficha de cada ejercicio para decidir.

Es lectura pura: no crea rutinas ni modifica datos.

## 2. Decisiones

| # | Decisión | Respuesta |
|---|---|---|
| Q1 | Dónde vive | Pantalla propia `/musculos` (lista de los 18) + detalle `/musculos/:slug` |
| Q2 | Entrada | Fila «Explorar músculos» en `/cuerpo`, debajo del detalle del músculo |
| Q3 | Clasificación | `peso >= 1` → objetivo principal; `0 < peso < 1` → también trabaja |
| Q4 | «Mejor peso» | `prMaxWeight` de `usePRs` (mayor peso registrado en un PR); sin dato → «—» |
| Q5 | Orden | Lista en orden anatómico (`MUSCLE_SLUGS`); ejercicios por nombre localizado |
| Q6 | Búsqueda | No en esta tarea: la lista completa con scroll. Se agrega si el uso lo pide |

## 3. Goals / non-goals / anti-goals

**Goals**
- Ver los 18 músculos con sus dos conteos, sin cargar el catálogo dos veces por pantalla.
- Abrir un músculo y ver sus ejercicios principales y secundarios con el mejor peso histórico.
- Links directos a la ficha del ejercicio.

**Non-goals**
- Crear rutinas, marcar favoritos o filtrar por equipamiento desde el explorador.
- Búsqueda o filtros dentro del detalle (la biblioteca ya los tiene).
- Cambiar la selección por grupo de `/cuerpo` (sigue como está).
- Fotos, instrucciones o detalle embebido: se abre la ficha existente.

**Anti-goals**
- Duplicar la resolución de músculos con otra tabla.
- Inventar «mejor peso» a partir de series sin PR.
- Mostrar un músculo sin ejercicios como error: se muestra «Sin ejercicios» y listo.

## 4. Datos

Nuevo `src/domain/muscleExplorer.ts`, puro:

```ts
export interface MuscleExerciseCounts {
  primary: number
  secondary: number
}

export const countMuscles = (
  exercises: readonly { id: number }[],
  weightsOf: (id: number) => Partial<Record<MuscleSlug, number>>,
): Record<MuscleSlug, MuscleExerciseCounts>
```

- Inicializa los 18 slugs en `{ primary: 0, secondary: 0 }`.
- Recorre cada ejercicio una vez y suma a cada slug según su peso.
- `primary` = peso `>= 1`; `secondary` = `0 < peso < 1`.

Hook `useMuscleExplorer()`:
- `useExerciseCatalog()` + `musclesOf` → `counts` memoizado y `exercisesBySlug` (primary/secondary por slug).
- `usePRs().prMaxWeight` para el mejor peso.
- `useSettings()` para unidades.
- Devuelve `{ ready, counts, primaryOf(slug), secondaryOf(slug), bestWeightOf(exerciseId) }`.
- `primaryOf`/`secondaryOf` filtran el catálogo por `musclesOf(ex).weights[slug]` y ordenan por nombre localizado.

## 5. UI

### `/musculos`

- `AppHeader` «Músculos» + `BackLink` a `/cuerpo`.
- Fila por cada uno de los 18 músculos, en orden anatómico: nombre, «N principales · M también» y chevron. Hairline, touch ≥ 44 px.
- Link a `/musculos/:slug`.
- Estado de carga: filas skeleton o texto «Cargando catálogo…».

### `/musculos/:slug`

- `AppHeader` con el nombre del músculo + `BackLink` a `/musculos`.
- Resumen: «N objetivo principal · M también trabaja».
- Sección **Objetivo principal (N)**: filas con nombre del ejercicio, mejor peso histórico (`62,5 kg` o `—`) y chevron → `/ejercicios/:slug`.
- Sección **También trabaja (M)**: mismo formato, tono más muted.
- Sin ejercicios: «Sin ejercicios para este músculo».
- Slug inválido: `BackLink` + «Músculo no encontrado» (no romper la ruta).

## 6. i18n

Namespace nuevo `musculos` en `src/i18n/locales/{es,en}/core.ts` (o el archivo de features que corresponda): `titulo`, `subtitulo`, `principales`, `tambien`, `objetivoPrincipal`, `mejorPeso`, `sinPeso`, `sinEjercicios`, `noEncontrado`, `cargando`, `volver`.
Los nombres de músculo reutilizan `cuerpo.musculo.*` vía `MUSCLE_LABEL_KEYS`.

## 7. Tests

- `tests/unit/domain/muscleExplorer.test.ts`: conteos por slug, primario vs secundario, ignora pesos 0, inicializa los 18.
- `tests/unit/pages/musculosPage.test.tsx`: render de los 18 con conteos; link al detalle.
- `tests/unit/pages/musculoDetailPage.test.tsx`: primarios/secundarios, mejor peso y «—», slug inválido.
- `tests/unit/pages/cuerpoExplorerLink.test.tsx` (o el test existente de `/cuerpo`): la fila «Explorar músculos» apunta a `/musculos`.

## 8. Riesgos

- **Listas largas:** cuádriceps tiene >100 principales; la página renderiza todas. Si el scroll se siente pesado, se pagina o se agrega búsqueda en una tarea aparte (no bloquea).
- **PR como «mejor peso»:** un peso levantado sin PR registrado no aparece; se documenta en la UI como «mejor peso registrado».
- **Catálogo asíncrono:** mientras carga, contadores en 0 y estado de carga; nunca mostrar datos falsos.
- **Slug inválido:** la ruta debe degradar con un mensaje, no con pantalla en blanco.

## 9. Fuera de alcance

Filtros por equipo, búsqueda, favoritos, sugerencias automáticas, cobertura por día, edición de datos.
