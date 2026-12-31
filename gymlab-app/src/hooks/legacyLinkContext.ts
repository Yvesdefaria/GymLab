// F150 U7: contexto para la UI del vínculo (hoja y línea de progreso). La UI no
// toca el motor ni Dexie: lee el estado tipado y llama acciones.
import { createContext, useContext } from 'react'
import type { LegacyLinkDecision } from '@/domain/legacyLink'
import type { LegacyLinkView } from '@/data/legacyLink/view'

export interface LegacyLinkActions {
  refresh: () => Promise<void>
  probeNow: () => Promise<void>
  choose: (decision: LegacyLinkDecision) => Promise<{ ok: boolean; errorCode?: string }>
  cancel: () => Promise<void>
  retry: () => Promise<void>
}

export interface LegacyLinkContextValue {
  view: LegacyLinkView
  busy: boolean
  actions: LegacyLinkActions
}

export const LegacyLinkContext = createContext<LegacyLinkContextValue | null>(null)

export const useLegacyLink = (): LegacyLinkContextValue => {
  const value = useContext(LegacyLinkContext)
  if (!value) throw new Error('useLegacyLink requiere <LegacyLinkProvider>')
  return value
}

// Versión opcional para piezas que también viven sin cuentas (p. ej. la línea de
// estado de Más en pruebas o con el interruptor apagado): null si no hay provider.
export const useLegacyLinkOptional = (): LegacyLinkContextValue | null =>
  useContext(LegacyLinkContext)
