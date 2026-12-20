// Propósito: routineResolution calcula equipamiento requerido, busca rutinas y genera planes.
// Cubre: F66/F67
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SESSION_DURATION_MIN,
  findPredefinedRoutine,
  generateRoutinePlan,
  hasPlannedDays,
  planRoutine,
  requiredEquipmentByRoutine,
  requiredEquipmentOf,
} from '@/domain/routineResolution'
import type { PlannedDay, RoutinePlan } from '@/domain/routineResolution'
import { estimateWorkoutMinutes } from '@/domain/calendar'
import type { Equipment, Exercise, Level, Objective, Routine, RoutineDay, RoutineItem } from '@/domain/types'
import { seedRoutines, seedRoutineDays, seedRoutineItems } from '@/data/seed/routines'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'

const ex = (id: number, equipment: Exercise['equipment']): Exercise =>
  ({ id, slug: `ex-${id}`, name: `E${id}`, muscleGroup: 'pecho', equipment, instructions: '' })

// El generador filtra por grupo muscular, asi que los tests necesitan ejercicios de pierna,
// espalda, etc. y no solo de pecho como el helper `ex`.
const exG = (id: number, muscleGroup: Exercise['muscleGroup'], equipment: Exercise['equipment']): Exercise =>
  ({ id, slug: `ex-${id}`, name: `E${id}`, muscleGroup, equipment, instructions: '' })

const routine = (id: number, objective: Routine['objective'], level: Routine['level'], daysCount: number): Routine =>
  ({ id, slug: `r-${id}`, title: `R${id}`, objective, level, description: '', daysCount })

const day = (id: number, routineId: number): RoutineDay =>
  ({ id, routineId, dayIndex: 0, name: 'Día 1' })

const item = (id: number, routineDayId: number, exerciseId: number): RoutineItem =>
  ({ id, routineDayId, exerciseId, targetSets: 3, targetReps: 10, restSec: 90, order: 1 })

describe('requiredEquipmentOf', () => {
  it('une el equipamiento de todos los ejercicios de la rutina', () => {
    const days = [day(100, 1)]
    const items = [item(1, 100, 10), item(2, 100, 11)]
    const byId = new Map([[10, ex(10, ['barra', 'banco'])], [11, ex(11, ['mancuernas'])]])
    expect(requiredEquipmentOf(1, days, items, byId).sort()).toEqual(['banco', 'barra', 'mancuernas'])
  })

  it('ignora los días de OTRAS rutinas', () => {
    const days = [day(100, 1), day(200, 2)]
    const items = [item(1, 100, 10), item(2, 200, 11)]
    const byId = new Map([[10, ex(10, ['barra'])], [11, ex(11, ['kettlebell'])]])
    expect(requiredEquipmentOf(1, days, items, byId)).toEqual(['barra'])
  })

  it('una rutina sin items no exige nada', () => {
    expect(requiredEquipmentOf(1, [day(100, 1)], [], new Map())).toEqual([])
  })
})

