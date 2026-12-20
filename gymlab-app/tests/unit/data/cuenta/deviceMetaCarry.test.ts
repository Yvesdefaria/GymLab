// Propósito: Al abrir por primera vez la base de una cuenta, las preferencias del dispositivo (idioma, consentimiento, tema…) pasan desde la base anónima para que la app no arranque con los valores por defecto.
// Cubre: carry device preferences into a new account database
// Plan del motor de identidad, Task 1: al abrir por primera vez la base de una cuenta, las
// preferencias del dispositivo (idioma, consentimiento, tema…) pasan desde la base anónima
// para que la app no arranque con los valores por defecto. Nunca se copian claves que
// describen datos (seed, cohorte, cursor de salud, logros) ni se pisan ajustes existentes.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { carryDeviceMeta, CARRIED_MARKER_PREFIX } from '@/data/deviceMetaCarry'

const ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACC = `GymLabDB__${ID}`

const metaDb = async (name: string, rows: { key: string; value: string }[]) => {
  const d = new Dexie(name)
  d.version(1).stores({ meta: 'key' })
  await d.open()
  if (rows.length) await d.table('meta').bulkPut(rows)
  return d
}

// Marca «ya trasladado» fuera de la base: sobrevive al reset de fábrica de la cuenta.
const store = new Map<string, string>()
const marker = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
}

const keysOf = async (d: Dexie) =>
  ((await d.table('meta').toArray()) as { key: string }[]).map(({ key }) => key).sort()

afterEach(async () => {
  store.clear()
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
    expect(await carryDeviceMeta(ID, target, marker)).toBe(2)
    expect(await keysOf(target)).toEqual(['settings', 'theme'])
    expect((await target.table('meta').get('settings'))?.value).toBe('{"language":"es"}')
    target.close()
  })

  it('no pisa ajustes que la cuenta ya tiene', async () => {
    const anon = await metaDb('GymLabDB', [{ key: 'settings', value: '{"language":"es"}' }])
    anon.close()
    const target = await metaDb(ACC, [{ key: 'settings', value: '{"language":"en"}' }])
    expect(await carryDeviceMeta(ID, target, marker)).toBe(0)
    expect((await target.table('meta').get('settings'))?.value).toBe('{"language":"en"}')
    target.close()
  })

  it('sin cuenta activa no hace nada', async () => {
    const target = await metaDb(ACC, [])
    expect(await carryDeviceMeta(null, target, marker)).toBe(0)
    expect(await target.table('meta').count()).toBe(0)
    target.close()
  })

  it('sin base anónima no hace nada ni la crea', async () => {
    const target = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, target, marker)).toBe(0)
    expect(await Dexie.exists('GymLabDB')).toBe(false)
    target.close()
  })

  it('traslada una sola vez: una preferencia borrada en la cuenta no vuelve en el siguiente arranque', async () => {
    const anon = await metaDb('GymLabDB', [{ key: 'theme', value: 'dark' }])
    anon.close()
    const first = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, first, marker)).toBe(1)
    await first.table('meta').delete('theme')
    first.close()
    const second = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, second, marker)).toBe(0)
    expect(await second.table('meta').count()).toBe(0)
    second.close()
  })

  it('tras borrar la base de la cuenta (reset de fábrica) no reinyecta las preferencias anónimas', async () => {
    const anon = await metaDb('GymLabDB', [{ key: 'settings', value: '{"language":"es"}' }])
    anon.close()
    const before = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, before, marker)).toBe(1)
    before.close()
    await Dexie.delete(ACC)
    const wiped = await metaDb(ACC, [])
    expect(await carryDeviceMeta(ID, wiped, marker)).toBe(0)
    expect(await wiped.table('meta').count()).toBe(0)
    wiped.close()
  })

  it('la marca es por cuenta y solo guarda el id', async () => {
    const target = await metaDb(ACC, [])
    await carryDeviceMeta(ID, target, marker)
    expect([...store.keys()]).toEqual([`${CARRIED_MARKER_PREFIX}${ID}`])
    target.close()
  })

  it('si el traslado falla no deja la marca, para reintentar en el próximo arranque', async () => {
    const anon = await metaDb('GymLabDB', [{ key: 'theme', value: 'dark' }])
    anon.close()
    const broken = new Dexie(ACC)
    broken.version(1).stores({ other: 'id' })
    await broken.open()
    await expect(carryDeviceMeta(ID, broken, marker)).rejects.toThrow()
    expect(store.size).toBe(0)
    broken.close()
  })
})

