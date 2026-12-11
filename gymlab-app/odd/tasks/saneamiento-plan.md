# Saneamiento de PLAN.md — base sólida antes de seguir

Verificar el estado real de cada pendiente de `PLAN.md` contra código, docs y git; corregir la
documentación que no coincide y después arreglar las tareas una por una. Rama: `feat/logros-repetibles`.

## Specs

- **S1** — «verifica que esos cambios ya se haya implementado pero no se ha documentado, en caso de que no sea asi entonces si debemos corregirlo.»
- **S2** — «primero verifica si la tarea se ha hecho , cuando ya estemos seguro del estado del proyecto empezamos a trabajar .»
- **S3** — «cuando ya sepamos el estado del proyecto vamos arreglando tarea a tarea una por una y asi comenzamos desde una base solida»
- **S4** — Decisión del usuario (2026-12-11): los cambios de diseño sin commitear se «Commitearlos aparte primero».
- **S5** — Decisión del usuario (2026-12-11): «iOS sí se publicará» (se mantienen HealthKit y Apple; revierte la decisión de F126 del 2026-11-03 de ajustar el texto).

## Tasks

- [x] T0 (S1, S2) — Auditoría read-only de todos los pendientes de `PLAN.md`. `inline + 4 explore` · sin commit (Engram `plan/audit-2026-12-11`).
- [x] T0b (S4) — Commit aparte de la unificación del sistema de diseño. `inline` · `3f352d6e`.
- [x] T1 (S1, S5) — Corregir docs desactualizados: CHANGELOG de chapas, F148 v22→v23 y 30 tablas, F146 registrado, rutas `../odd/tasks/`, párrafo `allowBackup`, casilla de Sentry en F124, decisión iOS en F126, evidencia real de `test_f95`. `gentle-ai-worker` (context backstop) · commit `docs: sanear PLAN.md contra el estado verificado`
- [x] T2 (S3) — Alinear spec `2026-12-06-logros-repetibles-por-ciclo-design.md` y `odd/tasks/logros-repetibles.md` con el mapa aprobado 24/12 (racha-4, entreno-5-dias, formato de clave `id:once`), registrar paso 1 y abrir pasos 2/3. `inline`
- [x] T3 (S3) — Logros paso 2 (período y bloque), partido en T9a/T9b/T9c de `logros-repetibles.md`. `inline` (writer no arrancó: cwd fuera del repo) · `c4041162`, `4ccb37af`, `3ca5b377`
- [x] T4 (S3) — Logros paso 3 (`pr-10kg` evento); decisión del usuario: solo series con peso > 0. `inline` · `178ca89b`
- [ ] T5 (S3) — `test_f95.py` a verde (idioma, cola 5 vs 4, tarjetas de foto, reduced-motion). `inline`
- [ ] T6 (S3) — i18n del nombre del metal en el `aria-label` de `AchievementMedal.tsx`. `inline`
- [ ] T7 (S3) — Verificar y corregir `navy.ts` (cm→pulgadas antes de constantes métricas, reportado por WebGymLab Phase 9). `inline`
- [ ] T8 (S3) — Reestructurar `PLAN.md`: deduplicar Play/Data safety, sección «Acciones del owner», archivar F133, colapsar F100. `inline`

## Log

