# Fase 145 — Convivencia con ponytail

**Objetivo**: fijar por escrito el contrato de precedencia entre ponytail (cómo se escribe), ODD (alcance, specs y tests) y RDD (aprobación), y verificar que se sostiene en una tarea real sin que ninguna recorte a la otra. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 0/3 abierta (2026-11-13).

> **DESCARTADA (2026-12-15)** — no se llevó a cabo. Ver L5 y `gymlab-app/COMPLETED.md`.

## Specs

- **S1 — Ponytail instalado y activo.** `ponytail 5.3.3` instalado global vía `opencode plugin add @dietrichgebert/ponytail`, con las seis skills (`ponytail`, `-review`, `-audit`, `-debt`, `-gain`, `-help`). Verificable con `opencode plugin list`, que debe listar `ponytail 5.3.3`. Hecho el 2026-11-13.
- **S2 — Contrato de precedencia escrito.** Una sección en el `AGENTS.md` del proyecto que declare, sin ambigüedad: ponytail gobierna **la autoría** (la escalera del mínimo cambio necesario); ODD gobierna **el alcance, los `S#` y la política test-first**; RDD gobierna **la aprobación**. `/ponytail-review` y `/ponytail-audit` son consejo y **nunca** reemplazan `gentle-ai review`.
- **S3 — Verificación en una tarea real.** Una tarea chica ejecutada con ponytail y ODD activos a la vez, sin que ponytail recorte un `S#` pedido ni saltee el RED de ODD, y sin que ODD convierta a ponytail en ruido.

## Tasks

- [ ] T1 (S1) — Verificar la instalación global y las seis skills. `inline`
- [x] ~~T2 (S2)~~ (retirado con el descarte) — Escribir el contrato de precedencia en `AGENTS.md`. `inline` — hecho 2026-12-15 (sección «Ponytail, ODD y RDD — quién decide qué»).
- [ ] ~~T3 (S3)~~ (descartado) — Ejecutar una tarea chica real y registrar cómo se comportaron las dos reglas. `inline`

## Log

- **L1 (verbatim)**:
  > ver la compatibilidad en el flujo de la skill ponytail en el proyecto
- **L2 (2026-11-13) — Instalado global, no por proyecto.** El usuario decidió global: `opencode plugin add @dietrichgebert/ponytail` quedó en `~/.config/opencode/opencode.json`. Contradice la recomendación de alcance por proyecto, y es su decisión.
- **L3 (2026-11-13) — Análisis de compatibilidad previo.** Leído el `skills/ponytail/SKILL.md` real: ~90% compatible. Coincide en leer el código que toca el cambio, listar callers/tests/fixtures, arreglar la causa raíz en el código compartido, dejar un test para lógica no trivial, y terminar reportando lo salteado. Dos roces reales: (a) doble autoridad de review — `/ponytail-review` frente al trámite con linaje y consentimiento de RDD; (b) volumen de tests — ODD pide un test por regla pedida, ponytail pide "un test chico". El propio SKILL.md protege el alcance: *"Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, anything the user asked for"*.
- **L4 (2026-12-15) — T2 hecho.** «continua por donde puedas continuar sin mi». Contrato escrito en `gymlab-app/AGENTS.md` como tabla: ponytail = cómo se escribe; ODD = qué entra (`S#`) y tests (un test por regla pedida; el «test chico» de ponytail es mínimo, no tope); RDD = aprobación (`/ponytail-review` y `/ponytail-audit` son consejo). Cita verificada en `skills/ponytail/SKILL.md:44` («Never cut: … anything the user asked for»). **T3 queda pendiente**: ponytail es un plugin de opencode y no está activo en la sesión de Pi; la tarea real con las dos reglas activas tiene que correr en opencode.
- **L5 (2026-12-15) — Fase descartada.** Usuario: «olvidate de ponytail, ya no es necesario, todo lo que tenga que ver con ponytail, descartalo, y documentalo que se pretendia hacer y que se ha descartado, para asi tenerlo en los registros» y «pasa esas fases a completed.md pero con una nota de que no se ha llevado a cabo». Se retiró la sección de `AGENTS.md` (escrita en `8550ba44`), la fase salió de `PLAN.md` y quedó archivada en `COMPLETED.md` como **no llevada a cabo**. T3 no se hizo. El plugin global de opencode no se tocó (fuera del repo).
