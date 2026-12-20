// Estado compartido del wizard de onboarding (F144.8).
import type { AppLanguage } from '@/contracts/language'
import type { MaterialBucket } from '@/domain/onboarding'
import type { Level, Objective, Sex } from '@/domain/types'

export interface OnboardingState {
  language: AppLanguage | null
  name: string
  objective: Objective | null
  level: Level
  daysPerWeek: number | null
  materialBucket: MaterialBucket | null
  sessionDurationMin: number
  cardioPerWeek: number
  units: 'kg' | 'lb'
  sex: Sex | null
  birthDate: string
  heightCm: number | undefined
  weightKg: number | undefined
  guideInterests: string[]
  acceptedTerms: boolean
}

export interface StepProps {
  state: OnboardingState
  onChange: (patch: Partial<OnboardingState>) => void
}
