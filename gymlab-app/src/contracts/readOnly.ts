// F148.7 (Q7): aviso de escritura bloqueada por solo lectura. La guardia de datos lo
// dispara y el host de la UI navega al login con motivo; el contrato vive acá para que
// componentes y datos no se importen entre capas.
export const READ_ONLY_BLOCKED_EVENT = 'gymlab:read-only-blocked'
