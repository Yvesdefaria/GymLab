// Estado de un campo de peso en la unidad visible del usuario: lo que se teclea
// se conserva tal cual (sin ida y vuelta a kg por tecla) y al cambiar de unidad
// con un valor ya puesto se convierte una vez.
import { useEffect, useRef, useState } from 'react'
import { convertWeightInput, toDisplayWeight, type Units } from '@/domain/settings'

export const useWeightField = (units: Units, initialKg?: number | null) => {
  const [value, setValue] = useState<number | undefined>(() =>
    initialKg != null && initialKg > 0 ? toDisplayWeight(initialKg, units) : undefined,
  )
  const previousUnits = useRef(units)

  useEffect(() => {
    if (previousUnits.current === units) return
    const from = previousUnits.current
    previousUnits.current = units
    setValue((current) => convertWeightInput(current, from, units))
  }, [units])

  return [value, setValue] as const
}
