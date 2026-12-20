// @vitest-environment jsdom
// Propósito: Caracterización de los datos/derivaciones del selector antes de separarlo.
// Cubre: F144.8b
// F144.8b — caracterización de los datos/derivaciones del selector antes de separarlo.
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { Exercise } from '@/domain/types'

const source = vi.hoisted(() => ({
  exercises: [] as Exercise[],
  toggle: vi.fn(),
  onInspect: vi.fn(),
  onAdd: vi.fn(),
}))

vi.mock('@/hooks/useExerciseCatalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useExerciseCatalog')>()
  return {
    ...actual,
    useExerciseCatalog: () => ({ exercises: source.exercises, loading: false }),
  }
})
vi.mock('@/hooks/useExerciseFavorites', () => ({
  useExerciseFavorites: () => ({ favorites: [1], toggle: source.toggle }),
  useExerciseRecents: () => ({ recents: [2] }),
}))

import { useExercisePickerData } from '@/components/workout/useExercisePickerData'

const exercise = (id: number, name: string, muscleGroup: Exercise['muscleGroup']): Exercise => ({
  id,
  slug: `ex-${id}`,
  name,
  muscleGroup,
  equipment: ['barra'],
  instructions: '',
  category: 'strength',
})

describe('useExercisePickerData (F144.8b)', () => {
  beforeEach(() => {
    source.exercises = [
      exercise(1, 'Sentadilla', 'pierna'),
      exercise(2, 'Remo', 'espalda'),
    ]
    source.toggle.mockClear()
    source.onInspect.mockClear()
    source.onAdd.mockClear()
  })

  it('deriva filtrados, favoritos, recientes y filas alfabéticas', () => {
    const { result } = renderHook(() =>
      useExercisePickerData({ onInspect: source.onInspect, onAdd: source.onAdd }),
    )
    expect(result.current.filtered).toHaveLength(2)
    expect(result.current.favoritesSet.has(1)).toBe(true)
    expect(result.current.recentExercises.map((e) => e.id)).toEqual([2])
    expect(result.current.rows.length).toBeGreaterThan(0)
    expect(result.current.presentLetters.size).toBeGreaterThan(0)
  })

  it('la búsqueda filtra y desactiva los recientes', () => {
    const { result } = renderHook(() =>
      useExercisePickerData({ onInspect: source.onInspect, onAdd: source.onAdd }),
    )
    act(() => result.current.setFiltersPatch({ search: 'Remo' }))
    expect(result.current.filtered).toHaveLength(1)
    expect(result.current.noFilters).toBe(false)
    expect(result.current.recentExercises).toEqual([])
  })

  it('expone los handlers de inspección, alta y favorito', () => {
    const { result } = renderHook(() =>
      useExercisePickerData({ onInspect: source.onInspect, onAdd: source.onAdd }),
    )
    act(() => result.current.handleInspect(source.exercises[0]))
    act(() => result.current.handleAdd(source.exercises[1]))
    act(() => result.current.handleToggleFavorite(1))
    expect(source.onInspect).toHaveBeenCalledWith(source.exercises[0])
    expect(source.onAdd).toHaveBeenCalledWith(source.exercises[1])
    expect(source.toggle).toHaveBeenCalledWith(1)
  })
})
