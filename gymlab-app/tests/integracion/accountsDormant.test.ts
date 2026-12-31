// @vitest-environment jsdom
/// <reference types="node" />
// Propósito: T4 (S2) + F148.7 S3 — lo no cableado sigue dormido; la UI legacy está tras un interruptor apagado y con el interruptor apagado no monta nada ni escribe meta de cuentas.
// Cubre: verificacion-cuentas-pre-merge T4 (S2), F148.7 S1–S3 · Ejecutar: npx vitest run tests/integracion/accountsDormant.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src')

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

// Solo imports estáticos: los dinámicos (`import()` lazy) quedan fuera del grafo de
// arranque, que es lo que no debe cargarse con el interruptor apagado.
const staticImportSpecifiers = (source: string): string[] => {
  const text = stripComments(source)
  const specs: string[] = []
  const stat = /\b(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = stat.exec(text))) specs.push(match[1])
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

const staticallyReachableFromMain = (): Set<string> => {
  const main = path.join(SRC, 'main.tsx')
  const seen = new Set<string>()
  const queue = [main]
  while (queue.length > 0) {
    const file = queue.shift()!
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.(ts|tsx|js|jsx)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const spec of staticImportSpecifiers(text)) {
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

// F148.4 T2: auth y accountSession quedaron cableados detrás del interruptor (provider
// lazy). Siguen fuera del grafo estático de arranque; con el interruptor apagado no se
// cargan (lo prueba el test de runtime de abajo).
const LAZY_AUTH_MODULES = [
  'data/accountSession.ts',
  'data/repositories/authRepo.ts',
  'hooks/AuthProvider.tsx',
  'hooks/authContext.ts',
  'components/account/AuthGate.tsx',
  // F149.1: puerta de arranque y cableado de cohorte, también lazy detrás del interruptor.
  'domain/bootGate.ts',
  'data/bootGate.ts',
  'data/bootGateLinked.ts',
  'hooks/useBootGate.ts',
  'components/account/BootGate.tsx',
  'components/account/LoginWall.tsx',
  // F149.2: revalidación de la sesión (marca por cuenta, guardia y avisos), lazy tras el interruptor.
  'data/sessionRevalidation.ts',
  'hooks/useSessionRevalidation.ts',
  'components/account/SessionValidityProvider.tsx',
  'components/account/SessionMoreNotice.tsx',
  'components/account/SessionHomeLine.tsx',
  // F150 U4/U5: motores de subida y bajada, runtime, adaptador RPC y puerto del reset,
  // detras del interruptor (sin entrar al grafo estatico de arranque).
  'data/sync/push.ts',
  'data/sync/pull.ts',
  'data/sync/runtime.ts',
  'data/sync/transportError.ts',
  'data/sync/supabaseTransport.ts',
  'data/sync/resetUploadPort.ts',
  // F150 U6: programador de ciclos, puente de estado, línea de estado y host,
  // diferidos tras el interruptor (sin sesión no se importa nada de sync).
  'domain/syncSchedule.ts',
  'domain/syncStatus.ts',
  'data/sync/scheduler.ts',
  'data/sync/statusBus.ts',
  'data/sync/statusSource.ts',
  'data/sync/outboxWatch.ts',
  'data/sync/retryFailed.ts',
  'hooks/useSyncStatus.ts',
  'hooks/useSyncScheduler.ts',
  'components/account/SyncHost.tsx',
  'components/account/SyncStatusLine.tsx',
  // F150 U7: vínculo de datos del teléfono, diferido tras el interruptor.
  'data/accountSessionLink.ts',
  'data/legacyLink/engine.ts',
  'data/legacyLink/journal.ts',
  'data/legacyLink/probe.ts',
  'data/legacyLink/safetyCopy.ts',
  'data/legacyLink/browserStorageMove.ts',
  'data/legacyLink/firstUpload.ts',
  'data/legacyLink/view.ts',
  'data/legacyLink/anonDb.ts',
  'data/legacyLink/accountBoot.ts',
  'hooks/LegacyLinkProvider.tsx',
  'hooks/legacyLinkContext.ts',
] as const

// F148.7: estos módulos quedaron detrás del interruptor apagado; el contrato ya no
// es «no importado» sino «interruptor en falso + nada montado/escrito al arrancar».
const WIRED_LEGACY_MODULES = [
  'data/legacyWindowClock.ts',
  'data/sessionClock.ts',
  'data/repositories/dexie/accountCohortRepo.ts',
  'data/readOnlyLegacyWindow.ts',
  'domain/legacyWindow.ts',
  'domain/legacyWindowGrace.ts',
  'domain/legacyWindowNotices.ts',
  'domain/sessionValidity.ts',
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
  it('auth y accountSession no entran al grafo estático de arranque: solo cuelgan de imports lazy', () => {
    for (const relative of LAZY_AUTH_MODULES) {
      expect(existsSync(path.join(SRC, relative)), `falta ${relative}`).toBe(true)
    }
    const reachable = staticallyReachableFromMain()
    // El recorrido encontró la app real (no un parser vacío).
    expect(reachable.size).toBeGreaterThan(40)
    const offenders = LAZY_AUTH_MODULES.filter((relative) => reachable.has(relative))
    expect(
      offenders,
      `F148: módulo de auth en el grafo estático de arranque: ${offenders.join(', ')}`,
    ).toEqual([])
  })

  it('F148.7 S3: el interruptor de la UI legacy está apagado en la fuente y no depende de variables de entorno', () => {
    const flags = stripComments(readFileSync(path.join(SRC, 'contracts/featureFlags.ts'), 'utf8'))
    expect(flags).toMatch(/export const ACCOUNTS_UI_ENABLED = false\b/)
    expect(flags).not.toMatch(/import\.meta\.env\.(VITE_|)[A-Z0-9_]*ACCOUNT/i)
    // El override de desarrollo está guardado por import.meta.env.DEV (ver featureFlags.test).
    expect(flags).toMatch(/import\.meta\.env\.DEV/)
    for (const relative of WIRED_LEGACY_MODULES) {
      expect(existsSync(path.join(SRC, relative)), `falta ${relative}`).toBe(true)
    }
  })

  // El home se carga en lazy: con la suite completa en paralelo la espera supera
  // los 5 s por contención; el margen es amplio, las aserciones no cambian.
  it('F148.7 S3: con el interruptor apagado el AppShell no monta UI legacy ni lee/escribe la cohorte o el almacenamiento legacy', async () => {
    vi.resetModules()
    const legacyStorageWrites: string[] = []
    const sessionValidatedWrites: string[] = []
    const values = new Map<string, string>()
    const memory = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key.includes('legacy')) legacyStorageWrites.push(key)
        if (key.startsWith('gymlab.sessionValidated.')) sessionValidatedWrites.push(key)
        values.set(key, value)
      },
      removeItem: (key: string) => void values.delete(key),
      clear: () => values.clear(),
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() {
        return values.size
      },
    }
    vi.stubGlobal('localStorage', memory)
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      })),
    )
    window.localStorage.clear()

    // F148.4 T1: con el interruptor apagado ni el repo de auth ni el SDK de Supabase se cargan al arrancar.
    let authRepoLoaded = false
    let supabaseSdkLoaded = false
    let bootGateLoaded = false
    vi.doMock('@/data/bootGate', () => {
      bootGateLoaded = true
      return { createBootGateResolver: () => ({}), defaultBootGateDeps: {} }
    })
    vi.doMock('@/data/repositories/authRepo', () => {
      authRepoLoaded = true
      return { authRepo: {}, createSupabaseAuthRepository: () => ({}) }
    })
    vi.doMock('@supabase/supabase-js', () => {
      supabaseSdkLoaded = true
      return { createClient: () => ({}) }
    })
    // F148.4 T3: el plugin de almacenamiento seguro y el listener appUrlOpen de auth
    // tampoco se tocan al arrancar con el interruptor apagado.
    let secureStoragePluginLoaded = false
    vi.doMock('@aparajita/capacitor-secure-storage', () => {
      secureStoragePluginLoaded = true
      return {
        SecureStorage: {
          getItem: async () => null,
          setItem: async () => undefined,
          removeItem: async () => undefined,
        },
      }
    })
    const appEvents: string[] = []
    vi.doMock('@capacitor/app', () => ({
      App: {
        addListener: async (event: string) => {
          appEvents.push(event)
          return { remove: async () => undefined }
        },
        getLaunchUrl: async () => undefined,
      },
    }))

    const fixture = {
      app: 'GymLab',
      version: 1,
      exportedAt: 'x',
      tables: {},
    }
    vi.doMock('@/data/migrationSnapshot', () => ({
      APP_DB_NAME: 'GymLabDB',
      BACKUP_DB_NAME: 'GymLabBackup',
      MAX_SNAPSHOTS: 2,
      ensurePreMigrationSnapshot: async () => 'none',
      listSnapshots: async () => [],
      latestSnapshot: async () => null,
      exportInstalledDatabase: async () => fixture,
      snapshotToBackupFile: () => fixture,
    }))
    vi.doMock('@/data/seed/reseeder', () => ({ ensureSeeded: async () => {} }))
    vi.doMock('@/hooks/usePhotoRestore', () => ({ usePhotoRestore: () => {} }))
    vi.doMock('@/components/onboarding/Onboarding', () => ({ Onboarding: () => null }))
    vi.doMock('@/app/router', async () => {
      const React = await import('react')
      const { MemoryRouter, Routes, Route } = await import('react-router-dom')
      const { AppShell } = await import('@/components/layout/AppShell')
      const EntrenarPage = React.lazy(() =>
        import('@/pages/EntrenarPage').then((m) => ({ default: m.EntrenarPage })),
      )
      const MasPage = React.lazy(() =>
        import('@/pages/MasPage').then((m) => ({ default: m.MasPage })),
      )
      return {
        AppRouter: () =>
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/'] },
            React.createElement(
              Routes,
              null,
              React.createElement(
                Route,
                { element: React.createElement(AppShell) },
                React.createElement(Route, {
                  index: true,
                  element: React.createElement(EntrenarPage),
                }),
                React.createElement(Route, {
                  path: 'mas',
                  element: React.createElement(MasPage),
                }),
              ),
            ),
          ),
      }
    })

    const { db } = await import('@/data/repositories/dexie/db')
    const { accountCohortRepo } = await import('@/data/repositories/dexie/accountCohortRepo')
    const getStored = vi.spyOn(accountCohortRepo, 'getStored')
    const decideOnce = vi.spyOn(accountCohortRepo, 'decideOnce')
    const metaPut = vi.spyOn(db.meta, 'put')

    const React = await import('react')
    const { render, screen, cleanup, fireEvent, within } = await import('@testing-library/react')
    const { default: App } = await import('@/App')
    const noLegacyUi = () => {
      expect(screen.queryByText(/Guarda tus datos en tu cuenta/i)).toBeNull()
      expect(screen.queryByText(/Save your data to your account/i)).toBeNull()
      expect(screen.queryByText(/Quedan \d+ días/i)).toBeNull()
      expect(screen.queryByText(/days left to save your data/i)).toBeNull()
      expect(screen.queryByText(/solo lectura/i)).toBeNull()
      expect(screen.queryByText(/read-only/i)).toBeNull()
    }
    try {
      render(React.createElement(App))
      await screen.findByText(/No progress yet|Sin progreso todavía/, {}, { timeout: 20_000 })
      noLegacyUi()

      fireEvent.click(
        within(screen.getByRole('navigation')).getByRole('link', { name: /More|Más/ }),
      )
      await screen.findByRole('heading', { level: 1, name: /^(More|Más)$/ }, { timeout: 20_000 })
      noLegacyUi()

      expect(getStored).not.toHaveBeenCalled()
      expect(decideOnce).not.toHaveBeenCalled()
      expect(authRepoLoaded).toBe(false)
      expect(supabaseSdkLoaded).toBe(false)
      expect(bootGateLoaded).toBe(false)
      expect(secureStoragePluginLoaded).toBe(false)
      expect(appEvents).not.toContain('appUrlOpen')
      const cohortWrites = metaPut.mock.calls
        .map(([row]) => row.key)
        .filter((key) => key === 'accountCohort')
      expect(cohortWrites).toEqual([])
      expect(legacyStorageWrites).toEqual([])
      expect(sessionValidatedWrites).toEqual([])
    } finally {
      cleanup()
      metaPut.mockRestore()
      getStored.mockRestore()
      decideOnce.mockRestore()
      vi.restoreAllMocks()
      if (db.isOpen()) db.close()
      await Dexie.delete('GymLabDB')
      vi.doUnmock('@/data/migrationSnapshot')
      vi.doUnmock('@/data/seed/reseeder')
      vi.doUnmock('@/hooks/usePhotoRestore')
      vi.doUnmock('@/components/onboarding/Onboarding')
      vi.doUnmock('@/app/router')
      vi.doUnmock('@/data/repositories/authRepo')
      vi.doUnmock('@/data/bootGate')
      vi.doUnmock('@supabase/supabase-js')
      vi.doUnmock('@aparajita/capacitor-secure-storage')
      vi.doUnmock('@capacitor/app')
      vi.resetModules()
    }
  }, 45_000)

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
