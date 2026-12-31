// F150 U7 T2 (S1, S2, S3): tras iniciar sesión con datos en el teléfono lleva a «Más»
// con la hoja del vínculo. Nunca durante un entreno activo: al terminar, vuelve a
// intentarlo. Se monta diferido desde el shell solo con el interruptor encendido.
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLegacyLinkOptional } from '@/hooks/legacyLinkContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const SHEET_STATUSES = new Set([
  'undecided',
  'probing',
  'needs_decision',
  'working',
  'downloading',
  'failed',
])

export const LegacyLinkGate = () => {
  const link = useLegacyLinkOptional()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const activeWorkout = useActiveWorkoutStore((state) => state.startedAt !== null)
  const status = link?.view.status ?? null
  const hasJournal = link?.view.journal !== null && link?.view.journal !== undefined
  const wantsSheet = status !== null && SHEET_STATUSES.has(status) && hasJournal

  useEffect(() => {
    if (!wantsSheet || activeWorkout) return
    if (pathname !== '/mas') navigate('/mas')
  }, [wantsSheet, activeWorkout, pathname, navigate])

  return null
}
