// UUID v7 (RFC 9562): 48 bits de milisegundos + 12 de contador + 62 aleatorios.
// v7 reemplaza a v4 para que el uid ordene por creación. El contador cubre el caso
// real de un lote guardado en el mismo milisegundo (las series de un entreno).
// `crypto.getRandomValues` existe también en contexto inseguro (http LAN);
// `randomUUID` no, y por eso no se usa.
const MAX_SEQ = 0xfff

const hex = (value: number, size = 2): string => value.toString(16).padStart(size, '0')

const randomBytes = (size: number): Uint8Array => {
  const bytes = new Uint8Array(size)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    // Fallback no criptográfico: solo para entornos sin Web Crypto.
    for (let i = 0; i < size; i++) bytes[i] = (Math.random() * 256) | 0
  }
  return bytes
}

export const createUidGenerator = (now: () => number = Date.now) => {
  let lastMs = 0
  let seq = 0

  return (): string => {
    const current = now()
    if (current > lastMs) {
      lastMs = current
      seq = 0
    } else if (seq < MAX_SEQ) {
      seq += 1
    } else {
      // 4096 ids en el mismo milisegundo: se avanza el timestamp para no repetir.
      lastMs += 1
      seq = 0
    }

    const random = randomBytes(8)
    const variant = 0x80 | (random[0] & 0x3f)
    const tail = Array.from(random.subarray(2), (byte) => hex(byte)).join('')

    return [
      hex(Math.floor(lastMs / 0x10000), 8),
      hex(lastMs % 0x10000, 4),
      `7${hex(seq, 3)}`,
      `${hex(variant)}${hex(random[1])}`,
      tail,
    ].join('-')
  }
}

const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export const isUidV7 = (value: string): boolean => UUID_V7_RE.test(value)

export const newUid = createUidGenerator()
