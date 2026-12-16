# AGENTS.md — GymLab App

Instrucciones para agentes de IA que trabajen en este repositorio.

## Proyecto

- **Nombre:** GymLab App
- **Ruta app:** `gymlab-app/` (este directorio)
- **Plan maestro:** leer y actualizar `PLAN.md` al completar fases (marcar checkboxes).
- **Distribución:** Esta app se publicará en **Google Play Store** y **Apple App Store** via Capacitor. Todo el diseño, rendimiento y UX debe pensarse para producción en tiendas de apps.

## Stack (no cambiar sin acuerdo explícito)

| Capa | Tecnología |
|------|------------|
| Build | Vite + React 18 + TypeScript |
| Estilos | Tailwind CSS v4 + CSS variables tema GymLab |
| Rutas | react-router-dom |
| Persistencia | Dexie (IndexedDB), local-first |
| Estado UI sesión | Zustand |
| Gráficos | Recharts |
| Iconos | lucide-react (nunca emoji como icono) |
| PWA | vite-plugin-pwa |
| App nativa (después) | Capacitor → Android |

**No** introducir Next.js, Expo, Redux, ni backend en el MVP salvo petición explícita.

## Arquitectura obligatoria

```
UI (pages/components) → hooks → repositories (interface) → Dexie impl
                      ↘ domain/ (cálculos puros)
```

