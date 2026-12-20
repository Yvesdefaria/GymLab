// Propósito: Planificador puro que decide qué filas de la fuente entran en el destino sin duplicar, sin pisar registros ajenos y sin perder relaciones.
// Cubre: motor-identidad Task 2
// Motor de identidad, Task 2 (docs/specs/2026-12-13-motor-identidad.md):
// planificador puro que decide qué filas de la fuente entran en el destino sin duplicar,
// sin pisar registros ajenos y sin perder relaciones.
import { describe, expect, it } from 'vitest'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { EXCLUDED_TABLES, MERGED_TABLES, planIdentityMerge, type Row, type TableRows } from '@/domain/identityMerge'

const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-06-01T00:00:00.000Z'

// Catálogo sembrado igual en ambas bases (ids del seed estables).
const seed = (): TableRows => ({
  routines: [{ id: 1, slug: 'full-body', title: 'Full', isCustom: false, uid: 'seed-r-a' }],
  routineDays: [
    { id: 11, routineId: 1, dayIndex: 0, name: 'A', uid: 'seed-d-a0' },
    { id: 12, routineId: 1, dayIndex: 1, name: 'B', uid: 'seed-d-a1' },
  ],
  routineItems: [{ id: 101, routineDayId: 11, exerciseId: 5, uid: 'seed-i-a' }],
})
// El destino sembró el mismo catálogo con otros uids y otros ids.
const seedTarget = (): TableRows => ({
  routines: [{ id: 7, slug: 'full-body', title: 'Full', isCustom: false, uid: 'seed-r-b' }],
  routineDays: [
    { id: 70, routineId: 7, dayIndex: 0, name: 'A', uid: 'seed-d-b0' },
    { id: 71, routineId: 7, dayIndex: 1, name: 'B', uid: 'seed-d-b1' },
  ],
  routineItems: [{ id: 700, routineDayId: 70, exerciseId: 5, uid: 'seed-i-b' }],
})

const workout = (over: Row = {}): Row => ({
  id: 1,
  uid: 'w1',
  startedAt: OLD,
  finishedAt: OLD,
  routineId: null,
  routineDayId: null,
  localDate: '2026-01-01',
  notes: '',
  updatedAt: OLD,
  ...over,
})
const set = (over: Row = {}): Row => ({ id: 1, uid: 's1', workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 50, reps: 5, completed: true, updatedAt: OLD, ...over })

const writes = (plan: ReturnType<typeof planIdentityMerge>, table: string) => plan.writes[table] ?? []

describe('cobertura de tablas', () => {
  it('toda tabla sincronizable se fusiona y ninguna está a la vez fusionada y excluida', () => {
    for (const t of SYNCABLE_TABLES) expect(MERGED_TABLES as readonly string[], t).toContain(t)
    for (const t of EXCLUDED_TABLES) expect(MERGED_TABLES as readonly string[], t).not.toContain(t)
  })
})

