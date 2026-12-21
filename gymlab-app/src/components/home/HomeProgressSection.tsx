// Progreso del home: fila de métricas, rutina de hoy o sesión activa y progreso
// semanal (Fase 160 T3, 07c H8).
import { ActiveSessionPreview } from "@/components/home/ActiveSessionPreview"
import { HomeEmptyNote } from "@/components/home/HomeEmptyNote"
import { HomeProgress } from "@/components/home/HomeProgress"
import { HomeStatRow } from "@/components/home/HomeStatRow"
import { TodayRoutine } from "@/components/home/TodayRoutine"
import type { WeeklySummary } from "@/domain/weeklySummary"
import type { VolumeByWorkout } from "@/domain/volume"
import type { RoutineDay, Workout } from "@/domain/types"
import type { RoutineItemWithNames } from "@/hooks/useRoutines"

interface HomeProgressSectionProps {
  hasWorkouts: boolean
  hasActiveWorkout: boolean
  streak: number
  weeklySummary: WeeklySummary | null
  weeklyVolume: number
  units: string
  todayDay: RoutineDay | null
  todayItems: RoutineItemWithNames[]
  routineSlug?: string
  workouts: Workout[]
  volumes: VolumeByWorkout
}

export const HomeProgressSection = ({
  hasWorkouts,
  hasActiveWorkout,
  streak,
  weeklySummary,
  weeklyVolume,
  units,
  todayDay,
  todayItems,
  routineSlug,
  workouts,
  volumes,
}: HomeProgressSectionProps) => (
  <>
    {hasWorkouts && (
      <HomeStatRow
        streak={streak}
        sessions={weeklySummary?.sessions ?? 0}
        volume={weeklyVolume}
        units={units}
      />
    )}

    {hasActiveWorkout ? (
      <ActiveSessionPreview />
    ) : todayDay && todayItems.length > 0 ? (
      <TodayRoutine items={todayItems} routineSlug={routineSlug} />
    ) : null}

    {!hasWorkouts && <HomeEmptyNote />}

    {hasWorkouts && (
      <HomeProgress
        workouts={workouts}
        volumes={volumes}
        summary={weeklySummary}
        units={units}
      />
    )}
  </>
)
