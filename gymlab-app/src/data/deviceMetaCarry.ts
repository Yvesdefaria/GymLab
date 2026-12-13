// Plan del motor de identidad, Task 1: la primera vez que se abre la base de una cuenta
// (vacía), las preferencias del dispositivo (idioma, consentimiento, tema…) pasan desde la
// base anónima. Si no, la app arrancaría con los valores por defecto al iniciar sesión.
// Nunca pisa una clave que la cuenta ya tiene y nunca crea la base anónima.
import Dexie from 'dexie'
import { ANON_DB_NAME } from '@/domain/accountDb'
import { CARRIED_DEVICE_META_KEYS } from '@/domain/metaKeys'

type MetaRow = { key: string; value: string }

// Devuelve cuántas claves copió.
export const carryDeviceMeta = async (accountId: string | null, target: Dexie): Promise<number> => {
  if (accountId === null) return 0
  if (!(await Dexie.exists(ANON_DB_NAME))) return 0
  const source = new Dexie(ANON_DB_NAME)
  try {
    await source.open()
    if (!source.tables.some(({ name }) => name === 'meta')) return 0
    const found = (await source.table('meta').bulkGet([...CARRIED_DEVICE_META_KEYS])) as (MetaRow | undefined)[]
    const candidates = found.filter((row): row is MetaRow => row !== undefined)
    if (candidates.length === 0) return 0
    const meta = target.table('meta')
    const existing = (await meta.bulkGet(candidates.map(({ key }) => key))) as (MetaRow | undefined)[]
    const toCopy = candidates.filter((_, i) => existing[i] === undefined)
    if (toCopy.length > 0) await meta.bulkPut(toCopy)
    return toCopy.length
  } finally {
    source.close()
  }
}
