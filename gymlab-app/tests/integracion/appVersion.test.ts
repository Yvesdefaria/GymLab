/// <reference types="node" />
// Propósito: la versión vive solo en package.json; web y Android la leen de ahí y iOS, que no puede leerla, coincide.
// Cubre: Fase 160.D (S2) · Ejecutar: npm test -- appVersion
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { APP_VERSION } from '@/contracts/appVersion'

const read = (file: string) =>
  readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')
const { version } = JSON.parse(read('package.json')) as { version: string }

describe('versión de la app', () => {
  it('package.json declara una versión publicable y el lockfile coincide', () => {
    expect(version).toMatch(/^[1-9]\d*\.\d+\.\d+$/)
    const lock = JSON.parse(read('package-lock.json'))
    expect([lock.version, lock.packages[''].version]).toEqual([version, version])
  })

  it('la web usa la de package.json y nadie más la escribe a mano', () => {
    expect(APP_VERSION).toBe(version)
    expect(read('src/contracts/appVersion.ts')).not.toMatch(/['"]\d+\.\d+\.\d+['"]/)
    expect(read('src/pages/AjustesPage.tsx')).not.toMatch(/['"]\d+\.\d+\.\d+['"]/)
  })

  it('Android la lee de package.json', () => {
    const gradle = read('android/app/build.gradle')
    expect(gradle).toMatch(/versionName appVersionName\b/)
    expect(gradle).toContain("'package.json'")
  })

  it('iOS declara la misma', () => {
    const found = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([^;]+);/g)]
    expect(found.length).toBeGreaterThan(0)
    expect(new Set(found.map((match) => match[1]))).toEqual(new Set([version]))
  })
})
