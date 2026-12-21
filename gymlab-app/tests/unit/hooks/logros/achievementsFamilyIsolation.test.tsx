// @vitest-environment jsdom
// Propósito: Una escritura de comida/body no re-renderiza consumidores de pasos/entrenamiento (EntrenarPage/ObjetivosPage) montados bajo el provider real.
// Cubre: Fase 160 · T1 (S2-S3, 07c H1) · Ejecutar: npm test
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { db } from '@/data/repositories/dexie/db'
import { mealRepo } from '@/data/repositories/facades/nutrition'
import { bodyWeightRepo } from '@/data/repositories/facades/body'
import { AchievementsDataProvider } from '@/hooks/useAchievementsData'
import { useStepDays } from '@/hooks/achievements/StepsContext'
import { useCompletedSets } from '@/hooks/achievements/TrainingStatsContext'
import { useBodyData } from '@/hooks/achievements/BodyContext'
import { toLocalDateStr } from '@/domain/dates'

const renders = { steps: 0, training: 0, body: 0 }

const StepsProbe = () => {
  renders.steps += 1
  useStepDays()
  return null
}

const TrainingProbe = () => {
  renders.training += 1
  useCompletedSets()
  return null
}

const BodyProbe = () => {
  renders.body += 1
  useBodyData()
  return null
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
  renders.steps = 0
  renders.training = 0
  renders.body = 0
})

afterEach(async () => {
  cleanup()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('aislamiento de familias del contexto de logros', () => {
  it('escribir una comida no re-renderiza consumidores de pasos ni de entrenamiento', async () => {
    render(
      <AchievementsDataProvider>
        <StepsProbe />
        <TrainingProbe />
        <BodyProbe />
      </AchievementsDataProvider>,
    )

    await waitFor(() => expect(renders.body).toBeGreaterThan(0))
    await settle()
    const baseline = { ...renders }

    await mealRepo.add({
      localDate: toLocalDateStr(),
      mealType: 'almuerzo',
      items: [],
    })
    await waitFor(() => expect(renders.body).toBeGreaterThan(baseline.body))

    expect(renders.steps).toBe(baseline.steps)
    expect(renders.training).toBe(baseline.training)
  })

  it('escribir un peso no re-renderiza consumidores de pasos ni de entrenamiento', async () => {
    render(
      <AchievementsDataProvider>
        <StepsProbe />
        <TrainingProbe />
        <BodyProbe />
      </AchievementsDataProvider>,
    )

    await waitFor(() => expect(renders.body).toBeGreaterThan(0))
    await settle()
    const baseline = { ...renders }

    await bodyWeightRepo.upsert({ localDate: toLocalDateStr(), weightKg: 80 })
    await waitFor(() => expect(renders.body).toBeGreaterThan(baseline.body))

    expect(renders.steps).toBe(baseline.steps)
    expect(renders.training).toBe(baseline.training)
  })
})
