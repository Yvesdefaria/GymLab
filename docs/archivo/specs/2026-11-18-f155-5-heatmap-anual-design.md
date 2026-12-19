> Archivado el 2026-12-18: finalizado / reemplazado por —.

# F155.5 — Heatmap anual en el calendario

- **Fecha:** 2026-11-18
- **Estado:** aprobado (variante A de los mockups)
- **Mockups:** `.superpowers/brainstorm/f1555-heatmap/content/heatmap-variants.html` (local, ignorado)

## Objetivo

Ver la constancia del último año de un vistazo, sin inventar producto nuevo: una
sección en `/calendario` con un grid tipo GitHub de los últimos 365 días, cuya
intensidad son los **minutos entrenados** en 4 niveles por cuartiles.

## Decisiones aprobadas

| Decisión | Valor |
|---|---|
| Ubicación | `/calendario`, debajo del calendario mensual y arriba de «Esta semana» |
| Métrica | tiempo (`workoutDurationMin`), no volumen: peso corporal y cardio no suman 0 |
| Forma | variante A: 53 semanas × 7 días, celdas de 10 px, scroll horizontal |
| Niveles | 4 cuartiles sobre los días con actividad del propio usuario |
| Tap | selecciona un día y muestra `jue 12 nov · 78 min · nivel 3/4` |
| Datos | ninguno nuevo: `useWorkouts` ya está en la página |

## Contrato de dominio

En `src/domain/calendar.ts` (junto a `buildMonthGrid`/`buildWeekGrid`):

```ts
export type HeatmapLevel = 0 | 1 | 2 | 3 | 4

export interface HeatmapDay {
  date: string      // YYYY-MM-DD local
  minutes: number   // minutos entrenados ese día (0 = descanso)
  level: HeatmapLevel
  future: boolean   // después de hoy: sin color ni selección
}

export interface YearHeatmap {
  weeks: HeatmapDay[][]            // columnas lunes→domingo de los últimos 365 días
  activeDays: number               // días con minutos > 0
  totalMinutes: number
  thresholds: { q25: number; q50: number; q75: number } | null
}

export const buildYearHeatmap = (
  workouts: readonly Pick<Workout, 'localDate' | 'startedAt' | 'finishedAt'>[],
  today: string,
): YearHeatmap
```

Reglas:

- Ventana: 365 días terminando en `today`; la semana se alinea al **lunes** (misma
  convención que `buildMonthGrid`), así que la primera columna puede incluir días
  previos a la ventana y quedan `future: true` los posteriores a hoy.
- Minutos por día: suma de `workoutDurationMin` de los workouts con ese `localDate`.
- Cuartiles sobre los minutos de los días activos, ordenados ascendente:
  `q = sorted[floor(p * (n - 1))]` con `p` 0.25/0.5/0.75.
  `level = m <= q25 ? 1 : m <= q50 ? 2 : m <= q75 ? 3 : 4`.
- Con **menos de 4 días activos** los cuartiles no son significativos:
  `thresholds = null` y todos los días activos van a nivel 2.
- Empates: caen en el nivel inferior (regla de umbral, sin ordenar por índice).
- Días futuros: `level: 0`, `future: true`.

## UI

`src/components/calendar/YearHeatmap.tsx` (presentacional, sin cálculos):

- Cabecera de sección: kicker `calendario.anio` («Año») + `213 entrenos` a la derecha.
- Contenedor con scroll horizontal (`scrollbar-hidden`, drag-scroll ya global), con
  degradado de 26 px a la derecha y la pista `arrastrá →` en la leyenda.
- Celdas: `10×10`, radio 2 px, `background: color-mix(in srgb, var(--color-gold) N%, transparent)`
  con `N` = 0 nunca; rampa 18/38/62/100 % para 1→4; día sin sesión `--color-bg-elevated`
  con 40 % de mezcla; futuro transparente.
- Leyenda `Menos [4 swatches] Más`.
- Línea del día seleccionado: `aria-live="polite"`; sin selección, texto de ayuda.
- Etiquetas de mes arriba del grid (3 letras, `lib/intl`).
- Accesibilidad: cada celda lleva `aria-label` con fecha y minutos; el grid expone un
  `aria-label` con el resumen. Las celdas son marcas de datos de 13 px de pitch: el
  detalle por día ya está disponible con objetivos de 40 px en el calendario mensual
  de arriba, así que el heatmap es una vista de densidad y su tap es un extra.

### Ubicación en la página

`CalendarioPage`: `const heatmap = useMemo(() => buildYearHeatmap(workouts, today), [workouts, today])`
y `<YearHeatmap data={heatmap} />` entre `<MonthCalendar />` y la sección `cal-week-list`.

## i18n (es/en, bloque `calendario`)

`anio`, `heatmapMenos`, `heatmapMas`, `heatmapArrastra`, `heatmapSinSeleccion`,
`heatmapMinutos`, `heatmapNivel`, `heatmapAria`.

## Tests

- Dominio (`tests/unit/domain/calendar.test.ts`): ventana de 365 días alineada a lunes,
  suma de minutos por día, cuartiles, fallback con menos de 4 días activos, empates,
  días futuros.
- Componente (`tests/unit/components/calendar/yearHeatmap.test.tsx`): render de semanas
  y celdas, selección de un día actualiza la línea, celda futura no seleccionable.

## Fuera de alcance

- Cambiar el calendario mensual o el heatmap por volumen (toggle).
- Histórico de años anteriores, tooltips flotantes, navegación entre años.
- `workoutDurationMin` para sesiones sin `finishedAt` (se descartan como hoy).
