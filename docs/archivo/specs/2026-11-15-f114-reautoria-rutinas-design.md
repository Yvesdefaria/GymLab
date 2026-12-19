> Archivado el 2026-12-18: finalizado / reemplazado por —.

# F114 — Re-autoría del contenido de las rutinas predefinidas (diseño)

> Fecha: 2026-11-15 · Estado: aprobado e implementado (2026-11-16) · Fuente: fase 114 de `PLAN.md` + mediciones de esta sesión sobre el seed real y la fuente `cambiatufisico.com`
> Antecede: F66/F67 (pulido de rutinas, `2026-09-26-f66-f67-pulido-design.md`) y F88 (clonado de predefinidas)

## Contexto

F114 quedó declarada al cerrar el pulido de F66/F67: el pulido solo **mueve** ítems entre días, no reescribe contenido. Esta fase cura el contenido de las rutinas del seed con calidad como objetivo, no cantidad.

Mediciones de esta sesión (script numérico sobre el seed real y la fuente; verificadas, no inferidas):

- Seed: **68 rutinas, 220 días, 1042 ítems, 873 ejercicios**.
- Solo **21 combos** objetivo/nivel/días son únicos. `general/principiante/3d` tiene **10 rutinas**; `volumen/intermedio/4d`, 5; `general/principiante/1d`, 5.
- **30 rutinas** con defectos mecánicos (nombre de día vs contenido, duplicados intradía, tamaños extremos, equipamiento, metadatos) y **~10 más** con defectos semánticos no detectados por el medidor (cardio falso, series `1xN`, días de 1 ítem).
- **28 casos** de ejercicios duplicados dentro del mismo día en 10 rutinas (r43, r45, r55, r60, r63–r68).
- **3 metadatos** que mienten: r1 dice “6 días” y tiene 3; r59 dice “4” y tiene 3; r69 dice “3” y tiene 2.
- **Casa**: 0 rutinas sin equipo de gimnasio; 3 rutinas de casa con material (r19, r23, r25), todas de 1 día.
- **Cardio**: r49, r51 y r53 tienen contenido idéntico (1 ítem de gemelo de pie por día); el catálogo tiene 9 ejercicios de cardio real sin usar.
- **Matriz**: 30/75 combos con días exactos; 70/75 relajando solo días. Los 5 faltantes son `general/avanzado`.
- **i18n estático**: 68/68 rutinas, 220/220 días, 873/873 ejercicios, 36/36 guías, 6/6 papers y 2711/2711 claves de UI.
- **i18n runtime**: fugas en clones de rutina, tarjeta para compartir y comparador de sesiones.

La fuente `cambiatufisico.com/content/rutinas` tiene **80 artículos** en tres formatos (tablas markdown, tablas HTML y listas). Las rutinas de cardio tienen fuente en `content/entrenamiento/ejercicio-cardiovascular` (HIIT, LISS, Tabata, bici).

## Decisiones aprobadas por el usuario

1. **Opción B**: curaduría con fuente y consolidación. No se llena la matriz 75/75; se prioriza calidad.
2. **Mismo nombre o combo no implica duplicado.** Se midió el solapamiento real: r13/r61, r14/r62, r15/r63, r12/r66 y r8/r32 son rutinas distintas (0.17–0.75). No se borran: se diferencian con nombre y estructura.
3. **No se elimina ninguna rutina.** No hay fusiones ni borrados en esta fase; se reconstruye y se diferencia. Esto evita workouts huérfanos y no rompe `basedOnId`.
4. **“Sin material” = sin equipo de gimnasio.** Se permite peso corporal, parque (barra de dominadas), mobiliario (banco, silla, mesa), mancuernas, banco, bandas y carga improvisada (botellas, mochila). No se usan máquinas, poleas ni barra olímpica.
5. **Una sola categoría “Casa”** con cuatro rutinas: dos de principiante (peso corporal y mancuernas), una de intermedio y una de avanzado. Las express de casa (r19, r23, r25) quedan como extras de 1 día.
6. **i18n obligatorio**: toda rutina y todo día existen en ES y EN. Se arreglan las fugas de runtime.

## Criterio de calidad (9 reglas, ejecutables como test)

1. **Veraz**: título, descripción, `daysCount` y nombres de día coinciden con el contenido.
2. **Completo**: cada día cubre los grupos que su nombre promete; días de fuerza 4–8 ítems; full body con empuje + tirón + pierna.
3. **Sin duplicados** del mismo ejercicio dentro de un día.
4. **Equipamiento coherente** con la categoría:
   - `casa`: sin `barra`, `polea` ni `máquina`.
   - `gimnasio`: sin restricción.
