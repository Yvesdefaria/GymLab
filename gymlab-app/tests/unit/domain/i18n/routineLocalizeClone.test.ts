// Propósito: La localización de clones traduce por basedOnId y respeta textos editados por el usuario.
// Cubre: F114.0
import { describe, expect, it } from 'vitest'
import { seedRoutines } from '@/data/seed/routines/routines'
import { seedRoutineDays } from '@/data/seed/routines/days'
import { seedRoutineItems } from '@/data/seed/routines/items'
import { ROUTINES_EN, ROUTINE_DAYS_EN } from '@/i18n/catalog/routinesEn'
import { localizeRoutine, localizeRoutineDay } from '@/i18n/catalog/en'
import { cloneRoutineDraft, routineDraftFrom } from '@/domain/routines'
import type { Routine, RoutineDay } from '@/domain/types'

const source = seedRoutines.find((r) => r.slug === 'ppl-volumen')!
const sourceDays = seedRoutineDays.filter((d) => d.routineId === source.id)
const sourceItems = seedRoutineItems.filter((i) => sourceDays.some((d) => d.id === i.routineDayId))

const clone: Routine = { ...source, id: 10001, slug: 'ppl-volumen-2', isCustom: true, basedOnId: source.id }
const cloneDay = (day: RoutineDay): RoutineDay => ({
  ...day,
  id: day.id + 10000,
  routineId: 10001,
  basedOnDayId: day.id,
})

describe('clon i18n de rutinas', () => {
  it('traduce el título y los días de un clon por su basedOnId', () => {
    const en = ROUTINES_EN[source.slug]
    expect(en).toBeDefined()
    expect(localizeRoutine(clone, 'en').title).toBe(en!.title)
    expect(localizeRoutineDay(cloneDay(sourceDays[0]), 'en').name).toBe(ROUTINE_DAYS_EN[sourceDays[0].id])
  })

  it('respeta el texto editado por el usuario', () => {
    expect(localizeRoutine({ ...clone, title: 'Mi PPL', description: 'Mi descripción' }, 'en').title).toBe('Mi PPL')
    expect(localizeRoutineDay({ ...cloneDay(sourceDays[0]), name: 'Mi día' }, 'en').name).toBe('Mi día')
  })

  it('el clon conserva el origen en el draft y en los días', () => {
    const draft = cloneRoutineDraft(source, sourceDays, sourceItems)
    expect(draft.basedOnId).toBe(source.id)
    expect(draft.days.every((d) => d.basedOnDayId != null)).toBe(true)
  })

  it('routineDraftFrom conserva basedOnDayId al guardar el borrador', () => {
    const payload = routineDraftFrom({
      title: 'Clon',
      objective: 'volumen',
      level: 'intermedio',
      description: '',
      days: [{ name: 'Día 1', basedOnDayId: 3, items: [] }],
    })
    expect(payload.days[0]!.basedOnDayId).toBe(3)
  })
})
