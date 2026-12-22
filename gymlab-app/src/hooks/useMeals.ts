import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { mealRepo } from '@/data/repositories/facades/nutrition'
import { runUserDataWrite } from '@/data/readOnlyGuard'

// Acciones de comidas (F144.6): la UI no importa mealRepo.
export const useMealActions = () => {
  const addMeal = useCallback(
    (meal: Parameters<typeof mealRepo.add>[0]) => runUserDataWrite(0, () => mealRepo.add(meal)),
    [],
  )
  const deleteMeal = useCallback(
    (id: number) => runUserDataWrite(undefined, () => mealRepo.delete(id)),
    [],
  )
  return { addMeal, deleteMeal }
}

// Lectura + acciones de comidas.
export const useMeals = () => {
  const meals = useLiveQuery(() => mealRepo.getAll(), []) ?? []
  return { meals, ...useMealActions() }
}
