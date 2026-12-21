// Overlays de inicio del home: selector de día y aviso de día vacío (F99.1, 07c H8).
import { useTranslation } from "react-i18next"
import { DaySelectorSheet } from "@/components/home/DaySelectorSheet"
import { ConfirmSheet } from "@/components/ui/ConfirmSheet"
import { EmptyDayToast } from "@/components/ui/EmptyDayToast"
import { localizeRoutine } from '@/i18n/catalog/routines'
import type { AppLanguage } from "@/contracts/language"
import type { Routine, RoutineDay } from "@/domain/types"
import type { RoutineItemWithNames } from "@/hooks/useRoutines"

interface HomeDayPickerProps {
  open: boolean
  routine: Routine | null | undefined
  daysWithItems: Array<{ day: RoutineDay; items: RoutineItemWithNames[] }>
  onSelectDay: (dayId: number) => void
  onClose: () => void
  emptyDay: number | null
  onConfirmEmpty: () => void
  onDismissEmpty: () => void
  showEmptyToast: boolean
}

export const HomeDayPicker = ({
  open,
  routine,
  daysWithItems,
  onSelectDay,
  onClose,
  emptyDay,
  onConfirmEmpty,
  onDismissEmpty,
  showEmptyToast,
}: HomeDayPickerProps) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage

  return (
    <>
      {/* Selector de día sobre el home (F99.1 D1); solo días con ejercicios (D2). */}
      {open && routine && (
        <DaySelectorSheet
          days={daysWithItems.map(({ day }) => day)}
          routineName={localizeRoutine(routine, lang).title}
          onSelectDay={onSelectDay}
          onClose={onClose}
        />
      )}

      {/* Día vacío (R4): guardado porque el selector filtra; sobre el picker que queda abierto. */}
      {emptyDay !== null && (
        <ConfirmSheet
          title={t("home.diaVacioTitulo")}
          message={t("home.diaVacioMensaje")}
          confirmLabel={t("home.diaVacioCancelar")}
          cancelLabel={t("layout.confirm.close")}
          onConfirm={onConfirmEmpty}
          onCancel={onDismissEmpty}
        />
      )}

      {showEmptyToast && <EmptyDayToast />}
    </>
  )
}
