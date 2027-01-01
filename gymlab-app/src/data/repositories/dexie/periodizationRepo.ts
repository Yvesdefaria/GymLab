import { db } from './db'
import { compareOptionalSyncTimestamps } from '@/domain/syncTimestamps'
import { nextId } from './base'
import { PERIODIZATION_ACTIVE_UID_META_KEY } from '@/domain/metaKeys'
import type { PeriodizationPlanRow } from '@/domain/types'
import type { PeriodizationRepository } from '../types'

// C8 (F150 U2): el plan activo es un puntero único en meta (`periodization.activeUid`);
// el booleano `isActive` de cada fila se deriva del puntero. Mientras el puntero no haya
// existido nunca (copia vieja restaurada), se conserva el comportamiento anterior por
// `isActive`. Un puntero explícito a `null` significa «ningún plan activo» y bloquea el
// fallback legacy.
type ActivePointer = { exists: false } | { exists: true; uid?: string }

const readActivePointer = async (): Promise<ActivePointer> => {
  const row = await db.meta.get(PERIODIZATION_ACTIVE_UID_META_KEY)
  if (!row) return { exists: false }
  const value = row.value
  const uid =
    typeof value === 'string' && value !== '' && value !== 'null' ? value : undefined
  return { exists: true, uid }
}

const writeActivePointer = (uid: string | null): Promise<unknown> =>
  db.meta.put({
    key: PERIODIZATION_ACTIVE_UID_META_KEY,
    // `null` explícito = ninguno; se guarda tal cual (meta admite valores string/nulos).
    value: uid as unknown as string,
  })

const deriveActive = (
  plans: PeriodizationPlanRow[],
  pointer: ActivePointer,
): PeriodizationPlanRow[] => {
  if (pointer.exists) {
    return plans.map((plan) => ({
      ...plan,
      isActive: pointer.uid !== undefined && plan.uid === pointer.uid,
    }))
  }
  // Copia vieja sin puntero (nunca existió): si quedaron dos activos, gana el más
  // reciente, igual que la migración v25.
  const actives = plans.filter((plan) => Boolean(plan.isActive))
  if (actives.length <= 1) return plans
  const winner = actives.reduce((a, b) => {
    const bTime =
      typeof b.updatedAt === 'string' && b.updatedAt !== ''
        ? b.updatedAt
        : typeof b.createdAt === 'string'
          ? b.createdAt
          : undefined
    const aTime =
      typeof a.updatedAt === 'string' && a.updatedAt !== ''
        ? a.updatedAt
        : typeof a.createdAt === 'string'
          ? a.createdAt
          : undefined
    return compareOptionalSyncTimestamps(bTime, aTime) > 0 ? b : a
  })
  return plans.map((plan) => ({ ...plan, isActive: plan === winner }))
}

const readState = async (): Promise<{
  plans: PeriodizationPlanRow[]
  pointer: ActivePointer
}> =>
  db.transaction('r', [db.periodizationPlans, db.meta], async () => ({
    plans: await db.periodizationPlans.toArray(),
    pointer: await readActivePointer(),
  }))

const setActiveInternal = async (id: number): Promise<void> => {
  await db.transaction('rw', [db.periodizationPlans, db.meta], async () => {
    const target = await db.periodizationPlans.get(id)
    // C8: activar/desactivar escribe solo el puntero. `isActive` se deriva al leer y no
    // se reescribe en los planes (evita pisar ediciones remotas y sellar updatedAt).
    await writeActivePointer(target?.uid ?? null)
  })
}

export const periodizationRepo: PeriodizationRepository = {
  getAll: async () => {
    const { plans, pointer } = await readState()
    return deriveActive(plans, pointer)
  },
  getActive: async () => {
    const { plans, pointer } = await readState()
    return deriveActive(plans, pointer).find((plan) => plan.isActive)
  },
  async create(plan) {
    const id = await nextId(db.periodizationPlans)
    // El flag almacenado nace inactivo: el puntero es la única fuente de verdad.
    await db.periodizationPlans.add({
      ...plan,
      id,
      isActive: false,
      createdAt: new Date().toISOString(),
    })
    if (plan.isActive) await setActiveInternal(id)
    return id
  },
  async update(id, changes) {
    const { isActive, ...rest } = changes
    if (Object.keys(rest).length > 0) {
      await db.periodizationPlans.where('id').equals(id).modify(rest)
    }
    if (isActive === true) {
      await setActiveInternal(id)
    } else if (isActive === false) {
      const { plans, pointer } = await readState()
      const current = deriveActive(plans, pointer).find((plan) => plan.id === id)
      if (current?.isActive) await writeActivePointer(null)
    }
  },
  async delete(id) {
    await db.transaction('rw', [db.periodizationPlans, db.meta], async () => {
      const plans = await db.periodizationPlans.toArray()
      const pointer = await readActivePointer()
      const target = plans.find((plan) => plan.id === id)
      const wasActive = Boolean(
        target && deriveActive(plans, pointer).find((plan) => plan.id === id)?.isActive,
      )
      await db.periodizationPlans.where('id').equals(id).delete()
      if (wasActive) await writeActivePointer(null)
    })
  },
  setActive: (id) => setActiveInternal(id),
}
