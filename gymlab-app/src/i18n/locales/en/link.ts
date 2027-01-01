// F150 U7: copy EN del vínculo de datos del teléfono. Vive fuera del locale EN
// principal para no superar el presupuesto del chunk (se carga diferido con la UI).
import type { EsSchema } from '../es'

export const link: EsSchema['vinculo'] = {
  sheet: {
    probingTitle: 'Checking your account…',
    probingBody: 'One moment.',
    emptyTitle: 'Save this phone’s data to your account?',
    countWorkouts_one: '{{formatted}} workout',
    countWorkouts_other: '{{formatted}} workouts',
    countRoutines_one: '{{formatted}} custom routine',
    countRoutines_other: '{{formatted}} custom routines',
    countWeight_one: '{{formatted}} weight day',
    countWeight_other: '{{formatted}} weight days',
    countMeals_one: '{{formatted}} meal',
    countMeals_other: '{{formatted}} meals',
    listJoin: '{{head}} and {{last}}',
    countsLine: '{{list}}.',
    photosStay: 'Photos stay on this phone.',
    saveCta: 'Save to my account',
    hasDataTitle: 'Your account already has data',
    accountWorkouts_one: '{{formatted}} workout in your account',
    accountWorkouts_other: '{{formatted}} workouts in your account',
    phoneWorkouts_one: '{{formatted}} on this phone',
    phoneWorkouts_other: '{{formatted}} on this phone',
    hasDataBody: '{{account}}, {{phone}}.',
    optionsAria: 'What to do with the data',
    mergeOption: 'Merge the two',
    mergeOptionDesc:
      'You’ll have the workouts from your account and from this phone. Anything repeated isn’t duplicated.',
    accountOnlyOption: 'Use only your account’s data',
    accountOnlyOptionDesc:
      'This phone’s data is saved in a copy you can recover in Settings.',
    continueCta: 'Continue',
    nowCta: 'Not now',
    workingTitle: 'Saving your data to your account…',
    workingBody: 'One moment: don’t close the app.',
    downloadingTitle: 'Downloading your data',
    downloadingBody: 'One moment: don’t close the app.',
    offlineTitle: 'You need a connection',
    offlineBody:
      'Without a connection your account can’t be checked. Your data stays on this phone, just as before.',
    offlineDecisionBody: 'A connection is needed to continue. Everything stays as before.',
    serverTitle: 'The server didn’t respond',
    serverBody: 'Your account couldn’t be checked. Your data stays on this phone, just as before.',
    reauthTitle: 'Your session needs to reconnect',
    reauthBody:
      'Sign in again to check your account. Your data stays on this phone, just as before.',
    copyFailedTitle: 'Couldn’t save the copy on this phone',
    copyFailedBody: 'Nothing moves without a full copy. Free up space and try again.',
    mergeFailedTitle: 'Couldn’t save to your account',
    mergeFailedBody: 'Nothing has changed: your data is still on this phone, just as before.',
    retryCta: 'Try again',
  },
  progress: {
    uploading: 'Uploading your data',
    downloading: 'Downloading your data',
    count: '{{uploaded}} of {{total}}',
    uploadingAria: 'Upload progress for your data',
  },
  settings: {
    copyTitle: 'Copy from before linking',
    copyDesc_one: 'Saved on {{date}} · {{formatted}} record',
    copyDesc_other: 'Saved on {{date}} · {{formatted}} records',
    download: 'Download',
    delete: 'Delete',
    deleteConfirmTitle: 'Delete the copy?',
    deleteConfirmBody:
      'The copy of this phone’s data made before linking will be deleted. This can’t be undone.',
    deleteConfirmYes: 'Delete copy',
    deleteError: 'Couldn’t delete the copy. Try again.',
  },
}
