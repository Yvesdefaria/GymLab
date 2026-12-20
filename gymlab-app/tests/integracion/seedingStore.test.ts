// Propósito: Estado del arranque no bloqueante.
// Cubre: F103/T3
// F103/T3: estado del arranque no bloqueante. El arranque mínimo solo lee
// Ajustes y aplica idioma; el seed corre detrás y su guarda impide ejecutarlo
// dos veces (StrictMode monta los efectos dos veces en desarrollo).
import { describe, expect, it, vi } from 'vitest'
import { createSeedingStore, SNAPSHOT_FAILED_MESSAGE, type SeedingDeps } from '@/app/seedingStore'

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeDeps = (overrides: Partial<SeedingDeps> = {}) => {
  const calls: string[] = []
  const deps: SeedingDeps = {
    ensureSnapshot: async () => 'none',
    carryDeviceMeta: async () => {},
    loadSettings: async () => {
      calls.push('settings')
      return { language: 'es' }
    },
    applyLanguage: async (lang) => {
      calls.push(`language:${lang}`)
    },
    isSeedCurrent: async () => {
      calls.push('seedVersion')
      return true
    },
    ensureProfile: async () => {
      calls.push('profile')
    },
    runReseed: async () => {
      calls.push('reseed')
    },
    logError: () => {},
    ...overrides,
  }
  return { deps, calls }
}

