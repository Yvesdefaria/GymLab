// Héroe editorial de la home: cabecera con fecha, aviso de instalación, hero y
// semana actual (Fase 160 T3, 07c H8).
import { useTranslation } from "react-i18next"
import { AppHeader } from "@/components/layout/AppHeader"
import { WeekCalendar } from "@/components/calendar/WeekCalendar"
import { InstallBanner } from "@/components/ui/InstallBanner"
import { HeroCard } from "@/components/home/HeroCard"
import type { ActiveProgram, RoutineDay } from "@/domain/types"

interface HomeHeroSectionProps {
  dateLabel: string
  showInstallPrompt: boolean
  heroImage: string
  hasActiveWorkout: boolean
  todayDone: boolean
  todayDay: RoutineDay | null
  todayGroups: string[]
  program: ActiveProgram | null | undefined
  sessionPct: number
  programPct: number
  routineSlug?: string
  onStart: () => void
  onChangeDay: () => void
  onContinue: () => void
  showWeek: boolean
  trainedDates: Set<string>
  routineDaysCount: number
}

export const HomeHeroSection = ({
  dateLabel,
  showInstallPrompt,
  heroImage,
  hasActiveWorkout,
  todayDone,
  todayDay,
  todayGroups,
  program,
  sessionPct,
  programPct,
  routineSlug,
  onStart,
  onChangeDay,
  onContinue,
  showWeek,
  trainedDates,
  routineDaysCount,
}: HomeHeroSectionProps) => {
  const { t } = useTranslation()

  return (
    <>
      <AppHeader kicker={dateLabel} title={t("home.titulo")} />

      {showInstallPrompt && (
        <div className="px-4 pt-4">
          <InstallBanner />
        </div>
      )}

      <HeroCard
        heroImage={heroImage}
        hasActiveWorkout={hasActiveWorkout}
        todayDone={todayDone}
        todayDay={todayDay}
        todayGroups={todayGroups}
        program={program ?? null}
        sessionPct={sessionPct}
        programPct={programPct}
        routineSlug={routineSlug}
        onStart={onStart}
        onChangeDay={onChangeDay}
        onContinue={onContinue}
      />

      {showWeek && (
        <WeekCalendar
          trained={trainedDates}
          program={program ?? null}
          routineDaysCount={routineDaysCount}
        />
      )}
    </>
  )
}
