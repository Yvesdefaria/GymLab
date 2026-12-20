// Propósito: El puente de salud delega en el plugin nativo, expone su estado y degrada en web/Android.
// Cubre: F84c
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getHealthBridge,
  groupHourlySamples,
  isPermissionGranted,
  normalizeHourlyHours,
} from '@/data/healthBridge'
import { toLocalDateStr } from '@/domain/dates'

// Mock de los módulos nativos antes de importar la impl.
const { readStepsByHourMock } = vi.hoisted(() => ({ readStepsByHourMock: vi.fn() }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({ readStepsByHour: readStepsByHourMock }),
}))
vi.mock('capacitor-health', () => ({
  Health: {
    isHealthAvailable: vi.fn(),
    checkHealthPermissions: vi.fn(),
    requestHealthPermissions: vi.fn(),
    queryAggregated: vi.fn(),
  },
}))

// Import después de los mocks (hoisted por vitest igualmente, pero explícito).
const { Health } = await import('capacitor-health')
const { Capacitor } = await import('@capacitor/core')

const mockIsAvailable = Health.isHealthAvailable as unknown as ReturnType<typeof vi.fn>
const mockCheck = Health.checkHealthPermissions as unknown as ReturnType<typeof vi.fn>
const mockRequest = Health.requestHealthPermissions as unknown as ReturnType<typeof vi.fn>
const mockQuery = Health.queryAggregated as unknown as ReturnType<typeof vi.fn>

describe('healthBridge (nativa)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('isAvailable delega en Health.isHealthAvailable', async () => {
    mockIsAvailable.mockResolvedValue({ available: true })
    const bridge = await getHealthBridge()
    expect(await bridge.isAvailable()).toBe(true)
    expect(mockIsAvailable).toHaveBeenCalledTimes(1)
  })

  it('checkPermission consulta sin diálogo y mapea el MAPA real del plugin → true', async () => {
    mockCheck.mockResolvedValue({ permissions: { READ_STEPS: true } })
    const bridge = await getHealthBridge()
    expect(await bridge.checkPermission()).toBe(true)
    expect(mockCheck).toHaveBeenCalledWith({ permissions: ['READ_STEPS'] })
  })

  it('checkPermission acepta el array de mapas que documenta el README → true', async () => {
    mockCheck.mockResolvedValue({ permissions: [{ READ_STEPS: true }] })
    const bridge = await getHealthBridge()
    expect(await bridge.checkPermission()).toBe(true)
  })

  it('checkPermission con denegado o ausente → false', async () => {
    mockCheck.mockResolvedValue({ permissions: { READ_STEPS: false } })
    expect(await (await getHealthBridge()).checkPermission()).toBe(false)
    mockCheck.mockResolvedValue({ permissions: {} })
    expect(await (await getHealthBridge()).checkPermission()).toBe(false)
  })

  it('requestPermission mapea READ_STEPS concedido → granted', async () => {
    mockRequest.mockResolvedValue({ permissions: [{ READ_STEPS: true }] })
    const bridge = await getHealthBridge()
    expect(await bridge.requestPermission()).toBe('granted')
  })

  it('requestPermission mapea READ_STEPS denegado → denied', async () => {
    mockRequest.mockResolvedValue({ permissions: [{ READ_STEPS: false }] })
    const bridge = await getHealthBridge()
    expect(await bridge.requestPermission()).toBe('denied')
  })

  it('fetchStepsByDay agrupa muestras del plugin por localDate y suma', async () => {
    mockQuery.mockResolvedValue({
      aggregatedData: [
        { startDate: '2026-09-08T00:00:00.000Z', endDate: '2026-09-08T01:00:00.000Z', value: 100 },
        { startDate: '2026-09-08T01:00:00.000Z', endDate: '2026-09-08T02:00:00.000Z', value: 150 },
        { startDate: '2026-09-09T00:00:00.000Z', endDate: '2026-09-10T00:00:00.000Z', value: 900 },
      ],
    })
    const bridge = await getHealthBridge()
    const samples = await bridge.fetchStepsByDay('2026-09-08', '2026-09-09')
    // Las 2 muestras del 08 (horarias) se suman; el 09 queda aparte.
    expect(samples).toEqual([
      { localDate: '2026-09-08', steps: 250 },
      { localDate: '2026-09-09', steps: 900 },
    ])
  })

  it('fetchStepsByHour pide bucket horario y devuelve 24 posiciones', async () => {
    const at = (hour: number, minute = 15) =>
      new Date(2026, 8, 8, hour, minute).toISOString()
    mockQuery.mockResolvedValue({
      aggregatedData: [
        { startDate: at(10), endDate: at(10, 59), value: 300 },
        { startDate: at(10, 30), endDate: at(10, 59), value: 200 },
        { startDate: at(18), endDate: at(18, 59), value: 500 },
        { startDate: at(23), endDate: at(23, 59), value: null },
      ],
    })

    const bridge = await getHealthBridge()
    const hours = await bridge.fetchStepsByHour('2026-09-08')

    expect(hours).toHaveLength(24)
    expect(hours[10]).toBe(500)
    expect(hours[18]).toBe(500)
    expect(hours[23]).toBe(0)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.objectContaining({ dataType: 'steps', bucket: 'hour' }),
    )
  })
})

