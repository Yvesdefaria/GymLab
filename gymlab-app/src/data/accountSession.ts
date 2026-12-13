// F148.4 (C1): el único lugar que cambia la base activa según la sesión. Otra cuenta o
// cerrar sesión → guarda el id y recarga (la base nunca se cambia en caliente). La misma
// cuenta (p. ej. el proveedor renovó el token) no hace nada: recargar ahí sería un bucle.
import type { AuthSession } from '@/domain/auth'
import { bootAccountId, writeActiveAccountId } from './activeAccount'

export interface AccountSwitchDeps {
  currentAccountId: () => string | null
  writeActiveAccountId: (id: string | null) => void
  reload: () => void
}

export const defaultAccountSwitchDeps: AccountSwitchDeps = {
  currentAccountId: bootAccountId,
  writeActiveAccountId: (id) => writeActiveAccountId(id),
  reload: () => window.location.replace('/'),
}

export const applySession = (
  session: AuthSession | null,
  deps: AccountSwitchDeps = defaultAccountSwitchDeps,
): 'switched' | 'unchanged' => {
  const next = session?.userId.toLowerCase() ?? null
  if (next === deps.currentAccountId()) return 'unchanged'
  // Si el id es inválido, writeActiveAccountId lanza antes de recargar: nada cambia.
  deps.writeActiveAccountId(next)
  deps.reload()
  return 'switched'
}