- **L1** (usuario, 2026-12-11): «ProyectoGymLab: revisa el archivo plan.md y teniendo en cuenta el contexto del proyecto , dime que las tareas estan bien enfocadas o necesitan ajustes, usa las skills necesarias»
- **L2** (usuario, 2026-12-11): «verifica que esos cambios ya se haya implementado pero no se ha documentado, en caso de que no sea asi entonces si debemos corregirlo. primero verifica si la tarea se ha hecho , cuando ya estemos seguro del estado del proyecto empezamos a trabajar . […] cuando ya sepamos el estado del proyecto vamos arreglando tarea a tarea una por una y asi comenzamos desde una base solida»
- **L3** (T0, evidencia): ningún pendiente está hecho sin documentar salvo F146 (WebGymLab Phase 9, commit `3a5e38f`, 63 vectores en `npm run verify`; WebGymLab no tiene CI). Doc contradictoria: CHANGELOG:11 decía «Pendiente commit» con `9b799c35` ya hecho; F148 planeaba v22 (ya usada por `achievementClaims`, F158) y 29 tablas (hay 30); la spec de logros dice que `racha-4`/`entreno-5-dias` son de una vez y usa `once:<rule-version>` (el código usa `id:once`). Línea base: `npm test` 295 archivos / 2.580 passed + 1 skipped; `test_f95` rojo con más fallas que las anotadas; DNSSEC sin DS/DNSKEY publicados.
- **L4** (decisiones): S4 → commit `3f352d6e`. S5 → iOS se publicará.
- **L5** (T1, docs · 2026-12-11): corregida la documentación desactualizada sin tocar código. CHANGELOG de chapas (commit `9b799c35`, assess medium/under_budget, sin emulador); F148 a **v23** y **30 tablas** (la auditoría cubrió 29; `achievementClaims` de F158 queda fuera de `SYNC_TABLES` y su `uid`/sync se decide en 148.2); F146 registrada con la evidencia real de la web (Phase 9, `3a5e38f`, 63 vectores en `npm run verify`, sin CI) y abierta sólo por `navy.ts` (T7); rutas de `PLAN.md` a `../odd/tasks/`; `allowBackup` marcado como resuelto en F125; casilla explícita del transporte de Sentry en F124 (bloquea «Crash logs») y decisión de S5 en F126 revirtiendo la del 2026-11-03; `test_f95` con la línea base real de 2026-12-11 y apuntando a T5.
- **L6** (T2, docs · 2026-12-11): realineadas la spec de logros y `logros-repetibles.md` con el mapa aprobado 24/12 (`PLAN.md`, «Repetición de logros — rediseño», aprobado por el usuario el 2026-12-07) y con el código; cambio solo documental, sin código, tests ni commit. Spec `2026-12-06-logros-repetibles-por-ciclo-design.md`: sección «Revisión 2026-12-11» con los cuatro tipos (período, bloque/racha, acumulación, evento), las claves reales (`id:day|week|month`, `id:run:<unit>:<inicio>:<bloque>`, `id:total:<N>`, `id:once`, `id:legacy:<N>`, evento `pr-10kg:exercise:<id>:<kg>`), los claims legacy que se conservan y siguen contando para el `×N` (nada los migra; `onceCandidates` salta los ids con política), la base acumulativa y los criterios por paso; marcadas en línea las frases superadas (`:36`, `:54`, non-goal de entrenos diarios). `logros-repetibles.md`: S6–S7, T8–T11 (paso 1 hecho en `80cc1725`, paso 2 partido en T9a–T9c por familia con copy es/en, paso 3 bloqueado por la decisión de peso corporal) y L19. Hallazgo de `entreno-90min`: **sí existe** como id (`achievements.ts:202`), target sobre `longestSessionMin` (`achievementProgress.ts:104`) y copy es/en (`es/core.ts:101`, `en/core.ts:101`); sólo falta la política repetible con la sesión más larga del día. T2 queda **sin marcar**: falta el commit.
- **L7** (decisiones, 2026-12-11): `racha-4` «Umbral fijo: 3+ sesiones por semana»; `pr-10kg` «Excluirlos del evento», y tras saber que asistidos/unilaterales no son detectables, «Solo peso > 0 (recomendado)».
- **L8** (T3/T4): paso 2 y paso 3 implementados con TDD inline; cada commit con assess committed-only medium / under_budget (sin review due). Suite final 295 archivos / 2.608 passed + 1 skipped; build limpio. `test_f95.py:511-518` (barra de `pr-10kg`) queda obsoleto por diseño → T5.
