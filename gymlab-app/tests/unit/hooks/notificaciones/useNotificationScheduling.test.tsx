// @vitest-environment jsdom
// Propósito: El agendado de avisos usa todos los entrenos de la cuenta y la racha compartida: entrenar ayer en otro teléfono no dispara inactividad ni racha.
// Cubre: F150 U5 T4b (S9 D3, L9) · Ejecutar: npx vitest run tests/unit/hooks/notificaciones/useNotificationScheduling.test.tsx
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'

const state = vi.hoisted(() => ({
  schedule: vi.fn(async (_arg: unknown) => {}),
  cancel: vi.fn(async (_id: number) => {}),
  workouts: [] as Array<Record<string, unknown>>,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@/platform', () => ({ isNative: () => true }))
vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    loaded: true,
    settings: {
      notificationsEnabled: true,
      streakReminder: true,
      inactivityReminder: true,
      trainingReminderHour: 7,
      trainingReminderMinute: 30,
    },
  }),
}))
vi.mock('@/hooks/achievements/TrainingStatsContext', () => ({
  useTrainingStats: () => ({
    workouts: state.workouts,
    streak: { currentStreak: 0, longestStreak: 0, lastWorkoutDate: null },
  }),
}))
vi.mock('@/data/localNotificationsBackend', () => ({
  getLocalNotificationsBackend: async () => ({
    checkPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    checkExactAlarm: async () => 'unknown',
    schedule: state.schedule,
    cancel: state.cancel,
  }),
}))

import { db } from '@/data/repositories/dexie/db'
import { useNotificationScheduling } from '@/hooks/useNotifications'
import { NOTIFICATION_IDS } from '@/domain/notifications'
import { T0 } from '../../../helpers/sincronizacion/pullFixtures'

beforeEach(async () => {
  vi.clearAllMocks()
  state.workouts = []
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
})

afterEach(async () => {
  cleanup()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('useNotificationScheduling · origen remoto en avisos', () => {
  it('entrenar ayer en el otro teléfono no dispara inactividad ni racha', async () => {
    const now = new Date()
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    const old = new Date(now)
    old.setDate(old.getDate() - 5)
    const format = (d: Date): string =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const remoteUid = '0193b0c4-7a11-7c3e-9a10-0000000000bb'
    const remote = {
      id: 1,
      uid: remoteUid,
      startedAt: `${format(yesterday)}T10:00:00.000Z`,
      finishedAt: `${format(yesterday)}T11:00:00.000Z`,
      routineId: null,
      routineDayId: null,
      localDate: format(yesterday),
      notes: 'otro',
      updatedAt: T0,
    }
    const localOld = {
      id: 2,
      uid: '0193b0c4-7a11-7c3e-9a10-0000000000cc',
      startedAt: `${format(old)}T10:00:00.000Z`,
      finishedAt: `${format(old)}T11:00:00.000Z`,
      routineId: null,
      routineDayId: null,
      localDate: format(old),
      notes: 'este',
      updatedAt: T0,
    }
    state.workouts = [remote, localOld]
    await db.table('syncState').put({
      key: `origin:workouts:${encodeURIComponent(remoteUid)}`,
      remoteUpdatedAt: T0,
    })

    renderHook(() => useNotificationScheduling())

    await waitFor(() =>
      expect(state.schedule).toHaveBeenCalledWith(
        expect.objectContaining({ id: NOTIFICATION_IDS.training_reminder }),
      ),
    )
    await new Promise((resolve) => setTimeout(resolve, 30))
    const ids = state.schedule.mock.calls.map(([arg]) => (arg as { id: number }).id)
    expect(ids).not.toContain(NOTIFICATION_IDS.inactivity)
    expect(ids).not.toContain(NOTIFICATION_IDS.streak_expiring)
  })
})
