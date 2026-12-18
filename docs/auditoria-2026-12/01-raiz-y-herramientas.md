# 01 — Raíz del repo y herramientas (auditoría 2026-12-18)

Alcance: raíz de `ProyectoGymLab`, `.opencode`, `.agents`, `.claude`, `.config`, `.superpowers`, `opencode.json*`, `skills-lock.json`, `reports`, `scripts`, `legal`, `content`, `odd`, `.github`, `.vscode`, `.worktrees`, y carpetas de tooling de `gymlab-app` (`.agents`, `.claude`, `.atl`, `.superpowers`, `skills-lock.json`, `AGENTS.md`). Excluye `node_modules` (salvo listar su presencia) y el resto de `gymlab-app/` (cubierto por T3–T6). Cubre **S2, S3, S5, S8, S9**. Rama `feat/logros-repetibles`, commit `49338631`; 4.707 archivos versionados. Auditoría de solo lectura: no se modificó ni movió nada, ni se leyeron contenidos de secretos.

## 1. Inventario (S2, S8)

### 1.1 Raíz del repo

| Ruta | Qué es / quién lo usa | Git | Tamaño |
|---|---|---|---|
| `.agents/` | Caché local de `npx skills` (10 skills de superpowers/security-audit). No lo usa build/CI; `.atl/skill-registry.md` lo escanea. | Ignorado (`/.agents/`) | 69 archivos, 856 K |
| `.atl/` | `skill-registry.md` + `.skill-registry.cache.json`, generados por Gentle Shell. Solo tooling de agentes. | Ignorado | 2 archivos, 29 K |
| `.claude/` | 9 symlinks absolutos a `.agents/skills/*`; sin contenido propio. Tooling Claude local. | Sin versionar (no ignorado) | 9 symlinks |
| `.config/` | Solo `.config/opencode/` (ver 1.2). Copia local parcial de la config global de OpenCode; ningún script del repo la referencia. | Sin versionar (salvo `opencode.json` interno, ignorado) | 68 archivos, 719 K |
| `.gentle-ai-default-agent.json` | Marcador de Gentle AI (`state: managed`, 119 B). Duplicado en `.config/opencode/`. | Sin versionar (no ignorado) | 119 B |
| `.gitattributes` | Normalización CRLF/LF y binarios. | Versionado | 816 B |
| `.github/` | `workflows/ci.yml`: lint, tests, build y e2e de migración, solo con `gymlab-app/**`. No toca skills ni raíz. | Versionado | 1 archivo, 2.254 B |
| `.gitignore` | Reglas de ignorado de la raíz. | Versionado | 1.782 B |
| `.opencode/` | Tooling OpenCode: 936 archivos de skills + agente `code-reviewer`; `node_modules` 61 M ignorado. Ver 1.2. | Mixto: 937 versionados | ~73 M (13 M skills + 61 M deps) |
| `.superpowers/` | Mockups y workspaces SDD locales: `brainstorm/` (18 sesiones, 8,9 M) y `sdd/` (3 workspaces, 24 M; 62 png, 13 jpg, 24 diff, json). Referenciados en docs/handoffs como evidencia histórica. | Ignorado | 268 archivos, 33 M |
| `.vscode/` | `settings.json` (70 B) con flag de build Java; no esencial. | Ignorado (`.vscode/*`) | 1 archivo, 70 B |
| `.worktrees/` | Vacío; lo usa `scripts/worktree.ps1`. | Ignorado | 4 K |
| `LICENSE` | Licencia propietaria All Rights Reserved. | Versionado | 1.390 B |
| `README.md` | Descripción del monorepo y licencia; duplica el bloque de licencia de `gymlab-app/README.md`. | Versionado | 556 B |
| `content/` | `content/training-library/` (9 md): fuente de contenido offline citada por `gymlab-app/PLAN.md` y `docs/PRODUCT.md`. Debe quedarse. | Versionado | 9 archivos, 160 K |
| `legal/` | `TERCEROS.md` (1.981 B) y `privacidad.html` (12.188 B). `docs/PLAY-STORE-DATA-SAFETY.md` referencia `legal/privacidad.html` en la raíz; el CHANGELOG lo marca como copia estática atrasada frente a la web publicada. | Versionado | 2 archivos, 16 K |
| `node_modules/` | Solo `.vite/` (caché local); dependencias reales viven en `gymlab-app/`. | Ignorado | 1 K |
| `odd/` | `odd/tasks/`: 61 documentos de tareas/decisiones ODD versionados + el spec de esta auditoría sin versionar. No hay subcarpetas de proyecto. | Mixto (61 versionados, 1 sin versionar) | 62 archivos, 796 K |
| `opencode.json` | Config del proyecto OpenCode activa: 14 agentes (default `gentle-orchestrator`), 5 MCP (`codebase-memory-mcp`, `context7`, `engram`, `higgsfield` con `environment`, `semgrep`), provider `ollama`, `share: disabled`. | Ignorado (regla de "Env / secrets") | 135.968 B |
| `opencode.json.bak-pre-fix-20261013` | Backup obsoleto (oct-13); difiere del actual en `agent` y `mcp`. | Sin versionar (no ignorado) | 127.715 B |
| `reports/` | 4 informes md históricos (auditoría, Cloudflare, revisión de plan, tooling). Docs los citan como ruido untracked preexistente. | Sin versionar (no ignorado) | 4 archivos, 48 K |
| `scripts/` | Solo `worktree.ps1` (ciclo open/close de worktrees), referenciado por `gymlab-app/AGENTS.md` y planes. | Versionado | 1 archivo, 6.667 B |
| `skills-lock.json` | Lock de `npx skills` de la raíz: 15 skills (14 superpowers + `security-audit`). 5 bloqueadas no están en `.agents/skills`. | Versionado | 3.856 B |

