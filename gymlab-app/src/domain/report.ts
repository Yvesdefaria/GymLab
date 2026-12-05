// Dominio del formulario de reporte de errores: validación y cuerpo del correo.

export type ReportType = 'error' | 'mejora' | 'otro'

export const REPORT_MIN_LENGTH = 10

export interface ReportInput {
  type: ReportType
  description: string
  email?: string
}

export interface ReportValidation {
  valid: boolean
}

// La descripción es obligatoria (mín. 10 caracteres); el email opcional.
export const validateReport = (description: string, _type: ReportType): ReportValidation => {
  const trimmed = description.trim()
  if (trimmed.length < REPORT_MIN_LENGTH) {
    return { valid: false }
  }
  return { valid: true }
}

// Etiquetas del cuerpo del reporte; por defecto español (dominio puro, sin i18n).
export interface ReportBodyLabels {
  type: string
  description: string
  contact: string
}

const DEFAULT_REPORT_LABELS: ReportBodyLabels = {
  type: 'Tipo',
  description: 'Descripción',
  contact: 'Contacto',
}

// Cuerpo del correo con el reporte preformateado (tipo, descripción, email).
export const buildReportBody = (
  type: ReportType,
  description: string,
  email?: string,
  labels: ReportBodyLabels = DEFAULT_REPORT_LABELS
): string => {
  const lines = [
    `${labels.type}: ${type}`,
    `${labels.description}: ${description.trim()}`,
  ]
  if (email?.trim()) lines.push(`${labels.contact}: ${email.trim()}`)
  return lines.join('\n')
}
