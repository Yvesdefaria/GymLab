// UUID v4 no criptográfico de respaldo: `crypto.randomUUID` no existe en http LAN.
// UUID v4 no criptográfico de respaldo: `crypto.randomUUID` no existe en http LAN.
export function newUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}
