/// <reference types="node" />
// Propósito: Guardrail de H9 — useActiveSession queda como fachada de hooks pequeños sin @capacitor y los handlers de escritura viven en módulos dedicados.
// Cubre: Fase 160 · T3 (S2, 07c H9) · Ejecutar: npm test
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const readSource = (relative: string) =>
  stripComments(readFileSync(path.join(SRC, relative), 'utf8'))

const lineCount = (relative: string): number =>
  readFileSync(path.join(SRC, relative), 'utf8').trimEnd().split(/\r?\n/).length

const countOf = (source: string, pattern: RegExp): number => source.match(pattern)?.length ?? 0

const SESSION_MODULES = [
  'hooks/activeSession/useSessionState.ts',
  'hooks/activeSession/useSessionStore.ts',
  'hooks/activeSession/useSessionDerived.ts',
  'hooks/activeSession/useSessionGuards.ts',
  'hooks/activeSession/useSessionActions.ts',
  'hooks/activeSession/useSessionFinish.ts',
]

describe('useActiveSession dividida (07c H9)', () => {
  it('la fachada queda delgada y delega en hooks/activeSession', () => {
    expect(lineCount('hooks/useActiveSession.ts')).toBeLessThanOrEqual(180)
    const facade = readSource('hooks/useActiveSession.ts')
    for (const name of [
      'useSessionDerived',
      'useSessionGuards',
      'useSessionActions',
      'useSessionFinish',
    ]) {
      expect(facade, name).toContain(name)
    }
    expect(countOf(facade, /^import\s/gm)).toBeLessThanOrEqual(12)
  })

  it('existen los módulos extraídos y ninguno importa @capacitor', () => {
    for (const file of SESSION_MODULES) {
      expect(existsSync(path.join(SRC, file)), file).toBe(true)
    }
    for (const file of ['hooks/useActiveSession.ts', ...SESSION_MODULES]) {
      expect(readSource(file), file).not.toMatch(/@capacitor\//)
    }
    // La guardia de back físico pasa por la capa de plataforma, no por Capacitor directo.
    const guards = readSource('hooks/activeSession/useSessionGuards.ts')
    expect(guards).toContain("from '@/platform'")
    expect(guards).toContain('registerBackHandler')
  })

  it('las escrituras de la sesión viven en los módulos de acciones y guardado', () => {
    const actions = readSource('hooks/activeSession/useSessionActions.ts')
    const finish = readSource('hooks/activeSession/useSessionFinish.ts')
    expect(actions).toContain('pushUndo')
    expect(actions).toMatch(/confirmLeaveConfirm/)
    expect(finish).toContain('finishWorkout()')
    expect(finish).toContain("track('workout_completed'")
  })
})
