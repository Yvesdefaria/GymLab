// F149.1: versión de la app para el cableado de 148.3 (cohorte). En nativo manda
// App.getInfo() (misma fuente que muestra Ajustes); este valor es el respaldo web/PWA.
// F160.D: la única fuente es package.json; vite.config.ts la inyecta al compilar.
export const APP_VERSION: string = __APP_VERSION__
