// F148.4 (C1): una base local por cuenta. Sin cuenta, los nombres son exactamente los de
// siempre; con cuenta, cada usuario tiene su base y su copia previa propias. El id solo
// se usa si tiene formato UUID: un valor raro nunca arma el nombre de una base.
export const ANON_DB_NAME = 'GymLabDB'
export const ANON_BACKUP_DB_NAME = 'GymLabBackup'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isValidAccountId = (id: string | null | undefined): id is string =>
  typeof id === 'string' && UUID_RE.test(id)

const suffixed = (base: string, id: string | null | undefined): string =>
  isValidAccountId(id) ? `${base}__${id.toLowerCase()}` : base

export const dbNameFor = (accountId: string | null | undefined): string => suffixed(ANON_DB_NAME, accountId)

// F150 U3: solo las bases de cuenta tienen motor de sync; la anónima no.
export const isAccountDbName = (name: string | null | undefined): boolean => {
  const prefix = `${ANON_DB_NAME}__`
  return typeof name === 'string' && name.startsWith(prefix) && isValidAccountId(name.slice(prefix.length))
}

export const backupDbNameFor = (accountId: string | null | undefined): string =>
  suffixed(ANON_BACKUP_DB_NAME, accountId)