5. **Números sanos**: series 2–5, reps 1–30, descanso coherente. Excepciones declaradas por programa: 5×5, 5/3/1, Smolov, Tabata.
6. **Con fuente**: artículo verificado o definición canónica del programa. Si no hay fuente, se documenta como autoría propia y se valida con las reglas 1–5.
7. **Distinta**: dos rutinas del mismo combo deben tener nombre y estructura distintos. Si el nombre no describe la estructura, se renombra.
8. **i18n completo**: `ROUTINES_EN` cubre todos los slugs y `ROUTINE_DAYS_EN` todos los ids de día; sin claves huérfanas.
9. **Sin referencias muertas**: días e ítems de rutinas reconstruidas conservan sus ids cuando el slot existe, para no orfanar `workouts.routineDayId`.

## Cobertura objetivo

| Lugar | Principiante | Intermedio | Avanzado |
|---|---|---|---|
| Casa | r10 (full body 3d, mancuernas) y r28 (peso corporal 3d) | r40 (mancuernas 3d) | r41 (calistenia 4d) |
| Gimnasio | cobertura actual consolidada | idem | idem |

Las rutinas de casa usan solo ejercicios con equipamiento `peso corporal`, `otro`, `mancuernas`, `banco` o `banda`. La descripción ES/EN explica las sustituciones (parque, mobiliario, botellas).

## Disposición del catálogo

Códigos: **C** conservar contenido (solo metadata/i18n si hace falta) · **R** reconstruir desde fuente · **D** diferenciar (nombre/estructura + corrección) · **N** nueva (no se crea ninguna).

