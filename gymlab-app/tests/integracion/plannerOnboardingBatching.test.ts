// @vitest-environment jsdom
/// <reference types="node" />
// Propósito: Invariantes de los fixes del lote planificador/onboarding (PLAN-1, PLAN-2, ONB-1, ONB-2).
// Cubre: F120/W4
// F120/W4 — invariantes de los fixes del lote planificador/onboarding (PLAN-1,
// PLAN-2, ONB-1, ONB-2). Mismo patrón que f120w2Regression / f120w3Regression: el
// entorno de vitest es jsdom, así que PLAN-1/PLAN-2 auditan el código FUENTE y
// ONB-1 monta el gate real con hooks y wizard sustituidos. Si un arreglo se revierte
// (fan-out por rutina, equipamiento reconstruido por rutina, wizard montado estando
// oculto o lógica duplicada en dos consumidores), lo caza.
import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const hoisted = vi.hoisted(() => ({
  status: { done: false as boolean | undefined, workoutCount: 0 },
  held: false as boolean | undefined,
  wizardMounts: 0,
}))

vi.mock('@/hooks/useOnboardingStatus', () => ({
  useOnboardingStatus: () => hoisted.status,
}))
vi.mock('@/hooks/useInitialPullHoldActive', () => ({
  useInitialPullHoldActive: () => hoisted.held,
}))
vi.mock('@/components/onboarding/OnboardingWizard', () => ({
  OnboardingWizard: () => {
    hoisted.wizardMounts += 1
    return createElement('div', { 'data-testid': 'onboarding-wizard' })
  },
}))

import { Onboarding } from '@/components/onboarding/Onboarding'

const SRC = path.resolve(process.cwd(), 'src')

// Quita comentarios para auditar CÓDIGO: la prosa nombra las queries y daría falsos positivos.
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const readSource = (relative: string) =>
  stripComments(readFileSync(path.join(SRC, relative), 'utf8'))

afterEach(() => {
  cleanup()
  hoisted.status = { done: false, workoutCount: 0 }
  hoisted.held = false
  hoisted.wizardMounts = 0
})

const CONSUMERS = ['pages/PlanificadorPage.tsx', 'components/onboarding/OnboardingWizard.tsx']

describe('F120/W4 — planificador y onboarding', () => {
  it('PLAN-1: días e ítems se leen en lote (getAllDays/getAllItems), sin fan-out por rutina', () => {
    const repo = readSource('data/repositories/dexie/routineRepo.ts')
    expect(repo).toContain('getAllDays')
    expect(repo).toContain('getAllItems')

    const types = readSource('data/repositories/types.ts')
    expect(types).toContain('getAllDays()')
    expect(types).toContain('getAllItems()')

    const hook = readSource('hooks/useRoutinePlan.ts')
    expect(hook).toContain('routineRepo.getAllDays()')
    expect(hook).toContain('routineRepo.getAllItems()')
    expect(hook).not.toMatch(/routineRepo\.getDays|routineRepo\.getItems/)

    for (const rel of CONSUMERS) {
      const source = readSource(rel)
      expect(source).not.toMatch(/routineRepo\.getDays|routineRepo\.getItems/)
      expect(source).not.toMatch(/Promise\.all\(routines\.map/)
    }
  })

  it('PLAN-2: el equipamiento exigido se resuelve en una pasada y el mapa se memoiza en el hook', () => {
    const domain = readSource('domain/routineResolution.ts')
    expect(domain).toContain('requiredEquipmentByRoutine')

    const hook = readSource('hooks/useRoutinePlan.ts')
    expect(hook).toMatch(/requiredEquipmentByRoutine\(routineData\.days/)
    expect(hook).toMatch(/useMemo\(/)
    expect(hook).not.toMatch(/requiredEquipmentOf\(/)

    // Los consumidores no rearman el mapa por rutina ni llaman al dominio directo.
    for (const rel of CONSUMERS) {
      const source = readSource(rel)
      expect(source).not.toMatch(/requiredEquipmentOf|requiredEquipmentByRoutine/)
    }
  })

  it('ONB-1: el gate no monta el wizard si el onboarding ya está hecho, hay entrenos o la primera descarga sigue en espera', () => {
    hoisted.status = { done: true, workoutCount: 0 }
    render(createElement(Onboarding))
    expect(screen.queryByTestId('onboarding-wizard')).toBeNull()
    expect(hoisted.wizardMounts).toBe(0)
    cleanup()

    hoisted.status = { done: false, workoutCount: 3 }
    render(createElement(Onboarding))
    expect(screen.queryByTestId('onboarding-wizard')).toBeNull()
    expect(hoisted.wizardMounts).toBe(0)
    cleanup()

    hoisted.status = { done: false, workoutCount: 0 }
    hoisted.held = true
    render(createElement(Onboarding))
    expect(screen.queryByTestId('onboarding-wizard')).toBeNull()
    expect(hoisted.wizardMounts).toBe(0)
    cleanup()

    // Sin datos y con la primera descarga terminada, el wizard sí se monta una vez.
    hoisted.held = false
    render(createElement(Onboarding))
    expect(screen.getByTestId('onboarding-wizard')).toBeTruthy()
    expect(hoisted.wizardMounts).toBe(1)
  })

  it('ONB-2: planificador y onboarding comparten useRoutinePlan y no duplican el armado del plan', () => {
    const hook = readSource('hooks/useRoutinePlan.ts')
    expect(hook).toMatch(/planRoutine\(/)

    for (const rel of CONSUMERS) {
      const source = readSource(rel)
      expect(source).toMatch(/useRoutinePlan\(/)
      expect(source).not.toMatch(/planRoutine\(/)
      expect(source).not.toMatch(/requiredEquipment/)
      expect(source).not.toMatch(/Promise\.all/)
    }
  })
})
