# Qué instalar para ejecutar GymLab

Para Linux y Windows. Cómo alternar entre equipos: [`MULTIPLATAFORMA.md`](MULTIPLATAFORMA.md). Revisado el 2026-12-29.

Las versiones de las librerías cambian a menudo: míralas en `gymlab-app/package.json`, no aquí.

## Herramientas

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js y npm | 20.19+ o 22.12+ (lo exige Vite). GitHub usa la 22 | Todo |
| Git | Reciente | Todo |
| Python 3 y Playwright 1.62.0 | GitHub usa Python 3.12 | Pruebas en navegador |
| JDK 21 | Sirve el que trae Android Studio | Solo Android |
| Android SDK | Plataforma 36; la app admite desde Android 8 (API 26) | Solo Android |
| GitHub CLI (`gh`) | Reciente | Opcional: pull requests |

Los niveles de Android se definen en `gymlab-app/android/variables.gradle`.

## Instalar

| | Linux (Ubuntu / Pop!_OS) | Windows |
|---|---|---|
| Node.js | `nvm install 22` | `winget install OpenJS.NodeJS.LTS` |
| Git | `sudo apt install git` | `winget install Git.Git` |
| Python | `sudo apt install python3 python3-pip` | `winget install Python.Python.3.12` |
| Playwright | `pip3 install playwright==1.62.0` y `python3 -m playwright install --with-deps chromium` | `pip install playwright==1.62.0` y `python -m playwright install chromium` |
| Android | [Android Studio](https://developer.android.com/studio) y, en SDK Manager, la plataforma 36 | Igual |

Para compilar Android fuera de Android Studio, define dos variables:

| Variable | Linux | Windows |
|---|---|---|
| `ANDROID_HOME` | `$HOME/Android/Sdk` | `%LOCALAPPDATA%\Android\Sdk` |
| `JAVA_HOME` | Carpeta `jbr` de Android Studio | `C:\PROGRA~1\Android\ANDROI~1\jbr` (ruta corta, sin espacios) |

## Ejecutar

Desde `gymlab-app/`, después de `npm ci`:

| Comando | Qué hace |
|---|---|
| `npm run dev` | Abre la app en desarrollo (puerto 5173) |
| `npm test` | Pruebas unitarias y de integración |
| `npm run lint` | Busca errores comunes |
| `npm run build` | Comprueba tipos y compila en `dist/` |
| `npm run preview` | Sirve lo compilado |
| `npm run audit:architecture` | Comprueba las dependencias entre capas |
| `npm run bundle:budget` | Comprueba el tamaño de lo compilado |
| `npm run android:sync` | Compila y copia la web al proyecto de Android |
| `npm run android:open` | Abre Android Studio |

Pruebas en navegador (en Linux, `python3`):

```bash
python tests/e2e/scripts/run_suite.py smoke            # recorrido básico; antes, npm run build
python tests/e2e/scripts/run_suite.py tests/e2e/pasos  # una carpeta
python tests/e2e/scripts/run_suite.py all              # todas; muy lento
```

Pruebas nativas, desde `gymlab-app/android/`: `./gradlew :app:testDebugUnitTest` (en Windows, `gradlew.bat`). Emulador: [`emulador-y-cdp.md`](emulador-y-cdp.md).

Qué comprobar según el riesgo del cambio: `AGENTS.md` §3.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| Playwright dice «Executable doesn't exist» | `python -m playwright install chromium`. Si los navegadores están en otra carpeta, define `PLAYWRIGHT_BROWSERS_PATH` |
| Una prueba en navegador no conecta | Libera el puerto 5173 (ver `MULTIPLATAFORMA.md`) |
| Gradle no encuentra Java o falla por una ruta con espacios | Define `JAVA_HOME` con la ruta corta de la tabla |
| `npm run build` falla tras cambiar de rama | `npm ci` |
