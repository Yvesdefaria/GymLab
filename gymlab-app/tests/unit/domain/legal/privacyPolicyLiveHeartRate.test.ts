// Propósito: F161 T8b: la Política de privacidad y los Términos reflejan el pulso en vivo por Bluetooth (solo para el dispositivo que se vincula, sin permiso de ubicación y con los valores solo en el dispositivo); la política estática también.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/domain/legal/privacyPolicyLiveHeartRate.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { es } from '@/i18n/locales/es'

const ES_LIVE =
  'El pulso en vivo usa Bluetooth solo para conectar con el reloj, la banda o el sensor que tú vinculas; GymLab no pide permiso de ubicación ni usa Bluetooth para otra cosa. Las muestras se guardan solo en tu dispositivo mientras entrenas y, al terminar, en la sesión de tu teléfono; no salen del dispositivo.'
const EN_LIVE =
  'Live heart rate uses Bluetooth only to connect to the watch, band or sensor you pair; GymLab does not request location permission or use Bluetooth for anything else. Samples are stored only on your device while you work out and, when you finish, in the session on your phone; they never leave the device.'
const ES_PERMISSION =
  'acceso a Bluetooth únicamente para conectar con el dispositivo que vinculas'
const EN_PERMISSION =
  'Bluetooth access only to connect to the device you pair'

describe('política y términos: pulso en vivo por Bluetooth (F161 T8b)', () => {
  it('es: Salud explica Bluetooth, la ausencia de ubicación y que los valores quedan en el dispositivo', () => {
    expect(es.privacidad.secciones.salud.cuerpo.join('\n')).toContain(ES_LIVE)
  })

  it('en: Health explains Bluetooth, no location and that values stay on device', () => {
    expect(en.privacidad.secciones.salud.cuerpo.join('\n')).toContain(EN_LIVE)
  })

  it('es y en: Privacidad y Términos listan el permiso de Bluetooth para el dispositivo vinculado', () => {
    for (const permisos of [
      es.privacidad.secciones.permisos.cuerpo,
      es.terminos.secciones.permisos.cuerpo,
    ]) {
      expect(permisos.join('\n')).toContain(ES_PERMISSION)
    }
    for (const permisos of [
      en.privacidad.secciones.permisos.cuerpo,
      en.terminos.secciones.permisos.cuerpo,
    ]) {
      expect(permisos.join('\n')).toContain(EN_PERMISSION)
    }
  })

  it('la política estática y los documentos de Play y datos describen el pulso en vivo', () => {
    const root = join(process.cwd(), '..')
    const privacidad = readFileSync(join(root, 'docs/legal/privacidad.html'), 'utf8')
    expect(privacidad).toContain('Pulso en vivo')
    expect(privacidad).toContain('no pide permiso de ubicación')
    expect(privacidad).toContain('solo para conectar con el dispositivo que vinculas')

    const play = readFileSync(join(root, 'docs/play/PLAY-STORE-DATA-SAFETY.md'), 'utf8')
    expect(play).toContain('GymLabHeartRate')
    expect(play).toContain('BLUETOOTH_CONNECT')
    expect(play).toContain('live:bluetooth')
    expect(play).toContain('Sin permiso de ubicación')

    const datos = readFileSync(join(root, 'docs/datos.md'), 'utf8')
    expect(datos).toContain('coveredMinutes')
    expect(datos).toContain('live:bluetooth')
    expect(datos).toContain('gymlab.liveHeartRateCapture')
  })
})
