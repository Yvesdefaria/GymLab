// @vitest-environment jsdom
// Línea de discos inline (F155.4): desglose por lado con el set estándar y faltante.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@/i18n'
import { PlateLine } from '@/components/workout/PlateLine'

afterEach(cleanup)

describe('PlateLine', () => {
  it('muestra los discos por lado, el faltante y los estados borde', () => {
    const { rerender } = render(<PlateLine weightKg={60} units="kg" />)
    expect(screen.getByText('Por lado')).toBeTruthy()
    expect(screen.getByText('20')).toBeTruthy()
    expect(screen.queryByText(/faltan/)).toBeNull()

    rerender(<PlateLine weightKg={62.5} units="kg" />)
    expect(screen.getByText('1.25')).toBeTruthy()

    rerender(<PlateLine weightKg={61} units="kg" />)
    expect(screen.getByText('faltan 1 kg')).toBeTruthy()

    rerender(<PlateLine weightKg={20} units="kg" />)
    expect(screen.getByText('Solo barra')).toBeTruthy()

    rerender(<PlateLine weightKg={10} units="kg" />)
    expect(screen.getByText('Peso menor que la barra')).toBeTruthy()
  })
})