describe('requiredEquipmentByRoutine', () => {
  it('acumula el equipamiento de TODAS las rutinas en una sola pasada', () => {
    const days = [day(100, 1), day(200, 2)]
    const items = [item(1, 100, 10), item(2, 100, 11), item(3, 200, 12)]
    const byId = new Map([
      [10, ex(10, ['barra', 'banco'])],
      [11, ex(11, ['barra', 'mancuernas'])],
      [12, ex(12, ['kettlebell'])],
    ])
    const map = requiredEquipmentByRoutine(days, items, byId)
    expect(map.get(1)?.sort()).toEqual(['banco', 'barra', 'mancuernas'])
    expect(map.get(2)).toEqual(['kettlebell'])
  })

  it('coincide con requiredEquipmentOf rutina por rutina', () => {
    const days = [day(100, 1), day(200, 2), day(300, 3)]
    const items = [item(1, 100, 10), item(2, 200, 11), item(3, 300, 12), item(4, 100, 11)]
    const byId = new Map([
      [10, ex(10, ['barra'])],
      [11, ex(11, ['mancuernas', 'banco'])],
      [12, ex(12, [])],
    ])
    const map = requiredEquipmentByRoutine(days, items, byId)
    for (const routineId of [1, 2, 3]) {
      expect(map.get(routineId) ?? []).toEqual(requiredEquipmentOf(routineId, days, items, byId))
    }
  })

  it('ignora ítems de días desconocidos y ejercicios ausentes del catálogo', () => {
    const days = [day(100, 1)]
    const items = [item(1, 999, 10), item(2, 100, 404)]
    const map = requiredEquipmentByRoutine([...days], items, new Map([[10, ex(10, ['barra'])]]))
    // Sin equipamiento acumulado no hay entrada: el consumidor usa `?? []` (mismo contrato que requiredEquipmentOf).
    expect(map.size).toBe(0)
    expect(requiredEquipmentOf(1, days, items, new Map([[10, ex(10, ['barra'])]]))).toEqual([])
  })

  it('una rutina con días pero sin ítems no aparece en el mapa', () => {
    expect(requiredEquipmentByRoutine([day(100, 1)], [], new Map()).size).toBe(0)
  })
})

describe('findPredefinedRoutine', () => {
  const routines = [routine(1, 'volumen', 'intermedio', 4), routine(2, 'volumen', 'avanzado', 4)]
  const req = new Map<number, Equipment[]>([[1, ['barra']], [2, ['barra']]])

  it('matchea objetivo, nivel y equipamiento exactos', () => {
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'intermedio', daysPerWeek: 4, equipment: ['barra'] },
      routines, req,
    )
    expect(r?.id).toBe(1)
  })

  it('NO matchea si falta parte del equipamiento (subconjunto)', () => {
    const reqBanca = new Map<number, Equipment[]>([[1, ['barra', 'banco']]])
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'intermedio', daysPerWeek: 4, equipment: ['barra'] },
      routines, reqBanca,
    )
    expect(r).toBeUndefined()
  })

  it('NO relaja el nivel', () => {
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'principiante', daysPerWeek: 4, equipment: ['barra'] },
      routines, req,
    )
    expect(r).toBeUndefined()
  })

  it('relaja los días: sin 5, ofrece la más cercana', () => {
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'intermedio', daysPerWeek: 5, equipment: ['barra'] },
      routines, req,
    )
    expect(r?.id).toBe(1)
  })

  it('equipamiento vacío significa sin filtro', () => {
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'avanzado', daysPerWeek: 4, equipment: [] },
      routines, req,
    )
    expect(r?.id).toBe(2)
  })

  it('ignora las rutinas custom', () => {
    const conCustom = [...routines, { ...routine(9, 'volumen', 'intermedio', 4), isCustom: true }]
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'intermedio', daysPerWeek: 4, equipment: ['barra'] },
      conCustom, req,
    )
    expect(r?.id).toBe(1)
  })

  it('una rutina que solo pide peso corporal calza sin declararlo (F116)', () => {
    const reqPeso = new Map<number, Equipment[]>([[1, ['peso corporal']]])
    const r = findPredefinedRoutine(
      { objective: 'volumen', level: 'intermedio', daysPerWeek: 4, equipment: ['barra'] },
      routines, reqPeso,
    )
    expect(r?.id).toBe(1)
  })
})