describe('healthBridge (web)', () => {
  it('no importa capacitor-health y devuelve el bridge nulo', async () => {
    const nativeSpy = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false)
    const bridge = await getHealthBridge()
    expect(await bridge.isAvailable()).toBe(false)
    expect(await bridge.checkPermission()).toBe(false)
    expect(await bridge.requestPermission()).toBe('denied')
    expect(await bridge.fetchStepsByDay('2026-09-08', '2026-09-09')).toEqual([])
    expect(await bridge.fetchStepsByHour('2026-09-08')).toEqual([])
    nativeSpy.mockRestore()
  })
})

describe('healthBridge (android)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetchStepsByHour usa la agregación nativa propia y devuelve 24 horas', async () => {
    const platformSpy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
    readStepsByHourMock.mockResolvedValue({
      available: true,
      hours: Array.from({ length: 24 }, (_, h) => (h === 9 ? 420 : 0)),
    })

    const bridge = await getHealthBridge()
    const hours = await bridge.fetchStepsByHour(toLocalDateStr())

    expect(hours).toHaveLength(24)
    expect(hours[9]).toBe(420)
    expect(readStepsByHourMock).toHaveBeenCalledTimes(1)
    // El plugin externo no se consulta: no soporta bucket horario en Android.
    expect(mockQuery).not.toHaveBeenCalled()
    platformSpy.mockRestore()
  })

  it('sin permiso nativo lanza (no se muestra como «sin datos»)', async () => {
    const platformSpy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
    readStepsByHourMock.mockResolvedValue({ available: false })

    const bridge = await getHealthBridge()
    await expect(bridge.fetchStepsByHour(toLocalDateStr())).rejects.toThrow('hourly-unavailable')
    platformSpy.mockRestore()
  })

  it('para otra fecha no inventa horas ni consulta al plugin', async () => {
    const platformSpy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
    readStepsByHourMock.mockClear()

    const bridge = await getHealthBridge()
    expect(await bridge.fetchStepsByHour('2020-01-01')).toEqual(new Array(24).fill(0))
    expect(readStepsByHourMock).not.toHaveBeenCalled()
    platformSpy.mockRestore()
  })
})

describe('normalizeHourlyHours', () => {
  it('acepta 24 números y normaliza inválidos a 0', () => {
    const raw = Array.from({ length: 24 }, (_, h) => (h === 7 ? 123.4 : h === 8 ? -3 : null))
    const hours = normalizeHourlyHours(raw)

    expect(hours).toHaveLength(24)
    expect(hours?.[7]).toBe(123)
    expect(hours?.[8]).toBe(0)
    expect(hours?.[9]).toBe(0)
  })

  it('rechaza formas inesperadas', () => {
    expect(normalizeHourlyHours(undefined)).toBeNull()
    expect(normalizeHourlyHours([1, 2, 3])).toBeNull()
    expect(normalizeHourlyHours('nope')).toBeNull()
  })
})

describe('groupHourlySamples', () => {
  const at = (day: number, hour: number, minute = 10) =>
    new Date(2026, 8, day, hour, minute).toISOString()

  it('suma varias muestras de la misma hora', () => {
    const hours = groupHourlySamples(
      [
        { startDate: at(8, 8), endDate: at(8, 8, 20), value: 100 },
        { startDate: at(8, 8, 30), endDate: at(8, 8, 40), value: 250 },
      ],
      '2026-09-08',
    )

    expect(hours).toHaveLength(24)
    expect(hours[8]).toBe(350)
  })

  it('ignora valores nulos, no positivos y de otros días', () => {
    const hours = groupHourlySamples(
      [
        { startDate: at(8, 10), endDate: at(8, 20), value: null as unknown as number },
        { startDate: at(9, 10), endDate: at(9, 20), value: -5 },
        { startDate: at(10, 10), endDate: at(10, 20), value: 100 },
        { startDate: at(11, 10), endDate: at(11, 20), value: 900 },
      ],
      '2026-09-08',
    )

    expect(hours.every((v) => v === 0)).toBe(true)
  })

  it('asigna cada muestra a su hora local', () => {
    const hours = groupHourlySamples(
      [
        { startDate: at(8, 0), endDate: at(8, 59), value: 10 },
        { startDate: at(8, 23, 0), endDate: at(8, 23, 59), value: 20 },
      ],
      '2026-09-08',
    )

    expect(hours[0]).toBe(10)
    expect(hours[23]).toBe(20)
  })
})

// Regresión del bug de /pasos: el plugin devuelve un MAPA y el código hacía `.some()`
// sobre él -> `TypeError: .some is not a function` -> el sync fallaba al 100% con
// «Could not sync steps», incluso con el permiso ya concedido.
describe('isPermissionGranted', () => {
  it('acepta la forma REAL del plugin (un mapa)', () => {
    expect(isPermissionGranted({ READ_STEPS: true }, 'READ_STEPS')).toBe(true)
    expect(isPermissionGranted({ READ_STEPS: false }, 'READ_STEPS')).toBe(false)
  })

  it('sigue aceptando la forma que documenta el README (array de mapas)', () => {
    expect(isPermissionGranted([{ READ_STEPS: true }], 'READ_STEPS')).toBe(true)
    expect(isPermissionGranted([{ READ_STEPS: false }], 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted([{ OTRO: true }, { READ_STEPS: true }], 'READ_STEPS')).toBe(true)
  })

  it('no explota con entradas inesperadas', () => {
    expect(isPermissionGranted(undefined, 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted(null, 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted('nope', 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted(42, 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted([], 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted([null, undefined], 'READ_STEPS')).toBe(false)
    expect(isPermissionGranted({}, 'READ_STEPS')).toBe(false)
  })
})