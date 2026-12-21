// @vitest-environment jsdom
// Propósito: Las secciones extraídas del home renderizan igual con datos vacíos y parciales (07c H8).
// Cubre: Fase 160 · T3 (S2, 07c H8) · Ejecutar: npm test
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { i18n } from '@/i18n'
import { HomeHeroSection } from '@/components/home/HomeHeroSection'
import { HomeProgressSection } from '@/components/home/HomeProgressSection'
import { HomeInsightsSection } from '@/components/home/HomeInsightsSection'
import { HomeFooterLinks } from '@/components/home/HomeFooterLinks'
import { HomeDayPicker } from '@/components/home/HomeDayPicker'
import type { WeeklySummary } from '@/domain/weeklySummary'
import type { RecoveryScoreResult } from '@/domain/recoveryScore'
import type { JournalInsight } from '@/domain/journalInsights'
import type {
  ActiveProgram,
  BodyWeightEntry,
  Exercise,
  Routine,
  RoutineDay,
  Workout,
  WorkoutSet,
} from '@/domain/types'
import type { RoutineItemWithNames } from '@/hooks/useRoutines'

const noop = vi.fn()

const PROGRAM: ActiveProgram = {
  id: 1,
  routineId: 1,
  startDate: '2026-01-01',
  weekdays: [1],
  createdAt: '2026-01-01T00:00:00.000Z',
}

const ROUTINE: Routine = {
  id: 1,
  slug: 'full-body',
  title: 'Full Body',
  objective: 'general',
  level: 'principiante',
  description: '',
  daysCount: 3,
}

const DAY: RoutineDay = { id: 7, routineId: 1, dayIndex: 0, name: 'Día 1' }

const ITEM: RoutineItemWithNames = {
  id: 1,
  routineDayId: 7,
  exerciseId: 1,
  exerciseName: 'Press banca',
  targetSets: 3,
  targetReps: 8,
  restSec: 90,
  order: 0,
}

const WORKOUT: Workout = {
  id: 1,
  startedAt: '2026-10-24T18:00:00.000Z',
  finishedAt: '2026-10-24T19:00:00.000Z',
  routineId: null,
  routineDayId: null,
  localDate: '2026-10-24',
  notes: '',
}

const SUMMARY: WeeklySummary = {
  sessions: 2,
  volume: 500,
  prCount: 0,
  bestDay: null,
  bestDayVolume: 0,
  prevSessions: 0,
  prevVolume: 0,
  volumePct: null,
  sessionsDelta: 2,
  tone: 'neutral',
  streakCurrent: 3,
  streakMax: 3,
}

const RECOVERY: RecoveryScoreResult = {
  score: 72,
  classification: 'ready',
  breakdown: { daysSince: 80, sleep: 70, soreness: 60, streak: 50 },
}

const INSIGHT: JournalInsight = { key: 'buenSueno', params: { pct: 12 } }

const heroProps = {
  dateLabel: 'Sábado 24 de octubre',
  showInstallPrompt: false,
  heroImage: '/images/home-hero.jpg',
  hasActiveWorkout: false,
  todayDone: false,
  todayDay: null,
  todayGroups: [],
  program: null,
  sessionPct: 0,
  programPct: 0,
  onStart: noop,
  onChangeDay: noop,
  onContinue: noop,
  showWeek: false,
  trainedDates: new Set<string>(),
  routineDaysCount: 0,
}

const emptyProgressProps = {
  hasWorkouts: false,
  hasActiveWorkout: false,
  streak: 0,
  weeklySummary: null,
  weeklyVolume: 0,
  units: 'kg',
  todayDay: null,
  todayItems: [],
  workouts: [],
  volumes: new Map<number, number>(),
}

const emptyInsightsProps = {
  program: undefined,
  hasWorkouts: false,
  workouts: [] as Workout[],
  sets: [] as WorkoutSet[],
  localizedCatalogExercises: [] as Exercise[],
  setsByExercise: new Map<number, WorkoutSet[]>(),
  bodyWeightEntries: [] as BodyWeightEntry[],
  recoveryScore: null,
  daysSinceLastWorkout: null,
  journalInsight: null,
  challengeLevel: 'principiante' as const,
  statsByDuration: {} as never,
}

afterEach(cleanup)

