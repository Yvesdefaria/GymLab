// Gating de la telemetría pseudónima de uso (Sentry + PostHog).
// La telemetría solo se activa si la build es de producción, hay claves configuradas
// y el usuario consintió el envío (toggle de Ajustes). Cualquier otra combinación = no-op.
export interface TelemetryKeys {
  posthogKey?: string
  sentryDsn?: string
}

export type TelemetryState = 'on' | 'off-debug' | 'off-not-configured' | 'off-no-consent'

export interface TelemetryGate {
  prod: boolean
  keys: TelemetryKeys
  consent: boolean
}

export const shouldEnableTelemetry = ({ prod, keys, consent }: TelemetryGate): boolean =>
  prod && consent && Boolean(keys.posthogKey && keys.sentryDsn)

export const describeTelemetryState = ({ prod, keys, consent }: TelemetryGate): TelemetryState => {
  if (!prod) return 'off-debug'
  if (!keys.posthogKey || !keys.sentryDsn) return 'off-not-configured'
  if (!consent) return 'off-no-consent'
  return 'on'
}

// Claves que nunca deben salir: texto de elementos, valores de formularios y
// atributos capturados. El contrato de consentimiento promete "pantallas y
// acciones, nunca contenido".
const FORBIDDEN_TELEMETRY_KEYS = new Set([
  'text',
  'innerText',
  'value',
  'href',
  'name',
  '$el_text',
  // posthog-js decodifica la búsqueda de Google desde `document.referrer` y la
  // adjunta a todos los eventos: es texto libre del usuario, no una URL → se tira.
  'ph_keyword',
  '$session_entry_ph_keyword',
  '$initial_ph_keyword',
])

// Claves que pueden llevar una URL: se les quita query y fragmento, porque la
// búsqueda del catálogo escribe texto libre en `?q=`.
const URL_TELEMETRY_KEYS = new Set([
  'path',
  'url',
  '$current_url',
  '$pathname',
  '$referrer',
  'referrer',
  // posthog-js adjunta la URL de entrada de la sesión a TODOS los eventos: sin
  // estas claves, un deep link con `?q=` (búsqueda del catálogo) se colaba.
  '$session_entry_url',
  '$session_entry_pathname',
  '$session_entry_referrer',
  '$initial_current_url',
  '$initial_referrer',
  '$external_click_url',
])

export const stripTelemetryUrlQuery = (value: string): string => {
  const cut = value.search(/[?#]/)
  return cut === -1 ? value : value.slice(0, cut)
}

// Configuración de PostHog (pura para poder fijarla con tests). El heatmap solo
// manda coordenadas x/y por URL (clic, rage/dead click, movimiento); el clickmap,
// que identifica el elemento clickeado, es lo único que exige autocapture y queda
// apagado: no salen textos ni atributos de la UI.
export const POSTHOG_INIT_OPTIONS = {
  // PostHog EU Cloud: los eventos no salen de la UE (igual que Sentry, ingest.de).
  api_host: 'https://eu.i.posthog.com',
  capture_pageview: false,
  disable_session_recording: true,
  autocapture: false,
  capture_performance: false,
  enable_heatmaps: true,
} as const

// `$heatmap_data` agrupa los puntos con la URL como CLAVE: se recorta su query
// (la búsqueda del catálogo escribe texto libre en `?q=`) y se unen las que quedan iguales.
const scrubHeatmapData = (data: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown[]> = {}
  for (const [url, points] of Object.entries(data)) {
    const key = stripTelemetryUrlQuery(url)
    const scrubbed = scrubTelemetryProperties(points)
    out[key] = [...(out[key] ?? []), ...(Array.isArray(scrubbed) ? scrubbed : [scrubbed])]
  }
  return out
}

// Copia recursiva del payload sin contenido de usuario. No muta la entrada.
export const scrubTelemetryProperties = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(scrubTelemetryProperties)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_TELEMETRY_KEYS.has(key) || key.startsWith('attr__')) continue
      out[key] =
        key === '$heatmap_data' && Array.isArray(entry)
          ? // Forma de array: cada elemento es un mapa URL→puntos; se limpia igual.
            entry.map((item) =>
              item && typeof item === 'object' && !Array.isArray(item)
                ? scrubHeatmapData(item as Record<string, unknown>)
                : scrubTelemetryProperties(item),
            )
          : key === '$heatmap_data' && entry && typeof entry === 'object'
            ? scrubHeatmapData(entry as Record<string, unknown>)
            : URL_TELEMETRY_KEYS.has(key) && typeof entry === 'string'
              ? stripTelemetryUrlQuery(entry)
              : scrubTelemetryProperties(entry)
    }
    return out
  }
  return value
}