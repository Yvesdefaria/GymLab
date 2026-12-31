// Propósito: Las cuatro claves de contadores de logros viajan como meta sincronizada y, al bajar una versión más nueva de la misma clave, la unión por id no pierde los ids agregados por otro teléfono.
// Cubre: F150 U7 T3a (S13, S11) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/achievementCounterSync.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { SYNCED_META_KEYS } from '@/domain/metaKeys'
import {
  T0,
  T1,
  T2,
  makeWire,
  openAccount,
  outboxRows,
  pullTo,
  pushRemote,
  rowsOf,
  seedLocal,
  server,
} from '../../../helpers/sincronizacion/pullFixtures'

const metaWire = (
  key: string,
  value: unknown,
  updatedAt: string,
  clientUpdatedAt = T0,
) => {
  const wire = makeWire(
    'meta',
    key,
    { key, value: JSON.stringify(value), updatedAt },
    { client_updated_at: clientUpdatedAt },
  )
  return wire
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
})

describe('S13 · contadores de logros en la sincronización', () => {
  it('las cuatro claves son meta sincronizada', () => {
    for (const key of [
      'achievementCumulativeBase',
      'achievementPrBase',
      'achievementPolicyActivation',
      'achievementClaimsActivatedAt',
    ]) {
      expect(SYNCED_META_KEYS as readonly string[]).toContain(key)
    }
  })

  it('un teléfono nuevo recibe las cuatro claves con la primera descarga', async () => {
    const db = await openAccount()
    const srv = server()
    pushRemote(srv, [
      metaWire('achievementCumulativeBase', { 'sesiones-50': 0 }, T0),
      metaWire('achievementPrBase', { '5': 80 }, T0),
      metaWire('achievementPolicyActivation', { 'racha-7-dias': '2026-02-01' }, T0),
      metaWire('achievementClaimsActivatedAt', '2026-01-10', T0),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const meta = await rowsOf(db, 'meta')
    expect(meta.find((row) => row.key === 'achievementCumulativeBase')?.value).toBe(
      JSON.stringify({ 'sesiones-50': 0 }),
    )
    expect(meta.find((row) => row.key === 'achievementPrBase')?.value).toBe(
      JSON.stringify({ '5': 80 }),
    )
    expect(meta.find((row) => row.key === 'achievementPolicyActivation')?.value).toBe(
      JSON.stringify({ 'racha-7-dias': '2026-02-01' }),
    )
    expect(meta.find((row) => row.key === 'achievementClaimsActivatedAt')?.value).toBe(
      JSON.stringify('2026-01-10'),
    )
  })

  it('dos versiones con ids distintos en la misma base se unen por id: no se pierde el id del otro teléfono', async () => {
    const db = await openAccount()
    await seedLocal(db, 'meta', [
      {
        key: 'achievementCumulativeBase',
        value: JSON.stringify({ 'sesiones-50': 0, 'millon-total': 1000 }),
        updatedAt: T1,
      },
    ])
    const srv = server()
    pushRemote(
      srv,
      [
        metaWire(
          'achievementCumulativeBase',
          { 'sesiones-500': 20, 'sesiones-50': 10 },
          T2,
          T2,
        ),
      ],
    )
    // El servidor tenía una versión más nueva: gana en los ids comunes, pero se suma lo solo local.
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const row = (await rowsOf(db, 'meta')).find((r) => r.key === 'achievementCumulativeBase')
    const value = JSON.parse(String(row?.value)) as Record<string, number>
    expect(value).toEqual({
      'sesiones-500': 20,
      'millon-total': 1000,
      'sesiones-50': 10,
    })
    expect(await outboxRows(db)).toEqual([])
  })

  it('soltar la espera de la primera descarga escribe la marca de silencio para el historial', async () => {
    const db = await openAccount()
    const { startInitialPullHold, releaseInitialPullHold } = await import('@/data/sync/initialPullHold')
    await startInitialPullHold(db, T1)
    await releaseInitialPullHold(db, 'downloaded', T2)
    const row = (await db.table('syncState').get('achievementSilence')) as
      | { achievementSilentBefore?: string }
      | undefined
    expect(row?.achievementSilentBefore).toBe(T2)
  })

  it('con un pendiente local más nuevo se conserva su valor por id y se agregan los ids que faltaban', async () => {
    const db = await openAccount()
    await db.table('meta').put({
      key: 'achievementPrBase',
      value: JSON.stringify({ '5': 100 }),
      updatedAt: T1,
    } as never)
    // Forzar outbox local del meta (la captura real no corre con cuentas apagadas en tests).
    const entry = await db.table('syncOutbox').where('[tableName+recordKey]').equals(['meta', 'achievementPrBase']).first()
    if (!entry) {
      await db.table('syncOutbox').add({
        tableName: 'meta',
        recordKey: 'achievementPrBase',
        op: 'upsert',
        status: 'pending',
        clientUpdatedAt: T2,
        attempts: 0,
        createdAt: T2,
        sendId: 'local-send',
      } as never)
    } else {
      await db.table('syncOutbox').put({ ...(entry as object), clientUpdatedAt: T2 } as never)
    }
    const srv = server()
    pushRemote(srv, [metaWire('achievementPrBase', { '5': 80, '6': 150 }, T1, T1)])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const row = (await rowsOf(db, 'meta')).find((r) => r.key === 'achievementPrBase')
    expect(JSON.parse(String(row?.value))).toEqual({ '5': 100, '6': 150 })
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.recordKey === 'achievementPrBase')?.status).toBe('pending')
  })
})
