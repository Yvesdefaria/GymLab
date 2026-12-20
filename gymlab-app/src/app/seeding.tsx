// F103/T3: proveedor del seed no bloqueante. Mientras corre el arranque mínimo
// (Ajustes + idioma) no se pinta nada; apenas termina se monta la shell y el
// seed sigue en segundo plano. La UI lo lee con `useSeedingStatus()`.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { metaRepo, profileRepo } from '@/data/repositories'
import { db, SEED_VERSION } from '@/data/repositories/dexie/db'
import { META_KEYS } from '@/domain/metaKeys'
import { SETTINGS_META_KEY, type AppSettings } from '@/domain/settings'
import { applyLanguage } from '@/i18n'
import { logger } from '@/lib/logger'
import { SnapshotFailedGate } from '@/components/layout/SnapshotFailedGate'
import { downloadBackup } from '@/data/backup'
import { ensurePreMigrationSnapshot, exportInstalledDatabase } from '@/data/migrationSnapshot'
import { carryDeviceMeta } from '@/data/deviceMetaCarry'
import { bootAccountId } from '@/data/activeAccount'
import { createSeedingStore, type SeedingDeps, type SeedingState } from './seedingStore'

// Deps reales: el fast path no importa el chunk del reseeder (mismo criterio
// que el providers bloqueante anterior).
const defaultDeps: SeedingDeps = {
  // `db.verno` es la versión declarada por el código y no abre la base.
  ensureSnapshot: () => ensurePreMigrationSnapshot(db.verno),
  // Con cuenta activa, la primera apertura de su base hereda idioma, consentimiento y tema.
  carryDeviceMeta: async () => {
    await carryDeviceMeta(bootAccountId(), db)
  },
  loadSettings: () => metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {}),
  applyLanguage: (lang) => applyLanguage(lang),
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
