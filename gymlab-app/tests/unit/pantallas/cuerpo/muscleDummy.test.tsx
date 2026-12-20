// @vitest-environment jsdom
// Propósito: Mapa muscular anatómico: leyenda de cinco niveles, los 18 músculos dibujados, selección por click/teclado mapeada al grupo muscular y modo no interactivo.
// Cubre: redisenar cuerpo con mapa anatomico, fatiga i18n y vinculos
// Mapa muscular anatómico: leyenda de cinco niveles, los 18 músculos dibujados,
// selección por click/teclado mapeada al grupo muscular y modo no interactivo.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@/i18n'
import { MuscleDummy } from '@/components/body/MuscleDummy'

afterEach(cleanup)

const slugsIn = (container: HTMLElement): Set<string> => {
  const slugs = new Set<string>()
  container.querySelectorAll('[data-muscle]').forEach((node) => {
    const slug = node.getAttribute('data-muscle')
    if (slug) slugs.add(slug)
  })
  return slugs
}

describe('MuscleDummy', () => {
  it('muestra los cinco niveles de la leyenda, incluido sin datos', () => {
    render(<MuscleDummy fatigue={{}} />)
    expect(screen.getByText('Recuperado')).toBeTruthy()
    expect(screen.getByText('Activo')).toBeTruthy()
    expect(screen.getByText('Fatigado')).toBeTruthy()
    expect(screen.getByText('Muy reciente')).toBeTruthy()
    expect(screen.getByText('Sin datos')).toBeTruthy()
  })

  it('dibuja los 18 músculos entre las dos vistas, sin recortar ninguno', async () => {
    const { container, rerender } = render(<MuscleDummy fatigue={{}} view="front" />)
    await waitFor(() => expect(container.querySelector('[data-muscle]')).toBeTruthy())
    const front = slugsIn(container)

    rerender(<MuscleDummy fatigue={{}} view="back" />)
    await waitFor(() => expect(container.querySelector('[data-muscle="gluteal"]')).toBeTruthy())
    const back = slugsIn(container)

    const all = new Set([...front, ...back])
    expect(all.size).toBe(18)
    expect(all.has('serratus')).toBe(true)
    expect(all.has('tibialis')).toBe(true)
    expect(all.has('hip-flexors')).toBe(true)
  })

  // F151.8: las cuatro vistas (masculino/femenino × frente/espalda) no recortan el mapa.
  it('conserva los 18 slugs en cada par frente/espalda de ambos cuerpos', async () => {
    const { container, rerender } = render(<MuscleDummy fatigue={{}} body="male" view="front" />)
    for (const body of ['male', 'female'] as const) {
      rerender(<MuscleDummy fatigue={{}} body={body} view="front" />)
      await waitFor(() => expect(container.querySelector('[data-muscle]')).toBeTruthy())
      const front = slugsIn(container)

      rerender(<MuscleDummy fatigue={{}} body={body} view="back" />)
      await waitFor(() => expect(container.querySelector('[data-muscle="gluteal"]')).toBeTruthy())
      const back = slugsIn(container)

      expect(new Set([...front, ...back]).size, body).toBe(18)
    }
  })

  it('selecciona por click y por teclado, devolviendo el grupo del músculo', async () => {
    const onSelect = vi.fn()
    render(<MuscleDummy fatigue={{ pierna: 'fatigued' }} onSelect={onSelect} />)

    const quads = await screen.findAllByRole('button', { name: 'Cuádriceps' })
    expect(quads.length).toBeGreaterThan(0)

    fireEvent.click(quads[0])
    expect(onSelect).toHaveBeenCalledWith('pierna')

    fireEvent.keyDown(quads[0], { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledTimes(2)
  })

  // F151.8: Enter y Espacio activan; Espacio no debe scrollear la página.
  it('activa con Enter y con Espacio, y consume el scroll de Espacio', async () => {
    const onSelect = vi.fn()
    render(<MuscleDummy fatigue={{}} onSelect={onSelect} />)
    const quads = await screen.findAllByRole('button', { name: 'Cuádriceps' })

    fireEvent.keyDown(quads[0], { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('pierna')

    onSelect.mockClear()
    const notPrevented = fireEvent.keyDown(quads[0], { key: ' ' })
    expect(onSelect).toHaveBeenCalledWith('pierna')
    expect(notPrevented).toBe(false)
  })

  // F151.8: cada músculo clicable tiene nombre accesible y estado ARIA.
  it('expone etiqueta accesible por músculo y aria-pressed según la selección', async () => {
    render(<MuscleDummy fatigue={{}} selected="pierna" onSelect={() => {}} />)
    const buttons = await screen.findAllByRole('button')
    expect(buttons.length).toBeGreaterThan(3)
    for (const button of buttons) {
      expect(button.getAttribute('aria-label')?.length ?? 0).toBeGreaterThan(0)
      expect(['true', 'false']).toContain(button.getAttribute('aria-pressed'))
    }

    const quads = screen.getAllByRole('button', { name: 'Cuádriceps' })
    expect(quads.every((button) => button.getAttribute('aria-pressed') === 'true')).toBe(true)
    const chest = screen.getAllByRole('button', { name: 'Pecho' })
    expect(chest.every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true)
  })

  it('en modo cobertura pinta el dorado según la intensidad y apaga el resto', async () => {
    const { container } = render(<MuscleDummy fatigue={{}} heat={{ chest: 0.5 }} showLegend={false} />)
    await waitFor(() => expect(container.querySelector('[data-muscle="chest"]')).toBeTruthy())

    const chest = container.querySelector('[data-muscle="chest"]')!
    expect(chest.getAttribute('class')).toContain('fill-gold')
    expect(chest.getAttribute('style')).toContain('fill-opacity')

    const calves = container.querySelector('[data-muscle="calves"]')!
    expect(calves.getAttribute('class')).toContain('fill-muted/10')
    expect(calves.getAttribute('style')).toBeNull()
  })

  // F154.8: una fatiga medida 0 (nivel `fresh`) se ve distinta de «sin datos».
  it('distingue una fatiga medida de un músculo sin datos', async () => {
    const { container, rerender } = render(
      <MuscleDummy fatigue={{}} slugLevels={{ chest: 'fresh' }} showLegend={false} />,
    )
    await waitFor(() => expect(container.querySelector('[data-muscle="chest"]')).toBeTruthy())
    expect(container.querySelector('[data-muscle="chest"]')?.getAttribute('class')).toContain(
      'fill-muted/25',
    )

    rerender(<MuscleDummy fatigue={{}} slugLevels={{}} showLegend={false} />)
    expect(container.querySelector('[data-muscle="chest"]')?.getAttribute('class')).toContain(
      'fill-muted/10',
    )
  })

  it('no expone botones cuando no hay onSelect', async () => {
    const { container } = render(<MuscleDummy fatigue={{}} showLegend={false} />)
    await waitFor(() => expect(container.querySelector('[data-muscle]')).toBeTruthy())
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(container.querySelector('svg')?.getAttribute('role')).toBe('img')
  })
})