### 1.2 `.opencode/` y `.config/opencode/`

| Ruta | Qué es / quién lo usa | Git | Tamaño |
|---|---|---|---|
| `.opencode/.gitignore` | Ignora `node_modules`, `package.json`, `package-lock.json`, `bun.lock` y a sí mismo (regla `.gitignore`). | Ignorado (se autoignora) | 63 B |
| `.opencode/agent/code-reviewer.md` | Agente code-reviewer (convenciones del repo, revisión de diffs). Tooling OpenCode. | Versionado | 4.589 B |
| `.opencode/package.json` + `package-lock.json` | Dependencia `@opencode-ai/plugin@1.18.11`. | Ignorados por `.opencode/.gitignore` | 65 B + 14.632 B |
| `.opencode/node_modules/` | Dependencias instaladas de OpenCode. | Ignorado | 61 M |
| `.config/opencode/opencode.json` | Config local (23 agentes SDD/review, MCP `context7`/`engram`). | Ignorado por la regla raíz `opencode.json` (match en cualquier nivel; efecto no intencional) | 108.984 B |
| `.config/opencode/opencode.json.bak-20260925-095329` | Backup obsoleto. | Sin versionar | 108.708 B |
| `.config/opencode/AGENTS.md` | Persona/reglas Gentle AI (espejo local de config global, 12 K). | Sin versionar | 12.043 B |
| `.config/opencode/.gentle-ai-default-agent.json` | Marcador Gentle AI duplicado. | Sin versionar | 119 B |
| `.config/opencode/commands/` | 13 comandos md (`sdd-*`, `skill-*`). | Sin versionar | 13 archivos |
| `.config/opencode/plugins/` | 4 plugins ts (`model-variants`, `opencode-review-transport`, `sdd-task-result-artifacts`, `skill-registry`). | Sin versionar | 4 archivos |
| `.config/opencode/skills/` | 26 carpetas (incl. `_shared`), 47 archivos: skills SDD/gentle (lista en 3.1). | Sin versionar | resto de 719 K |

### 1.3 `.opencode/skills/` (una fila por skill)

