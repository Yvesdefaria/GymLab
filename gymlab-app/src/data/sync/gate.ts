// F150 U3: la captura de escrituras a la outbox solo corre con la UI de cuentas
// encendida y dentro de una base de cuenta (nunca en la base anónima).
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { isAccountDbName } from '@/domain/accountDb'

export const syncCaptureEnabled = (dbName: string | null | undefined): boolean =>
  typeof dbName === 'string' && isAccountDbName(dbName) && accountsUiEnabled()