describe('planIdentityMerge — filas con uid', () => {
  it('una fila nueva entra con un id libre del destino y conserva su uid', () => {
    const plan = planIdentityMerge({ workouts: [workout({ id: 1 })] }, { workouts: [workout({ id: 1, uid: 'otro' })] })
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'workouts')).toEqual([{ ...workout({ id: 2 }) }])
    expect(plan.counts.workouts).toEqual({ inserted: 1, replaced: 0, kept: 0 })
  })

  it('mismo uid y la fuente es más reciente: reemplaza conservando el id del destino', () => {
    const plan = planIdentityMerge(
      { workouts: [workout({ id: 3, notes: 'nuevo', updatedAt: NEW })] },
      { workouts: [workout({ id: 9, notes: 'viejo' })] },
    )
    expect(writes(plan, 'workouts')).toEqual([workout({ id: 9, notes: 'nuevo', updatedAt: NEW })])
    expect(plan.counts.workouts).toEqual({ inserted: 0, replaced: 1, kept: 0 })
  })

  it('mismo uid y el destino es más reciente (o empate): no se toca', () => {
    for (const srcAt of [OLD, NEW]) {
      const plan = planIdentityMerge(
        { workouts: [workout({ notes: 'fuente', updatedAt: srcAt })] },
        { workouts: [workout({ id: 4, notes: 'destino', updatedAt: NEW })] },
      )
      expect(writes(plan, 'workouts')).toEqual([])
      expect(plan.counts.workouts).toEqual({ inserted: 0, replaced: 0, kept: 1 })
    }
  })

  it('las series siguen a su entreno aunque el entreno cambie de id', () => {
    const plan = planIdentityMerge(
      { workouts: [workout({ id: 1 })], workoutSets: [set({ workoutId: 1 })] },
      { workouts: [workout({ id: 1, uid: 'ajeno' })], workoutSets: [set({ id: 1, uid: 'ajena', workoutId: 1 })] },
    )
    expect(writes(plan, 'workouts')[0]).toMatchObject({ id: 2, uid: 'w1' })
    expect(writes(plan, 'workoutSets')).toEqual([set({ id: 2, workoutId: 2 })])
  })

  it('una serie de un entreno que el destino conserva se cuelga del id del destino', () => {
    const plan = planIdentityMerge(
      { workouts: [workout({ id: 1 })], workoutSets: [set({ uid: 's-nueva', workoutId: 1 })] },
      { workouts: [workout({ id: 40, updatedAt: NEW })] },
    )
    expect(writes(plan, 'workouts')).toEqual([])
    expect(writes(plan, 'workoutSets')).toEqual([set({ id: 1, uid: 's-nueva', workoutId: 40 })])
  })

  it('una serie cuyo entreno no existe en la fuente bloquea todo', () => {
    const plan = planIdentityMerge({ workoutSets: [set({ workoutId: 99 })] }, {})
    expect(plan.blockers).toEqual(['workoutSets s1: falta workouts 99'])
  })

  it('un uid repetido en la fuente (archivo manipulado) entra una sola vez, la versión más reciente', () => {
    const plan = planIdentityMerge(
      { workouts: [workout({ id: 1, notes: 'vieja' }), workout({ id: 2, notes: 'nueva', updatedAt: NEW })] },
      {},
    )
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'workouts')).toEqual([workout({ id: 1, notes: 'nueva', updatedAt: NEW })])
  })

  it('una fila sin uid bloquea (las copias sin uid solo pueden sobrescribir)', () => {
    const plan = planIdentityMerge({ supplements: [{ id: 1, name: 'creatina' }] }, {})
    expect(plan.blockers).toEqual(['supplements #1: sin uid'])
  })

  it('el diario de sesión sigue a su entreno', () => {
    const plan = planIdentityMerge(
      { workouts: [workout({ id: 1 })], sessionJournals: [{ id: 1, uid: 'j1', workoutId: 1, updatedAt: OLD }] },
      { workouts: [workout({ id: 1, uid: 'x' })] },
    )
    expect(writes(plan, 'sessionJournals')).toEqual([{ id: 1, uid: 'j1', workoutId: 2, updatedAt: OLD }])
  })
})

