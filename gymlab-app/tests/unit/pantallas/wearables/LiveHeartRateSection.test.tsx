// @vitest-environment jsdom
// Propósito: Sección «Pulso en vivo» de Reloj: oculta sin soporte, vincular/resultados con mensaje propio, «Mostrar todos», estado vinculado con valor de prueba, desvincular con confirmación y funcionamiento aunque Health Connect no esté disponible.
// Cubre: Fase 161 T8b (S10, S11) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/LiveHeartRateSection.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { i18n } from '@/i18n'
import { en } from '@/i18n/locales/en'
import type {
  LiveConnectedList,
  LiveHeartRatePairResult,
  LiveHeartRateSnapshot,
} from '@/domain/liveHeartRate'
import type { UseLiveHeartRateTestResult } from '@/hooks/useLiveHeartRate'
import type { UseWearablesOverviewResult } from '@/hooks/useWearables'

const hoisted = vi.hoisted(() => ({
  live: null as unknown as UseLiveHeartRateTestResult,
  overview: null as unknown as UseWearablesOverviewResult,
}))

vi.mock('@/platform', () => ({ platformName: () => 'android' }))
vi.mock('@/hooks/useLiveHeartRate', () => ({
  useLiveHeartRateTest: () => hoisted.live,
  useLiveHeartRateWorkout: () => ({ snapshot: hoisted.live.snapshot, reconnect: async () => undefined }),
}))
vi.mock('@/hooks/useWearables', () => ({
  useWearablesOverview: () => hoisted.overview,
  useWorkoutHeartRate: () => ({}),
}))

const { LiveHeartRateSection } = await import('@/components/wearables/LiveHeartRateSection')
const { WearableSyncView } = await import('@/pages/WearableSyncView')

const snapshot = (over: Partial<LiveHeartRateSnapshot> = {}): LiveHeartRateSnapshot => ({
  statusKnown: true,
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: null,
  state: 'idle',
  active: true,
  bpm: null,
  stale: false,
  lastSampleAt: null,
  ...over,
})

const makeLive = (over: Partial<UseLiveHeartRateTestResult> = {}): UseLiveHeartRateTestResult => ({
  snapshot: snapshot(),
  pair: vi.fn(async () => ({ result: 'cancelled', device: null }) as LiveHeartRatePairResult),
  listConnectedDevices: vi.fn(async () => null as LiveConnectedList | null),
  pairConnected: vi.fn(async () => ({ result: 'notFound' as const, device: null })),
  unpair: vi.fn(async () => true),
  reconnect: vi.fn(async () => undefined),
  ...over,
})

const makeOverview = (
  over: Partial<UseWearablesOverviewResult> = {},
): UseWearablesOverviewResult => ({
  latestSession: null,
  lastSleep: null,
  restingHeartRate: null,
  unmatchedWatchSessions: [],
  sourceLabel: null,
  lastUpdatedAt: null,
  status: 'notConnected',
  statusKnown: true,
  loading: false,
  readOnly: false,
  permissions: {
    heartRate: false,
    sleep: false,
    restingHeartRate: false,
    exercise: false,
    calories: false,
  },
  outcomes: {
    heartRate: 'noPermission',
    sleep: 'noPermission',
    restingHeartRate: 'noPermission',
    exercise: 'noPermission',
    calories: 'noPermission',
  },
  connect: vi.fn(async () => undefined),
  refresh: vi.fn(async () => undefined),
  openHealthConnectSettings: vi.fn(async () => undefined),
  openPlayStore: vi.fn(async () => undefined),
  ...over,
})

beforeEach(() => {
  hoisted.live = makeLive()
  hoisted.overview = makeOverview()
  i18n.addResourceBundle('en', 'translation', en, true, true)
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('es')
})

