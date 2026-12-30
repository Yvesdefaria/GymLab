// Recordatorios: permisos (UI) y AGENDADO por el SISTEMA ÚNICO de notificaciones locales
// (data/localNotificationsBackend.ts).
//
// NATIVO-ONLY a propósito: antes usaba la Web Notifications API (`new Notification`), que
// NO existe en el WebView nativo — verificado en emulador con `typeof Notification ===
// 'undefined'` y `isSecureContext === true` — así que los tres recordatorios nunca
// disparaban en la app real. En web el backend es un no-op explícito.
//
// Hay DOS hooks por una razón: el agendado se monta UNA sola vez en el AppShell. Si viviera
// junto al de permisos (que solo lo consume la sección de Ajustes), los recordatorios se
// programarían únicamente al abrir esa pantalla y el diario no llegaría nunca con la app
// cerrada — que es justo para lo que sirve un recordatorio.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isNative } from '@/platform'
import { useSettings } from './useSettings'
import { useTrainingStats } from './achievements/TrainingStatsContext'
import { metaRepo } from '@/data/repositories/facades/meta'
import {
  getLocalNotificationsBackend,
  type LocalNotificationsBackend,
} from '@/data/localNotificationsBackend'
import { planRestAlert, type AlertPermission } from '@/domain/restAlert'
import { NOTIFICATION_IDS, checkTriggers } from '@/domain/notifications'
import { localDateOf } from '@/domain/dates'
import { META_KEYS } from '@/domain/metaKeys'

const LAST_CHECKED_KEY = META_KEYS.notificationLastChecked

// API para la UI de Ajustes: estado del permiso y solicitud explícita.
export const useNotifications = () => {
  const [permission, setPermission] = useState<AlertPermission>('prompt')

  const refreshPermission = useCallback(async (): Promise<AlertPermission> => {
    const backend = await getLocalNotificationsBackend()
    const next = await backend.checkPermission()
    setPermission(next)
    return next
  }, [])

  const requestPermission = useCallback(async (): Promise<boolean> => {
    const backend = await getLocalNotificationsBackend()
    const next = await backend.requestPermission()
    setPermission(next)
    return next === 'granted'
  }, [])

  useEffect(() => {
    void refreshPermission()
  }, [refreshPermission])

  // Al volver de los ajustes del sistema el permiso pudo cambiar: re-chequear para
  // que el aviso de «bloqueadas» desaparezca sin reabrir la pantalla.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshPermission()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [refreshPermission])

  return {
    permission,
    // «Soportado» = app nativa: en web el sistema es un no-op explícito.
    isSupported: isNative(),
    requestPermission,
    refreshPermission,
  }
}

// Sincroniza el recordatorio diario de entrenamiento con el SO: lo PROGRAMA (repetición
// diaria, así llega con la app cerrada) o lo CANCELA si el usuario desactivó los avisos.
// Exportado para testear la decisión sin montar React; el efecto de abajo solo resuelve el
// backend y los ajustes. Un recordatorio que no llame a `schedule` no existe para el SO
// (bug real: el agendado vivía en la pantalla de Ajustes y nunca programaba nada).
export const syncTrainingReminder = async (
  backend: LocalNotificationsBackend,
  input: {
    enabled: boolean
    isNative: boolean
    id: number
    title: string
    body: string
    hour: number
    minute: number
  },
): Promise<void> => {
  if (!input.enabled) {
    await backend.cancel(input.id)
    return
  }
  // El permiso se consulta recién acá: desactivado no debe tocar el plugin.
  const gate = planRestAlert({
    isNative: input.isNative,
    permission: await backend.checkPermission(),
    exactAlarm: await backend.checkExactAlarm(),
  })
  if (!gate.shouldSchedule) return
  await backend.schedule({
    id: input.id,
    title: input.title,
    body: input.body,
    on: { hour: input.hour, minute: input.minute },
    exact: gate.exact,
  })
}

// Agendado real. Montar UNA vez en el AppShell, DENTRO de AchievementsDataProvider
// (F120/N1): workouts y racha salen de la capa única en vez de una segunda lectura
// completa de la tabla app-wide.
export const useNotificationScheduling = () => {
  const { t } = useTranslation()
  const { settings, loaded } = useSettings()
  const { workouts, streak } = useTrainingStats()
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const enabled = loaded && settings.notificationsEnabled

  // Recordatorio de entrenamiento: se PROGRAMA en el SO con repetición diaria a la hora
  // configurada, así llega aunque la app esté cerrada.
  useEffect(() => {
    if (!loaded) return
    void (async () => {
      const backend = await getLocalNotificationsBackend()
      await syncTrainingReminder(backend, {
        enabled: settings.notificationsEnabled,
        isNative: isNative(),
        id: NOTIFICATION_IDS.training_reminder,
        title: t('notifications.trainingReminder.title'),
        body: t('notifications.trainingReminder.body'),
        hour: settings.trainingReminderHour,
        minute: settings.trainingReminderMinute,
      })
    })()
  }, [
    loaded,
    settings.notificationsEnabled,
    settings.trainingReminderHour,
    settings.trainingReminderMinute,
    t,
  ])

  // Racha e inactividad dependen de los DATOS, no de una hora fija: se evalúan al abrir la
  // app (y cada 60 s) y se entregan por el MISMO sistema, como máximo una vez por día.
  const checkAndNotify = useCallback(async () => {
    if (!enabled) return

    // L9: los avisos usan TODOS los entrenos de la cuenta y la racha compartida;
    // haber entrenado ayer en otro teléfono cuenta como actividad.
    const lastWorkoutStr = workouts.length > 0 ? localDateOf(workouts[0]) : null
    const lastWorkoutDate = lastWorkoutStr ? new Date(lastWorkoutStr + 'T12:00:00') : null
    const lastChecked = await metaRepo.getJson<string | null>(LAST_CHECKED_KEY, null)

    const pending = checkTriggers(settings, lastWorkoutDate, streak.currentStreak, lastChecked)
    if (pending.length === 0) return

    const backend = await getLocalNotificationsBackend()
    for (const n of pending) {
      await backend.schedule({
        id: NOTIFICATION_IDS[n.trigger],
        title: t(n.titleKey),
        body: t(n.bodyKey, n.bodyParams),
        // Sin hora fija: el aviso es «ya pasó X», no «a las X».
        exact: false,
      })
    }

    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    await metaRepo.setJson(LAST_CHECKED_KEY, today)
  }, [enabled, settings, workouts, streak.currentStreak, t])

  // Al volver a la app…
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void checkAndNotify()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void checkAndNotify()
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [checkAndNotify])

  // …y cada 60 s, para no quedarse atrás sin abrir ninguna pantalla.
  useEffect(() => {
    if (!enabled) {
      if (timerRef.current) clearInterval(timerRef.current)
      timerRef.current = null
      return
    }
    timerRef.current = setInterval(() => void checkAndNotify(), 60_000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [enabled, checkAndNotify])
}