| Carpeta | Archivos (tracked/total) | Tam. | Estado | `SKILL.md` | Uso / notas |
|---|---|---|---|---|---|
| `accessibility` | 3/3 | 36 K | Versionado | Sí | Referenciada en `gymlab-app/AGENTS.md` y `PLAN.md` |
| `agent-development` | 7/7 | 88 K | Versionado | Sí | Set superpowers; también en `gymlab-app/.agents` |
| `deep-research` | 19/20 | 143 K | Versionado | **No** | Repo upstream completo (`skills/`, `evals/`, `examples/`, `.claude-plugin/`); 1 `.gitignore` ignorado; 0 referencias en el repo |
| `dispatching-parallel-agents` | 1/1 | 8 K | Versionado | Sí | Superpowers |
| `executing-plans` | 3/3 | 28 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `find-skills` | 1/1 | 8 K | Versionado | Sí | — |
| `finishing-a-development-branch` | 1/1 | 8 K | Versionado | Sí | — |
| `frontend-design` | 2/2 | 20 K | Versionado | Sí | Referenciada en `AGENTS.md` / `PLAN.md` |
| `gentleman-skills` | 0/49 | 404 K | **Sin versionar** | **No** | Copia de referencia de `~/.config/opencode/skills`; su README dice que no es la fuente activa; 0 referencias en el repo |
| `grill-me` | 0/2 | 2 K | **Sin versionar** | Sí | Disparador de `grilling`; citado en `AGENTS.md` |
| `grilling` | 0/2 | 5 K | **Sin versionar** | Sí | Citado en `AGENTS.md` (obligatorio/user-invoked) |
| `impeccable` | 147/147 | 3,3 M | Versionado | Sí | 147 archivos; hash distinto al de `~/.agents/skills/impeccable`; 2 referencias en repo |
| `marketingskills` | 651/653 | 6,2 M | Versionado | **No** | Repo completo de marketing (skills/, tools/, tests/, docs/, `.agents/`, `AGENTS.md`/`CLAUDE.md`); 0 referencias en el repo; `__pycache__` ignorado |
| `mobile-app-ui-design` | 4/5 | 37 K | Versionado | Sí | `PLAN.md` la llama "remota on demand" pero está vendoreada; 1 `.gitignore` ignorado |
| `receiving-code-review` | 1/1 | 8 K | Versionado | Sí | Superpowers |
| `requesting-code-review` | 2/2 | 12 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `seo` | 1/1 | 12 K | Versionado | Sí | Referenciada en `AGENTS.md` / `PLAN.md` |
| `site-architecture` | 5/5 | 60 K | Versionado | Sí | Referenciada en `AGENTS.md` / `PLAN.md` |
| `software-architecture` | 1/1 | 4 K | Versionado | Sí | Referenciada en `AGENTS.md` / `PLAN.md` |
| `subagent-driven-development` | 7/7 | 76 K | Versionado | Sí | Superpowers; scripts de workspace SDD |
| `systematic-debugging` | 11/11 | 68 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `test-driven-development` | 2/2 | 24 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `ui-ux-pro-max` | 44/46 | 2,0 M | Versionado | Sí | Hash distinto al de `~/.agents/skills/ui-ux-pro-max`; 2 `.pyc` ignorados; citada en `AGENTS.md` / `PLAN.md` |
| `using-git-worktrees` | 1/1 | 8 K | Versionado | Sí | Superpowers |
| `using-superpowers` | 8/8 | 44 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `verification-before-completion` | 1/1 | 4 K | Versionado | Sí | Referenciada en `AGENTS.md` |
| `webapp-testing` | 6/6 | 36 K | Versionado | Sí | Referenciada en `AGENTS.md` / `PLAN.md` |
| `writing-skills` | 7/7 | 128 K | Versionado | Sí | Superpowers |

Total: 28 carpetas, 936 archivos versionados de skills (+1 agente suelto = 937 versionados en `.opencode`), 13 M. Tres carpetas sin versionar (`gentleman-skills`, `grill-me`, `grilling`).

### 1.4 Tooling de `gymlab-app/` en alcance

| Ruta | Qué es / quién lo usa | Git | Tamaño |
|---|---|---|---|
| `gymlab-app/.agents/skills/` | 31 skills (295 archivos, 6,2 M) que resuelve la ruta relativa `.agents/skills/` de `gymlab-app/AGENTS.md`; 2 `.pyc` ignorados extra en disco (297 totales). Ver 3.1. | 295 versionados | 6,2 M |
| `gymlab-app/.claude/` | 9 symlinks absolutos a `gymlab-app/.agents/skills/*`; sin contenido propio. Tooling Claude local. | Sin versionar (no ignorado) | 9 symlinks |
| `gymlab-app/.atl/` | Registro de skills Gentle Shell (`skill-registry.md` 21.536 B + cache). | Ignorado | 2 archivos, 25 K |
| `gymlab-app/.superpowers/` | Estado local del compañero visual: `brainstorm/1295-1797174666/` (html/state) y `.last-port`/`.last-token` (runtime, no leídos). | Ignorado | 7 archivos, 22 K |
| `gymlab-app/skills-lock.json` | Lock de `npx skills` de la app: 14 skills (sin `security-audit`). | Versionado | 3.573 B |
| `gymlab-app/AGENTS.md` | Instrucciones del proyecto para agentes (32.363 B): rutas `.opencode/skills/`, `.agents/skills/`, `odd/tasks/`, `scripts/worktree.ps1`. | Versionado | 32.363 B |
| `gymlab-app/scripts/` | 10 archivos de tooling de app/build/QA (`architecture-audit.mjs`, `build-muscle-seed.mjs`, `play_store_assets.py`, `qa/`, `tools/`, `data/`). Distinto propósito que `scripts/` raíz. | Versionado | 10 archivos |

No existe `CLAUDE.md` de proyecto en raíz ni en `gymlab-app/`; los `CLAUDE.md`/`AGENTS.md` encontrados bajo `.opencode/skills/marketingskills/` pertenecen al repo upstream vendoreado.

### 1.5 Archivos locales/ignorados relevantes (S8)

