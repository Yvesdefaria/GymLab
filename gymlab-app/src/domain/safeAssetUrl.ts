// Allowlist de URLs que pueden venir de un backup restaurado. Las reglas puras
// viven en contracts/safeAssetUrl (Fase 160 T8, 07c §7) para que lib no importe
// domain; acá queda el saneado tipado de filas restauradas.
import type { ProgressPhotoEntry } from './types'
import { normalizePhotoUri } from '@/contracts/safeAssetUrl'

export {
  isSafeExerciseImage,
  isSafeLocalAssetUrl,
  isSafePhotoUri,
  isSafeRoutineCover,
  normalizePhotoUri,
} from '@/contracts/safeAssetUrl'

// Copia de una fila restaurada con las URIs que no cumplen el contrato en null,
// para que las pantallas muestren su placeholder en vez de pedir un host ajeno.
export const sanitizeProgressPhotoEntry = (entry: ProgressPhotoEntry): ProgressPhotoEntry => ({
  ...entry,
  frontUri: normalizePhotoUri(entry.frontUri),
  sideUri: normalizePhotoUri(entry.sideUri),
  backUri: normalizePhotoUri(entry.backUri),
})
