// Cambio mínimo de pruebas: los repositorios de la app usan la base global `db`;
// el modelo de tres teléfonos la redirige al dispositivo activo sin tocar producción.
import type { GymLabDB } from '@/data/repositories/dexie/schema'

let active: GymLabDB | null = null

export const setActiveDeviceDb = (db: GymLabDB): void => {
  active = db
}

export const activeDeviceDb = (): GymLabDB => {
  if (!active) throw new Error('no hay base de dispositivo activa')
  return active
}
