// F150 U5: época de aplicación remota para que los efectos derivados (logros,
// avisos) no se disparen como si el usuario hubiera escrito en este teléfono.
// Vive en contracts (capa base) para que domain y hooks la lean sin acoplarse.
let remoteApplyActivities = 0
let remoteApplyEpoch = 0

export const beginRemoteApplyActivity = (): void => {
  remoteApplyActivities += 1
}

export const endRemoteApplyActivity = (): void => {
  remoteApplyActivities = Math.max(0, remoteApplyActivities - 1)
  remoteApplyEpoch += 1
}

export const bumpRemoteApplyEpoch = (): void => {
  remoteApplyEpoch += 1
}

export const getRemoteApplyEpoch = (): number => remoteApplyEpoch
export const isRemoteApplyActive = (): boolean => remoteApplyActivities > 0
