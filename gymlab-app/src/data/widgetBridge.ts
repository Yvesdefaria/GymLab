// Puente web → widget nativo (F84d): empaqueta el snapshot de pasos y lo empuja al
// plugin Android. En web/PWA es no-op: la feature existe solo en la app nativa.
import { registerPlugin } from '@capacitor/core'
import { capabilities } from '@/platform'
import { DEFAULT_STEPS_GOAL } from '@/domain/stepsTracker'

export interface WidgetSnapshot {
  steps: number
  goal: number
  /** Fecha local YYYY-MM-DD del dato; el widget muestra 0 si no es la de hoy. */
  date: string
  /** Zancada en cm: el worker nativo recalcula km/kcal de Health Connect. */
  strideCm: number
}

// Fallback de zancada, espejo de defaultStrideFromHeight(null) en el dominio.
export const DEFAULT_WIDGET_STRIDE_CM = 70

export interface GymLabWidgetPlugin {
  update(options: WidgetSnapshot): Promise<void>
}

// Plugin local de Android; el nombre debe coincidir con @CapacitorPlugin(name = "GymLabWidget").
const GymLabWidget = registerPlugin<GymLabWidgetPlugin>('GymLabWidget')

export const buildWidgetSnapshot = (
  stepsToday: number | undefined | null,
  goal: number,
  today: string,
  strideCm: number,
): WidgetSnapshot => {
  // Guards de no-finitos (84d.followups b): NaN/±Infinity no viajan al nativo y
  // una meta que redondea a 0 (rango (0, 0.5)) no es válida → default.
  const steps = typeof stepsToday === 'number' && Number.isFinite(stepsToday) ? stepsToday : 0
  const roundedGoal = Number.isFinite(goal) ? Math.round(goal) : 0
  const stride = Number.isFinite(strideCm) && strideCm > 0 ? strideCm : DEFAULT_WIDGET_STRIDE_CM
  return {
    steps: Math.max(0, Math.round(steps)),
    goal: roundedGoal > 0 ? roundedGoal : DEFAULT_STEPS_GOAL,
    date: today,
    strideCm: stride,
  }
}

// Fire-and-forget: si el plugin falla, el widget se queda con el último snapshot.
export const pushWidgetSnapshot = async (snapshot: WidgetSnapshot): Promise<void> => {
  if (!capabilities().widget) return
  try {
    await GymLabWidget.update(snapshot)
  } catch (error) {
    console.warn('[widget] push failed', error)
  }
}