describe('cobertura del catálogo curado (se mide, no se asume)', () => {
  const byId = new Map([...seedExercises, ...seedExercisesExtra].map((e) => [e.id, e]))
  const reqByRoutine = new Map(
    seedRoutines.map((r) => [r.id, requiredEquipmentOf(r.id, seedRoutineDays, seedRoutineItems, byId)]),
  )
  const OBJETIVOS = ['fuerza', 'volumen', 'resistencia', 'definicion', 'general'] as const
  const NIVELES = ['principiante', 'intermedio', 'avanzado'] as const

  it('el seed curado cubre 30 de 75 combos con dias EXACTOS', () => {
    let covered = 0
    for (const objective of OBJETIVOS) {
      for (const level of NIVELES) {
        for (let daysPerWeek = 2; daysPerWeek <= 6; daysPerWeek++) {
          const exact = seedRoutines.some(
            (r) => !r.isCustom && r.objective === objective && r.level === level && r.daysCount === daysPerWeek,
          )
          if (exact) covered++
        }
      }
    }
    // Cobertura CURADA del seed (spec, "Cobertura medida sobre el seed real"): cuantos de los
    // 75 combos (objetivo x nivel x dias 2-6) tienen una rutina predefinida con dias EXACTOS.
    // Es una propiedad del catalogo, NO del matcher: por eso se mide sobre seedRoutines y no
    // llamando a findPredefinedRoutine (ese relaja dias y daria 70, que es otra cantidad).
    // Si BAJA, el catalogo empeoro; si SUBE, se agrego una rutina que cubre un combo nuevo.
    // Actualizalo a mano y anotalo en la spec.
    expect(covered).toBe(30)
  })

  it('el matcher, relajando solo dias, cubre 70 de 75', () => {
    let covered = 0
    for (const objective of OBJETIVOS) {
      for (const level of NIVELES) {
        for (let daysPerWeek = 2; daysPerWeek <= 6; daysPerWeek++) {
          const hit = findPredefinedRoutine({ objective, level, daysPerWeek, equipment: [] }, seedRoutines, reqByRoutine)
          if (hit) covered++
        }
      }
    }
    // Dias es lo UNICO que se relaja ("dias exactos primero y, si no hay, la mas cercana"):
    // por eso el matcher cubre mas que el seed curado. Un (objetivo, nivel) con rutina cubre
    // sus 5 valores de dias. Los 5 combos que faltan son de (general, avanzado), que no tiene
    // ninguna rutina. Si BAJA, alguien endurecio el matcher; si SUBE, se agrego una rutina.
    expect(covered).toBe(70)
  })
})

