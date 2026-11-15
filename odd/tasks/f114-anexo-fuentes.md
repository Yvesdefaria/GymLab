# F114 — Anexo de fuentes y mapeo de ejercicios

> T2 de F114. Inventario de las 68 rutinas contra su fuente y diccionario de mapeo
> `nombre de la fuente → ejercicio del catálogo`. El mapeo se completa por bloque en
> T3, al reconstruir cada rutina; acá viven las reglas y los verificados.

Fuente: `C:/Users/Yves De Faria/Desktop/cambiatufisico.com/content/` (artículos de
`rutinas/`, `entrenamiento/ejercicio-cardiovascular/`, `por-musculo/`).
Catálogo: `src/data/seed/exercises.ts` (52 curados) + `src/data/seed/exercisesExtra/`
(821 ampliados).

## Confianza de la fuente

- **V** — verificada: leí el artículo y su tabla/lista coincide con la identidad de la rutina.
- **C** — canónica: no está en la fuente; se valida contra la definición estándar del programa.
- **P** — propia: rutina de autoría de la app; se valida con las reglas 1–5 y 7 del criterio.
- **?** — candidata: el artículo existe pero falta verificar el mapeo día por día en T3.

## Inventario de las 68 rutinas

| ID | Slug | Disp. | Fuente | Conf. |
|---|---|---|---|---|
| 1 | ppl-volumen | C | PPL canónico; corregir descripción “6 días” | C |
| 4 | 5x5-stronglifts | C | `rutinas-de-fuerza/rutina-5x5-fuerza-stronglifts-y-madcow.md` | V |
| 5 | ppl-definicion | C | PPL canónico | C |
| 6 | bro-split | C | Weider/bro split canónico | C |
| 7 | starting-strength | C | `rutinas-de-fuerza/rutina-starting-strength-guia.md` | V |
| 8 | torso-pierna | C | `rutinas-de-definicion/rutinas-torso-pierna.md` | V |
| 9 | volumen-4-dias | D | Split Weider canónico; renombrar | C |
| 10 | casa-3-dias | R | `rutinas-de-volumen/rutinas-pesas-casa.md` (3 días) | V |
| 11 | tiron-empuje | C | `rutinas-de-volumen/rutina-de-tiron-empujon.md` | ? |
| 12 | mujer-full-3d | D | Autoría propia; 3 sesiones A/B/C | P |
| 13 | mujer-2d | D | Autoría propia; superior/inferior | P |
| 14 | mujer-3d | D | Autoría propia; superior/inferior/full | P |
| 15 | mujer-4d | D | Autoría propia; superior/inferior ×2 | P |
| 16 | gluteos-3d | C | Autoría propia; foco glúteo | P |
| 17 | 531-wendler | C | `rutinas-de-fuerza/rutina-de-fuerza-jim-wendler.md` | V |
| 18 | pecho-15 | C | Autoría propia; express | P |
| 19 | espalda-casa | C | Autoría propia; express casa | P |
| 20 | abs-principiante | C | Autoría propia; express | P |
| 21 | pierna-express | C | Autoría propia; express | P |
| 22 | gluteo-express | C | Autoría propia; express | P |
| 23 | fullbody-20 | C | Autoría propia; express casa | P |
| 24 | brazos-hombros | C | Autoría propia; express | P |
| 25 | cardio-core | C | Autoría propia; express casa | P |
| 26 | full-body-3d | R | `rutinas-en-principiantes/rutinas-full-body.md` | V |
| 27 | upper-lower-4d | C | Upper/Lower canónico | C |
| 28 | casa-sin-equipo | R | `rutinas-pesas-casa.md` + calistenia; peso corporal/parque | P |
| 29 | phul | C | PHUL canónico | C |
| 30 | nsuns-531 | C | nSuns 5/3/1 LP canónico | C |
| 31 | ppl-6d-pierna-doble | C | PPL 6 canónico | C |
| 32 | torso-pierna-5d | C | `rutinas-torso-pierna.md` + 5.º día | V |
| 33 | gzclp | R | GZCLP canónico; T3 3×15+ | C |
| 34 | smolov-jr-banca | C | Smolov Jr canónico | C |
| 35 | sheiko-intermediate | C | Sheiko canónico | C |
| 36 | gluteos-pierna-4d | C | Autoría propia; foco glúteo | P |
| 37 | bikini-prep-5d | C | Autoría propia; bikini | P |
| 38 | hiit-20min | R | `entrenamiento/ejercicio-cardiovascular/guia-de-entrenamiento-hitt.md` | ? |
| 39 | couch-to-5k | R | C25K canónico + cardio | C |
| 40 | calistenia-principiante | D | Casa mancuernas 3d (intermedio) | P |
| 41 | calistenia-avanzada | R | Casa calistenia 4d (avanzado); parque | P |
| 42 | definicion-muscular-simple | R | `rutinas-de-definicion/rutinas-definicion-grupos-musculares.md` | ? |
| 43 | definicion-avanzada-3-meses | R | `rutinas-de-definicion/rutina-definicion-avanzada-3-meses.md` | V |
| 44 | definicion-6-dias | R | `rutinas-de-definicion/definicion-muscular-seis-dias.md` | V |
| 45 | definicion-pesas-cardio | R | `rutinas-de-definicion/rutina-definicion-pesas-cardio.md` | V |
| 46 | definicion-altos-kilajes-cardio | R | `rutinas-de-definicion/rutina-definicion-altos-kilajes.md` | V |
| 47 | choque-tiron-empujon | R | `rutinas-de-definicion/rutina-de-choque-alta-frecuencia.md` | V |
| 48 | entrenamiento-espartano | R | `rutinas-de-definicion/entrenamiento-espartano.md` | V |
| 49 | cardio-perder-grasa | R | `entrenamiento/ejercicio-cardiovascular/` (mixto) | ? |
| 50 | hiit-guia-completa | R | `entrenamiento/ejercicio-cardiovascular/guia-de-entrenamiento-hitt.md` | V |
| 51 | cardio-liss | R | `entrenamiento/ejercicio-cardiovascular/cardio-liss-baja-intensidad-larga-duracion.md` | V |
| 52 | metodo-tabata | R | `rutinas-de-definicion/metodo-tabata.md` | V |
| 53 | bicicleta-aire | R | `entrenamiento/ejercicio-cardiovascular/bicicleta-para-perder-grasa.md` | ? |
| 54 | tenis-padel | R | `rutinas-deportes/rutina-de-entrenamiento-para-tenis-padel.md` | V |
| 55 | boxeo-fuerza | R | `rutinas-deportes/entrenamiento-de-fuerza-para-boxeadores…md` | ? |
| 56 | pesas-ciclismo | R | `rutinas-deportes/rutina-pesas-ciclismo.md` | ? |
| 57 | pesas-corredores | R | `rutinas-deportes/rutina-pesas-corredores-atletismo.md` | ? |
| 58 | baloncesto | R | `rutinas-deportes/rutina-dieta-baloncesto.md` | ? |
| 59 | natacion | R | `rutinas-deportes/rutina-dieta-natacion.md` | ? |
| 60 | futbol-fuerza-velocidad | R | `rutinas-deportes/rutina-futbol.md` | ? |
| 61 | mujer-2dias | D | Autoría propia; full body A/B | P |
| 62 | mujer-3dias | D | Autoría propia; PPL | P |
| 63 | mujer-4dias-empuje-tiron | D | Autoría propia; empuje/tirón + glúteo | P |
| 64 | mujer-5dias | R | Autoría propia; corregir tamaños/duplicados | P |
| 65 | mujer-6dias | R | Autoría propia; corregir grupos fuera de día | P |
| 66 | mujer-fullbody | D | Autoría propia; circuito 3d | P |
| 67 | mujer-principiante-3dias | R | Autoría propia; corregir grupos fuera de día | P |
| 68 | mujer-torso-pierna-superseries | R | `rutinas-de-volumen/rutina-con-superseries-musculos-antagonistas.md` | ? |
| 69 | mujer-gluteos-tonificados | R | Autoría propia; glúteos 2d fuerza | P |
| 70 | mujer-circuito | D | Autoría propia; circuito 3d | P |

