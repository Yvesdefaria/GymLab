// Matriz pura de capacidades por plataforma (07b H4): una sola tabla decide qué
// ramas nativas/web existen en la app. Deriva del inventario real de consumidores;
// no declara capacidades que ningún módulo consulte.

export type PlatformName = 'android' | 'ios' | 'web'

export interface PlatformCapabilities {
  /** Service worker/PWA: solo web; en nativo se limpian registros legacy. */
  serviceWorker: boolean
  /** Share nativo de archivos (Filesystem Cache + Share). */
  nativeShare: boolean
  /** Escritura en el cache nativo para compartir/backup. */
  nativeFilesystem: boolean
  /** Web Share API en el navegador. */
  webShare: boolean
  /** Descarga con <a download> en el navegador. */
  webDownload: boolean
  /** Cámara/galería nativa; en web se usa <input type=file>. */
  camera: boolean
  /** Exportación a la galería nativa; en web descarga cada foto. */
  gallery: boolean
  /** Notificaciones locales nativas; en web el backend es nulo. */
  localNotifications: boolean
  /** Salud nativa (Health Connect/HealthKit); en web el bridge es nulo. */
  health: boolean
  /** Lectura de salud en segundo plano: solo Android. */
  healthBackground: boolean
  /** Hápticas nativas; en web usa navigator.vibrate. */
  haptics: boolean
  /** GPS del modo cardio: solo web (nativo sin permiso de ubicación). */
  gps: boolean
  /** Listeners de ciclo de vida de la app (appStateChange/resume). */
  appLifecycle: boolean
  /** Listener del botón back físico (Android, vía @capacitor/app). */
  backButton: boolean
  /** Push del widget de pasos: solo Android. */
  widget: boolean
  /** Widget en vivo (servicio Android). */
  liveSteps: boolean
  /** Ajustes del sistema de notificaciones/batería: solo Android. */
  systemSettings: boolean
  /** Deep links del widget de pasos: solo Android. */
  widgetDeepLink: boolean
}

export const capabilitiesFor = (platform: PlatformName): PlatformCapabilities => {
  const native = platform === 'android' || platform === 'ios'
  const android = platform === 'android'
  return {
    serviceWorker: !native,
    nativeShare: native,
    nativeFilesystem: native,
    webShare: !native,
    webDownload: !native,
    camera: native,
    gallery: native,
    localNotifications: native,
    health: native,
    healthBackground: android,
    haptics: native,
    gps: !native,
    appLifecycle: native,
    backButton: native,
    widget: android,
    liveSteps: android,
    systemSettings: android,
    widgetDeepLink: android,
  }
}
