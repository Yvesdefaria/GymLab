// Puente UI → datos para la sección Permisos (Fase 160 Ola 2, S4): agrupa el estado
// de Health Connect y las acciones de ajustes de sistema en un solo hook.
import { useSyncExternalStore } from 'react'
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

export type { HealthSyncStatus } from '@/data/healthSyncController'

export const useAppPermissions = () => {
  const healthStatus = useSyncExternalStore(subscribeHealthSync, getHealthSyncStatus)
  return {
    healthStatus,
    connectHealthSync,
    canOpenSystemSettings,
    getBatteryExemption,
    getDeviceManufacturer,
    needsBatteryHelp,
    openAppDetailsSettings,
    openNotificationSettings,
  }
}
