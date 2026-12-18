# Auditoría completa del proyecto (2026-12-18) — solo lectura y documentación

Inventario archivo a archivo de la app y de la carpeta del proyecto, con posibles errores, archivos fuera de lugar y acoplamientos con propuestas para reducirlos. Sin cambios de código ni movimientos de archivos: solo documentos en `docs/auditoria-2026-12/` y un bloque de estado en `gymlab-app/PLAN.md` › Fase 148.

## Specs

- **S1** (L1) — «ok, documentalo»: el estado de las cuentas (Fase 148) → «Bloque «Estado» en PLAN.md › Fase 148 (recomendada)» (L2).
- **S2** (L1) — «quiero que audites la app completa, tambien la carpeta del proyecto archivo a archivo, para hacer una especie de inventario».
- **S3** (L1) — «buscando posibles errores o archivos que deben ir fuera del proyecto, por ejemplo las skills de opencode, ya que funcionan pero no es su lugar».
- **S4** (L1) — «tambien quiero que vayas en busqueda de posibles acoplamientos de la app y como reducirlos».
- **S5** (L1) — «este paso solo es de lectura y documentado, nada de cambios aun».
- **S6** (L2) — ubicación: «docs/auditoria-2026-12/ + commit, sin push (recomendada)».
- **S7** (L2) — `gymlab-app/public`: «Agrupado por carpeta + anomalías (recomendada)».
- **S8** (L2) — archivos locales sin versionar o ignorados: «Sí, listarlos sin leer secretos (recomendada)»; `node_modules` fuera.
- **S9** (L4) — «tambien es posible que encuentres duplicados o directorios que tienen el mismo proposito, para asi unificarlo (ordenar el proyecto)»: proponer la unificación (sin ejecutarla).

## Tasks

- [x] T1 (S1) — inline · bloque «Estado (2026-12-18)» en `gymlab-app/PLAN.md` › Fase 148 (hecho, va en el commit de T8)
- [x] T2 (S2, S3, S8) — worker · `docs/auditoria-2026-12/01-raiz-y-herramientas.md` (raíz, `.opencode`, `.agents`, `.claude`, `.config`, `.superpowers`, `opencode.json*`, `skills-lock.json`, `reports`, `scripts`, `legal`, `content`, `odd`, `.github`, `.vscode`, `.worktrees`, `gymlab-app/.agents`, `gymlab-app/.claude`)
- [x] T3 (S2, S3, S7, S8) — worker · `docs/auditoria-2026-12/02-gymlab-app-fuera-de-src.md` (config, `android`, `ios`, `release`, `scripts`, `docs`, `public` agrupado, `assets`, locales ignorados)
- [x] T4 (S2, S3) — worker · `docs/auditoria-2026-12/03-src-datos-dominio.md` (`src/data`, `src/domain`, `src/lib`, `src/worker` y afines)
- [x] T5 (S2, S3) — worker · `docs/auditoria-2026-12/04-src-ui.md` (`src/components`, `src/pages`, `src/hooks`, `src/i18n` y el resto de `src`)
- [x] T6 (S2, S3) — worker · `docs/auditoria-2026-12/05-tests.md` (`gymlab-app/tests`)
- [x] T7 (S4) — worker · `docs/auditoria-2026-12/06-acoplamientos.md`
- [x] T8 (S2–S6) — inline · `docs/auditoria-2026-12/README.md` (índice, hallazgos priorizados) + commit sin push

## Log

- **L1** (usuario, 2026-12-18): «ok, documentalo y quiero que audites la app completa, tambien la carpeta del proyecto archivo a archivo, para hacer una especie de inventario, buscando posibles errores o archivos que deben ir fuera del proyecto, por ejemplo las skills de opencode, ya que funcionan pero no es su lugar, ademas tambien quiero que vayas en busqueda de posibles acoplamientos de la app y como reducirlos, si tienes mas preguntas hazlas, este paso solo es de lectura y documentado, nada de cambios aun»
- **L2** (usuario, 2026-12-18, respuestas): ubicación «docs/auditoria-2026-12/ + commit, sin push (recomendada)»; `public/` «Agrupado por carpeta + anomalías (recomendada)»; locales «Sí, listarlos sin leer secretos (recomendada)»; cuentas «Bloque «Estado» en PLAN.md › Fase 148 (recomendada)».
- **L3** (conteo inicial): 4.707 archivos versionados; `gymlab-app/public` 1.861, `.opencode/skills` 936, `gymlab-app/src` 745, `gymlab-app/tests` 478, `gymlab-app/.agents` 295, `gymlab-app/docs` 116, `gymlab-app/android` 102. Sin versionar: `.claude/`, `.config/`, `.gentle-ai-default-agent.json`, `.opencode/skills/{gentleman-skills,grill-me,grilling}/`, `gymlab-app/.claude/`, `opencode.json.bak-pre-fix-20261013`, `reports/`. Ignorados destacados: `.agents/`, `.atl/`, `.superpowers/`, `.vscode/`, `gymlab-app/.env`, `gymlab-app/.tmp*`, `gymlab-app/.wrangler/`.
- **L4** (usuario, 2026-12-18): «tambien es posible que encuentres duplicados o directorios que tienen el mismo proposito, para asi unificarlo (ordenar el proyecto)»
- **L5** (2026-12-18, cierre): 6 documentos + README en `docs/auditoria-2026-12/` (2.865 líneas). El orquestador comprobó en el código 4 errores reales: clave i18n `session.repsPesoCorporal` inexistente (`SessionProgress.tsx:56`, `SessionSummaryView.tsx:101`), `watchPosition` sin guardar id en `useCardioTracking.ts:176`, meta por defecto 7 000 (web) vs 10 000 (`WidgetRender.java:32`), `public/test-animations.html` publicado. Nada ejecutado (S5); commit sin push (S6).
