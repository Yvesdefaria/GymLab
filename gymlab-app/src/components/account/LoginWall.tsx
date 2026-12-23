// F149.1 (S2): muro de login de la puerta de arranque. Pantalla única sin barra de
// pestañas ni rutas de la app; el callback del enlace lo sigue manejando AuthProvider.
import { useTranslation } from 'react-i18next'
import { LoginFlow } from './LoginFlow'

export const LoginWall = () => {
  const { t } = useTranslation()
  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto w-full max-w-xl px-4 pb-10 pt-10">
        <h1 className="font-display text-2xl tracking-wide text-fg">
          {t('legacy.login.title')}
        </h1>
        <LoginFlow />
      </div>
    </div>
  )
}
