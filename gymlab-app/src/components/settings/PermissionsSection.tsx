// Sección Permisos (Ajustes): un solo lugar para todo lo que la app pide al sistema.
// Salud (Health Connect), lectura en segundo plano del widget, widget en vivo y
// notificaciones. Las filas solo muestran estado y acciones; la decisión de pedir vive
// en la capa de datos.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { Capacitor } from '@capacitor/core'
import { Check, Settings } from 'lucide-react'
import { useNotifications } from '@/hooks/useNotifications'
import { useHealthBackgroundPermission } from '@/hooks/useHealthBackgroundPermission'
import { useLiveSteps } from '@/hooks/useLiveSteps'
import {
  connectHealthSync,
  getHealthSyncStatus,
  subscribeHealthSync,
} from '@/data/healthSyncController'
import {
  canOpenSystemSettings,
  getBatteryExemption,
  getDeviceManufacturer,
  needsBatteryHelp,
  openAppDetailsSettings,
  openNotificationSettings,
} from '@/data/appSettings'
import type { I18nKey } from '@/i18n'
import { SectionLabel, Toggle, settingsGroupClass, settingsRowClass } from './SettingsUI'

const actionClass =
  'flex min-h-11 shrink-0 items-center gap-2 text-xs font-medium text-cta disabled:opacity-50'

// F135.5 (S7): estados de la fila «Widget en vivo», en orden de precedencia. Las claves
// son literales del esquema i18n: `t()` queda tipado y el build falla si falta una.
type LiveWidgetState = 'health' | 'sensor' | 'permission' | 'enabled' | 'off'

const LIVE_WIDGET_COPY = {
  health: 'ajustes.widgetEnVivoRequiereSalud',
  sensor: 'ajustes.widgetEnVivoSinSensor',
  permission: 'ajustes.widgetEnVivoSinPermiso',
  enabled: 'ajustes.widgetEnVivoActivo',
  off: 'ajustes.widgetEnVivoApagado',
} as const satisfies Record<LiveWidgetState, I18nKey>

