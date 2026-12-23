// Página home «Entrenar» (/): orquesta héroe, semana, progreso, insights y pie del
// home; las derivaciones viven en pages/entrenar/ y las secciones en components/home/ (Fase 160 T3, 07c H8).
import { HomeHeroSection } from "@/components/home/HomeHeroSection"
import { LegacyHomeLine } from "@/components/legacy/LegacyHomeLine"
import { SessionHomeLine } from "@/components/account/SessionHomeLine"
import { accountsUiEnabled } from "@/contracts/featureFlags"
import { HomeProgressSection } from "@/components/home/HomeProgressSection"
import { HomeInsightsSection } from "@/components/home/HomeInsightsSection"
import { HomeFooterLinks } from "@/components/home/HomeFooterLinks"
import { HomeDayPicker } from "@/components/home/HomeDayPicker"
import { useHomeSummary } from "@/pages/entrenar/useHomeSummary"
import { useHomeInsights } from "@/pages/entrenar/useHomeInsights"
import { useHomeDayStart } from "@/pages/entrenar/useHomeDayStart"
import { formatUnits } from "@/domain/settings"

export const EntrenarPage = () => {
  const summary = useHomeSummary()
  const insights = useHomeInsights(summary)
  const dayStart = useHomeDayStart({
    program: summary.program,
    routine: summary.routine,
    daysWithItems: summary.daysWithItems,
  })

  return (
    <div className="pb-6">
      <HomeHeroSection
        dateLabel={summary.dateLabel}
        showInstallPrompt={summary.settings.showInstallPrompt}
        heroImage={summary.heroImage}
        hasActiveWorkout={summary.hasActiveWorkout}
        todayDone={summary.todayDone}
        todayDay={summary.todayDay}
        todayGroups={summary.todayGroups}
        program={summary.program}
        sessionPct={summary.sessionPct}
        programPct={summary.programPct}
        routineSlug={summary.routine?.slug}
        onStart={dayStart.handleStart}
        onChangeDay={dayStart.handleChangeDay}
        onContinue={dayStart.goToActive}
        showWeek={summary.showWeek}
        trainedDates={summary.trainedDates}
        routineDaysCount={summary.routine?.daysCount ?? 0}
      />

      {accountsUiEnabled() && <SessionHomeLine />}
      {accountsUiEnabled() && <LegacyHomeLine />}

      <div className="px-4">
        <HomeProgressSection
          hasWorkouts={summary.hasWorkouts}
          hasActiveWorkout={summary.hasActiveWorkout}
          streak={summary.streak.currentStreak}
          weeklySummary={summary.weeklySummary}
          weeklyVolume={summary.weeklyVolume}
          units={formatUnits(summary.settings.units)}
          todayDay={summary.todayDay}
          todayItems={summary.todayItems}
          routineSlug={summary.routine?.slug}
          workouts={summary.workouts}
          volumes={summary.volumes}
        />

        <HomeInsightsSection
          program={summary.program}
          hasWorkouts={summary.hasWorkouts}
          workouts={summary.workouts}
          sets={summary.sets}
          localizedCatalogExercises={summary.localizedCatalogExercises}
          setsByExercise={insights.setsByExercise}
          bodyWeightEntries={summary.bodyWeightEntries}
          recoveryScore={insights.recoveryScore}
          daysSinceLastWorkout={insights.daysSinceLastWorkout}
          journalInsight={insights.journalInsight}
          challengeLevel={insights.challengeLevel}
          statsByDuration={insights.statsByDuration}
        />

        <HomeFooterLinks
          localizedCatalogExercises={summary.localizedCatalogExercises}
          calendarAnchor={!summary.showWeek}
        />
      </div>

      <HomeDayPicker
        open={dayStart.dayPickerOpen}
        routine={summary.routine}
        daysWithItems={summary.daysWithItems}
        onSelectDay={dayStart.handleSelectDay}
        onClose={dayStart.closeDayPicker}
        emptyDay={dayStart.emptyDay}
        onConfirmEmpty={dayStart.confirmEmptyDay}
        onDismissEmpty={dayStart.dismissEmptyDay}
        showEmptyToast={dayStart.emptyDayToast}
      />
    </div>
  )
}