describe('LiveHeartRateSection', () => {
  it('se oculta cuando el teléfono no soporta pulso en vivo', () => {
    hoisted.live = makeLive({ snapshot: snapshot({ supported: false }) })
    const { container } = render(<LiveHeartRateSection />)
    expect(container.firstChild).toBeNull()
  })

  it('sin vincular explica los pasos, vincula y muestra un mensaje honesto por resultado', async () => {
    const outcomes: { result: LiveHeartRatePairResult['result']; text: string }[] = [
      { result: 'cancelled', text: 'No se vinculó ningún dispositivo.' },
      { result: 'notFound', text: 'No se encontró el dispositivo.' },
      { result: 'bluetoothOff', text: 'El Bluetooth está apagado.' },
      { result: 'locationOff', text: 'En Android 8 a 11 el buscador necesita la ubicación' },
      { result: 'permissionDenied', text: 'GymLab necesita permiso de Bluetooth' },
      { result: 'unsupported', text: 'Este teléfono no permite vincular dispositivos Bluetooth' },
      { result: 'paired', text: 'Dispositivo vinculado.' },
    ]
    const pair = vi.fn()
    hoisted.live = makeLive({ pair })
    render(<LiveHeartRateSection />)
    expect(screen.getByRole('heading', { name: 'Pulso en vivo' })).toBeTruthy()
    expect(screen.getByText('Mira tu pulso mientras entrenas')).toBeTruthy()
    expect(screen.getByText('Antes de vincular')).toBeTruthy()
    expect(screen.getByText(/Compartir frecuencia cardíaca/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Vincular dispositivo' })).toBeTruthy()

    for (const outcome of outcomes) {
      pair.mockResolvedValueOnce({ result: outcome.result, device: null })
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain(outcome.text))
    }
    expect(pair).toHaveBeenCalledWith(false)

    pair.mockResolvedValueOnce({ result: 'cancelled', device: null })
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todos los dispositivos' }))
    await waitFor(() => expect(pair).toHaveBeenCalledWith(true))
  })

  it('al cancelar la búsqueda muestra en contexto la ayuda de cuando el reloj no aparece', async () => {
    const pair = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
    hoisted.live = makeLive({ pair })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toContain('No se vinculó ningún dispositivo.')
    expect(status.textContent).toContain('¿No aparece tu reloj?')
    expect(status.textContent).toContain('Comprueba que está emitiendo el pulso')
    expect(screen.getByRole('button', { name: 'Mostrar todos los dispositivos' })).toBeTruthy()
  })

  it('un dispositivo sin 0x180D dice que no comparte el pulso y ofrece vincular otro', async () => {
    const unpair = vi.fn(async () => true)
    hoisted.live = makeLive({
      snapshot: snapshot({
        device: { name: 'HR Watch 4F2A' },
        state: 'noHeartRate',
        bpm: null,
        stale: true,
      }),
      unpair,
    })
    render(<LiveHeartRateSection />)
    expect(screen.getByText('HR Watch 4F2A · no comparte el pulso')).toBeTruthy()
    expect(screen.getByText('Este dispositivo no comparte el pulso')).toBeTruthy()
    expect(screen.queryByText('Sin señal de tu reloj')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Vincular otro dispositivo' }))
    await waitFor(() => expect(unpair).toHaveBeenCalledTimes(1))
  })

  it('limpia los resultados viejos en cada cambio de estado, también al desvincular', async () => {
    const pair = vi.fn(async () => ({ result: 'paired' as const, device: { name: 'HR Watch 4F2A' } }))
    hoisted.live = makeLive({ pair })
    const { rerender } = render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Dispositivo vinculado.'),
    )
    hoisted.live = makeLive({
      snapshot: snapshot({ device: { name: 'HR Watch 4F2A' }, state: 'connecting' }),
    })
    rerender(<LiveHeartRateSection />)
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    hoisted.live = makeLive({ snapshot: snapshot({ device: null, state: 'idle' }) })
    rerender(<LiveHeartRateSection />)
    expect(screen.queryByText('Dispositivo vinculado.')).toBeNull()
  })

  it('vinculado muestra nombre, valor en vivo y desvincula con confirmación', async () => {
    const unpair = vi.fn(async () => true)
    hoisted.live = makeLive({
      snapshot: snapshot({
        device: { name: 'HR Watch 4F2A' },
        state: 'connected',
        bpm: 74,
        lastSampleAt: Date.now(),
      }),
      unpair,
    })
    render(<LiveHeartRateSection />)
    expect(screen.getByText('HR Watch 4F2A · conectado')).toBeTruthy()
    expect(screen.getByText('lpm ahora').parentElement?.textContent).toContain('74')
    expect(screen.getByText('Se conecta al empezar un entreno')).toBeTruthy()
    expect(screen.getByText('Se guarda en la sesión')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }))
    const dialog = screen.getByRole('alertdialog', { name: '¿Desvincular el dispositivo?' })
    expect(dialog).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(unpair).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }))
    const secondDialog = screen.getByRole('alertdialog', { name: '¿Desvincular el dispositivo?' })
    fireEvent.click(within(secondDialog).getByRole('button', { name: 'Desvincular' }))
    await waitFor(() => expect(unpair).toHaveBeenCalledTimes(1))
  })

  it('vinculado sin señal no muestra un número viejo', () => {
    hoisted.live = makeLive({
      snapshot: snapshot({
        device: { name: 'HR Watch 4F2A' },
        state: 'lost',
        bpm: null,
        stale: true,
      }),
    })
    render(<LiveHeartRateSection />)
    expect(screen.getByText('HR Watch 4F2A · sin señal')).toBeTruthy()
    expect(screen.getByText('Sin señal de tu reloj')).toBeTruthy()
    expect(screen.queryByText('lpm ahora')).toBeNull()
  })

  it('si hay conectados que comparten o no se pudo comprobar, los ofrece por nombre con Buscar otro debajo', async () => {
    const listConnectedDevices = vi.fn(async () => ({
      permission: true,
      bluetoothOn: true,
      devices: [
        { ref: 'c1', name: 'EF18', heartRate: 'yes' as const },
        { ref: 'c2', name: '', heartRate: 'unknown' as const },
        { ref: 'c3', name: 'Auriculares', heartRate: 'no' as const },
      ],
    }))
    const pair = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
    const pairConnected = vi.fn(async () => ({ result: 'paired' as const, device: { name: '' } }))
    hoisted.live = makeLive({ listConnectedDevices, pair, pairConnected })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    const named = await screen.findByRole('button', { name: 'EF18' })
    expect(screen.getByRole('button', { name: 'Dispositivo sin nombre' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Auriculares' })).toBeNull()
    expect(named.className).toContain('min-h-11')
    expect(named.className).toContain('focus-visible')
    expect(pair).not.toHaveBeenCalled()
    expect(listConnectedDevices).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Buscar otro dispositivo' })).toBeTruthy()

    fireEvent.click(named)
    await waitFor(() => expect(pairConnected).toHaveBeenCalledWith('c1'))
    expect(pair).not.toHaveBeenCalled()

    // Buscar otro abre el buscador del sistema como antes (con filtro de pulso).
    cleanup()
    hoisted.live = makeLive({ listConnectedDevices, pair, pairConnected })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    const search = await screen.findByRole('button', { name: 'Buscar otro dispositivo' })
    fireEvent.click(search)
    await waitFor(() => expect(pair).toHaveBeenCalledWith(false))
  })

  it('si los conectados existen pero ninguno comparte el pulso lo dice en singular y no abre la búsqueda vacía', async () => {
    const listConnectedDevices = vi.fn(async () => ({
      permission: true,
      bluetoothOn: true,
      devices: [{ ref: 'c1', name: 'EF18', heartRate: 'no' as const }],
    }))
    const pair = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
    hoisted.live = makeLive({ listConnectedDevices, pair })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toContain(
      'EF18 está conectado a tu teléfono, pero no comparte el pulso por Bluetooth.',
    )
    expect(pair).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar otro dispositivo' }))
    await waitFor(() => expect(pair).toHaveBeenCalledWith(false))
  })

  it('el aviso y la lista no se borran si el estado se vuelve a publicar al cerrar el permiso', async () => {
    const list = (heartRate: 'yes' | 'no') =>
      vi.fn(async () => ({
        permission: true,
        bluetoothOn: true,
        devices: [{ ref: 'c1', name: 'EF18', heartRate }],
      }))
    hoisted.live = makeLive({ listConnectedDevices: list('no') })
    const view = render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    await screen.findByText(/EF18 está conectado/)
    hoisted.live = { ...hoisted.live, snapshot: snapshot({ permission: true }) }
    view.rerender(<LiveHeartRateSection />)
    expect(screen.getByText(/EF18 está conectado/)).toBeTruthy()

    cleanup()
    hoisted.live = makeLive({ listConnectedDevices: list('yes') })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    expect(await screen.findByRole('list', { name: 'Ya conectados a tu teléfono' })).toBeTruthy()
  })

  it('con varios conectados que no comparten usa plural correcto en ES y EN y nombra al sin nombre', async () => {
    hoisted.live = makeLive({
      listConnectedDevices: vi.fn(async () => ({
        permission: true,
        bluetoothOn: true,
        devices: [
          { ref: 'c1', name: 'EF18', heartRate: 'no' as const },
          { ref: 'c2', name: '', heartRate: 'no' as const },
        ],
      })),
    })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    const esStatus = await screen.findByRole('status')
    expect(esStatus.textContent).toContain(
      'EF18 y Dispositivo sin nombre están conectados a tu teléfono, pero no comparten el pulso por Bluetooth.',
    )

    cleanup()
    await i18n.changeLanguage('en')
    hoisted.live = makeLive({
      listConnectedDevices: vi.fn(async () => ({
        permission: true,
        bluetoothOn: true,
        devices: [
          { ref: 'c1', name: 'EF18', heartRate: 'no' as const },
          { ref: 'c2', name: 'Band 6', heartRate: 'no' as const },
        ],
      })),
    })
    render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Pair device' }))
    const enStatus = await screen.findByRole('status')
    expect(enStatus.textContent).toContain(
      'EF18 and Band 6 are connected to your phone, but do not share heart rate over Bluetooth.',
    )
  })

  it('si el listado falla o está vacío cae al buscador; permiso denegado o Bluetooth apagado muestran su mensaje y no buscan', async () => {
    const pair = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
    hoisted.live = makeLive({ pair, listConnectedDevices: vi.fn(async () => null) })
    const first = render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    await waitFor(() => expect(pair).toHaveBeenCalledWith(false))
    first.unmount()

    const pairEmpty = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
    hoisted.live = makeLive({
      pair: pairEmpty,
      listConnectedDevices: vi.fn(async () => ({ permission: true, bluetoothOn: true, devices: [] })),
    })
    const second = render(<LiveHeartRateSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
    await waitFor(() => expect(pairEmpty).toHaveBeenCalledWith(false))
    second.unmount()

    for (const scenario of [
      {
        list: { permission: false, bluetoothOn: true, devices: [] },
        text: 'GymLab necesita permiso de Bluetooth',
      },
      {
        list: { permission: true, bluetoothOn: false, devices: [] },
        text: 'El Bluetooth está apagado.',
      },
    ]) {
      const pairBlocked = vi.fn(async () => ({ result: 'cancelled' as const, device: null }))
      hoisted.live = makeLive({
        pair: pairBlocked,
        listConnectedDevices: vi.fn(async () => scenario.list),
      })
      const view = render(<LiveHeartRateSection />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      const status = await screen.findByRole('status')
      expect(status.textContent).toContain(scenario.text)
      expect(pairBlocked).not.toHaveBeenCalled()
      view.unmount()
    }
  })

  it('un dispositivo vinculado sin nombre se muestra como Dispositivo sin nombre y cuenta como vinculado', () => {
    hoisted.live = makeLive({
      snapshot: snapshot({
        device: { name: '' },
        state: 'connected',
        bpm: 82,
        lastSampleAt: Date.now(),
      }),
    })
    render(<LiveHeartRateSection />)
    expect(screen.getByText('Dispositivo sin nombre · conectado')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Vincular dispositivo' })).toBeNull()
    expect(screen.getByText('lpm ahora').parentElement?.textContent).toContain('82')
  })

  it('funciona aunque Health Connect no esté disponible', () => {
    hoisted.overview = makeOverview({
      status: 'unavailable',
      outcomes: {
        heartRate: 'noPermission',
        sleep: 'noPermission',
        restingHeartRate: 'noPermission',
        exercise: 'noPermission',
        calories: 'noPermission',
      },
    })
    render(
      <MemoryRouter initialEntries={['/wearables']}>
        <WearableSyncView />
      </MemoryRouter>,
    )
    expect(screen.getByText('Health Connect no está disponible')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Pulso en vivo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Vincular dispositivo' })).toBeTruthy()
  })
})
