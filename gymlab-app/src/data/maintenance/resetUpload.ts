// F148.8 (S2/S3): puerto de subida previa al reset con cuenta. F150 U4 enchufa la
// subida real de forma diferida (no suma peso al arranque): el puerto vuelve a
// 'confirmed' solo si el servidor confirmo toda la cola y la cuenta fue inicializada.
export type ResetUploadOutcome = 'confirmed' | 'unavailable' | 'offline' | 'failed'

export type ResetUploadPort = () => Promise<ResetUploadOutcome>

export const defaultResetUploadPort: ResetUploadPort = async () => {
  const { runDefaultResetUpload } = await import('@/data/sync/resetUploadPort')
  return runDefaultResetUpload()
}
