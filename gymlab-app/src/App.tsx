// Componente raíz: providers, enrutador y hooks globales de UI.
import { Suspense, lazy } from 'react'
import { AppRouter } from './app/router'
import { Providers } from './app/providers'
import { accountsUiEnabled } from './contracts/featureFlags'
import { useGlobalDragScroll } from './hooks/useGlobalDragScroll'
import { usePhotoRestore } from './hooks/usePhotoRestore'

// Hooks globales que escriben en Dexie: viven dentro de Providers para no montarse (ni abrir
// la base) mientras la copia previa a una migración no está asegurada (F148.5 a). El evento
// nativo `appRestoredResult` se retiene hasta que haya listener, así que no se pierde.
const DataHooks = () => {
  // Recupera fotos si Android mató la app con la cámara abierta.
  usePhotoRestore()
  return null
}

// F148.7: la cadena de la ventana legacy se carga con import dinámico solo con el
// interruptor encendido; apagado el árbol es exactamente el de siempre y el entry no crece.
const LegacyWindowGate = lazy(() =>
  import('./components/legacy/LegacyWindowGate').then((m) => ({ default: m.LegacyWindowGate })),
)

// F148.4 T2: el provider de auth (y authRepo) también vive en un chunk diferido; con
// el interruptor apagado no se descarga ni se monta nada de cuentas.
const AuthGate = lazy(() =>
  import('./components/account/AuthGate').then((m) => ({ default: m.AuthGate })),
)

// Compone el árbol de la aplicación.
const App = () => {
  // Scroll por arrastre activo en toda la UI móvil.
  useGlobalDragScroll()
  return (
    <Providers>
      <DataHooks />
      {accountsUiEnabled() ? (
        <Suspense fallback={null}>
          <AuthGate>
            <LegacyWindowGate>
              <AppRouter />
            </LegacyWindowGate>
          </AuthGate>
        </Suspense>
      ) : (
        <AppRouter />
      )}
    </Providers>
  )
}

export default App
