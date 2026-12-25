// @vitest-environment jsdom
// Propósito: La pantalla Reloj cubre todos sus estados honestos (carga, no disponible web/iOS/Android, sin conectar, permiso parcial, conectado sin datos, conectado con datos, error de sync), el héroe con pulso o siguiente dato, las fechas de sueño/reposo, los entrenos solo del reloj y el origen; las acciones no escriben ni explotan en solo lectura.
// Cubre: Fase 161 T5 (S2, S4, S6, S7, S8, S9) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/WearableSyncView.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import {
  addLocalDays,
  toLocalDateStr,
} from '@/domain/dates'
import { formatDate, formatDayShort } from '@/lib/intl'
import type {
  UseWearablesOverviewResult,
} from '@/hooks/useWearables'
import type {
  WearableOverviewRestingHr,
  WearableOverviewSession,
  WearableOverviewSleep,
  WearableOverviewWatchSession,
  WearablePermissions,
} from '@/domain/wearables'

const hoisted = vi.hoisted(() => ({
  platform: 'android' as 'android' | 'ios' | 'web',
  overview: null as unknown as UseWearablesOverviewResult,
  live: {
    snapshot: {
      statusKnown: true,
      supported: false,
      bluetoothOn: false,
      permission: false,
      device: null,
      state: 'idle',
      active: false,
      bpm: null,
      stale: false,
      lastSampleAt: null,
    },
    pair: async () => ({ result: 'unsupported', device: null }),
    unpair: async () => false,
    reconnect: async () => undefined,
  },
}))

vi.mock('@/platform', () => ({ platformName: () => hoisted.platform }))
vi.mock('@/hooks/useWearables', () => ({
  useWearablesOverview: () => hoisted.overview,
  useWorkoutHeartRate: () => ({}),
}))
vi.mock('@/hooks/useLiveHeartRate', () => ({
  useLiveHeartRateTest: () => hoisted.live,
  useLiveHeartRateWorkout: () => ({ snapshot: hoisted.live.snapshot, reconnect: async () => undefined }),
}))

import { WearableSyncView } from '@/pages/WearableSyncView'

const ALL: WearablePermissions = {
  heartRate: true,
  sleep: true,
  restingHeartRate: true,
  exercise: true,
  calories: true,
}
const NONE: WearablePermissions = {
  heartRate: false,
  sleep: false,
  restingHeartRate: false,
  exercise: false,
  calories: false,
}
const NO_DATA_OUTCOMES = {
  heartRate: 'noData',
  sleep: 'noData',
  restingHeartRate: 'noData',
  exercise: 'noData',
  calories: 'noData',
} as const
const NO_PERMISSION_OUTCOMES = {
  heartRate: 'noPermission',
  sleep: 'noPermission',
  restingHeartRate: 'noPermission',
  exercise: 'noPermission',
  calories: 'noPermission',
} as const
const OK_OUTCOMES = {
  heartRate: 'ok',
  sleep: 'ok',
  restingHeartRate: 'ok',
  exercise: 'ok',
  calories: 'ok',
} as const

const makeOverview = (
  overrides: Partial<UseWearablesOverviewResult> = {},
): UseWearablesOverviewResult => ({
  latestSession: null,
  lastSleep: null,
  restingHeartRate: null,
  unmatchedWatchSessions: [],
  sourceLabel: null,
  lastUpdatedAt: null,
  status: 'notConnected',
  statusKnown: true,
  loading: false,
  readOnly: false,
  permissions: { ...NONE },
  outcomes: { ...NO_PERMISSION_OUTCOMES },
  connect: vi.fn(async () => {}),
  refresh: vi.fn(async () => {}),
  openHealthConnectSettings: vi.fn(async () => {}),
  openPlayStore: vi.fn(async () => {}),
  ...overrides,
})

const points = (count = 12) =>
  Array.from({ length: count }, (_, index) => ({
    t: new Date(2026, 11, 21, 18, 32).getTime() + index * 60_000,
    bpm: 110 + index * 4,
  }))