| Ruta | Tamaño | Git | Nota |
|---|---|---|---|
| `gymlab-app/.env` | 660 B | Ignorado | Claves locales de telemetría/SDK; no leído |
| `gymlab-app/.env.example` | 450 B | Versionado | Plantilla, sin secretos |
| `gymlab-app/android/gymlab-release.jks` | 2.249 B | Ignorado | Keystore; no leído |
| `gymlab-app/android/keystore.properties` | 141 B | Ignorado | Credenciales de firma; no leído |
| `gymlab-app/android/keystore.properties.example` | 245 B | Versionado | Plantilla |
| `gymlab-app/.claude/`, `.config/`, `.gentle-ai-default-agent.json`, `reports/`, `opencode.json.bak-*`, `.claude/` | — | Sin versionar | Ruido local de tooling; ver acciones |
| `.opencode/skills/{gentleman-skills,grill-me,grilling}/` | 404 K + 2 K + 5 K | Sin versionar | Skills locales sin decidir si se versionan o se mueven a global |
| `gymlab-app/android/.gradle`, `app/build`, `gymlab-app/.tmp*`, `.wrangler/`, `dist/`, `node_modules/` | grande | Ignorados | Artefactos/cachés locales (fuera del alcance de este doc) |

## 2. Fuera de lugar: qué debería vivir fuera del repo (S3)

| Elemento | Evidencia de uso/referencia | Destino recomendado | Riesgo de moverlo |
|---|---|---|---|
| `.config/opencode/` (68 archivos, 719 K) | Ningún script/CI/AGENTS del repo lo referencia; `.config/opencode/opencode.json` cae por accidente en la regla raíz `opencode.json`. Su README (`gentleman-skills`) llama "fuente activa" a `~/.config/opencode/skills`. Copia parcial de la config global del usuario. | Mover/eliminar fuera del repo; la config global vive en `~/.config/opencode/` | Ninguno para la app/CI. Solo se pierde el espejo local si alguna vez se lanzó OpenCode con `XDG_CONFIG_HOME=.config` (no hay variable ni script que lo haga). |
| `.claude/` y `gymlab-app/.claude/` | Symlinks absolutos a `.agents/skills`; no hay `.claude/` en `.gitignore` (aparecen como untracked). | Ignorar `.claude/` o mover enlaces a `~/.claude/skills`; los enlaces locales no son portables | Ninguno para CI/app; si se usan sesiones Claude locales, sus skills se resuelven por enlace relativo al repo. |
| `.opencode/skills` genéricos no referenciados (`marketingskills` 651 archivos/6,2 M, `deep-research`, `gentleman-skills`, y superpowers duplicados en `~/.agents/skills` y `gymlab-app/.agents/skills`) | `marketingskills`, `deep-research`, `gentleman-skills`: 0 referencias en el repo. Home global `~/.agents/skills` ya tiene 61 carpetas (superpowers, marketing, etc.). `AGENTS.md` solo lista diseño/UX del repo y workflow en `.agents/skills/`. | Quitar del repo; dejar copia única en `~/.config/opencode/skills` (o `~/.agents/skills`). Mantener en `.opencode/skills` solo lo que el proyecto referencie o necesite fijar por versión. | Bajo para CI/build. Medio para sesiones de agentes: `AGENTS.md` cita `grilling`/`grill-me` (hoy sin versionar) y `mobile-app-ui-design` (hoy vendoreada); si se mueven, actualizar `AGENTS.md`/`PLAN.md` o garantizar la copia global. |
| `grill-me` / `grilling` (sin versionar) | `gymlab-app/AGENTS.md` los referencia explícitamente en `.opencode/skills/`. | Decidir: versionarlos si el flujo del repo depende de ellos, o moverlos a global y actualizar la ruta en `AGENTS.md`. | Si se mueven sin actualizar la doc, la skill obligatoria `grilling` deja de resolver en clones nuevos. |
| `.agents/` raíz + `skills-lock.json` raíz | `.gitignore` los documenta como "caché local de npx skills"; el lock raíz tiene 5 skills que ni siquiera están instaladas y duplica el lock de la app. `.atl` sí escanea `.agents/skills`. | Mover caché a `~/.agents/skills`; quedarse con un único lock (preferentemente el de `gymlab-app/` si las skills versionadas viven allí) | Si se borra el lock raíz sin decidir el lock de app, las 5 skills faltantes (`dispatching-parallel-agents`, `finishing-a-development-branch`, `receiving-code-review`, `using-git-worktrees`, `verification-before-completion`) dejan de estar fijadas; `security-audit` solo existe ahí. |
| `.gentle-ai-default-agent.json` (raíz y `.config`) | Marcador de estado gestionado por Gentle AI; no referenciado por CI/app. | Dejarlo en config global/herramienta o ignorarlo en `.gitignore` | Bajo; si Gentle AI lo espera en la raíz, cambiar a ruta global. |
| `opencode.json` + `opencode.json.bak-pre-fix-20261013` | `opencode.json` es config activa de OpenCode (agentes, MCP) e incluye `environment` de un MCP; el backup es de oct-13 y difiere en `agent`/`mcp`. | Config compartida: versionar una versión saneada (sin secretos) o moverla a `~/.config/opencode`; backups fuera del repo o borrar | Mover la config activa rompe el setup de agentes del repo (14 agentes, `gentle-orchestrator`, MCP). Si se versiona sin limpiar, riesgo de filtrar claves MCP. |
| `.atl/` | Caché generada por Gentle Shell; ignorada. | Caché del usuario/herramienta | Ninguno. |
| `reports/` | 4 informes md históricos; ninguna referencia de build/CI; handoffs los llaman "ruido untracked". | Archivar en `docs/auditoria/` del repo o fuera del repo; o ignorar `reports/` | Perder enlaces históricos si algún doc los citaba (hoy solo se mencionan como ruido). |
| `.superpowers/` (33 M) | Mockups/workspaces citados en `CHANGELOG.md`/`COMPLETED.md`/docs de handoff como evidencia histórica; ignorado. | Mantener ignorado; si molesta el tamaño, archivar fuera del repo (o mover a `docs/` solo lo vigente) | Las citas históricas de docs dejan de resolver archivo si se exporta, aunque son referencias de solo lectura. |
| `.vscode/settings.json` | 70 B, flag de build Java; ignorado. | Config local del editor | Ninguno. |

