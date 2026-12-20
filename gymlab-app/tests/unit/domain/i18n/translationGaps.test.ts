// Propósito: Nombres de rutina/día automáticos, ejercicios extra, guías y suplementos.
// Cubre: traducir textos crudos y nombres de rutinas/dias al cambiar de idioma
// Fase i18n: nombres de rutina/día automáticos, ejercicios extra, guías y suplementos.
import { describe, expect, it } from 'vitest'
import { localizeRoutine, localizeRoutineDay, localizeExercise } from '@/i18n/catalog'
import { localizeBodyGuide } from '@/i18n/catalog/bodyGuidesEn'
import { SUPPLEMENT_NAME_KEYS } from '@/i18n/catalog/supplements'
import { seedRoutines } from '@/data/seed/routines/routines'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import { cloneRoutineDraft, routineDraftFrom } from '@/domain/routines'
import { buildReportBody } from '@/domain/report'
import type { Routine, RoutineDay } from '@/domain/types'
import { es } from '@/i18n/locales/es'
import { en } from '@/i18n/locales/en'

const source = seedRoutines.find((r) => r.slug === 'ppl-volumen')!

const customRoutine = (overrides: Partial<Routine>): Routine => ({
  id: 20000,
  slug: 'plan-x',
  title: 'Plan X',
  objective: 'volumen',
  level: 'intermedio',
  description: '',
  daysCount: 3,
  isCustom: true,
  ...overrides,
})

describe('nombres de rutina automáticos', () => {
  it('un plan generado se reconstruye en el idioma activo', () => {
    const plan = customRoutine({
      slug: 'plan-volumen-3',
      title: 'Plan Volumen · 3 días',
      titleAuto: 'plan',
    })
    expect(localizeRoutine(plan, 'es').title).toBe('Plan Volumen · 3 días')
    expect(localizeRoutine(plan, 'en').title).toBe('Plan Volume · 3 days')
  })

  it('detecta el título legado canónico de un plan sin flag', () => {
    const legacy = customRoutine({ slug: 'plan-volumen-4', title: 'Plan Volumen · 4 días', daysCount: 4 })
    expect(localizeRoutine(legacy, 'en').title).toBe('Plan Volume · 4 days')
  })

  it('no reescribe un título editado que sólo se parece al automático', () => {
    const edited = customRoutine({ title: 'Plan Volumen casa · 4 días', daysCount: 4 })
    expect(localizeRoutine(edited, 'en').title).toBe('Plan Volumen casa · 4 días')
  })

  it('un clon creado en inglés se vuelve a traducir al español', () => {
    const clone = customRoutine({
      slug: 'ppl-volume-clone',
      title: 'PPL Volume',
      description: '6-day Push/Pull/Legs for hypertrophy.',
      basedOnId: source.id,
      titleAuto: 'source',
    })
    expect(localizeRoutine(clone, 'es').title).toBe(source.title)
    expect(localizeRoutine(clone, 'es').description).toBe(source.description)
    expect(localizeRoutine(clone, 'en').title).toBe('PPL Volume')
  })

  it('un clon con descripción vacía (onboarding) localiza título y descripción', () => {
    const clone = customRoutine({
      slug: 'ppl-volumen-casa',
      title: 'PPL Volume',
      description: '',
      basedOnId: source.id,
      titleAuto: 'source',
    })
    const esClone = localizeRoutine(clone, 'es')
    expect(esClone.title).toBe(source.title)
    expect(esClone.description).toBe(source.description)
  })

  it('una fila mixta (título EN + descripción ES) se localiza en ES', () => {
    const mixed = customRoutine({
      slug: 'ppl-volumen-mixto',
      title: 'PPL Volume',
      description: source.description,
      basedOnId: source.id,
      titleAuto: 'source',
    })
    const esClone = localizeRoutine(mixed, 'es')
    expect(esClone.title).toBe(source.title)
    expect(esClone.description).toBe(source.description)
  })

  it('respeta el título editado por el usuario', () => {
    const edited = customRoutine({ title: 'Mi plan', titleAuto: 'plan' })
    expect(localizeRoutine(edited, 'en').title).toBe('Mi plan')
  })

  it('el día automático "Día N" se traduce por su índice', () => {
    const day: RoutineDay = { id: 30001, routineId: 20001, dayIndex: 2, name: 'Día 3', nameAuto: 'day' }
    expect(localizeRoutineDay(day, 'en').name).toBe('Day 3')
    expect(localizeRoutineDay(day, 'es').name).toBe('Día 3')
  })

  it('el día automático legado sin flag también se traduce', () => {
    const day: RoutineDay = { id: 30002, routineId: 20001, dayIndex: 0, name: 'Día 1' }
    expect(localizeRoutineDay(day, 'en').name).toBe('Day 1')
  })

  it('no renumera un día editado con un nombre que parece automático', () => {
    const day: RoutineDay = { id: 30003, routineId: 20001, dayIndex: 1, name: 'Día 4' }
    expect(localizeRoutineDay(day, 'en').name).toBe('Día 4')
  })

  it('cloneRoutineDraft marca el título y los días como de origen', () => {
    const draft = cloneRoutineDraft(source, [], [])
    expect(draft.titleAuto).toBe('source')
    expect(draft.days).toEqual([])
  })

  it('routineDraftFrom conserva los flags automáticos', () => {
    const payload = routineDraftFrom({
      title: 'Plan Volumen · 3 días',
      objective: 'volumen',
      level: 'intermedio',
      description: '',
      titleAuto: 'plan',
      days: [{ name: 'Día 1', nameAuto: 'day', items: [] }],
    })
    expect(payload.titleAuto).toBe('plan')
    expect(payload.days[0]!.nameAuto).toBe('day')
  })
})

