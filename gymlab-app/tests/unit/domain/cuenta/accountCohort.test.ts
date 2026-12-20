// Propósito: Clasificación de cohorte (instalación nueva vs con datos del usuario).
// Cubre: F148.3
// F148.3: clasificación de cohorte (instalación nueva vs con datos del usuario).
import { describe, expect, it } from 'vitest'
import {
  classifyCohort,
  DEFAULT_PROFILE_NAME,
  DEFAULT_WEEKLY_GOAL,
  emptySnapshot,
  hasUserData,
  USER_DATA_TABLES,
  USER_META_KEYS,
  type UserDataSnapshot,
} from '@/domain/accountCohort'
import { SUPPLEMENT_SEED } from '@/domain/supplements'

const freshSeeded = (): UserDataSnapshot => ({
  ...emptySnapshot(),
  supplements: SUPPLEMENT_SEED.length,
  profile: { displayName: DEFAULT_PROFILE_NAME, weeklyGoal: DEFAULT_WEEKLY_GOAL },
})

describe('classifyCohort', () => {
  it('una instalación recién sembrada (catálogo, suplementos y perfil por defecto) es nueva', () => {
    expect(hasUserData(freshSeeded())).toBe(false)
    expect(classifyCohort(freshSeeded())).toBe('new')
  })

  it('una base sin perfil ni suplementos también es nueva', () => {
    expect(classifyCohort(emptySnapshot())).toBe('new')
  })

  it.each(USER_DATA_TABLES)('una sola fila en %s la vuelve legacy', (table) => {
    const s = freshSeeded()
    s.userRowCounts[table] = 1
    expect(classifyCohort(s)).toBe('legacy')
  })

  it('una rutina propia la vuelve legacy', () => {
    expect(classifyCohort({ ...freshSeeded(), customRoutines: 1 })).toBe('legacy')
  })

  it('un programa activado la vuelve legacy', () => {
    expect(classifyCohort({ ...freshSeeded(), activeProgram: true })).toBe('legacy')
  })

  it('más suplementos que la semilla la vuelven legacy; los sembrados no', () => {
    expect(classifyCohort({ ...freshSeeded(), supplements: SUPPLEMENT_SEED.length + 1 })).toBe(
      'legacy',
    )
    expect(classifyCohort({ ...freshSeeded(), supplements: SUPPLEMENT_SEED.length })).toBe('new')
  })

  it('un perfil con nombre editado la vuelve legacy', () => {
    const s = { ...freshSeeded(), profile: { displayName: 'Yves', weeklyGoal: DEFAULT_WEEKLY_GOAL } }
    expect(classifyCohort(s)).toBe('legacy')
  })

  it('un perfil con objetivo semanal editado la vuelve legacy', () => {
    const s = { ...freshSeeded(), profile: { displayName: DEFAULT_PROFILE_NAME, weeklyGoal: 5 } }
    expect(classifyCohort(s)).toBe('legacy')
  })

  it.each(USER_META_KEYS)('la clave de usuario %s en meta la vuelve legacy', (key) => {
    expect(classifyCohort({ ...freshSeeded(), userMetaKeys: [key] })).toBe('legacy')
  })

  it('las claves de usuario cubren onboarding, avatar y metas de pasos', () => {
    expect([...USER_META_KEYS].sort()).toEqual(
      ['avatarUri', 'onboardingAnswers', 'onboardingDone', 'stepsGoal', 'strideLengthCm'].sort(),
    )
  })

  it('no cuenta tablas sembradas ni derivadas como datos del usuario', () => {
    for (const t of ['exercises', 'routines', 'papers', 'guides', 'supplements', 'prs', 'achievementClaims']) {
      expect(USER_DATA_TABLES as readonly string[]).not.toContain(t)
    }
  })
})