**Debe quedarse** (lo necesitan CI/build/app o documentación normativa): `.github/workflows/ci.yml` (CI de `gymlab-app`), `content/training-library/` (fuente offline citada por PLAN/PRODUCT), `legal/privacidad.html` (referenciado por `docs/PLAY-STORE-DATA-SAFETY.md` y CHANGELOG; conviene reconciliar copia), `scripts/worktree.ps1` (flujo de sesiones de `gymlab-app/AGENTS.md`), `LICENSE`, `README.md`, `gymlab-app/AGENTS.md`, `gymlab-app/.agents/skills/` (mientras `AGENTS.md` use `.agents/skills/`), `opencode.json` (si se mantiene el tooling de agentes del repo, idealmente saneado).

## 3. Duplicados y directorios con el mismo propósito (S9)

### 3.1 Skills: inventario cruzado

Conteo de carpetas: `.opencode/skills` 28 · `gymlab-app/.agents/skills` 31 · `.agents/skills` raíz 10 · `.config/opencode/skills` 26 (incl. `_shared`) · `~/.agents/skills` 61. Comparación por nombre y SHA-1 de `SKILL.md`:

| Entre | Nombres comunes | Mismo hash | Mismo nombre, hash distinto | Solo en el primero |
|---|---|---|---|---|
| `.opencode/skills` ↔ `gymlab-app/.agents/skills` | 23 | **23** | 0 | `deep-research`, `gentleman-skills`, `grill-me`, `grilling`, `marketingskills` |
| `.opencode/skills` ↔ `~/.agents/skills` | 22 | 20 | 2 (`impeccable`, `ui-ux-pro-max`) | 6 (`deep-research`, `gentleman-skills`, `grill-me`, `grilling`, `marketingskills`, `mobile-app-ui-design`) |
| `gymlab-app/.agents/skills` ↔ `~/.agents/skills` | 30 | 24 | 6 (`codebase-memory`, `dry-refactoring`, `impeccable`, `nextjs-developer`, `using-workflow`, `ui-ux-pro-max`) | 1 (`mobile-app-ui-design`) |
| `.config/opencode/skills` ↔ `~/.agents/skills` | 26 | 14 | 12 | — |
| `gentleman-skills/skills` ↔ `.config/opencode/skills` | 26 | 25 | 1 (`codebase-memory`) | — |

- Las 23 skills compartidas entre `.opencode/skills` y `gymlab-app/.agents/skills` son **copias idénticas versionadas dos veces** (mismo hash de `SKILL.md`): duplicación pura de 23 carpetas en el repo.
- `gymlab-app/.agents/skills` añade 8 skills no presentes en `.opencode`: `brainstorming`, `chart-visualization`, `codebase-memory`, `dry-refactoring`, `nextjs-developer`, `react-performance-optimization`, `using-workflow`, `writing-plans`.
- `gymlab-app/.agents/skills` tiene 31 carpetas pero `gymlab-app/skills-lock.json` solo bloquea 14: 17 quedan sin lock (`accessibility`, `agent-development`, `chart-visualization`, `codebase-memory`, `dry-refactoring`, `find-skills`, `frontend-design`, `impeccable`, `mobile-app-ui-design`, `nextjs-developer`, `react-performance-optimization`, `seo`, `site-architecture`, `software-architecture`, `ui-ux-pro-max`, `using-workflow`, `webapp-testing`).
- `skills-lock.json` raíz (15 entradas) vs `gymlab-app/skills-lock.json` (14): único cambio, `security-audit`. El lock raíz lista 5 skills ausentes de `.agents/skills` y la única copia de `security-audit` es la caché ignorada.
- `.config/opencode/skills/` (26 carpetas, incl. `_shared`): `branch-pr`, `chained-pr`, `cognitive-doc-design`, `comment-writer`, `gentle-ai-bench`, `go-testing`, `issue-creation`, `judgment-day`, `rdd-defect-workflow`, los 11 `sdd-*`, `skill-creator`, `skill-improver`, `skill-registry`, `systemic-issue-triage`, `work-unit-commits`. Duplica 25/26 con `gentleman-skills/skills` y 12/26 difieren de `~/.agents/skills`.
- `.agents/skills` raíz (caché ignorada): 10 carpetas `brainstorming`, `executing-plans`, `requesting-code-review`, `security-audit`, `subagent-driven-development`, `systematic-debugging`, `test-driven-development`, `using-superpowers`, `writing-plans`, `writing-skills`.
- No hay duplicados de contenido con distinto nombre dentro de `.opencode/skills` ni dentro de `gymlab-app/.agents/skills`.

