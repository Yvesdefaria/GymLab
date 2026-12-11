import { describe, expect, it } from 'vitest'
import {
  shouldEnableTelemetry,
  describeTelemetryState,
  scrubTelemetryProperties,
  POSTHOG_INIT_OPTIONS,
  type TelemetryKeys,
} from '@/domain/telemetry'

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
  it('activa el heatmap y adjunta el redactor', async () => {
    const { posthogInitConfig } = await import('@/lib/telemetry')
    const config = posthogInitConfig()
    expect(config.enable_heatmaps).toBe(true)
    expect(config.autocapture).toBe(false)
    expect(typeof config.before_send).toBe('function')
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
