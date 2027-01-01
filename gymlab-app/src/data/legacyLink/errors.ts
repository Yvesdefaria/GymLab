// F150 U7: error tipado del almacenamiento local del vínculo (base anónima, copia y
// diario). Conserva la causa original para que un fallo real de disco no se confunda
// con «no hay datos» ni se trague en silencio.
export type LegacyLinkStorageErrorCode =
  | 'open-timeout'
  | 'open-blocked'
  | 'open-failed'
  | 'read-failed'
  | 'write-failed'
  | 'clear-failed'

export interface LegacyLinkStorageErrorInit {
  code: LegacyLinkStorageErrorCode
  operation: string
  cause?: unknown
}

export class LegacyLinkStorageError extends Error {
  readonly code: LegacyLinkStorageErrorCode
  readonly operation: string

  constructor(init: LegacyLinkStorageErrorInit) {
    super(
      `${init.operation}:${init.code}`,
      init.cause === undefined ? undefined : { cause: init.cause },
    )
    this.name = 'LegacyLinkStorageError'
    this.code = init.code
    this.operation = init.operation
  }
}