### 3.2 Otros mismos-propósito / duplicados

| Par | Evidencia | Estado |
|---|---|---|
| `skills-lock.json` raíz vs `gymlab-app/skills-lock.json` | Difieren solo en `security-audit`; dos caches `.agents/skills` en el repo (uno ignorado, uno versionado). | Unificar en un solo lock y una sola ubicación de skills. |
| `odd/tasks` raíz (61) vs `gymlab-app/odd/tasks` (24) | Sin nombres de archivo en común; el `AGENTS.md` de la app cita `odd/tasks/<nombre>.md` (ambiguo entre ambas raíces) y `CHANGELOG` usa `odd/tasks/...` para tareas de la app. | Mismo propósito (docs ODD) partido en dos raíces; unificar en `odd/tasks/` raíz o en `gymlab-app/odd/tasks/` con enlaces/nota de ruta. |
| `scripts/` raíz (1 archivo) vs `gymlab-app/scripts/` (10) | Propósitos distintos: ciclo de worktrees vs tooling de app/build/QA. | No son duplicados, pero el nombre genérico invita a confusión; opcional mover `worktree.ps1` a `scripts/` con README o dejar como está documentado. |
| `legal/TERCEROS.md` raíz (1.981 B) vs `gymlab-app/legal/TERCEROS.md` (1.412 B) | Contenidos distintos (SHA-1 `04cc4f38` vs `aa852020`). `legal/privacidad.html` vive en la raíz; el CHANGELOG dice que la copia está atrasada frente a la web publicada. | Reconciliar en una sola fuente: raíz para política/terceros o `gymlab-app/legal`; actualizar docs que apuntan a cada copia. |
| README raíz (556 B) vs `gymlab-app/README.md` (2.413 B) | El bloque de licencia se repite; el de app referencia `LICENSE` de la raíz. | Aceptable como portada + app, pero el bloque de licencia puede quedar solo en la raíz. |
| `.config/opencode/AGENTS.md` vs `gymlab-app/AGENTS.md` | Reglas personales globales vs instrucciones del proyecto; `.config` es copia local. | Mover la persona a `~/.config/opencode/`; no dejar copia en el repo. |
| `.gentle-ai-default-agent.json` raíz vs `.config/opencode/.gentle-ai-default-agent.json` | Mismo JSON (119 B, `state: managed`). | Quedarse con la ubicación que espere Gentle AI (idealmente global) e ignorar la otra. |
| `.config/opencode/` vs `~/.config/opencode/` | Mismo formato; el global tiene más (`agents`, `profiles`, `themes`, `tui*`, `opencode.jsonc`...). | Eliminar la copia local del repo o moverla fuera. |
| `.claude/skills` vs `.agents/skills` | Symlinks absolutos 1:1 a las skills de `.agents` en raíz y en la app. | Redundante si se usa el alias global `~/.claude/skills` o `~/.agents/skills`. |
| `.agents/` raíz vs `~/.agents/skills` | Ambos son caché de skills; el global tiene 61 carpetas. | Una sola caché global; no versionar locks en raíz. |

### 3.3 Layout unificado propuesto (sin ejecutar)

```text
ProyectoGymLab/
├── .github/workflows/ci.yml
├── .gitignore .gitattributes LICENSE README.md
├── content/training-library/
├── legal/TERCEROS.md + legal/privacidad.html   # fuente única reconciliada
├── odd/tasks/                                   # todas las tareas ODD (raíz + app)
├── scripts/worktree.ps1
├── docs/auditoria-2026-12/                      # esta auditoría
└── gymlab-app/
    ├── AGENTS.md PLAN.md CHANGELOG.md COMPLETED.md ...
    ├── .agents/skills/                          # solo skills que el proyecto fija/necesita
    ├── skills-lock.json                         # lock único si se conserva .agents versionado
    ├── scripts/                                 # tooling de app/build/QA
    └── src/ public/ android/ ios/ tests/ ...

Fuera del repo (config personal del usuario):
~/.config/opencode/{opencode.json, AGENTS.md, commands/, plugins/, skills/}
~/.agents/skills/      # caché npx skills / skills universales
~/.claude/skills/      # alias Claude
~/.atl/ o caché de Gentle Shell
```

