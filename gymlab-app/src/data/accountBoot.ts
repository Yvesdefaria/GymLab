// Traslado de preferencias del dispositivo a la base de la cuenta activa (F148.4):
// el composition root no importa la instancia Dexie directamente (07c H5).
import { bootAccountId } from '@/data/activeAccount'
import { carryDeviceMeta } from '@/data/deviceMetaCarry'
import { db } from '@/data/repositories/dexie/db'

export const carryDeviceMetaToActiveDb = (): Promise<number> =>
  carryDeviceMeta(bootAccountId(), db)
