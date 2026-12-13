// Plan del motor de identidad, Task 1: al abrir por primera vez la base de una cuenta, las
// preferencias del dispositivo (idioma, consentimiento, tema…) pasan desde la base anónima
// para que la app no arranque con los valores por defecto. Nunca se copian claves que
// describen datos (seed, cohorte, cursor de salud, logros) ni se pisan ajustes existentes.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { carryDeviceMeta } from '@/data/deviceMetaCarry'

const ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACC = `GymLabDB__${ID}`

const metaDb = async (name: string, rows: { key: string; value: string }[]) => {
  const d = new Dexie(name)
  d.version(1).stores({ meta: 'key' })
  await d.open()
  if (rows.length) await d.table('meta').bulkPut(rows)
  return d
}

const keysOf = async (d: Dexie) =>
  ((await d.table('meta').toArray()) as { key: string }[]).map(({ key }) => key).sort()

afterEach(async () => {
  for (const n of ['GymLabDB', ACC]) await Dexie.delete(n).catch(() => {})
})

describe('carryDeviceMeta', () => {
  it('copia solo las preferencias del dispositivo a la base de la cuenta', async () => {
    const anon = await metaDb('GymLabDB', [
      { key: 'settings', value: '{"language":"es"}' },
      { key: 'theme', value: 'dark' },
      { key: 'seedVersion', value: '34' },
      { key: 'healthLastSyncAt', value: '2026-12-01' },
      { key: 'profileName', value: 'Yves' },
      { key: 'accountCohort', value: '{}' },
    ])
    anon.close()
    const target = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, target)).toBe(2)
    expect(await keysOf(target)).toEqual(['settings', 'theme'])
    expect((await target.table('meta').get('settings'))?.value).toBe('{"language":"es"}')
    target.close()
  })

  it('no pisa ajustes que la cuenta ya tiene', async () => {
    const anon = await metaDb('GymLabDB', [{ key: 'settings', value: '{"language":"es"}' }])
    anon.close()
    const target = await metaDb(ACC, [{ key: 'settings', value: '{"language":"en"}' }])
    expect(await carryDeviceMeta(ID, target)).toBe(0)
    expect((await target.table('meta').get('settings'))?.value).toBe('{"language":"en"}')
    target.close()
  })

  it('sin cuenta activa no hace nada', async () => {
    const target = await metaDb(ACC, [])
    expect(await carryDeviceMeta(null, target)).toBe(0)
    expect(await target.table('meta').count()).toBe(0)
    target.close()
  })

  it('sin base anónima no hace nada ni la crea', async () => {
    const target = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, target)).toBe(0)
    expect(await Dexie.exists('GymLabDB')).toBe(false)
    target.close()
  })
})