describe('HomeHeroSection', () => {
  it('sin programa ni semana muestra el héroe simple y la fecha', () => {
    const { container } = render(
      <MemoryRouter>
        <HomeHeroSection {...heroProps} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Sábado 24 de octubre')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: i18n.t('home.titulo') })).toBeTruthy()
    expect(screen.getByText('Ver rutinas')).toBeTruthy()
    expect(container.querySelector('[data-tour="home-calendar"]')).toBeNull()
  })

  it('con programa y semana muestra el anillo y el week strip', () => {
    const { container } = render(
      <MemoryRouter>
        <HomeHeroSection {...heroProps} program={PROGRAM} showWeek trainedDates={new Set(['2026-10-24'])} routineDaysCount={3} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('progressbar')).toBeTruthy()
    expect(screen.getByRole('button', { name: /iniciar entrenamiento/i })).toBeTruthy()
    expect(container.querySelector('[data-tour="home-calendar"]')).toBeTruthy()
  })
})

describe('HomeProgressSection', () => {
  it('sin historial muestra la nota única y ninguna métrica', () => {
    render(
      <MemoryRouter>
        <HomeProgressSection {...emptyProgressProps} />
      </MemoryRouter>,
    )
    expect(screen.getByText(i18n.t('home.sinProgresoTitulo'))).toBeTruthy()
    expect(screen.queryByText(i18n.t('home.racha'))).toBeNull()
  })

  it('con historial muestra la fila de métricas y oculta la nota vacía', () => {
    render(
      <MemoryRouter>
        <HomeProgressSection
          {...emptyProgressProps}
          hasWorkouts
          streak={3}
          weeklySummary={SUMMARY}
          weeklyVolume={500}
          workouts={[WORKOUT]}
          volumes={new Map([[1, 500]])}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('3d')).toBeTruthy()
    expect(screen.queryByText(i18n.t('home.sinProgresoTitulo'))).toBeNull()
  })

  it('con día programado muestra la rutina de hoy', () => {
    render(
      <MemoryRouter>
        <HomeProgressSection
          {...emptyProgressProps}
          todayDay={DAY}
          todayItems={[ITEM]}
          routineSlug="full-body"
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Press banca')).toBeTruthy()
  })
})

describe('HomeInsightsSection', () => {
  it('sin datos no deja rastro', () => {
    const { container } = render(
      <MemoryRouter>
        <HomeInsightsSection {...emptyInsightsProps} />
      </MemoryRouter>,
    )
    expect(container.innerHTML).toBe('')
  })

  it('con recuperación e insight muestra sus bloques', () => {
    render(
      <MemoryRouter>
        <HomeInsightsSection
          {...emptyInsightsProps}
          recoveryScore={RECOVERY}
          daysSinceLastWorkout={2}
          journalInsight={INSIGHT}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('72')).toBeTruthy()
    expect(screen.getByText(i18n.t('journalInsights.buenSueno', { pct: 12 }))).toBeTruthy()
  })
})

describe('HomeFooterLinks', () => {
  it('mantiene los atajos y el ancla del tour según la semana', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <HomeFooterLinks localizedCatalogExercises={[]} calendarAnchor />
      </MemoryRouter>,
    )
    expect(container.querySelector('[data-tour="home-calendar"]')).toBeTruthy()
    expect(container.querySelector('[data-tour="home-goals"]')).toBeTruthy()

    rerender(
      <MemoryRouter>
        <HomeFooterLinks localizedCatalogExercises={[]} calendarAnchor={false} />
      </MemoryRouter>,
    )
    expect(container.querySelector('[data-tour="home-calendar"]')).toBeNull()
    expect(container.querySelector('[data-tour="home-goals"]')).toBeTruthy()
  })
})

describe('HomeDayPicker', () => {
  const dayStartProps = {
    routine: ROUTINE,
    daysWithItems: [{ day: DAY, items: [ITEM] }],
    onSelectDay: noop,
    onClose: noop,
    onConfirmEmpty: noop,
    onDismissEmpty: noop,
  }

  it('cerrado no renderiza nada', () => {
    const { container } = render(
      <MemoryRouter>
        <HomeDayPicker {...dayStartProps} open={false} emptyDay={null} showEmptyToast={false} />
      </MemoryRouter>,
    )
    expect(container.innerHTML).toBe('')
  })

  it('abierto muestra el selector y el día vacío pide confirmación', () => {
    render(
      <MemoryRouter>
        <HomeDayPicker {...dayStartProps} open emptyDay={null} showEmptyToast={false} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('dialog', { name: i18n.t('home.elegirDia') })).toBeTruthy()

    cleanup()
    render(
      <MemoryRouter>
        <HomeDayPicker {...dayStartProps} open={false} emptyDay={7} showEmptyToast={false} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('alertdialog', { name: i18n.t('home.diaVacioTitulo') })).toBeTruthy()
  })
})
