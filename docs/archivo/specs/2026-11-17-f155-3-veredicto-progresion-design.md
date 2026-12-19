> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Spec — Veredicto de progresión por ejercicio (F155.3)

- **Fecha:** 2026-11-17
- **Estado:** aprobada la regla; implementación pendiente
- **Depende de:** 152/154 (músculos y fatiga), 155.1/155.2 (superficies)
- **Referencias:** OpenGym `lib/progression.js` (AGPL, leído como especificación) + ACSM 2009 + doble progresión

## 1. Intención

En el resumen de una sesión, cada ejercicio debe decir qué hacer la próxima vez: **subir, mantener, bajar o deload**, con el peso/reps sugeridos. El usuario lo pidió con una condición explícita:

> «solo quiero que el proyecto siga con el acoplamiento mínimo… que esa lógica no esté repetida ni tenga varios cálculos dependiendo del componente… que esté unificada… y que la info que dé sea veraz»

Por eso:

1. **Una sola fuente de verdad:** las reglas viven en `src/domain/progression.ts` (puro). Ningún componente calcula umbrales, misses ni deloads.
2. **Un solo adaptador de datos:** `useSessionVerdicts(workoutId)` carga el plan congelado y el historial, y llama al dominio.
3. **Veracidad:** el plan de la sesión se **congela** en el workout al terminar (`planSnapshot`). Si una sesión vieja no tiene plan, **no se inventa un veredicto**: se muestra «sin plan registrado». Editar la rutina después no reescribe el pasado.
4. **Sin efectos:** el veredicto es informativo; no modifica la rutina ni la próxima sesión.

## 2. Regla aprobada

Tope = `reps` del plan; base = `max(1, tope − 3)`. Series de trabajo = completadas, sin warmup, hasta `sets` del plan. Las series extra no mueven el plan.

| Veredicto | Condición | Acción sugerida |
|---|---|---|
| **Subir** | todas las series del plan completas y ≥ tope | +2,5 kg (superior) / +5 kg (inferior); reps a la base |
| **Mantener** | todas completas, alguna < tope, ninguna ≥2 por debajo de la base | mismo peso; próxima apunta a la serie más baja + 1 |
| **Bajar** | alguna serie ≥2 reps por debajo de la base | −5 % (un escalón) |
| **Deload** | 3 sesiones seguidas sin cumplir, sin mejorar la serie baja | −10 % y ~50 % de las series una semana |

**Fallo (miss):** una serie planificada no realizada o con menos reps que el objetivo; faltar series también es fallo. Las series extra no cuentan. Los warmups se excluyen.
**Escapes del contador de fallos** (OpenGym): cambiar de peso, cambiar el plan, o mejorar la serie más baja al mismo peso corta la racha.
**Cuerpo a cuerpo:** si todas las series se registraron sin peso, el veredicto no sugiere kg: «sumá una rep» / «mismas reps». Nunca inventa un peso.
**Asistidas/unilaterales complejas:** sin soporte en esta tarea → «sin plan» / «no aplica»; no se arriesga un número falso.

## 3. Arquitectura (acoplamiento mínimo)

```
data/workoutSession.ts ── congela planSnapshot al terminar
        │
Workout (planSnapshot) ── useSessionVerdicts ── domain/progression.ts (puro)
        │                        │
   historial (últimos workouts)  └─ lista de veredictos
        │
SessionSummaryView ── solo renderiza
```

- **Dominio:** `judgeProgression(input): ProgressionVerdict` y helpers puros. Sin React, Dexie, i18n ni UI. Exporta los umbrales (`VERDICT_TOP_GAP = 3`, `DELOAD_AFTER = 3`, `DELOAD_FACTOR = 0.9`, `BACK_OFF_FACTOR = 0.95`) para que nadie los repita.
- **Hook:** `useSessionVerdicts(workoutId)` en `hooks/`; usa `useWorkout`, `useAchievementsData`/repos y el catálogo. Devuelve `{ ready, verdicts: [{ exerciseId, verdict, weightKg?, reps?, reason }] }`.
- **UI:** `SessionSummaryView` agrega una sección «Próxima sesión». Solo lee el resultado del hook; no calcula nada. Un único `VERDICT_LABEL_KEYS` mapea el estado a i18n.
- **Datos:** `Workout.planSnapshot?: Record<number, { sets: number; reps: number }>`, congelado en `saveWorkoutSession` desde `ActiveExercise.targetSets/targetReps`. `RoutineDayLoadItem`/`ActiveExercise` ganan esos dos campos; `useStartSession` los pasa. Sin migración de Dexie (propiedad opcional).
- **Historial:** últimos 4 workouts con el ejercicio, solo los que tengan `planSnapshot`; los viejos sin plan se omiten del conteo, no se adivinan.

## 4. Flujo de datos

1. Al cargar un día de rutina, cada `ActiveExercise` guarda `targetSets` y `targetReps`.
2. Al terminar, `saveWorkoutSession` escribe `planSnapshot[exerciseId] = { sets, reps }` junto con `muscleSnapshot`.
3. El resumen llama `useSessionVerdicts(workoutId)`; el hook arma, por ejercicio:
   - plan actual (`workout.planSnapshot[exerciseId]`; si falta → `no-plan`);
   - series del workout (solo completadas, sin warmup);
   - historial de las últimas sesiones con plan.
4. El dominio devuelve el veredicto y la sugerencia; el componente la muestra.

## 5. UI

- Sección **«Próxima sesión»** debajo de la fila de stats del resumen, antes de las acciones.
- Una fila por ejercicio de la sesión: nombre, chip (`Subir` / `Mantener` / `Bajar` / `Deload` / `Sin plan`) y sugerencia («82,5 kg · 5-8» o «Mismo peso · busca 7»).
- Tono informativo: sin rojo de error; `Subir` en acento, `Mantener` muted, `Bajar`/`Deload` en warning.
- Si no hay plan: «Sin plan registrado» y no se muestra número.
- i18n `session.proximaSesion.*` en es/en; sin texto en el dominio.

## 6. Tests

- **Dominio** (`tests/unit/domain/progression.test.ts`): subir solo con todas al tope; mantener con 12/9/8/6; bajar con una serie 2+ bajo la base; deload a las 3; escapes (peso/plan/mejora); series extra ignoradas; warmups; cuerpo a cuerpo; sin plan.
- **Snapshot** (`tests/unit/data/workoutSession.test.ts`): al guardar, `planSnapshot` queda con sets/reps; sin targets no se escribe.
- **Store** (`tests/unit/store/...` o hooks): `loadRoutineDay` conserva targets.
- **Hook/summary** (`tests/unit/components/workout/sessionSummaryVerdicts.test.tsx`): renderiza la sección, chips y sugerencias; sin plan muestra el texto honesto.
- **Regresión:** `SessionSummaryView` no calcula: los tests pasan datos ya resueltos.

## 7. Riesgos

- **Sesiones viejas:** sin `planSnapshot` no hay veredicto; es deliberado para no mentir.
- **Rutina editada:** el snapshot protege el pasado; el plan nuevo solo aplica a sesiones nuevas.
- **Cuerpo a cuerpo/asistidas:** se degrada a reps o «no aplica»; nunca un kg inventado.
- **Volumen de datos:** el historial se limita a 4 sesiones por ejercicio con plan.
- **Sin auto-aplicar:** el usuario decide; no se toca la rutina desde el resumen.
