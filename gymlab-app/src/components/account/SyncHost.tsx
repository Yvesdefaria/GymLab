// F150 U6 (S1–S4): host sin DOM del programador de ciclos de sincronización. Se
// monta diferido desde AuthGate solo con sesión; sin sesión no existe ni escucha.
import { useAuth } from '@/hooks/authContext'
import { useSessionValidity } from '@/hooks/sessionValidityContext'
import { useSyncScheduler } from '@/hooks/useSyncScheduler'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

export const SyncHost = () => {
  const { session } = useAuth()
  const validity = useSessionValidity()
  const activeWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)
  useSyncScheduler({
    userId: session?.userId ?? null,
    validityState: validity?.state ?? 'valid',
    activeWorkout,
  })
  return null
}