describe('planIdentityMerge — catálogo y rutinas propias', () => {
  it('nunca copia filas del catálogo sembrado', () => {
    const plan = planIdentityMerge(seed(), seedTarget())
    expect(plan.blockers).toEqual([])
    expect(plan.writes).toEqual({})
  })

  it('un entreno de una rutina del catálogo apunta a la rutina y el día del destino por slug y dayIndex', () => {
    const src = { ...seed(), workouts: [workout({ routineId: 1, routineDayId: 12, routineSlug: 'full-body', dayIndex: 1 })] }
    const plan = planIdentityMerge(src, seedTarget())
    expect(writes(plan, 'workouts')[0]).toMatchObject({ routineId: 7, routineDayId: 71, routineSlug: 'full-body', dayIndex: 1 })
  })

  it('sin slug guardado, lo toma de la rutina de la fuente', () => {
    const src = { ...seed(), workouts: [workout({ routineId: 1, routineDayId: 11 })] }
    const plan = planIdentityMerge(src, seedTarget())
    expect(writes(plan, 'workouts')[0]).toMatchObject({ routineId: 7, routineDayId: 70 })
  })

  it('una rutina del catálogo que el destino no tiene bloquea', () => {
    const src = { ...seed(), workouts: [workout({ routineId: 1, routineDayId: 11, routineSlug: 'full-body', dayIndex: 0 })] }
    const plan = planIdentityMerge(src, {})
    expect(plan.blockers).toEqual(['workouts w1: la rutina del catálogo full-body no existe en el destino'])
  })

  it('una rutina propia entra con días e ítems nuevos, y los entrenos la siguen', () => {
    const src: TableRows = {
      routines: [{ id: 10000, slug: 'mia', title: 'Mía', isCustom: true, basedOnId: 1, uid: 'r-mia', updatedAt: OLD }],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Día', basedOnDayId: 11, uid: 'd-mia', updatedAt: OLD }],
      routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 5, uid: 'i-mia', updatedAt: OLD }],
      workouts: [workout({ routineId: 10000, routineDayId: 10000 })],
      activeProgram: [{ id: 1, routineId: 10000, startDate: '2026-01-01', weekdays: [1], createdAt: OLD }],
    }
    const tgt: TableRows = {
      routines: [{ id: 10000, slug: 'otra', title: 'Mía', isCustom: true, uid: 'r-otra' }],
      routineDays: [{ id: 10003, routineId: 10000, dayIndex: 0, name: 'X', uid: 'd-otra' }],
      routineItems: [{ id: 10001, routineDayId: 10003, exerciseId: 5, uid: 'i-otra' }],
    }
    const plan = planIdentityMerge(src, tgt)
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'routines')).toEqual([{ ...src.routines![0], id: 10001 }])
    expect(writes(plan, 'routineDays')).toEqual([{ ...src.routineDays![0], id: 10004, routineId: 10001 }])
    expect(writes(plan, 'routineItems')).toEqual([{ ...src.routineItems![0], id: 10002, routineDayId: 10004 }])
    expect(writes(plan, 'workouts')[0]).toMatchObject({ routineId: 10001, routineDayId: 10004 })
    expect(writes(plan, 'activeProgram')).toEqual([{ ...src.activeProgram![0], id: 1, routineId: 10001 }])
  })

  it('un entreno que apuntaba a una rutina propia ya borrada queda sin rutina (como hoy)', () => {
    const plan = planIdentityMerge({ workouts: [workout({ routineId: 10005, routineDayId: 10009 })] }, {})
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'workouts')[0]).toMatchObject({ routineId: null, routineDayId: null })
    expect(plan.detached).toBe(1)
  })

  it('un día cuya rutina propia no está en la fuente bloquea', () => {
    const plan = planIdentityMerge({ routineDays: [{ id: 10000, routineId: 10007, dayIndex: 0, name: 'x', uid: 'd' }] }, {})
    expect(plan.blockers).toEqual(['routineDays d: falta routines 10007'])
  })
})

