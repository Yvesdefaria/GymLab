// Propósito: Reset de fábrica (F112, 112.1): orden congelado (D4), las 30 tablas reales del schema, claves exactas de storage y comportamiento ante fallos.
// Cubre: F112
// Reset de fábrica (F112, 112.1): orden congelado (D4), las 30 tablas reales del
// schema, claves exactas de storage y comportamiento ante fallos. Deps dobles;
// del `db` real solo se lee `db.tables` (no requiere IndexedDB).
// El reset de los stores en memoria vive en store/resetStores (F144.4) y se prueba ahí.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BACKUP_DB_NAME } from '@/data/migrationSnapshot'
import { SYNC_STATE_TABLES } from '@/domain/sync'

// Los stores persisten al cargar el módulo: en node hace falta un localStorage
// en memoria ANTES de importar factoryReset.ts (patrón activeWorkoutStore.test.ts).
const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
  removeItem: (key: string) => {
    memory.delete(key)
  },
  clear: () => {
    memory.clear()
  },
})

// Backend de notificaciones controlable (R3-NOTIFY-BACKEND): el dep default debe
// ser best-effort total, incluso si el módulo del backend rechaza al adquirirse.
const notificationsBackend = vi.hoisted(() => ({
  getBackend: vi.fn(),
}))
vi.mock('@/data/localNotificationsBackend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/data/localNotificationsBackend')>()),
  getLocalNotificationsBackend: notificationsBackend.getBackend,
}))

import type { FactoryResetDeps } from '@/data/maintenance/reset'

const { db } = await import('@/data/repositories/dexie/db')
const {
  defaultDeps,
  performFactoryReset,
  RESET_LOCAL_STORAGE_KEYS,
  RESET_NOTIFICATION_IDS,
  RESET_SESSION_STORAGE_KEYS,
} = await import('@/data/maintenance/reset')

// Fase 160 T6: dueños de cada clave de storage. Cada uno exporta su constante (derivada de
// STORAGE_KEYS); el reset se compara contra estas constantes y no contra literales copiados
// acá, así renombrar la clave del dueño sin actualizar el registro/reset hace fallar el test.
const { STORAGE_KEYS, STORAGE_KEY_POLICY } = await import('@/contracts/storage')
const { ACTIVE_WORKOUT_STORAGE_KEY } = await import('@/store/activeWorkout/persistence')
const { GOALS_STORAGE_KEY } = await import('@/store/goalStore')
const { EQUIPMENT_STORAGE_KEY } = await import('@/store/equipmentStore')
const { PLANNER_STORAGE_KEY } = await import('@/store/plannerStore')
const { ROUTINE_DRAFT_STORAGE_KEY } = await import('@/store/routineDraftStore')
const { THEME_STORAGE_KEY, PALETTE_STORAGE_KEY } = await import('@/hooks/useTheme')
const { RECENT_CALCULATORS_STORAGE_KEY } = await import('@/components/calculators/catalog')
const { PENDING_PHOTO_ANGLE_STORAGE_KEY } = await import('@/lib/photoCapture')
const { ACTIVE_ACCOUNT_STORAGE_KEY } = await import('@/data/activeAccount')
const { SESSION_CLOCK_HIGHEST_KEY } = await import('@/data/sessionClock')
const { LOG_FLAG_KEY } = await import('@/contracts/logger')
const { CARRIED_MARKER_PREFIX } = await import('@/data/deviceMetaCarry')
const { LEGACY_LINKED_STORAGE_KEY } = await import('@/data/bootGateLinked')
const { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } = await import('@/lib/liveHeartRateCaptureStorage')

type StorageKey = keyof typeof STORAGE_KEYS

