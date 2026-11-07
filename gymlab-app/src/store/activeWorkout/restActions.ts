// Acciones de descanso del store de sesión activa (F144.7): deadline absoluto,
// modo Auto y reconciliación sin ticks acumulados.
import { createCountdown, remainingSeconds, startCountdown } from '@/domain/countdown'
import { resolveRestSeconds, type RestMode } from '@/domain/restSelection'
import type { StoreGet, StoreSet } from './types'

export const createRestActions = (set: StoreSet, get: StoreGet) => ({
  setRestMode: (mode: RestMode) => {
    const { routineRestSec, autoRestSeconds } = get()
    // Al cambiar de modo se refresca el preview resuelto; la cuenta se ancla en startRest.
    set({
      restMode: mode,
      restSeconds: resolveRestSeconds({ restMode: mode, routineRestSec, autoRestSeconds }),
    })
  },

  setAutoRestSeconds: (seconds: number) => {
    const { restMode, routineRestSec } = get()
    set({
      autoRestSeconds: seconds,
      restSeconds: resolveRestSeconds({ restMode, routineRestSec, autoRestSeconds: seconds }),
    })
  },

  startRest: (recommendedSeconds?: number) => {
    const { restMode, routineRestSec, autoRestSeconds } = get()
    // La recomendación más fresca viaja con el arranque; sin argumento se usa la guardada.
    const nextAuto = recommendedSeconds ?? autoRestSeconds
    const seconds = resolveRestSeconds({ restMode, routineRestSec, autoRestSeconds: nextAuto })
    // Descanso anclado a un deadline absoluto: el intervalo sólo repinta (F96, D6).
    const started = startCountdown(createCountdown(seconds))
    set({
      autoRestSeconds: nextAuto,
      restSeconds: seconds,
      isResting: true,
      restEndsAt: started.endsAt,
      restRemaining: seconds,
    })
  },

  reconcileRest: () => {
    const { isResting, restEndsAt, restSeconds } = get()
    if (!isResting || restEndsAt === null) return false
    // Deriva el restante del deadline: los ticks perdidos no acumulan error.
    const remaining = remainingSeconds({
      endsAt: restEndsAt,
      pausedRemaining: null,
      totalSeconds: restSeconds,
    })
    // Descanso terminado: corta y asienta en cero para no quedarse en negativo.
    if (remaining <= 0) {
      set({ isResting: false, restRemaining: 0, restEndsAt: null })
      return false
    }
    set({ restRemaining: remaining })
    return true
  },

  stopRest: () => set({ isResting: false, restRemaining: 0, restEndsAt: null }),
})