describe('generateRoutinePlan', () => {
  // Catalogo sintetico: 2 ejercicios de barra por cada uno de los 8 grupos que usan los splits.
  const full = ['pecho', 'espalda', 'pierna', 'hombro', 'biceps', 'triceps', 'gluteo', 'abdomen'].flatMap((g, i) => [
    exG(i * 10 + 1, g as Exercise['muscleGroup'], ['barra']),
    exG(i * 10 + 2, g as Exercise['muscleGroup'], ['barra']),
  ])

  it('es determinista: misma entrada, misma salida', () => {
    const req = { level: 'intermedio', objective: 'volumen', daysPerWeek: 4, equipment: ['barra'] } as const
    expect(generateRoutinePlan(req, full)).toEqual(generateRoutinePlan(req, full))
  })

  it('produce exerciseId reales del catalogo', () => {
    const plan = generateRoutinePlan(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 4, equipment: ['barra'] },
      full,
    )
    const ids = new Set(full.map((e) => e.id))
    for (const day of plan.days) for (const item of day.items) expect(ids.has(item.exerciseId)).toBe(true)
  })

  it('nunca elige ejercicios de cardio, estiramiento o movilidad', () => {
    const conCardio = [...full, { ...exG(999, 'pierna', ['peso corporal']), category: 'cardio' as const }]
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'general', daysPerWeek: 3, equipment: [] },
      conCardio,
    )
    for (const day of plan.days) for (const item of day.items) expect(item.exerciseId).not.toBe(999)
  })

  it('reporta los grupos que no pudo cubrir y cae los dias vacios', () => {
    const soloMancuernas = [exG(1, 'pecho', ['mancuernas'])]
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 4, equipment: ['mancuernas'] },
      soloMancuernas,
    )
    expect(plan.coverage.omittedGroups.length).toBeGreaterThan(0)
    for (const day of plan.days) expect(day.items.length).toBeGreaterThan(0)
  })

  it('equipamiento vacio usa todo el catalogo', () => {
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 3, equipment: [] },
      full,
    )
    expect(plan.days.length).toBeGreaterThan(0)
  })

  it('con varios equipos declarados sigue eligiendo: requerido ⊆ disponible', () => {
    // Regresión: el generador exigía que el ejercicio usara TODO lo declarado, así que
    // declarar barra + mancuernas vaciaba el plan (0 días, 7 grupos omitidos).
    // `full` son todos ['barra'], y con barra alcanza: siguen siendo elegibles.
    const plan = generateRoutinePlan(
      { level: 'avanzado', objective: 'general', daysPerWeek: 4, equipment: ['barra', 'mancuernas'] },
      full,
    )
    expect(plan.coverage.omittedGroups).toEqual([])
    expect(plan.days.length).toBeGreaterThan(0)
  })

  it('omite el grupo cuyo único ejercicio exige equipo que no tenés', () => {
    // Spec: con barra y sin banco, un press de banca (['barra', 'banco']) NO es disponible.
    const otros = ['espalda', 'pierna', 'hombro', 'biceps', 'triceps', 'gluteo', 'abdomen'] as const
    const catalogo = [
      exG(1, 'pecho', ['barra', 'banco']),
      ...otros.flatMap((g, i) => [
        exG(100 + i * 10 + 1, g, ['barra']),
        exG(100 + i * 10 + 2, g, ['barra']),
      ]),
    ]
    const plan = generateRoutinePlan(
      { level: 'avanzado', objective: 'general', daysPerWeek: 4, equipment: ['barra'] },
      catalogo,
    )
    expect(plan.coverage.omittedGroups).toContain('pecho')
    expect(plan.days.length).toBeGreaterThan(0)
  })

  it('no omite un grupo cuyos únicos ejercicios son de peso corporal (F116)', () => {
    const barra = ['pecho', 'espalda', 'pierna', 'hombro', 'biceps', 'triceps', 'abdomen'] as const
    const catalogo = [
      ...barra.flatMap((g, i) => [exG(100 + i * 10 + 1, g, ['barra']), exG(100 + i * 10 + 2, g, ['barra'])]),
      exG(900, 'gluteo', ['peso corporal']),
    ]
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 2, equipment: ['barra'] },
      catalogo,
    )
    expect(plan.coverage.omittedGroups).not.toContain('gluteo')
  })

  it('no explota ni propaga NaN si el nivel o el objetivo llegan fuera del tipo', () => {
    // `level` y `objective` viajan desde datos persistidos (Dexie, localStorage), asi que el
    // tipo no es garantia en runtime. Sin guarda: TypeError por el nivel, NaN por el objetivo.
    const plan = generateRoutinePlan(
      {
        level: 'inventado' as unknown as Level,
        objective: 'inventado' as unknown as Objective,
        daysPerWeek: 4,
        equipment: ['barra'],
      },
      full,
    )
    expect(plan.days.length).toBeGreaterThan(0)
    for (const day of plan.days) {
      for (const item of day.items) {
        expect(Number.isFinite(item.targetSets)).toBe(true)
        expect(Number.isFinite(item.targetReps)).toBe(true)
        expect(Number.isFinite(item.restSec)).toBe(true)
      }
    }
  })

  it('3 dias por semana genera 3 dias, no uno', () => {
    // Regresión: la tabla tenia UN solo dia con tres grupos, asi que pedir 3 devolvia un plan
    // de 1 dia. Ahora es empuje / tiron / inferior y los ocho grupos entran.
    const plan = generateRoutinePlan(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 3, equipment: [] },
      full,
    )
    expect(plan.daysPerWeek).toBe(3)
    expect(plan.days.length).toBe(3)
    expect(plan.coverage.omittedGroups).toEqual([])
  })
})

