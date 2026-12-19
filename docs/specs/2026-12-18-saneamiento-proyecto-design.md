# Fase 160 — Ordenar y sanear el proyecto (diseño)

Fecha: 2026-12-18 · Estado: **diseño para aprobar** · Fuente de decisiones: `odd/tasks/auditoria-proyecto-2026-12.md` (Log L6–L8) · Evidencia: `docs/auditoria-2026-12/`.

## 1. Intención y por qué

Los `.md` del proyecto son sobre todo **instrucciones para los agentes**: «si estan mal, no hara un buen trabajo». Hoy hay carpetas duplicadas (no se sabe en cuál va algo ni de cuál lee cada herramienta), documentos obsoletos o repetidos (no se sabe cuál es el vigente), archivos de herramientas que no son de la app, tests repartidos y con nombres poco descriptivos. Ordenar permite que los agentes trabajen con instrucciones correctas y que el owner detecte errores rápido; además ahorra megas.

Orden acordado: **primero ordenar**; los errores reales y el desacoplamiento de la auditoría van después («de nada vale optimizar algo que sera eliminado»).

## 2. Objetivos, no-objetivos, anti-objetivos

**Objetivos**
1. Una sola fuente de verdad por tema; `ProyectoGymLab/` = gestión del proyecto, `gymlab-app/` = solo la app.
2. Skills: todas en `~/.agents/skills`, una copia por skill, la versión más nueva.
3. `AGENTS.md` único en la raíz, comprimido (≈180 líneas / ~4k tokens, hoy 379 / ~8k), sin reglas obsoletas del MVP, con las reglas que faltan.
4. Tests en un solo árbol, clasificados por capa y funcionalidad, con nombres descriptivos y cabecera.
5. Documentos finalizados en `docs/archivo/` como historial explícito.

**No-objetivos (van después, Fase 160 frentes A, E, F)**: corregir los 4 errores reales, desacoplar, unificar hojas/modales, i18n sin uso, fechas o kg↔lb, reparar iOS, fuente única de versión.

**Anti-objetivos (sería un fracaso aunque «funcione»)**
- Borrar algo: **nada se elimina**; lo que sale del proyecto va a `C:\Users\Yves De Faria\Desktop\limpiezaproyecto\`.
- Cambiar el comportamiento de la app (build, rutas, datos, widget) o romper Cloudflare/CI.
- Que una skill o regla deje de ser visible para Pi.
- Que `AGENTS.md` crezca o repita lo que ya inyecta Gentle Shell.

## 3. Restricciones (hechos verificados)

- **Único agente: Gentle Shell (Pi)**, con Claude o DeepSeek (proveedor `opencode-go`). El programa OpenCode no se usa. Sin `AGENTS.md` global por ahora; se prevén más proyectos.
- Pi carga skills de `.agents/skills` (proyecto, si es de confianza), `~/.gentle-shell/agent/skills`, **`~/.agents/skills`** y las del paquete gentle-pi; no carga `.opencode/skills`, `~/.config/opencode/skills` ni `~/.claude/skills`.
- Pi lee `AGENTS.md` en la carpeta de inicio y sus padres, **nunca en subcarpetas**. Las sesiones se abren en `ProyectoGymLab/`.
- `gymlab-app/` debe conservar código, `tests/`, configuración (`package.json`, `vite.config.ts`, `tsconfig*`, `wrangler.jsonc`, `capacitor.config`), `android/`, `ios/`, `public/`, `assets/`: Cloudflare compila con *Root directory* `/gymlab-app/`, el CI (`.github/workflows/ci.yml`) corre ahí, y Gradle exige los tests Android en `android/app/src/test`.
- Secretos (`.env`, keystore, `local.properties`) no se leen ni se mueven.

## 4. Decisiones del owner

### 4.1 Estructura objetivo

```
ProyectoGymLab/
  AGENTS.md  PLAN.md  COMPLETED.md  CHANGELOG.md  README.md  LICENSE
  odd/tasks/                 # unificado (raíz + gymlab-app/odd/tasks)
  docs/
    producto.md  arquitectura.md  diseno.md  datos.md
    play/  legal/            # desde gymlab-app/docs y legal/
    specs/                   # specs vigentes (desde docs/superpowers/specs)
    auditoria-2026-12/
    archivo/                 # README + handoffs/, specs/, docs finalizados
  scripts/                   # unificado con gymlab-app/scripts si no los usa npm
  .github/
  gymlab-app/                # solo la app: src, tests, config, android, ios, public, assets
