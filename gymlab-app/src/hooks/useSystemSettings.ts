// Puente UI → datos para los ajustes del sistema (Fase 160 Ola 2, S4): la sección
// Notificaciones no importa data/appSettings directamente.
import { canOpenSystemSettings, openNotificationSettings } from '@/data/appSettings'

export const useSystemSettings = () => ({
  canOpenSystemSettings,
  openNotificationSettings,
})
