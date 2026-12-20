// Propósito: Snapshot de datos del usuario sobre Dexie real y registro único de la cohorte.
// Cubre: F148.3
// F148.3: snapshot de datos del usuario sobre Dexie real y registro único de la cohorte.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { accountCohortRepo } from '@/data/repositories/dexie/accountCohortRepo'
import { profileRepo } from '@/data/repositories/dexie/profileRepo'
import { CUSTOM_ID_BASE } from '@/data/repositories/dexie/routineRepo'
import { ACCOUNT_COHORT_META_KEY } from '@/domain/accountCohort'

const DB_NAME = 'GymLabDB'
const NOW = new Date('2027-01-15T10:00:00.000Z')

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await db.open()
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
})

const addRoutine = (id: number) =>
  db.routines.add({ id, slug: `r-${id}`, name: `R ${id}`, objective: 'fuerza', level: 'principiante' } as never)

describe('accountCohortRepo.snapshot', () => {
  it('una base con perfil por defecto y rutinas del catálogo da un snapshot sin datos', async () => {
    await profileRepo.ensure()
    await addRoutine(1)
    const s = await accountCohortRepo.snapshot()
    expect(s.customRoutines).toBe(0)
    expect(s.activeProgram).toBe(false)
    expect(Object.values(s.userRowCounts).every((n) => n === 0)).toBe(true)
    expect(s.userMetaKeys).toEqual([])
    expect(s.profile).toEqual({ displayName: 'Atleta', weeklyGoal: 3 })
  })

  it('cuenta rutinas propias solo desde CUSTOM_ID_BASE', async () => {
    await addRoutine(5)
    await addRoutine(CUSTOM_ID_BASE)
    expect((await accountCohortRepo.snapshot()).customRoutines).toBe(1)
  })

  it('cuenta entrenos y detecta claves de usuario en meta', async () => {
    await db.workouts.add({ id: 1, startedAt: NOW.toISOString(), localDate: '2027-01-15' } as never)
    await db.meta.put({ key: 'stepsGoal', value: '8000' })
    await db.meta.put({ key: 'theme', value: 'dark' })
    const s = await accountCohortRepo.snapshot()
    expect(s.userRowCounts.workouts).toBe(1)
    expect(s.userMetaKeys).toEqual(['stepsGoal'])
  })

  it('onboardingDone solo cuenta cuando vale true', async () => {
    await db.meta.put({ key: 'onboardingDone', value: 'false' })
    expect((await accountCohortRepo.snapshot()).userMetaKeys).toEqual([])
    await db.meta.put({ key: 'onboardingDone', value: 'true' })
    expect((await accountCohortRepo.snapshot()).userMetaKeys).toEqual(['onboardingDone'])
  })
})

describe('accountCohortRepo.decideOnce', () => {
  it('sin cohorte guardada la calcula, la persiste y la devuelve', async () => {
    expect(await accountCohortRepo.getStored()).toBeNull()
    const stored = await accountCohortRepo.decideOnce(NOW, '9.9.9')
    expect(stored).toEqual({ cohort: 'new', decidedAt: NOW.toISOString(), appVersion: '9.9.9' })
    expect(await accountCohortRepo.getStored()).toEqual(stored)
  })

  it('una base con entrenos queda legacy', async () => {
    await db.workouts.add({ id: 1, startedAt: NOW.toISOString(), localDate: '2027-01-15' } as never)
    expect((await accountCohortRepo.decideOnce(NOW, '9.9.9')).cohort).toBe('legacy')
  })

  it('la cohorte guardada no cambia aunque después se borren los datos', async () => {
    await db.workouts.add({ id: 1, startedAt: NOW.toISOString(), localDate: '2027-01-15' } as never)
    await accountCohortRepo.decideOnce(NOW, '9.9.9')
    await db.workouts.clear()
    const again = await accountCohortRepo.decideOnce(new Date('2027-03-01T00:00:00.000Z'), '10.0.0')
    expect(again).toEqual({ cohort: 'legacy', decidedAt: NOW.toISOString(), appVersion: '9.9.9' })
  })

  it('dos decisiones concurrentes guardan una sola cohorte', async () => {
    const [a, b] = await Promise.all([
      accountCohortRepo.decideOnce(NOW, '9.9.9'),
      accountCohortRepo.decideOnce(new Date('2027-02-01T00:00:00.000Z'), '9.9.9'),
    ])
    expect(a).toEqual(b)
  })

  it('una cohorte guardada corrupta se recalcula sin romper el arranque', async () => {
    await db.meta.put({ key: ACCOUNT_COHORT_META_KEY, value: '{no json' })
    expect((await accountCohortRepo.decideOnce(NOW, '9.9.9')).cohort).toBe('new')
  })

  it('no modifica ninguna fila de usuario', async () => {
    await db.workouts.add({ id: 1, startedAt: NOW.toISOString(), localDate: '2027-01-15' } as never)
    await profileRepo.ensure()
    const before = { w: await db.workouts.toArray(), p: await db.profile.toArray() }
    await accountCohortRepo.decideOnce(NOW, '9.9.9')
    expect({ w: await db.workouts.toArray(), p: await db.profile.toArray() }).toEqual(before)
    expect((await db.meta.toArray()).map((m) => m.key)).toEqual([ACCOUNT_COHORT_META_KEY])
  })
})
