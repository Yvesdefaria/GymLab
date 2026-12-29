// F148.7 (Q5/Q8): ¿responde el servidor de cuentas? Consulta liviana, sin cargar el SDK de
// Supabase. Sin red también es «no logra comunicarse». Sin configurar no cuenta como fallo.
import { withTimeout } from '@/lib/withTimeout'

export type AccountServerStatus = 'reachable' | 'unreachable' | 'unknown'

const CHECK_TIMEOUT_MS = 8000

export const checkAccountServer = async (
  config = { url: import.meta.env.VITE_SUPABASE_URL, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY },
  request: typeof fetch = (...args) => fetch(...args),
): Promise<AccountServerStatus> => {
  let endpoint: string
  try {
    endpoint = new URL('/auth/v1/health', config.url).toString()
  } catch {
    return 'unknown'
  }
  if (!config.anonKey) return 'unknown'
  try {
    const response = await withTimeout(
      request(endpoint, { headers: { apikey: config.anonKey }, cache: 'no-store' }),
      CHECK_TIMEOUT_MS,
      'account-server-timeout',
    )
    // Cualquier respuesta propia del servicio, aunque sea un rechazo, prueba que contesta.
    return response.status < 500 ? 'reachable' : 'unreachable'
  } catch {
    return 'unreachable'
  }
}
