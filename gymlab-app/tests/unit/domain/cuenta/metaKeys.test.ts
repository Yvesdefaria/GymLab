// Propósito: Las claves de meta se clasifican como sincronizables o del dispositivo sin ambigüedad y solo se nombran desde el registro.
// Cubre: F148.5 · Fase 160 T6 (S6, 07a §2 D3)
// F148.5 (f): `meta` partida (C3). Solo sincroniza lo que esté en SYNCED_META_KEYS; todo lo
// demás es del dispositivo. Este test recorre src/ y falla si aparece una clave de meta sin
// clasificar (o en las dos listas): una clave nueva obliga a decidir si viaja con la cuenta.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { USER_META_KEYS } from '@/domain/accountCohort'
import {
  CARRIED_DEVICE_META_KEYS,
  DEVICE_META_KEYS,
  isSyncedMetaKey,
  META_KEYS,
  META_KEY_POLICY,
  SYNCED_META_KEYS,
  USER_DATA_META_KEYS,
} from '@/domain/metaKeys'

const SRC = join(process.cwd(), 'src')
const META_KEYS_FILE = 'domain/metaKeys.ts'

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

// Claves de meta escritas o leídas en src/: constantes *_KEY, llamadas a metaRepo,
// `db.meta.*`, hooks genéricos y `key: '…'` en líneas que tocan la tabla meta. Solo
// identificadores camelCase (las claves de localStorage usan punto o guion y no son meta).
const metaKeysInSource = (): Set<string> => {
  const found = new Set<string>()
  const camel = /^[a-z][A-Za-z0-9]*$/
  for (const { lines } of sourceFiles()) {
    for (const line of lines) {
      for (const m of line.matchAll(/_KEY\w*\s*(?::[^=]+)?=\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      for (const m of line.matchAll(/metaRepo\.\w+\(\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      for (const m of line.matchAll(/\bdb\.meta\.(?:get|put|delete|bulkGet)\(\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      for (const m of line.matchAll(/\b(?:useMetaValue|useMetaIdFavorites)\s*(?:<[^>]*>)?\(\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      for (const m of line.matchAll(/\b(?:getJson|setJson)\s*(?:<[^>]*>)?\(\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
      if (/meta/i.test(line)) for (const m of line.matchAll(/key:\s*'([^']+)'/g)) if (camel.test(m[1])) found.add(m[1])
    }
  }
  return found
}

// Un literal de clave meta fuera de metaKeys.ts: cualquier string entrecomillado cuyo
// valor sea una clave clasificada. `logger.warn('settings', …)` usa la categoría del
// logger, no una clave meta, y se excluye.
const LOGGER_CATEGORY_CALL = /\blogger\.(?:debug|info|warn|error)\(\s*'[^']*'/g

const metaKeyLiteralsOutsideRegistry = (): string[] => {
  const known = new Set<string>([...SYNCED_META_KEYS, ...DEVICE_META_KEYS])
  const hits: string[] = []
  for (const { rel, lines } of sourceFiles()) {
    if (rel === META_KEYS_FILE) continue
    lines.forEach((line, index) => {
      const code = line.replace(LOGGER_CATEGORY_CALL, '')
      for (const m of code.matchAll(/(['"])([^'"]+)\1/g)) {
        if (known.has(m[2])) hits.push(`${rel}:${index + 1} '${m[2]}'`)
      }
    })
  }
  return hits
}

// Oráculo independiente de las 37 claves de `meta` en uso (Fase 160 T6 + F150 U2 + F161 T4).
const EXPECTED_META_KEYS = [
  'accountCohort',
  'achievementClaimsActivatedAt',
  'achievementCounts',
  'achievementCumulativeBase',
  'achievementPolicyActivation',
  'achievementPrBase',
  'avatarUri',
  'birthDate',
  'bodySex',
  'collectibles',
  'exerciseFavorites',
  'exerciseRecents',
  'healthBackgroundPrompt',
  'healthLastSyncAt',
  'healthPermissionAskedAt',
  'heightCm',
  'migrationV23Dropped',
  'migrationV23Unresolved',
  'notificationLastChecked',
  'onboardingAnswers',
  'onboardingDone',
  'palette',
  'periodization.activeUid',
  'profileName',
  'routineFavorites',
  'sectionTipsSeen',
  'seedVersion',
  'settings',
  'stepsGoal',
  'strideLengthCm',
  'theme',
  'tourDone',
  'tourPending',
  'unlockedAchievements',
  'wearableConnected',
  'wearableLastSyncAt',
  'wearableLastSyncByType',
].sort()

const EXPECTED_SYNCED = [
  'profileName', 'heightCm', 'bodySex', 'birthDate', 'stepsGoal', 'strideLengthCm',
  'onboardingAnswers', 'onboardingDone', 'exerciseFavorites', 'routineFavorites',
  'periodization.activeUid',
  'achievementClaimsActivatedAt', 'achievementCumulativeBase',
  'achievementPolicyActivation', 'achievementPrBase',
].sort()

const EXPECTED_CARRIED = [
  'settings', 'theme', 'palette', 'tourDone', 'tourPending', 'sectionTipsSeen',
  'healthBackgroundPrompt', 'healthPermissionAskedAt', 'wearableConnected',
].sort()

const EXPECTED_USER_DATA = [
  'onboardingDone', 'onboardingAnswers', 'avatarUri', 'stepsGoal', 'strideLengthCm',
].sort()

describe('claves de meta', () => {
  it('el registro META_KEYS cubre las 37 claves y cada valor es su propio nombre', () => {
    expect([...Object.values(META_KEYS)].sort()).toEqual(EXPECTED_META_KEYS)
    for (const [key, value] of Object.entries(META_KEYS)) expect(value, key).toBe(key)
  })

  it('la política cubre exactamente el registro y deriva listas que conservan la clasificación', () => {
    expect(Object.keys(META_KEY_POLICY).sort()).toEqual(EXPECTED_META_KEYS)
    expect([...SYNCED_META_KEYS].sort()).toEqual(EXPECTED_SYNCED)
    expect([...DEVICE_META_KEYS].sort()).toEqual(
      EXPECTED_META_KEYS.filter((k) => !EXPECTED_SYNCED.includes(k)),
    )
    expect([...CARRIED_DEVICE_META_KEYS].sort()).toEqual(EXPECTED_CARRIED)
    expect([...USER_DATA_META_KEYS].sort()).toEqual(EXPECTED_USER_DATA)
  })

  it('USER_META_KEYS de la cohorte es la lista derivada de la política (sin copia local)', () => {
    expect([...USER_META_KEYS].sort()).toEqual([...USER_DATA_META_KEYS].sort())
  })

  it('toda clave de meta del código está clasificada', () => {
    const known = new Set<string>([...SYNCED_META_KEYS, ...DEVICE_META_KEYS])
    const unclassified = [...metaKeysInSource()].filter((k) => !known.has(k)).sort()
    expect(unclassified).toEqual([])
  })

  it('ninguna clave de meta se escribe como literal fuera de metaKeys.ts', () => {
    expect(metaKeyLiteralsOutsideRegistry()).toEqual([])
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
    for (const k of ['profileName', 'heightCm', 'bodySex', 'birthDate', 'stepsGoal', 'onboardingAnswers', 'periodization.activeUid', 'achievementCumulativeBase', 'achievementPrBase', 'achievementPolicyActivation', 'achievementClaimsActivatedAt']) {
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
