// F150 U7: indica si el copy del vínculo está listo para el idioma actual. En `es`
// siempre lo está (es el esquema fuente); en `en` espera el chunk diferido.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ensureEnLinkCopy, isEnLinkCopyLoaded } from './linkCopy'

export const useLinkCopyReady = (): boolean => {
  const { i18n } = useTranslation()
  const lang = i18n.language
  const [ready, setReady] = useState(() => lang !== 'en' || isEnLinkCopyLoaded())

  useEffect(() => {
    if (lang !== 'en') {
      setReady(true)
      return
    }
    if (isEnLinkCopyLoaded()) {
      setReady(true)
      return
    }
    let alive = true
    void ensureEnLinkCopy().then(() => {
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [lang])

  return ready
}
