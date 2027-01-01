// F150 U7: copy del vínculo de datos del teléfono con la cuenta (hoja, progreso y
// copia en Ajustes). El esquema fuente es `es`; el inglés vive en `en/link.ts` y se
// carga en un chunk diferido (no engorda el locale EN presupuestado).
export const link = {
  sheet: {
    probingTitle: 'Comprobando tu cuenta…',
    probingBody: 'Un momento.',
    emptyTitle: '¿Guardar los datos de este teléfono en tu cuenta?',
    countWorkouts_one: '{{formatted}} entreno',
    countWorkouts_other: '{{formatted}} entrenos',
    countRoutines_one: '{{formatted}} rutina propia',
    countRoutines_other: '{{formatted}} rutinas propias',
    countWeight_one: '{{formatted}} día de peso',
    countWeight_other: '{{formatted}} días de peso',
    countMeals_one: '{{formatted}} comida',
    countMeals_other: '{{formatted}} comidas',
    listJoin: '{{head}} y {{last}}',
    countsLine: '{{list}}.',
    photosStay: 'Las fotos se quedan en este teléfono.',
    saveCta: 'Guardar en mi cuenta',
    hasDataTitle: 'Tu cuenta ya tiene datos',
    accountWorkouts_one: '{{formatted}} entreno en la cuenta',
    accountWorkouts_other: '{{formatted}} entrenos en la cuenta',
    phoneWorkouts_one: '{{formatted}} en este teléfono',
    phoneWorkouts_other: '{{formatted}} en este teléfono',
    hasDataBody: '{{account}}, {{phone}}.',
    optionsAria: 'Qué hacer con los datos',
    mergeOption: 'Unir los dos',
    mergeOptionDesc:
      'Tendrás los entrenos de la cuenta y los de este teléfono. Lo repetido no se duplica.',
    accountOnlyOption: 'Usar solo los de la cuenta',
    accountOnlyOptionDesc:
      'Los de este teléfono se guardan en una copia que puedes recuperar en Ajustes.',
    continueCta: 'Continuar',
    nowCta: 'Ahora no',
    workingTitle: 'Guardando tus datos en tu cuenta…',
    workingBody: 'Un momento: no cierres la app.',
    downloadingTitle: 'Descargando tus datos',
    downloadingBody: 'Un momento: no cierres la app.',
    offlineTitle: 'Hace falta conexión',
    offlineBody:
      'Sin conexión no se puede comprobar tu cuenta. Tus datos siguen en este teléfono, igual que antes.',
    offlineDecisionBody: 'Se necesita conexión para continuar. Todo sigue como antes.',
    serverTitle: 'El servidor no respondió',
    serverBody:
      'No se pudo comprobar tu cuenta. Tus datos siguen en este teléfono, igual que antes.',
    reauthTitle: 'Tu sesión necesita reconectarse',
    reauthBody:
      'Vuelve a iniciar sesión para comprobar tu cuenta. Tus datos siguen en este teléfono, igual que antes.',
    copyFailedTitle: 'No se pudo guardar la copia en este teléfono',
    copyFailedBody:
      'Sin una copia completa no se mueve nada. Libera espacio e inténtalo de nuevo.',
    mergeFailedTitle: 'No se pudieron guardar en tu cuenta',
    mergeFailedBody:
      'No ha cambiado nada: tus datos siguen en este teléfono, igual que antes.',
    retryCta: 'Reintentar',
  },
  progress: {
    uploading: 'Subiendo tus datos',
    downloading: 'Descargando tus datos',
    count: '{{uploaded}} de {{total}}',
    uploadingAria: 'Progreso de la subida de tus datos',
  },
  settings: {
    copyTitle: 'Copia previa al vínculo',
    copyDesc_one: 'Guardada el {{date}} · {{formatted}} registro',
    copyDesc_other: 'Guardada el {{date}} · {{formatted}} registros',
    download: 'Descargar',
    delete: 'Borrar',
    deleteConfirmTitle: '¿Borrar la copia?',
    deleteConfirmBody:
      'Se borrará la copia de los datos de este teléfono hecha antes de vincularlos a tu cuenta. No se puede deshacer.',
    deleteConfirmYes: 'Borrar copia',
    deleteError: 'No se pudo borrar la copia. Inténtalo de nuevo.',
  },
}
