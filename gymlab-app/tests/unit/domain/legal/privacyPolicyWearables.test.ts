// Propósito: F161 T6 (S4, S7, S9): la Política de privacidad y los Términos de la app reflejan los datos del reloj leídos de Health Connect (pulso, sueño, pulso en reposo, entrenos y calorías), el permiso por tipo, el almacenamiento solo local con copias exportadas, la exclusión de la nube y el borrado.
// Cubre: Fase 161 T6 (S4, S7, S9) · Ejecutar: npx vitest run tests/unit/domain/legal/privacyPolicyWearables.test.ts
import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { es } from '@/i18n/locales/es'

const ES_WATCH_READ =
  'En Android, cuando tocas «Conectar» en la pantalla Reloj y concedes cada permiso, GymLab lee de Health Connect tu frecuencia cardíaca, el sueño, el pulso en reposo, los entrenos y las calorías (activas y totales) que comparta la app de tu reloj; solo lee, nunca escribe en Health Connect.'
const ES_WATCH_ANDROID_ONLY =
  'Esta función de reloj está disponible solo en Android por ahora; en iPhone y Apple Watch está pendiente.'
const ES_PURPOSE =
  'GymLab no usa estos datos para ninguna finalidad distinta de mostrártelos en la app: pasos, rachas y logros, y en la pantalla Reloj el pulso de tus sesiones, el sueño, el pulso en reposo y los entrenos del reloj. No se usan para publicidad, creación de perfiles ni recomendaciones, y no se venden ni se ceden.'
const ES_REVOKE =
  'Cada permiso se solicita con el diálogo del sistema y puedes revocarlo en cualquier momento desde Health Connect (Android) o los Ajustes del sistema (iOS). Si revocas el de pasos o cualquiera de los del reloj (frecuencia cardíaca, sueño, pulso en reposo, entrenos o calorías), la app deja de hacer nuevas lecturas de ese dato y el resto sigue funcionando; lo que ya se guardó en tu dispositivo se conserva.'
const ES_STORAGE =
  'La primera lectura de datos del reloj abarca hasta 30 días atrás. Los datos del reloj se guardan solo en tu dispositivo (IndexedDB) y en las copias de seguridad que tú exportes, y quedan fuera de la sincronización en la nube prevista para las cuentas. Se borran al restablecer la app a fábrica, al desinstalarla o al borrar sus datos. La telemetría nunca incluye estos valores.'
const ES_PRIVACY_PERMISSION =
  'acceso al almacén de salud (Health Connect en Android, HealthKit en iOS) para leer pasos y, en Android, permisos separados de Health Connect para leer frecuencia cardíaca, sueño, pulso en reposo, entrenos y calorías solo si tocas «Conectar» en la pantalla Reloj y concedes cada uno'
const ES_TERMS_PERMISSION =
  'acceso al almacén de salud (Health Connect en Android, HealthKit en iOS) para leer pasos y, en Android, permisos separados de Health Connect para leer frecuencia cardíaca, sueño, pulso en reposo, entrenos y calorías solo si conectas un reloj desde la pantalla Reloj y concedes cada uno'
const ES_TERMS_REVOKE =
  'si revocas un permiso de salud, la app deja de hacer nuevas lecturas de ese dato y conserva lo que ya estaba guardado.'

const EN_WATCH_READ =
  'On Android, when you tap "Connect" on the Watch screen and grant each permission, GymLab reads your heart rate, sleep, resting heart rate, workouts and calories (active and total) shared by your watch app from Health Connect; it only reads, it never writes to Health Connect.'
const EN_WATCH_ANDROID_ONLY =
  'This watch feature is Android-only for now; iPhone and Apple Watch are pending.'
const EN_PURPOSE =
  'GymLab does not use this data for any purpose other than showing it to you in the app: steps, streaks and achievements, and on the Watch screen the pulse of your sessions, sleep, resting heart rate and watch workouts. It is not used for advertising, profiling or recommendations, and it is not sold or transferred.'
