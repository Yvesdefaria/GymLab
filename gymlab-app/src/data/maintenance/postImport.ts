// Pipeline explícito posterior al reemplazo de un backup (07a D5): corre dentro de la
// misma transacción, en el orden declarado. Cada paso es una responsabilidad del
// mantenimiento y se puede sustituir por espías en tests.
import { rebuildPrsAndVolumes } from '@/data/migrations/rebuildPrsAndVolumes'
import { backfillCatalogRefs } from '@/data/migrations/backfillCatalogRefs'
import { migrateJournalNotesToWorkouts } from '@/data/sessionNoteMigration'
import type { WorkoutSet } from '@/domain/types'
import type { MaintenanceTx, RawRow } from './port'

export interface ImportStep {
  readonly name: string
  run(tx: MaintenanceTx): Promise<void>
}

// F148.5 (d): una copia anterior a v23 trae entrenos sin `routineSlug`: se completan
// con la misma lógica que la migración (dentro de la restauración, sin re-estampar).
const backfillCatalogRefsStep: ImportStep = {
  name: 'backfillCatalogRefs',
  run: async (tx) => {
    await backfillCatalogRefs({
      routines: tx.table('routines'),
      routineDays: tx.table('routineDays'),
      workouts: tx.table('workouts'),
      activeProgram: tx.table('activeProgram'),
    })
  },
}

// PRs derivados: mejor peso por ejercicio+reps de las series que quedaron.
const rebuildPrsStep: ImportStep = {
  name: 'rebuildPrs',
  run: async (tx) => {
    const sets = (await tx.table('workoutSets').toArray()) as unknown as WorkoutSet[]
    const { prs } = rebuildPrsAndVolumes(sets)
    const prsTable = tx.table('prs')
    await prsTable.clear()
    if (prs.length > 0) await prsTable.bulkAdd(prs as unknown as RawRow[])
  },
}

// F84: un backup previo a la unificación puede traer notas de journal; se mueven a
// workouts.notes y se limpia el campo viejo.
const migrateJournalNotesStep: ImportStep = {
  name: 'migrateJournalNotes',
  run: (tx) => migrateJournalNotesToWorkouts(tx),
}

// Fase 161 T4: si la copia reemplazó workouts, limpia pulso de reloj huérfano (su fila
// de workout ya no existe). Solo se llama cuando el archivo trae la tabla workouts:
// una copia vieja sin tabla de workouts conserva el pulso local.
export const pruneOrphanHeartRates = async (tx: MaintenanceTx): Promise<void> => {
  const workoutRows = await tx.table('workouts').toArray()
  const valid = new Set(
    workoutRows
      .map((row) => row.uid)
      .filter((uid): uid is string => typeof uid === 'string' && uid !== ''),
  )
  const heartRates = tx.table('workoutHeartRates')
  const rows = await heartRates.toArray()
  const orphanIds = rows
    .filter((row) => typeof row.workoutUid !== 'string' || !valid.has(row.workoutUid))
    .map((row) => row.id)
    .filter((id): id is number => typeof id === 'number')
  if (orphanIds.length > 0) await heartRates.bulkDelete(orphanIds)
}

export const defaultPostImportSteps: readonly ImportStep[] = [
  backfillCatalogRefsStep,
  rebuildPrsStep,
  migrateJournalNotesStep,
]

export const runPostImportSteps = async (
  tx: MaintenanceTx,
  steps: readonly ImportStep[],
): Promise<void> => {
  for (const step of steps) await step.run(tx)
}