Regla: en `.opencode/skills/` (proyecto) solo quedan las skills que el repo referencia o debe fijar por versión; las genéricas (superpowers, marketing, deep-research, gentleman-skills) viven una sola vez en `~/.config/opencode/skills`/`~/.agents/skills`. Eliminar la copia duplicada de 23 skills entre `.opencode/skills` y `gymlab-app/.agents/skills`.

## 4. Posibles errores y anomalías

| Hallazgo | Evidencia | Impacto |
|---|---|---|
| Backups obsoletos | `opencode.json.bak-pre-fix-20261013` (127.715 B, 13-oct) frente a `opencode.json` (135.968 B, 3-dic), difieren en `agent` y `mcp`; `.config/opencode/opencode.json.bak-20260925-095329` (108.708 B) también obsoleto. | Ruido untracked y riesgo de restaurar config vieja por error. |
| `.gitignore` no cubre ruido local | `.claude/`, `.config/`, `.gentle-ai-default-agent.json`, `reports/`, `odd/tasks/auditoria-proyecto-2026-12.md` (spec actual), `.opencode/skills/{gentleman-skills,grill-me,grilling}/` aparecen como untracked; `gymlab-app/.claude/` idem. | `git status` permanente sucio; reviews/herramientas que hashean untracked se contaminan (ya anotado en handoffs). |
| Ignorado por accidente | La regla raíz `opencode.json` (sin slash) ignora también `.config/opencode/opencode.json`; `.opencode/.gitignore` ignora `package.json`/`package-lock.json` y a sí mismo, por lo que no se versiona. | Config/deps de tooling fuera de control de versiones; el `.gitignore` de `.opencode` se pierde en un clon limpio. |
| Archivos ignorados que sí están versionados | `git ls-files -c -i --exclude-standard` = 0. | Sin archivos versionados contra reglas de ignore. |
| Referencias rotas/ambiguas | `gymlab-app/AGENTS.md` cita `.agents/skills/` (que en la raíz es caché ignorada y en la app es la copia versionada) y `.opencode/skills/`; `PLAN.md` declara `mobile-app-ui-design` "remota on demand" pero está vendoreada y versionada; `AGENTS.md` cita `grill-me`/`grilling` que no están versionados; `CHANGELOG` marca `legal/privacidad.html` como copia atrasada; `legacy` de `skills-lock.json` raíz no coincide con lo instalado (5 faltantes). | Setup de agentes no reproducible desde un clon limpio; drift de versiones (p. ej. `impeccable`/`ui-ux-pro-max` distintos entre repo y `~/.agents/skills`). |
| Repos upstream vendoreados como skills | `marketingskills` (651 archivos, 6,2 M: tests, tools, docs, `AGENTS.md`, `.agents/`), `deep-research` (evals/examples/plugin) sin `SKILL.md` en la raíz; `impeccable` 147 archivos, `ui-ux-pro-max` 46. | Peso y ruido en el repo; posibles skills internas no descubiertas como una skill única; sin referencias del proyecto (`marketingskills`, `deep-research` = 0). |
| Artefactos generados en el repo | `__pycache__` ignorados en `.opencode/skills/marketingskills/scripts/`, `.opencode/skills/ui-ux-pro-max/scripts/` y `gymlab-app/.agents/skills/ui-ux-pro-max/scripts/`; `.opencode/skills/impeccable/scripts/hook-admin.mjs` asume `.agents/skills/impeccable`. | Señal de scripts de skills ejecutados dentro del working tree; 3 directorios de caché Python ignorados. |
| Binarios/tamaños grandes | En la raíz/scope no hay archivos versionados > 500 K; el peso está en directorios ignorados: `.opencode/node_modules` 61 M, `.superpowers` 33 M (62 png, 13 jpg, 24 diff), y versionados: `.opencode/skills` 13 M (`marketingskills` 6,2 M, `impeccable` 3,3 M, `ui-ux-pro-max` 2,0 M) y `gymlab-app/.agents` 6,2 M. | Tamaños de clonado/CI innecesarios si se limpian skills no usadas. Fuera de este doc, `gymlab-app/android/app/build` y `.tmp` dominan el disco (T3). |
| CRLF/LF | `git ls-files --eol`: 2.807 `i/lf`, 1.889 `i/-text`, 11 `i/none`; **0** mezclas CRLF en tracked index. Untracked en scope: 7 archivos con CRLF (`odd/tasks/{132-3-rutinas-nocturno,132-8-sistema,cloudflare-endurecimiento}.md`, `.opencode/skills/grill-me/{SKILL.md,agents/openai.yaml}`, `.opencode/skills/grilling/{SKILL.md,agents/openai.yaml}`) más archivos de la caché `.agents` (vía `.claude`). | Sin violación de `.gitattributes` en versionados; al añadir los untracked git los normalizará a LF (`*.md`/`*.yaml` eol=lf). |
| Worktrees | `git worktree list` muestra solo `C:/Users/Yves De Faria/Desktop/ProyectoGymLab 49338631 [feat/logros-repetibles]`; `.worktrees/` está vacío e ignorado. | Sin worktrees huérfanos. |
| Secretos locales bien ignorados | `gymlab-app/.env` 660 B, `android/gymlab-release.jks` 2.249 B, `android/keystore.properties` 141 B: todos ignorados; sus `.example` versionados. `opencode.json` ignorado (contiene `environment` de MCP; no se leyó su valor). | Correcto; no versionar `opencode.json` sin sanear. |

