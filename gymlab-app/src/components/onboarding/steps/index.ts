// Re-export de los pasos del onboarding (F144.8): el wizard sigue importando
// desde './steps' sin conocer la división interna.
export type { OnboardingState, StepProps } from './types'
export { LanguageStep } from './LanguageStep'
export { ObjectiveStep } from './ObjectiveStep'
export { DaysStep } from './DaysStep'
export { SessionStep } from './SessionStep'
export { IdentityStep } from './IdentityStep'
export { MeasurementsStep } from './MeasurementsStep'
export { SummaryStep } from './SummaryStep'
