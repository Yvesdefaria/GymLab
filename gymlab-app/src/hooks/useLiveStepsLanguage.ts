// F135.4 (S5): la notificación del widget en vivo sigue el idioma elegido en la app:
// empuja el idioma actual al montar y cada vez que i18n cambia de idioma.
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { setLiveStepsLanguage } from '@/data/liveStepsBridge'

export const useLiveStepsLanguage = (): void => {
  const { i18n } = useTranslation()
  const language = i18n.language
  useEffect(() => {
    void setLiveStepsLanguage(language)
  }, [language])
}