export const PermissionsSection = () => {
  const { t } = useTranslation()
  const healthStatus = useSyncExternalStore(subscribeHealthSync, getHealthSyncStatus)
  const background = useHealthBackgroundPermission()
  const notif = useNotifications()
  const live = useLiveSteps()
  const isAndroid = Capacitor.getPlatform() === 'android'
  const [manufacturer, setManufacturer] = useState('')
  // undefined = todavía no se leyó (no se muestra nada, evita el parpadeo); null = no se
  // pudo leer (web, plugin ausente o error): se avisa igual.
  const [batteryExempt, setBatteryExempt] = useState<boolean | null | undefined>(undefined)

  // El aviso de batería solo aplica donde el OEM mata servicios en segundo plano.
  useEffect(() => {
    if (!isAndroid) return
    let cancelled = false
    void getDeviceManufacturer().then((name) => {
      if (!cancelled) setManufacturer(name)
    })
    return () => {
      cancelled = true
    }
  }, [isAndroid])

  // Cierre pre-push T9 (S9): si la app ya está exenta no hace falta el aviso; se vuelve
  // a leer al regresar de los ajustes del sistema.
  useEffect(() => {
    if (!isAndroid) return
    let cancelled = false
    const refresh = () => {
      void getBatteryExemption().then((value) => {
        if (!cancelled) setBatteryExempt(value)
      })
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isAndroid])

  // Permisos del sistema: no aplican en web/PWA.
  if (!Capacitor.isNativePlatform()) return null

  const healthCopy =
    healthStatus === 'granted'
      ? t('ajustes.permisoSaludConcedido')
      : healthStatus === 'unavailable'
        ? t('ajustes.permisoSaludNoDisponible')
        : healthStatus === 'error'
          ? t('ajustes.permisoSaludError')
          : healthStatus === 'denied'
            ? t('ajustes.permisoSaludDenegado')
            : t('ajustes.permisoSaludComprobando')

  const widgetCopy = !background.available
    ? t('ajustes.permisoWidgetNoDisponible')
    : background.granted
      ? t('ajustes.permisoWidgetActivo')
      : t('ajustes.permisoWidgetInactivo')

  const notifGranted = notif.permission === 'granted'

  // Precedencia de S7: salud → sensor → permiso → activo → apagado. Un error de
  // transiciones deja `enabled` en false, así que se ve el texto de apagado.
  const liveState: LiveWidgetState =
    healthStatus !== 'granted'
      ? 'health'
      : !live.sensor
        ? 'sensor'
        : !live.permission
          ? 'permission'
          : live.enabled
            ? 'enabled'
            : 'off'
  // Si Health Connect se desconectó con el servicio aún encendido, hay que poder apagarlo.
  const canDeactivate = liveState === 'enabled' || (liveState === 'health' && live.enabled)

  return (
    <section className={settingsGroupClass}>
      <SectionLabel>{t('ajustes.permisos')}</SectionLabel>
      <p className="pb-1 text-xs leading-snug text-muted">{t('ajustes.permisosDesc')}</p>

      <div className={settingsRowClass}>
        <div className="min-w-0">
          <p className="text-sm text-fg">{t('ajustes.permisoSalud')}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted">{healthCopy}</p>
        </div>
        {healthStatus === 'granted' ? (
          <Check className="size-4 shrink-0 text-success" aria-hidden />
        ) : (
          healthStatus !== 'unavailable' && (
            <button
              type="button"
              onClick={() => void connectHealthSync()}
              className={actionClass}
            >
              {healthStatus === 'error'
                ? t('ajustes.permisoSaludReintentar')
                : t('ajustes.permisoSaludConectar')}
            </button>
          )
        )}
      </div>

      <div className={`${settingsRowClass} border-t border-border/30`}>
        <div className="min-w-0">
          <p className="text-sm text-fg">{t('ajustes.permisoWidget')}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted">{widgetCopy}</p>
        </div>
        {!background.granted && background.available && (
          <button
            type="button"
            onClick={() => void background.request()}
            disabled={background.asking}
            className={actionClass}
          >
            {t('ajustes.permisoWidgetPermitir')}
          </button>
        )}
      </div>
      {/* Solo tiene sentido ofrecerlo cuando falta el permiso. */}
      {background.available && !background.granted && (
        <Toggle
          checked={background.prompt === 'never'}
          onChange={(v) => void background.updatePrompt(v ? 'never' : 'ask')}
          label={t('ajustes.permisoWidgetNoPreguntar')}
        />
      )}

      <div className={`${settingsRowClass} border-t border-border/30`}>
        <div className="min-w-0">
          <p className="text-sm text-fg">{t('ajustes.permisoNotificaciones')}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted">
            {notifGranted
              ? t('ajustes.permisoNotificacionesConcedidas')
              : t('ajustes.permisoNotificacionesBloqueadas')}
          </p>
        </div>
        {notifGranted ? (
          <Check className="size-4 shrink-0 text-success" aria-hidden />
        ) : notif.permission === 'denied' && canOpenSystemSettings() ? (
          <button
            type="button"
            onClick={() => void openNotificationSettings()}
            className={actionClass}
          >
            <Settings className="size-4" aria-hidden />
            {t('ajustes.notificacionesAbrirAjustes')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void notif.requestPermission()}
            className={actionClass}
          >
            {t('ajustes.permisoNotificacionesPermitir')}
          </button>
        )}
      </div>

      {/* F135.5 (S7): cuarta fila, solo Android (el plugin nativo no existe en web/iOS). */}
      {isAndroid && live.available && (
        <>
          <div className={`${settingsRowClass} border-t border-border/30`}>
            <div className="min-w-0">
              <p className="text-sm text-fg">{t('ajustes.widgetEnVivo')}</p>
              <p className="mt-0.5 text-xs leading-snug text-muted">
                {t(LIVE_WIDGET_COPY[liveState])}
              </p>
            </div>
            {canDeactivate ? (
              <button
                type="button"
                onClick={() => void live.deactivate()}
                disabled={live.working}
                className={actionClass}
              >
                {t('ajustes.widgetEnVivoDesactivar')}
              </button>
            ) : (
              (liveState === 'permission' || liveState === 'off') && (
                <button
                  type="button"
                  onClick={() => void live.activate()}
                  disabled={live.working}
                  className={actionClass}
                >
                  {t('ajustes.widgetEnVivoActivar')}
                </button>
              )
            )}
          </div>
          {/* Debajo de la fila, solo activo y solo en fabricantes que matan el servicio. */}
          {liveState === 'enabled' &&
            needsBatteryHelp(manufacturer) &&
            batteryExempt !== undefined &&
            batteryExempt !== true && (
            <div className="pb-1">
              <p className="text-xs leading-snug text-muted">
                {t('ajustes.widgetEnVivoBateria')}
              </p>
              <button
                type="button"
                onClick={() => void openAppDetailsSettings()}
                className={`${actionClass} mt-1`}
              >
                {t('ajustes.widgetEnVivoBateriaAbrir')}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
