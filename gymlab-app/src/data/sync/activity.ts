// F150 U5: re-exporta la época de aplicación remota desde contracts para el
// motor de sync (los hooks/domain la importan directo desde contracts).
export {
  beginRemoteApplyActivity,
  bumpRemoteApplyEpoch,
  endRemoteApplyActivity,
  getRemoteApplyEpoch,
  isRemoteApplyActive,
} from '@/contracts/syncActivity'
