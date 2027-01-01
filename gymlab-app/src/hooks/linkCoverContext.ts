// F150 U7 (L6): estado mínimo que AppShell necesita para cubrir la app con una
// pantalla neutra durante el vínculo. Contexto aparte y sin imports de cuentas para
// que el grafo estático de arranque con el interruptor apagado no cargue nada de auth.
import { createContext, useContext } from 'react'

export interface LinkCoverState {
  coversApp: boolean
  hydrated: boolean
}

export const EMPTY_LINK_COVER_STATE: LinkCoverState = { coversApp: false, hydrated: true }

export const LinkCoverContext = createContext<LinkCoverState>(EMPTY_LINK_COVER_STATE)

export const useLinkCover = (): LinkCoverState => useContext(LinkCoverContext)
