import { useMemo } from 'react'
import { useTodayMeals } from '@/hooks/useTodayMeals'
import { useProfileAge } from '@/hooks/useProfileAge'
import { useMetaValue } from '@/hooks/useMetaValue'
import { useMealActions } from '@/hooks/useMeals'
import { useBodyWeightForDate } from '@/hooks/useBodyWeight'
import { toLocalDateStr } from '@/domain/dates'
import { HEIGHT_KEY, BODY_SEX_KEY } from '@/domain/profileMeta'
import { calcTDEE } from '@/domain/calculators/tdee'
import { NutritionPage } from './NutritionPage'

export const NutritionRoute = () => {
  const meals = useTodayMeals()
  const { age } = useProfileAge()
  const { addMeal, deleteMeal } = useMealActions()
  // Peso de hoy en vivo: consulta indexada por localDate; el TDEE solo consume el día actual.
  const weightEntry = useBodyWeightForDate(toLocalDateStr())
  const heightCm = useMetaValue<number>(HEIGHT_KEY, 0)
  const bodySex = useMetaValue<string>(BODY_SEX_KEY, 'male')

  // Mapear sex de ('male'|'female') → ('hombre'|'mujer') para calcTDEE
  const sexo = bodySex === 'female' ? 'mujer' : 'hombre'

  const tdee = useMemo(() => {
    if (!age || !heightCm || !weightEntry) return undefined
    // TDEE con factor moderado: los pasos no se suman aparte para no duplicar el
    // gasto que el factor de actividad ya incluye (H15).
    return calcTDEE(weightEntry.weightKg, heightCm, age, sexo, 'moderado')
  }, [age, heightCm, weightEntry, sexo])

  return (
    <NutritionPage
      meals={meals}
      onAddMeal={addMeal}
      onDeleteMeal={deleteMeal}
      tdee={tdee}
    />
  )
}