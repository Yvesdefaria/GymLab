// Propósito: Reglas puras del cable de subida U4: orden padre→hijo, referencias portables (uid/slug+dayIndex/exerciseSlug), campos que nunca viajan (id, blobs, userId, totalVolume, syncedAt, isActive), tombstones, elegibilidad de outbox y horas monótonas ante reloj atrasado.
// Cubre: F150 U4 (diseño §2.3, §2.4, §3.4, §4.3) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/pushWire.test.ts
import { describe, expect, it } from 'vitest'
import {
  SYNC_PUSH_MAX_BYTES,
  SYNC_PUSH_MAX_ROWS,
  SYNC_PUSH_ORDER,
  buildSyncTombstoneData,
  buildSyncWireData,
  isPushOutboxEligible,
  isSyncBootstrapped,
  resolveSyncWireTimestamps,
  serverJsonbByteLength,
  serverJsonbText,
  type SyncOutboxRow,
  type SyncWireLookup,
} from '@/domain/sync'

const UID_A = '0193b0c4-7a11-7c3e-9a10-000000000001'
const UID_B = '0193b0c4-7a11-7c3e-9a10-000000000002'
const UID_C = '0193b0c4-7a11-7c3e-9a10-000000000003'
const T1 = '2026-12-22T10:00:00.000Z'
const T2 = '2026-12-22T10:05:00.000Z'

const emptyLookup = (over: Partial<SyncWireLookup> = {}): SyncWireLookup => ({
  exercise: () => undefined,
  workout: () => undefined,
  routine: () => undefined,
  routineDay: () => undefined,
  food: () => undefined,
  ...over,
})

const entry = (over: Partial<SyncOutboxRow> = {}): SyncOutboxRow => ({
  tableName: 'workouts',
  recordKey: UID_A,
  uid: UID_A,
  op: 'upsert',
  clientUpdatedAt: T1,
  status: 'pending',
  attempts: 0,
  createdAt: T1,
  ...over,
})

describe('medida de tamaño del servidor (jsonb)', () => {
  it('expande los números con exponente como el texto jsonb de Postgres', () => {
    expect(serverJsonbText({ n: 1e21 })).toBe('{"n": 1000000000000000000000}')
    expect(serverJsonbText({ n: 1e-7 })).toBe('{"n": 0.0000001}')
    expect(serverJsonbText({ n: 1.5e-7 })).toBe('{"n": 0.00000015}')
    expect(serverJsonbText({ n: -1.23e21 })).toBe('{"n": -1230000000000000000000}')
    const expanded = '{"a": 1000000000000000000000, "b": [0.0000001]}'
    expect(serverJsonbByteLength({ a: 1e21, b: [1e-7] })).toBe(expanded.length)
  })
})

describe('orden de subida', () => {
  it('pone padres antes que hijos y singletons al final', () => {
    const idx = (table: string) => SYNC_PUSH_ORDER.indexOf(table as never)
    expect(idx('routines')).toBeLessThan(idx('routineDays'))
    expect(idx('routineDays')).toBeLessThan(idx('routineItems'))
    expect(idx('foods')).toBeLessThan(idx('mealEntries'))
    expect(idx('workouts')).toBeLessThan(idx('workoutSets'))
    expect(idx('workouts')).toBeLessThan(idx('sessionJournals'))
    for (const table of ['profile', 'activeProgram', 'exerciseNotes', 'meta']) {
      expect(idx(table), table).toBeGreaterThan(idx('workoutSets'))
      expect(idx(table), table).toBeGreaterThan(idx('mealEntries'))
    }
    expect(SYNC_PUSH_ORDER).toHaveLength(21)
    expect(SYNC_PUSH_MAX_ROWS).toBe(500)
    expect(SYNC_PUSH_MAX_BYTES).toBeLessThanOrEqual(1_048_576)
  })
})

