// Propósito: F135 T6 (S4, S5, S7): la Política de privacidad y los Términos reflejan el «Widget en vivo» (sensores, servicio en primer plano, notificación) y las copias locales automáticas del teléfono.
// Cubre: F135 T6 (S4, S5, S7)
// F135 T6 (S4, S5, S7): la Política de privacidad y los Términos reflejan el
// «Widget en vivo» (sensores, servicio en primer plano, notificación) y las
// copias locales automáticas del teléfono.
import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { es } from '@/i18n/locales/es'

const SALUD_PUNTO_1 =
  'En Android, si activas «Widget en vivo» en Ajustes › Permisos, también lee el contador y el detector de pasos del teléfono (permiso de actividad física) para actualizar el widget y la notificación al momento.'
const SALUD_PUNTO_2 =
  'se guarda solo en tu almacenamiento local (IndexedDB y, para las lecturas del sensor en vivo, el almacenamiento interno de la app en el teléfono).'
const SALUD_PUNTO_5 =
  'El «Widget en vivo» es opcional y está apagado por defecto: si lo activas en Ajustes › Permisos, la app pide el permiso de actividad física y mantiene un servicio en primer plano con la notificación «Pasos de hoy» mientras esté activado. Puedes desactivarlo cuando quieras en Ajustes › Permisos o revocar el permiso desde los ajustes del sistema, y el widget vuelve a actualizarse cada 15–30 min.'
const PERMISO_ACTIVIDAD =
  'permiso de actividad física y de servicio en primer plano de salud solo si activas el «Widget en vivo»'
const NOTIFICACION_WIDGET = 'y la notificación del widget en vivo'
const COPIAS_LOCALES =
  'Antes de cada actualización que cambia la estructura de tus datos, y antes de restaurar una copia con «Sobrescribir», GymLab guarda automáticamente una copia de tus datos en el propio teléfono, en una base aparte. Esa copia nunca sale del dispositivo; puedes descargarla desde Ajustes › Datos y se borra al restablecer la app.'

describe('política y términos: «Widget en vivo» y copias locales (F135 T6)', () => {
  it('es: Salud punto 1 añade la lectura del contador y el detector de pasos en Android', () => {
    expect(es.privacidad.secciones.salud.cuerpo[0]).toContain(SALUD_PUNTO_1)
  })

  it('es: Salud punto 2 guarda las lecturas del sensor en el almacenamiento interno de la app', () => {
    expect(es.privacidad.secciones.salud.cuerpo[1]).toContain(SALUD_PUNTO_2)
  })

  it('es: Salud punto 5 describe el widget opcional y el servicio en primer plano', () => {
    expect(es.privacidad.secciones.salud.cuerpo[4]).toContain(SALUD_PUNTO_5)
  })

  it('es: Privacidad y Términos listan actividad física, servicio en primer plano y notificación del widget', () => {
    for (const permisos of [
      es.privacidad.secciones.permisos.cuerpo,
      es.terminos.secciones.permisos.cuerpo,
    ]) {
      const texto = permisos.join('\n')
      expect(texto).toContain(PERMISO_ACTIVIDAD)
      expect(texto).toContain(NOTIFICACION_WIDGET)
    }
  })

  it('es: Datos incluye el párrafo de copias automáticas locales', () => {
    expect(es.privacidad.secciones.datos.cuerpo).toContain(COPIAS_LOCALES)
  })

  it('en: refleja los textos nuevos con las frases clave', () => {
    const salud = en.privacidad.secciones.salud.cuerpo
    expect(salud[0]).toContain(
      'On Android, if you turn on "Live widget" in Settings › Permissions, it also reads your phone\'s step counter and step detector (physical activity permission) to update the widget and the notification right away.',
    )
    expect(salud[1]).toContain(
      'stored only in your local storage (IndexedDB and, for live sensor readings, the app\'s internal storage on the phone).',
    )
    expect(salud[4]).toContain(
      'The "Live widget" is optional and off by default: if you turn it on in Settings › Permissions, the app asks for the physical activity permission and keeps a foreground service with the "Today\'s steps" notification while it is on. You can turn it off whenever you want in Settings › Permissions or revoke the permission from your system settings, and the widget goes back to updating every 15–30 min.',
    )

    for (const permisos of [
      en.privacidad.secciones.permisos.cuerpo,
      en.terminos.secciones.permisos.cuerpo,
    ]) {
      const texto = permisos.join('\n')
      expect(texto).toContain(
        'physical activity and health foreground service permission only if you turn on the "Live widget"',
      )
      expect(texto).toContain('the live widget notification')
    }

    expect(en.privacidad.secciones.datos.cuerpo).toContain(
      'Before every update that changes the structure of your data, and before restoring a backup with "Overwrite", GymLab automatically saves a copy of your data on the phone itself, in a separate database. That copy never leaves the device; you can download it from Settings › Data and it is deleted when you reset the app.',
    )
  })
})