// main.tsx no se puede importar (monta React al cargar): su clave se valida por fuente
// más abajo y acá se usa la entrada del registro que ese archivo referencia.
const STORAGE_OWNER_KEYS: readonly { key: StorageKey; value: string; owner: string }[] = [
  { key: 'activeWorkout', value: ACTIVE_WORKOUT_STORAGE_KEY, owner: 'store/activeWorkout/persistence.ts' },
  { key: 'goals', value: GOALS_STORAGE_KEY, owner: 'store/goalStore.ts' },
  { key: 'equipment', value: EQUIPMENT_STORAGE_KEY, owner: 'store/equipmentStore.ts' },
  { key: 'theme', value: THEME_STORAGE_KEY, owner: 'hooks/useTheme.ts' },
  { key: 'palette', value: PALETTE_STORAGE_KEY, owner: 'hooks/useTheme.ts' },
  { key: 'recentCalculators', value: RECENT_CALCULATORS_STORAGE_KEY, owner: 'components/calculators/catalog.ts' },
  { key: 'pendingPhotoAngle', value: PENDING_PHOTO_ANGLE_STORAGE_KEY, owner: 'lib/photoCapture.ts' },
  { key: 'routineDraft', value: ROUTINE_DRAFT_STORAGE_KEY, owner: 'store/routineDraftStore.ts' },
  { key: 'plannerConfig', value: PLANNER_STORAGE_KEY, owner: 'store/plannerStore.ts' },
  { key: 'preloadReload', value: STORAGE_KEYS.preloadReload, owner: 'main.tsx' },
  { key: 'activeAccountId', value: ACTIVE_ACCOUNT_STORAGE_KEY, owner: 'data/activeAccount.ts' },
  { key: 'sessionClockHighest', value: SESSION_CLOCK_HIGHEST_KEY, owner: 'data/sessionClock.ts' },
  { key: 'debug', value: LOG_FLAG_KEY, owner: 'contracts/logger.ts' },
  { key: 'deviceMetaCarriedPrefix', value: CARRIED_MARKER_PREFIX, owner: 'data/deviceMetaCarry.ts' },
  { key: 'legacyPopupsSeen', value: STORAGE_KEYS.legacyPopupsSeen, owner: 'hooks/useLegacyWindow.ts' },
  { key: 'devAccountsUi', value: STORAGE_KEYS.devAccountsUi, owner: 'contracts/featureFlags.ts' },
  { key: 'legacyLinked', value: LEGACY_LINKED_STORAGE_KEY, owner: 'data/bootGateLinked.ts' },
  { key: 'sessionValidatedPrefix', value: STORAGE_KEYS.sessionValidatedPrefix, owner: 'data/sessionRevalidation.ts' },
  { key: 'liveHeartRateCapture', value: LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, owner: 'lib/liveHeartRateCaptureStorage.ts' },
  { key: 'legacyGraceFirstFailure', value: STORAGE_KEYS.legacyGraceFirstFailure, owner: 'data/legacyGrace.ts' },
]

// Las 33 tablas del schema Dexie. El orden replica la declaración de
// db.ts (referencia de auditoría); las aserciones comparan como conjunto (sort),
// así que el orden de esta lista no es normativo. El harness de abajo construye
// las tablas en este orden para ejercitar el wipe sin IndexedDB.
const EXPECTED_TABLES = [
  'exercises',
  'routines',
  'routineDays',
  'routineItems',
  'workouts',
  'workoutSets',
  'papers',
  'guides',
  'profile',
  'activeProgram',
  'prs',
  'exerciseAlias',
  'meta',
  'socialProfiles',
  'posts',
  'postMedia',
  'bodyWeight',
  'dailySteps',
  'exerciseNotes',
  'bodyMeasurements',
  'skinfolds',
  'sessionJournals',
  'benchmarkResults',
  'foods',
  'mealEntries',
  'supplements',
  'progressPhotos',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
  'wearableDays',
  'wearableSessions',
  'workoutHeartRates',
  ...SYNC_STATE_TABLES,
]

const makeHarness = () => {
  const events: string[] = []
  const cleared: string[] = []
  let inTransaction = false
  const tables = EXPECTED_TABLES.map((name) => ({
    name,
    clear: async () => {
      // Toda limpieza debe ocurrir dentro de la transacción única.
      if (!inTransaction) events.push(`clear-outside-transaction:${name}`)
      cleared.push(name)
    },
  }))
  const deps: FactoryResetDeps = {
    cancelNotifications: async (ids) => {
      events.push(`notifications:${ids.join(',')}`)
    },
    resetStores: () => events.push('stores'),
    transaction: async (scope) => {
      events.push('transaction:begin')
      inTransaction = true
      try {
        await scope()
      } finally {
        inTransaction = false
      }
      events.push('transaction:end')
    },
    getTables: () => tables,
    deleteBackups: async () => {
      events.push('backups')
    },
    clearStorage: () => events.push('storage'),
    reload: () => events.push('reload'),
  }
  return { deps, events, cleared }
}

