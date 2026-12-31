// F150 U7 (S11): estado puro de la espera de logros durante la primera descarga.
export const INITIAL_PULL_HOLD_ROW = 'initialPullHold'
export const INITIAL_PULL_HOLD_MAX_MS = 10 * 60_000

export interface InitialPullHold {
  pending: boolean
  startedAt: string
  settledAt?: string
  reason?: string
}

export const isInitialPullHoldActive = (
  hold: Partial<InitialPullHold> | null | undefined,
  nowMs: number = Date.now(),
): boolean => {
  if (!hold || hold.pending !== true) return false
  if (typeof hold.startedAt !== 'string') return false
  const started = Date.parse(hold.startedAt)
  if (!Number.isFinite(started)) return false
  return nowMs - started < INITIAL_PULL_HOLD_MAX_MS
}
