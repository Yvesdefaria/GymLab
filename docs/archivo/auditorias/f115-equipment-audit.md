> Archivado el 2026-12-18: finalizado / reemplazado por —.

# F115 — Inventario y propuesta de equipamiento

> Estado: **implementado y verificado localmente el 2026-12-04; pendiente de revisión nativa y entrega**. El mapeo aprobado se aplicó; los 209 casos ambiguos o fuera de alcance se conservaron en `otro`. La aprobación no incluyó cambios a presets de casa ni a la regla “doméstico / solo gimnasio”.
> Corte inicial: 2026-12-04 · catálogo ampliado `public/catalog/exercises-v8.json` · `CATALOG_VERSION = 'v8'` · `SEED_VERSION = '31'`.

## Línea base observada

El catálogo total contiene **873 ejercicios**: 52 filas curadas en `src/data/seed/exercises.ts` y 821 filas ampliadas en `public/catalog/exercises-v8.json`. Las 52 curadas no contienen `otro`; 237 de las 821 ampliadas sí. Por tanto, `otro` aparece en **237/873 (27,1%)** del total y en **237/821 (28,9%)** del catálogo ampliado. Las cantidades siguientes son ejercicios que contienen cada token; un ejercicio puede contar en varios tokens.

| Token | Ejercicios |
|---|---:|
| `barra` | 178 |
| `mancuernas` | 124 |
| `maquina` | 67 |
| `polea` | 81 |
| `peso corporal` | 112 |
| `banco` | 117 |
| `kettlebell` | 52 |
| `banda` | 20 |
| `otro` | 237 |

El conteo por token incluye las 52 filas curadas; el recuento de tags puede superar 873 porque los ejercicios admiten más de un equipo.

## Paridad de fuentes

Se compararon sin escribir archivos las 821 filas de `exercisesExtra/` contra el JSON runtime por la clave `id + slug + externalId`: **821 coincidencias; 0 faltantes, extra o distintas**. Las 237 filas con `otro` coinciden exactamente entre fuente y JSON. Las 52 filas curadas se contabilizaron aparte; 0 tienen `otro`.

## Implementación aplicada (2026-12-04)

- Se añadieron los tokens `fitball`, `balón medicinal`, `trineo` y `disco`; `banda` ya existía.
- Se aplicaron exactamente las 28 reasignaciones aprobadas en las fuentes de `exercisesExtra/` y se regeneró `public/catalog/exercises-v9.json` con **821 filas**.
- `CATALOG_VERSION` pasó a `v9` y `SEED_VERSION` a `32`; `public/catalog/exercises-v8.json` se conserva.
- Los otros **209** registros mantienen `otro`. Las preferencias persistidas no se migran: `selected = ['otro']` sigue siendo exacto y no desbloquea los 28 ejercicios reasignados.
- Conteo final **sobre las 821 filas del catálogo ampliado** (no sobre las 873 totales): `barra` 164, `mancuernas` 107, `maquina` 60, `polea` 75, `peso corporal` 106, `banco` 114, `kettlebell` 52, `banda` 23, `fitball` 5, `balón medicinal` 5, `trineo` 8, `disco` 7 y `otro` 209. Al sumar las 52 filas curadas, `barra` sube a 178, `mancuernas` a 124, `maquina` a 67, `polea` a 81, `peso corporal` a 112 y `banco` a 117.
- Conteo final sobre las 873 filas totales: `otro` queda en 209/873 (23,9%).
- Verificación: build limpio; suite completa **287 archivos / 2494 passed + 1 skipped**; e2e F66 de equipamiento, rutina guiada y planificador **ALL OK**; reseed preserva custom y aplica `[1147] → ['fitball']` en base aislada.

El recuento 237 / 29% anotado en `PLAN.md` el 2026-09-16 se refería al subconjunto ampliado de 821, no al total 873. La base actual ya distingue ambos denominadores.

## Método y límites