describe('planIdentityMerge — por día, claves naturales y singletons', () => {
  const weight = (over: Row): Row => ({ id: 1, uid: 'bw', localDate: '2026-01-01', weightKg: 80, updatedAt: OLD, ...over })

  it('mismo día con otro uid: gana el más reciente y conserva id y uid del destino', () => {
    const plan = planIdentityMerge(
      { bodyWeight: [weight({ weightKg: 79, updatedAt: NEW })] },
      { bodyWeight: [weight({ id: 5, uid: 'bw-dest', weightKg: 81 })] },
    )
    expect(writes(plan, 'bodyWeight')).toEqual([weight({ id: 5, uid: 'bw-dest', weightKg: 79, updatedAt: NEW })])
  })

  it('logros: el claimKey ya presente no se duplica; uno nuevo entra', () => {
    const plan = planIdentityMerge(
      {
        achievementClaims: [
          { id: 1, claimKey: 'a:1', achievementId: 'a', uid: 'c1' },
          { id: 2, claimKey: 'b:1', achievementId: 'b', uid: 'c2' },
        ],
      },
      { achievementClaims: [{ id: 1, claimKey: 'a:1', achievementId: 'a', uid: 'c9' }] },
    )
    expect(writes(plan, 'achievementClaims')).toEqual([{ id: 2, claimKey: 'b:1', achievementId: 'b', uid: 'c2' }])
  })

  it('perfil: el más reciente gana sin cambiar id, uid ni userId del destino', () => {
    const plan = planIdentityMerge(
      { profile: [{ id: 1, displayName: 'Nuevo', userId: 'u-src', uid: 'p-src', updatedAt: NEW }] },
      { profile: [{ id: 1, displayName: 'Viejo', userId: 'u-dst', uid: 'p-dst', updatedAt: OLD }] },
    )
    expect(writes(plan, 'profile')).toEqual([{ id: 1, displayName: 'Nuevo', userId: 'u-dst', uid: 'p-dst', updatedAt: NEW }])
  })

  it('notas de ejercicio: clave natural exerciseId, gana la más reciente', () => {
    const plan = planIdentityMerge(
      { exerciseNotes: [{ exerciseId: 5, note: 'nueva', updatedAt: NEW }, { exerciseId: 6, note: 'solo fuente', updatedAt: OLD }] },
      { exerciseNotes: [{ exerciseId: 5, note: 'vieja', updatedAt: OLD }] },
    )
    expect(writes(plan, 'exerciseNotes')).toEqual([
      { exerciseId: 5, note: 'nueva', updatedAt: NEW },
      { exerciseId: 6, note: 'solo fuente', updatedAt: OLD },
    ])
  })

  it('meta: solo claves sincronizadas y solo si el destino no las tiene', () => {
    const plan = planIdentityMerge(
      { meta: [{ key: 'settings', value: 'x' }, { key: 'profileName', value: 'Yves' }, { key: 'heightCm', value: '180' }] },
      { meta: [{ key: 'heightCm', value: '175' }] },
    )
    expect(writes(plan, 'meta')).toEqual([{ key: 'profileName', value: 'Yves' }])
  })

  it('el programa activo del destino más reciente se conserva', () => {
    const plan = planIdentityMerge(
      { ...seed(), activeProgram: [{ id: 1, routineId: 1, routineSlug: 'full-body', startDate: 'x', weekdays: [], createdAt: OLD }] },
      { ...seedTarget(), activeProgram: [{ id: 1, routineId: 7, startDate: 'y', weekdays: [], createdAt: NEW }] },
    )
    expect(writes(plan, 'activeProgram')).toEqual([])
  })

  it('comidas: los alimentos propios cambian de id y las comidas los siguen; los del catálogo no', () => {
    const plan = planIdentityMerge(
      {
        foods: [{ id: 1, uid: 'f1', foodKey: 'custom_1', name: 'Mío', updatedAt: OLD }],
        mealEntries: [
          {
            id: 1,
            uid: 'm1',
            localDate: '2026-01-01',
            updatedAt: OLD,
            items: [
              { foodId: 1, foodKey: 'custom_1', grams: 10 },
              { foodId: 1, foodKey: 'arroz', grams: 20 },
            ],
          },
        ],
      },
      { foods: [{ id: 1, uid: 'f-otro', foodKey: 'custom_9', name: 'Otro' }] },
    )
    expect(writes(plan, 'foods')).toEqual([{ id: 2, uid: 'f1', foodKey: 'custom_1', name: 'Mío', updatedAt: OLD }])
    expect((writes(plan, 'mealEntries')[0].items as Row[]).map(({ foodId }) => foodId)).toEqual([2, 1])
  })

  it('un solo plan de periodización activo: gana el más reciente', () => {
    const plan = planIdentityMerge(
      { periodizationPlans: [{ id: 1, uid: 'pp1', isActive: true, updatedAt: OLD }] },
      { periodizationPlans: [{ id: 1, uid: 'pp2', isActive: true, updatedAt: NEW }] },
    )
    expect(writes(plan, 'periodizationPlans')).toEqual([{ id: 2, uid: 'pp1', isActive: false, updatedAt: OLD }])
  })

  it('las plantillas incluidas en la app no se copian', () => {
    const plan = planIdentityMerge({ workoutTemplates: [{ id: 1, uid: 't1', isBuiltIn: true }] }, {})
    expect(plan.writes).toEqual({})
  })

  it('fotos de progreso: se copian una vez (mismo día y misma creación = misma foto)', () => {
    const photo = { id: 1, localDate: '2026-01-01', frontUri: 'f', sideUri: null, backUri: null, createdAt: OLD }
    const plan = planIdentityMerge({ progressPhotos: [photo, { ...photo, id: 2, createdAt: NEW }] }, { progressPhotos: [{ ...photo, id: 3 }] })
    expect(writes(plan, 'progressPhotos')).toEqual([{ ...photo, id: 4, createdAt: NEW }])
  })
})