describe('seedingStore', () => {
  it('fast path: aplica el idioma guardado y llega a ready sin cargar el reseeder', async () => {
    const { deps, calls } = makeDeps({
      loadSettings: async () => {
        calls.push('settings')
        return { language: 'en' }
      },
    })
    const store = createSeedingStore(deps)

    expect(store.getState()).toEqual({ booted: false, status: 'idle', error: null, blocked: false })

    await store.prepare()

    expect(calls).toEqual(['settings', 'language:en', 'seedVersion', 'profile'])
    expect(store.getState()).toEqual({ booted: true, status: 'ready', error: null, blocked: false })
  })

  it('sin idioma guardado aplica el default del producto (inglés)', async () => {
    const { deps, calls } = makeDeps({
      loadSettings: async () => {
        calls.push('settings')
        return {}
      },
    })
    const store = createSeedingStore(deps)

    await store.prepare()

    expect(calls).toContain('language:en')
  })

  it('reseed path: expone seeding mientras corre y ready al terminar', async () => {
    const gate = deferred<void>()
    const { deps, calls } = makeDeps({
      isSeedCurrent: async () => {
        calls.push('seedVersion')
        return false
      },
      runReseed: () => {
        calls.push('reseed')
        return gate.promise
      },
    })
    const store = createSeedingStore(deps)

    const pending = store.prepare()
    await vi.waitFor(() => expect(store.getState().status).toBe('seeding'))
    gate.resolve()
    await pending

    expect(calls).toEqual(['settings', 'language:es', 'seedVersion', 'reseed'])
    expect(store.getState()).toEqual({ booted: true, status: 'ready', error: null, blocked: false })
  })

  it('error: queda recuperable con mensaje y retry vuelve a sembrar', async () => {
    let attempts = 0
    const logged: string[] = []
    const { deps } = makeDeps({
      isSeedCurrent: async () => false,
      runReseed: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('catálogo caído')
      },
      logError: (message) => logged.push(message),
    })
    const store = createSeedingStore(deps)

    await store.prepare()
    expect(store.getState()).toEqual({ booted: true, status: 'error', error: 'catálogo caído', blocked: false })
    expect(logged).toHaveLength(1)

    store.retry()
    await vi.waitFor(() => expect(store.getState().status).toBe('ready'))
    expect(attempts).toBe(2)
    expect(store.getState().error).toBeNull()
  })

  it('retry reintenta el arranque mínimo si este falló (idioma pendiente)', async () => {
    let settingsAttempts = 0
    const { deps, calls } = makeDeps({
      loadSettings: async () => {
        calls.push('settings')
        settingsAttempts += 1
        if (settingsAttempts === 1) throw new Error('ajustes caídos')
        return { language: 'en' }
      },
    })
    const store = createSeedingStore(deps)

    await store.prepare()
    expect(store.getState()).toEqual({ booted: true, status: 'error', error: 'ajustes caídos', blocked: false })

    store.retry()
    await vi.waitFor(() => expect(store.getState().status).toBe('ready'))
    // El arranque mínimo se re-ejecuta: el idioma guardado se aplica en el retry.
    expect(settingsAttempts).toBe(2)
    expect(calls).toContain('language:en')
    expect(store.getState().error).toBeNull()
  })

  it('guarda una sola ejecución aunque prepare se llame dos veces (StrictMode)', async () => {
    let reseeds = 0
    const { deps } = makeDeps({
      isSeedCurrent: async () => false,
      runReseed: async () => {
        reseeds += 1
      },
    })
    const store = createSeedingStore(deps)

    await Promise.all([store.prepare(), store.prepare()])
    expect(reseeds).toBe(1)

    await store.prepare()
    expect(reseeds).toBe(1)
    expect(store.getState().status).toBe('ready')
  })

  it('copia previa: corre antes de leer Ajustes', async () => {
    const { deps, calls } = makeDeps({})
    deps.ensureSnapshot = async () => {
      calls.push('snapshot')
      return 'created'
    }
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(calls[0]).toBe('snapshot')
    expect(calls[1]).toBe('settings')
    expect(store.getState().status).toBe('ready')
  })

  it('copia previa fallida: no toca la base y queda en error recuperable', async () => {
    let outcome: 'failed' | 'created' = 'failed'
    const { deps, calls } = makeDeps({
      ensureSnapshot: async () => {
        calls.push('snapshot')
        return outcome
      },
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(calls).toEqual(['snapshot'])
    expect(store.getState()).toMatchObject({ booted: true, status: 'error', blocked: true })
    expect(store.getState().error).toBe(SNAPSHOT_FAILED_MESSAGE)
    outcome = 'created'
    store.retry()
    await store.prepare()
    expect(calls).toContain('settings')
    expect(store.getState()).toMatchObject({ status: 'ready', blocked: false })
  })

  it('continuar sin copia: arranca sin volver a intentar la copia', async () => {
    let snapshots = 0
    const { deps, calls } = makeDeps({
      ensureSnapshot: async () => {
        snapshots += 1
        return 'failed'
      },
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(store.getState().blocked).toBe(true)
    await store.continueWithoutSnapshot()
    expect(snapshots).toBe(1)
    expect(calls).toContain('settings')
    expect(store.getState()).toMatchObject({ status: 'ready', blocked: false })
  })

  it('continuar sin copia no hace nada si no está bloqueado', async () => {
    const { deps, calls } = makeDeps({})
    const store = createSeedingStore(deps)
    await store.prepare()
    const before = [...calls]
    await store.continueWithoutSnapshot()
    expect(calls).toEqual(before)
  })

  it('continuar sin copia durante un reintento espera al reintento y no deja la app tapada', async () => {
    let attempt = 0
    const retryGate = deferred<'failed' | 'created'>()
    const { deps } = makeDeps({
      ensureSnapshot: async () => {
        attempt += 1
        return attempt === 1 ? 'failed' : retryGate.promise
      },
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    store.retry()
    const cont = store.continueWithoutSnapshot()
    retryGate.resolve('failed')
    await cont
    await store.prepare()
    expect(store.getState()).toMatchObject({ status: 'ready', blocked: false })
  })

  it('el mensaje de copia fallida usa el registro de la app («tú»)', () => {
    expect(SNAPSHOT_FAILED_MESSAGE).toBe(
      'No se pudo guardar la copia de seguridad previa a la actualización. Libera espacio y vuelve a intentarlo.',
    )
  })

  it('traslada las preferencias del dispositivo después de la copia y antes de leer Ajustes', async () => {
    const { deps, calls } = makeDeps({})
    deps.ensureSnapshot = async () => {
      calls.push('snapshot')
      return 'none'
    }
    deps.carryDeviceMeta = async () => {
      calls.push('carry')
    }
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(calls.slice(0, 3)).toEqual(['snapshot', 'carry', 'settings'])
  })

  it('si el traslado de preferencias falla, el arranque sigue', async () => {
    const errors: string[] = []
    const { deps } = makeDeps({
      carryDeviceMeta: async () => {
        throw new Error('blocked')
      },
      logError: (message) => errors.push(message),
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(store.getState().status).toBe('ready')
    expect(errors).toEqual(['no se pudieron trasladar las preferencias del dispositivo'])
  })

  it('F6: tras un fallo de copia, el reintento no desbloquea hasta terminar el arranque mínimo', async () => {
    let attempts = 0
    const languageGate = deferred<void>()
    let languageStarted = false
    const { deps } = makeDeps({
      ensureSnapshot: async () => {
        attempts += 1
        return attempts === 1 ? 'failed' : 'created'
      },
      applyLanguage: async () => {
        languageStarted = true
        await languageGate.promise
      },
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(store.getState()).toMatchObject({ blocked: true, status: 'error' })

    store.retry()
    await vi.waitFor(() => expect(languageStarted).toBe(true))
    expect(store.getState().blocked).toBe(true)
    expect(store.getState().error).toBe(SNAPSHOT_FAILED_MESSAGE)

    languageGate.resolve()
    await vi.waitFor(() => expect(store.getState().status).toBe('ready'))
    expect(store.getState()).toMatchObject({ blocked: false, error: null })
  })

  it('F6: continuar sin copia tampoco desbloquea hasta terminar el arranque mínimo', async () => {
    const languageGate = deferred<void>()
    let languageStarted = false
    const { deps } = makeDeps({
      ensureSnapshot: async () => 'failed',
      applyLanguage: async () => {
        languageStarted = true
        await languageGate.promise
      },
    })
    const store = createSeedingStore(deps)
    await store.prepare()
    expect(store.getState().blocked).toBe(true)

    const continuing = store.continueWithoutSnapshot()
    await vi.waitFor(() => expect(languageStarted).toBe(true))
    expect(store.getState().blocked).toBe(true)
    expect(store.getState().error).toBe(SNAPSHOT_FAILED_MESSAGE)

    languageGate.resolve()
    await continuing
    expect(store.getState()).toMatchObject({ blocked: false, error: null, status: 'ready' })
  })
})

