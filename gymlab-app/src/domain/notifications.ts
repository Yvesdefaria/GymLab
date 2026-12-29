// Lógica pura de las notificaciones basadas en datos: racha por expirar e inactividad.
// El recordatorio diario de entrenamiento no vive acá: se agenda por hora directamente
// en el SO (syncTrainingReminder en hooks/useNotifications.ts).
import { getRemoteApplyEpoch } from '@/contracts/syncActivity'
import type { AppSettings } from './settings'

// Claves de copy de las notificaciones basadas en datos. Son literales válidos del
// schema i18n, pero viven acá para que domain no dependa de i18n (F144.4).
export type NotificationTextKey =
  | 'notifications.streakExpiring.title'
  | 'notifications.streakExpiring.body'
  | 'notifications.inactivity.title'
  | 'notifications.inactivity.body'

export type NotificationTrigger = 'training_reminder' | 'streak_expiring' | 'inactivity'

// Ids FIJOS por uso (32-bit, válidos en Android). Reutilizar el mismo id hace que
// reprogramar REEMPLACE en vez de acumular pendientes. El del descanso vive aparte
// (REST_NOTIFICATION_ID = 9601 en domain/restAlert.ts).
export const TRAINING_REMINDER_ID = 9602
export const STREAK_REMINDER_ID = 9603
export const INACTIVITY_REMINDER_ID = 9604

export const NOTIFICATION_IDS: Record<NotificationTrigger, number> = {
  training_reminder: TRAINING_REMINDER_ID,
  streak_expiring: STREAK_REMINDER_ID,
  inactivity: INACTIVITY_REMINDER_ID,
}

export interface PendingNotification {
  trigger: NotificationTrigger
  titleKey: NotificationTextKey
  bodyKey: NotificationTextKey
  bodyParams?: Record<string, string | number>
}

// Devuelve la hora de entrenamiento configurada como "HH:MM".
export const formatReminderTime = (hour: number, minute: number): string =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

// Calcula los días sin entrenar a partir de la fecha del último workout (local).
export const daysSinceLastWorkout = (lastWorkoutDate: Date | null): number | null => {
  if (!lastWorkoutDate) return null
  const now = new Date()
  const diff = now.getTime() - lastWorkoutDate.getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

// Comprueba si la racha va a expirar (≤ 1 día sin entrenar y racha > 0).
export const isStreakExpiring = (daysSince: number | null, currentStreak: number): boolean =>
  currentStreak > 0 && daysSince !== null && daysSince >= 1

// Comprueba si hay inactividad (≥ 3 días sin entrenar).
export const isInactive = (daysSince: number | null): boolean =>
  daysSince !== null && daysSince >= 3

// F150 U5: un cambio de datos aplicado desde remoto no agenda avisos como si fuera
// actividad nueva de este teléfono; el siguiente cambio local sí.
let lastRemoteEpoch = getRemoteApplyEpoch()

// Evalúa los recordatorios basados en datos (racha e inactividad) y devuelve los pendientes.
export const checkTriggers = (
  settings: AppSettings,
  lastWorkoutDate: Date | null,
  currentStreak: number,
  lastCheckedDate: string | null,
): PendingNotification[] => {
  const remoteEpoch = getRemoteApplyEpoch()
  if (remoteEpoch !== lastRemoteEpoch) {
    lastRemoteEpoch = remoteEpoch
    return []
  }
  if (!settings.notificationsEnabled) return []

  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  // Solo disparar una vez por día por trigger
  if (lastCheckedDate === today) return []

  const days = daysSinceLastWorkout(lastWorkoutDate)
  const notifications: PendingNotification[] = []

  // Racha por expirar
  if (settings.streakReminder && isStreakExpiring(days, currentStreak)) {
    notifications.push({
      trigger: 'streak_expiring',
      titleKey: 'notifications.streakExpiring.title',
      bodyKey: 'notifications.streakExpiring.body',
      bodyParams: { days: days!, streak: currentStreak },
    })
  }

  // Inactividad
  if (settings.inactivityReminder && isInactive(days)) {
    notifications.push({
      trigger: 'inactivity',
      titleKey: 'notifications.inactivity.title',
      bodyKey: 'notifications.inactivity.body',
      bodyParams: { days: days! },
    })
  }

  return notifications
}

// NOTA: acá vivían `isNotificationSupported()` y `getNotificationPermission()`, basadas en
// la Web Notifications API (`typeof Notification`). Se eliminaron: esa API NO existe en el
// WebView nativo (verificado en emulador: `typeof Notification === 'undefined'`), así que
// los recordatorios nunca disparaban en la app real. El permiso ahora lo resuelve el
// backend único en `data/localNotificationsBackend.ts`.