| ID | Slug | Nivel/días | Disp. | Fuente / nota |
|---|---|---|---|---|
| 1 | ppl-volumen | volumen/intermedio/3d | C | Canónico PPL; corregir descripción “6 días” |
| 4 | 5x5-stronglifts | fuerza/principiante/2d | C | `rutina-5x5-fuerza-stronglifts-y-madcow.md` |
| 5 | ppl-definicion | definicion/intermedio/3d | C | Canónico PPL |
| 6 | bro-split | volumen/avanzado/5d | C | Canónico |
| 7 | starting-strength | fuerza/principiante/2d | C | `rutina-starting-strength-guia.md` |
| 8 | torso-pierna | volumen/intermedio/4d | C | `rutinas-torso-pierna.md` |
| 9 | volumen-4-dias | volumen/intermedio/4d | D | Renombrar “Split 4 días (Weider)” |
| 10 | casa-3-dias | general/principiante/3d | R | `rutinas-pesas-casa.md` (3 días) |
| 11 | tiron-empuje | volumen/intermedio/2d | C | `rutina-de-tiron-empujon.md` (verificar) |
| 12 | mujer-full-3d | general/principiante/3d | D | “Mujer Full Body 3 días — A/B/C”; 3 sesiones distintas |
| 13 | mujer-2d | general/principiante/2d | D | “Mujer 2 días — Superior/Inferior” |
| 14 | mujer-3d | general/principiante/3d | D | “Mujer 3 días — Superior/Inferior/Full” |
| 15 | mujer-4d | volumen/intermedio/4d | D | “Mujer 4 días — Superior/Inferior ×2” |
| 16 | gluteos-3d | general/principiante/3d | C | Autoría propia |
| 17 | 531-wendler | fuerza/avanzado/4d | C | `rutina-de-fuerza-jim-wendler.md` |
| 18 | pecho-15 | general/principiante/1d | C | Autoría propia |
| 19 | espalda-casa | general/principiante/1d | C | Autoría propia; express de casa |
| 20 | abs-principiante | general/principiante/1d | C | Autoría propia |
| 21 | pierna-express | definicion/intermedio/1d | C | Autoría propia |
| 22 | gluteo-express | general/principiante/1d | C | Autoría propia |
| 23 | fullbody-20 | general/principiante/1d | C | Autoría propia; express de casa |
| 24 | brazos-hombros | volumen/intermedio/1d | C | Autoría propia |
| 25 | cardio-core | resistencia/principiante/1d | C | Autoría propia; express de casa |
| 26 | full-body-3d | general/principiante/3d | R | `rutinas-full-body.md`; completar Full B |
| 27 | upper-lower-4d | volumen/principiante/4d | C | Canónico |
| 28 | casa-sin-equipo | general/principiante/3d | R | “Casa — Peso corporal 3 días”; parque/mobiliario |
| 29 | phul | volumen/intermedio/4d | C | Canónico |
| 30 | nsuns-531 | fuerza/intermedio/5d | C | Canónico |
| 31 | ppl-6d-pierna-doble | volumen/intermedio/6d | C | Canónico |
| 32 | torso-pierna-5d | volumen/intermedio/5d | C | `rutinas-torso-pierna.md` |
| 33 | gzclp | fuerza/avanzado/4d | R | Canónico; T3 con 3×15+, no 5×3 |
| 34 | smolov-jr-banca | fuerza/avanzado/3d | C | Canónico |
| 35 | sheiko-intermediate | fuerza/avanzado/4d | C | Canónico |
| 36 | gluteos-pierna-4d | general/principiante/4d | C | Autoría propia |
| 37 | bikini-prep-5d | definicion/principiante/5d | C | Autoría propia |
| 38 | hiit-20min | resistencia/principiante/3d | R | Cardio real; fuente HIIT |
| 39 | couch-to-5k | resistencia/principiante/3d | R | C25K canónico; días de carrera reales |
| 40 | calistenia-principiante | general/principiante/3d | D | “Casa — Mancuernas 3 días (intermedio)”; nivel intermedio |
| 41 | calistenia-avanzada | fuerza/avanzado/4d | R | “Casa — Calistenia avanzada 4 días”; parque |
| 42 | definicion-muscular-simple | definicion/intermedio/3d | R | `rutinas-definicion-grupos-musculares.md` (verificar) |
| 43 | definicion-avanzada-3-meses | definicion/avanzado/5d | R | `rutina-definicion-avanzada-3-meses.md` |
| 44 | definicion-6-dias | definicion/intermedio/6d | R | `definicion-muscular-seis-dias.md` (tablas HTML) |
| 45 | definicion-pesas-cardio | definicion/avanzado/3d | R | `rutina-definicion-pesas-cardio.md` |
| 46 | definicion-altos-kilajes-cardio | definicion/avanzado/5d | R | `rutina-definicion-altos-kilajes.md` |
| 47 | choque-tiron-empujon | definicion/avanzado/5d | R | `rutina-de-choque-alta-frecuencia.md` |
| 48 | entrenamiento-espartano | volumen/avanzado/3d | R | `entrenamiento-espartano.md` |
| 49 | cardio-perder-grasa | resistencia/principiante/3d | R | “Cardio mixto”; fuente cardio |
| 50 | hiit-guia-completa | resistencia/intermedio/3d | R | `guia-de-entrenamiento-hitt.md` |
| 51 | cardio-liss | resistencia/principiante/3d | R | `cardio-liss-baja-intensidad-larga-duracion.md` |
| 52 | metodo-tabata | resistencia/avanzado/3d | R | `metodo-tabata.md` |
| 53 | bicicleta-aire | resistencia/intermedio/3d | R | “Air Bike — HIIT/Tabata”; fuente bici |
| 54 | tenis-padel | fuerza/intermedio/3d | R | `rutina-de-entrenamiento-para-tenis-padel.md` |
| 55 | boxeo-fuerza | fuerza/intermedio/3d | R | `entrenamiento-de-fuerza-para-boxeadores…md` |
| 56 | pesas-ciclismo | resistencia/intermedio/3d | R | `rutina-pesas-ciclismo.md` |
| 57 | pesas-corredores | resistencia/principiante/2d | R | `rutina-pesas-corredores-atletismo.md` |
| 58 | baloncesto | fuerza/intermedio/4d | R | `rutina-dieta-baloncesto.md` |
| 59 | natacion | fuerza/intermedio/3d | R | `rutina-dieta-natacion.md` |
| 60 | futbol-fuerza-velocidad | fuerza/intermedio/4d | R | `rutina-futbol.md` |
| 61 | mujer-2dias | general/principiante/2d | D | “Mujer 2 días — Full Body A/B” |
| 62 | mujer-3dias | general/intermedio/3d | D | “Mujer 3 días — Empuje/Tirón/Pierna” |
| 63 | mujer-4dias-empuje-tiron | volumen/intermedio/4d | D | “Mujer 4 días — Empuje/Tirón + Glúteo” |
| 64 | mujer-5dias | volumen/avanzado/5d | R | Corregir día de 2 ítems y día de 11 |
| 65 | mujer-6dias | volumen/avanzado/6d | R | Corregir duplicados y grupos fuera de día |
| 66 | mujer-fullbody | general/principiante/3d | D | “Mujer Full Body 3 días — Circuito”; limpiar duplicados |
| 67 | mujer-principiante-3dias | general/principiante/3d | R | Corregir grupos fuera de día |
| 68 | mujer-torso-pierna-superseries | general/intermedio/4d | R | `rutina-con-superseries-musculos-antagonistas.md` (verificar) |
| 69 | mujer-gluteos-tonificados | general/intermedio/2d | R | “Glúteos 2 días — Fuerza”; corregir día 2 |
| 70 | mujer-circuito | general/principiante/3d | D | “Circuito mujer 3 días”; limpiar duplicados |

