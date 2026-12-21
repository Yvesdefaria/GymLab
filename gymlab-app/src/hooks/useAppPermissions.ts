// Puente UI → datos para la sección Permisos (Fase 160 Ola 2, S4): agrupa el estado
// de Health Connect y las acciones de ajustes de sistema en un solo hook.
import { useSyncExternalStore } from 'react'
import { stepsService } from '@/data/steps/stepsService'
import {
  canOpenSystemSettings,
  getBatteryExemption,
  getDeviceManufacturer,
  needsBatteryHelp,
  openAppDetailsSettings,
  openNotificationSettings,
} from '@/data/appSettings'

export type { HealthSyncStatus } from '@/data/steps/stepsService'

export const useAppPermissions = () => {
  const healthStatus = useSyncExternalStore(stepsService.subscribeHealth, stepsService.getHealthStatus)
  return {
    healthStatus,
    connectHealthSync: stepsService.connectHealth,
    canOpenSystemSettings,
    getBatteryExemption,
    getDeviceManufacturer,
    needsBatteryHelp,
    openAppDetailsSettings,
    openNotificationSettings,
  }
}