```

- `COMPLETED.md` se queda: es el historial de lo terminado en `PLAN.md`.
- `PLAN.md` queda **solo con tareas**. Sus secciones de referencia: Capas, Arquitectura y Verificación → `AGENTS.md` (comprimidas); Producto → `docs/producto.md`; Design system → `docs/diseno.md` (fusionado con `DESIGN.md`); Modelo Dexie → `docs/datos.md`; Site map y Skills se eliminan de `PLAN.md` (fuentes reales: `src/app/router.tsx` y las skills globales).
- `docs/archivo/README.md` declara que todo lo archivado está finalizado o superado; cada documento archivado lleva al inicio «Archivado el AAAA-MM-DD: finalizado / reemplazado por `<ruta>`». `AGENTS.md` prohíbe tomarlo como fuente vigente.

### 4.2 Fuera del proyecto → `Desktop/limpiezaproyecto`

Se conserva la ruta original (p. ej. `limpiezaproyecto/.opencode/skills/...`) y un `LEEME.md` con origen, motivo y fecha de cada elemento.
- Archivos de OpenCode del repo: `opencode.json`, `opencode.json.bak-*`, `.opencode/`, `.config/opencode/`.
- Restos de herramientas: `.claude/` (raíz y app), `.atl/`, `.superpowers/`, `reports/`, `.gentle-ai-default-agent.json`, `.worktrees/` vacía, `gymlab-app/.tmp/`, `gymlab-app/.tmp-*.log` — **tras comprobar** que Gentle o `scripts/worktree.ps1` no los usan.
- `gymlab-app/.agents/` (skills duplicadas) y `gymlab-app/skills-lock.json`, `skills-lock.json`.
- `public/`: solo lo que **nada referencia** (11 placeholders SVG, 5 SVG de marca, `catalog/exercises-v8.json` y `v9`, `test-animations.html`). Los duplicados referenciados desde catálogos se resuelven en el frente de errores.
- Copias duplicadas de skills en `~/.config/opencode/skills` y `~/.claude/skills`; el resto de esas configuraciones globales no se toca.
- Sondas de test sin asserts (`test_cache.py`, `test_dom.py`, `test_dom2.py`, `test_full.py`, `test_modules.py`, `test_serve.py`, `test_ux.py`).

### 4.3 Skills

Todas en `~/.agents/skills`, incluidas `grilling`, `grill-me` y `mobile-app-ui-design` (hoy solo en el repo: **copiarlas antes de archivar nada**). Con dos versiones, gana la más nueva; la otra va a `limpiezaproyecto`. Consecuencia aceptada: el repo nombra skills que solo existen en la PC del owner.

### 4.4 `AGENTS.md` raíz

Único, comprimido, sin repetir lo que inyecta Gentle Shell (ODD, TDD, commits, Engram, persona). Se quita lo obsoleto (MVP «sin backend», Capacitor «después», `store/` efímero, tabla de rutas, Engram `engram_*`, Gentle v4, contradicción sobre el candidato de review, rutas de skills). Se añade: layout raíz vs app, fuente única por tema, regla de tests (§4.5), regla de `docs/archivo/`, aviso de las 8 listas de tablas Dexie y `metaKeys`, `npm run lint`/`npm test`, que los comandos npm se ejecutan en `gymlab-app/`. Lo largo y ocasional (receta del emulador y CDP, ciclo de worktrees, visual companion en Windows, formato de changelog) pasa a documentos enlazados. `gymlab-app/AGENTS.md` se retira (queda como mucho una línea que apunte a la raíz).

### 4.5 Tests

```
gymlab-app/tests/
  unit/{data,domain,hooks,pantallas}/<funcionalidad>/   # Vitest; pantallas = components + pages
  e2e/<funcionalidad>/                                  # Playwright
  integracion/                                          # si no hay funcionalidad principal
  helpers/                                              # utilidades y fixtures compartidos
