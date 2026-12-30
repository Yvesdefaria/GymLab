// F150 T4b (S9 D3): clave común de la marca de origen remoto en `syncState`.
export const ORIGIN_PREFIX = 'origin:'

export const originKeyOf = (table: string, recordKey: string): string =>
  `${ORIGIN_PREFIX}${encodeURIComponent(table)}:${encodeURIComponent(recordKey)}`
