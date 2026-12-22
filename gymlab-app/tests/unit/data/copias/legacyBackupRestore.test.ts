// Propósito: T3 (S2/S3) — una copia legacy (pre-v23, sin uid/updatedAt) se restaura con «Sobrescribir» y recibe uid/updatedAt; «Añadir» la rechaza con el mensaje existente sin escribir nada.
// Cubre: verificacion-cuentas-pre-merge T3 (S2, S3) · Ejecutar: npx vitest run tests/unit/data/copias/legacyBackupRestore.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { exportBackup, type BackupFile } from '@/data/backup'
import { addBackup, canAddBackup, restoreBackup } from '@/data/maintenance/restore'
import { db } from '@/data/repositories/dexie/db'
import { isUidV7 } from '@/data/repositories/dexie/uid'
import { core as es } from '@/i18n/locales/es/core'
import { core as en } from '@/i18n/locales/en/core'

const OLD = '2025-12-01T08:00:00.000Z'
const STARTED_AT = Date.now()
const isRecent = (iso: unknown) => {
  const t = Date.parse(iso as string)
  return t >= STARTED_AT && t <= Date.now()
}

const legacyBackup = (): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 22,
  exportedAt: '2026-12-12T00:00:00.000Z',
  tables: {
    workouts: [
      {
        id: 1,
        startedAt: OLD,
        finishedAt: OLD,
        routineId: null,
        routineDayId: null,
        localDate: '2025-12-01',
        notes: 'entreno legacy',
      },
    ],
    bodyWeight: [{ id: 1, localDate: '2025-12-01', weightKg: 72.5, createdAt: OLD }],
    mealEntries: [
      {
        id: 1,
        localDate: '2025-12-01',
        mealType: 'lunch',
        items: [],
        createdAt: OLD,
      },
    ],
    foods: [
      {
        id: 1,
        name: 'Avena',
        foodKey: 'avena',
        kcal: 389,
        proteinG: 17,
        carbsG: 66,
        fatG: 7,
        category: 'cereal',
      },
    ],
    profile: [{ id: 1, displayName: 'Viejo', weeklyGoal: 4 }],
    meta: [
      { key: 'settings', value: JSON.stringify({ telemetry: false, language: 'es' }) },
      { key: 'theme', value: 'dark' },
    ],
  },
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
}

beforeEach(reset)
afterEach(reset)

const seedLocal = async () => {
  await db.open()
  await db.transaction('rw', ['workouts', 'foods'], async (tx) => {
    await db.table('workouts').add({
      id: 7,
      uid: 'local-w',
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-01-01',
      notes: 'local',
      updatedAt: OLD,
    } as never)
    await db.table('foods').add({ id: 7, uid: 'local-f', name: 'Local', foodKey: 'local', calorie: 1 } as never)
    void tx
  })
}

describe('T3 · copia legacy pre-v23', () => {
  it('«Sobrescribir» la restaura y cada fila sincronizable recibe uid v7 y updatedAt reciente', async () => {
    const legacy = legacyBackup()
    const result = await restoreBackup('overwrite', legacy)
    expect(result.status).toBe('overwritten')

    const workouts = (await db.table('workouts').toArray()) as Record<string, unknown>[]
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ id: 1, notes: 'entreno legacy', localDate: '2025-12-01' })
    expect(isUidV7(workouts[0].uid as string)).toBe(true)
    expect(isRecent(workouts[0].updatedAt)).toBe(true)

    const weights = (await db.table('bodyWeight').toArray()) as Record<string, unknown>[]
    expect(weights[0]).toMatchObject({ id: 1, weightKg: 72.5 })
    expect(isUidV7(weights[0].uid as string)).toBe(true)
    expect(isRecent(weights[0].updatedAt)).toBe(true)

    const meals = (await db.table('mealEntries').toArray()) as Record<string, unknown>[]
    expect(isUidV7(meals[0].uid as string)).toBe(true)
    expect(isRecent(meals[0].updatedAt)).toBe(true)

    const foods = (await db.table('foods').toArray()) as Record<string, unknown>[]
    expect(foods[0]).toMatchObject({ name: 'Avena', foodKey: 'avena' })
    expect(isUidV7(foods[0].uid as string)).toBe(true)
    expect(isRecent(foods[0].updatedAt)).toBe(true)

    const profile = (await db.table('profile').toArray()) as Record<string, unknown>[]
    expect(profile[0]).toMatchObject({ id: 1, displayName: 'Viejo', weeklyGoal: 4 })
    expect(isUidV7(profile[0].uid as string)).toBe(true)
    expect(isRecent(profile[0].updatedAt)).toBe(true)
  })

  it('«Añadir» la rechaza con el mensaje existente y no escribe ni crea la copia de seguridad', async () => {
    await seedLocal()
    const before = await exportBackup()
    const legacy = legacyBackup()

    expect(canAddBackup(legacy)).toBe(false)
    expect(await addBackup(legacy)).toEqual({ status: 'needs-overwrite' })
    expect(await restoreBackup('add', legacy)).toEqual({ status: 'needs-overwrite' })
    expect((await exportBackup()).tables).toEqual(before.tables)
    expect(await Dexie.exists('GymLabBackup')).toBe(false)

    // El estado needs-overwrite se muestra con el texto ya aprobado (DataSection).
    expect(es.ajustes.restaurarSoloSobrescribir).toBe(
      'Esta copia es de una versión anterior de GymLab: solo se puede usar para sobrescribir.',
    )
    expect((en.ajustes as Record<string, string>).restaurarSoloSobrescribir).toBeTruthy()
  })
})