gymlab-app/android/app/src/test/...                     # JVM (Gradle), un archivo por clase
```
- Carpetas de funcionalidad en español (`pasos`, `logros`, `rutinas`, `widget`, `copias`…); archivos en inglés con la convención de cada herramienta (`widgetDayChange.test.ts`, `test_steps_manual_entry.py`, `LiveStepsDayChangeTest.kt`). La fase va en la cabecera, no en el nombre.
- Cabecera obligatoria:
  ```
  // Propósito: <qué comportamiento garantiza>
  // Cubre: <fase/spec>  ·  Ejecutar: <solo si no es el comando estándar>
  ```
- La regla vive en la sección «Tests» de `AGENTS.md`.

## 5. Ejecución

Rama nueva desde `feat/logros-repetibles`. Seis pasos; cada uno con su commit, su verificación y **revisión del owner antes del siguiente**:
1. Skills → `~/.agents/skills` (sin duplicados).
2. Restos de herramientas y archivos de OpenCode → `limpiezaproyecto`.
3. Docs a la raíz, `docs/archivo/`, secciones de referencia de `PLAN.md`.
4. Reescritura de `AGENTS.md`.
5. Tests reorganizados con cabeceras.
6. Huérfanos de `public/`.

**Verificación final** (pedido del owner: «al finalizar habra que hacer test para comprobar el comportamiento y su funcionalidad»): suite unit completa, `tsc -b`, lint, `npm run build`, tests JVM de Android y `assembleDebug`, e2e del CI más un conjunto de humo de los flujos principales, comparación de la lista de archivos de `dist/` antes y después (solo deben faltar los huérfanos movidos), y comprobación de que Pi sigue viendo todas las skills y el `AGENTS.md`.

## 6. Lo que queda a criterio del constructor (decisiones del agente)

- Resolver el choque `site-architecture` conservando la 2.1.0; corregir el nombre interno «Agent Development» → `agent-development` al moverla.
- Mapear cada test actual a su capa/funcionalidad y su nombre nuevo; actualizar rutas en configs, scripts y el CI.
- Contenido exacto de `docs/{producto,arquitectura,diseno,datos}.md` y del `LEEME.md` de `limpiezaproyecto`.
- Si `gymlab-app/scripts` y `scripts/` se fusionan o solo se documentan (los que usa `package.json` se quedan en la app).

## 7. Respuestas a la revisión del constructor (decisiones del agente, a revisar por el owner)

1. **Reparto de documentos.** Criterio: un doc **vigente** (describe cómo es o cómo se hace algo hoy) va a `docs/` por tema; un doc **finalizado o superado** (specs y plans ya implementados, auditorías viejas, `docs/mejoras`) va a `docs/archivo/`. Specs/plans con trabajo pendiente en `PLAN.md` quedan en `docs/specs/`. `legal/` → `docs/legal/`, con `legal/TERCEROS.md` de la raíz como fuente única (la copia de la app se archiva); se actualizan las referencias (p. ej. `PLAY-STORE-DATA-SAFETY.md` → `privacidad.html`). `gymlab-app/release/` (material de publicación en Play, no lo usa el build) → `release/` en la raíz, tras comprobar que ningún script lo referencia. `content/training-library/` (librería de contenido offline) se queda en la raíz y se documenta en `docs/producto.md`. `gymlab-app/README.md` se reduce a una línea que apunte al `README.md` de la raíz.
2. **Criterio de la verificación final.** Antes del paso 1 se toma una **línea base** (resultados de cada suite y lista de archivos de `dist/`). Pasa si, al final, los resultados son **los mismos que la línea base** (los fallos preexistentes conocidos, como `test_t2.py` y `test_f127_tour_logros.py` por F158, siguen fallando igual y no cuentan como regresión) y `dist/` solo difiere en los huérfanos movidos. Humo e2e: `test_calculos_migracion_v18.py` (CI), `test_f84b_pasos.py` y los e2e de los flujos principales que hoy pasan (entrenar, rutinas, logros, copias), elegidos al tomar la línea base.
3. **Alcance de skills.** «Todas» incluye `deep-research`, `marketingskills`, `gentleman-skills` y las de `.agents/skills` de la raíz (única copia de `security-audit`). `.agents/` de la raíz pasa a `limpiezaproyecto` una vez copiadas sus skills.
4. **«Versión más nueva».** Se compara la versión declarada en el frontmatter; si no hay, la fecha de modificación; si siguen empatadas y difieren, se conserva la global. **Antes de reemplazar una copia global se guarda en `limpiezaproyecto`**, así todo cambio es reversible.
5. **Documentos largos extraídos de `AGENTS.md`.** Van a `docs/guias/` (vigentes): `emulador-y-cdp.md`, `worktrees.md`, `visual-companion-windows.md`, `changelog.md`. `AGENTS.md` los enlaza en una línea cada uno.
6. **Tests de Android.** Los tests reales reciben cabecera y, si su nombre es de sonda (`F135Probe2Test`, `F135VerifierProbeTest`, `LiveStepsVerifierProbeTest`), un nombre por comportamiento. Las plantillas de Capacitor (`ExampleUnitTest.java`, `ExampleInstrumentedTest.java`) van a `limpiezaproyecto`.
7. **Estado de partida.** Primero se commitea este diseño junto con el bloque de Fase 160 en `PLAN.md` y el Log de la auditoría (hoy sin commitear) en `feat/logros-repetibles`; con el árbol limpio se crea la rama `chore/saneamiento-proyecto`.
