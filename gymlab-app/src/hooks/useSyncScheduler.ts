// F150 U6 (S1–S4): host del programador de ciclos. Solo corre con cuentas
// encendidas, con sesión y sobre la base de esa cuenta (dbNameFor); al desmontar
// (cierre de sesión, cambio de cuenta) detiene listeners y temporizadores.
import { useEffect, useRef } from 'react'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { activeSyncDb } from '@/data/sync/statusSource'
import { createSyncScheduler, type SyncScheduler } from '@/data/sync/scheduler'

export interface UseSyncSchedulerParams {
  userId: string | null
  validityState: 'valid' | 'warning' | 'expired' | null
  activeWorkout: boolean
}

export const useSyncScheduler = ({
  userId,
  validityState,
  activeWorkout,
}: UseSyncSchedulerParams): void => {
  const controllerRef = useRef<SyncScheduler | null>(null)
  const activeWorkoutRef = useRef(activeWorkout)
  const validityRef = useRef(validityState ?? 'valid')

  useEffect(() => {
    if (!userId || !accountsUiEnabled()) return
    const database = activeSyncDb()
    if (database.name !== dbNameFor(userId)) return
    const controller = createSyncScheduler({
      db: database,
      getSession: async () => {
        const { authRepo } = await import('@/data/repositories/authRepo')
        return authRepo.getSession()
      },
      isActiveWorkout: () => activeWorkoutRef.current,
      isSessionValid: () => validityRef.current !== 'expired',
    })
    controllerRef.current = controller
    controller.start()
    return () => {
      controller.stop()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [userId])

  useEffect(() => {
    activeWorkoutRef.current = activeWorkout
    controllerRef.current?.setActiveWorkout(activeWorkout)
  }, [activeWorkout])

  useEffect(() => {
    const next = validityState ?? 'valid'
    validityRef.current = next
    controllerRef.current?.setSessionValid(next !== 'expired')
  }, [validityState])
}
