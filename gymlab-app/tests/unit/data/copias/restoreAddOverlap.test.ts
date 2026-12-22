// Propósito: T3 (S2/S3) — «Añadir copia» con solapamiento parcial suma solo filas nuevas, no duplica por uid/localDate/claimKey/singletons, no borra filas existentes y aplica la regla de lo más reciente (C7).
// Cubre: verificacion-cuentas-pre-merge T3 (S2, S3) · Ejecutar: npx vitest run tests/unit/data/copias/restoreAddOverlap.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ALL_TABLES, exportBackup } from '@/data/backup'
import { addBackup, restoreBackup } from '@/data/maintenance/restore'
import { db } from '@/data/repositories/dexie/db'
import {
  backupFileOf,
  FIXTURE_T0,
  FIXTURE_T1,
  FIXTURE_T2,
  normalizeTables,
  seedTables,
} from '../../../helpers/copias/backupFixture'

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
}

beforeEach(reset)
afterEach(reset)

const keyOf = (table: string, row: Record<string, unknown>): unknown => {
  if (table === 'meta') return row.key
  if (table === 'exerciseNotes') return row.exerciseId
  if (table === 'exerciseAlias') return row.from
  return row.id
}

const localTables = (): Record<string, unknown[]> => ({
  workouts: [
    {
      id: 1,
      uid: 'w-keep',
      startedAt: FIXTURE_T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-01-01',
      notes: 'local viejo',
      updatedAt: FIXTURE_T0,
    },
    {
      id: 2,
      uid: 'w-newer-local',
      startedAt: FIXTURE_T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-01-02',
      notes: 'local más nuevo',
      updatedAt: FIXTURE_T2,
    },
    {
      id: 3,
      uid: 'w-only-local',
      startedAt: FIXTURE_T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-01-03',
      notes: 'solo local',
      updatedAt: FIXTURE_T2,
    },
  ],
  bodyWeight: [
    {
      id: 1,
      uid: 'bw-local',
      localDate: '2026-01-01',
      weightKg: 80,
      createdAt: FIXTURE_T0,
      updatedAt: FIXTURE_T0,
    },
    {
      id: 2,
      uid: 'bw-keep',
      localDate: '2026-01-02',
      weightKg: 81,
      createdAt: FIXTURE_T0,
      updatedAt: FIXTURE_T2,
    },
  ],
  achievementClaims: [
    {
      id: 1,
      uid: 'c-local',
      achievementId: 'a',
      claimKey: 'claim:once',
      cycleKey: 'once',
      earnedLocalDate: '2026-01-01',
      criteriaVersion: 'v1',
      createdAt: FIXTURE_T0,
      updatedAt: FIXTURE_T2,
    },
  ],
  profile: [
    {
      id: 1,
      displayName: 'Local',
      weeklyGoal: 3,
      uid: 'profile-local',
      userId: 'user-local',
      updatedAt: FIXTURE_T0,
    },
  ],
  activeProgram: [
    {
      id: 1,
      routineId: null,
      startDate: '2026-01-01',
      weekdays: [1],
      createdAt: FIXTURE_T0,
    },
  ],
  exerciseNotes: [{ exerciseId: 5, note: 'nota local vieja', updatedAt: FIXTURE_T0 }],
  meta: [
    { key: 'stepsGoal', value: '8000' },
    { key: 'theme', value: 'dark' },
  ],
  routines: [
    {
      id: 10001,
      slug: 'local',
      title: 'Local',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: true,
      uid: 'r-local',
      updatedAt: FIXTURE_T2,
    },
  ],
  routineDays: [
    { id: 10003, routineId: 10001, dayIndex: 0, name: 'Día local', uid: 'd-local', updatedAt: FIXTURE_T2 },
  ],
  routineItems: [
    {
      id: 10005,
      routineDayId: 10003,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 0,
      uid: 'i-local',
      updatedAt: FIXTURE_T2,
    },
  ],
})

