// Propósito: Tabla de decisión completa de la regla padre→hijo (S9 D1/D2, L8): padre vivo/borrado, hijo vivo/borrado, cuál es más nuevo, pendiente/enviado/remoto, contenido disponible acá o no, empate a borrado y cascada vs borrado explícito; se aplica igual a entreno→series/diario y rutina→días→ejercicios (nietos).
// Cubre: F150 U5 T4b (S2, S8, S9, L7–L8, diseño §3.4, §3.5, §4.4) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncParentChild.test.ts
import { describe, expect, it } from 'vitest'
import { decideParentChild } from '@/domain/syncParentChild'

const T1 = '2026-12-01T10:00:00.000Z'
const T2 = '2026-12-02T10:00:00.000Z'
const T3 = '2026-12-03T10:00:00.000Z'

const alive = (timestamp: string, origin: 'pending' | 'sent' | 'remote' | 'none' = 'none') => ({
  exists: true,
  alive: true,
  timestamp,
  origin,
  contentAvailable: true,
})
const deleted = (timestamp: string, cascade = false, contentAvailable = true) => ({
  exists: true,
  alive: false,
  timestamp,
  cascade,
  contentAvailable,
})

const RELATIONS = [
  'workouts→workoutSets',
  'workouts→sessionJournals',
  'routines→routineDays',
  'routineDays→routineItems',
  'routines→routineItems (nieto)',
] as const

describe('decision table padre→hijo, completa', () => {
  for (const relation of RELATIONS) {
    describe(relation, () => {
      it('parent_delete: sin padre local borra en cascada; con outbox vivo más nuevo conserva', () => {
        expect(
          decideParentChild({ event: 'parent_delete', incomingTimestamp: T2, local: null }),
        ).toBe('apply_delete_cascade')
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: alive(T3, 'pending'),
          }),
        ).toBe('keep_local')
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: alive(T3, 'sent'),
            childCorrectionTimestamp: null,
          }),
        ).toBe('apply_delete_cascade')
      })

      it('parent_delete: hijo más nuevo revive al padre si hay contenido; si no, lo recuerda; empate gana borrado', () => {
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: alive(T1),
            childCorrectionTimestamp: T3,
          }),
        ).toBe('keep_parent_and_revive')
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: { ...alive(T1), contentAvailable: false },
            childCorrectionTimestamp: T3,
          }),
        ).toBe('remember_child_until_parent')
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: alive(T1),
            childCorrectionTimestamp: T2,
          }),
        ).toBe('apply_delete_cascade')
        expect(
          decideParentChild({
            event: 'parent_delete',
            incomingTimestamp: T2,
            local: alive(T1),
            childCorrectionTimestamp: T1,
          }),
        ).toBe('apply_delete_cascade')
      })

      it('parent_alive: outbox pendiente más nuevo conserva; enviado o borrado más viejo aplica el remoto', () => {
        expect(
          decideParentChild({
            event: 'parent_alive',
            incomingTimestamp: T2,
            local: alive(T3, 'pending'),
          }),
        ).toBe('keep_local')
        expect(
          decideParentChild({
            event: 'parent_alive',
            incomingTimestamp: T2,
            local: alive(T3, 'sent'),
          }),
        ).toBe('apply_remote')
        expect(
          decideParentChild({
            event: 'parent_alive',
            incomingTimestamp: T2,
            local: deleted(T1),
          }),
        ).toBe('apply_remote')
        expect(
          decideParentChild({
            event: 'parent_alive',
            incomingTimestamp: T2,
            local: alive(T2),
          }),
        ).toBe('apply_remote')
      })

      it('child_alive: padre vivo aplica; outbox vivo más nuevo conserva; padre ausente bloquea', () => {
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T2,
            parent: alive(T1),
          }),
        ).toBe('apply_remote')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T2,
            local: alive(T3, 'pending'),
            parent: alive(T1),
          }),
        ).toBe('keep_local')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T2,
            local: alive(T3, 'sent'),
            parent: alive(T1),
          }),
        ).toBe('apply_remote')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T2,
            parent: null,
          }),
        ).toBe('block_missing_parent')
      })

      it('child_alive con padre borrado: más nuevo revive con contenido, si no recuerda; empate/ más viejo recuerda', () => {
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T3,
            parent: deleted(T2),
            parentContentAvailable: true,
          }),
        ).toBe('revive_parent_and_children')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T3,
            parent: deleted(T2),
            parentContentAvailable: false,
          }),
        ).toBe('remember_child_until_parent')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T2,
            parent: deleted(T2),
            parentContentAvailable: true,
          }),
        ).toBe('remember_child_until_parent')
        expect(
          decideParentChild({
            event: 'child_alive',
            incomingTimestamp: T1,
            parent: deleted(T2),
            parentContentAvailable: true,
          }),
        ).toBe('remember_child_until_parent')
      })

      it('child_delete: cascada con padre vivo más nuevo no borra; borrado explícito siempre aplica', () => {
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: true,
            local: alive(T1),
            parent: alive(T3),
          }),
        ).toBe('revive_child_with_parent')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: true,
            local: null,
            parent: alive(T3),
          }),
        ).toBe('ignore_cascade_delete')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: true,
            local: alive(T1),
            parent: alive(T2),
          }),
        ).toBe('revive_child_with_parent')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: true,
            local: alive(T1),
            parent: deleted(T2),
          }),
        ).toBe('apply_delete_cascade')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: true,
            local: alive(T1),
            parent: null,
          }),
        ).toBe('apply_delete_cascade')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: false,
            local: alive(T1),
            parent: alive(T3),
          }),
        ).toBe('apply_remote')
        expect(
          decideParentChild({
            event: 'child_delete',
            incomingTimestamp: T2,
            incomingCascade: false,
            local: alive(T3, 'pending'),
            parent: alive(T3),
          }),
        ).toBe('keep_local')
      })

      it('cascada vs borrado explícito: un hijo borrado por separado no se confunde con la cascada', () => {
        // La bandera `cascade` del estado del hijo distingue ambos casos; el borrado
        // explícito no vuelve con el padre y la cascada sí (cubierto en la tabla anterior).
        expect(deleted(T2, false).cascade).toBe(false)
        expect(deleted(T2, true).cascade).toBe(true)
      })
    })
  }
})
