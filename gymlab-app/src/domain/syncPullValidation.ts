// F150 T4b (S9 avisos): validación de tipos del payload remoto antes de guardarlo
// y coherencia de la clave natural con los campos de identidad. Pura, sin Dexie.
// Campos desconocidos se aceptan (compatibilidad hacia adelante); los conocidos
// presentes deben tener el tipo del modelo local.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const isStr = (v: unknown): boolean => typeof v === 'string'
const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v)
const isBool = (v: unknown): boolean => typeof v === 'boolean'
const isNumOrNull = (v: unknown): boolean => v === undefined || v === null || isNum(v)
const isStrOrNull = (v: unknown): boolean => v === undefined || v === null || isStr(v)
const isOptStr = (v: unknown): boolean => v === undefined || typeof v === 'string'
const isOptNum = (v: unknown): boolean => v === undefined || isNum(v)
const isOptBool = (v: unknown): boolean => v === undefined || isBool(v)
const isOptArr = (v: unknown): boolean => v === undefined || Array.isArray(v)
const isNumArray = (v: unknown): boolean =>
  Array.isArray(v) && v.every((item) => isNum(item))
const numbersObj = (v: unknown): boolean =>
  isObj(v) && Object.values(v).every((item) => isNum(item))
const isLocalDate = (v: unknown): boolean => {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  if (y < 1) return false
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCFullYear(y)
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

const bad = (fields: Record<string, (v: unknown) => boolean>, data: Record<string, unknown>) => {
  for (const [name, check] of Object.entries(fields)) {
    if (!check(data[name])) return true
  }
  return false
}

const checkSnapshot = (v: unknown, shape: 'muscle' | 'plan'): boolean => {
  if (v === undefined) return true
  if (!isObj(v)) return false
  return Object.values(v).every((entry) =>
    shape === 'plan'
      ? isObj(entry) && isNum((entry as Record<string, unknown>).sets) && isNum((entry as Record<string, unknown>).reps)
      : numbersObj(entry),
  )
}

const maybeTimestamp = (v: unknown): boolean => v === undefined || (isStr(v) && v !== '')

// Devuelve el motivo de bloqueo (`invalid_fields`/`invalid_data`) o null si es válido.
export const validateSyncPullData = (
  tableName: string,
  data: Record<string, unknown>,
): 'invalid_fields' | 'invalid_data' | null => {
  switch (tableName) {
    case 'workouts': {
      if (
        bad(
          {
            uid: isStr,
            startedAt: isStr,
            finishedAt: isStrOrNull,
            routineId: isNumOrNull,
            routineDayId: isNumOrNull,
            localDate: isLocalDate,
            notes: isOptStr,
            updatedAt: maybeTimestamp,
            routineSlug: isOptStr,
            routineUid: isOptStr,
            routineDayUid: isOptStr,
            dayIndex: isOptNum,
            totalVolume: isOptNum,
            muscleSnapshot: (v) => checkSnapshot(v, 'muscle'),
            planSnapshot: (v) => checkSnapshot(v, 'plan'),
            snapshotExerciseSlugs: (v) => v === undefined || isObj(v),
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      return null
    }
    case 'workoutSets': {
      if (
        bad(
          {
            uid: isStr,
            workoutUid: isStr,
            exerciseId: isOptNum,
            exerciseSlug: isOptStr,
            setNumber: isNum,
            weightKg: isNum,
            reps: isNum,
            completed: isBool,
            createdAt: isStr,
            updatedAt: maybeTimestamp,
            rpe: isOptNum,
            rir: isOptNum,
            isWarmup: isOptBool,
            supersetGroup: isOptStr,
            durationSeconds: isOptNum,
            distanceMeters: isOptNum,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (typeof data.exerciseId !== 'number' && typeof data.exerciseSlug !== 'string') {
        return 'invalid_data'
      }
      return null
    }
    case 'routines': {
      if (
        bad(
          {
            uid: isStr,
            slug: isStr,
            title: isStr,
            objective: isStr,
            level: isStr,
            description: isOptStr,
            daysCount: isNum,
            isCustom: isOptBool,
            basedOnId: isOptNum,
            titleAuto: (v) => v === undefined || v === 'plan' || v === 'source',
            updatedAt: maybeTimestamp,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (data.isCustom === false) return 'invalid_data'
      return null
    }
    case 'routineDays': {
      if (
        bad(
          {
            uid: isStr,
            routineUid: isOptStr,
            routineSlug: isOptStr,
            dayIndex: isNum,
            name: isStr,
            basedOnDayId: isOptNum,
            nameAuto: (v) => v === undefined || v === 'day' || v === 'source',
            updatedAt: maybeTimestamp,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (typeof data.routineUid !== 'string' && typeof data.routineSlug !== 'string') {
        return 'invalid_data'
      }
      return null
    }
    case 'routineItems': {
      if (
        bad(
          {
            uid: isStr,
            routineDayUid: isOptStr,
            routineSlug: isOptStr,
            dayIndex: isOptNum,
            exerciseId: isOptNum,
            exerciseSlug: isOptStr,
            targetSets: isNum,
            targetReps: isNum,
            restSec: isNum,
            order: isNum,
            supersetGroup: isOptStr,
            notes: isOptStr,
            updatedAt: maybeTimestamp,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (typeof data.exerciseId !== 'number' && typeof data.exerciseSlug !== 'string') {
        return 'invalid_data'
      }
      return null
    }
    case 'bodyWeight':
      return bad(
        {
          localDate: isLocalDate,
          weightKg: isNum,
          note: isOptStr,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'profile':
      return bad(
        {
          displayName: isStr,
          weeklyGoal: isNum,
          createdAt: isOptStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'bodyMeasurements':
      return bad(
        {
          localDate: isLocalDate,
          values: numbersObj,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'skinfolds':
      return bad(
        {
          localDate: isLocalDate,
          sex: (v) => v === 'male' || v === 'female',
          age: isNum,
          weightKg: isNumOrNull,
          sites: numbersObj,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'dailySteps':
      return bad(
        {
          localDate: isLocalDate,
          steps: isNum,
          distanceKm: isNum,
          calories: isNum,
          source: (v) => v === 'manual' || v === 'phone' || v === 'watch',
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'mealEntries': {
      if (
        bad(
          {
            uid: isStr,
            localDate: isLocalDate,
            mealType: isStr,
            items: isOptArr,
            note: isOptStr,
            createdAt: isStr,
            updatedAt: maybeTimestamp,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (Array.isArray(data.items)) {
        for (const item of data.items) {
          if (!isObj(item)) return 'invalid_data'
          if (
            bad(
              {
                foodKey: isStr,
                foodId: isOptNum,
                grams: isNum,
                kcal: isNum,
                proteinG: isNum,
                carbsG: isNum,
                fatG: isNum,
              },
              item,
            )
          ) {
            return 'invalid_fields'
          }
        }
      }
      return null
    }
    case 'foods':
      return bad(
        {
          uid: isStr,
          name: isStr,
          foodKey: isStr,
          kcal: isNum,
          proteinG: isNum,
          carbsG: isNum,
          fatG: isNum,
          category: isStr,
          baseGrams: isOptNum,
          raw: isOptBool,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'sessionJournals':
      return bad(
        {
          uid: isStr,
          workoutUid: isStr,
          energy: isNum,
          sleep: isNum,
          mood: isNum,
          soreness: isNum,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'benchmarkResults':
      return bad(
        {
          uid: isStr,
          exercise: (v) =>
            v === 'sentadilla' || v === 'banca' || v === 'peso_muerto' || v === 'press_militar',
          weightKg: isNum,
          reps: isNum,
          e1rm: isNum,
          bodyWeightKg: isOptNum,
          testedAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'periodizationPlans':
      return bad(
        {
          uid: isStr,
          name: isStr,
          startDate: isLocalDate,
          mesocycles: isOptArr,
          isActive: isOptBool,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'workoutTemplates': {
      if (
        bad(
          {
            uid: isStr,
            name: isStr,
            description: isStr,
            category: (v) => v === 'express' || v === 'stretch' || v === 'mobility',
            totalMinutes: isNum,
            exercises: isOptArr,
            isBuiltIn: isOptBool,
            createdAt: isStr,
            updatedAt: maybeTimestamp,
          },
          data,
        )
      ) {
        return 'invalid_fields'
      }
      if (Array.isArray(data.exercises)) {
        for (const ex of data.exercises) {
          if (!isObj(ex)) return 'invalid_data'
          if (bad({ name: isStr, description: isStr, durationSeconds: isNum, isWarmup: isOptBool }, ex)) {
            return 'invalid_fields'
          }
        }
      }
      return null
    }
    case 'supplements':
      return bad(
        {
          name: isStr,
          dose: isStr,
          frequency: isStr,
          timeOfDay: isOptStr,
          active: isOptBool,
          createdAt: isOptStr,
          lastCheckedAt: isOptStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'achievementClaims':
      return bad(
        {
          achievementId: isStr,
          claimKey: isStr,
          cycleKey: isStr,
          earnedLocalDate: isLocalDate,
          criteriaVersion: isStr,
          createdAt: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'activeProgram':
      return bad(
        {
          routineUid: isOptStr,
          routineSlug: isOptStr,
          routineId: isOptNum,
          startDate: isLocalDate,
          weekdays: isNumArray,
          createdAt: isOptStr,
          updatedAt: maybeTimestamp,
          deloadActive: isOptBool,
          deloadUntil: isStrOrNull,
          deloadWeek: isOptNum,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'exerciseNotes':
      return bad(
        {
          exerciseId: (v) => isNum(v) || (typeof v === 'string' && /^\d{1,9}$/.test(v)),
          exerciseSlug: isOptStr,
          note: isStr,
          updatedAt: maybeTimestamp,
        },
        data,
      )
        ? 'invalid_fields'
        : null
    case 'meta':
      return bad({ key: isStr, value: isStr, updatedAt: maybeTimestamp }, data)
        ? 'invalid_fields'
        : null
    default:
      return null
  }
}

// Coherencia identidad (record_key) ↔ campos naturales del payload. Devuelve el
// motivo de bloqueo o null. Se aplica también a tombstones (identidad mínima).
export const validatePullRowIdentity = (
  tableName: string,
  recordKey: string,
  data: Record<string, unknown>,
  deleted: boolean,
): 'invalid_fields' | 'invalid_data' | null => {
  if (deleted) {
    if (data.deletedByParent !== undefined && typeof data.deletedByParent !== 'boolean') {
      return 'invalid_fields'
    }
  }
  switch (tableName) {
    case 'bodyWeight':
    case 'bodyMeasurements':
    case 'skinfolds':
    case 'dailySteps':
      if (!deleted) {
        if (data.localDate !== recordKey) return 'invalid_data'
      } else if (data.localDate !== undefined && data.localDate !== recordKey) {
        return 'invalid_data'
      }
      return null
    case 'workouts':
    case 'workoutSets':
    case 'routines':
    case 'routineDays':
    case 'routineItems':
    case 'mealEntries':
    case 'foods':
    case 'sessionJournals':
    case 'benchmarkResults':
    case 'periodizationPlans':
    case 'workoutTemplates':
      if (!deleted) {
        if (data.uid !== recordKey) return 'invalid_data'
      } else if (data.uid !== undefined && data.uid !== recordKey) {
        return 'invalid_data'
      }
      return null
    case 'achievementClaims':
      if (data.claimKey !== undefined && data.claimKey !== recordKey) return 'invalid_data'
      if (!deleted && data.claimKey !== recordKey) return 'invalid_data'
      return null
    case 'meta':
      if (data.key !== undefined && data.key !== recordKey) return 'invalid_data'
      if (!deleted && data.key !== recordKey) return 'invalid_data'
      return null
    case 'exerciseNotes': {
      const raw = data.exerciseId
      const id =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string' && /^\d{1,9}$/.test(raw)
            ? Number(raw)
            : undefined
      if (id !== undefined && `ex:${id}` !== recordKey) return 'invalid_data'
      if (!deleted && id === undefined) return 'invalid_data'
      return null
    }
    case 'supplements':
    case 'profile':
    case 'activeProgram':
      return null
    default:
      return null
  }
}
