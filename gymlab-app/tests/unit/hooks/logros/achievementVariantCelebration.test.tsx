// @vitest-environment jsdom
// Propósito: Regresión del blocker B1 de la verificación de T5 (F158): en la adopción legacy, el delta de chapas usaba el `counts` del render (vacío, porque la activación se escribe antes que los claims) y no anunciaba la variante que cruzaba el primer…
// Cubre: F158
// Regresión del blocker B1 de la verificación de T5 (F158): en la adopción
// legacy, el delta de chapas usaba el `counts` del render (vacío, porque la
// activación se escribe antes que los claims) y no anunciaba la variante que
// cruzaba el primer claim de ciclo. Camino real: provider + repo + hook sobre
// Dexie (no dobles).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { db } from '@/data/repositories/dexie/db'
import { metaRepo } from '@/data/repositories/dexie/metaRepo'
import {
  AchievementsDataProvider,
  useAchievementsData,
  type AchievementsData,
} from '@/hooks/useAchievementsData'
import { useAchievements } from '@/hooks/useAchievements'
import { addLocalDays, toLocalDateStr } from '@/domain/dates'
import type { Collectible } from '@/domain/achievementCollectibles'
import type { Workout, WorkoutSet } from '@/domain/types'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_COUNTS_KEY,
  UNLOCKED_ACHIEVEMENTS_KEY,
} from '@/domain/achievementKeys'

const TODAY = toLocalDateStr()
const YESTERDAY = addLocalDays(TODAY, -1)

const probe = {
  data: null as AchievementsData | null,
  newGranted: [] as Collectible[],
  achievements: [] as string[],
}

const Probe = () => {
  probe.data = useAchievementsData()
  const { achievements, newGranted } = useAchievements()
  probe.newGranted = newGranted
  probe.achievements = achievements.map((a) => a.id)
  return null
}

const workout = (id: number, localDate: string): Workout => ({
  id,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T11:00:00.000Z`,
  routineId: null,
  routineDayId: null,
  localDate,
  notes: '',
})

const set = (id: number, workoutId: number, weightKg: number): WorkoutSet => ({
  id,
  workoutId,
  exerciseId: 1,
  setNumber: 1,
  weightKg,
  reps: 10,
  completed: true,
  createdAt: `${YESTERDAY}T10:00:00.000Z`,
})

const renderApp = () =>
  render(
    <AchievementsDataProvider>
      <Probe />
    </AchievementsDataProvider>,
  )

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
  probe.data = null
  probe.newGranted = []
  probe.achievements = []
})

afterEach(async () => {
  cleanup()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('T5: delta de chapas tras la adopción legacy', () => {
  it('celebra la variante que cruza el primer claim de ciclo de un usuario adoptado', async () => {
    await metaRepo.setJson(UNLOCKED_ACHIEVEMENTS_KEY, ['volumen-semanal', 'primer-paso'])
    await metaRepo.setJson(ACHIEVEMENT_COUNTS_KEY, { 'volumen-semanal': 1, 'primer-paso': 1 })
    await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, addLocalDays(TODAY, -30))
    await db.workouts.add(workout(1, YESTERDAY))
    await db.workoutSets.add(set(1, 1, 1000))

    renderApp()
    await waitFor(() => expect(probe.data?.counts['volumen-semanal']).toBe(2), { timeout: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 900))

    expect(probe.data?.collectibles).toEqual([
      { achievementId: 'volumen-semanal', variantId: 'polished' },
    ])
    expect(probe.achievements).toContain('volumen-semanal')
    expect(probe.newGranted).toEqual([
      { achievementId: 'volumen-semanal', variantId: 'polished' },
    ])
  })
})
