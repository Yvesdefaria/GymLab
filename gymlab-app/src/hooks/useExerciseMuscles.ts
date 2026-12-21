// Puente UI → datos para resolver músculos de ejercicios (Fase 160 Ola 2, S4):
// componentes y páginas usan la semilla vía hook en vez de importar data/exerciseMuscles.
import { musclesForWorkoutExercise, musclesOf } from '@/data/exerciseMuscles'

export const useExerciseMuscles = () => ({ musclesOf, musclesForWorkoutExercise })