const sourceBackup = () =>
  backupFileOf({
    workouts: [
      {
        id: 10,
        uid: 'w-keep',
        startedAt: FIXTURE_T0,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-01-01',
        notes: 'source más nuevo',
        updatedAt: FIXTURE_T2,
      },
      {
        id: 11,
        uid: 'w-newer-local',
        startedAt: FIXTURE_T0,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-01-02',
        notes: 'source viejo',
        updatedAt: FIXTURE_T0,
      },
      {
        id: 12,
        uid: 'w-source-new',
        startedAt: FIXTURE_T0,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-01-04',
        notes: 'solo copia',
        updatedAt: FIXTURE_T1,
      },
    ],
    bodyWeight: [
      {
        id: 20,
        uid: 'bw-from-source',
        localDate: '2026-01-01',
        weightKg: 79,
        createdAt: FIXTURE_T0,
        updatedAt: FIXTURE_T2,
      },
      {
        id: 21,
        uid: 'bw-source-new',
        localDate: '2026-01-03',
        weightKg: 82,
        createdAt: FIXTURE_T0,
        updatedAt: FIXTURE_T1,
      },
    ],
    achievementClaims: [
      {
        id: 30,
        uid: 'c-source-same-key',
        achievementId: 'a',
        claimKey: 'claim:once',
        cycleKey: 'once',
        earnedLocalDate: '2026-01-01',
        criteriaVersion: 'v1',
        createdAt: FIXTURE_T0,
        updatedAt: FIXTURE_T2,
      },
      {
        id: 31,
        uid: 'c-new',
        achievementId: 'b',
        claimKey: 'claim:twice',
        cycleKey: 'twice',
        earnedLocalDate: '2026-01-05',
        criteriaVersion: 'v1',
        createdAt: FIXTURE_T0,
        updatedAt: FIXTURE_T1,
      },
    ],
    profile: [
      {
        id: 40,
        displayName: 'Source',
        weeklyGoal: 5,
        uid: 'profile-source',
        userId: 'user-source',
        updatedAt: FIXTURE_T2,
      },
    ],
    activeProgram: [
      {
        id: 50,
        routineId: null,
        startDate: '2026-02-01',
        weekdays: [2, 4],
        createdAt: FIXTURE_T2,
      },
    ],
    exerciseNotes: [
      { exerciseId: 5, note: 'nota source nueva', updatedAt: FIXTURE_T2 },
      { exerciseId: 6, note: 'nota source nueva 2', updatedAt: FIXTURE_T1 },
    ],
    meta: [
      { key: 'stepsGoal', value: '9999' },
      { key: 'profileName', value: 'Source' },
      { key: 'theme', value: 'light' },
    ],
    routines: [
      {
        id: 20000,
        slug: 'source-new',
        title: 'Source new',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        daysCount: 1,
        isCustom: true,
        uid: 'r-source',
        updatedAt: FIXTURE_T1,
      },
    ],
    routineDays: [
      { id: 20001, routineId: 20000, dayIndex: 0, name: 'Día source', uid: 'd-source', updatedAt: FIXTURE_T1 },
    ],
    routineItems: [
      {
        id: 20002,
        routineDayId: 20001,
        exerciseId: 6,
        targetSets: 4,
        targetReps: 10,
        restSec: 75,
        order: 0,
        uid: 'i-source',
        updatedAt: FIXTURE_T1,
      },
    ],
  })

