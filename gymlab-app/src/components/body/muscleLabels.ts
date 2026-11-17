// Claves i18n de los 18 músculos del mapa anatómico. Vive en la capa de UI (no en
// domain) para que el dominio siga siendo TypeScript puro y sin dependencias de i18n.
import type { I18nKey } from '@/i18n'
import type { MuscleSlug } from '@/domain/muscleMap'

export const MUSCLE_LABEL_KEYS: Record<MuscleSlug, I18nKey> = {
  trapezius: 'cuerpo.musculo.trapezius',
  deltoids: 'cuerpo.musculo.deltoids',
  chest: 'cuerpo.musculo.chest',
  'upper-back': 'cuerpo.musculo.upper-back',
  serratus: 'cuerpo.musculo.serratus',
  biceps: 'cuerpo.musculo.biceps',
  triceps: 'cuerpo.musculo.triceps',
  forearm: 'cuerpo.musculo.forearm',
  abs: 'cuerpo.musculo.abs',
  obliques: 'cuerpo.musculo.obliques',
  'lower-back': 'cuerpo.musculo.lower-back',
  gluteal: 'cuerpo.musculo.gluteal',
  quadriceps: 'cuerpo.musculo.quadriceps',
  hamstring: 'cuerpo.musculo.hamstring',
  adductors: 'cuerpo.musculo.adductors',
  'hip-flexors': 'cuerpo.musculo.hip-flexors',
  calves: 'cuerpo.musculo.calves',
  tibialis: 'cuerpo.musculo.tibialis',
}