## 5. Acciones priorizadas (no ejecutadas)

### P1 — Higiene inmediata y bajo riesgo

1. Ignorar ruido local en `.gitignore` raíz:
   ```bash
   # añadir a .gitignore: .claude/, .config/, .gentle-ai-default-agent.json, reports/, .opencode/skills/gentleman-skills/
   ```
   y decidir `.opencode/skills/{grill-me,grilling}/` (versionar o mover).
2. Eliminar/mover backups obsoletos fuera del repo:
   ```bash
   # mover a archivo externo o borrar:
   opencode.json.bak-pre-fix-20261013
   .config/opencode/opencode.json.bak-20260925-095329
   ```
3. Mover `.config/opencode/` al exterior (o borrarlo si es copia de `~/.config/opencode/`) y eliminar la duplicidad de marcador `.gentle-ai-default-agent.json`.
4. Quitar del repo las copias de skills no referenciadas y duplicadas:
   ```bash
   # mover a ~/.config/opencode/skills o ~/.agents/skills:
   .opencode/skills/marketingskills/ .opencode/skills/deep-research/ .opencode/skills/gentleman-skills/
   # eliminar del repo la copia duplicada de las 23 skills idénticas entre:
   # .opencode/skills/ y gymlab-app/.agents/skills/ (conservar una sola)
   ```
5. Unificar locks de skills: conservar un solo `skills-lock.json` (decidir raíz vs `gymlab-app/`), sincronizado con la carpeta de skills que quede; retirar el lock raíz si las skills versionadas pasan a `gymlab-app/.agents/skills/`.

### P2 — Consistencia de referencias y duplicados

6. Reconciliar `legal/TERCEROS.md` raíz vs `gymlab-app/legal/TERCEROS.md` y actualizar o retirar `legal/privacidad.html` (el CHANGELOG ya la declara atrasada); una sola fuente enlazada desde `docs/PLAY-STORE-DATA-SAFETY.md`.
7. Unificar `odd/tasks/` raíz y `gymlab-app/odd/tasks/` en una sola raíz y actualizar las rutas de `gymlab-app/AGENTS.md` (`odd/tasks/<nombre>.md`) y de los handoffs; mover ahí los 24 docs de la app o los 61 de la raíz con `git mv` manteniendo historial.
8. Actualizar `gymlab-app/AGENTS.md` y `PLAN.md` para que las rutas de skills (`.opencode/skills/` vs `.agents/skills/`, `grilling`, `mobile-app-ui-design`) reflejen la ubicación real y el carácter remoto/vendoreado.
9. Decidir `opencode.json`: si el equipo lo comparte, versionar una copia saneada (sin `environment` de MCP) y sacarlo de la sección "Env / secrets" de `.gitignore`; si es personal, moverlo a `~/.config/opencode/` y dejar solo un ejemplo versionado.
10. Mover `reports/` a `docs/auditoria/` (o a un archivo externo), o ignorarlo si se decide que es evidencia local.
11. Corregir `.opencode/.gitignore`: no autoignorarse; si `package.json`/`package-lock.json` deben versionarse para reproducir el plugin, quitar esas reglas; si no, documentarlo.

### P3 — Orden estructural y limpieza de peso

12. Adoptar el árbol objetivo de 3.3: skills genéricas solo en `~/.config/opencode/skills`/`~/.agents/skills`; en el repo solo las fijadas por versión y referenciadas; homogeneizar versiones divergentes (`impeccable`, `ui-ux-pro-max`, y las 6 de app vs home).
13. Limpiar `__pycache__` ignorados y evitar ejecutar scripts de skills dentro del working tree; si se busca reducir tamaño, sacar `.superpowers/` (33 M) a almacenamiento externo conservando solo mockups vigentes.
14. Resolver `.claude/skills` y `gymlab-app/.claude/skills`: sustituir symlinks absolutos por configuración global o añadir `.claude/` a `.gitignore` y documentar que son locales.
15. Revisar `.opencode/node_modules` (61 M) y `node_modules/` raíz vacío: el segundo puede eliminarse si nada lo usa; el primero es dependencia de OpenCode (mantener ignorado).
