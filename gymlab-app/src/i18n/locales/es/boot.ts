// Copia mínima en español para lo que puede pintarse ANTES de que applyLanguage
// aplique el idioma guardado: el gate de copia previa (snapshotGate) y el error
// boundary de último recurso. El locale ES completo se carga lazy en applyLanguage.
export const bootEs = {
  snapshotGate: {
    titulo: 'No pudimos guardar una copia de seguridad',
    cuerpo:
      'Antes de actualizar tus datos, GymLab guarda una copia por si algo sale mal. Esta vez no se pudo, casi siempre por falta de espacio.',
    intactos: 'Tus datos siguen intactos.',
    reintentar: 'Reintentar',
    descargar: 'Descargar mis datos',
    continuar: 'Continuar sin copia',
    descargado: 'Ya descargaste tus datos: puedes continuar.',
    errorDescarga: 'No se pudieron descargar los datos. Vuelve a intentarlo.',
  },
  errorBoundary: {
    titulo: 'Algo salió mal',
    cuerpo: 'Esta pantalla no pudo cargarse. Puedes reintentar sin perder tus datos.',
    reintentar: 'Reintentar',
  },
}
