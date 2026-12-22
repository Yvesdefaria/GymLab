/// <reference types="node" />
// Propósito: T4 (S2) — módulos de cuentas dormidos: ninguno es alcanzable desde src/main.tsx; sin cuenta o con id malformado las bases son GymLabDB/GymLabBackup y deviceMetaCarry es no-op.
// Cubre: verificacion-cuentas-pre-merge T4 (S2) · Ejecutar: npx vitest run tests/integracion/accountsDormant.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const importSpecifiers = (source: string): string[] => {
  const text = stripComments(source)
  const specs: string[] = []
  const stat = /\b(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = stat.exec(text))) specs.push(match[1])
  const dyn = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dyn.exec(text))) specs.push(match[1])
  return specs
}

const resolveImport = (fromFile: string, spec: string): string | null => {
  const clean = spec.split('?')[0]
  let base: string
  if (clean.startsWith('@/')) base = path.join(SRC, clean.slice(2))
  else if (clean.startsWith('.')) base = path.resolve(path.dirname(fromFile), clean)
  else return null
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

const reachableFromMain = (): Set<string> => {
  const main = path.join(SRC, 'main.tsx')
  const seen = new Set<string>()
  const queue = [main]
  while (queue.length > 0) {
    const file = queue.shift()!
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.(ts|tsx|js|jsx)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const spec of importSpecifiers(text)) {
      const resolved = resolveImport(file, spec)
      if (resolved && !seen.has(resolved)) queue.push(resolved)
    }
  }
  return new Set(
    [...seen]
      .filter((file) => file.startsWith(SRC))
      .map((file) => path.relative(SRC, file).replace(/\\/g, '/')),
  )
}

const DORMANT_MODULES = [
  'data/accountSession.ts',
  'data/legacyWindowClock.ts',
  'data/sessionClock.ts',
  'domain/legacyWindow.ts',
  'domain/sessionValidity.ts',
  'data/repositories/dexie/accountCohortRepo.ts',
] as const

const memoryStorage = (value?: string) => {
  const values = new Map<string, string>()
  if (value !== undefined) values.set('gymlab.activeAccountId', value)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, v: string) => void values.set(key, v),
    removeItem: (key: string) => void values.delete(key),
  }
}

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.resetModules()
  await Dexie.delete('DormantTarget')
})

describe('T4 · módulos de cuentas inactivos', () => {
  it('ninguno de los módulos dormidos es alcanzable desde src/main.tsx (aviso F148)', () => {
    for (const relative of DORMANT_MODULES) {
      expect(existsSync(path.join(SRC, relative)), `falta ${relative}`).toBe(true)
    }
    const reachable = reachableFromMain()
    // El recorrido encontró la app real (no un parser vacío).
    expect(reachable.size).toBeGreaterThan(40)
    const offenders = DORMANT_MODULES.filter((relative) => reachable.has(relative))
    expect(
      offenders,
      `F148: módulo de cuentas alcanzable desde src/main.tsx; el login/cuentas no se publica todavía (verificacion-cuentas-pre-merge T4): ${offenders.join(', ')}`,
    ).toEqual([])
  })

  it('sin gymlab.activeAccountId las bases son exactamente GymLabDB/GymLabBackup', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.resetModules()
    const { db } = await import('@/data/repositories/dexie/db')
    const snap = await import('@/data/migrationSnapshot')
    const active = await import('@/data/activeAccount')
    expect(db.name).toBe('GymLabDB')
    expect(active.bootAccountId()).toBeNull()
    expect(snap.currentAppDbName()).toBe('GymLabDB')
    expect(snap.currentBackupDbName()).toBe('GymLabBackup')
  })

  it('con un id de cuenta malformado las bases siguen siendo GymLabDB/GymLabBackup', async () => {
    vi.stubGlobal('localStorage', memoryStorage('no-es-un-uuid'))
    vi.resetModules()
    const { db } = await import('@/data/repositories/dexie/db')
    const snap = await import('@/data/migrationSnapshot')
    const active = await import('@/data/activeAccount')
    expect(active.readActiveAccountId()).toBeNull()
    expect(active.bootAccountId()).toBeNull()
    expect(db.name).toBe('GymLabDB')
    expect(snap.currentAppDbName()).toBe('GymLabDB')
    expect(snap.currentBackupDbName()).toBe('GymLabBackup')
  })

  it('deviceMetaCarry es un no-op sin cuenta y con id malformado (ni copia ni marca)', async () => {
    for (const stored of [undefined, '../otra-cuenta']) {
      vi.stubGlobal('localStorage', memoryStorage(stored))
      vi.resetModules()
      const active = await import('@/data/activeAccount')
      const { carryDeviceMeta } = await import('@/data/deviceMetaCarry')
      const markerValues = new Map<string, string>()
      const marker = {
        getItem: (key: string) => markerValues.get(key) ?? null,
        setItem: (key: string, value: string) => void markerValues.set(key, value),
      }
      const target = new Dexie('DormantTarget')
      target.version(1).stores({ meta: 'key' })
      await target.open()
      expect(await carryDeviceMeta(active.bootAccountId(), target, marker)).toBe(0)
      expect(await target.table('meta').count()).toBe(0)
      expect(markerValues.size).toBe(0)
      target.close()
      await Dexie.delete('DormantTarget')
    }
  })
})
