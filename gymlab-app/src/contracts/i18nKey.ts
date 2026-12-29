// Clave de texto válida del esquema de traducciones. Vive en contracts para que el dominio
// declare qué texto usa sin depender de la capa i18n: una clave inexistente no compila.
export type I18nKey = import('i18next').ParseKeys