describe('catálogo de ejercicios extra', () => {
  const slugs = [
    'cable-hip-adduction',
    'rowing-stationary',
    'thigh-abductor',
    'butt-ups',
    'lower-back-curl',
    'step-up-with-knee-raise',
  ]

  it('los ejercicios con instrucción propia ya tienen versión EN', () => {
    for (const slug of slugs) {
      const ex = seedExercisesExtra.find((e) => e.slug === slug)
      expect(ex, slug).toBeDefined()
      const localized = localizeExercise(ex!, 'en')
      expect(localized.instructions, slug).not.toBe(ex!.instructions)
    }
  })
})

describe('guías de medición corporales', () => {
  it('las guías de cinta y pliegues tienen EN', () => {
    const zone = localizeBodyGuide('zone', 'cuello', 'en')
    const fold = localizeBodyGuide('fold', 'triceps', 'en')
    expect(zone?.toLowerCase()).toContain('adam')
    expect(fold?.toLowerCase()).toContain('vertical fold')
  })

  it('en español no hay overlay (se usa la guía del seed)', () => {
    expect(localizeBodyGuide('zone', 'cuello', 'es')).toBeUndefined()
  })
})

describe('cuerpo del reporte de error', () => {
  it('usa las etiquetas del idioma activo', () => {
    const body = buildReportBody('error', 'Se cierra', 'a@b.c', {
      type: 'Report type',
      description: 'Description',
      contact: 'Contact',
    })
    expect(body).toContain('Report type:')
    expect(body).toContain('Description:')
    expect(body).toContain('Contact: a@b.c')
  })
})

describe('nombres por defecto de suplementos', () => {
  it('cada nombre del seed tiene clave y traducción EN', () => {
    const resolve = (key: string) =>
      key.split('.').reduce<unknown>((acc, part) => (acc as Record<string, unknown> | undefined)?.[part], en)
    for (const supplement of SUPPLEMENT_SEED) {
      const key = SUPPLEMENT_NAME_KEYS[supplement.name]
      expect(key, supplement.name).toBeTruthy()
      expect(resolve(key!), key).toBeTruthy()
    }
  })
})

describe('claves nuevas de locales', () => {
  it('existen en ES y EN', () => {
    expect(es.supplement.names.creatine).toBeTruthy()
    expect(en.supplement.names.creatine).toBeTruthy()
    expect(es.layout.confirm.closeDetail).toBeTruthy()
    expect(en.layout.confirm.closeDetail).toBeTruthy()
    expect(es.planner.dayNumber).toBeTruthy()
    expect(en.planner.dayNumber).toBeTruthy()
    expect(es.stats.compAriaDetalle).toBeTruthy()
    expect(en.stats.compAriaDetalle).toBeTruthy()
  })
})
