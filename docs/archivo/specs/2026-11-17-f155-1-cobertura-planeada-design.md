> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Spec — Cobertura planeada en el editor de rutina (F155.1)

- **Fecha:** 2026-11-17
- **Estado:** propuesta para aprobación (brainstorming 2026-11-17)
- **Depende de:** 152 (modelo de 18 slugs), 153.4 (61 `muscles` manuales), 154 (fatiga por músculo)
- **Mockup:** `.superpowers/brainstorm/f155-coverage/content/coverage-placement.html` (opción **B**)

## 1. Intención

Palabras del usuario:

> «que no se queden los músculos principales sin entrenar, así no está desbalanceado, claro que esto depende de la intención de la rutina»

> «eso no es por día, no? si es por día no tiene sentido ya que no voy a hacer todos los músculos todos los días»

La cobertura es **de la rutina entera** (suma de todos los días), **informativa y neutral**: no marca errores, no bloquea el guardado y no pretende adivinar la intención. Muestra qué músculos quedan sin trabajo directo para que el usuario juzgue.

## 2. Decisiones cerradas

| # | Decisión | Respuesta aprobada |
|---|---|---|
| Q1 | Dónde vive | **B** — botón fijo en el footer del editor + bottom sheet |
| Q2 | Nivel de análisis | Rutina completa, sumando días. **No por día** |
| Q3 | Tono | Neutro: contador suave en `text-muted`, sin rojo ni bloqueo |
| Q4 | Universo del aviso | 10 músculos grandes; el resto como detalle secundario |
| Q5 | Métrica | **Series directas** (peso 1.0) para el contador y el top-6; la asistencia (0.4) se muestra como nota |

**Los 10 grandes:** `chest`, `upper-back`, `deltoids`, `biceps`, `triceps`, `quadriceps`, `hamstring`, `gluteal`, `calves`, `abs`.

**Los 8 secundarios:** `trapezius`, `serratus`, `forearm`, `obliques`, `lower-back`, `adductors`, `hip-flexors`, `tibialis`.

## 3. Goals / non-goals / anti-goals

**Goals**
- Ver, antes de guardar, qué músculos grandes no tienen ninguna serie directa en toda la rutina.
- Ver el reparto completo (mapa + top-6) sin salir del editor.
- Reusar el modelo muscular (`musclesOf`) sin recalcular por superficie.

**Non-goals**
- Cobertura por día o por sesión.
- Recomendaciones automáticas según `objective` («te falta pierna»).
- Editar la rutina desde la hoja.
- Persistir el cálculo o crear una tabla nueva.

**Anti-goals**
- Pintar en rojo, bloquear Guardar o tratar la falta de un músculo como error.
- Inventar un objetivo muscular por tipo de rutina.
- Duplicar la resolución de músculos con otra implementación.

## 4. Dominio

Nuevo `src/domain/plannedCoverage.ts`, puro (sin React, Dexie ni UI):

```ts
export const MAIN_MUSCLES: readonly MuscleSlug[]  // los 10 grandes
export const SECONDARY_MUSCLES: readonly MuscleSlug[] // los 8 restantes

export interface PlannedMuscleSets {
  direct: Record<MuscleSlug, number>       // series con peso 1
  assistance: Record<MuscleSlug, number>   // series × peso (0.4)
}

export const plannedMuscleSets = (
  items: readonly { exerciseId: number; targetSets: number }[],
  weightsFor: (exerciseId: number) => Partial<Record<MuscleSlug, number>>,
): PlannedMuscleSets
```

- Inicializa los 18 slugs en `0`.
- `direct[slug] += targetSets` cuando el peso es `1`.
- `assistance[slug] += targetSets × peso` cuando `0 < peso < 1` (hoy solo `0.4`).
- Ignora `targetSets <= 0` y ejercicios sin pesos (desconocidos o sin resolver).

Hook `useRoutineCoverage(days)` en `src/hooks/`:
- `useExerciseCatalog()` una vez; `Map<id, Exercise>`.
- Aplana los ítems de todos los días; `weightsFor = (id) => musclesOf(exercise).weights`.
- Devuelve `{ ready, plannedSets, direct, assistance, maxDirect, top, mainMissing }`.
  - `plannedSets`: suma de `targetSets` de la rutina (todas las series).
  - `maxDirect`: máximo de `direct` (normaliza el mapa).
  - `top`: hasta 6 slugs con más `direct` (desempate por `assistance`, luego orden de `MUSCLE_SLUGS`), solo con `direct > 0`.
  - `mainMissing`: los `MAIN_MUSCLES` con `direct === 0`.

## 5. UI

### Footer del editor

El footer fijo de `RutinaBuilderPage` pasa a dos botones, ambos `md` y de ancho completo en móvil (en `sm+` van en fila):