describe('splits y dedupe cross-day (pulido F66/F67)', () => {
  // Catálogo con slugs reales (COMMON_EXERCISE_SLUGS / seed): `rankCandidates` ordena por ese
  // vocabulario, así que estos tests ejercitan el mismo ranking que producción.
  const withSlugs = (group: Exercise['muscleGroup'], slugs: readonly string[], firstId: number): Exercise[] =>
    slugs.map((slug, index) => ({ id: firstId + index, slug, name: slug, muscleGroup: group, equipment: [], instructions: '' }))

  // ≥2 por grupo de los splits y 6 de pierna: el split de 5 días la repite (día 3 y día 5)
  // y el dedupe debe sacar un ejercicio distinto en cada ocurrencia.
  const FULL_CATALOG: Exercise[] = [
    ...withSlugs('pecho', ['press-de-pecho-con-barra', 'press-inclinado-mancuernas', 'aperturas-con-mancuernas'], 1),
    ...withSlugs('espalda', ['dominadas', 'jalon-al-pecho', 'remo-con-barra'], 11),
    ...withSlugs('hombro', ['press-militar', 'press-mancuernas-hombro', 'elevaciones-laterales'], 21),
    ...withSlugs('biceps', ['curl-con-barra', 'curl-con-mancuernas', 'curl-en-polea'], 31),
    ...withSlugs('triceps', ['extension-triceps-polea', 'press-frances', 'fondos-en-banco'], 41),
    ...withSlugs(
      'pierna',
      ['sentadilla-con-barra', 'sentadilla-goblet', 'sentadilla-bulgara', 'prensa-de-piernas', 'extension-de-piernas', 'curl-femoral'],
      51,
    ),
    ...withSlugs('gluteo', ['hip-thrust', 'peso-muerto-sumo'], 61),
    ...withSlugs('abdomen', ['plancha', 'hanging-leg-raise'], 71),
    ...withSlugs('trapecios', ['encogimientos-con-mancuernas', 'remo-al-menton'], 81),
  ]
  const EX_BY_ID = new Map(FULL_CATALOG.map((exercise) => [exercise.id, exercise]))

  it('2 días genera superior/inferior sin grupos compartidos', () => {
    const plan = generateRoutinePlan({ level: 'principiante', objective: 'volumen', daysPerWeek: 2, equipment: [] }, FULL_CATALOG)
    expect(plan.daysPerWeek).toBe(2)
    expect(plan.days).toHaveLength(2)
    const groups = plan.days.map((d) => new Set(d.items.map((i) => EX_BY_ID.get(i.exerciseId)!.muscleGroup)))
    expect([...groups[0]].some((g) => groups[1].has(g))).toBe(false)
  })

  it('daysPerWeek 1 se clampa a 2 (ya no a 3)', () => {
    const plan = generateRoutinePlan({ level: 'principiante', objective: 'volumen', daysPerWeek: 1, equipment: [] }, FULL_CATALOG)
    expect(plan.daysPerWeek).toBe(2)
  })

  it('con 2–6 días ningún grupo aparece en días consecutivos', () => {
    for (let days = 2; days <= 6; days += 1) {
      const plan = generateRoutinePlan({ level: 'intermedio', objective: 'general', daysPerWeek: days, equipment: [] }, FULL_CATALOG)
      const sets = plan.days.map((d) => new Set(d.items.map((i) => EX_BY_ID.get(i.exerciseId)!.muscleGroup)))
      for (let i = 0; i + 1 < sets.length; i += 1) {
        expect([...sets[i]].filter((g) => sets[i + 1].has(g))).toEqual([])
      }
    }
  })

  it('un grupo repetido en el split usa ejercicios distintos en cada día', () => {
    // 5 días: pierna aparece en el día 3 (solo pierna) y el día 5 (pierna+glúteo)
    const plan = generateRoutinePlan({ level: 'principiante', objective: 'volumen', daysPerWeek: 5, equipment: [] }, FULL_CATALOG)
    const piernaDays = plan.days.filter((d) => d.items.some((i) => EX_BY_ID.get(i.exerciseId)!.muscleGroup === 'pierna'))
    expect(piernaDays.length).toBe(2)
    const first = new Set(piernaDays[0].items.filter((i) => EX_BY_ID.get(i.exerciseId)!.muscleGroup === 'pierna').map((i) => i.exerciseId))
    const second = new Set(piernaDays[1].items.filter((i) => EX_BY_ID.get(i.exerciseId)!.muscleGroup === 'pierna').map((i) => i.exerciseId))
    expect([...first].some((id) => second.has(id))).toBe(false)
  })
})

