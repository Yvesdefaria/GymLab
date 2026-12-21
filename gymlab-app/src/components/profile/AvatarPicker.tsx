// Selector de avatar de perfil: subida de foto (validada en cliente) o
// galería local de avatares predefinidos.
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Check, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { ALLOWED_MIME, isSafeAvatarUri, MAX_FILE_BYTES } from '@/lib/avatar'
import { PhotoSourceSheet } from '@/components/photos/PhotoSourceSheet'
import { capabilities } from '@/platform'
import {
  capturePhoto,
  resizeImageToDataUrl,
  type PhotoSource,
} from '@/lib/photoCapture'

// Avatares predefinidos: temas gimnasio/naturaleza/animales/urbano, sin emoji.
// Fotos de Unsplash empaquetadas en public/avatars para no hacer requests a terceros.
const PRESET_AVATARS = [
  '/avatars/avatar-01.jpg',
  '/avatars/avatar-02.jpg',
  '/avatars/avatar-03.jpg',
  '/avatars/avatar-04.jpg',
  '/avatars/avatar-05.jpg',
  '/avatars/avatar-06.jpg',
  '/avatars/avatar-07.jpg',
  '/avatars/avatar-08.jpg',
  '/avatars/avatar-09.jpg',
  '/avatars/avatar-10.jpg',
  '/avatars/avatar-11.jpg',
  '/avatars/avatar-12.jpg',
]

export const AvatarPicker = ({
  currentUri,
  onSelect,
  onClose,
}: {
  currentUri: string
  onSelect: (uri: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState(currentUri)
  const [sheetOpen, setSheetOpen] = useState(false)

  // Cierra con Escape y deja el foco en el selector al abrir.
  useOverlayDismiss(onClose)

  // Lee y valida la foto local: MIME permitido + tamaño ≤ 2 MB, luego la guarda en base64.
  const handleFile = (file: File | undefined) => {
    setError(null)
    if (!file) return
    if (!ALLOWED_MIME.has(file.type)) {
      setError(t('perfil.avatarFormatoError'))
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(t('perfil.avatarTamanoError'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      void (async () => {
        try {
          const uri = await resizeImageToDataUrl(reader.result as string, 400)
          if (isSafeAvatarUri(uri)) {
            setSelected(uri)
            onSelect(uri)
            onClose()
          }
        } catch {
          // Imagen que no carga o tarda demasiado: mismo aviso que la captura nativa.
          setError(t('perfil.avatarFormatoError'))
        }
      })()
    }
    reader.readAsDataURL(file)
  }

  // Nativo: misma fuente de foto que las fotos de progreso, resize 400 px y misma validación.
  const handleSheetSelect = async (source: PhotoSource) => {
    setSheetOpen(false)
    setError(null)
    try {
      const webPath = await capturePhoto(source)
      if (!webPath) return
      const uri = await resizeImageToDataUrl(webPath, 400)
      if (isSafeAvatarUri(uri)) {
        setSelected(uri)
        onSelect(uri)
        onClose()
      }
    } catch {
      setError(t('perfil.avatarFormatoError'))
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('perfil.avatarElegirAria')}
        className="panel-floating w-full max-w-md rounded-t-3xl p-4 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="font-display text-base font-semibold text-fg">{t('perfil.avatarTitulo')}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('perfil.avatarCerrar')}
            className="flex size-11 items-center justify-center rounded-xl text-muted transition-colors hover:text-accent-soft"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <Button
          variant="outline"
          size="md"
          className="w-full"
          onClick={() => (capabilities().camera ? setSheetOpen(true) : fileRef.current?.click())}
        >
          <Camera className="size-5" aria-hidden />
          {t('perfil.avatarSubirFoto')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept={[...ALLOWED_MIME].join(',')}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {error ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {error}
          </p>
        ) : null}

        <p className="mb-2 mt-4 kicker">{t('perfil.avatarPredefinidos')}</p>
        <div className="grid max-h-[30dvh] grid-cols-4 gap-3 overflow-y-auto pb-2">
          {PRESET_AVATARS.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => {
                setSelected(src)
                onSelect(src)
                onClose()
              }}
              aria-label={t('perfil.avatarUsarPredefinido')}
              className={`relative aspect-square overflow-hidden rounded-full border-2 transition-transform active:scale-95 ${
                selected === src ? 'animate-pop border-cta' : 'border-transparent'
              }`}
            >
              <img src={src} alt="" className="size-full object-cover" loading="lazy" />
              {selected === src ? (
                <span className="absolute bottom-0 right-0 flex size-5 items-center justify-center rounded-full bg-cta text-on-gold">
                  <Check className="size-3.5" aria-hidden />
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {sheetOpen && (
        <PhotoSourceSheet onSelect={handleSheetSelect} onClose={() => setSheetOpen(false)} />
      )}
    </div>
  )
}