describe('idempotencia', () => {
  const apply = (target: TableRows, plan: ReturnType<typeof planIdentityMerge>): TableRows => {
    const out: TableRows = { ...target }
    for (const [table, rows] of Object.entries(plan.writes)) {
      const pk = table === 'meta' ? 'key' : table === 'exerciseNotes' ? 'exerciseId' : 'id'
      const byPk = new Map((out[table] ?? []).map((r) => [r[pk], r]))
      for (const r of rows) byPk.set(r[pk], r)
      out[table] = [...byPk.values()]
    }
    return out
  }

  it('fusionar la misma fuente dos veces no cambia nada la segunda vez', () => {
    const src: TableRows = {
      ...seed(),
      routines: [...seed().routines!, { id: 10000, slug: 'mia', isCustom: true, uid: 'r-mia', updatedAt: OLD }],
      workouts: [workout({ routineId: 1, routineDayId: 11 }), workout({ id: 2, uid: 'w2', routineId: 10000 })],
      workoutSets: [set({ workoutId: 1 }), set({ id: 2, uid: 's2', workoutId: 2 })],
      bodyWeight: [{ id: 1, uid: 'bw', localDate: '2026-01-01', weightKg: 80, updatedAt: OLD }],
      achievementClaims: [{ id: 1, claimKey: 'a:1', achievementId: 'a', uid: 'c1' }],
      progressPhotos: [{ id: 1, localDate: '2026-01-01', frontUri: 'f', sideUri: null, backUri: null, createdAt: OLD }],
      meta: [{ key: 'profileName', value: 'Yves' }],
    }
    const once = apply(seedTarget(), planIdentityMerge(src, seedTarget()))
    const second = planIdentityMerge(src, once)
    expect(second.blockers).toEqual([])
    expect(second.writes).toEqual({})
  })
})