const makeSession = (today: string): WearableOverviewSession => {
  const startedAt = new Date(`${today}T18:32:00`).toISOString()
  const finishedAt = new Date(`${today}T19:36:00`).toISOString()
  return {
    workout: {
      id: 7,
      uid: 'w-7',
      startedAt,
      finishedAt,
      routineId: null,
      routineDayId: null,
      localDate: today,
      notes: '',
    },
    heartRate: {
      id: 1,
      workoutUid: 'w-7',
      source: 'com.reloj',
      avgBpm: 121,
      maxBpm: 158,
      sampleCount: 12,
      curveKind: 'curve',
      points: points(),
      updatedAt: new Date().toISOString(),
    },
    sourceLabel: 'Reloj de prueba',
    watchCalories: 412,
    watchSession: {
      id: 's1',
      sessionKey: 'com.reloj:s1',
      startMs: Date.parse(startedAt),
      endMs: Date.parse(finishedAt),
      localDate: today,
      type: 'strength_training',
      title: 'Pesas',
      calories: 412,
      source: 'com.reloj',
      sourceLabel: 'Reloj de prueba',
    },
  }
}

const makeSleep = (localDate: string): WearableOverviewSleep => {
  const start = new Date(`${localDate}T07:00:00`)
  start.setDate(start.getDate() - 1)
  start.setHours(23, 48, 0, 0)
  const end = new Date(`${localDate}T07:00:00`)
  return {
    localDate,
    startMs: start.getTime(),
    endMs: end.getTime(),
    asleepMinutes: 432,
    source: 'com.reloj',
    sourceLabel: 'Reloj de prueba',
  }
}

const makeResting = (localDate: string): WearableOverviewRestingHr => ({
  localDate,
  t: new Date(`${localDate}T07:00:00`).getTime(),
  bpm: 56,
  source: 'com.reloj',
  sourceLabel: 'Reloj de prueba',
})

const makeWatchOnly = (
  overrides: Partial<WearableOverviewWatchSession> = {},
): WearableOverviewWatchSession => ({
  id: 'solo',
  sessionKey: 'com.reloj:solo',
  startMs: new Date('2026-12-20T10:00:00').getTime(),
  endMs: new Date('2026-12-20T10:42:00').getTime(),
  localDate: '2026-12-20',
  type: 'walking',
  title: 'Caminata',
  calories: 98,
  source: 'com.reloj',
  sourceLabel: 'Reloj de prueba',
  ...overrides,
})

const renderView = () =>
  render(
    <MemoryRouter initialEntries={['/wearables']}>
      <WearableSyncView />
    </MemoryRouter>,
  )

beforeEach(() => {
  hoisted.platform = 'android'
  hoisted.overview = makeOverview()
})

afterEach(cleanup)

