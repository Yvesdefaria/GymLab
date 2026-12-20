# Fase 160 — Ordenar y sanear el proyecto (ejecución)

Plan de ejecución del diseño aprobado `docs/specs/2026-12-18-saneamiento-proyecto-design.md` (léelo entero: §4 decisiones del owner, §7 decisiones del agente). Rama `chore/saneamiento-proyecto` desde `feat/logros-repetibles` (`84963628`). Seis pasos con commit propio, verificación y **revisión del owner antes del siguiente**; nada se borra: lo que sale va a `C:\Users\Yves De Faria\Desktop\limpiezaproyecto\` con su ruta original y un `LEEME.md`.

## Specs

- **S1** (diseño §2) — «nada se elimina; lo que sale del proyecto va a `C:\Users\Yves De Faria\Desktop\limpiezaproyecto\`»; «cambiar el comportamiento de la app (build, rutas, datos, widget) o romper Cloudflare/CI» es anti-objetivo.
- **S2** (§4.3, §7.3, §7.4) — skills: todas en `~/.agents/skills`, una copia por skill, gana la versión declarada más alta; copias globales reemplazadas se guardan antes en `limpiezaproyecto`; `grilling`, `grill-me`, `mobile-app-ui-design` se copian antes de archivar nada.
- **S3** (§4.2) — fuera del proyecto: archivos de OpenCode, restos de herramientas (tras comprobar uso), `gymlab-app/.agents`, `skills-lock.json`, sondas sin asserts, plantillas Android, skills duplicadas en `~/.config/opencode/skills` y `~/.claude/skills`.
- **S4** (§4.1, §7.1, §7.5) — estructura: gestión del proyecto y docs en la raíz, `gymlab-app/` solo la app; `docs/{producto,arquitectura,diseno,datos}.md`, `docs/{play,legal,specs,guias,auditoria-2026-12,archivo}`; `odd/tasks` unificado; `PLAN.md` solo tareas; `docs/archivo/` documentado como historial.
- **S5** (§4.4) — `AGENTS.md` único en la raíz, ≈180 líneas, sin obsoletos ni lo que inyecta Gentle Shell, con las reglas nuevas; `gymlab-app/AGENTS.md` retirado.
- **S6** (§4.5, §7.6) — tests en `gymlab-app/tests/{unit/{data,domain,hooks,pantallas},e2e,integracion,helpers}/<funcionalidad>`, archivos en inglés con la convención de cada herramienta, cabecera «Propósito / Cubre / Ejecutar».
- **S7** (§4.2) — `public/`: solo lo que nada referencia.
- **S8** (§5, §7.2) — «al finalizar habra que hacer test para comprobar el comportamiento y su funcionalidad»: resultados iguales a la línea base y `dist/` solo sin los huérfanos movidos.

## Tasks

- [x] T0 (S8) — línea base: unit, tsc, lint, build + lista de `dist/`, JVM Android, e2e de humo · sin commit (evidencia en Log)
- [x] T1 (S2) — skills a `~/.agents/skills` · sin cambios en el repo (fuera del repo; inventario en `limpiezaproyecto/LEEME.md`, 110 skills, 49 nuevas, 1 reemplazada)
- [x] T2 (S3) — restos de herramientas y OpenCode a `limpiezaproyecto` · commit `chore(repo): move agent tooling leftovers out of the project` (vitest 3067 | 1, tsc 0, build 0, mismos archivos en `dist/`)
- [x] T3 (S4) — docs a la raíz, `docs/archivo/`, `PLAN.md` solo tareas · commit `docs(repo): move project docs to the root and archive finished ones`
- [x] T4 (S5) — reescritura de `AGENTS.md` · commit `docs(agents): single compressed AGENTS.md at the repository root`
- [x] T5 (S6) — tests reorganizados con cabeceras · commit `test(repo): reorganize tests by layer and feature with purpose headers`
- [ ] T6 (S7) — huérfanos de `public/` · commit
- [ ] T7 (S8) — verificación final contra la línea base · commit del registro

## Log

- **L1** (usuario, 2026-12-18): «ok, agregalo como fase, usa brainstorming y grill me para arreglar el proyecto segun lo que has encontrado»; decisiones del brainstorming y grilling en `odd/tasks/auditoria-proyecto-2026-12.md` L6–L9; diseño aprobado con «ok dale».
- **L2** (T0, línea base sobre `84963628`, en `limpiezaproyecto/_lineabase-2026-12-18/`): vitest 344 archivos, 3067 pasan | 1 omitido; `tsc -b` 0; oxlint 0; build 0, `dist/` 2077 archivos; Android JVM 134/0 fallos. e2e: pasan `test_calculos_migracion_v18`, `test_f84b_pasos`, `test_f158_claims`, `test_132_3_rutinas_builder`, `test_f110_logger` (f84b y f110 dieron timeout de arranque con la máquina cargada y pasaron al repetir); fallan preexistentes `test_t2` y `test_f127_tour_logros` (F158, `meta.unlockedAchievements`), `test_f103_smoke` (siembra un object store que ya no existe), `test_f112_reset` (no encuentra el botón «Resetear a estado de fábrica»). Criterio T7: mismo resultado.
- **L3** (T1/T2): skills unificadas en `~/.agents/skills` (110); restos de herramientas y OpenCode movidos a `limpiezaproyecto` (detalle en su `LEEME.md`); `.worktrees/` se queda (la usa `scripts/worktree.ps1`); `.gitignore` ignora `.claude/` y `.gentle-ai-default-agent.json`.
- **L4** (T2, verificación): vitest 3067 pasan | 1 omitido, `tsc -b` 0, build 0. `dist/` tiene los mismos 2077 archivos, pero el hash de los chunks cambia entre builds sin cambios de código (build no determinista), así que la comparación de T7 usa los nombres sin hash.
- **L5** (T3): 164 movimientos con `git mv` (PLAN/COMPLETED/CHANGELOG a la raíz, `odd/tasks` unificado, `docs/{producto,diseno,datos,arquitectura}.md`, `docs/{play,legal,guias,specs}`, 109 docs a `docs/archivo/` con cabecera, `release/` a la raíz); Site map y Skills de PLAN a `docs/archivo/plan-secciones-retiradas.md`; 0 enlaces rotos; 8 comentarios de `src/`/`tests/` y `LICENSE` actualizados a las rutas nuevas. Verificación: vitest 3067 | 1, tsc 0, lint 0, build 0, `dist/` igual (sin hash). Pendiente para 160.D: texto viejo copiado tal cual en `docs/producto.md` y `docs/guias/`.
- **L6** (T4): `AGENTS.md` nuevo en la raíz, 123 líneas / ~3,5k tokens (antes 379 / ~8k en `gymlab-app/`); `gymlab-app/AGENTS.md` queda en 3 líneas que apuntan a la raíz; recetas largas a `docs/guias/{emulador-y-cdp,worktrees,visual-companion-windows,changelog}.md`; eliminado lo que inyecta Gentle (Engram, review/RDD, ODD) y lo obsoleto (MVP sin backend, Capacitor «después», store efímero, tabla de rutas, rutas de skills, Gentle v4). Añadido: layout raíz/app, una fuente por tema, `docs/archivo/`, sección Tests, listas de tablas Dexie y `metaKeys`, CI, «nada se elimina». 55 rutas y 15 enlaces comprobados. `scripts/worktree.ps1` apunta a la guía nueva. Sin cambios de código.
- **L7** (T5): Vitest 344 archivos a `tests/unit/{data,domain,hooks,pantallas}/<funcionalidad>`, `tests/integracion`, `tests/helpers` (13 renombrados, 344/344 con cabecera, `vite.config.ts` include unit + integracion); e2e 108 a `tests/e2e/<funcionalidad>/` (99 renombrados, 108/108 con cabecera, CI apunta a `migraciones/test_calculos_migracion_v18.py`; mismos 9 resultados que la línea base); Android 16/16 con cabecera, 3 sondas renombradas a `LiveStepsEdgeCasesTest`, `LiveStepsTotalAnchorAndRenderGateTest`, `LiveStepsTextContractTest` y `F135OptimizationTest` → `LiveStepsRenderCadenceTest`. A `limpiezaproyecto`: 7 sondas e2e y las 2 plantillas de Capacitor. Verificación: vitest 3067 | 1, tsc 0, lint 0, build 0, `dist/` igual, Android 133/0 (la plantilla `ExampleUnitTest` aportaba 1 de los 134). Nota de entorno: la primera carga en frío del dev server tarda ~35 s y algunos e2e esperan 30 s (preexistente).
