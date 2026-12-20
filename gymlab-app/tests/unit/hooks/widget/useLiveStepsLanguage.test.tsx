// @vitest-environment jsdom
// Propósito: La notificación del widget en vivo sigue el idioma elegido en la app.
// Cubre: F135.4 (S5)
// F135.4 (S5): la notificación del widget en vivo sigue el idioma elegido en la app.
// El hook empuja el idioma actual al montar y cada vez que i18n cambia de idioma.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'

const { setLanguageSpy, i18nState, bridge } = vi.hoisted(() => {
  const setLanguageSpy = vi.fn(async (_lang: string) => undefined)
  return {
    setLanguageSpy,
    i18nState: { language: 'es' },
    bridge: { setLiveStepsLanguage: setLanguageSpy },
  }
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: i18nState.language } }),
}))

vi.mock('@/data/liveStepsBridge', () => bridge)

import { useLiveStepsLanguage } from '@/hooks/useLiveStepsLanguage'

beforeEach(() => {
  vi.clearAllMocks()
  i18nState.language = 'es'
  setLanguageSpy.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe('useLiveStepsLanguage', () => {
  it('al montar empuja el idioma actual de la app', () => {
    i18nState.language = 'en'

    renderHook(() => useLiveStepsLanguage())

    expect(setLanguageSpy).toHaveBeenCalledTimes(1)
    expect(setLanguageSpy).toHaveBeenCalledWith('en')
  })

  it('al cambiar el idioma vuelve a empujarlo', () => {
    const { rerender } = renderHook(() => useLiveStepsLanguage())
    expect(setLanguageSpy).toHaveBeenCalledWith('es')

    i18nState.language = 'en'
    rerender()

    expect(setLanguageSpy).toHaveBeenCalledTimes(2)
    expect(setLanguageSpy).toHaveBeenLastCalledWith('en')
  })

  it('un rerender sin cambio de idioma no reenvía nada', () => {
    const { rerender } = renderHook(() => useLiveStepsLanguage())

    rerender()

    expect(setLanguageSpy).toHaveBeenCalledTimes(1)
  })
})
