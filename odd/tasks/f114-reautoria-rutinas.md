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
- [x] **T3** — Reconstrucción desde fuente: definición, deportes, mujer, full body, cardio, GZCLP. Commits `2f682ee9`…`7926b69a`.
- [x] **T4** — Diferenciación de nombres y estructura (19 rutinas). Commit `dec3e3af`.
- [x] **T5** — Casa: r10, r28, r40, r41. Commit `9af53062`.
- [x] **T6** — Cierre: `SEED_VERSION` 24, claves EN, fences, CHANGELOG, re-siembra en emulador. Commit `89f8580d`.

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
- **L16 (T3, r45)** — Definición de Pesas y Cardio reconstruida desde la fuente: 3 días (piernas, torso, fullbody), 21 ítems, superseries A/B/C/D con 90 s y progresión 1-3 + descarga en semana 4. Se agregó r45 a exentos de números (accesorios de 1 serie). Baseline −7. Commit `e5355c1d`.
- **L17 (T3, r46)** — Altos Kilajes y Cardio reconstruida: 5 días, 30 ítems, fuerza 4×6-8 y 3×8-10 con *, aeróbico continuo e intervalos; se corrigieron los ejercicios cruzados. Baseline −3. Commit `0b5c41a9`.
- **L18 (T3, r47)** — Choque Tirón-Empujón reconstruida: ABCAB, 42 ítems, días 4/5 con variación de ejercicios (no copias), superserie press francés + press cerrado. Exención de tamaño por la superserie. Baseline −2. Commit `e84ed4cd`.
- **L19 (T3, r48)** — Espartano reconstruido: 3 días con biseries/triseries, 22 ítems, 8 series en los bloques principales, 45/90/120 s de descanso; exento de números y tamaño. Baseline −2. Commit `2d6e9141`.
- **L20 (T3, r42)** — Definición por Grupos Musculares reconstruida y renombrada: 3 días (pectorales+espalda, piernas, hombros+brazos), 22 ítems, series de 6 y altas de 15-20, biseries en pierna y brazos. Baseline −19 (eran los `1xN`). Commit `a6cf3725`.
- **L21 (T3, deportes)** — Bloque deportes reconstruido: r54 tenis/pádel (16 ítems, cargadas y press inclinado), r55 boxeo (19 ítems por criterio; el artículo no trae rutina), r56 ciclismo (full-body de 11 movimientos × 3 días), r57 corredores (10 ítems), r58 baloncesto (2 upper + 2 lower), r59 natación (full-body de 14 movimientos × 3 días) y r60 fútbol (2 upper + 2 lower). Se quitaron la plancha duplicada de r55 y los defectos de tamaño de r56/r59. Baseline: **63 defectos**. Commits `f9d02000` y `7c6a6962`.
- **L22 (T3, mujer)** — Bloque mujer reconstruido: r61 Full Body A/B, r62 Empuje/Tirón/Pierna, r63 Empuje/Tirón + Glúteo, r64 5 días (pierna, pecho/hombro, full body, glúteo/femoral, espalda/brazos), r65 6 días, r66 circuito full body, r67 principiante 3 días, r68 torso/pierna con superseries y r69 glúteos 2 días. Se eliminaron duplicados, ejercicios cruzados y días de 2 ítems. r61/r62/r64/r65 quedan exentas de la regla de grupos consecutivos por ser full-body/PPL. Baseline: **21 defectos**. Build limpio, suite 259/2344 + 1 skip; assessment `medium`. Commit `8da1d2f6`.
- **Estado T3** — Definición, deportes, mujer, full body/cardio y GZCLP completos. Baseline de calidad: 0 defectos.
- **L23 (T3, full body/cardio)** — r26 full-body 3 días (rutina avanzada de la fuente), r33 GZCLP canónico (T1 5×3, T2 3×10, T3 3×15+), r38 HIIT 20 min, r39 C25K con carrera real, r49 cardio mixto, r50 HIIT progresivo 3 niveles, r51 LISS, r52 Tabata y r53 Air Bike. Baseline: 19. Commit `7926b69a`.
- **L24 (T5, casa + cierre de defectos)** — r10 full body con mancuernas, r28 peso corporal/parque, r40 mancuernas intermedio y r41 calistenia avanzada; sin `barra`/`polea`/`maquina`. Se corrigió el mapeo de hip thrust (id 34, no el peso muerto sumo 35), se agregaron bíceps a r28/r41, tríceps a r11, plancha de r15 a 30 reps y la descripción de r1 a 3 días. **Baseline: 0.** Commit `9af53062`.
- **L25 (T4, diferenciación)** — 16 rutinas renombradas/redescritas en ES/EN para que el nombre describa la estructura: Weider 4 días, mujer superior/inferior/full, PPL, empuje/tirón + glúteo, circuito, LISS, Tabata, HIIT progresivo, Air Bike y cardio mixto. Commit `dec3e3af`.
- **L26 (T6, cierre)** — `SEED_VERSION` 24; CHANGELOG con la entrada de F114. Fences de `routineResolution` medidas: **30/75 exactos y 70/75 relajando días**, sin cambios. Emulador Pixel_10: app monta (`root children 1`), 0 `pageerror`, 68 rutinas predefinidas, `seedVersion 24`; upgrade simulado v23→v24 con una rutina custom: 68 predefinidas + custom preservada. Commit `89f8580d`.
- **Estado F114** — Completada. Catálogo curado, casa en 3 niveles, i18n de clones y 0 defectos de calidad. Suite 259/2344 + 1 skipped; build limpio.
- **Cierre de sesión (2026-11-16)** — Resumen completo, commits y pendientes en `odd/tasks/sesion-2026-11-16-f114.md`.
- **L27 (114.7, 2026-12-03)** — Handoff sincronizado: se retiró el «Próximo: T3» ya completado. No se tocaron contenido, semilla ni tareas.
- **Próximo** — Ninguno dentro de F114. El estado vigente y los pendientes externos (push/PR, teléfono físico, F117) están en `odd/tasks/sesion-2026-11-16-f114.md`.
