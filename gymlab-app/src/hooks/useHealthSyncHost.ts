// Host global del sync de salud (montado una vez en AppShell): pide el permiso UNA vez
// cuando el onboarding ya no está visible y refresca al volver a primer plano sin abrir
// diálogos (modo auto). Separado de useHealthSync (página) para que /pasos solo muestre
// estado y la app tenga una única vía de arranque.
import { useEffect, useRef } from 'react'
import { isNative, onAppStateChange } from '@/platform'
import { useOnboardingStatus } from './useOnboardingStatus'
// F120/H2: el foreground invalida la caché de sesión (permiso/zancada pudieron
// cambiar fuera de la app) antes de refrescar; todo pasa por stepsService.
import { stepsService } from '@/data/steps/stepsService'
import { isUserDataReadOnly } from '@/data/readOnlyGuard'

// ¿El onboarding ya quedó atrás? `done === undefined` = Dexie todavía cargando: esperar
// para no decidir con datos parciales.
export const shouldRunStartupSync = (done: boolean | undefined, workoutCount: number): boolean => {
  if (done === undefined) return false
  return done || workoutCount > 0
}

export const useHealthSyncHost = () => {
  // F120/H3: conteo liviano (sin clonar workouts/routines) — el host solo evalúa > 0.
  const { done, workoutCount } = useOnboardingStatus()
  const started = useRef(false)

  useEffect(() => {
    if (started.current || isUserDataReadOnly() || !shouldRunStartupSync(done, workoutCount)) return
    started.current = true
    void stepsService.runStartupHealth()
  }, [done, workoutCount])

  useEffect(() => {
    if (!isNative()) return
    // Un registro que rechaza no debe escapar como unhandled rejection: el catch se
    // adjunta al crearlo (el cleanup puede llegar mucho después), como useWidgetSyncHost.
    const listener = onAppStateChange(({ isActive }) => {
      if (isActive && !isUserDataReadOnly()) {
        stepsService.resetHealthSyncSessionCaches()
        void stepsService.refreshHealth()
      }
    }).catch(() => undefined)
    return () => {
      void listener.then((l) => l?.remove()).catch(() => undefined)
    }
  }, [])
}
