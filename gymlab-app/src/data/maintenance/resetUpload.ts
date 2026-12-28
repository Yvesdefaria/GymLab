// F148.8 (S2/S3): puerto de subida previa al reset con cuenta. Hasta F150 U4/U7 no
// existe la subida real: el puerto por defecto responde «unavailable» y el reset no
// borra nada. F150 enchufa acá la subida y la confirmación de la nube.
export type ResetUploadOutcome = 'confirmed' | 'unavailable' | 'offline' | 'failed'

export type ResetUploadPort = () => Promise<ResetUploadOutcome>

export const defaultResetUploadPort: ResetUploadPort = async () => 'unavailable'