describe('planRoutine + fit: dedupe cross-day con el catálogo real (review de fase)', () => {
  // El fit por duración expande DESPUÉS de que el generador repartió el ranking entre las
  // ocurrencias de un grupo; si la expansión solo excluye los ids del propio día, reintroduce
  // los ejercicios de la otra ocurrencia. Este pipeline (`planRoutine`, no `generateRoutinePlan`
  // directo) es el que usan el planificador y el onboarding.
  const REAL_CATALOG = [...seedExercises, ...seedExercisesExtra]

  it('5 y 6 días × equipamiento vacío/barra/mancuernas no repiten exerciseId entre días', () => {
    const equipos: Equipment[][] = [[], ['barra'], ['mancuernas']]
    for (const daysPerWeek of [5, 6]) {
      for (const equipment of equipos) {
        for (const sessionDurationMin of [30, 45, 60]) {
          const plan = planRoutine(
            { level: 'principiante', objective: 'volumen', daysPerWeek, equipment, sessionDurationMin },
            [],
            REAL_CATALOG,
            new Map(),
            [],
            [],
          )
          const byDay = plan.days.map((d) => new Set(d.items.map((i) => i.exerciseId)))
          const label = `d${daysPerWeek} · eq=${JSON.stringify(equipment)} · ${sessionDurationMin} min`
          for (let a = 0; a < byDay.length; a += 1) {
            for (let b = a + 1; b < byDay.length; b += 1) {
              const shared = [...byDay[a]].filter((id) => byDay[b].has(id))
              expect(shared, `${label} · días ${a + 1} y ${b + 1}`).toEqual([])
            }
          }
        }
      }
    }
  })
})

