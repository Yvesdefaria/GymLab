// Claves de persistencia compartidas por stores, dueños y el reset de fábrica (F144.4).
// Viven en contracts (Fase 160 T8, 07c §7) para que domain, lib, data, stores y UI
// conozcan las claves sin depender entre capas.
//
// Fase 160 T6 (S6, 07a §2 D4): registro único de las claves de localStorage/sessionStorage
// con su política de reset. El reset de fábrica deriva sus listas de acá y ningún dueño
// redeclara el literal (lo exige tests/unit/domain/plataforma/storageKeys.test.ts).
export const STORAGE_KEYS = {
  activeWorkout: 'gymLab-activeWorkout',
  goals: 'gymlab-goals',
  equipment: 'gymlab-equipment',
  theme: 'gymlab.theme',
  palette: 'gymlab.palette',
  recentCalculators: 'gymlab.recentCalculators',
  pendingPhotoAngle: 'gymlab-pending-photo-angle',
  routineDraft: 'gymLab-routineDraft',
  plannerConfig: 'gymLab-plannerConfig',
  preloadReload: 'gymLab-preloadReload',
  activeAccountId: 'gymlab.activeAccountId',
  sessionClockHighest: 'gymlab.sessionClockHighest',
  debug: 'gymlab.debug',
  deviceMetaCarriedPrefix: 'gymlab.deviceMetaCarried.',
  legacyPopupsSeen: 'gymlab.legacyPopupsSeen',
  devAccountsUi: 'gymlab.dev.accountsUi',
  legacyLinked: 'gymlab.legacyLinked',
  // F149.2: última validación online de la sesión por cuenta (prefijo + id); vive en
  // el dispositivo, fuera de Dexie, y se borra al cerrar sesión de esa cuenta.
  sessionValidatedPrefix: 'gymlab.sessionValidated.',
  // F161 T8b: captura compacta del pulso en vivo del entreno activo.
  liveHeartRateCapture: 'gymlab.liveHeartRateCapture',
  // F148.7: día del primer fallo con el servidor de cuentas en solo lectura (gracia única).
  legacyGraceFirstFailure: 'gymlab.legacyGraceFirstFailure',
  // F150 U7: pestaña estable durante la recarga para retomar su propio lock de sync.
  syncTabId: 'gymlab.syncTabId',
} as const

// F148.8: marcador transitorio de wipe interrumpido; no es una preferencia ni viaja
// en el registro de claves de usuario. Se escribe antes del primer borrado y se
// limpia último (no lo barre clearStorage, lo limpia el propio reset/recovery).
export const RESET_IN_PROGRESS_STORAGE_KEY = 'gymlab.resetInProgress'
// '1' = falta el borrado entero. Cualquier otro valor es la lista JSON de lo que no se
// pudo borrar: repetir el borrado entero se llevaría lo que el usuario creó después.
export const RESET_FULL_MARKER = '1'
// Sello que el reset deja en localStorage después de limpiarlo: si está, lo que hay es posterior.
export const RESET_SEAL_STORAGE_KEY = 'gymlab.resetSeal'

export type StorageKey = keyof typeof STORAGE_KEYS

export interface StorageKeyPolicy {
  readonly area: 'local' | 'session'
  // Si el reset de fábrica debe borrar la clave.
  readonly onReset: boolean
}

// El orden de las claves es el histórico de la lista de reset (las locales primero, en
// el orden en que se limpiaban) para que las listas derivadas conserven el mismo orden.
export const STORAGE_KEY_POLICY = {
  activeWorkout: { area: 'local', onReset: true },
  goals: { area: 'local', onReset: true },
  equipment: { area: 'local', onReset: true },
  theme: { area: 'local', onReset: true },
  palette: { area: 'local', onReset: true },
  recentCalculators: { area: 'local', onReset: true },
  pendingPhotoAngle: { area: 'local', onReset: true },
  routineDraft: { area: 'local', onReset: true },
  plannerConfig: { area: 'local', onReset: true },
  preloadReload: { area: 'session', onReset: true },
  // Identifica qué base local abrir. El barrido anónimo no lo borra; el reset F148.8
  // limpia además las claves de cuenta (ver data/maintenance/resetStorage).
  activeAccountId: { area: 'local', onReset: false },
  // Reloj monotónico anti-retroceso del dispositivo; no es un dato del usuario.
  sessionClockHighest: { area: 'local', onReset: false },
  // Switch de diagnóstico de desarrollo; no es un dato del usuario.
  debug: { area: 'local', onReset: false },
  // Marca por cuenta del traslado de preferencias anónimas→cuenta; el reset F148.8
  // borra todas las coincidencias del prefijo (ver resetStorage).
  deviceMetaCarriedPrefix: { area: 'local', onReset: false },
  // F148.7: ventanas emergentes de la ventana legacy ya vistas (se limpia en reset).
  legacyPopupsSeen: { area: 'local', onReset: true },
  // F148.4 T2: override local de desarrollo del interruptor de cuentas; nunca en prod.
  devAccountsUi: { area: 'local', onReset: false },
  // F149.1: una legacy ya vinculó su cuenta (lo escribe 148.6); el reset vuelve a
  // decidir la cohorte desde cero, así que la marca tampoco sobrevive.
  legacyLinked: { area: 'local', onReset: true },
  // F149.2: estado de autenticación del dispositivo por cuenta; el reset F148.8
  // borra todas las coincidencias del prefijo (ver resetStorage).
  sessionValidatedPrefix: { area: 'local', onReset: false },
  // F161 T8b: datos del entreno activo; el reset de fábrica los borra.
  liveHeartRateCapture: { area: 'local', onReset: true },
  // F148.7: el reset vuelve a decidir la cohorte desde cero, igual que legacyLinked.
  legacyGraceFirstFailure: { area: 'local', onReset: true },
  // Identificador efímero de pestaña; el reset no lo necesita (se regenera).
  syncTabId: { area: 'session', onReset: false },
} as const satisfies Record<StorageKey, StorageKeyPolicy>

const STORAGE_KEY_NAMES = Object.keys(STORAGE_KEY_POLICY) as StorageKey[]

const resetKeys = (area: StorageKeyPolicy['area']): readonly string[] =>
  STORAGE_KEY_NAMES.filter((key) => {
    const policy = STORAGE_KEY_POLICY[key]
    return policy.area === area && policy.onReset
  }).map((key) => STORAGE_KEYS[key])

// Claves que sobreviven a IndexedDB y no deben sobrevivir al reset (spec §4.3.4).
export const RESET_LOCAL_STORAGE_KEYS = resetKeys('local')

export const RESET_SESSION_STORAGE_KEYS = resetKeys('session')

// Alias históricos que importan los stores y los tests.
export const PLANNER_STORAGE_KEY = STORAGE_KEYS.plannerConfig
export const ROUTINE_DRAFT_STORAGE_KEY = STORAGE_KEYS.routineDraft
