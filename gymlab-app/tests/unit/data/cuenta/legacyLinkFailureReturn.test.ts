// Propósito: F150 U7 L6 — tras un fallo previo a `linked` con decisión tomada, un arranque en frío con la cuenta inactiva sigue en la base anónima (no vuelve a abrir la cuenta vacía) y el reintento es el que retoma la cuenta.
// Cubre: F150 U7 (S1, S6, S8, L6) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkFailureReturn.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { applySessionWithLink } from '@/data/accountSessionLink'
import { writeLegacyLinkJournal } from '@/data/legacyLink/journal'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import type { AuthSession } from '@/domain/auth'

const USER = '33333333-3333-4333-8333-333333333333'
const NOW = '2026-12-31T10:00:00.000Z'
const SESSION: AuthSession = {
  userId: USER,
  email: 'fallo@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email',
}
const storage = () => {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}

const journalFailed = {
  accountId: USER,
  phase: 'failed' as const,
  decision: 'merge' as const,
  failedFrom: 'merging' as const,
  errorCode: 'merge_failed' as const,
  createdAt: NOW,
  updatedAt: NOW,
  probe: { status: 'ok' as const, hasData: true, totalCount: 4, liveCount: 4, tableCounts: { workouts: 4 }, probedAt: NOW },
}

beforeAll(() => {
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})
afterEach(async () => {
  await Dexie.delete('GymLabLinkJournal')
})

describe('F150 U7 L6 · fallo previo a linked vuelve a la base anónima', () => {
  it('con el diario en failed tras decidir no abre la cuenta en un arranque en frío', async () => {
    await writeLegacyLinkJournal(journalFailed)
    const written: Array<string | null> = []
    const reload = vi.fn()
    const outcome = await applySessionWithLink(SESSION, {
      currentAccountId: () => null,
      writeActiveAccountId: (id) => void written.push(id),
      reload,
      storage: storage(),
      accountsEnabled: () => true,
    })
    expect(outcome).toBe('pending')
    expect(written).toEqual([])
    expect(reload).not.toHaveBeenCalled()
  })

  it('un fallo del mismo diario ya en la cuenta sí permite abrirla al reintentar', async () => {
    await writeLegacyLinkJournal(journalFailed)
    const written: Array<string | null> = []
    const reload = vi.fn()
    const outcome = await applySessionWithLink(SESSION, {
      currentAccountId: () => USER,
      writeActiveAccountId: (id) => void written.push(id),
      reload,
      storage: storage(),
      accountsEnabled: () => true,
    })
    expect(outcome).toBe('unchanged')
    expect(written).toEqual([])
  })
})
