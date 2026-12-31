// Propósito: acceso al stack local de Supabase para las pruebas de integración: configuración (URL/clave anónima) y reloj del servidor (`select clock_timestamp()`) frente al reloj del host, para diagnosticar saltos hacia atrás del reloj de Docker.
// Cubre: F150 U5/U7 (diseño §3, §5, T3c) · Ejecutar: helper de tests de sincronizacion
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(HERE, '../../../..')
const HEALTH_URL = 'http://127.0.0.1:54321/auth/v1/health'

export interface StackConfig {
  url: string
  anonKey: string
}

export const parseStatusEnv = (output: string): StackConfig | null => {
  let url = ''
  let anonKey = ''
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    const match = /^([A-Z0-9_]+)="([^"]*)"$/.exec(line)
    if (!match) continue
    if (match[1] === 'API_URL') url = match[2]
    if (match[1] === 'ANON_KEY') anonKey = match[2]
  }
  return url && anonKey ? { url, anonKey } : null
}

export const readLocalStack = async (): Promise<StackConfig | null> => {
  try {
    const health = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(600) })
    if (!health.ok) return null
  } catch {
    return null
  }
  try {
    const output = execSync('npx --yes supabase@3.8.0 status -o env', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return parseStatusEnv(output)
  } catch {
    return null
  }
}

const projectId = (): string => {
  try {
    const text = readFileSync(path.join(REPO_ROOT, 'supabase/config.toml'), 'utf8')
    const match = /^project_id\s*=\s*"([^"]+)"/m.exec(text)
    return match?.[1] ?? 'ProyectoGymLab'
  } catch {
    return 'ProyectoGymLab'
  }
}

// Reloj del host inmune a `vi.useFakeTimers({ toFake: ['Date'] })` del modelo: el
// modelo congela `Date`, pero la deriva hay que medirla contra el reloj real.
const HOST_EPOCH_MS = Date.now()
const HOST_HR0 = process.hrtime.bigint()
const realHostNowMs = (): number =>
  HOST_EPOCH_MS + Number((process.hrtime.bigint() - HOST_HR0) / 1_000_000n)

// Reloj del Postgres del stack local vía `docker exec ... psql` (el stack local de
// Supabase corre en Docker). Devuelve null si no se puede consultar (p. ej. CI sin
// docker CLI o stack remoto): el modelo simplemente no muestrea reloj.
export const readServerClock = (): { serverNowMs: number; hostNowMs: number } | null => {
  const container = `supabase_db_${projectId()}`
  try {
    const output = execSync(
      `docker exec ${container} psql -U postgres -tAc "select (extract(epoch from clock_timestamp()) * 1000)::bigint"`,
      { encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim()
    const serverNowMs = Number(output.split(/\r?\n/)[0])
    if (!Number.isFinite(serverNowMs)) return null
    return { serverNowMs, hostNowMs: realHostNowMs() }
  } catch {
    return null
  }
}
