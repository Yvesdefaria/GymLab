// Propósito: La telemetría se habilita solo en prod con claves y consentimiento y limpia propiedades sensibles.
// Cubre: F93
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  shouldEnableTelemetry,
  describeTelemetryState,
  scrubTelemetryProperties,
  POSTHOG_INIT_OPTIONS,
  type TelemetryKeys,
} from '@/contracts/telemetry'

const KEYS: TelemetryKeys = { posthogKey: 'phc_x', sentryDsn: 'https://a@b.ingest.sentry.io/1' }
const GATE = { prod: true, keys: KEYS, consent: true }

describe('shouldEnableTelemetry', () => {
  it('on con prod+claves+consentimiento', () => {
    expect(shouldEnableTelemetry(GATE)).toBe(true)
  })
  it('off si falta prod (dev/tests)', () => {
    expect(shouldEnableTelemetry({ ...GATE, prod: false })).toBe(false)
  })
  it('off sin consentimiento', () => {
    expect(shouldEnableTelemetry({ ...GATE, consent: false })).toBe(false)
  })
  it('off si falta cualquiera de las dos claves', () => {
    expect(shouldEnableTelemetry({ ...GATE, keys: { posthogKey: 'phc_x', sentryDsn: undefined } })).toBe(false)
    expect(shouldEnableTelemetry({ ...GATE, keys: { posthogKey: undefined, sentryDsn: 'dsn' } })).toBe(false)
  })
  it('off con claves vacías', () => {
    expect(shouldEnableTelemetry({ ...GATE, keys: {} })).toBe(false)
  })
})

describe('describeTelemetryState', () => {
  it('on', () => expect(describeTelemetryState(GATE)).toBe('on'))
  it('off-debug en dev', () => expect(describeTelemetryState({ ...GATE, prod: false })).toBe('off-debug'))
  it('off-not-configured sin claves', () =>
    expect(describeTelemetryState({ ...GATE, keys: {} })).toBe('off-not-configured'))
  it('off-no-consent con claves pero sin consentimiento', () =>
    expect(describeTelemetryState({ ...GATE, consent: false })).toBe('off-no-consent'))
})

// El contrato es "pantallas y acciones, nunca contenido". La query puede llevar
// texto libre (buscador), así que se recorta antes de enviar; los valores de
// formulario y el texto de elementos se descartan enteros.
describe('scrubTelemetryProperties', () => {
  it('recorta la query de path y de las URLs por defecto', () => {
    expect(
      scrubTelemetryProperties({
        path: '/rutinas?q=hernia+discal',
        $current_url: 'https://app.gymlab.dev/rutinas?q=rodilla#top',
        $pathname: '/rutinas',
      }),
    ).toEqual({
      path: '/rutinas',
      $current_url: 'https://app.gymlab.dev/rutinas',
      $pathname: '/rutinas',
    })
  })

  it('descarta las claves con contenido de usuario, también anidadas', () => {
    expect(
      scrubTelemetryProperties({
        text: 'peso muerto',
        value: '80',
        href: '/perfil',
        name: 'journal',
        $el_text: 'nota',
        attr__aria: 'x',
        nested: { text: 'secreto', ok: 1 },
        list: [{ value: 'borrar', ok: true }],
      }),
    ).toEqual({ nested: { ok: 1 }, list: [{ ok: true }] })
  })

  it('no toca strings que no son URLs', () => {
    const props = { reason: 'client_timeout', kind: 'fitness', message: '¿todo bien?' }
    expect(scrubTelemetryProperties(props)).toEqual(props)
  })
})

// T11 (saneamiento): heatmap de clics real sin autocapture. El heatmap solo manda
// coordenadas por URL; el clickmap (elemento clickeado) es lo único que exige autocapture.
describe('configuración de PostHog', () => {
  it('activa el heatmap', () => {
    expect(POSTHOG_INIT_OPTIONS.enable_heatmaps).toBe(true)
  })

  it('mantiene apagado todo lo que manda contenido o grabaciones', () => {
    expect(POSTHOG_INIT_OPTIONS).toMatchObject({
      api_host: 'https://eu.i.posthog.com',
      autocapture: false,
      capture_pageview: false,
      capture_performance: false,
      disable_session_recording: true,
    })
  })
})

