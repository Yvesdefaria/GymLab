// F103/T3: estado del arranque dividido. `idle` = arranque mínimo (Ajustes +
// idioma) aún en curso; `seeding` = seed en segundo plano; `ready` = contenido
// habilitado; `error` = fallo recuperable (el gate ofrece reintento).
import type { AppLanguage } from '@/contracts/language'
import type { SnapshotOutcome } from '@/data/migrationSnapshot'

export type SeedingStatus = 'idle' | 'seeding' | 'ready' | 'error'

export interface SeedingState {
  // true recién cuando el arranque mínimo terminó (idioma aplicado).
  booted: boolean
  status: SeedingStatus
  error: string | null
  // F148.5 (a): la copia previa falló. Nada que lea Dexie puede montarse (abriría la
  // base y correría la migración sin copia); el provider muestra solo el gate.
  blocked: boolean
}

// Dependencias inyectables: el store queda puro y testeable sin Dexie ni React.
export interface SeedingDeps {
  // F148.5 (a): copia de la base antes de migrar; corre antes del primer acceso a Dexie.
  ensureSnapshot: () => Promise<SnapshotOutcome>
  // Plan del motor de identidad, Task 1: preferencias del dispositivo a la base de una
  // cuenta nueva. Best-effort: nunca bloquea el arranque.
  carryDeviceMeta: () => Promise<void>
  loadSettings: () => Promise<{ language?: AppLanguage }>
  applyLanguage: (lang: AppLanguage) => Promise<void>
  // Fast path: si el seed ya está al día no se descarga el chunk del reseeder.
  isSeedCurrent: () => Promise<boolean>
  ensureProfile: () => Promise<void>
  runReseed: () => Promise<void>
  logError: (message: string, error: unknown) => void
}

// Sin copia previa no se migra (spec 148.5 a). El gate muestra este mensaje con reintento.
export const SNAPSHOT_FAILED_MESSAGE =
  'No se pudo guardar la copia de seguridad previa a la actualización. Libera espacio y vuelve a intentarlo.'

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Error al cargar'

export const createSeedingStore = (deps: SeedingDeps) => {
  let state: SeedingState = { booted: false, status: 'idle', error: null, blocked: false }
  let running: Promise<void> | null = null
  // Diferente de `state.booted`: el error publica `booted:true` para que el gate
  // muestre el mensaje, pero el arranque mínimo no quedó aplicado y el retry
  // debe re-ejecutarlo (idioma incluido).
  let minimalBootApplied = false
  // La copia previa se verifica una vez por arranque exitoso; el retry la repite si falló.
  let snapshotChecked = false
  const listeners = new Set<() => void>()

  const publish = (patch: Partial<SeedingState>) => {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  // Arranque mínimo: una lectura de Ajustes + idioma antes del primer pintado
  // (evita el parpadeo de idioma al arrancar).
  const minimalBoot = async () => {
    if (!snapshotChecked) {
      if ((await deps.ensureSnapshot()) === 'failed') {
        publish({ blocked: true })
        throw new Error(SNAPSHOT_FAILED_MESSAGE)
      }
      snapshotChecked = true
    }
    try {
      await deps.carryDeviceMeta()
    } catch (error) {
      deps.logError('no se pudieron trasladar las preferencias del dispositivo', error)
    }
    const stored = await deps.loadSettings()
    await deps.applyLanguage(stored.language ?? 'en')
    minimalBootApplied = true
    // Recién ahora se desbloquean los hijos: idioma aplicado y error previo limpio.
    publish({ booted: true, blocked: false, error: null })
  }

  // Seed en segundo plano: rama rápida (perfil) o reseed pesado.
  const runSeed = async () => {
    publish({ status: 'seeding', error: null })
    try {
      if (await deps.isSeedCurrent()) {
        await deps.ensureProfile()
      } else {
        await deps.runReseed()
      }
      publish({ status: 'ready' })
    } catch (error) {
      deps.logError('falló la preparación de datos', error)
      running = null
      publish({ status: 'error', error: messageOf(error) })
    }
  }

  // Guarda única: StrictMode o una doble llamada reutilizan la misma corrida.
  const prepare = (): Promise<void> => {
    if (running) return running
    if (state.status === 'ready') return Promise.resolve()
    running = (async () => {
      try {
        // El reintento re-ejecuta el arranque mínimo si el intento anterior falló
        // (R3-001): `state.booted` ya quedó en true para el gate, pero el idioma
        // todavía no se aplicó.
        if (!minimalBootApplied) await minimalBoot()
      } catch (error) {
        deps.logError('falló el arranque mínimo', error)
        running = null
        publish({ booted: true, status: 'error', error: messageOf(error) })
        return
      }
      await runSeed()
    })()
    return running
  }

  // El usuario ya descargó sus datos desde la pantalla de copia fallida y elige seguir:
  // se omite la copia en este arranque y continúa el flujo normal (migración incluida).
  const continueWithoutSnapshot = async (): Promise<void> => {
    // Un «Reintentar» en vuelo decide primero: si logra la copia, ya no hay que saltearla.
    if (running) await running
    if (!state.blocked) return
    snapshotChecked = true
    running = null
    // Sigue `blocked` hasta que el arranque mínimo termine y limpie el error previo.
    return prepare()
  }

  const retry = () => {
    if (state.status !== 'error') return
    void prepare()
  }

  return {
    getState: (): SeedingState => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    prepare,
    retry,
    continueWithoutSnapshot,
  }
}

export type SeedingStore = ReturnType<typeof createSeedingStore>