describe('seguimiento del doble check (verificador)', () => {
  const weight = (over: Row): Row => ({ id: 1, uid: 'bw', localDate: '2026-01-01', weightKg: 80, updatedAt: NEW, ...over })

  it('un registro por día cuyo uid y fecha apuntan a filas distintas del destino bloquea con un motivo claro', () => {
    const plan = planIdentityMerge(
      { bodyWeight: [weight({ uid: 'A', localDate: '2026-01-02' })] },
      {
        bodyWeight: [
          weight({ id: 1, uid: 'A', localDate: '2026-01-01', updatedAt: OLD }),
          weight({ id: 2, uid: 'B', localDate: '2026-01-02', updatedAt: OLD }),
        ],
      },
    )
    expect(plan.blockers).toEqual(['bodyWeight A: el uid y la fecha 2026-01-02 corresponden a registros distintos'])
  })

  it('con bloqueantes el plan no trae escrituras ni borrados', () => {
    const plan = planIdentityMerge({ workouts: [workout()], workoutSets: [set({ workoutId: 99 })] }, {})
    expect(plan.blockers).toHaveLength(1)
    expect(plan.writes).toEqual({})
    expect(plan.deletes).toEqual({})
  })

  // Editar una rutina regenera sus días e ítems (routineRepo.updateRoutine): la rutina y
  // sus días son una unidad; la versión que gana trae todos sus días.
  const custom = (over: Row = {}): Row => ({ id: 10000, slug: 'mia', title: 'Mía', isCustom: true, uid: 'r-mia', ...over })

  it('rutina más reciente en el destino: los días de la versión vieja no entran y los entrenos usan el día equivalente', () => {
    const src: TableRows = {
      routines: [custom({ updatedAt: OLD })],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Vieja', uid: 'd-gen1' }],
      routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 5, uid: 'i-gen1' }],
      workouts: [workout({ routineId: 10000, routineDayId: 10000 })],
    }
    const tgt: TableRows = {
      routines: [custom({ id: 10003, updatedAt: NEW })],
      routineDays: [{ id: 10010, routineId: 10003, dayIndex: 0, name: 'Nueva', uid: 'd-gen2' }],
      routineItems: [{ id: 10020, routineDayId: 10010, exerciseId: 6, uid: 'i-gen2' }],
    }
    const plan = planIdentityMerge(src, tgt)
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'routines')).toEqual([])
    expect(writes(plan, 'routineDays')).toEqual([])
    expect(writes(plan, 'routineItems')).toEqual([])
    expect(plan.deletes).toEqual({})
    expect(writes(plan, 'workouts')[0]).toMatchObject({ routineId: 10003, routineDayId: 10010 })
  })

  it('rutina más reciente en la fuente: reemplaza la versión del destino con todos sus días e ítems', () => {
    const src: TableRows = {
      routines: [custom({ updatedAt: NEW })],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Nueva', uid: 'd-gen2' }],
      routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 6, uid: 'i-gen2' }],
    }
    const tgt: TableRows = {
      routines: [custom({ id: 10003, updatedAt: OLD })],
      routineDays: [{ id: 10010, routineId: 10003, dayIndex: 0, name: 'Vieja', uid: 'd-gen1' }],
      routineItems: [{ id: 10020, routineDayId: 10010, exerciseId: 5, uid: 'i-gen1' }],
    }
    const plan = planIdentityMerge(src, tgt)
    expect(plan.blockers).toEqual([])
    expect(plan.deletes).toEqual({ routineDays: [10010], routineItems: [10020] })
    expect(writes(plan, 'routines')).toEqual([custom({ id: 10003, updatedAt: NEW })])
    expect(writes(plan, 'routineDays')).toEqual([{ id: 10011, routineId: 10003, dayIndex: 0, name: 'Nueva', uid: 'd-gen2' }])
    expect(writes(plan, 'routineItems')).toEqual([{ id: 10021, routineDayId: 10011, exerciseId: 6, uid: 'i-gen2' }])
  })

  it('rutina más reciente en la fuente: remapea los entrenos del destino al día nuevo', () => {
    const src: TableRows = {
      routines: [custom({ updatedAt: NEW })],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Nueva', uid: 'd-gen2' }],
      routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 6, uid: 'i-gen2' }],
    }
    const tgt: TableRows = {
      routines: [custom({ id: 10003, updatedAt: OLD })],
      routineDays: [{ id: 10010, routineId: 10003, dayIndex: 0, name: 'Vieja', uid: 'd-gen1' }],
      routineItems: [{ id: 10020, routineDayId: 10010, exerciseId: 5, uid: 'i-gen1' }],
      workouts: [workout({ id: 40, uid: 'w-dest', routineId: 10003, routineDayId: 10010 })],
    }
    const plan = planIdentityMerge(src, tgt)
    expect(plan.blockers).toEqual([])
    expect(writes(plan, 'workouts')).toEqual([
      workout({ id: 40, uid: 'w-dest', routineId: 10003, routineDayId: 10011 }),
    ])
  })

  it('rutina más reciente en la fuente sin día equivalente: bloquea el entreno del destino', () => {
    const src: TableRows = {
      routines: [custom({ updatedAt: NEW })],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Nueva', uid: 'd-gen2' }],
    }
    const tgt: TableRows = {
      routines: [custom({ id: 10003, updatedAt: OLD })],
      routineDays: [
        { id: 10010, routineId: 10003, dayIndex: 0, name: 'Vieja', uid: 'd-gen1' },
        { id: 10012, routineId: 10003, dayIndex: 1, name: 'Vieja 2', uid: 'd-gen1b' },
      ],
      workouts: [workout({ id: 40, uid: 'w-dest', routineId: 10003, routineDayId: 10012 })],
    }
    const plan = planIdentityMerge(src, tgt)
    expect(plan.blockers).toEqual(['workouts w-dest: el día 10012 de la rutina reemplazada no tiene equivalente en la fuente'])
  })

  it('dos filas por día de la fuente que reclaman la misma fila del destino bloquean sin escribir', () => {
    const plan = planIdentityMerge(
      {
        bodyWeight: [
          weight({ uid: 'U', localDate: '2026-01-02' }),
          weight({ id: 2, uid: 'V', localDate: '2026-01-01' }),
        ],
      },
      { bodyWeight: [weight({ id: 5, uid: 'U', localDate: '2026-01-01', updatedAt: OLD })] },
    )
    expect(plan.blockers).toEqual(['bodyWeight V: dos filas de la fuente corresponden al mismo registro 5 del destino'])
    expect(plan.writes).toEqual({})
  })
})