## Reglas de mapeo

1. **Curados primero.** Los 52 ejercicios con id 1–52 tienen nombre y slug curados; si el nombre de la fuente coincide, se usa ese id.
2. **Normalización.** Sin acentos, minúsculas, sin paréntesis; se comparan tokens; se ignoran `de/la/el/con/en/…`.
3. **Equipo.** Un ejercicio de casa no puede mapear a `barra`, `polea` o `maquina`. Si la fuente pide máquina y la rutina es de casa, se busca el equivalente con `mancuernas`, `banda` o `peso corporal`.
4. **Series/reps.** La fuente manda: `4 x 12,10,8,8` se modela como `targetSets: 4`, `targetReps: 12` (la primera serie) y se anota la progresión en la descripción del día si aplica. El modelo actual no guarda reps por serie.
5. **Cardio.** Se usan los ejercicios de cardio del catálogo (cinta, trote, bici, elíptica); la duración va en la descripción, no en `targetReps`.
6. **Sin fuente clara.** Se documenta como autoría propia y se valida con el criterio (9 reglas); no se inventa una fuente.

## Diccionario del bloque Definición (r42–r48)

Verificado contra los artículos de `rutinas-de-definicion/`. El mapeo por día se
completa en T3.

| Nombre en la fuente | Catálogo |
|---|---|
| Press de banca con barra | `1` press-de-pecho-con-barra |
| Press de banca en Multipower | `1657` smith-machine-bench-press |
| Press inclinado en Multipower | `1664` smith-machine-incline-bench-press |
| Press inclinado con mancuernas | `2` press-inclinado-mancuernas |
| Press inclinado con barra | `1046` barbell-incline-bench-press-medium-grip |
| Press inclinado en máquina de discos | `1390` leverage-incline-chest-press |
| Press plano en máquina de discos | `1426` machine-bench-press |
| Pecho plano con mancuerna | `1208` dumbbell-bench-press |
| Cable crossovers | `6` cruces-en-polea |
| Aperturas en máquina / contractora | `4` aperturas-en-maquina |
| Aperturas en polea | `6` cruces-en-polea |
| Aperturas en banco inclinado con manc. | `1317` incline-dumbbell-flyes |
| Aperturas con mancuernas | `3` aperturas-con-mancuernas |
| Jalones frontales / al pecho | `11` jalon-al-pecho |
| Jalones agarre V / cerrado | `1164` close-grip-front-lat-pulldown |
| Jalones agarre neutro | `11` jalon-al-pecho |
| Jalones en polea de tríceps | `19` extension-triceps-polea |
| Jalones con cuerda (tríceps) | `1776` triceps-pushdown-rope-attachment |
| Remo en barra T / con barra | `8` remo-con-barra |
| Remo con barra agarre supino | `8` remo-con-barra |
| Remo mancuerna | `9` remo-con-mancuerna |
| Remo sentado en polea / en polea | `1588` seated-cable-rows |
| Remo en máquina | `10` remo-en-maquina |
| Pulldown con agarre cerrado | `1164` close-grip-front-lat-pulldown |
| Dominadas / agarre ancho | `7` dominadas |
| Press con mancuernas (hombro) | `23` press-mancuernas-hombro |
| Press militar | `22` press-militar |
| Press militar con barra sentado | `1582` seated-barbell-military-press |
| Press Arnold | `46` press-arnold |
| Press en máquina (hombro) | `1429` machine-shoulder-military-press |
| Remo al mentón | `50` remo-al-menton |
| Elevaciones laterales / en máquina | `24` elevaciones-laterales |
| Pájaros de pie | `26` elevaciones-posteriores |
| Pájaros en máquina | `1558` reverse-machine-flyes |
| Pájaros con mancuernas | `1553` reverse-flyes |
| Elevaciones frontales | `25` elevaciones-frontales |
| Push press | `22` press-militar (no hay push press en el catálogo) |
| Sentadillas / profunda | `27` sentadilla-con-barra |
| Sentadilla en Multipower | `1670` smith-machine-squat |
| Prensa / prensa inclinada | `29` prensa-de-piernas |
| Extensiones de piernas | `30` extension-de-piernas |
| Femoral tumbado / bíceps femoral | `31` curl-femoral |
| Femoral sentado | `1606` seated-leg-curl |
| Peso muerto | `12` peso-muerto |
| Peso muerto rumano | `33` peso-muerto-rumano |
| Peso muerto con piernas rígidas | `1744` stiff-legged-barbell-deadlift |
| Zancadas / con mancuernas | `32` zancadas |
| Tijera en Multipower | `1673` smith-single-leg-split-squat |
| Gemelo sentado | `1590` seated-calf-raise |
| Gemelo de pie / pantorrillas | `48` gemelo-de-pie |
| Gemelo en prensa | `1125` calf-press-on-the-leg-press-machine |
| Gemelo tipo burro | `1197` donkey-calf-raises |
| Curl con barra | `13` curl-con-barra |
| Curl barra Z | `1235` ez-bar-curl |
| Curl en banco inclinado | `15` curl-en-banco-inclinado |
| Curl concentrado | `17` curl-concentrado |
| Curl polea | `16` curl-en-polea |
| Curl mancuernas alterno / martillo | `14` curl-con-mancuernas |
| Curl Scott / predicador | `44` curl-scott |
| Press francés / extensiones acostado | `18` press-frances |
| Triceps pulldown con cable | `19` extension-triceps-polea |
| Fondos en paralelas | `5` fondos-en-paralelas |
| Press banca agarre cerrado | `45` press-cerrado |
| Hiperextensiones | `1307` hyperextensions-back-extensions |
| Elevaciones de piernas colgado | `38` hanging-leg-raise |
| Crunch con cable arrodillada | `49` crunch-polea |
| Crunch en máquina | `37` crunch-en-maquina |
| Plancha | `36` plancha |
| Plancha lateral | `52` plancha-lateral |
| Abductores en máquina | `1767` thigh-abductor |
| Aductores en máquina | `1768` thigh-adductor |

## Pendiente para T3

- **Deportes (r54–r60)**: mapear `rutina-de-entrenamiento-para-tenis-padel.md`,
  `rutina-pesas-ciclismo.md`, `rutina-pesas-corredores-atletismo.md`,
  `rutina-dieta-baloncesto.md`, `rutina-dieta-natacion.md`, `rutina-futbol.md` y
  `entrenamiento-de-fuerza-para-boxeadores…md`.
- **Mujer (r12–r15, r61–r69)**: no hay artículo único; se reconstruyen por criterio y se
  documenta la estructura elegida.
- **Casa (r10, r28, r40, r41)**: mapear `rutinas-pesas-casa.md` (3 y 4 días, superseries,
  full body) y las secciones de peso corporal/parque.
- **Full body y cardio (r26, r38, r39, r49–r53)**: mapear `rutinas-full-body.md` y los
  artículos de `ejercicio-cardiovascular`.
- **Fuentes ?**: verificar el mapeo día por día antes de aplicar el cambio.