describe('scrubTelemetryProperties con $heatmap_data', () => {
  const point = (x: number, y: number) => ({ x, y, target_fixed: false, type: 'click' })

  it('quita la query de las URLs que vienen como claves (la búsqueda escribe texto en ?q=)', () => {
    const scrubbed = scrubTelemetryProperties({
      $heatmap_data: { 'https://app.gymlab.dev/ejercicios?q=sentadilla%20b%C3%BAlgara': [point(10, 20)] },
    }) as { $heatmap_data: Record<string, unknown[]> }
    expect(Object.keys(scrubbed.$heatmap_data)).toEqual(['https://app.gymlab.dev/ejercicios'])
    expect(JSON.stringify(scrubbed)).not.toContain('sentadilla')
  })

  it('une los puntos de URLs que quedan iguales y conserva las coordenadas', () => {
    const scrubbed = scrubTelemetryProperties({
      $heatmap_data: {
        'https://app.gymlab.dev/ejercicios?q=a': [point(1, 2)],
        'https://app.gymlab.dev/ejercicios#top': [point(3, 4)],
        'https://app.gymlab.dev/rutinas': [point(5, 6)],
      },
    }) as { $heatmap_data: Record<string, unknown[]> }
    expect(scrubbed.$heatmap_data).toEqual({
      'https://app.gymlab.dev/ejercicios': [point(1, 2), point(3, 4)],
      'https://app.gymlab.dev/rutinas': [point(5, 6)],
    })
  })
})

// Cableado real: la config que recibe `posthog.init` lleva el heatmap activado y el
// redactor que limpia `$heatmap_data` (no una copia de la lógica en el test).
describe('posthogInitConfig (cableado de producción)', () => {
  // Guarda completa: si el cableado pierde cualquier flag de privacidad, falla.
  it('entrega exactamente la config esperada, con el redactor adjunto', async () => {
    const { posthogInitConfig } = await import('@/lib/telemetry')
    const { before_send: beforeSend, ...rest } = posthogInitConfig() as Record<string, unknown> & {
      before_send?: unknown
    }
    expect(rest).toEqual({
      api_host: 'https://eu.i.posthog.com',
      capture_pageview: false,
      disable_session_recording: true,
      autocapture: false,
      capture_performance: false,
      enable_heatmaps: true,
    })
    expect(typeof beforeSend).toBe('function')
  })

  it('el before_send real recorta la query de la URL del heatmap', async () => {
    const { posthogInitConfig } = await import('@/lib/telemetry')
    const beforeSend = posthogInitConfig().before_send as (result: unknown) => { properties: Record<string, unknown> }
    const out = beforeSend({
      event: '$$heatmap',
      properties: {
        $heatmap_data: { 'https://app.gymlab.dev/ejercicios?q=sentadilla%20bulgara': [{ x: 10, y: 20, type: 'click' }] },
        $current_url: 'https://app.gymlab.dev/logros?tab=2',
        $el_text: 'texto del usuario',
      },
    })
    expect(Object.keys(out.properties.$heatmap_data as Record<string, unknown>)).toEqual([
      'https://app.gymlab.dev/ejercicios',
    ])
    expect(out.properties.$current_url).toBe('https://app.gymlab.dev/logros')
    expect(JSON.stringify(out)).not.toContain('sentadilla')
    expect(out.properties).not.toHaveProperty('$el_text')
  })
})

// T12 (159.5): agujeros que encontró el verificador independiente.
describe('scrubTelemetryProperties: properties de sesión y forma de array', () => {
  it('recorta la query de las URLs de entrada de sesión', () => {
    const out = scrubTelemetryProperties({
      $session_entry_url: 'https://app.gymlab.dev/ejercicios?q=sentadilla%20bulgara',
      $session_entry_pathname: '/ejercicios?q=sentadilla',
      $session_entry_referrer: 'https://www.google.com/search?q=peso%20muerto',
    }) as Record<string, string>
    expect(out.$session_entry_url).toBe('https://app.gymlab.dev/ejercicios')
    expect(out.$session_entry_pathname).toBe('/ejercicios')
    expect(out.$session_entry_referrer).toBe('https://www.google.com/search')
    expect(JSON.stringify(out)).not.toMatch(/sentadilla|peso%20muerto/)
  })

  it('también limpia las URLs-clave cuando $heatmap_data llega como array', () => {
    const point = { x: 1, y: 2, type: 'click' }
    const out = scrubTelemetryProperties({
      $heatmap_data: [{ 'https://app.gymlab.dev/rutinas?q=full%20body': [point] }],
    }) as { $heatmap_data: Record<string, unknown>[] }
    expect(Object.keys(out.$heatmap_data[0]!)).toEqual(['https://app.gymlab.dev/rutinas'])
    expect(JSON.stringify(out)).not.toContain('full%20body')
  })
})

