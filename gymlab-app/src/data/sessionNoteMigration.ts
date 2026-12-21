// Migración de la nota de sesión (F84): mueve journal.note a workouts.notes y
// limpia el campo viejo (fuente única). Se usa en el upgrade v15 y en el import
// de backups previos.
import { mergeSessionNotes } from '@/domain/sessionNotes'

// Contrato mínimo de tabla/transacción: lo satisfacen tanto la Transaction de Dexie
// (upgrade v15) como el MaintenanceTx de la restauración (Fase 160 Ola 2).
export interface JournalNoteTable {
  toArray(): Promise<Record<string, unknown>[]>
  get(key: unknown): Promise<Record<string, unknown> | undefined>
  update(key: unknown, changes: Record<string, unknown>): Promise<unknown>
}

export interface JournalNoteTx {
  table(name: 'workouts' | 'sessionJournals'): JournalNoteTable
}

export const migrateJournalNotesToWorkouts = async (tx: JournalNoteTx): Promise<void> => {
  const journals = await tx.table('sessionJournals').toArray()
  for (const journal of journals) {
    const journalNote = typeof journal.note === 'string' ? journal.note.trim() : ''
    if (!journalNote) continue
    const workoutId = journal.workoutId as number
    const workout = await tx.table('workouts').get(workoutId)
    // Huérfano (workout borrado): no hay dónde unificar; no se toca.
    if (!workout) continue
    // Guard de tipo también del lado workout: un notes no-string no debe romper
    // el upgrade (se trata como vacío y entra solo la nota del journal).
    const sessionNote = typeof workout.notes === 'string' ? workout.notes : ''
    await tx.table('workouts').update(workoutId, {
      notes: mergeSessionNotes(sessionNote, journalNote),
    })
    await tx.table('sessionJournals').update(journal.id as number, { note: undefined })
  }
}