describe('T3 · «Añadir copia» con solapamiento parcial', () => {
  it('suma solo lo nuevo sin duplicar ni borrar, y gana lo más reciente', async () => {
    await db.open()
    await seedTables(db, localTables())
    const before = await exportBackup()
    const source = sourceBackup()

    const result = await addBackup(source)
    expect(result.status).toBe('added')
    if (result.status === 'added') {
      expect(result.inserted).toBeGreaterThan(0)
      expect(result.updated).toBeGreaterThan(0)
    }

    const after = await exportBackup()
    // Nunca borra una fila existente: todas las claves previas siguen presentes.
    for (const table of ALL_TABLES) {
      const afterKeys = new Set(
        (after.tables[table] as Record<string, unknown>[]).map((row) => keyOf(table, row)),
      )
      for (const row of before.tables[table] as Record<string, unknown>[]) {
        expect(afterKeys.has(keyOf(table, row)), `${table} perdió ${String(keyOf(table, row))}`).toBe(true)
      }
    }

    const workouts = (await db.table('workouts').orderBy('id').toArray()) as Record<string, unknown>[]
    expect(workouts.map((row) => row.uid)).toEqual([
      'w-keep',
      'w-newer-local',
      'w-only-local',
      'w-source-new',
    ])
    expect(new Set(workouts.map((row) => row.uid)).size).toBe(workouts.length)
    expect(workouts.find((row) => row.uid === 'w-keep')?.notes).toBe('source más nuevo')
    expect(workouts.find((row) => row.uid === 'w-newer-local')?.notes).toBe('local más nuevo')
    expect(workouts.find((row) => row.uid === 'w-only-local')?.notes).toBe('solo local')

    const weights = (await db.table('bodyWeight').toArray()) as Record<string, unknown>[]
    expect(weights.map((row) => row.localDate).sort()).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ])
    expect(new Set(weights.map((row) => row.localDate)).size).toBe(weights.length)
    const day1 = weights.find((row) => row.localDate === '2026-01-01')
    // Emparejada por localDate: conserva id y uid local, pero gana el contenido más reciente.
    expect(day1).toMatchObject({ id: 1, uid: 'bw-local', weightKg: 79 })

    const claims = (await db.table('achievementClaims').toArray()) as Record<string, unknown>[]
    expect(claims.map((row) => row.claimKey).sort()).toEqual(['claim:once', 'claim:twice'])
    expect(new Set(claims.map((row) => row.claimKey)).size).toBe(claims.length)
    expect(claims.find((row) => row.claimKey === 'claim:once')?.uid).toBe('c-local')

    const profiles = (await db.table('profile').toArray()) as Record<string, unknown>[]
    expect(profiles).toHaveLength(1)
    expect(profiles[0]).toMatchObject({
      id: 1,
      displayName: 'Source',
      weeklyGoal: 5,
      uid: 'profile-local',
      userId: 'user-local',
    })

    const programs = (await db.table('activeProgram').toArray()) as Record<string, unknown>[]
    expect(programs).toHaveLength(1)
    expect(programs[0]).toMatchObject({ id: 1, weekdays: [2, 4], createdAt: FIXTURE_T2 })

    const notes = (await db.table('exerciseNotes').toArray()) as Record<string, unknown>[]
    expect(notes.map((row) => row.exerciseId).sort()).toEqual([5, 6])
    expect(notes.find((row) => row.exerciseId === 5)?.note).toBe('nota source nueva')

    const meta = (await db.table('meta').toArray()) as Record<string, unknown>[]
    expect(meta.map((row) => row.key).sort()).toEqual(['profileName', 'stepsGoal', 'theme'])
    expect(meta.find((row) => row.key === 'stepsGoal')?.value).toBe('8000')
    expect(meta.find((row) => row.key === 'theme')?.value).toBe('dark')

    const routines = (await db.table('routines').toArray()) as Record<string, unknown>[]
    expect(routines.map((row) => row.uid).sort()).toEqual(['r-local', 'r-source'])
    const localRoutine = routines.find((row) => row.uid === 'r-local')
    expect(localRoutine).toMatchObject({ id: 10001, title: 'Local' })
    const newRoutine = routines.find((row) => row.uid === 'r-source')
    expect(newRoutine?.id).not.toBe(10001)
    const days = (await db.table('routineDays').toArray()) as Record<string, unknown>[]
    expect(days).toHaveLength(2)
    expect(days.find((row) => row.uid === 'd-local')).toMatchObject({ id: 10003, routineId: 10001 })
    expect(days.find((row) => row.uid === 'd-source')?.routineId).toBe(newRoutine?.id)
    const items = (await db.table('routineItems').toArray()) as Record<string, unknown>[]
    expect(items).toHaveLength(2)
    expect(items.find((row) => row.uid === 'i-local')).toMatchObject({ id: 10005, routineDayId: 10003 })
    expect(items.find((row) => row.uid === 'i-source')?.routineDayId).toBe(
      days.find((row) => row.uid === 'd-source')?.id,
    )

    // Idempotente: repetir «Añadir» no cambia nada.
    expect(await addBackup(source)).toEqual({ status: 'nothing-new' })
    const again = await exportBackup()
    expect(await normalizeTables(again.tables)).toEqual(await normalizeTables(after.tables))
  })

  it('una copia sin uid en alguna fila sincronizable no escribe nada y pide sobrescribir', async () => {
    await db.open()
    await seedTables(db, localTables())
    const before = await exportBackup()
    const legacy = backupFileOf({
      workouts: [
        {
          id: 99,
          startedAt: FIXTURE_T0,
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2026-01-09',
          notes: 'sin uid',
        },
      ],
    })
    expect(await restoreBackup('add', legacy)).toEqual({ status: 'needs-overwrite' })
    const after = await exportBackup()
    expect(after.tables).toEqual(before.tables)
  })
})