describe('elegibilidad de outbox', () => {
  it('acepta pending sin espera o con espera vencida', () => {
    expect(isPushOutboxEligible(entry(), T1)).toBe(true)
    expect(isPushOutboxEligible(entry({ nextAttemptAt: T1 }), T1)).toBe(true)
    expect(isPushOutboxEligible(entry({ nextAttemptAt: T2 }), T1)).toBe(false)
  })

  it('solo reintenta failed con nextAttemptAt vencido (nunca rechazos definitivos)', () => {
    expect(isPushOutboxEligible(entry({ status: 'failed', attempts: 8 }), T2)).toBe(false)
    expect(
      isPushOutboxEligible(entry({ status: 'failed', attempts: 8, nextAttemptAt: T1 }), T1),
    ).toBe(true)
    expect(isPushOutboxEligible(entry({ status: 'sent' }), T2)).toBe(false)
    expect(isPushOutboxEligible(entry({ status: 'superseded' }), T2)).toBe(false)
  })
})

describe('horas del cable y reloj atrasado', () => {
  it('usa la hora capturada en la outbox sin reescribirla', () => {
    expect(resolveSyncWireTimestamps(entry())).toEqual({ clientUpdatedAt: T1 })
  })

  it('si el reloj retrocede, la edición nueva no queda vieja frente a lo ya aceptado', () => {
    const result = resolveSyncWireTimestamps(entry({ clientUpdatedAt: T1, lastAckedAt: T2 }))
    expect(result).toEqual({ clientUpdatedAt: '2026-12-22T10:05:00.001Z' })
  })

  it('un borrado con reloj atrasado avanza deleted_at por encima de lo aceptado', () => {
    const result = resolveSyncWireTimestamps(
      entry({
        op: 'delete',
        clientUpdatedAt: T1,
        deletedAt: T1,
        lastAckedAt: T2,
      }),
    )
    expect(result).toEqual({
      clientUpdatedAt: '2026-12-22T10:05:00.001Z',
      deletedAt: '2026-12-22T10:05:00.001Z',
    })
  })

  it('conserva las horas originales del borrado cuando no hay retroceso', () => {
    expect(
      resolveSyncWireTimestamps(entry({ op: 'delete', clientUpdatedAt: T1, deletedAt: T1 })),
    ).toEqual({ clientUpdatedAt: T1, deletedAt: T1 })
  })

  it('rechaza una hora inválida', () => {
    expect(resolveSyncWireTimestamps(entry({ clientUpdatedAt: 'no-es-fecha' }))).toBeNull()
  })
})

describe('campos que nunca viajan', () => {
  it('quita el id local y los campos de dispositivo, y descarta blobs', () => {
    const lookup = emptyLookup()
    const result = buildSyncWireData(
      'workouts',
      {
        id: 7,
        uid: UID_A,
        startedAt: T1,
        localDate: '2026-12-22',
        totalVolume: 1234,
        notes: 'sesión',
        photoBlob: new Blob(['foto']),
        nested: { keep: 1, drop: new ArrayBuffer(4), fn: () => 1 },
        updatedAt: T2,
      },
      lookup,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).not.toHaveProperty('id')
    expect(result.data).not.toHaveProperty('totalVolume')
    expect(result.data).not.toHaveProperty('photoBlob')
    expect(result.data.nested).toEqual({ keep: 1 })
    expect(result.data.notes).toBe('sesión')
    expect(result.data.updatedAt).toBe(T2)
  })

  it('profile omite id, uid y userId; dailySteps omite syncedAt; periodizationPlans omite isActive', () => {
    const profile = buildSyncWireData(
      'profile',
      { id: 1, uid: UID_A, userId: 'u', displayName: 'Ana', weeklyGoal: 3, createdAt: T1, updatedAt: T2 },
      emptyLookup(),
    )
    expect(profile.ok && profile.data).toEqual({
      displayName: 'Ana',
      weeklyGoal: 3,
      createdAt: T1,
      updatedAt: T2,
    })
    const steps = buildSyncWireData(
      'dailySteps',
      { id: 1, uid: UID_B, localDate: '2026-12-22', steps: 10, syncedAt: T1, updatedAt: T2 },
      emptyLookup(),
    )
    expect(steps.ok && steps.data).not.toHaveProperty('id')
    expect(steps.ok && steps.data).not.toHaveProperty('syncedAt')
    const plan = buildSyncWireData(
      'periodizationPlans',
      { id: 1, uid: UID_C, name: 'Bloque', isActive: true, mesocycles: [], createdAt: T1, updatedAt: T2 },
      emptyLookup(),
    )
    expect(plan.ok && plan.data).not.toHaveProperty('isActive')
  })
})

