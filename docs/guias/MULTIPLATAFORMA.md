# Trabajar en GymLab desde Linux y Windows

Cómo pasar de un equipo a otro sin perder nada. Qué instalar y con qué versión: [`REQUISITOS-SO.md`](REQUISITOS-SO.md). Revisado el 2026-12-29.

## Empezar en un equipo nuevo

```bash
git clone https://github.com/Yvesdefaria/GymLab.git
cd GymLab/gymlab-app
npm ci
npm test
npm run build
```

`git branch -r` lista las ramas subidas. El estado de cada fase está en `PLAN.md`; el de cada tarea, en `odd/tasks/`.

## Cambiar de equipo

1. Antes de irte: deja los cambios en commits y sube la rama con `git push origin <rama>`. **Lo que no se sube solo existe en ese equipo.**
2. En el otro: `git fetch origin` y `git switch <rama>`.
3. No uses `git push --force` salvo para corregir un commit propio y reciente en tu rama.

El merge a `main` publica `app.gymlab.dev`, así que siempre es una decisión explícita. Las reglas de ramas y commits están en `AGENTS.md`.

## Saltos de línea

`.gitattributes` guarda todo con LF. Configura Git una vez por equipo:

| Sistema | Comando |
|---|---|
| Linux | `git config --global core.autocrlf input` |
| Windows | `git config --global core.autocrlf true` |

El aviso «LF will be replaced by CRLF» es normal en Windows.

## Qué no viaja con Git

| Elemento | Qué hacer en el otro equipo |
|---|---|
| `node_modules/`, `dist/` | `npm ci` y `npm run build` |
| Configuración local y claves de firma de Android | Copiarlas por un medio seguro, nunca por el repositorio. Sin las de firma, el APK de release sale sin firmar |
| `gymlab-app/tests/screenshots/`, `gymlab-app/tests/e2e/shots/` | Se generan al correr las pruebas |
| Skills de agentes (`~/.agents/skills`) | Se instalan por equipo |

`gymlab-app/android/` y `gymlab-app/ios/` **sí** están en el repositorio.

## Plataformas

| Plataforma | Estado |
|---|---|
| Web (PWA) | Publicada en `app.gymlab.dev`; se compila en Linux y Windows |
| Android | Se compila en Linux y Windows. Tiene código propio en Kotlin: widget, pasos en vivo, lectura del reloj y pulso |
| iOS | Se publicará más adelante. El proyecto existe, pero no está listo: `ios/App/CapApp-SPM/Package.swift` tiene rutas de Windows y solo 4 plugins, y faltan los permisos de salud. Requiere macOS y Xcode |

La versión visible se cambia en `gymlab-app/package.json`; la web y Android la toman de ahí. iOS no puede leerla: actualiza también `MARKETING_VERSION`. `tests/integracion/appVersion.test.ts` falla si no coincide.

## Diferencias entre sistemas

| Acción | Linux | Windows |
|---|---|---|
| Correr Gradle desde `gymlab-app/android` | `./gradlew` | `gradlew.bat` |
| Ver qué usa el puerto 5173 | `lsof -ti:5173` | `netstat -ano`, buscar `:5173` |
| Cerrar ese proceso | `kill <pid>` | `taskkill /PID <pid> /T /F` |
| Python | `python3` | `python` |

Los comandos `npm` y `git` son iguales en ambos.
