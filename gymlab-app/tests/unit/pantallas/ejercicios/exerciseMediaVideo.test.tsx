// @vitest-environment jsdom
// Propósito: La media de la ficha de ejercicio queda preparada para el video corto futuro.
// Cubre: F132.7
// F132.7: la media de la ficha de ejercicio queda preparada para el video corto futuro.
// Hoy no hay datos de video; cuando exista `videoUrl`, debe reproducirse en loop, sin audio
// y con la imagen como poster, sin romper el fallback de imágenes.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import '@/i18n'
import { ExerciseMedia } from '@/components/exercise/ExerciseMedia'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ExerciseMedia — video corto', () => {
  it('renderiza un video muted, loop e inline cuando recibe videoUrl', () => {
    const { container } = render(
      <ExerciseMedia
        name="Sentadilla"
        imageUrls={['/images/sentadilla.jpg']}
        videoUrl="/videos/sentadilla.mp4"
      />,
    )

    const video = container.querySelector('video') as HTMLVideoElement
    expect(video).not.toBeNull()
    expect(video.getAttribute('src')).toBe('/videos/sentadilla.mp4')
    expect(video.getAttribute('poster')).toBe('/images/sentadilla.jpg')
    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.playsInline).toBe(true)
    expect(video.getAttribute('preload')).toBe('metadata')
    expect(video.getAttribute('aria-label')).toContain('Sentadilla')
  })

  it('sin videoUrl sigue mostrando la imagen de referencia', () => {
    const { container } = render(
      <ExerciseMedia name="Sentadilla" imageUrls={['/images/sentadilla.jpg']} />,
    )

    expect(container.querySelector('video')).toBeNull()
    const img = container.querySelector('img')
    expect(img?.getAttribute('src')).toBe('/images/sentadilla.jpg')
  })

  it('si el video falla, cae a la imagen sin romper la ficha', () => {
    const { container } = render(
      <ExerciseMedia
        name="Sentadilla"
        imageUrls={['/images/sentadilla.jpg']}
        videoUrl="/videos/roto.mp4"
      />,
    )

    const video = container.querySelector('video')
    expect(video).not.toBeNull()
    fireEvent.error(video as HTMLVideoElement)

    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/sentadilla.jpg')
  })

  it('con prefers-reduced-motion no monta el video y deja la foto', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))

    const { container } = render(
      <ExerciseMedia
        name="Sentadilla"
        imageUrls={['/images/sentadilla.jpg']}
        videoUrl="/videos/sentadilla.mp4"
      />,
    )

    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/images/sentadilla.jpg')
  })
})

// Un backup restaurado puede reemplazar exercise.imageUrls con cualquier host.
// El componente solo renderiza assets locales o data URLs de imagen.
describe('ExerciseMedia — URLs restauradas', () => {
  it('descarta el host externo y conserva el asset local', () => {
    const { container } = render(
      <ExerciseMedia
        name="Sentadilla"
        imageUrls={['https://collector.example/x.png', '/exercises/sentadilla/0.jpg']}
      />,
    )
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toBe('/exercises/sentadilla/0.jpg')
  })

  it('sin URLs seguras muestra el placeholder', () => {
    const { container } = render(
      <ExerciseMedia name="Sentadilla" imageUrls={['https://collector.example/x.png']} />,
    )
    expect(container.querySelector('img')).toBeNull()
  })
})

