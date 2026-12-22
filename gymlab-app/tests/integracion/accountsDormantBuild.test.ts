/// <reference types="node" />
// Propósito: T4 (S2) — tras npm run build, el bundle de dist/ no contiene un cliente de Supabase (host, SDK @supabase), /auth/v1 ni gotrue (cuentas dormidas hasta F148).
// Cubre: verificacion-cuentas-pre-merge T4 (S2) · Ejecutar: npm run build && npx vitest run tests/integracion/accountsDormantBuild.test.ts
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const DIST = path.join(APP, 'dist')
const TEXT_EXT = /\.(?:js|mjs|cjs|css|html|json|webmanifest|txt|map)$/i

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })

const buildFiles = (): string[] =>
  existsSync(DIST) ? walk(DIST).filter((file) => TEXT_EXT.test(file)) : []

const hitsFor = (token: string): string[] => {
  const files = buildFiles()
  expect(files.length, 'dist/ no tiene archivos de build; corre npm run build').toBeGreaterThan(0)
  return files
    .filter((file) => readFileSync(file, 'utf8').toLowerCase().includes(token))
    .map((file) => path.relative(DIST, file).replace(/\\/g, '/'))
}

describe.runIf(existsSync(DIST))('T4 · bundle sin Supabase', () => {
  it('dist/ no contiene /auth/v1 ni gotrue', () => {
    const hits = ['/auth/v1', 'gotrue'].flatMap((token) =>
      hitsFor(token).map((file) => `${file} → ${token}`),
    )
    expect(hits, `F148: el bundle publicado no debe traer auth de Supabase: ${hits.join('; ')}`).toEqual([])
  })

  // El SDK de Sentry (@sentry/react) trae su integración de terceros `supabaseIntegration`
  // (`auto.db.supabase`) en un chunk diferido: no es un cliente de GymLab. Se prohíben las
  // marcas de un cliente real (host del proyecto y SDK `@supabase/*`).
  it('dist/ no contiene un cliente de Supabase (host ni SDK @supabase)', () => {
    const hits = ['supabase.co', '@supabase/', 'supabase-js'].flatMap((token) =>
      hitsFor(token).map((file) => `${file} → ${token}`),
    )
    expect(hits, `F148: el bundle publicado no debe traer un cliente de Supabase: ${hits.join('; ')}`).toEqual([])
  })
})