describe('planRoutine', () => {
  it('usa la predefinida cuando calza y no genera', () => {
    const routines = [routine(1, 'volumen', 'intermedio', 4)]
    const req = new Map([[1, ['barra'] as Equipment[]]])
    const plan = planRoutine(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 4, equipment: ['barra'] },
      routines,
      [],
      req,
      [],
      [],
    )
    expect(plan.source).toBe('predefined')
    expect(plan.basedOnId).toBe(1)
  })

  it('cae al generador cuando ninguna calza, y no deja basedOnId', () => {
    const plan = planRoutine(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 4, equipment: ['barra'] },
      [],
      [],
      new Map(),
      [],
      [],
    )
    expect(plan.source).toBe('generated')
    expect(plan.basedOnId).toBeUndefined()
  })

  it('convierte la predefinida: orden por dayIndex y order, y reporta el dia que cae', () => {
    const routines = [routine(1, 'volumen', 'intermedio', 4)]
    const req = new Map([[1, ['barra'] as Equipment[]]])
    const days: RoutineDay[] = [
      { id: 200, routineId: 1, dayIndex: 1, name: 'Día B' },
      { id: 100, routineId: 1, dayIndex: 0, name: 'Día A' },
      { id: 300, routineId: 1, dayIndex: 2, name: 'Día C' },
    ]
    const items: RoutineItem[] = [
      { id: 1, routineDayId: 100, exerciseId: 11, targetSets: 4, targetReps: 8, restSec: 120, order: 2 },
      { id: 2, routineDayId: 100, exerciseId: 10, targetSets: 3, targetReps: 10, restSec: 90, order: 1 },
      { id: 3, routineDayId: 200, exerciseId: 12, targetSets: 3, targetReps: 10, restSec: 90, order: 1 },
      // El día 300 no tiene ítems: cae del plan, pero la cobertura tiene que decirlo.
    ]
    const plan = planRoutine(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 5, equipment: ['barra'] },
      routines,
      [],
      req,
      days,
      items,
    )
    expect(plan.source).toBe('predefined')
    expect(plan.days.map((d) => d.name)).toEqual(['Día A', 'Día B'])
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2])
    expect(plan.days[0].items.map((i) => i.exerciseId)).toEqual([10, 11])
    expect(plan.days[0].items[0]).toEqual({ exerciseId: 10, targetSets: 3, targetReps: 10, restSec: 90 })
    expect(plan.coverage).toEqual({ omittedGroups: [], droppedDays: [3] })
  })

  it('usa predefinedDayName inyectado para los días de la predefinida', () => {
    const routines = [routine(1, 'volumen', 'intermedio', 4)]
    const req = new Map([[1, ['barra'] as Equipment[]]])
    const days: RoutineDay[] = [{ id: 100, routineId: 1, dayIndex: 0, name: 'Día A' }]
    const items: RoutineItem[] = [
      { id: 1, routineDayId: 100, exerciseId: 10, targetSets: 3, targetReps: 10, restSec: 90, order: 1 },
    ]
    const plan = planRoutine(
      {
        level: 'intermedio',
        objective: 'volumen',
        daysPerWeek: 4,
        equipment: ['barra'],
        naming: {
          dayName: (n) => `Day ${n}`,
          title: (o, d) => `${o} ${d}`,
          predefinedDayName: (day) => `EN ${day.id}`,
        },
      },
      routines,
      [],
      req,
      days,
      items,
    )
    expect(plan.days[0].name).toBe('EN 100')
  })

  it('una predefinida sin dias vacios no inventa caidas', () => {
    const routines = [routine(1, 'volumen', 'intermedio', 4)]
    const req = new Map([[1, ['barra'] as Equipment[]]])
    const days: RoutineDay[] = [{ id: 100, routineId: 1, dayIndex: 0, name: 'Día A' }]
    const items: RoutineItem[] = [
      { id: 1, routineDayId: 100, exerciseId: 10, targetSets: 3, targetReps: 10, restSec: 90, order: 1 },
    ]
    const plan = planRoutine(
      { level: 'intermedio', objective: 'volumen', daysPerWeek: 4, equipment: ['barra'] },
      routines,
      [],
      req,
      days,
      items,
    )
    expect(plan.coverage).toEqual({ omittedGroups: [], droppedDays: [] })
  })
})