1. **domain/** — TypeScript puro. Sin React, sin Dexie, sin imports de UI. Aquí van volumen, PRs, rachas y **calculadoras** (`domain/calculators/`).
2. **data/repositories/** — Interfaces + implementación Dexie. La UI no importa `db` directamente.
3. **store/** — Solo estado efímero (sesión de entrenamiento activa).
4. Al añadir Supabase en el futuro: nueva impl del mismo interface; la UI no cambia.

### Naming

- Preferir nombres de dominio: `WorkoutRepository`, `calculateImc`, `activeWorkoutStore`.
- Evitar cajones genéricos `utils.ts` / `helpers.ts` con funciones no relacionadas.
- Archivos y carpetas en camelCase o kebab según convención del scaffold; componentes React en PascalCase.

## Diseño y UX

- **Mobile-first**, UI tipo app (tab bar inferior).
- **Sistema de diseño: `docs/DESIGN.md`** — documento único y verificado (tokens, paletas noche/día,
  tipografía, superficies, componentes, movimiento). No dupliques valores de diseño acá: si cambia un
  token, se actualiza ese archivo.
- Touch targets ≥ 44×44px; gap ≥ 8px; `touch-action: manipulation`.
- Respetar `prefers-reduced-motion`.
- **Scroll sin barra de scroll**: ningún scrollbar visible en ninguna página (ocultar con `scrollbar-width: none`, `-ms-overflow-style: none` y `::-webkit-scrollbar { display: none }`).
- **Scroll por arrastre**: todo lo que haga scroll (listas, carruseles, contenedores) debe poder desplazarse arrastrando con el dedo/ratón (modo «drag-scrolling» en `body`, ya implementado en `src/index.css`).
- Skills: `frontend-design`, `ui-ux-pro-max`, `site-architecture`, `accessibility`.

## Calculadoras

- Lógica en `src/domain/calculators/` (p.ej. `imc.ts`, `tdee.ts`).
- UI en `src/components/calculators/` + rutas bajo `/calculadoras`.
- Siempre mostrar disclaimer: informativo, no consejo médico.
- Nuevas calculadoras = domain + componente + entrada en hub; no acoplar al resto del app.

## Comandos

```bash
npm run dev          # desarrollo
npm run build        # producción
npm run preview      # preview build
npx tsc -b           # typecheck REAL (project references)
```

### Playwright

- **Tests e2e (canal oficial del repo)**: se ejecutan con la **biblioteca de Python** de Playwright (`pip install playwright`, ya instalada, v1.62.0). Patrón: `python tests/e2e/scripts/with_server.py tests/e2e/test_<fase>.py` (arranca el dev server de Vite, corre el test y lo apaga). Los navegadores se instalan con `python -m playwright install`.
- **Puerto del e2e**: se elige con `--port` (`python tests/e2e/scripts/with_server.py tests/e2e/test_<fase>.py --port 5220`; default 5173). El script **ignora** la env `E2E_PORT` del caller y la exporta él mismo al test (comprobado 2026-10-12, lote 19).
- **CLI de Node `@playwright/cli`** (binario `playwright-cli`, instalado globalmente v0.1.18) está disponible si se necesita, pero **NO** es parte del workflow de tests; no usarlo para correr `tests/e2e/*.py` (esos requieren la librería Python). Su versión de `playwright-core` (alpha) puede diferir de la de Python.

Tras cambios de UI/lógica relevantes: typecheck + build. No commitear secretos.

## Convenciones de código

- Early returns; funciones cortas; componentes < ~80 líneas cuando sea posible; archivos < ~200 líneas.
- Arrow functions preferidas.
- Sin comentarios innecesarios, pero **comentar brevemente el código generado**: un comentario corto (línea o bloque pequeño) explicando el «por qué» en lógica no obvia, fórmulas, negocios complejos o decisiones con contexto. Evitar comentarios que solo repitan el código.
- Español en copy de UI; inglés OK en código/identificadores si ya está en inglés el scaffold.
- Textos de UI en i18n es/en (claves tipadas con `EsSchema`); el default del producto es inglés.

## Defaults de producto

- Un cambio de default (idioma, unidades, formato, etc.) aplica **solo a instalaciones nuevas o preferencias sin persistir**. Nunca pisa una preferencia que el usuario ya configuró en Ajustes/onboarding.
- Si el cambio tiene que alcanzar a usuarios existentes, requiere **pedido explícito del usuario** y se trata como migración de datos (con su propio candidato y verificación).

## Rutas principales

| Ruta | Página |
|------|--------|
| `/` | Entrenar |
| `/entrenamiento/:id` | Sesión activa |
| `/rutinas`, `/rutinas/:slug` | Catálogo / detalle |
| `/papers`, `/papers/:slug` | Papers |
| `/perfil` | Perfil |
| `/calculadoras`, `/calculadoras/imc`, `/calculadoras/calorias` | Calculadoras |
| `/ejercicios/:slug` | Ficha ejercicio |
| `/mas` | Hub Más (perfil, calculadoras…) si se usa tab “Más” |

## Qué no hacer

- No meter auth/backend en MVP sin pedirlo.
- No mezclar lógica de negocio en componentes de presentación.
- No usar emojis como iconos de UI.
- No inventar DOIs/papers falsos: fuentes reales o placeholders claramente marcados.
- No crear PLAN.md duplicados; actualizar el existente.

## Verificación obligatoria antes de commitear

Antes de commitear cualquier tarea, ejecutar verificación completa:
1. **`npm run build`** — build limpio. **Este es el typecheck real**: corre `tsc -b`, que sí evalúa `tsconfig.app.json` y `tsconfig.node.json` vía project references.
   > ⚠️ **NO uses `npx tsc --noEmit` como evidencia de typecheck.** El `tsconfig.json` raíz es `"files": []` + `references` sin `include`, así que ese comando **no chequea ningún archivo**: devuelve exit 0 con salida vacía y da un falso verde. Un error de tipos real pasa desapercibido (comprobado el 2026-09-17: el build falló con 6 `TS2345` mientras `--noEmit` decía OK).
2. **`npm test`** — suite verde.
3. **Perspectivas de test**: analizar el código desde múltiples ángulos:
   - ¿Qué pasa si no hay datos? (estados vacíos)
   - ¿Qué pasa si hay datos parciales?
   - ¿Qué pasa con fechas límite?
   - ¿Los textos i18n están en ambos idiomas?
   - ¿Las animaciones respetan `prefers-reduced-motion`?
4. Si es necesario usar una skill o MCP para validación, hacerlo.
5. **Commit sin push** — el usuario revisa y hace push manualmente.
6. **Prueba en el EMULADOR — OBLIGATORIA para cambios nativos o de rutas.** El e2e en dev server **NO prueba la app nativa**. Caso real: un `base: './'` en `vite.config.ts` dejó **17 rutas en PANTALLA NEGRA** en el emulador mientras toda la suite daba verde — porque las pruebas usaban rutas de **un solo segmento**, que son justo las que no rompen.
   - Tocás algo nativo (manifest, `strings.xml`, plugins de Capacitor, permisos, notificaciones) → **probarlo en el emulador**.
   - Tocás `vite.config.ts`, el router o las rutas → **probar en el emulador incluyendo SIEMPRE al menos una ruta MULTI-SEGMENTO** (`/entrenamiento/active`, `/calculadoras/imc`, `/rutinas/nueva`). Son las que rompen.
   - **Entorno de este equipo (comprobado 2026-09-27)**: SDK en `C:\Users\Yves De Faria\AppData\Local\Android\Sdk` (`platform-tools\adb.exe` + `emulator\emulator.exe`); **`adb` NO está en el PATH** → definir `$adb` (paso 0 de la receta). AVDs disponibles: **Pixel_10** y **Small_Phone**; se arranca con `& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_10`. El device en curso se ve con `& $adb devices -l` (hoy: `emulator-5554`, API 37). App: `com.gymlab.app`.
   - Receta (el orden importa):
     ```powershell
     # 0) adb no está en el PATH: definir la ruta completa
     $adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
     # 1) copiar el build a android/ — DESDE gymlab-app, NO desde android/
     npm run android:sync
     # 2) compilar el APK (gradle necesita JAVA_HOME al JBR de Android Studio;
     #    el `java` del PATH suele ser JDK 23 y NO sirve para el toolchain de Gradle)
     $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
     .\android\gradlew.bat -p .\android assembleDebug
     # 3) instalar y arrancar
     & $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
     & $adb shell am force-stop com.gymlab.app
     & $adb shell am start -n com.gymlab.app/.MainActivity
     # 4) inspeccionar el WebView por CDP desde un script de Playwright
     & $adb forward tcp:9222 localabstract:webview_devtools_remote_$(& $adb shell pidof com.gymlab.app)
     ```
     Con CDP (`playwright.chromium.connect_over_cdp("http://localhost:9222")`) se navega y se lee el DOM real.
   - **Criterio de aceptación**: `document.getElementById('root').children.length > 0`, body con texto, y **0 `pageerror`**. Si `root children === 0` es pantalla negra: la app no montó, aunque el e2e web diga verde.
   - `npm run android:sync` **solo copia los assets** — no recompila ni reinstala. Para probar en un teléfono físico hace falta `npm run android:open` → Run ▶.
   - **Simular la app «cerrada» en pruebas de alarmas/notificaciones**: `adb shell input keyevent KEYCODE_HOME` + `adb shell am kill com.gymlab.app` (el proceso queda muerto y **las alarmas del SO siguen vivas**). **`am force-stop` CANCELA las alarmas pendientes** — sirve para reiniciar la app, no para simular el cierre (comprobado en F111, 2026-09-27).

## Skills del repo

### Skills de diseño/UX (`.opencode/skills/`)
Usar según tarea de UI/UX:
- **`frontend-design`** — crear componentes, páginas, interfaces web de producción.
- **`ui-ux-pro-max`** — diseñar UI con paletas, tipografía, animaciones, stacks específicos.
- **`site-architecture`** — planificar estructura de sitio, navegación, hierarchy.
- **`accessibility`** — auditoría WCAG 2.2, screen reader, keyboard nav.
- **`seo`** — optimización meta tags, structured data, sitemap.
- **`webapp-testing`** — testing con Playwright, screenshots, browser logs.

### Skills de workflow (`.agents/skills/` — superpowers; `grilling` en `.opencode/skills/`)

**OBLIGATORIO** usar estas skills en los casos indicados:

| Skill | Cuándo usarla |
|-------|---------------|
| **`brainstorming`** | **SIEMPRE** antes de implementar cualquier feature nueva, componente, funcionalidad o cambio de comportamiento. Flujo: explorar → clarificar → proponer enfoques → diseño → aprobación → spec → commit. No escribir código sin aprobación. |
| **`grilling`** (disparador **`grill-me`**, en `.opencode/skills/`) | Cuando el usuario quiera **estresar un diseño, decisión o idea** («grill me», «grilléame», «interrogame»). **User-invoked**: los agentes pueden **sugerirlo**, nunca dispararlo solos. Checkpoints sugeridos: (1) **cierre de diseño** — tras el `brainstorming` y **antes de congelar la spec/plan** (no se escribe spec con ramas abiertas); (2) **arranque de fase del PLAN.md** con alcance abierto; (3) **decisiones puntuales grandes** (contrato de datos, refactor, producto). Entrevista por rondas del árbol de diseño: hechos por subagentes, decisiones del usuario; termina con el frente vacío + confirmación. |
| **`writing-plans`** | Cuando se necesita un plan de implementación detallado para una tarea multi-paso o feature compleja. |
| **`executing-plans`** | **SIEMPRE** Cuando se tiene un plan escrito (de PLAN.md o de writing-plans) y se va a ejecutar en una sesión con review checkpoints. |
| **`test-driven-development`** | **SIEMPRE** antes de escribir implementación de una feature o bugfix. Escribir tests primero, luego implementar. |
| **`systematic-debugging`** | Cuando se encuentra un bug, test failure o comportamiento inesperado. Diagnosticar antes de proponer fixes. |
| **`verification-before-completion`** | **SIEMPRE** antes de claim que el trabajo está completo, fixed o passing. Verificar con comandos reales antes de asserts. |
| **`requesting-code-review`** | **SIEMPRE** Al completar features, implementar cambios mayores, o antes de merge. Verificar que cumple requisitos. |
| **`receiving-code-review`** | **SIEMPRE** Al recibir feedback de code review. Verificar técnicamente antes de implementar sugerencias. |
| **`finishing-a-development-branch`** | Cuando la implementación está completa, tests pasan, y se necesita decidir cómo integrar el trabajo. |
| **`subagent-driven-development`** | Para ejecutar tareas independientes en paralelo usando subagentes. |
| **`dispatching-parallel-agents`** | Cuando hay 2+ tareas independientes que pueden ejecutarse sin dependencias compartidas. |
| **`using-git-worktrees`** | Cuando se necesita aislamiento de workspace para feature work o antes de ejecutar planes. |
| **`writing-skills`** | Al crear o editar skills nuevas para el repo. |
| **`using-workflow`** | Al crear algo nuevo o iniciar una tarea/feature/componente/modulo/app: orquesta todo el proceso (diseño → plan → TDD → ejecución → review → finish) seleccionando automáticamente la skill de cada momento y las situacionales que hagan falta. |
| **`using-superpowers`** | Al iniciar sesión — establece cómo encontrar y usar skills. Requerido antes de cualquier respuesta. |

### Regla de uso obligatorio

1. **`brainstorming`** → antes de CUALQUIER implementación nueva.
2. **`using-workflow`** → al crear algo nuevo o iniciar cualquier tarea/feature (orquesta el flujo completo; si aplica, sustituye como punto de partida).
3. **`test-driven-development`** → antes de escribir código de features/bugfixes.
4. **`verification-before-completion`** → antes de claim "hecho/completo".
5. **`systematic-debugging`** → antes de fixear bugs sin diagnosticar.
6. **`using-superpowers`** → al inicio de cada sesión.

## Planear antes de implementar (obligatorio)

Usar la skill **`brainstorming`** (ver tabla de skills arriba). Flujo: explorar contexto → preguntar clarificaciones una a una → proponer 2-3 enfoques → presentar diseño → **aprobación del usuario** → *(a pedido del usuario)* **`grilling`** («grill me») para estresar el diseño antes de congelarlo → escribir spec en `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` → commit → transición a plan de implementación. No escribir código hasta que el diseño esté aprobado.

### Preguntas visuales: mockups en el navegador (preferencia del usuario)

Para decisiones **visuales** (direcciones de UI, layout, look & feel, comparar variantes) el usuario prefiere **ver mockups en el navegador** antes que leer descripciones en texto — así lo pidió el 2026-09-26 («esta forma me ha gustado más»). Se usa el **compañero visual del `brainstorming`** (guía completa: `~/.agents/skills/brainstorming/visual-companion.md`).

- **Cuándo**: solo cuando la pregunta es genuinamente visual («¿cuál de estas direcciones?»). Lo conceptual sigue en el chat, y el compañero se **ofrece como mensaje propio** antes de usarlo (opt-in por sesión).
- **Cómo funciona**: un server Node local sirve el HTML más nuevo de un directorio `content/`; el usuario lo ve en una pestaña, **cliquea opciones** y los clicks quedan en `state/events` (JSONL) para leer al turno siguiente. Al volver al chat, publicar una pantalla `waiting*.html` para no dejar contenido viejo colgado.
- **Arranque en Windows/OpenCode** (el `start-server.sh` no corre tal cual desde PowerShell): `Start-Process node server.cjs` con `-WindowStyle Hidden`, WorkingDirectory en `~/.agents/skills/brainstorming/scripts`, y env vars `BRAINSTORM_DIR=<dir con content/ y state/>`, `BRAINSTORM_HOST=127.0.0.1`, `BRAINSTORM_OPEN=1` (abre la pestaña en la primera pantalla) y **sin** `BRAINSTORM_OWNER_PID` (para que el watchdog no lo mate). La URL sale de `state/server-info` e **incluye `?key=` — pasarla completa**.
- **Higiene**: cada pantalla va en un archivo nuevo (nunca reusar nombre), 2-4 opciones por pantalla, y el server se apaga al cerrar la fase (`stop-server.sh <session-dir>` o matando el proceso).

## Commits (obligatorio)

- **Un commit por tarea/modificación completada.** No acumular cambios sin commitear.
- **Un commit por cada bloque o tarea**, con un **título descriptivo breve** que resuma qué hace el cambio y su motivo (p. ej. `feat: tab de estadísticas con gráficos de rendimiento`, `fix: resttimer no terminaba el descanso solo`). Evitar títulos genéricos (`update`, `cambios`, `wip`).
- **Cambios de la misma tarea** → un único commit (aunque toquen varios archivos).
- **Cambios de tareas distintas** → commits separados, nunca mezclarlos.
- Mensajes siguiendo el estilo del repo: prefijo convencional (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`) + descripción breve y concreta.
- Al terminar una tarea: revisar `git status`/`git diff`, stagear **solo** lo de esa tarea y commitear antes de pasar a la siguiente.
- No commitear secretos ni artefactos de build (`dist/`, `.env*`).
- Si un commit falla o un hook lo rechaza: corregir y hacer un commit nuevo; no hacer `amend`/force-push sin pedirlo.

## Changelog (obligatorio)

- Mantener **`CHANGELOG.md`** al día (formato Keep a Changelog).
- Tras **cada cambio relevante** (feature, fix, refactor visible, dependencia, fase del plan):
  1. Añadir entradas bajo `[Unreleased]` en la sección correcta: `Added` / `Changed` / `Fixed` / `Removed`.
  2. Ser concreto (qué archivo/área y para qué), en español o inglés consistente con el archivo.
- No dejar el changelog desactualizado al cerrar una tarea o fase.
- Al preparar un release: mover `[Unreleased]` a `## [x.y.z] - YYYY-MM-DD` y dejar `[Unreleased]` vacío.
- El changelog es la fuente de verdad de “qué se ha hecho”; el usuario y otros agentes lo leen primero.

## Al terminar una fase

1. Marcar checkboxes en `PLAN.md`.
2. **Actualizar `CHANGELOG.md`** con lo entregado en esa fase.
3. Dejar el proyecto compilando (`npm run build`).
4. Resumir al usuario qué quedó hecho y el siguiente paso del plan.
5. Si la fase corrió en worktree aislado: completar el cierre — rebase + merge en el principal y `.\scripts\worktree.ps1 close <fase>` (ciclo completo en «Sesiones paralelas»).

## Memoria de proyecto (Engram)

Engram (MCP) persiste el contexto del proyecto entre sesiones. **Uso obligatorio** en este repo:

1. **Inicio de sesión / tras compactación**: consultar `engram_briefing` (o `engram_recall`/`engram_surface` si hace falta) para recuperar hitos activos, pendientes y convenciones antes de trabajar.
2. **Al cerrar cada tarea o fase (landmark)**: `engram_remember` con tipo `episodic`/`semantic` — qué se entregó, commits (hash + mensaje), verificación (tsc/build/lint/tests/smoke) y próximos pasos.
3. **Al aprender cómo se trabaja en el proyecto** (convenciones de flujo, patrones, correcciones del usuario): `engram_remember` tipo `procedural` (p. ej. "commit sin push", "revisión de código vía subagente `general`", "smoke Playwright con `Start-Job`", "stage de archivos exactos, no el árbol sucio").
4. **Final de sesión**: `engram_checkpoint` con resumen del estado actual, decisiones y compromisos pendientes.
5. **Higiene**: borrar memorias de prueba/obsoletas con `engram_forget` cuando proceda; no duplicar hitos ya persistidos.

Regla práctica: si un dato serviría para la *próxima* sesión (estado, hitos, convenciones), persistirlo en el momento, no al final.

## Ponytail, ODD y RDD — quién decide qué (Fase 145)

Ponytail (`@dietrichgebert/ponytail`, instalado global en opencode) convive con el flujo del proyecto. Cuando sus reglas parezcan chocar, manda esta tabla:

| Qué | Lo gobierna | Regla |
|---|---|---|
| **Cómo se escribe** el cambio | ponytail | La escalera del mínimo cambio necesario: leer lo que toca el cambio, arreglar la causa raíz, no agregar lo que nadie pidió. |
| **Qué entra** en el cambio | ODD | Los `S#` del documento de la tarea se cumplen todos: ponytail nunca recorta un requisito pedido (su propia regla: *«Never cut … anything the user asked for»*). |
| **Tests** | ODD | Test-first con RED observado y **un test por regla pedida**, más uno por cada comportamiento existente que el cambio toca. El «test chico» de ponytail es un mínimo, no un tope. |
| **Aprobación** | RDD (`gentle-ai review`) | `/ponytail-review` y `/ponytail-audit` son **consejo**: sus hallazgos se tratan como cualquier comentario y **nunca** reemplazan el review nativo, su linaje ni su consentimiento. |

Si ponytail propone omitir un `S#`, saltear el RED o dar por aprobado un cambio por su propio review, gana ODD/RDD y se anota en el Log de la tarea.

## Gentle AI (obligatorio)

Esta máquina tiene **Gentle AI** (`gentle-ai`, v4.0.0) y **el switch de review está ENCENDIDO por scope global**. Eso convierte el review en parte del flujo de trabajo, no en un extra opcional.

### Review por candidato (receipt-driven development)

- **El switch es del usuario, no del agente.** Se lee —nunca se muta— con `gentle-ai review mode status`. **No prenderlo ni apagarlo sin pedido explícito.** `disable` es una decisión deliberada del usuario, no una salida para el agente cuando el review incomoda.
- **Cada cambio de código es un candidato**, y **el candidato es el diff del WORKSPACE, no el commit**. Consecuencia operativa que importa: **hay que correr el ciclo ANTES de commitear.** Si commiteás primero, el review ya no tiene nada que mirar (devuelve `paths: []`) y el cambio quedó sin revisar.
- Orden correcto de cada tarea: **implementar → normalizar → verificar (tests/build) → ciclo de review → commit.**
- Entrada del ciclo (read-only):
  ```powershell
  gentle-ai review status --cwd . --contract gentle-ai.review-integration/v2 --agent opencode --next-transition
  ```
- Se rutea **solo** desde el `next_transition` que devuelve. **Nunca** inferir un comando desde la prosa ni desde el transcript.
- El review es **informativo**: **no autoriza** push, PR ni release. La entrega la sigue decidiendo la convención del repo (commit sin push, el usuario pushea a mano).
- Excepción: un edit de documentación **puramente pasivo** se saltea (un readback estructural alcanza). Todo lo que toque código pasa por el ciclo.
- **Si el review falla con `opencode_task_output_empty`** (el reviewer "completa" vacío y el slot se reofrece): es el **cap de salida de 32.000 tokens de OpenCode**, no el gateway. Fix: env var `OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=200000` (aplicada con `setx` el 2026-09-28; activa al reiniciar la app). **Sin reiniciar**: completar el review desde el CLI — receta validada, prompt y detalles en `C:\Users\Yves De Faria\.gentle-ai\opencode-output-cap-fix.md` (y `prompt-saltar-bloqueo-review.md`).

### ODD (Organic Driven Development)

Desde gentle-ai **v4.0.0**, SDD y OpenSpec se **retiraron**: ODD es el único flujo de desarrollo y los comandos `/sdd-*` / `gentle-ai sdd-*` ya no existen (los agentes `sdd-*` no se usan). ODD corre por defecto en cada pedido:

1. **Autorizar** — explorar, explicar, revisar o proponer es read-only; solo un pedido explícito habilita cambios.
2. **Explorar** el código existente proporcionalmente al pedido y **resolver la incertidumbre** con research opcional (una sola pregunta al usuario si hay una decisión de producto real).
3. **Clasificar** — trabajo sustancial = 2+ pasos de implementación o progreso que valga recuperar entre sesiones.
4. **Registrar antes de escribir** — para lo sustancial: un doc por feature en `odd/tasks/<nombre>.md` + espejo en Engram bajo `odd/<nombre>/tasks`.
5. **Implementar tarea por tarea** con la ruta mínima (directo o delegado), TDD según el modo configurado y checks proporcionales; cada tarea cierra con un commit work-unit (Conventional Commit) cuyo hash se registra en el doc.
6. **Cerrar** reportando el resultado verificado + todo check fallido/pendiente + el próximo paso.

- ~400 líneas cambiadas por tarea es solo una **heurística de planificación**, no un cap ni un disparador de divisiones.
- El candidato de review es el **commit work-unit** o el diff del workspace sin commitear — nunca el checkbox ni la rama acumulada. Con RDD encendido, cada commit se evalúa con `gentle-ai review assess --cwd <repo> --agent opencode --base-ref <último límite revisado> --committed-only --json` y se sigue su `review_due`.
- Referencia: sección ODD de `docs/usage.md` del repo `Gentleman-Programming/gentle-ai` (v4).

### Delegación

- Lectura y mapeo → agente **`explore`**. Escritura y comandos → agente **`general`**.
- **Un solo escritor.** No correr escritores en paralelo sin worktrees aislados y aprobación explícita del usuario.
- **Lo que SÍ se paraleliza bien**: análisis read-only sobre archivos que no se solapan (varios `explore` en paralelo). Fue el caso del análisis de `banco` sobre los 11 archivos de `exercisesExtra/`.
- Los subagentes arrancan **sin contexto**: pasarles el alcance exacto, las rutas de las skills que deben leer, y qué tienen que devolver. No asumir que heredan esta conversación ni acceso a MCP.
- **No leer imágenes en lote**: el provider corta en **30 imágenes por request** (`Too many images in request`). Para analizar ejercicios alcanza el texto de `instructions`.

### Skills

- El registro se refresca con `gentle-ai skill-registry refresh` (cache-hit fast path) sobre `.atl/skill-registry.md`.

## Sesiones paralelas — worktree aislado solo a pedido

**Por defecto se trabaja en el directorio normal del proyecto** (`gymlab-app`), sin worktree. El aislamiento con worktree se activa **solo cuando el usuario lo pide explícitamente** (p. ej. «multisesión», «sesiones en paralelo», «trabajá aislado»); en ese caso, esa fase o tarea va aislada **desde el minuto cero**.

Cuando hay varias sesiones activas, comparten el mismo worktree; sin aislamiento eso ya rompió cosas **reales** — no es teórico.

### Qué se rompe sin aislamiento

1. **El índice es compartido.** Si una sesión stagea sus archivos y otra corre un `git commit` sin rutas, **se barre lo stageado ajeno dentro de su commit**. Caso real (2026-09-17): el WP0b de F66/F67 (12 archivos, 415 líneas) terminó dentro de `430bcb4`, un commit cuyo mensaje dice «docs: spec de F69». El contenido quedó bien; la historia quedó **mal etiquetada**.
2. **El HEAD es compartido.** Un commit ajeno mueve el `base_tree` bajo tus pies e invalida cualquier candidato de review ya congelado.
3. **El candidato del review es el diff del WORKSPACE.** Con archivos ajenos sin commitear, el review evalúa una mezcla que nunca existió como unidad → **falsos positivos**. Caso real: un reviewer marcó como grave que el catálogo v2 no normalizara `equipment`, cuando la migración ya estaba commiteada **fuera de su ventana de evidencia**.

### La regla

- **Default: directorio normal del proyecto.** Una fase o tarea —simple o compleja— se trabaja en `gymlab-app`, sin worktree.
- **Worktree aislado: solo a pedido explícito** de multisesión (p. ej. «multisesión», «sesiones en paralelo», «trabajá aislado») **→ desde el minuto cero.**
- **Primero mirar qué hay abierto**: `git worktree list` muestra los worktrees vivos, incluidos los que quedaron sin cerrar de fases anteriores. No sumar aislamiento nuevo sin mirar.
- **Ubicación: dentro del proyecto, en su propio directorio** — `.worktrees\<fase>` en la raíz del repo (`ProyectoGymLab`). **Nunca afuera del proyecto** (en el Desktop quedaban fuera del repo y fáciles de perder de vista). `.worktrees/` está en `.gitignore` y no se versiona.

El ciclo es un script del repo: **`scripts\worktree.ps1`**.

```powershell
# Desde la RAÍZ del repo (ProyectoGymLab):
.\scripts\worktree.ps1 open  <fase>   # crea .worktrees\<fase> + rama + junction; valida el ignore
.\scripts\worktree.ps1 close <fase>   # audita y limpia; si quedó algo importante, frena y lo muestra
```

Cada sesión corre su dev server, su review y su commit contra su propio `--cwd` (`.worktrees\<fase>\gymlab-app`).

**Es desde el minuto cero, no después:** migrar una sesión ya sucia obliga a commitear o stashear primero, y con escritores activos el `stash` es otra carrera.

Mientras se trabaje en el directorio compartido (el default), aplican las reglas de «Mientras no haya aislamiento».

### Mientras no haya aislamiento (sesiones ya corriendo)

- **Nunca** `git add -A`, `git add .`, ni `git stash`.
- Stagear **solo rutas exactas y nombradas**.
- **Commitear inmediatamente** después de stagear, sin dejar nada en el índice: el índice compartido es una ventana de exposición.
- Verificar con `git diff --cached --name-only` antes de cada commit que no haya archivos ajenos.

### Contratos de datos: un solo candidato

Un cambio que altera la **forma de un dato** (p. ej. `equipment` de string a array) y la migración de sus **consumidores** van **en el mismo candidato de review**. Partirlos hace que el reviewer vea media verdad y produzca hallazgos falsos. Caso real: `c58478a` (tipo + consumidores) quedó fuera del candidato de `404c9f4` (publicación), y el reviewer infirió un riesgo de consumidores **ya resuelto**.

### Ciclo de vida del worktree: abrir, trabajar, **mergear**, limpiar

Un worktree sin cierre es basura acumulada. El ciclo completo es este:

```powershell
# --- ABRIR (desde la RAÍZ del repo) ---
.\scripts\worktree.ps1 open <fase>
#   crea .worktrees\<fase> + la rama <fase> + junction de node_modules al de la principal,
#   valida que .worktrees/ esté ignorado y muestra los worktrees ya vivos.

# --- TRABAJAR: TODO corre con cwd en el worktree, nunca en el principal ---
#   dev server, tests, build, review y commits salen de .worktrees\<fase>\gymlab-app
#   El review se congela con --cwd apuntando al worktree.

# --- CERRAR (el orden importa) ---
# 1) En el worktree de la fase: ponerse al día con main ANTES de mergear
git -C .worktrees\<fase> rebase main
# 2) Desde el repo PRINCIPAL, con las demás sesiones IDLE:
git merge --ff-only <fase>
# 3) Audit + limpieza (si el audit no da vacío, FRENA sin borrar nada):
.\scripts\worktree.ps1 close <fase>
#   vacío → quita la junction, worktree remove, branch -d y prune
#   con algo importante → no borra NADA: avisar al usuario y documentar
```

**Ojo con el `node_modules` del worktree:** `git worktree remove` a mano **borra a través de la junction** y se lleva puesto el contenido real del otro lado (comprobado el 2026-09-27 con git 2.47). El script la quita primero con `rmdir` —que solo borra el link— y recién ahí remueve. No cierres a mano: usá `close`.

**Ojo con `cap sync` adentro del worktree:** `npm run android:sync` (y `npx cap sync android`) reescribe `android/capacitor.settings.gradle` —y a veces `android/app/capacitor.build.gradle`— con rutas hacia el `node_modules` REAL (el de la copia principal), porque resuelve la junction por su ruta real. Es ruido local de build: **no se commitea** — revertir esos archivos con `git checkout --` antes de commitear (comprobado en F111, 2026-09-27).

**El cierre se audita antes de borrar.** `close` corre los dos chequeos: `status --porcelain -uall` (¿quedó algo sin commitear?) y `git log main..<fase>` (¿hay commits sin mergear?). Audit vacío = no hay nada importante → el worktree se elimina (junction + worktree + rama + prune). Audit con contenido — archivos sin commitear, untracked que existen solo ahí (planes, notas, backups) o commits que no llegaron a `main` (p. ej. si el paso 2 falló) — = hay algo importante y **no se borra nada**: el script frena y lo muestra. **Avisar al usuario** qué quedó y por qué, **documentarlo** en el doc de la fase (`docs/superpowers/plans/…`) y en Engram, y dejar el worktree y la rama en pie hasta resolverlo. Los ignorados (`node_modules`, `dist/`, `.tmp/`) no cuentan: no bloquean el cierre.

**Rebase + `--ff-only` en vez de `--no-ff`:** el historial de este repo es lineal, con un commit convencional por tarea. `--no-ff` metería el primer merge commit del repo y rompería esa lectura. El rebase va en la rama de la fase, que no está pusheada, así que no reescribe nada publicado.

**El merge toca `main`, y `main` es compartido.** Antes del paso 2 las otras sesiones tienen que estar **idle**: sin escritores activos y **sin nada stageado**. Si alguna dejó el índice sucio, `git merge` choca o —peor— se lleva puesto lo suyo. Es el mismo riesgo del índice compartido, ahora en el cierre.

**Si el merge falla o hay dudas:** no forzar, no usar `git merge -X` ni `--abort` a ciegas. El worktree de la fase conserva los commits intactos; se resuelve cuando las otras sesiones estén quietas.

**Nunca** `git worktree remove --force` con trabajo sin commitear adentro: eso sí borra de verdad.