describe('performFactoryReset', () => {
  beforeEach(() => {
    memory.clear()
    notificationsBackend.getBackend.mockReset()
  })

  it('ejecuta el wipe en el orden congelado (D4)', async () => {
    const h = makeHarness()
    await performFactoryReset(h.deps)
    expect(h.events).toEqual([
      'notifications:9601,9602,9603,9604',
      'transaction:begin',
      'transaction:end',
      'backups',
      'stores',
      'storage',
      'reload',
    ])
  })

  it('si borrar las copias previas falla, el reset sigue igual', async () => {
    const h = makeHarness()
    h.deps.deleteBackups = async () => {
      throw new Error('blocked')
    }
    await performFactoryReset(h.deps)
    expect(h.events.slice(-3)).toEqual(['stores', 'storage', 'reload'])
  })

  it('si borrar las copias previas falla, registra el error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const h = makeHarness()
    const cause = new Error('blocked')
    h.deps.deleteBackups = async () => {
      throw cause
    }
    await performFactoryReset(h.deps)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledWith('No se pudieron borrar las copias previas a la actualización', cause)
    error.mockRestore()
  })

  it('si borrar las copias previas no termina en 3 s, registra el tope y el reset sigue', async () => {
    vi.useFakeTimers()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const h = makeHarness()
      h.deps.deleteBackups = () => new Promise<void>(() => {})
      const done = performFactoryReset(h.deps)
      await vi.advanceTimersByTimeAsync(3000)
      await done
      expect(h.events.slice(-3)).toEqual(['stores', 'storage', 'reload'])
      expect(error).toHaveBeenCalledTimes(1)
      expect(error).toHaveBeenCalledWith(
        'No se pudieron borrar las copias previas a la actualización',
        new Error('deleteBackups timed out after 3000 ms'),
      )
    } finally {
      error.mockRestore()
      vi.useRealTimers()
    }
  })

  it('si borrar las copias previas sale bien, no registra nada', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await performFactoryReset(makeHarness().deps)
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('deleteBackups por defecto elimina la base de copias previas (Q10)', async () => {
    const backup = new Dexie(BACKUP_DB_NAME)
    backup.version(1).stores({ snapshots: '++id' })
    await backup.open()
    await backup.table('snapshots').add({ tables: { workouts: [{ id: 1 }] } })
    backup.close()
    expect(await Dexie.exists(BACKUP_DB_NAME)).toBe(true)
    await defaultDeps.deleteBackups()
    expect(await Dexie.exists(BACKUP_DB_NAME)).toBe(false)
  })

  it('limpia dentro de una única transacción las 33 tablas reales de Dexie', async () => {
    const h = makeHarness()
    await performFactoryReset(h.deps)
    // La verdad de runtime: db.tables (nunca ALL_TABLES, que es del backup).
    expect(db.tables.map((t) => t.name).sort()).toEqual([...EXPECTED_TABLES].sort())
    expect(h.cleared.slice().sort()).toEqual([...EXPECTED_TABLES].sort())
    expect(h.events.filter((e) => e.startsWith('clear-outside-transaction'))).toEqual([])
  })

  it('usa los ids de notificación y las claves de storage exactas', async () => {
    const h = makeHarness()
    await performFactoryReset(h.deps)
    expect(RESET_NOTIFICATION_IDS).toEqual([9601, 9602, 9603, 9604])
    expect(RESET_LOCAL_STORAGE_KEYS).toEqual([
      'gymLab-activeWorkout',
      'gymlab-goals',
      'gymlab-equipment',
      'gymlab.theme',
      'gymlab.palette',
      'gymlab.recentCalculators',
      'gymlab-pending-photo-angle',
      'gymLab-routineDraft',
      'gymLab-plannerConfig',
      'gymlab.legacyPopupsSeen',
      'gymlab.legacyLinked',
      'gymlab.liveHeartRateCapture',
      'gymlab.legacyGraceFirstFailure',
    ])
    expect(RESET_SESSION_STORAGE_KEYS).toEqual(['gymLab-preloadReload'])
  })

  it('cada dueño usa la clave de su entrada del registro y no falta ninguno', () => {
    expect(STORAGE_OWNER_KEYS.map(({ key }) => key).sort()).toEqual(Object.keys(STORAGE_KEYS).sort())
    for (const { key, value, owner } of STORAGE_OWNER_KEYS) {
      expect(value, `${owner} → ${key}`).toBe(STORAGE_KEYS[key])
    }
  })

  it('las listas de reset son las claves de los dueños cuya política pide reset', () => {
    const ownerResetKeys = (area: 'local' | 'session'): string[] =>
      STORAGE_OWNER_KEYS.filter(({ key }) => {
        const policy = STORAGE_KEY_POLICY[key]
        return policy.area === area && policy.onReset
      }).map(({ value }) => value)
    expect(RESET_LOCAL_STORAGE_KEYS).toEqual(ownerResetKeys('local'))
    expect(RESET_SESSION_STORAGE_KEYS).toEqual(ownerResetKeys('session'))
  })

  it('las claves de dueños que no se resetean quedan fuera de las listas de reset', () => {
    const notReset = STORAGE_OWNER_KEYS.filter(({ key }) => !STORAGE_KEY_POLICY[key].onReset).map(
      ({ value }) => value,
    )
    expect(notReset.sort()).toEqual([
      'gymlab.activeAccountId',
      'gymlab.debug',
      'gymlab.dev.accountsUi',
      'gymlab.deviceMetaCarried.',
      'gymlab.sessionClockHighest',
      'gymlab.sessionValidated.',
    ])
    const allReset = new Set<string>([...RESET_LOCAL_STORAGE_KEYS, ...RESET_SESSION_STORAGE_KEYS])
    for (const value of notReset) expect(allReset.has(value), value).toBe(false)
  })

  it('main.tsx usa la entrada del registro para la clave de sesión de precarga', () => {
    const main = readFileSync(join(process.cwd(), 'src/main.tsx'), 'utf8')
    const calls = [...main.matchAll(/sessionStorage\.(?:getItem|setItem)\(([^,)]+)/g)].map((m) =>
      m[1].trim(),
    )
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(call).toBe('STORAGE_KEYS.preloadReload')
  })

  // R3-PARTIAL-WIPE: los stores se resetean recién DESPUÉS de la transacción; un
  // fallo del wipe no debe dejar nada a medias (el reintento parte del mismo estado).
  it('si la transacción falla no se toca nada (ni stores, ni storage, ni reload)', async () => {
    const h = makeHarness()
    h.deps.transaction = async () => {
      throw new Error('boom')
    }
    await expect(performFactoryReset(h.deps)).rejects.toThrow('boom')
    expect(h.events).not.toContain('stores')
    expect(h.events).not.toContain('storage')
    expect(h.events).not.toContain('reload')
  })

  it('si cancelar notificaciones falla no toca la DB (aborta antes)', async () => {
    const h = makeHarness()
    h.deps.cancelNotifications = async () => {
      throw new Error('sin permiso')
    }
    await expect(performFactoryReset(h.deps)).rejects.toThrow('sin permiso')
    expect(h.events).not.toContain('stores')
    expect(h.events).not.toContain('transaction:begin')
  })

  // R3-NOTIFY-BACKEND: en el dep default la cancelación es best-effort total —
  // adquisición del backend incluida — para que una notificación no bloquee el
  // reset (consistente con clearStorage). El test de arriba sigue vigente: con
  // deps inyectadas, un cancel que lanza sí aborta.
  it('cancelNotifications resuelve aunque getLocalNotificationsBackend rechace', async () => {
    notificationsBackend.getBackend.mockRejectedValueOnce(new Error('sin plugin'))
    await expect(defaultDeps.cancelNotifications([9601])).resolves.toBeUndefined()
  })

  it('cancelNotifications resuelve aunque un cancel rechace e intenta todos los ids', async () => {
    const cancel = vi.fn().mockRejectedValue(new Error('sin permiso'))
    notificationsBackend.getBackend.mockResolvedValueOnce({ cancel })
    await expect(defaultDeps.cancelNotifications([9601, 9602])).resolves.toBeUndefined()
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledWith(9601)
    expect(cancel).toHaveBeenCalledWith(9602)
  })

  // R3-CLEAR-STORAGE-RELOAD: un storage que lanza no puede bloquear el wipe (la DB ya
  // quedó wipeada en el paso 3; el reload DEBE ocurrir igual).
  it('clearStorage es best-effort: un storage que lanza no rompe el reset', () => {
    const boom = () => {
      throw new Error('storage bloqueado')
    }
    vi.stubGlobal('window', {
      localStorage: { removeItem: boom },
      sessionStorage: { removeItem: boom },
    })
    try {
      expect(() => defaultDeps.clearStorage()).not.toThrow()
    } finally {
      // Solo el stub de este test: el localStorage del archivo queda como estaba.
      vi.unstubAllGlobals()
    }
  })
})
