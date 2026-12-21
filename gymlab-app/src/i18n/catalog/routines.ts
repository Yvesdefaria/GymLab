// Overlay EN de rutinas y días del seed (títulos, descripciones y nombres de día).
import type { AppLanguage } from '@/contracts/language'
import type { Routine, RoutineDay } from '@/domain/types'
import { OBJECTIVE_LABELS_EN, OBJECTIVE_LABELS_ES } from '@/domain/catalog'
import { ROUTINES_EN, ROUTINE_DAYS_EN, SEED_ROUTINE_BY_ID, SEED_DAY_BY_ID } from './routinesEn'

const planTitleFor = (objective: Routine['objective'], days: number, lang: AppLanguage): string =>
  lang === 'en'
    ? `Plan ${OBJECTIVE_LABELS_EN[objective]} · ${days} days`
    : `Plan ${OBJECTIVE_LABELS_ES[objective]} · ${days} días`

// Texto de la rutina seed de origen en el idioma pedido.
const seedRoutineText = (
  source: Routine | undefined,
  lang: AppLanguage
): { title: string; description: string } | undefined => {
  if (!source) return undefined
  if (lang === 'es') return { title: source.title, description: source.description }
  const en = ROUTINES_EN[source.slug]
  return en ? { title: en.title, description: en.description } : undefined
}

// Título de plan automático: "Plan <objetivo> · N días/days".
const isCanonicalPlanTitle = (routine: Routine): boolean =>
  routine.title === planTitleFor(routine.objective, routine.daysCount, 'es') ||
  routine.title === planTitleFor(routine.objective, routine.daysCount, 'en')

// Localiza el título (y la descripción si no fue editada) desde la rutina seed de origen.
const localizeSourceText = (
  routine: Routine,
  source: Routine | undefined,
  lang: AppLanguage
): Routine | undefined => {
  if (!source) return undefined
  const es = seedRoutineText(source, 'es')
  const en = seedRoutineText(source, 'en')
  const titleMatches = routine.title === es?.title || routine.title === en?.title
  if (!titleMatches) return undefined
  const text = seedRoutineText(source, lang)
  if (!text) return undefined
  // La descripción solo se pisa si está vacía o sigue siendo la del origen.
  const descMatches =
    !routine.description ||
    routine.description === es?.description ||
    routine.description === en?.description
  return { ...routine, title: text.title, ...(descMatches ? { description: text.description } : {}) }
}

export function localizeRoutine(routine: Routine, lang: AppLanguage): Routine {
  // Título generado por el planificador: se reconstruye en el idioma activo.
  if (routine.titleAuto === 'plan' && isCanonicalPlanTitle(routine)) {
    return { ...routine, title: planTitleFor(routine.objective, routine.daysCount, lang) }
  }
  const source = routine.basedOnId != null ? SEED_ROUTINE_BY_ID.get(routine.basedOnId) : undefined
  // Título de origen (clon/predefinida) mientras el usuario no lo edite.
  if (routine.titleAuto === 'source' || (!routine.titleAuto && source)) {
    const localized = localizeSourceText(routine, source, lang)
    if (localized) return localized
    return routine
  }
  // Legado: plan generado sin flag, solo si el título es exactamente el canónico.
  if (routine.isCustom && isCanonicalPlanTitle(routine)) {
    return { ...routine, title: planTitleFor(routine.objective, routine.daysCount, lang) }
  }
  if (lang === 'es') return routine
  const direct = ROUTINES_EN[routine.slug]
  if (direct) return { ...routine, title: direct.title, description: direct.description }
  return routine
}

// Nombre del día seed de origen en el idioma pedido.
const seedDayName = (source: RoutineDay | undefined, lang: AppLanguage): string | undefined => {
  if (!source) return undefined
  if (lang === 'es') return source.name
  return ROUTINE_DAYS_EN[source.id] ?? source.name
}

export function localizeRoutineDay(day: RoutineDay, lang: AppLanguage): RoutineDay {
  const dayNumber = day.dayIndex + 1
  // Nombre automático "Día N": se reconstruye en el idioma activo.
  if (day.nameAuto === 'day' && (day.name === `Día ${dayNumber}` || day.name === `Day ${dayNumber}`)) {
    return { ...day, name: lang === 'en' ? `Day ${dayNumber}` : `Día ${dayNumber}` }
  }
  if (day.nameAuto === 'source' && day.basedOnDayId != null) {
    const source = SEED_DAY_BY_ID.get(day.basedOnDayId)
    const esName = seedDayName(source, 'es')
    const enName = seedDayName(source, 'en')
    if (day.name === esName || day.name === enName) {
      const name = seedDayName(source, lang)
      if (name && name !== day.name) return { ...day, name }
    }
  }
  // Un nombre con flag automático que ya no coincide fue editado: se conserva.
  if (day.nameAuto) return day
  // Legado: día clonado por basedOnDayId; se traduce si sigue siendo el del origen.
  if (day.basedOnDayId != null) {
    const source = SEED_DAY_BY_ID.get(day.basedOnDayId)
    if (source) {
      const esName = seedDayName(source, 'es')
      const enName = seedDayName(source, 'en')
      if (day.name === esName || day.name === enName) {
        const name = seedDayName(source, lang)
        if (name && name !== day.name) return { ...day, name }
      }
    }
    return day
  }
  // Legado: nombre automático sin flag, solo si coincide con el número de su índice.
  if (day.name === `Día ${dayNumber}` || day.name === `Day ${dayNumber}`) {
    return { ...day, name: lang === 'en' ? `Day ${dayNumber}` : `Día ${dayNumber}` }
  }
  if (lang === 'es') return day
  const direct = ROUTINE_DAYS_EN[day.id]
  return direct && direct !== day.name ? { ...day, name: direct } : day
}
