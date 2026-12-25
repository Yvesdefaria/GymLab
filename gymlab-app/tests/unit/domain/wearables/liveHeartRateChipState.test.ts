// Propósito: Estado visible del chip de pulso: sin señal manda sobre conectar, sin entreno activo no queda un botón muerto y un dispositivo sin 0x180D se anuncia como noHeartRate.
// Cubre: Fase 161 T8b (S10, S11)
import { describe, expect, it } from 'vitest'
import { chipStateOf, type LiveHeartRateSnapshot } from '@/domain/liveHeartRate'

const base: LiveHeartRateSnapshot = {
  statusKnown: true,
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: { name: 'HR' },
  state: 'connecting',
  active: true,
  bpm: null,
  stale: true,
  lastSampleAt: 1,
}

describe('estado visible del chip con señal obsoleta o sin entreno', () => {
  it('muestra sin señal aunque el nativo siga conectando cuando pasan 10 s sin muestras', () => {
    expect(chipStateOf(base)).toBe('noSignal')
  })

  it('se oculta tras terminar o descartar el entreno, sin botón sin señal muerto', () => {
    const state = chipStateOf({
      ...base,
      state: 'idle',
      active: false,
      stale: false,
      lastSampleAt: null,
    })
    expect(state).toBe('hidden')
  })

  it('anuncia noHeartRate cuando el dispositivo no comparte el pulso', () => {
    expect(chipStateOf({ ...base, state: 'noHeartRate' })).toBe('noHeartRate')
  })
})
