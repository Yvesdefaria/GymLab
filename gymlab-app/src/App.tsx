// Componente raíz: providers, enrutador y hooks globales de UI.
import { AppRouter } from './app/router'
import { Providers } from './app/providers'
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

// Compone el árbol de la aplicación.
const App = () => {
  // Scroll por arrastre activo en toda la UI móvil.
  useGlobalDragScroll()
  return (
    <Providers>
      <DataHooks />
      <AppRouter />
    </Providers>
  )
}

export default App
