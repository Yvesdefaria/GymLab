// Arranque de sesión del home: selector de día y aviso de día vacío (F99.1, 07c H8).
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useStartSession } from '@/hooks/useStartSession'
import { guardUserDataWrite } from '@/hooks/readOnlyGuard'
import { resolveDayStart } from '@/domain/routines'
import type { RoutineItemWithNames } from '@/hooks/useRoutines'
import type { ActiveProgram, Routine, RoutineDay, RoutineItem } from '@/domain/types'

export interface HomeDayStartInput {
  program: ActiveProgram | undefined
  routine: Routine | undefined
  daysWithItems: Array<{ day: RoutineDay; items: RoutineItemWithNames[] }>
}

export const useHomeDayStart = ({ program, routine, daysWithItems }: HomeDayStartInput) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const startWorkout = useActiveWorkoutStore((s) => s.startWorkout)
  const { startRoutineDay } = useStartSession()

  // Estado del selector de día y del aviso de día vacío (F99.1).
  const [dayPickerOpen, setDayPickerOpen] = useState(false)
  const [emptyDay, setEmptyDay] = useState<number | null>(null)
  const [emptyDayToast, setEmptyDayToast] = useState(false)

  // Mapa día → items para resolver el arranque con la función pura (F99.1 D4).
  const itemsByDay = useMemo(() => {
    const m = new Map<number, RoutineItem[]>()
    for (const { day, items } of daysWithItems) {
      m.set(day.id, items)
    }
    return m
  }, [daysWithItems])

  // Inicia eligiendo día cuando hay programa activo (F99.1 R1); sin programa,
  // se conserva el arranque de sesión en blanco (día libre).
  const handleStart = () => {
    if (!guardUserDataWrite()) return
    if (program && routine) {
      setDayPickerOpen(true)
      return
    }
    startWorkout();
    navigate("/entrenamiento/active");
  }

  // “Cambiar día” (F99.1 R2/D5): mismo selector que “Empezar”; el hero lo oculta
  // mientras haya sesión activa.
  const handleChangeDay = () => {
    if (program && routine) setDayPickerOpen(true)
  }

  // Arranca la sesión con el día elegido; un día sin items queda guardado por R4
  // (ConfirmSheet sobre el selector, sin crear sesión).
  const handleSelectDay = async (dayId: number) => {
    if (!routine) return
    if (!guardUserDataWrite()) return
    const resolution = resolveDayStart(dayId, itemsByDay)
    if (resolution.kind === "empty") {
      setEmptyDay(dayId)
      return
    }
    setDayPickerOpen(false)
    // Los items del selector llegan enriquecidos (nombre del ejercicio); resolveDayStart
    // opera sobre RoutineItem, así que el map usa el tipo enriquecido para el nombre.
    const items = resolution.items as RoutineItemWithNames[]
    await startRoutineDay(
      items.map((it) => ({
        exerciseId: it.exerciseId,
        exerciseName:
          it.exerciseName ??
          t("home.ejercicioFallback", { id: it.exerciseId }),
        restSec: it.restSec,
        supersetGroup: it.supersetGroup,
        targetSets: it.targetSets,
        targetReps: it.targetReps,
      })),
      routine.id,
      dayId,
    );
    navigate("/entrenamiento/active");
  }

  // Confirma la cancelación de un día vacío (R4): sin sesión, toast y vuelta a la home.
  const confirmEmptyDay = () => {
    setEmptyDay(null)
    setDayPickerOpen(false)
    setEmptyDayToast(true)
    navigate("/", { replace: true });
  }

  // Descarta el aviso y deja el selector abierto para elegir otro día (R4).
  const dismissEmptyDay = () => setEmptyDay(null)

  return {
    dayPickerOpen,
    emptyDay,
    emptyDayToast,
    handleStart,
    handleChangeDay,
    handleSelectDay,
    confirmEmptyDay,
    dismissEmptyDay,
    closeDayPicker: () => setDayPickerOpen(false),
    goToActive: () => navigate("/entrenamiento/active"),
  }
}