- Cada fila de `otro` se cruza por ID/slug con su fuente TypeScript; revisar `name`, `muscleGroup`, `instructions`, `externalId` y el contexto disponible.
- Registrar requisito de equipo, equipo alternativo, peso corporal y ejercicio sin equipo por separado. El array actual expresa requisitos simultáneos; no equivale a una lista OR.
- Mantener cualquier caso sin evidencia suficiente como excepción `otro`; no inferir por nombre solamente.
- Los datos de Fitbod y Hevy sirven como comparación del producto, no como prueba de la taxonomía correcta para GymLab.
- El usuario aprobó la propuesta de la sección “Decisión aprobada”; la implementación aplicada está registrada arriba y los 209 casos restantes conservan `otro`.

## Clasificación por fila

La primera pasada sobre los archivos de `src/data/seed/exercisesExtra/` encontró estos **grupos candidatos**. No todos se convirtieron en tokens: solo se aplicó el subconjunto aprobado de la sección siguiente. Los recuentos suman 84; las otras 153 filas siguen sin clasificar. La paridad fila-a-fila con el JSON runtime se verificó por `id + slug + externalId`: 237 de 237 matches.

| Grupo candidato | N | IDs | Evidencia y límite |
|---|---:|---|---|
| Rodillo abdominal | 1 | `1002` | `ab-roller` / `Ab_Roller` (`abdomen.ts:5`). |
| Pelota de estabilidad/ejercicio | 5 | `1147, 1242, 1243, 1504, 1529` | Términos explícitos en slug/ID (`pecho.ts:20,66`; `abdomen.ts:35-36`; `gluteo.ts:19`). |
| Balón medicinal | 5 | `1030, 1431, 1432, 1433, 1469` | `Medicine_Ball` explícito en IDs fuente (`hombro.ts:10,69`; `pecho.ts:57`; `abdomen.ts:52,56`). |
| Rodillo/SMR, tipo sin resolver | 13 | `1021, 1096, 1130, 1259, 1288, 1310, 1381, 1402, 1446, 1502, 1506, 1536, 1561` | IDs SMR e instrucciones de rodillo; no prueba que sean foam roller (`pierna.ts:11,46,71,88,100,151,165`; `espalda.ts:47,50,59,74`; `gluteo.ts:20`; `biceps.ts:7`; `antebrazo.ts:26`). |
| Suspensión | 5 | `1758, 1760, 1759, 1761, 1762` | “Suspended” explícito; el aparato exacto necesita verificación (`abdomen.ts:83-84`; `pecho.ts:75`; `espalda.ts:94`; `pierna.ts:251`). |
| Anillas | 1 | `1564` | `Ring_Dips` / “Fondos en anillas” (`triceps.ts:48`). |
| Cadena | 2 | `1136, 1137` | Cadena explícita; `1137` también requiere `banco` (`triceps.ts:15`; `pecho.ts:14`). |
| Trineo | 8 | `1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653` | Sled/prowler explícito (`pierna.ts:26,163,205-206`; `hombro.ts:104-105`; `espalda.ts:86`; `triceps.ts:51`). |
| Banda de resistencia | 3 | `1033, 1581, 1801` | `band` explícito; contrastar contra el token ya existente `banda` (`espalda.ts:9`; `pierna.ts:183`; `abdomen.ts:90`). |
| Disco de peso | 7 | `1272, 1414, 1415, 1507, 1508, 1559, 1727` | `plate`/“disco” explícito (`hombro.ts:47`; `espalda.ts:52-53`; `antebrazo.ts:15,23`; `abdomen.ts:61`; `biceps.ts:35`). |
| Implementos específicos | 12 | `1025, 1026, 1027, 1151, 1345, 1396, 1562, 1563, 1577, 1654, 1769, 1817` | Atlas stone, axle bar, circus bell, keg, log, rickshaw, sandbag, sledgehammer, tire y yoke explícitos (`espalda.ts:6-8,43`; `hombro.ts:26,64`; `antebrazo.ts:16`; `pierna.ts:173,181,255,268`; `abdomen.ts:72`). Son clases distintas, no un solo token. |
| Caja/banco/conos/vallas | 11 | `1068, 1091, 1092, 1267, 1269, 1306, 1378, 1379, 1631, 1635, 1636` | La superficie/obstáculo aparece en el nombre/ID; no está establecido si siempre es requisito (`pierna.ts:28,33-34,77-78,98,116-117,194-196`). |
| Cuerda | 3 | `1060, 1569, 1570` | Cuerda explícita, pero battle rope, rope climb y jump rope no son necesariamente el mismo equipo (`hombro.ts:15`; `espalda.ts:76`; `pierna.ts:177`). |
| Etiqueta “Bodyweight”, equipo sin resolver | 2 | `1085, 1087` | El ID dice `Bodyweight`; no demuestra que no haya equipo requerido (`espalda.ts:15`; `pierna.ts:32`). |
| Pelota, tipo desconocido | 4 | `1032, 1304, 1795, 1796` | “Ball” explícito, pero no distingue pelota de ejercicio de balón medicinal (`pierna.ts:14`; `espalda.ts:34,101`; `abdomen.ts:88`). |
| Barras paralelas | 1 | `1364` | ID de parallel bars; decidir si es estación, barra específica o ejercicio de peso corporal (`abdomen.ts:47`). |
| Wrist roller | 1 | `1815` | El implemento está nombrado; no equivale por ello al rodillo SMR (`antebrazo.ts:26`). |
| **Subtotal candidato** | **84** |  | Grupos provisionales; no representan una decisión de enum. |
| **Sin clasificar todavía** | **153** | Resumen por grupo abajo; ID, slug, nombre y fuente en el CSV | No hay evidencia suficiente en la pasada actual para proponer un token. Mantener `otro`; no inferir “sin equipo”, peso corporal o máquina. |