describe('referencias portables §2.4', () => {
  it('workoutSets referencia al workout por uid y deriva exerciseSlug', () => {
    const result = buildSyncWireData(
      'workoutSets',
      {
        id: 1,
        uid: UID_A,
        workoutId: 9,
        exerciseId: 5,
        setNumber: 1,
        weightKg: 80,
        reps: 5,
        completed: true,
        updatedAt: T2,
      },
      emptyLookup({
        workout: () => ({ uid: UID_B }),
        exercise: () => ({ slug: 'press-banca' }),
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toMatchObject({
      uid: UID_A,
      workoutUid: UID_B,
      exerciseSlug: 'press-banca',
    })
    expect(result.data).not.toHaveProperty('workoutId')
    expect(result.data).not.toHaveProperty('id')
    expect(result.references).toEqual([{ tableName: 'workouts', recordKey: UID_B }])
  })

  it('no envía un hijo roto si su padre no existe localmente', () => {
    const result = buildSyncWireData(
      'workoutSets',
      { id: 1, uid: UID_A, workoutId: 9, exerciseId: 5 },
      emptyLookup(),
    )
    expect(result).toEqual({ ok: false, reason: 'unresolved_reference' })
  })

  it('routineDays referencia a su rutina propia por uid y no sincroniza días del catálogo', () => {
    const ok = buildSyncWireData(
      'routineDays',
      { id: 10002, uid: UID_A, routineId: 10001, dayIndex: 0, name: 'Día 1', updatedAt: T2 },
      emptyLookup({ routine: (id) => (id === 10001 ? { id: 10001, uid: UID_B, slug: 'mia', isCustom: true } : undefined) }),
    )
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.data.routineUid).toBe(UID_B)
      expect(ok.data).not.toHaveProperty('routineId')
      expect(ok.references).toEqual([{ tableName: 'routines', recordKey: UID_B }])
    }
    const seed = buildSyncWireData(
      'routineDays',
      { id: 2, uid: UID_A, routineId: 1, dayIndex: 0, name: 'Seed' },
      emptyLookup({ routine: () => ({ id: 1, slug: 'full-body', isCustom: false }) }),
    )
    expect(seed).toEqual({ ok: false, reason: 'non_syncable' })
  })

  it('routineItems de un día del catálogo viajan con routineSlug + dayIndex sin crear la rutina', () => {
    const result = buildSyncWireData(
      'routineItems',
      {
        id: 10001,
        uid: UID_A,
        routineDayId: 2,
        exerciseId: 5,
        order: 9,
        targetSets: 3,
        targetReps: 8,
        restSec: 60,
        updatedAt: T2,
      },
      emptyLookup({
        routineDay: () => ({ id: 2, routineId: 1, dayIndex: 1 }),
        routine: () => ({ id: 1, slug: 'full-body', isCustom: false }),
        exercise: () => ({ slug: 'sentadilla' }),
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toMatchObject({
      routineSlug: 'full-body',
      dayIndex: 1,
      exerciseSlug: 'sentadilla',
    })
    expect(result.data).not.toHaveProperty('routineDayId')
    expect(result.data).not.toHaveProperty('routineUid')
    expect(result.references).toEqual([])
  })

  it('routineItems de un día propio referencia routineDayUid; si falta el día no se envía', () => {
    const result = buildSyncWireData(
      'routineItems',
      { id: 10001, uid: UID_A, routineDayId: 10002, exerciseId: 5, updatedAt: T2 },
      emptyLookup({
        routineDay: () => ({ id: 10002, routineId: 10001, uid: UID_B, dayIndex: 0 }),
        routine: () => ({ id: 10001, uid: UID_C, slug: 'mia', isCustom: true }),
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.routineDayUid).toBe(UID_B)
      expect(result.data).not.toHaveProperty('routineDayId')
      expect(result.references).toEqual([{ tableName: 'routineDays', recordKey: UID_B }])
    }
    const missing = buildSyncWireData(
      'routineItems',
      { id: 10001, uid: UID_A, routineDayId: 999, exerciseId: 5 },
      emptyLookup(),
    )
    expect(missing).toEqual({ ok: false, reason: 'unresolved_reference' })
  })

  it('workouts de rutina propia usa routineUid/routineDayUid; de catálogo conserva slug + dayIndex', () => {
    const custom = buildSyncWireData(
      'workouts',
      {
        id: 1,
        uid: UID_A,
        routineId: 10001,
        routineDayId: 10002,
        localDate: '2026-12-22',
        updatedAt: T2,
      },
      emptyLookup({
        routine: () => ({ id: 10001, uid: UID_B, slug: 'mia', isCustom: true }),
        routineDay: () => ({ id: 10002, routineId: 10001, uid: UID_C, dayIndex: 0 }),
      }),
    )
    expect(custom.ok).toBe(true)
    if (custom.ok) {
      expect(custom.data.routineUid).toBe(UID_B)
      expect(custom.data.routineDayUid).toBe(UID_C)
      expect(custom.data).not.toHaveProperty('routineId')
      expect(custom.data).not.toHaveProperty('routineDayId')
      expect(custom.references).toEqual([
        { tableName: 'routines', recordKey: UID_B },
        { tableName: 'routineDays', recordKey: UID_C },
      ])
    }
    const catalog = buildSyncWireData(
      'workouts',
      {
        id: 2,
        uid: UID_C,
        routineId: 1,
        routineDayId: 2,
        routineSlug: 'full-body',
        dayIndex: 1,
        localDate: '2026-12-22',
        updatedAt: T2,
      },
      emptyLookup({
        routine: () => ({ id: 1, slug: 'full-body', isCustom: false }),
        routineDay: () => ({ id: 2, routineId: 1, dayIndex: 1 }),
      }),
    )
    expect(catalog.ok).toBe(true)
    if (catalog.ok) {
      expect(catalog.data).toMatchObject({ routineId: 1, routineDayId: 2, routineSlug: 'full-body', dayIndex: 1 })
      expect(catalog.data).not.toHaveProperty('routineUid')
      expect(catalog.references).toEqual([])
    }
  })

  it('workouts deriva snapshotExerciseSlugs por slug para remapear muscleSnapshot/planSnapshot', () => {
    const result = buildSyncWireData(
      'workouts',
      {
        id: 1,
        uid: UID_A,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-22',
        muscleSnapshot: { 5: { pecho: 1 } },
        planSnapshot: { 5: { sets: 3, reps: 8 } },
        updatedAt: T2,
      },
      emptyLookup({ exercise: (id) => (id === 5 ? { slug: 'press-banca' } : undefined) }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.snapshotExerciseSlugs).toEqual({ '5': 'press-banca' })
    }
  })

  it('workouts con rutina propia inexistente no rompe el entreno: queda libre', () => {
    const result = buildSyncWireData(
      'workouts',
      { id: 1, uid: UID_A, routineId: 10099, routineDayId: 10098, localDate: '2026-12-22' },
      emptyLookup(),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.routineId).toBeNull()
      expect(result.data.routineDayId).toBeNull()
      expect(result.data).not.toHaveProperty('routineUid')
    }
  })

  it('sessionJournals referencia al workout y falla si no existe', () => {
    const ok = buildSyncWireData(
      'sessionJournals',
      { id: 1, uid: UID_A, workoutId: 4, energy: 4, sleep: 3, mood: 4, soreness: 2, createdAt: T1, updatedAt: T2 },
      emptyLookup({ workout: () => ({ uid: UID_B }) }),
    )
    expect(ok.ok && ok.data).toMatchObject({ workoutUid: UID_B })
    expect(ok.ok && ok.data).not.toHaveProperty('workoutId')
    expect(buildSyncWireData('sessionJournals', { id: 1, uid: UID_A, workoutId: 4 }, emptyLookup())).toEqual({
      ok: false,
      reason: 'unresolved_reference',
    })
  })

  it('exerciseNotes añade exerciseSlug si existe y mealEntries quita foodId de alimentos propios', () => {
    const note = buildSyncWireData(
      'exerciseNotes',
      { exerciseId: 5, note: 'codos', updatedAt: T2 },
      emptyLookup({ exercise: () => ({ slug: 'press-banca' }) }),
    )
    expect(note.ok && note.data).toMatchObject({ exerciseId: 5, exerciseSlug: 'press-banca', note: 'codos' })
    const meal = buildSyncWireData(
      'mealEntries',
      {
        id: 3,
        uid: UID_A,
        localDate: '2026-12-22',
        mealType: 'lunch',
        items: [
          { foodId: 55, foodKey: 'mi-bowl', grams: 200, kcal: 300, proteinG: 20, carbsG: 30, fatG: 10 },
          { foodId: 1, foodKey: 'chickenBreast', grams: 100, kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 },
        ],
        createdAt: T1,
        updatedAt: T2,
      },
      emptyLookup({ food: (id) => (id === 55 ? { uid: UID_C } : undefined) }),
    )
    expect(meal.ok).toBe(true)
    if (meal.ok) {
      const items = meal.data.items as Array<Record<string, unknown>>
      expect(items[0]).not.toHaveProperty('foodId')
      expect(items[0].foodKey).toBe('mi-bowl')
      expect(items[1].foodId).toBe(1)
      expect(meal.references).toEqual([{ tableName: 'foods', recordKey: UID_C }])
    }
  })
})

describe('tombstones', () => {
  it('arma los campos de identidad que exige el servidor según el tipo', () => {
    expect(buildSyncTombstoneData('workouts', UID_A, undefined)).toEqual({})
    expect(buildSyncTombstoneData('bodyWeight', '2026-12-22', undefined)).toEqual({
      localDate: '2026-12-22',
    })
    expect(buildSyncTombstoneData('achievementClaims', 'racha:streak:1', undefined)).toEqual({
      claimKey: 'racha:streak:1',
    })
    expect(buildSyncTombstoneData('meta', 'profileName', { key: 'profileName', blob: new Blob(['x']) })).toEqual({
      key: 'profileName',
    })
    expect(buildSyncTombstoneData('exerciseNotes', 'ex:7', undefined)).toEqual({ exerciseId: 7 })
    expect(buildSyncTombstoneData('profile', '1', undefined)).toEqual({})
    expect(buildSyncTombstoneData('supplements', 'seed:creatina-monohidratada', { name: 'Creatina monohidratada' })).toEqual({
      name: 'Creatina monohidratada',
    })
  })
})

describe('marca de primera subida', () => {
  it('sin bootstrap no se puede confirmar que la nube tenga todo', () => {
    expect(isSyncBootstrapped(undefined)).toBe(false)
    expect(isSyncBootstrapped({ key: 'state', deviceId: 'd' })).toBe(false)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: false })).toBe(false)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: {} })).toBe(false)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: { done: false } })).toBe(false)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: true })).toBe(true)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: { done: true } })).toBe(true)
    expect(isSyncBootstrapped({ key: 'state', bootstrap: { workouts: true, workoutSets: true } })).toBe(true)
  })
})