## Contrato i18n

- `ROUTINES_EN` se indexa por `slug`; los slugs **no cambian** (salvo que se acuerde lo contrario), para no romper URLs ni `basedOnId`.
- `ROUTINE_DAYS_EN` se indexa por `id` de día. Las rutinas reconstruidas **reutilizan los ids de día existentes**; si se agrega un día, se le asigna un id nuevo y su clave EN.
- Toda rutina o día nuevo o renombrado actualiza ES y EN en el mismo commit.
- Test nuevo `i18nCatalog.test.ts`: cobertura 100% de slugs e ids, y cero claves huérfanas.
- Fugas de runtime (T0):
  - `localizeRoutine` resuelve por `slug` y, si no hay clave, por `basedOnId` contra el seed; traduce solo si el título/descripción del clon siguen iguales a los del origen (si el usuario los editó, se respeta su texto).
  - Los días clonados guardan `basedOnDayId` y `localizeRoutineDay` lo usa con la misma regla.
  - `useRoutineDraft.save` conserva `basedOnId` (hoy lo pierde al guardar).
  - `useSessionPhotoData` y `SessionComparison` pasan el título por `localizeRoutine`.

## Paquetes de trabajo (un commit cada uno)

- **T0 — i18n runtime**: clon traducible, `basedOnId`/`basedOnDayId` persistidos, tarjeta y comparador localizados. TDD: clonar → cambiar idioma → título y días traducidos; editar el título → se respeta el texto del usuario.
- **T1 — Criterio y línea base**: `tests/unit/domain/seedQuality.test.ts` con las 9 reglas; medición inicial; actualizar `routineResolution.test.ts` para que la matriz sea medición, no objetivo.
- **T2 — Anexo y fuentes**: por cada rutina R/D, verificar la fuente (archivo, tabla o lista) y dejar la tabla `rutina → fuente → mapeo de ejercicios` en `odd/tasks/f114-*.md`.
- **T3 — Reconstrucción**: definición (r42–r48), deportes (r55–r60), mujer (r12–r15, r61–r69), full body (r26), cardio (r38, r39, r49–r53), GZCLP (r33). Un commit por bloque.
- **T4 — Diferenciación**: nombres y descripciones de r9, r12–r15, r40, r61–r63, r66, r69, r70; sin borrar rutinas.
- **T5 — Casa**: r10 (principiante, mancuernas), r28 (principiante, peso corporal/parque), r40 (intermedio, mancuernas), r41 (avanzado, calistenia). Descripciones con sustituciones.
- **T6 — Cierre**: `SEED_VERSION` 24, claves EN, fences actualizados, CHANGELOG, prueba de re-siembra con datos existentes en emulador.

Orden: T0 → T1 → T2 → T3 → T4 → T5 → T6.

## Riesgos

- **Re-siembra**: el bump de `SEED_VERSION` borra y recrea catálogo y datos base preservando rutinas custom. Se prueba con datos existentes en emulador.
- **Ids de día**: se reutilizan para no orfanar `workouts.routineDayId`. Los ítems de rutinas reconstruidas se reasignan; no se referencian fuera del seed.
- **Clones de usuarios**: se conservan; la localización por `basedOnId` solo aplica si el usuario no editó el texto.
- **Fuentes**: las marcadas “verificar” se confirman en T2 antes de reconstruir; si un artículo no alcanza, se documenta como autoría propia.
- **Cardio**: el modelo actual representa cardio como ítems de ejercicio, no como duración. Se usan los ejercicios de cardio del catálogo y la duración queda en la descripción.

## Fuera de alcance

- Llenar la matriz 75/75 con rutinas nuevas.
- Reclasificar `otro` ni ampliar `EQUIPMENT_OPTIONS` (F115).
- Sustitución automática por equipamiento faltante (F116).
- Cambios de flujo del planificador u onboarding (F117).
- Cambios de UI más allá de los títulos/descripciones de catálogo y las fugas de i18n de T0.
