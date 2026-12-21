// Insights del home: recuperación, journal, deload, estancamientos, comparación
// con el pasado y retos dinámicos (Fase 160 T3, 07c H8).
import { RecoveryScoreCard } from "@/components/home/RecoveryScoreCard"
import { JournalInsightCard } from "@/components/insights/JournalInsightCard"
import { DeloadBanner } from "@/components/deload/DeloadBanner"
import { PlateauAlerts } from "@/components/home/PlateauAlerts"
import { PastSelfView } from "@/components/home/PastSelfView"
import { DynamicChallenges } from "@/components/challenges/DynamicChallenges"
import type { RecoveryScoreResult } from "@/domain/recoveryScore"
import type { JournalInsight } from "@/domain/journalInsights"
import type { ChallengeDuration, ChallengeStats } from "@/domain/challenges"
import type {
  ActiveProgram,
  BodyWeightEntry,
  Exercise,
  Level,
  Workout,
  WorkoutSet,
} from "@/domain/types"

interface HomeInsightsSectionProps {
  program: ActiveProgram | undefined
  hasWorkouts: boolean
  workouts: Workout[]
  sets: WorkoutSet[]
  localizedCatalogExercises: Exercise[]
  setsByExercise: Map<number, WorkoutSet[]>
  bodyWeightEntries: BodyWeightEntry[]
  recoveryScore: RecoveryScoreResult | null
  daysSinceLastWorkout: number | null
  journalInsight: JournalInsight | null
  challengeLevel: Level
  statsByDuration: Record<ChallengeDuration, ChallengeStats>
}

export const HomeInsightsSection = ({
  program,
  hasWorkouts,
  workouts,
  sets,
  localizedCatalogExercises,
  setsByExercise,
  bodyWeightEntries,
  recoveryScore,
  daysSinceLastWorkout,
  journalInsight,
  challengeLevel,
  statsByDuration,
}: HomeInsightsSectionProps) => (
  <>
    {recoveryScore && (
      <RecoveryScoreCard
        data={recoveryScore}
        daysSinceLastWorkout={daysSinceLastWorkout}
      />
    )}

    {journalInsight && <JournalInsightCard insight={journalInsight} />}

    <DeloadBanner program={program} />

    <PlateauAlerts
      sets={sets}
      exercises={localizedCatalogExercises}
      setsByExercise={setsByExercise}
    />

    <PastSelfView workouts={workouts} sets={sets} entries={bodyWeightEntries} />

    {hasWorkouts && (
      <DynamicChallenges
        level={challengeLevel}
        statsByDuration={statsByDuration}
      />
    )}
  </>
)
