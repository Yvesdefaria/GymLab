// @vitest-environment jsdom
// Propósito: El slot diferido del chip de pulso no ocupa espacio mientras carga y, si el chunk falla (offline o deploy viejo), renderiza nada sin romper la página.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/LazyLiveHeartRateChip.test.tsx
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'

const { createLazyLiveHeartRateChip } = await import(
  '@/components/wearables/LazyLiveHeartRateChip'
)

type ChipProps = { startedAt: string | null }

afterEach(cleanup)

describe('LazyLiveHeartRateChip', () => {
  it('mientras el chunk carga no pinta placeholder ni ocupa espacio en la cabecera', async () => {
    let resolveLoader: ((value: { default: ComponentType<ChipProps> }) => void) | undefined
    const Chip = createLazyLiveHeartRateChip(
      () =>
        new Promise((resolve) => {
          resolveLoader = resolve
        }),
    )
    const { container } = render(<Chip startedAt="2026-12-24T10:00:00.000Z" />)
    expect(container.firstChild).toBeNull()
    resolveLoader?.({
      default: () => <button type="button">chip listo</button>,
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'chip listo' })).toBeTruthy())
  })

  it('si el chunk falla renderiza nada y no propaga el error', async () => {
    const Chip = createLazyLiveHeartRateChip(() =>
      Promise.reject(new Error('chunk caído')),
    )
    const { container } = render(<Chip startedAt="2026-12-24T10:00:00.000Z" />)
    await Promise.resolve()
    await Promise.resolve()
    expect(container.firstChild).toBeNull()
  })

  it('si el componente cargado lanza en render, el slot se apaga sin tumbar la página', async () => {
    const Chip = createLazyLiveHeartRateChip(async () => ({
      default: () => {
        throw new Error('render roto')
      },
    }))
    const { container } = render(<Chip startedAt="2026-12-24T10:00:00.000Z" />)
    await waitFor(() => expect(container.firstChild).toBeNull())
  })
})