// T12c (159.5, advisory R3-001): no basta con probar la fábrica; hay que ver que
// `posthog.init` reciba esa config (un cambio en el call site dejaría el redactor afuera).
describe('initTelemetry: call site real', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('posthog-js')
    vi.resetModules()
  })

  it('pasa a posthog.init la config completa de la fábrica', async () => {
    vi.resetModules()
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_POSTHOG_PROJECT_KEY', 'phc_test')
    vi.stubEnv('VITE_SENTRY_DSN', 'https://abc@example.invalid/1')
    const init = vi.fn()
    vi.doMock('posthog-js', () => ({ posthog: { init, opt_in_capturing: vi.fn() } }))
    const { initTelemetry } = await import('@/lib/telemetry')
    await initTelemetry(true)

    expect(init).toHaveBeenCalledTimes(1)
    const [key, config] = init.mock.calls[0]!
    expect(key).toBe('phc_test')
    expect(config).toMatchObject({
      api_host: 'https://eu.i.posthog.com',
      capture_pageview: false,
      disable_session_recording: true,
      autocapture: false,
      capture_performance: false,
      enable_heatmaps: true,
    })
    // Config exacta en el call site: una clave de más también falla.
    expect(Object.keys(config).sort()).toEqual(
      [
        'api_host',
        'autocapture',
        'before_send',
        'capture_pageview',
        'capture_performance',
        'disable_session_recording',
        'enable_heatmaps',
      ],
    )
    // El redactor tiene que ir adjunto Y funcionar: una función vacía no alcanza.
    const scrubbed = config.before_send({
      event: 'screen_view',
      properties: {
        ph_keyword: 'peso muerto',
        $session_entry_ph_keyword: 'sentadilla',
        $initial_referrer: 'https://www.google.com/search?q=rutina',
        keep: 1,
      },
    })
    expect(scrubbed.properties).toEqual({
      $initial_referrer: 'https://www.google.com/search',
      keep: 1,
    })
    expect(JSON.stringify(scrubbed)).not.toMatch(/peso muerto|sentadilla|q=rutina/)
  })

  it('sin consentimiento no inicializa PostHog', async () => {
    vi.resetModules()
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_POSTHOG_PROJECT_KEY', 'phc_test')
    vi.stubEnv('VITE_SENTRY_DSN', 'https://abc@example.invalid/1')
    const init = vi.fn()
    vi.doMock('posthog-js', () => ({ posthog: { init } }))
    const { initTelemetry } = await import('@/lib/telemetry')
    await initTelemetry(false)
    expect(init).not.toHaveBeenCalled()
  })
})

// T12d: otros portadores de la URL/texto del usuario que reportó el verificador.
describe('scrubTelemetryProperties: portadores restantes', () => {
  it('descarta la keyword de búsqueda de Google (no es una URL: se tira)', () => {
    const out = scrubTelemetryProperties({
      ph_keyword: 'peso muerto tecnica',
      $session_entry_ph_keyword: 'sentadilla bulgara',
    }) as Record<string, unknown>
    expect(out).not.toHaveProperty('ph_keyword')
    expect(out).not.toHaveProperty('$session_entry_ph_keyword')
  })

  it('recorta las URLs iniciales y la de clic externo', () => {
    const out = scrubTelemetryProperties({
      $initial_current_url: 'https://app.gymlab.dev/ejercicios?q=sentadilla',
      $initial_referrer: 'https://www.google.com/search?q=rutina',
      $external_click_url: 'https://store.example/x?ref=gymlab',
    }) as Record<string, string>
    expect(out.$initial_current_url).toBe('https://app.gymlab.dev/ejercicios')
    expect(out.$initial_referrer).toBe('https://www.google.com/search')
    expect(out.$external_click_url).toBe('https://store.example/x')
  })
})

// 159.6: `$set` y `$set_once` viajan como campos de PRIMER NIVEL del payload, no
// dentro de `properties`, así que el redactor también tiene que limpiarlos.
describe('before_send limpia $set y $set_once', () => {
  it('recorta URLs y descarta keywords en los campos de persona', async () => {
    const { beforeSend } = await import('@/lib/telemetry')
    const out = beforeSend({
      event: '$pageview',
      properties: { keep: 1 },
      $set: { $initial_referrer: 'https://www.google.com/search?q=rutina', ph_keyword: 'rutina' },
      $set_once: {
        $initial_current_url: 'https://app.gymlab.dev/ejercicios?q=sentadilla',
        $initial_ph_keyword: 'sentadilla bulgara',
        plan: 'free',
      },
    } as never) as unknown as Record<string, unknown>
    expect(out.$set).toEqual({ $initial_referrer: 'https://www.google.com/search' })
    expect(out.$set_once).toEqual({
      $initial_current_url: 'https://app.gymlab.dev/ejercicios',
      plan: 'free',
    })
    expect(JSON.stringify(out)).not.toMatch(/rutina|sentadilla/)
  })

  it('no rompe cuando no hay campos de persona', async () => {
    const { beforeSend } = await import('@/lib/telemetry')
    const out = beforeSend({ event: 'e', properties: { a: 1 } } as never) as unknown as Record<string, unknown>
    expect(out.properties).toEqual({ a: 1 })
    expect(out.$set).toBeUndefined()
  })
})
