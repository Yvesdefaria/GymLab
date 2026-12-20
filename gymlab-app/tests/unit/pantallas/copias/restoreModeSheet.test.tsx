// @vitest-environment jsdom
// Propósito: Diálogo para elegir cómo usar una copia (textos aprobados por el usuario el 2026-12-13, ver docs/specs/2026-12-13-motor-identidad.md).
// Cubre: motor-identidad Task 4
// Motor de identidad, Task 4: diálogo para elegir cómo usar una copia (textos aprobados
// por el usuario el 2026-12-13, ver docs/specs/2026-12-13-motor-identidad.md).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RestoreModeSheet } from '@/components/settings/RestoreModeSheet'
import { core as es } from '@/i18n/locales/es/core'
import { core as en } from '@/i18n/locales/en/core'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

const props = (canAdd: boolean) => ({
  canAdd,
  busy: false,
  onOverwrite: vi.fn(),
  onAdd: vi.fn(),
  onCancel: vi.fn(),
})

describe('RestoreModeSheet', () => {
  it('ofrece sobrescribir y añadir, cada una con su explicación', () => {
    const p = props(true)
    render(<RestoreModeSheet {...p} />)
    expect(screen.getByRole('alertdialog', { name: 'ajustes.restaurarBackupTitulo' })).toBeTruthy()
    expect(screen.getByText('ajustes.restaurarBackupMsg')).toBeTruthy()
    expect(screen.getByText('ajustes.restaurarSobrescribirDesc')).toBeTruthy()
    expect(screen.getByText('ajustes.restaurarAnadirDesc')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /ajustes\.restaurarSobrescribir$/ }))
    expect(p.onOverwrite).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /ajustes\.restaurarAnadir$/ }))
    expect(p.onAdd).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('ajustes.restaurarSoloSobrescribir')).toBeNull()
  })

  it('una copia antigua solo permite sobrescribir y lo explica', () => {
    const p = props(false)
    render(<RestoreModeSheet {...p} />)
    expect(screen.getByText('ajustes.restaurarSoloSobrescribir')).toBeTruthy()
    const add = screen.getByRole('button', { name: /ajustes\.restaurarAnadir$/ }) as HTMLButtonElement
    expect(add.disabled).toBe(true)
    fireEvent.click(add)
    expect(p.onAdd).not.toHaveBeenCalled()
  })

  it('cancelar cierra sin elegir', () => {
    const p = props(true)
    render(<RestoreModeSheet {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'ajustes.cancelar' }))
    expect(p.onCancel).toHaveBeenCalledTimes(1)
    expect(p.onOverwrite).not.toHaveBeenCalled()
  })
})

describe('textos aprobados', () => {
  it('español, tal como se aprobaron', () => {
    expect(es.ajustes).toMatchObject({
      restaurarBackupTitulo: 'Restaurar backup',
      restaurarBackupMsg: '¿Cómo quieres usar esta copia?',
      restaurarSobrescribir: 'Sobrescribir',
      restaurarSobrescribirDesc:
        'Borra todos los datos que tienes ahora en este teléfono y los cambia por los de la copia. Lo que no esté en la copia se pierde. Antes de hacerlo, guardamos automáticamente una copia de tus datos actuales para que puedas volver atrás.',
      restaurarAnadir: 'Añadir',
      restaurarAnadirDesc:
        'Suma a tus datos lo que falte de la copia. No duplica ni borra nada: si un registro está en los dos, queda la versión más reciente.',
      restaurarSoloSobrescribir: 'Esta copia es de una versión anterior de GymLab: solo se puede usar para sobrescribir.',
      backupAdded: 'Copia añadida: {{inserted}} registros nuevos y {{updated}} actualizados. La app se recargará.',
      backupAddBlocked:
        'No se pudo añadir la copia: tiene datos que no encajan con los tuyos. No se cambió nada. Puedes sobrescribir en su lugar.',
      backupAddNothing: 'Esta copia no tenía nada nuevo para añadir. Tus datos ya estaban al día.',
      restoreCopy: 'Copia previa a restaurar',
      restoreCopyDesc: 'Guardada el {{date}}, antes de sobrescribir.',
    })
  })

  it('inglés tiene las mismas claves', () => {
    for (const key of [
      'restaurarSobrescribir',
      'restaurarSobrescribirDesc',
      'restaurarAnadir',
      'restaurarAnadirDesc',
      'restaurarSoloSobrescribir',
      'backupAdded',
      'backupAddBlocked',
      'backupSafetyCopyError',
      'backupAddNothing',
      'restoreCopy',
      'restoreCopyDesc',
    ]) {
      expect((en.ajustes as Record<string, string>)[key], key).toBeTruthy()
    }
  })

  it('mientras restaura, Escape y el fondo no cierran el diálogo (review-470759c54b0ef46e R3-001)', () => {
    const onCancel = vi.fn()
    render(
      <RestoreModeSheet canAdd busy onOverwrite={vi.fn()} onAdd={vi.fn()} onCancel={onCancel} />,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('alertdialog').parentElement as HTMLElement)
    expect(onCancel).not.toHaveBeenCalled()
  })
})