No apareció evidencia directa de “sin equipo”. Los dos IDs `Bodyweight` no bastan para afirmar que no se requiere equipo.

Los 153 sin propuesta se distribuyen así por `muscleGroup`: pierna 72, espalda 34, pecho 15, hombro 13, abdomen 8, glúteo 4, tríceps 3, antebrazo 2, bíceps 1 y trapecios 1. `docs/f115-equipment-audit.csv` contiene una fila por los 237 registros —ID, slug, nombre, grupo muscular, equipo antes/después, `externalId`, instrucciones, archivo/línea de fuente, clase candidata, confianza, token y estado de implementación— para revisar cada mapeo sin perder filas.

## Decisión aprobada y aplicada (2026-12-04)

La aprobación cubre exclusivamente estas asignaciones por ID:

| Token aprobado | Definición | IDs | Efecto |
|---|---|---|---|
| `fitball` | Pelota de estabilidad/ejercicio o physioball explícita | `1147, 1242, 1243, 1504, 1529` | Nuevo token, 5 filas |
| `balón medicinal` | Medicine ball explícita | `1030, 1431, 1432, 1433, 1469` | Nuevo token, 5 filas |
| `trineo` | Sled/prowler explícito | `1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653` | Nuevo token, 8 filas |
| `disco` | Weight plate/disco explícito | `1272, 1414, 1415, 1507, 1508, 1559, 1727` | Nuevo token, 7 filas |
| `banda` | Resistance band explícita | `1033, 1581, 1801` | Reutiliza token existente, 3 filas |

No se creó un token genérico `rodillo`: el conjunto mezclaba abdominal roller, rodillo SMR de tipo no especificado y wrist roller, que no son necesariamente intercambiables. Suspensión, anillas, cadena, cuerda, paralelas, caja/obstáculos e implementos especiales se conservan bajo `otro`. Los 153 sin clasificar también se conservan. La disponibilidad de `otro` mantiene coincidencia exacta, nunca comodín para otros tokens.

La implementación reclasificó 25 filas mediante cuatro tokens nuevos y otras 3 al token existente `banda`; las 209 restantes siguen en `otro` en F115. No se creó un token genérico `rodillo`; `otro` conserva coincidencia exacta. No se agregó equipo nuevo a presets de casa ni se cambió `seedQuality` para clasificarlo como doméstico o exclusivo de gimnasio.

## Estado de cierre

La lista y los 28 mapeos están aplicados y cubiertos por tests. La semántica de `otro` y la preferencia persistida se conservaron; no se migraron datos custom. Queda pendiente la revisión nativa/entrega, no otra implementación funcional. La aprobación no cubrió redefinir la elegibilidad casa/gimnasio ni crear sustituciones.