- **Cobertura** (`variant="outline"`): abre la hoja. Si `mainMissing.length > 0`, suma `· N sin series` en `text-muted`; nunca rojo.
- **Guardar** (primary): el CTA actual, sin cambios de comportamiento.

> Llamada de implementación: en móvil los botones se apilan (el label «Guardar cambios» no entra al lado del contador). El contenido sube su `pb` a `56` para que el footer más alto no tape los días.

### Hoja (`RoutineCoverageSheet`)

Overlay `fixed inset-0 z-[120]` + panel bottom en móvil, centrado en `sm`, `max-h-[85dvh]`, scroll interno con `scrollbar-hidden`, `useOverlayDismiss` para cerrar. Contenido:

1. **Cabecera:** «Cobertura planeada», resumen «X series planificadas · Y días» y botón de cierre.
2. **Mapa:** dos `MuscleDummy` lado a lado (Frente / Espalda) en modo heat, con etiquetas debajo.
3. **Leyenda propia:** «Series directas» (gradiente dorado) y «Sin series directas» (apagado). No se reusa la leyenda de fatiga.
4. **Top-6:** barras normalizadas por `maxDirect`, con etiqueta del músculo y series directas.
5. **Sin series directas (N):** los grandes con `direct === 0`. Si `assistance > 0`, nota «solo asistencia (X)». Si no hay ninguno: «Los 10 principales tienen trabajo directo».
6. **También:** los 8 secundarios con sus series directas, en tono muted.
7. **Nota:** «Cuenta series directas de todos los días. La intención de la rutina la decidís vos».

**Estado vacío:** sin ejercicios, mapa apagado y «Agregá ejercicios para ver la cobertura». Mientras el catálogo carga (`ready === false`), el botón no muestra contador y la hoja muestra «Cargando…».

## 6. Mapa

`MuscleDummy` suma una prop opcional:

```ts
heat?: Partial<Record<MuscleSlug, number>> // 0..1, normalizado por maxDirect
```

- Con `heat`, cada músculo se pinta `fill-gold` con `fillOpacity = 0.25 + 0.65 × v` para `v > 0`; `fill-muted/10` para `0`.
- Ignora `fatigue`/`slugLevels`; la hoja pasa `showLegend={false}` y dibuja su leyenda.
- Sin `heat`, el comportamiento actual no cambia

## 7. i18n

Claves nuevas en `rutinas.builder` (es/en), todas con texto neutro: `cobertura`, `coberturaContador`, `coberturaTitulo`, `coberturaResumen`, `coberturaMapaFrente`, `coberturaMapaEspalda`, `coberturaLeyendaDirectas`, `coberturaLeyendaSin`, `coberturaTop`, `coberturaSinSeries`, `coberturaSinSeriesVacio`, `coberturaSoloAsistencia`, `coberturaTambien`, `coberturaNota`, `coberturaVacio`, `coberturaCargando`, `coberturaCerrar`.

## 8. Tests

- `tests/unit/domain/plannedCoverage.test.ts`: suma multi-día, directo vs asistencia, ejercicio desconocido, series 0, los 18 slugs inicializados y `MAIN_MUSCLES.length === 10`.
- `tests/unit/components/routines/routineCoverageSheet.test.tsx`: top-6, grandes sin series con «solo asistencia», secundarios, estado vacío y contador neutro (sin `text-danger`).
- `tests/unit/components/body/muscleDummy.test.tsx`: modo heat (`fill-gold` + `fill-opacity` vs `fill-muted/10`).
- `tests/unit/pages/rutinaBuilderCoverage.test.tsx`: el botón abre la hoja y muestra el conteo. Si el mock de `useRoutineDraft` + catálogo es demasiado costoso, la superficie queda cubierta por la hoja + dominio y se documenta la excepción.

## 9. Riesgos

- **«Sin series directas» ≠ «músculo no entrenado»:** la asistencia existe pero no cuenta como directa; se muestra como nota para no mentir.
- **Catálogo asíncrono (Dexie):** mientras carga, no hay conteo; nunca bloquear Guardar.
- **Mapa dorado vs fatiga:** la hoja usa su propia leyenda para no mezclar «planeado» con «recuperación».
- **Multi-primario (decisión #3):** si un ejercicio suma varios `1.0`, la suma de `direct` puede superar `plannedSets`; el resumen usa `plannedSets`, no la suma.
- **Intención:** la app no la conoce; no hay recomendaciones ni juicios.

## 10. Fuera de alcance

155.2 (explorador), 155.3 (veredicto), 155.4 (discos inline), 155.5 (heatmap). Cobertura por día, sugerencias por objetivo y persistencia del cálculo.
