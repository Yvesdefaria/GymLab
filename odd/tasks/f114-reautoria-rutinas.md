# F114 — Re-autoría del contenido de las rutinas predefinidas

Objetivo: subir la calidad del catálogo de rutinas (contenido, cobertura de casa, niveles e i18n) sin aumentar la cantidad. Spec de diseño: `docs/superpowers/specs/2026-11-15-f114-reautoria-rutinas-design.md`.
Branch: `main` · Entrega: commits work-unit, sin push · Runner: `npm test` + `npm run build`.

## Specs

- **S1** — Prioridad: calidad, no cantidad. Texto del usuario: «no quiero mas cantidad(68), ahora quiero calidad».
- **S2** — Auditar las rutinas y corregir las que están incompletas o no cumplen lo que dicen, verificando fuentes. Texto del usuario: «auditar las rutinas en busqueda de fallos a nivel de que esten imcompletas o que no cumplan con lo que dicen ... o se fusionan con otras para conseguir una completa, o bien sin necesidad de fusionar, completarlas, verificando fuentes».
- **S3** — No fusionar ni borrar por nombre o combo: se diferencian. Texto del usuario: «que una rutina se llame igual no significa que sea la misma, tenlo en cuanta, ademas haz que se diferencien».
- **S4** — «Sin material» = sin equipo de gimnasio; vale parque, mobiliario y botellas. Texto del usuario: «sin equipo me refiero a sin maquinas, ya que la mayoria de los otros ejercicios que necesitan de una barra de dominadas o mancuernas se puede sustituir con el parque o por botellas de agua ... no es tan estricto».
- **S5** — Mancuernas, banco y banda sí entran en casa. Texto del usuario: «mancuernas, banco ni banda si podria entrar,».
- **S6** — Cobertura de casa y por nivel. Texto del usuario: «verifica que haya para hacer en casa, tanto con material o sin, y tambien teniendo en cuenta el nivel del usuario, principiante , medio, etc».
- **S7** — i18n completo ES/EN en título y todo lo visible. Texto del usuario: «necesito que el titulo y todo lo que no este en varios idiomas lo este (i18n), ya que cuando cambias de ingles a español o viceversa , el titulo y no se si algo mas no cambian».
- **S8** — Una sola categoría «Casa» (opción A): 4 rutinas (2 principiantes, 1 intermedio, 1 avanzado). Texto del usuario: «A».
- **S9** — Criterio de calidad de 9 reglas (ver spec). Ninguna rutina se borra; se reconstruye o se diferencia.
- **S10** — Slugs estables; ids de día reutilizados para no orfanar `workouts.routineDayId`. `SEED_VERSION` se bumpea una sola vez, en T6.

## Tasks

- [x] **T0** — i18n runtime: clon traducible (`basedOnId`/`basedOnDayId`), `basedOnId` persistido, tarjeta de compartir y comparador localizados. Commit: `d67693fc`.
- [x] **T1** — Test de calidad con baseline (9 reglas) + test de cobertura i18n. Commit: `593dcccd`.
- [x] **T2** — Anexo rutina → fuente → mapeo de ejercicios (68 filas) + diccionario del bloque definición. Commit: `01161a76`.
- [ ] **T3** — Reconstrucción desde fuente: definición, deportes, mujer, full body, cardio, GZCLP. En curso: r43 (`2f682ee9`); faltan r42, r44–r48 y los demás bloques. Commit:
- [ ] **T4** — Diferenciación de nombres y estructura (19 rutinas). Commit:
- [ ] **T5** — Casa: r10, r28, r40, r41. Commit:
- [ ] **T6** — Cierre: `SEED_VERSION` 24, claves EN, fences, CHANGELOG, re-siembra en emulador. Commit:

## Log

- **L1 (2026-11-15)** — Pedido original: «vamos a hacer f114».
- **L2** — «la verdad es que es una fase que lleva tiempo apartada, aun siendo necesaria ... me gustaria que explorases todo lo necesario para tener contexto y ahi me guies sobre las mejores opciones ... consultame antes de cualquier cambio».
- **L3** — «no quiero mas cantidad(68), ahora quiero calidad».
- **L4** — Decisión: opción B (curaduría con fuente + consolidación), con cobertura de casa y niveles.
- **L5** — Corrección: mismo nombre/combo no implica duplicado; diferenciar en vez de fusionar.
- **L6** — Aclaración: «sin material» = sin máquinas; parque, mobiliario y botellas valen.
- **L7** — Aclaración: mancuernas, banco y banda sí entran.
- **L8** — Decisión: opción A, una sola categoría Casa.
- **L9** — Aprobación: «bien dale». Spec commiteada en `bbf1984f`.
- **Mediciones** — 68 rutinas, 220 días, 1042 ítems; 30 con defectos mecánicos, ~10 semánticos; 28 duplicados intradía; 3 metadatos falsos; 0 rutinas de casa sin gimnasio; i18n estático 100%, fugas en runtime.
- **L10 (T0)** — Clon de rutina localizado por `basedOnId`/`basedOnDayId`; `basedOnId` ya no se pierde al guardar; tarjeta de compartir, comparador, historial y detalle de sesión localizan rutina y ejercicios. Test `routineLocalizeClone` (4 casos). Build limpio, suite 257/2339 + 1 skip. Assessment nativo: `medium`, `review_due: false`. Commit `d67693fc`.
- **L11 (T1)** — Test `seedQuality` con baseline de 117 defectos (ratchet) y `catalogCoverage` (100% ES/EN, sin huérfanas). Build limpio, suite 259/2344 + 1 skip. Assessment nativo: `medium`, `review_due: false`. Commit `593dcccd`.
- **L12 (T2)** — Anexo `odd/tasks/f114-anexo-fuentes.md`: inventario de las 68 rutinas (disposición y confianza de fuente) + diccionario curado del bloque definición (r42–r48) + reglas de mapeo. Los bloques deportes, mujer, casa y cardio quedan para T3. Commit `01161a76`.
- **L13 (F117)** — Deuda de recomendación del onboarding documentada en F117: matcher, prioridad casa/calidad/duración, clon vs referencia, fences de cobertura. No se decide en F114.
- **L14 (T3, r43)** — Definición Avanzada 3 Meses reconstruida desde la fuente (opción A, 5 días, 34 ítems): día 1 pecho+abdomen, día 2 espalda+abdomen, día 3 hombro+pierna, día 4 bíceps+pecho, día 5 tríceps+espalda; cardio en descripción. Se quitó el duplicado interno y el día de 2 ítems. Baseline baja a 116 entradas (r43) y suma 3 de tamaño reales (r45 d1/d2, r46 d2) por una regla de cardio más precisa. Build limpio, suite 259/2344 + 1 skip. Assessment nativo: `medium`, `review_due: false`. Commit `2f682ee9`.
- **L15 (T3, r44)** — Definición 6 Días reconstruida desde la fuente (HTML): 3 días de pesas (pecho/tríceps, espalda/bíceps, piernas/hombros) + 3 de abdomen y cardio con cinta; se corrigieron los ejercicios cruzados y el `restSec: 0`. Regla de números exime días de cardio. Baseline baja 4 entradas (r44). Build limpio, suite 259/2344 + 1 skip. Assessment nativo: `medium`, `review_due: false`. Commit `9477d05f`.
- **Próximo** — T3: reconstruir definición (r42–r48) desde fuente, con el diccionario del anexo. Después T4 (diferenciación), T5 (casa) y T6 (cierre).
