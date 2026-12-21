// @vitest-environment jsdom
// Propósito: ExerciseCatalogProvider comparte una sola live query del catálogo entre dos consumidores, conserva loading y refresca al insertar un ejercicio.
// Cubre: Fase 160 · T2 (S2, 07c H4) · Ejecutar: npm test
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { db } from '@/data/repositories/dexie/db'
import { exerciseRepo } from '@/data/repositories/facades/catalog'
import { ExerciseCatalogProvider } from '@/hooks/ExerciseCatalogProvider'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import type { Exercise } from '@/domain/types'

const makeExercise = (id: number, name: string): Exercise => ({
  id,
  slug: `ex-${id}`,
  name,
  muscleGroup: 'pecho',
  equipment: ['barra'],
  instructions: '',
  category: 'strength',
})

const Consumer = ({ id }: { id: string }) => {
  const { exercises, loading } = useExerciseCatalog()
  return <span data-testid={id}>{loading ? 'loading' : exercises.map((e) => e.name).join(',')}</span>
}

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('ExerciseCatalogProvider (07c H4)', () => {
  it('dos consumidores comparten una sola query y ambos refrescan al crear un ejercicio', async () => {
    const getAllSpy = vi.spyOn(exerciseRepo, 'getAll')

    render(
      <ExerciseCatalogProvider>
        <Consumer id="a" />
        <Consumer id="b" />
      </ExerciseCatalogProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('a').textContent).not.toBe('loading'))
    expect(screen.getByTestId('b').textContent).toBe('')
    expect(getAllSpy).toHaveBeenCalledTimes(1)

    await db.exercises.add(makeExercise(1, 'Press banca'))
    await waitFor(() => expect(screen.getByTestId('a').textContent).toBe('Press banca'))
    expect(screen.getByTestId('b').textContent).toBe('Press banca')
    // Una re-ejecución de la live query del provider, no una por consumidor.
    expect(getAllSpy).toHaveBeenCalledTimes(2)
  })

  it('mantiene loading mientras la primera lectura no resolvió', async () => {
    let resolveQuery!: (value: Exercise[]) => void
    const pending = new Promise<Exercise[]>((resolve) => {
      resolveQuery = resolve
    })
    vi.spyOn(exerciseRepo, 'getAll').mockReturnValueOnce(pending)

    render(
      <ExerciseCatalogProvider>
        <Consumer id="a" />
      </ExerciseCatalogProvider>,
    )

    expect(screen.getByTestId('a').textContent).toBe('loading')

    resolveQuery([makeExercise(1, 'Sentadilla')])
    await waitFor(() => expect(screen.getByTestId('a').textContent).toBe('Sentadilla'))
  })
})
