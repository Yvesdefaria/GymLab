import { useProgressPhotoList } from '@/hooks/useProgressPhotos'
import { useBodyWeights } from '@/hooks/achievements/BodyContext'
import { ProgressPhotosComparePage } from './ProgressPhotosComparePage'

export const ProgressPhotosCompareRoute = () => {
  // F120/PH-1: comparar lee la lista completa con el hook compartido (el proveedor
  // global ya no materializa las fotos). El peso sale de la capa única para el delta A/B.
  const photos = useProgressPhotoList()
  const bodyWeights = useBodyWeights()
  return <ProgressPhotosComparePage photos={photos} bodyWeights={bodyWeights} />
}