describe('WearableSyncView — estados', () => {
  it('muestra carga y no declara permisos faltantes antes de conocer el estado', () => {
    hoisted.overview = makeOverview({
      loading: true,
      statusKnown: false,
      status: 'partial',
      permissions: { ...ALL, sleep: false },
    })
    const { rerender } = renderView()
    expect(screen.getByRole('status').textContent).toContain('Cargando datos del reloj…')
    expect(screen.queryByText('Falta tu permiso')).toBeNull()

    hoisted.overview = makeOverview({
      loading: false,
      statusKnown: false,
      status: 'partial',
      permissions: { ...ALL, sleep: false },
    })
    rerender(
      <MemoryRouter initialEntries={['/wearables']}>
        <WearableSyncView />
      </MemoryRouter>,
    )
    expect(screen.getByRole('status').textContent).toContain('Cargando datos del reloj…')
    expect(screen.queryByText('Falta tu permiso')).toBeNull()
  })

  it.each(['web', 'ios'] as const)(
    'en %s sin plataforma dice que funciona en la app para Android y Apple Watch sigue Pronto',
    (platform) => {
      hoisted.platform = platform
      hoisted.overview = makeOverview({
        status: 'unavailable',
        outcomes: { ...NO_PERMISSION_OUTCOMES },
      })
      renderView()
      expect(screen.getByText('Disponible en la app para Android')).toBeTruthy()
      expect(screen.getByText(/En web y iPhone todavía no está disponible/)).toBeTruthy()
      expect(screen.getByText('Apple Watch')).toBeTruthy()
      expect(screen.getByText('Pronto')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Conectar' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Abrir en Play Store' })).toBeNull()
    },
  )

  it('en Android sin Health Connect explica el problema y abre Play Store por el puente', () => {
    hoisted.platform = 'android'
    const overview = makeOverview({
      status: 'unavailable',
      outcomes: { ...NO_PERMISSION_OUTCOMES },
    })
    hoisted.overview = overview
    renderView()
    expect(screen.getByText('Health Connect no está disponible')).toBeTruthy()
    expect(screen.getByText(/Instala o actualiza Health Connect desde Play Store/)).toBeTruthy()
    expect(screen.getByText('Apple Watch')).toBeTruthy()
    expect(screen.getByText('Pronto')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir en Play Store' }))
    expect(overview.openPlayStore).toHaveBeenCalledTimes(1)
    expect(overview.connect).not.toHaveBeenCalled()
  })

  it('sin conectar explica cómo funciona, conecta y no inventa permisos faltantes', () => {
    const overview = makeOverview({
      status: 'notConnected',
      permissions: { ...NONE },
      outcomes: { ...NO_PERMISSION_OUTCOMES },
    })
    hoisted.overview = overview
    renderView()
    expect(screen.getByText('Trae el pulso y el sueño de tu reloj')).toBeTruthy()
    expect(screen.getByText('Cómo funciona')).toBeTruthy()
    expect(screen.getByText('1. Tu reloj')).toBeTruthy()
    expect(screen.getByText('3. GymLab')).toBeTruthy()
    expect(screen.getByText('Apple Watch')).toBeTruthy()
    expect(screen.getByText('Pronto')).toBeTruthy()
    expect(screen.queryByText('Falta tu permiso')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Conectar' }))
    expect(overview.connect).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Health Connect' }))
    expect(overview.openHealthConnectSettings).toHaveBeenCalledTimes(1)
  })

  it('conectado sin datos muestra checklist, buscar de nuevo y abrir Health Connect', () => {
    const overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...NO_DATA_OUTCOMES },
    })
    hoisted.overview = overview
    renderView()
    expect(screen.getByText('Todavía no llega nada')).toBeTruthy()
    expect(screen.getByText('GymLab ya tiene permiso. Falta que la app de tu reloj comparta los datos.')).toBeTruthy()
    expect(screen.getByText('Revisa esto')).toBeTruthy()
    expect(screen.getByText('Abre la app de tu reloj')).toBeTruthy()
    expect(screen.getByText('Activa Health Connect en esa app')).toBeTruthy()
    expect(screen.getByText('Da permiso de escritura')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar de nuevo' }))
    expect(overview.refresh).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Health Connect' }))
    expect(overview.openHealthConnectSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Pulso en tu última sesión')).toBeNull()
  })

  it('parcial lista exactamente los permisos que faltan con Permitir y deja abrir Health Connect', () => {
    const today = toLocalDateStr()
    const overview = makeOverview({
      status: 'partial',
      permissions: { ...ALL, restingHeartRate: false, calories: false },
      outcomes: {
        ...OK_OUTCOMES,
        restingHeartRate: 'noPermission',
        calories: 'noPermission',
      },
      lastSleep: makeSleep(today),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: new Date(`${today}T07:42:00`).toISOString(),
    })
    hoisted.overview = overview
    renderView()
    expect(screen.getByText('Permisos que faltan')).toBeTruthy()
    expect(screen.getAllByText('Falta tu permiso')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Permitir Pulso en reposo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Permitir Calorías' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Permitir Pulso' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Permitir Sueño' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Permitir Entrenos' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Permitir Pulso en reposo' }))
    expect(overview.connect).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Health Connect' }))
    expect(overview.openHealthConnectSettings).toHaveBeenCalledTimes(1)
  })

  it('conectado con datos muestra héroe de pulso, hoy, entrenos solo del reloj y origen', () => {
    const today = toLocalDateStr()
    const session = makeSession(today)
    const sleep = makeSleep(today)
    const overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      latestSession: session,
      lastSleep: sleep,
      restingHeartRate: makeResting(today),
      unmatchedWatchSessions: [
        makeWatchOnly(),
        makeWatchOnly({
          id: 'solo-2',
          sessionKey: 'com.reloj:solo-2',
          localDate: '2026-12-19',
          type: 'running',
          title: null,
          calories: null,
          startMs: new Date('2026-12-19T12:00:00').getTime(),
          endMs: new Date('2026-12-19T12:30:00').getTime(),
        }),
      ],
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: new Date(`${today}T07:42:00`).toISOString(),
    })
    hoisted.overview = overview
    renderView()

    expect(screen.getByRole('heading', { level: 1, name: 'Reloj' })).toBeTruthy()
    expect(screen.getByText('Pulso en tu última sesión')).toBeTruthy()
    expect(screen.getByText('lpm de media').parentElement?.textContent).toContain('121')
    expect(screen.getByText(/máximo 158 lpm/)).toBeTruthy()
    expect(
      screen.getByRole('img', {
        name: 'Pulso durante la sesión: media 121, máximo 158 lpm',
      }),
    ).toBeTruthy()
    const sessionLink = screen.getByRole('link', { name: /Ver sesión/ })
    expect(sessionLink.getAttribute('href')).toBe('/entrenamiento/7')

    expect(screen.getByRole('heading', { name: 'Hoy' })).toBeTruthy()
    expect(screen.getByText(/Anoche ·/)).toBeTruthy()
    expect(screen.getByText('7 h 12 min')).toBeTruthy()
    const sleepStartLabel = formatDate(new Date(sleep.startMs!), 'es', {
      hour: '2-digit',
      minute: '2-digit',
    })
    const sleepEndLabel = formatDate(new Date(sleep.endMs!), 'es', {
      hour: '2-digit',
      minute: '2-digit',
    })
    expect(screen.getByText(/Anoche ·/).textContent).toContain(
      `${sleepStartLabel} – ${sleepEndLabel}`,
    )
    expect(screen.getByText('Pulso en reposo')).toBeTruthy()
    expect(screen.getByText(`56 lpm`)).toBeTruthy()

    expect(screen.getByRole('heading', { name: 'Entrenos solo del reloj' })).toBeTruthy()
    expect(screen.getByText('No cuentan para tu racha ni tus logros.')).toBeTruthy()
    const walkingRow = screen.getByText('Caminata').closest('li')!
    expect(walkingRow.textContent).toContain('42 min')
    expect(walkingRow.textContent).toContain('98 kcal')
    expect(walkingRow.textContent).not.toContain('lpm')
    const runningRow = screen.getByText('Correr').closest('li')!
    expect(runningRow.textContent).toContain('30 min')
    expect(runningRow.textContent).not.toContain('kcal')
    expect(runningRow.textContent).not.toContain('lpm')

    expect(screen.getByRole('heading', { name: 'Origen' })).toBeTruthy()
    expect(screen.getByText('Reloj de prueba')).toBeTruthy()
    const updated = `Actualizado hoy, ${formatDate(new Date(`${today}T07:42:00`), 'es', { hour: '2-digit', minute: '2-digit' })}`
    expect(screen.getByText(updated)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Permisos' }))
    expect(overview.openHealthConnectSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Falta tu permiso')).toBeNull()
  })

  it('sin calorías del reloj solo muestra día y duración, sin inventar lpm ni kcal', () => {
    hoisted.overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      unmatchedWatchSessions: [
        makeWatchOnly({ calories: null, title: null, type: 'running' }),
      ],
      sourceLabel: 'Reloj de prueba',
    })
    const { container } = renderView()
    const row = screen.getByText('Correr').closest('li')!
    const weekday = formatDate(
      new Date('2026-12-20T12:00:00'),
      'es',
      { weekday: 'long' },
    )
    expect(row.textContent).toContain(
      `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · 42 min`,
    )
    expect(row.textContent).not.toContain('kcal')
    expect(row.textContent).not.toContain('lpm')
    expect(container.textContent).not.toMatch(/lpm/)
  })

  it('sin pulso de sesión usa el sueño como héroe y solo dice Anoche si es de hoy', () => {
    const today = toLocalDateStr()
    hoisted.overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      lastSleep: makeSleep(today),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: new Date(`${today}T07:42:00`).toISOString(),
    })
    const { rerender } = renderView()
    expect(screen.getByText('Anoche dormiste')).toBeTruthy()
    expect(screen.getAllByText('7 h 12 min').length).toBeGreaterThan(0)
    expect(screen.queryByText('Pulso en tu última sesión')).toBeNull()

    const older = addLocalDays(today, -2)
    hoisted.overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      lastSleep: makeSleep(older),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: null,
    })
    rerender(
      <MemoryRouter initialEntries={['/wearables']}>
        <WearableSyncView />
      </MemoryRouter>,
    )
    expect(screen.queryByText('Anoche dormiste')).toBeNull()
    expect(screen.queryByText('Anoche')).toBeNull()
    expect(screen.getByText(`Sueño del ${formatDayShort(older, 'es')}`)).toBeTruthy()
    expect(screen.getAllByText(new RegExp(formatDayShort(older, 'es'))).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Últimos datos' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Hoy' })).toBeNull()
  })

  it('sin sueño ni sesión usa el pulso en reposo como héroe con Hoy o su fecha', () => {
    const today = toLocalDateStr()
    hoisted.overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      restingHeartRate: makeResting(today),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: null,
    })
    const { rerender } = renderView()
    expect(screen.getAllByText('Pulso en reposo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Hoy').length).toBeGreaterThan(0)

    const older = addLocalDays(today, -3)
    hoisted.overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES },
      restingHeartRate: makeResting(older),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: null,
    })
    rerender(
      <MemoryRouter initialEntries={['/wearables']}>
        <WearableSyncView />
      </MemoryRouter>,
    )
    expect(screen.queryByText('Hoy')).toBeNull()
    expect(screen.getAllByText(formatDayShort(older, 'es')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('56 lpm').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Últimos datos' })).toBeTruthy()
  })

  it('error de sync muestra Reintentar sin ocultar los datos guardados', () => {
    const today = toLocalDateStr()
    const overview = makeOverview({
      status: 'connected',
      permissions: { ...ALL },
      outcomes: { ...OK_OUTCOMES, heartRate: 'error' },
      latestSession: makeSession(today),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: new Date(`${today}T07:42:00`).toISOString(),
    })
    hoisted.overview = overview
    renderView()
    expect(screen.getByRole('alert').textContent).toContain(
      'No se pudieron actualizar los datos del reloj.',
    )
    expect(screen.getByText('Pulso en tu última sesión')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(overview.refresh).toHaveBeenCalledTimes(1)
  })

  it('en solo lectura sin estado conocido muestra los datos guardados sin quedarse cargando', () => {
    hoisted.overview = makeOverview({
      status: 'notConnected',
      statusKnown: false,
      readOnly: true,
      latestSession: makeSession(toLocalDateStr()),
      sourceLabel: 'Reloj de prueba',
      lastUpdatedAt: null,
    })
    renderView()
    expect(screen.getByText('Pulso en tu última sesión')).toBeTruthy()
    expect(screen.queryByText('Cargando datos del reloj…')).toBeNull()
  })
})

