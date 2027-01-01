// F103/T3: proveedor del seed no bloqueante. Mientras corre el arranque mínimo
// (Ajustes + idioma) no se pinta nada; apenas termina se monta la shell y el
// seed sigue en segundo plano. La UI lo lee con `useSeedingStatus()`.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { metaRepo, profileRepo } from '@/data/repositories/facades/meta'
import { SCHEMA_VERSION, SEED_VERSION } from '@/data/schemaInfo'
import { RESET_IN_PROGRESS_STORAGE_KEY } from '@/contracts/storage'
import { META_KEYS } from '@/domain/metaKeys'
import { SETTINGS_META_KEY, type AppSettings } from '@/domain/settings'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { applyLanguage } from '@/i18n'
import { logger } from '@/lib/logger'
import { SnapshotFailedGate } from '@/components/layout/SnapshotFailedGate'
import { downloadBackup } from '@/data/maintenance/delivery'
import { ensurePreMigrationSnapshot, exportInstalledDatabase } from '@/data/migrationSnapshot'
import { RESET_SETTLE_MS, resetJournalExists, settleReset } from '@/data/maintenance/resetJournal'
import { carryDeviceMetaToActiveDb } from '@/data/accountBoot'
import { createSeedingStore, type SeedingDeps, type SeedingState } from './seedingStore'

// F148.8: un reset cortado a mitad de borrado se completa antes de abrir ninguna base
// (la copia previa es el primer acceso a Dexie). Sin marca no se importa nada extra.
const recoverInterruptedReset = async (): Promise<void> => {
  let marked = false
  try {
    marked = localStorage.getItem(RESET_IN_PROGRESS_STORAGE_KEY) !== null
  } catch {
    marked = false
  }
  if (!(await resetJournalExists()) && !marked) return
  let reload = false
  try {
    const { completeInterruptedReset } = await import('@/data/maintenance/resetRecovery')
    reload = (await completeInterruptedReset()).reload
  } catch (error) {
    logger.error('boot', 'no se pudo completar el reset interrumpido', { error })
  }
  if (reload) {
    window.location.reload()
    // La página se va: seguir abriría bases con las claves viejas ya leídas en memoria.
    await new Promise<never>(() => undefined)
  }
  setTimeout(() => {
    settleReset().catch((error: unknown) => {
      logger.error('boot', 'no se pudo cerrar la marca del reset', { error })
    })
  }, RESET_SETTLE_MS)
}

// Deps reales: el fast path no importa el chunk del reseeder (mismo criterio
// que el providers bloqueante anterior).
const defaultDeps: SeedingDeps = {
  // `db.verno` es la versión declarada por el código y no abre la base.
  ensureSnapshot: async () => {
    await recoverInterruptedReset()
    return ensurePreMigrationSnapshot(SCHEMA_VERSION)
  },
  // Con cuenta activa, la primera apertura de su base hereda idioma, consentimiento y tema.
  carryDeviceMeta: async () => {
    await carryDeviceMetaToActiveDb()
  },
  loadSettings: () => metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {}),
  applyLanguage: async (lang) => {
    // El copy EN del vínculo viaja fuera del locale EN; se descarga en paralelo con
    // el idioma para que la hoja de guardado esté completa al primer paint.
    if (lang === 'en' && accountsUiEnabled()) {
      const linkCopy = import('@/i18n/linkCopy')
        .then((m) => m.ensureEnLinkCopy())
        .catch(() => undefined)
      await Promise.all([applyLanguage(lang), linkCopy])
      return
    }
    await applyLanguage(lang)
  },
  isSeedCurrent: async () => (await metaRepo.get(META_KEYS.seedVersion))?.value === SEED_VERSION,
  ensureProfile: async () => {
    await profileRepo.ensure()
  },
  runReseed: async () => {
    const { ensureSeeded } = await import('@/data/seed/reseeder')
    await ensureSeeded()
  },
  logError: (message, error) => logger.error('boot', message, { error }),
}

// `prepare` espera a que el seed termine (ready o error) reutilizando la corrida
// en vuelo: lo usa la UI que necesita el catálogo completo (p. ej. el import CSV).
type SeedingContextValue = Pick<SeedingState, 'status' | 'error'> & {
  prepare: () => Promise<void>
  retry: () => void
}

const SeedingContext = createContext<SeedingContextValue | null>(null)

export const SeedingProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => createSeedingStore(defaultDeps))
  const [state, setState] = useState<SeedingState>(() => store.getState())

  useEffect(() => {
    const unsubscribe = store.subscribe(() => setState(store.getState()))
    void store.prepare()
    return unsubscribe
  }, [store])

  // Arranque mínimo en curso: evita pintar la shell con el idioma equivocado.
  if (!state.booted) return null

  // Sin copia previa no se monta ningún hijo: cualquiera que lea Dexie abriría la base y
  // migraría sin respaldo. El gate solo usa i18n.
  if (state.blocked) {
    return (
      <SnapshotFailedGate
        onRetry={store.retry}
        onContinue={() => void store.continueWithoutSnapshot()}
        exportInstalled={exportInstalledDatabase}
        download={downloadBackup}
      />
    )
  }

  return (
    <SeedingContext.Provider
      value={{ status: state.status, error: state.error, prepare: store.prepare, retry: store.retry }}
    >
      {children}
    </SeedingContext.Provider>
  )
}

export const useSeedingStatus = (): SeedingContextValue => {
  const value = useContext(SeedingContext)
  if (!value) throw new Error('useSeedingStatus requiere <SeedingProvider>')
  return value
}
