// Estado local de la sesión activa: modales, guardado, resumen y warmup (07c H9).
import { useState } from 'react'
import type { LastCompletedExercise, SessionSummary } from './types'

export const useSessionState = () => {
  const [showPicker, setShowPicker] = useState(false)
  const [showPlates, setShowPlates] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [zeroWeightConfirm, setZeroWeightConfirm] = useState(0)
  const [showWarmup, setShowWarmup] = useState(false)
  const [lastCompletedExercise, setLastCompletedExercise] =
    useState<LastCompletedExercise | null>(null)
  const [summary, setSummary] = useState<SessionSummary | null>(null)

  return {
    showPicker,
    setShowPicker,
    showPlates,
    setShowPlates,
    saving,
    setSaving,
    confirmLeave,
    setConfirmLeave,
    zeroWeightConfirm,
    setZeroWeightConfirm,
    showWarmup,
    setShowWarmup,
    lastCompletedExercise,
    setLastCompletedExercise,
    summary,
    setSummary,
  }
}