describe('duración y nombres (pulido F66/F67)', () => {
  // Catálogo sintético: cubre los grupos del split de 3 días y da muscleGroup a los ítems pesados.
  const CATALOG: Exercise[] = [
    exG(11, 'pecho', ['barra']), exG(12, 'pecho', ['barra']), exG(13, 'pecho', ['barra']),
    exG(14, 'hombro', ['mancuernas']), exG(15, 'triceps', ['mancuernas']),
    exG(16, 'espalda', ['barra']), exG(17, 'biceps', ['mancuernas']),
    exG(18, 'pierna', ['barra']), exG(19, 'gluteo', ['barra']), exG(20, 'abdomen', []),
  ]

  // Predefinida de 1 día con 3 ítems pesados: 4×(45+180)s ≈ 19 min cada uno → ≈57 min.
  const HEAVY_ITEMS: RoutineItem[] = [
    { id: 1, routineDayId: 900, exerciseId: 11, targetSets: 4, targetReps: 8, restSec: 180, order: 1 },
    { id: 2, routineDayId: 900, exerciseId: 12, targetSets: 4, targetReps: 8, restSec: 180, order: 2 },
    { id: 3, routineDayId: 900, exerciseId: 13, targetSets: 4, targetReps: 8, restSec: 180, order: 3 },
  ]
  const HEAVY_DAYS: RoutineDay[] = [{ id: 900, routineId: 99, dayIndex: 0, name: 'Día pesado' }]
  const HEAVY_ROUTINE = routine(99, 'volumen', 'principiante', 1)

  const PLANNED_DAY: PlannedDay = { dayNumber: 1, name: 'Día 1', items: [], estimatedMinutes: 0 }
  const BASE_PLAN: RoutinePlan = {
    source: 'generated',
    title: 'Plan test',
    objective: 'volumen',
    level: 'principiante',
    daysPerWeek: 1,
    days: [PLANNED_DAY],
    coverage: { omittedGroups: [], droppedDays: [] },
  }

  it('generateRoutinePlan rellena estimatedMinutes por día con el estimador compartido', () => {
    const plan = generateRoutinePlan({ level: 'principiante', objective: 'volumen', daysPerWeek: 3, equipment: [] }, CATALOG)
    for (const day of plan.days) expect(day.estimatedMinutes).toBe(estimateWorkoutMinutes(day.items))
    expect(plan.days.every((d) => d.estimatedMinutes > 0)).toBe(true)
  })

  it('usa el naming inyectado para el título y los nombres de día generados', () => {
    const naming = { dayName: (n: number) => `Day ${n}`, title: (o: string, d: number) => `${o} plan (${d}d)` }
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 3, equipment: [], naming },
      CATALOG,
    )
    expect(plan.title).toBe('volumen plan (3d)')
    expect(plan.days[0].name).toBe('Day 1')
  })

  it('sin naming mantiene el comportamiento actual (retrocompatible)', () => {
    const plan = generateRoutinePlan({ level: 'principiante', objective: 'volumen', daysPerWeek: 3, equipment: [] }, CATALOG)
    expect(plan.days[0].name).toBe('Día 1')
    expect(plan.title).toBe('Plan volumen · 3 días')
  })

  it('planRoutine aplica el ajuste por duración también a una predefinida', () => {
    const result = planRoutine(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 1, equipment: [], sessionDurationMin: 30 },
      [HEAVY_ROUTINE],
      CATALOG,
      new Map([[HEAVY_ROUTINE.id, []]]),
      HEAVY_DAYS,
      HEAVY_ITEMS,
    )
    expect(result.source).toBe('predefined')
    expect(result.days[0].items.length).toBeLessThan(HEAVY_ITEMS.length)
    expect(result.days[0].estimatedMinutes).toBeLessThanOrEqual(30 + 5)
  })

  it('una duración persistida inválida (0, negativa o NaN) cae al default, no recorta al mínimo', () => {
    // `sessionDurationMin` viaja desde el blob de onboarding: puede llegar 0/negativo/NaN
    // pese al tipo. Sin guarda, el fit recortaría el plan hasta el mínimo permitido.
    for (const invalid of [0, -30, Number.NaN]) {
      const result = planRoutine(
        { level: 'principiante', objective: 'volumen', daysPerWeek: 1, equipment: [], sessionDurationMin: invalid },
        [HEAVY_ROUTINE],
        CATALOG,
        new Map([[HEAVY_ROUTINE.id, []]]),
        HEAVY_DAYS,
        HEAVY_ITEMS,
      )
      // 57 min ≈ target default 60 (±5): el día no se toca.
      expect(result.days[0].items).toHaveLength(HEAVY_ITEMS.length)
      expect(result.days[0].estimatedMinutes).toBeLessThanOrEqual(65)
    }
  })

  it('hasPlannedDays distingue plan nulo / sin días / con días', () => {
    expect(hasPlannedDays(null)).toBe(false)
    expect(hasPlannedDays({ ...BASE_PLAN, days: [] })).toBe(false)
    expect(hasPlannedDays({ ...BASE_PLAN, days: [PLANNED_DAY] })).toBe(true)
  })

  it('DEFAULT_SESSION_DURATION_MIN es 60', () => expect(DEFAULT_SESSION_DURATION_MIN).toBe(60))
})