const EN_REVOKE =
  'Each permission is requested through the system dialog and you can revoke it at any time from Health Connect (Android) or system Settings (iOS). If you revoke the steps permission or any of the watch permissions (heart rate, sleep, resting heart rate, workouts or calories), the app stops making new reads of that data and everything else keeps working; what was already stored on your device is kept.'
const EN_STORAGE =
  'The first watch data read covers up to 30 days back. Watch data is stored only on your device (IndexedDB) and in the backup files you export, and it is excluded from the cloud sync planned for accounts. It is deleted when you factory reset the app, uninstall it or clear its data. Telemetry never includes these values.'
const EN_PRIVACY_PERMISSION =
  'access to the health store (Health Connect on Android, HealthKit on iOS) to read steps and, on Android, separate Health Connect permissions to read heart rate, sleep, resting heart rate, workouts and calories only if you tap "Connect" on the Watch screen and grant each one'
const EN_TERMS_PERMISSION =
  'access to the health store (Health Connect on Android, HealthKit on iOS) to read steps and, on Android, separate Health Connect permissions to read heart rate, sleep, resting heart rate, workouts and calories only if you connect a watch from the Watch screen and grant each one'
const EN_TERMS_REVOKE =
  'if you revoke a health permission, the app stops making new reads of that data and keeps what was already stored.'

describe('política y términos: datos del reloj por Health Connect (F161 T6)', () => {
  it('es: Salud declara la lectura del reloj, solo Android por ahora y un permiso por tipo', () => {
    const salud = es.privacidad.secciones.salud
    expect(salud.cuerpo[0]).toContain(ES_WATCH_READ)
    expect(salud.cuerpo[0]).toContain(ES_WATCH_ANDROID_ONLY)
    const texto = salud.cuerpo.join('\n')
    expect(texto).not.toContain('Es el único dato de salud al que accede')
    expect(texto).not.toContain('no lee frecuencia cardíaca, sueño')
  })

  it('es: Salud dice para qué se usa, qué pasa al revocar y cómo se guarda y borra', () => {
    const cuerpo = es.privacidad.secciones.salud.cuerpo
    expect(cuerpo).toContain(ES_PURPOSE)
    expect(cuerpo).toContain(ES_REVOKE)
    expect(cuerpo).toContain(ES_STORAGE)
  })

  it('es: Privacidad y Términos listan los permisos del reloj y la revocación conserva lo ya leído', () => {
    expect(es.privacidad.secciones.permisos.cuerpo.join('\n')).toContain(ES_PRIVACY_PERMISSION)
    expect(es.terminos.secciones.permisos.cuerpo.join('\n')).toContain(ES_TERMS_PERMISSION)
    expect(es.terminos.secciones.permisos.cuerpo.join('\n')).toContain(ES_TERMS_REVOKE)
  })

  it('en: Salud declara la lectura del reloj, solo Android por ahora y un permiso por tipo', () => {
    const salud = en.privacidad.secciones.salud
    expect(salud.cuerpo[0]).toContain(EN_WATCH_READ)
    expect(salud.cuerpo[0]).toContain(EN_WATCH_ANDROID_ONLY)
    const texto = salud.cuerpo.join('\n')
    expect(texto).not.toContain('It is the only health data the app accesses')
    expect(texto).not.toContain('it does not read heart rate, sleep')
  })

  it('en: Salud dice para qué se usa, qué pasa al revocar y cómo se guarda y borra', () => {
    const cuerpo = en.privacidad.secciones.salud.cuerpo
    expect(cuerpo).toContain(EN_PURPOSE)
    expect(cuerpo).toContain(EN_REVOKE)
    expect(cuerpo).toContain(EN_STORAGE)
  })

  it('en: Privacidad y Términos listan los permisos del reloj y la revocación conserva lo ya leído', () => {
    expect(en.privacidad.secciones.permisos.cuerpo.join('\n')).toContain(EN_PRIVACY_PERMISSION)
    expect(en.terminos.secciones.permisos.cuerpo.join('\n')).toContain(EN_TERMS_PERMISSION)
    expect(en.terminos.secciones.permisos.cuerpo.join('\n')).toContain(EN_TERMS_REVOKE)
  })
})
