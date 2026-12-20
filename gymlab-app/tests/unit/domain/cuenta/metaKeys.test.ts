// Propósito: Las claves de meta se clasifican como sincronizables o del dispositivo sin ambigüedad.
// Cubre: F148.5
// F148.5 (f): `meta` partida (C3). Solo sincroniza lo que esté en SYNCED_META_KEYS; todo lo
// demás es del dispositivo. Este test recorre src/ y falla si aparece una clave de meta sin
// clasificar (o en las dos listas): una clave nueva obliga a decidir si viaja con la cuenta.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CARRIED_DEVICE_META_KEYS, DEVICE_META_KEYS, isSyncedMetaKey, SYNCED_META_KEYS } from '@/domain/metaKeys'

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
  })

// Claves de meta escritas o leídas en src/: constantes *_KEY, llamadas a metaRepo y
// `key: '…'` en líneas que tocan la tabla meta. Solo identificadores camelCase (las claves
// de localStorage usan punto o guion y no son meta).
const metaKeysInSource = (): Set<string> => {
  const found = new Set<string>()
  const camel = /^[a-z][A-Za-z0-9]*$/
  for (const file of walk(join(process.cwd(), 'src'))) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      for (const m of line.matchAll(/_KEY\w*\s*=\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      for (const m of line.matchAll(/metaRepo\.\w+\(\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      if (/meta/i.test(line)) for (const m of line.matchAll(/key:\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
    }
  }
  return found
}

describe('claves de meta', () => {
  it('toda clave de meta del código está clasificada', () => {
    const known = new Set<string>([...SYNCED_META_KEYS, ...DEVICE_META_KEYS])
    const unclassified = [...metaKeysInSource()].filter((k) => !known.has(k)).sort()
    expect(unclassified).toEqual([])
  })

  it('ninguna clave está en las dos listas', () => {
    const device = new Set<string>(DEVICE_META_KEYS)
    expect(SYNCED_META_KEYS.filter((k) => device.has(k))).toEqual([])
  })

  it('idioma/consentimiento (settings), tema, seed y cohorte nunca viajan', () => {
    for (const k of ['settings', 'theme', 'palette', 'seedVersion', 'accountCohort']) {
      expect(isSyncedMetaKey(k), k).toBe(false)
    }
  })

  it('una clave desconocida no sincroniza por defecto', () => {
    expect(isSyncedMetaKey('algoNuevo')).toBe(false)
  })

  it('los datos del usuario en meta sí viajan', () => {
    for (const k of ['profileName', 'heightCm', 'bodySex', 'birthDate', 'stepsGoal', 'onboardingAnswers']) {
      expect(isSyncedMetaKey(k), k).toBe(true)
    }
  })

  it('las preferencias que pasan a la base de una cuenta nueva son del dispositivo y no describen datos', () => {
    const device = new Set<string>(DEVICE_META_KEYS)
    for (const k of CARRIED_DEVICE_META_KEYS) expect(device.has(k), k).toBe(true)
    const dataCoupled = ['seedVersion', 'accountCohort', 'healthLastSyncAt', 'migrationV23Dropped', 'migrationV23Unresolved', 'unlockedAchievements', 'achievementClaimsActivatedAt', 'avatarUri']
    for (const k of dataCoupled) expect(CARRIED_DEVICE_META_KEYS as readonly string[], k).not.toContain(k)
    expect(CARRIED_DEVICE_META_KEYS as readonly string[]).toContain('settings')
  })
})

