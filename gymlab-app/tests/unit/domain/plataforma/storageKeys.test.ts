// Propósito: Toda clave de localStorage/sessionStorage vive en el registro y ningún dueño ni el reset la redeclaran como literal.
// Cubre: Fase 160 T6 (S6, 07a §2 D4)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
  STORAGE_KEYS,
  STORAGE_KEY_POLICY,
  type StorageKey,
} from '@/contracts/storage'

const SRC = join(process.cwd(), 'src')
const STORAGE_KEYS_FILE = 'contracts/storage.ts'

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
  })

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const sourceFiles = (): { rel: string; lines: string[] }[] =>
  walk(SRC).map((file) => ({
    rel: relative(SRC, file).replaceAll('\\', '/'),
    lines: stripComments(readFileSync(file, 'utf8')).split('\n'),
  }))

// Oráculo independiente de las claves persistidas hoy (15 claves + 1 prefijo).
const KNOWN_STORAGE_VALUES = [
  'gymLab-activeWorkout',
  'gymlab-goals',
  'gymlab-equipment',
  'gymlab.theme',
  'gymlab.palette',
  'gymlab.recentCalculators',
  'gymlab-pending-photo-angle',
  'gymLab-routineDraft',
  'gymLab-plannerConfig',
  'gymLab-preloadReload',
  'gymlab.activeAccountId',
  'gymlab.sessionClockHighest',
  'gymlab.debug',
  'gymlab.deviceMetaCarried.',
  'gymlab.legacyPopupsSeen',
  'gymlab.dev.accountsUi',
  'gymlab.legacyLinked',
  'gymlab.sessionValidated.',
  'gymlab.liveHeartRateCapture',
  'gymlab.legacyGraceFirstFailure',
  'gymlab.syncTabId',
]

// Posiciones donde una clave de storage es una clave de storage: acceso directo,
// declaración de constante del dueño o `name` de zustand `persist`.
const STORAGE_CONTEXT_PATTERNS = [
  /\b(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\(\s*(['"])([^'"]+)\1/g,
  /\b(?:const|let)\s+\w*(?:KEY|PREFIX)\w*\s*(?::[^=]+)?=\s*(['"])([^'"]+)\1/g,
  /\bname:\s*(['"])([^'"]+)\1/g,
]

// Literales de storage en src fuera del registro: o el valor es una clave conocida,
// o aparece en una posición de clave con forma `gymlab…` (clave nueva sin registrar).
const storageKeyLiteralsOutsideRegistry = (): string[] => {
  const known = new Set(KNOWN_STORAGE_VALUES)
  const hits: string[] = []
  for (const { rel, lines } of sourceFiles()) {
    if (rel === STORAGE_KEYS_FILE) continue
    lines.forEach((line, index) => {
      for (const m of line.matchAll(/(['"])([^'"]+)\1/g)) {
        if (known.has(m[2])) hits.push(`${rel}:${index + 1} '${m[2]}'`)
      }
      for (const pattern of STORAGE_CONTEXT_PATTERNS) {
        pattern.lastIndex = 0
        for (const m of line.matchAll(pattern)) {
          if (/^gym[lL]ab[.-]/.test(m[2])) hits.push(`${rel}:${index + 1} '${m[2]}'`)
        }
      }
    })
  }
  return [...new Set(hits)]
}

describe('claves de storage', () => {
  it('ninguna clave de storage se escribe como literal fuera de storageKeys.ts', () => {
    expect(storageKeyLiteralsOutsideRegistry()).toEqual([])
  })

  it('el registro STORAGE_KEYS conserva las claves y valores registrados', () => {
    expect(Object.values(STORAGE_KEYS)).toEqual(KNOWN_STORAGE_VALUES)
    expect(Object.keys(STORAGE_KEY_POLICY).sort()).toEqual(Object.keys(STORAGE_KEYS).sort())
  })

  it('las listas de reset derivan de la política (solo claves onReset de cada área)', () => {
    const entries = Object.entries(STORAGE_KEYS) as [StorageKey, string][]
    const expected = (area: 'local' | 'session'): string[] =>
      entries
        .filter(([key]) => STORAGE_KEY_POLICY[key].area === area && STORAGE_KEY_POLICY[key].onReset)
        .map(([, value]) => value)
    expect(RESET_LOCAL_STORAGE_KEYS).toEqual(expected('local'))
    expect(RESET_SESSION_STORAGE_KEYS).toEqual(expected('session'))
  })
})
