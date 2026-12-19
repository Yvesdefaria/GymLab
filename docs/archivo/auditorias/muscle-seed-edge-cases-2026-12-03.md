> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Candidatos multi-primario y criterios de oblicuos/abductores

- **Fecha:** 2026-12-03
- **Fases:** F157.2, F157.3 y F157.5
- **Método:** reproducción exacta del generador `scripts/build-muscle-seed.mjs`: join por `externalId` contra `scripts/data/free-exercise-db.trim.json`; se revisan los ejercicios con `mechanic = compound` y exactamente un primario tras `MAP`.
- **Resultado:** **464** compuestos reproducidos; **0** segundos primarios aprobados; **0** cambios de datos musculares en esta auditoría. La asignación de 1302 se conserva como primario único.

## Criterio

Un segundo primario solo se acepta cuando una fuente específica del ejercicio muestra que ese músculo es **motor principal**, no un asistente. La lista canónica de secundarios del dataset **no basta**: un secundario puede estabilizar, asistir o contribuir con una fracción del esfuerzo. Para esta pasada no se encontró evidencia por ejercicio suficiente para elevar ningún secundario; los casos que ya tenían revisión manual se mantienen y los dos conflictos conocidos quedan diferidos.

## Resumen de dictámenes

| Estado | Filas |
|---|---:|
| Aprobado (primario único ya decidido, 1302) | 1 |
| Sin cambio (override manual vigente) | 21 |
| Rechazado (sin secundarios en la fuente) | 28 |
| Diferido (sin evidencia específica o conflicto documentado) | 414 |
| **Total** | **464** |

## Casos con seguimiento nominal

- **1152 Cargada:** el `MUSCLE_SEED` generado propone `hamstring`; el override manual vigente usa `quadriceps`. La decisión previa (2026-11-21) mantuvo `quadriceps` porque los isquios actúan casi isométricamente en el tirón. No se eleva `hamstring` a primario sin una medición específica del Clean.
- **1742 Paso al cajón:** la fuente canónica propone `gluteal`; el pase ciego había detectado desacuerdo con `quadriceps`. No hay una medición independiente que justifique dos primarios, así que se mantiene `gluteal`.
- **1302 Flexión de cadera con banda:** `hip-flexors: 1` como primario único, sin secundarios; el volumen sigue excluido por la regla vigente.

## F157.3 — Oblicuos

**Criterio aplicado:** rotación cargada o flexión lateral donde el oblicuo es el motor directo recibe `obliques: 1` con `abs: 0.4` como asistencia. Un crunch sagital o una combinación de flexión con rotación conserva `abs: 1` y, como máximo, `obliques: 0.4`. La evidencia es la auditoría de abdomen de F153.7 y las fuentes EMG citadas en el lote 1 (ACE 2001; McGill 2014; Silva 2020; Youdas/Murofushi para plancha lateral).

Se revisaron **19** overrides manuales que contienen `obliques` (los 16 del lote 3 y 3 anteriores). Todos mantienen el reparto vigente; no hay una corrección de datos que aplicar. Los pins de frontera quedan en `tests/unit/data/manualMuscles.test.ts`:

| ID | Movimiento | Reparto vigente | Criterio |
|---|---|---|---|
| 1055 | Flexión lateral con barra | `obliques: 1, abs: 0.4` | Positivo: flexión lateral cargada. |
| 1576 | Giro ruso | `obliques: 1, abs: 0.4` | Positivo: rotación con carga. |
| 1623 | Navaja lateral | `obliques: 1, abs: 0.4` | Positivo: flexión lateral dinámica. |
| 1169 | Crunch cruzado | `abs: 1, obliques: 0.4` | Negativo: flexión sagital dominante; el oblicuo asiste. |
| 1006 | Bicicleta en el aire | `abs: 1, obliques: 0.4, hip-flexors: 0.4` | Negativo: flexión de tronco y cadera; el oblicuo asiste. |
| 1579 | Patada de tijera | `abs: 1, obliques: 0.4, hip-flexors: 0.4` | Negativo: movilidad de cadera con asistencia oblicua. |

## F157.5 — Abductores

**Decisión:** `abductors → gluteal` para todo el catálogo. El mapa de 18 músculos solo dibuja un glúteo (`gluteal`); `gluteo:medio` ya es un alias de ese slug en `src/domain/muscleMap.ts`. Separar el glúteo medio exigiría un slug y una geometría nuevos, que quedan fuera de esta fase. Los ocho IDs abreviados que el catálogo agrupa como `pierna` y la semilla como `gluteal` conservan su excepción documentada; no aparece un mismatch nuevo.

## Anexo — los 464 compuestos

La columna **Actual** muestra el override manual vigente; **—** significa que corre el primario generado. **P/S** son los músculos primario y secundarios canónicos después de `MAP`.

| ID | Ejercicio | P | S | Actual | Dictamen |
|---:|---|---|---|---|---|
| 1 | Press de pecho con barra | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 2 | Press inclinado con mancuernas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1000 | 3/4 abdominal | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1002 | Abdominal rodillo | abs | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1006 | Bicicleta en el aire | abs | — | abs: 1, hip-flexors: 0.4, obliques: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1011 | Salto diagonal de pierna alterno | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1012 | Press de hombros alterno con polea | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1014 | Press en el suelo alterno | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1015 | Cargada desde colgado alterno | hamstring | biceps, calves, forearm, gluteal, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1016 | Press alterno con kettlebell | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1018 | Remo renegado alterno | upper-back | abs, biceps, chest, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1022 | Anti-Gravity Press | deltoids | trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1024 | Around The Worlds | chest | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1025 | Entrenador de piedra atlas | lower-back | biceps, forearm, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1026 | Atlas piedras | lower-back | abs, adductors, biceps, calves, forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1027 | Peso muerto con barra de eje | lower-back | forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1028 | Aperturas bandas de espalda | deltoids | triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1029 | Arrastre hacia atrás | quadriceps | calves, forearm, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1030 | Lanzamiento hacia atrás con balón medicinal | deltoids | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1031 | Equilibrio tabla | calves | hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1033 | Asistido dominada con banda | upper-back | abs, forearm, upper-back | abs: 0.4, biceps: 0.4, forearm: 0.4, upper-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1034 | Buenos días con banda | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1035 | Banda buenos días (tracción trasera) | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1039 | Rodillo abdominal con barra | abs | deltoids, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1040 | Rodillo abdominal rodillas con barra | abs | deltoids, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1042 | Completo sentadilla con barra | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1043 | Puente de glúteo con barra | gluteal | calves, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1044 | Press de banca guillotina con barra | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1045 | Sentadilla hack con barra | quadriceps | calves, forearm, hamstring | calves: 0.4, forearm: 0.4, gluteal: 0.4, hamstring: 0.4, quadriceps: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1046 | Press de banca medio agarre con barra inclinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1047 | Hombro elevación con barra inclinado | deltoids | chest | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1048 | Zancada con barra | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1049 | Deltoides posterior remo con barra | deltoids | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1050 | Rodillo banca con barra | abs | deltoids, gluteal, hamstring, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1052 | Press de hombros con barra | deltoids | chest, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1056 | Sentadilla dividida lateral con barra | quadriceps | calves, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1057 | Sentadilla banca con barra | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1058 | Pasos al cajón con barra | quadriceps | calves, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1059 | Zancada caminando con barra | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1060 | Cuerdas de batalla | deltoids | chest, forearm | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1061 | Arrastre de trineo a cuatro patas | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1063 | Fondos en banco | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1064 | Banca salto | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1065 | Press de banca - powerlifting | triceps | chest, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1066 | Press de banca bandas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1067 | Press de banca cadenas | triceps | chest, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1068 | Banca esprint | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1069 | Brazo barra pullover inclinado | upper-back | chest, deltoids, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1070 | Brazo mancuernas pullover inclinado | chest | deltoids, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1071 | Rodilla elevación de cadera inclinado | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1074 | Remo a un brazo con barra larga inclinado | upper-back | biceps, lower-back, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1075 | Remo a dos brazos con barra larga inclinado | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1076 | Bent Over Two-Dumbbell Row | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1077 | Bent Over Two-Dumbbell Row With Palms In | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1078 | Press inclinado | abs | deltoids, gluteal, hamstring, lower-back, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1081 | Tabla press | triceps | chest, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1085 | Remo medio con peso corporal | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1086 | Sentadilla con peso corporal | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1087 | Zancada caminando con peso corporal | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1089 | Bottoms-Up Clean From The Hang Position | forearm | biceps, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1090 | Bottoms Up | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1091 | Box Jump (Multiple Response) | hamstring | adductors, calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1092 | Paso saltado al cajón | hamstring | adductors, calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1093 | Sentadilla a cajón | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1094 | Sentadilla a cajón bandas | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1095 | Sentadilla a cajón cadenas | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1097 | Bradford/Rocky Presses | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1098 | Plancha en pico | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1100 | Press con polea de pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1102 | Peso muerto con polea | quadriceps | forearm, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1107 | Rotación interna en polea | deltoids | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1109 | Giro de judo en polea | abs | — | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1116 | Cuerda deltoides posterior remo con polea | deltoids | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1117 | Giros rusos en polea | abs | — | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1120 | Press de hombros con polea | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1131 | Peso muerto de coche | quadriceps | forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1135 | Recepción sobre la cabeza lanzamiento | upper-back | abs, chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1137 | Press con cadenas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1140 | Sentadilla en silla | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1143 | Empuje de pecho desde posición de 3 puntos | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1144 | Empuje de pecho (respuesta múltiple) | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1145 | Empuje de pecho (respuesta única) | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1146 | Empuje de pecho con salida corriendo | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1149 | Dominada supina | upper-back | biceps, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1151 | Circus Bell | deltoids | forearm, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1152 | Cargada | hamstring | calves, deltoids, forearm, gluteal, lower-back, quadriceps, trapezius | calves: 0.4, deltoids: 0.4, forearm: 0.4, gluteal: 0.4, hamstring: 0.4, lower-back: 0.4, quadriceps: 1, trapezius: 0.4 | Diferido — el manual conserva `quadriceps`; el canónico propone `hamstring`. No se eleva la cadena posterior sin EMG del Clean. |
| 1153 | Cargada peso muerto | hamstring | forearm, gluteal, lower-back, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1154 | Cargada jalón | quadriceps | forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1155 | Cargada encogimiento | trapezius | deltoids, forearm | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1156 | Cargada y envión | deltoids | abs, gluteal, hamstring, lower-back, quadriceps, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1157 | Cargada press | deltoids | abs, calves, deltoids, gluteal, hamstring, lower-back, quadriceps, trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1158 | Clean from Blocks | quadriceps | calves, deltoids, gluteal, hamstring, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1159 | Flexión en reloj | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1160 | Press agarre cerrado con mancuernas | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1162 | Z press agarre cerrado con barra | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1164 | Jalón al pecho de agarre cerrado frontal | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1165 | Flexión mancuernas de agarre cerrado | triceps | abs, chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1167 | Capullos | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1168 | Conan's Wheel | quadriceps | abs, biceps, calves, deltoids, forearm, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1169 | Crunch cruzado | abs | — | abs: 1, obliques: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1171 | Cruce bandas | chest | biceps, deltoids | chest: 1, deltoids: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1177 | Cuban Press | deltoids | trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1179 | Insecto muerto | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1180 | Peso muerto bandas | lower-back | forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1181 | Peso muerto cadenas | lower-back | forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1182 | Agarre cerrado banca press francés declinado | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1184 | Press de banca declinado con mancuernas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1185 | Aperturas declinado con mancuernas | chest | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1188 | Oblicuo crunch declinado | abs | — | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1189 | Flexión declinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1190 | Inverso crunch declinado | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1191 | Smith press declinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1192 | Peso muerto con déficit | lower-back | forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1193 | Salto de profundidad | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1194 | Fondos máquina | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1195 | Fondos - versión pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1196 | Fondos - versión tríceps | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1198 | Doble kettlebell alterno cargada desde colgado | hamstring | biceps, calves, forearm, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1199 | Doble kettlebell envión | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1200 | Doble kettlebell press de empuje | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1201 | Doble kettlebell arrancada | deltoids | gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1203 | Patada de glúteo a dos piernas | quadriceps | adductors, calves, gluteal, hamstring | gluteal: 1, hamstring: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1205 | Curl drag | biceps | forearm | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1206 | Drop empuje | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1208 | Press de banca con mancuernas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1209 | Press de banca agarre neutro con mancuernas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1211 | Cargada con mancuernas | hamstring | calves, deltoids, forearm, gluteal, lower-back, quadriceps, trapezius | calves: 0.4, deltoids: 0.4, forearm: 0.4, gluteal: 0.4, hamstring: 0.4, lower-back: 0.4, quadriceps: 1, trapezius: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1212 | Press en el suelo con mancuernas | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1213 | Remo con mancuernas inclinado | upper-back | biceps, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1219 | Press de hombros con mancuernas un brazo | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1221 | Remo al mentón con mancuernas un brazo | deltoids | biceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1223 | Elevación con mancuernas | deltoids | biceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1224 | Zancada con mancuernas posterior | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1226 | Salto al cajón con mancuernas sentado | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1229 | Sentadilla con mancuernas | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1230 | Sentadilla banca con mancuernas | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1231 | Pasos al cajón con mancuernas | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1237 | Codo a rodilla | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1239 | Zancada trasera elevada | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1240 | Remos en polea elevados | upper-back | trapezius, upper-back | biceps: 0.4, trapezius: 0.4, upper-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1243 | Jalón sobre balón de ejercicio | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1244 | Press en el suelo a un brazo con kettlebell rango extendido | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1246 | Rotación externa con banda | deltoids | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1248 | Caminata del granjero | forearm | abs, gluteal, hamstring, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1249 | Trote rápido | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1252 | Banca pierna jalón plano | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1256 | Press en el suelo | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1257 | Press en el suelo cadenas | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1258 | Patadas de tijera | gluteal | hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1260 | Arrastre hacia delante con press | chest | calves, deltoids, gluteal, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1261 | Sentadilla frankenstein | quadriceps | abs, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1262 | Sentadilla con salto sin peso | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1263 | Saltos de rana | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1265 | Sentadilla frontal con barra | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1266 | Sentadilla banca frontal con barra | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1267 | Salto al cajón frontal | hamstring | adductors, calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1269 | Front Cone Hops (or hurdle hops) | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1273 | Elevación frontal pullover | chest | deltoids, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1274 | Sentadilla frontal (cargada agarre) | quadriceps | abs, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1275 | Sentadilla dos kettlebell frontal | quadriceps | calves, gluteal | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1277 | Completo rango movimiento jalón al pecho | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1278 | Dominadas gironda al esternón | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1279 | Elevación de isquiotibiales en banco | hamstring | calves, gluteal | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1280 | Glúteo patada | gluteal | hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1281 | Buenos días | hamstring | abs, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1282 | Buenos días desde seguros | hamstring | abs, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1283 | Dominada/crunch gorila | abs | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1284 | Ingle espalda estiramiento | adductors | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1285 | Groiners | adductors | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1286 | Sentadilla hack | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1287 | Hammer Grip Incline DB Bench Press | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1290 | Flexiones en pino | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1291 | Cargada desde colgado | quadriceps | calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1292 | Cargada desde colgado bajo las rodillas | quadriceps | calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1293 | Arrancada desde colgado | hamstring | abs, calves, deltoids, forearm, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1294 | Arrancada desde colgado bajo las rodillas | hamstring | abs, calves, deltoids, forearm, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1295 | Buenos días colgado de barra | hamstring | abs, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1296 | Pica colgado | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1297 | Heaving Snatch Balance | quadriceps | abs, deltoids, forearm, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1298 | Empuje de saco pesado | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1299 | Curl alto con polea | biceps | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1301 | Cadera extensión bandas | gluteal | hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1302 | Flexión de cadera con banda | quadriceps | — | hip-flexors: 1 | Aprobado — `hip-flexors: 1` como primario único (decisión 2026-11-22). |
| 1303 | Cadera levantamiento banda | gluteal | calves, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1306 | Saltos de vallas | hamstring | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1308 | Hyperextensions With No Hyperextension Bench | lower-back | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1311 | Inchworm | hamstring | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1314 | Press inclinado con polea de pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1316 | Press de banca inclinado con mancuernas palmas hacia dentro | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1317 | Aperturas inclinado con mancuernas | chest | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1318 | Aperturas giro inclinado con mancuernas | chest | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1321 | Flexión inclinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1322 | Flexión agarre cerrado inclinado | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1323 | Salto de profundidad con flexión inclinada | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1324 | Flexión medio inclinado | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1325 | Flexión agarre inverso inclinado | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1326 | Flexión amplio inclinado | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1328 | Estiramiento de flexor de cadera y cuádriceps | quadriceps | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1330 | Remo invertido | upper-back | upper-back | biceps: 0.4, upper-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1331 | Remo invertido con correas | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1332 | Cruz de hierro | deltoids | chest, gluteal, hamstring, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1333 | Cruces de hierro (estiramiento) | quadriceps | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1334 | Aprietes isométricos de pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1337 | Limpiaparabrisas isométrico | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1338 | JM Press | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1339 | Abdominal navaja | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1341 | Sentadillas de jefferson | quadriceps | calves, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1342 | Envión equilibrio | deltoids | gluteal, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1343 | Envión fondos sentadilla | quadriceps | abs, calves | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1345 | Carga de barril | lower-back | abs, biceps, calves, deltoids, forearm, gluteal, hamstring, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1346 | Press arnold con kettlebell | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1347 | Cargada muerta con kettlebell | hamstring | calves, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1349 | Cargada desde colgado con kettlebell | hamstring | calves, deltoids, gluteal, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1350 | Peso muerto a una pierna con kettlebell | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1351 | Pase de kettlebell entre piernas | abs | deltoids, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1352 | Barcos piratas con kettlebell | deltoids | abs | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1353 | Sentadilla pistola con kettlebell | quadriceps | calves, deltoids, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1354 | Press con kettlebell sentado | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1355 | Press balancín con kettlebell | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1356 | Sumo alto jalón con kettlebell | trapezius | adductors, deltoids, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1357 | Thruster con kettlebell | deltoids | quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1358 | Kettlebell Turkish Get-Up (Lunge style) | deltoids | abs, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1359 | Kettlebell Turkish Get-Up (Squat style) | deltoids | abs, calves, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1360 | Molino con kettlebell | abs | deltoids, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1361 | Muscle up con impulso | upper-back | abs, biceps, deltoids, forearm, trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1363 | Rodilla círculos | calves | hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1365 | Salto con rodillas al pecho | hamstring | adductors, calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1370 | Remo en polea alta de rodillas | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1372 | Salto sentadilla de rodillas | gluteal | calves, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1373 | Un brazo remo en polea alta de rodillas | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1374 | Sentadilla de rodillas | gluteal | abs, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1375 | Landmine 180's | abs | deltoids, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1376 | Landmine Linear Jammer | deltoids | abs, calves, chest, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1377 | Salto lateral | adductors | calves, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1378 | Salto al cajón lateral | adductors | calves, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1379 | Saltos laterales con conos | adductors | calves, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1382 | Press en el suelo con pierna cruzada | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1385 | Jalón de pierna | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1386 | Press con máquina de pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1387 | Peso muerto con máquina | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1388 | Pecho press con máquina declinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1389 | Alto remo con máquina | upper-back | upper-back | biceps: 0.4, deltoids: 0.4, upper-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1390 | Pecho press con máquina inclinado | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1391 | Press de hombros con máquina | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1393 | Linear 3-Part Start Technique | hamstring | calves, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1394 | Linear Acceleration Wall Drill | hamstring | calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1395 | Linear Depth Jump | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1396 | Levantamiento de tronco | deltoids | abs, chest, gluteal, hamstring, lower-back, quadriceps, trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1397 | Puentes de londres | upper-back | biceps, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1401 | Remo en polea baja cuello | deltoids | biceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1404 | Lunge Pass Through | hamstring | calves, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1405 | Zancada esprint | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1419 | Sentadilla tumbado con máquina | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1424 | Remo con barra t tumbado | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1426 | Press de banca con máquina | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1429 | Press militar en máquina | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1431 | Pase de pecho con balón medicinal | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1432 | Giro completo con balón medicinal | abs | deltoids | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1433 | Lanzamiento cuchara con balón medicinal | deltoids | abs, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1436 | Dominada supina con agarre mixto | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1437 | Caminata del monstruo | gluteal | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1438 | Escalador | quadriceps | chest, deltoids, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1439 | Moving Claw Series | hamstring | calves, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1440 | Muscle Snatch | hamstring | deltoids, gluteal, lower-back, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1441 | Muscle up | upper-back | abs, biceps, deltoids, forearm, trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1442 | Sentadillas hack cerradas | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1443 | Prensa de piernas cerrada | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1444 | Sentadillas con piernas cerradas | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1445 | Elevación de isquiotibiales natural | hamstring | calves, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1447 | Press de cuello | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1450 | Sentadilla olímpica | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1456 | Cargada un brazo con kettlebell | hamstring | deltoids, gluteal, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1457 | Cargada y envión un brazo con kettlebell | deltoids | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1458 | Press en el suelo un brazo con kettlebell | chest | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1459 | Envión un brazo con kettlebell | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1460 | Press militar con kettlebell a un brazo hacia el lado | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1461 | One-Arm Kettlebell Para Press | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1462 | Press de empuje un brazo con kettlebell | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1463 | Remo un brazo con kettlebell | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1464 | Arrancada un brazo con kettlebell | deltoids | calves, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1465 | One-Arm Kettlebell Split Jerk | deltoids | gluteal, hamstring, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1466 | One-Arm Kettlebell Split Snatch | deltoids | hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1467 | Balanceos un brazo con kettlebell | hamstring | calves, deltoids, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1468 | Remo a un brazo con barra larga | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1469 | Slam con balón medicinal a un brazo | abs | deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1470 | Cargada con kettlebell a un brazo palma abierta | hamstring | deltoids, forearm, gluteal, lower-back, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1471 | Sentadilla sobre la cabeza con kettlebell | quadriceps | calves, deltoids, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1472 | Peso muerto lateral a un brazo | quadriceps | abs, calves, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1476 | Dominada supina un brazo | upper-back | biceps, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1477 | Press de banca un brazo con mancuernas | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1479 | Press en el suelo un brazo | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1480 | Jalón al pecho un brazo | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1485 | Uno rodilla pecho | gluteal | hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1486 | Sentadilla una pierna con barra | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1487 | Cargada con kettlebell palma abierta | hamstring | deltoids, gluteal, lower-back, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1488 | Abdominal otis | abs | chest, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1491 | Slam sobre la cabeza | upper-back | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1492 | Sobre la cabeza sentadilla | quadriceps | abs, calves, deltoids, gluteal, hamstring, lower-back, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1493 | Sobre la cabeza estiramiento | abs | chest, forearm, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1496 | Press pallof con rotación | abs | chest, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1501 | Inclinación pélvica hacia el puente | lower-back | — | gluteal: 0.4, lower-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1504 | Puente de cadera sobre balón suizo | gluteal | hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1505 | Press desde seguros | triceps | chest, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1508 | Disco giro | abs | — | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1510 | Sentadilla plié con mancuernas | quadriceps | abs, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1511 | Flexiones pliométricas con kettlebell | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1512 | Flexión pliométrica | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1514 | Cargada de potencia | hamstring | calves, deltoids, forearm, gluteal, lower-back, quadriceps, trapezius, triceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1515 | Cargada de potencia desde bloques | hamstring | quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1516 | Potencia envión | quadriceps | abs, calves, deltoids, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1518 | Potencia arrancada | hamstring | calves, deltoids, gluteal, lower-back, quadriceps, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1519 | Arrancada de potencia desde bloques | quadriceps | calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1520 | Escaleras de potencia | hamstring | adductors, calves, deltoids, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1522 | Press abdominal | abs | chest, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1524 | Prowler esprint | hamstring | calves, chest, deltoids, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1525 | Tracción trasera | gluteal | hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1526 | Flexión amplio | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1527 | Flexiones - posición de tríceps cerrada | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1528 | Flexiones con pies elevados | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1529 | Flexiones pies ejercicio balón | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1530 | Press de empuje | deltoids | quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1531 | Press de empuje tras nuca | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1532 | Flexión plancha lateral | chest | abs, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1533 | Flexiones (posición de manos cerrada y amplia) | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1537 | Salto rápido | quadriceps | calves, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1538 | Entrega en rack | deltoids | forearm, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1539 | Jalón de rack bandas | lower-back | forearm, gluteal, hamstring, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1540 | Jalones de rack | lower-back | forearm, gluteal, hamstring, trapezius | forearm: 0.4, gluteal: 0.4, hamstring: 0.4, lower-back: 1, trapezius: 0.4, upper-back: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1543 | Empuje de retorno desde posición | deltoids | chest, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1544 | Press de banca inverso con banda | triceps | chest, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1545 | Sentadilla a cajón inverso con banda | quadriceps | adductors, calves, forearm, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1546 | Peso muerto inverso con banda | lower-back | adductors, calves, gluteal, hamstring, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1547 | Potencia sentadilla inverso con banda | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1548 | Peso muerto sumo inverso con banda | hamstring | adductors, calves, forearm, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1555 | Remo inclinado agarre inverso | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1560 | Tríceps press de banca inverso | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1562 | Carga rickshaw | forearm | abs, calves, gluteal, hamstring, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1563 | Peso muerto rickshaw | quadriceps | forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1564 | Fondos en anillas | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1565 | Salto de cohete | quadriceps | calves, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1567 | Dominadas/jalones rocky | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1568 | Peso muerto rumano desde déficit | hamstring | forearm, gluteal, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1569 | Escalada de cuerda | upper-back | biceps, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1576 | Giro ruso | abs | lower-back | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1577 | Carga de saco de arena | quadriceps | abs, biceps, calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1580 | Salto de tijera | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1582 | Press militar sentado con barra | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1588 | Remo sentado con polea | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1589 | Press de hombros sentado con polea | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1597 | Press sentado con mancuernas | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1598 | Plano banca pierna jalón sentado | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1602 | Buenos días sentado | lower-back | gluteal | gluteal: 0.4, hamstring: 0.4, lower-back: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1610 | Remo a un brazo en polea | upper-back | biceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1615 | Press balancín (press lateral alterno) | deltoids | abs, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1616 | Remo escopeta | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1618 | Press de hombros bandas | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1622 | Salto-esprint lateral | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1623 | Navaja lateral | abs | — | abs: 0.4, obliques: 1 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1628 | Salto de longitud lateral de pie | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1629 | Dominadas supinas de lado a lado | upper-back | biceps, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1631 | Paso lateral en cajón | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1633 | Jammer lineal a un brazo | deltoids | chest, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1634 | Flexión un brazo | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1636 | Alto sentadilla a cajón una pierna | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1637 | Progresión de salto a una pierna | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1638 | Lateral salto una pierna | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1640 | Salto a una pierna | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1642 | Patada de glúteo a una pierna | quadriceps | calves, hamstring | gluteal: 1, hamstring: 0.4 | Sin cambio — override manual vigente; no se añade un segundo primario. |
| 1644 | Empuje una pierna | quadriceps | calves, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1648 | Arrastre de trineo arnés | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1649 | Caminata hacia atrás con trineo sobre la cabeza | deltoids | calves, quadriceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1651 | Empuje con trineo | quadriceps | calves, chest, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1653 | Remo con trineo | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1654 | Golpes de mazo | abs | calves, deltoids, forearm, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1657 | Smith press de banca con máquina | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1658 | Smith remo inclinado con máquina | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1660 | Smith agarre cerrado press de banca con máquina | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1661 | Smith press declinado con máquina | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1662 | Cargada de potencia colgado en smith | hamstring | deltoids, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1664 | Smith inclinado press de banca con máquina | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1665 | Smith prensa de piernas con máquina | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1666 | Smith un brazo remo al mentón con máquina | deltoids | biceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1667 | Smith sobre la cabeza press de hombros con máquina | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1668 | Smith sentadilla pistola con máquina | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1670 | Smith sentadilla con máquina | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1671 | Smith peso muerto piernas rígidas con máquina | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1672 | Smith remo al mentón con máquina | trapezius | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1673 | Smith una pierna sentadilla dividida | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1674 | Arrancada | quadriceps | biceps, deltoids, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1675 | Arrancada equilibrio | quadriceps | calves, deltoids, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1676 | Arrancada peso muerto | hamstring | forearm, gluteal, hamstring, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1677 | Arrancada jalón | hamstring | calves, gluteal, lower-back, quadriceps, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1678 | Arrancada encogimiento | trapezius | deltoids, forearm | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1679 | Arrancada desde bloques | quadriceps | calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1681 | Sentadilla a cajón rápida | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1682 | Sentadillas de velocidad | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1683 | Spell Caster | abs | deltoids, gluteal | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1684 | Arrastre de araña | abs | chest, deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1687 | Split Clean | quadriceps | calves, deltoids, forearm, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1688 | Split Jerk | quadriceps | deltoids, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1689 | Salto en tijera | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1690 | Split Snatch | hamstring | calves, deltoids, forearm, gluteal, hamstring, lower-back, quadriceps, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1692 | Sentadilla envión | quadriceps | calves, deltoids, gluteal, hamstring, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1693 | Sentadilla bandas | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1694 | Sentadilla cadenas | quadriceps | adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1695 | Sentadilla con discos deslizantes | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1696 | Sentadilla bandas | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1698 | Press alterno con mancuernas | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1700 | Press con barra tras nuca de pie | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1704 | Press bradford de pie | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1705 | Press de pie con polea de pecho | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1706 | Levantamiento de pie con polea | abs | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1707 | Hachazo en polea de pie | abs | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1710 | Press de pie con mancuernas | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1714 | Remo al mentón de pie con mancuernas | trapezius | biceps, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1724 | Salto de longitud | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1732 | Palma un brazo mancuernas press de pie | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1733 | Palmas mancuernas press de pie | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1740 | Dos brazo sobre la cabeza lanzamiento de pie | deltoids | chest, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1741 | Salto de estrella | quadriceps | calves, deltoids, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1742 | Paso al cajón rodilla elevación | gluteal | hamstring, quadriceps | — | Diferido — discrepancia previa glúteo/cuádriceps; sin evidencia independiente se mantiene `gluteal`. |
| 1744 | Peso muerto piernas rígidas con barra | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1745 | Peso muerto piernas rígidas con mancuernas | hamstring | gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1746 | Pierna barra buenos días rígido | lower-back | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1749 | Remos medios con barra recta en banca | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1751 | Salto cruzado | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1752 | Peso muerto sumo bandas | hamstring | adductors, forearm, gluteal, lower-back, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1753 | Peso muerto sumo cadenas | hamstring | adductors, forearm, gluteal, lower-back, quadriceps, trapezius, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1754 | Superman | lower-back | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1755 | Lanzamiento de pecho supino | triceps | chest, deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1756 | Lanzamiento sobre la cabeza a un brazo supino | abs | chest, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1757 | Lanzamiento sobre la cabeza a dos brazos supino | abs | chest, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1759 | Suspendido flexión | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1761 | Suspendido remo | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1762 | Suspendido sentadilla dividida | quadriceps | adductors, calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1763 | Svend Press | chest | deltoids, forearm, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1764 | Remo con barra t mango | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1769 | Volteo de neumático | quadriceps | calves, chest, deltoids, forearm, gluteal, hamstring, lower-back, trapezius, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1773 | Peso muerto con barra trampa | quadriceps | gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1781 | Dos brazo kettlebell cargada | deltoids | calves, gluteal, hamstring, lower-back, trapezius | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1782 | Dos brazo kettlebell envión | deltoids | calves, quadriceps, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1783 | Dos brazo kettlebell press militar | deltoids | triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1784 | Dos brazo kettlebell remo | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1785 | Supino polea jalones | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1788 | Remo al mentón en polea | trapezius | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1789 | Remo al mentón bandas | trapezius | deltoids | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1791 | Jalón con barra v | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1792 | Dominada con barra v | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1793 | Balanceo vertical | hamstring | deltoids, gluteal, quadriceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1795 | Hiperextensión con balón con carga | lower-back | gluteal, hamstring, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1798 | Con carga salto sentadilla | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1799 | Con carga dominadas | upper-back | biceps, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1800 | Con carga sentadilla sissy | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1802 | Con carga sentadilla | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1803 | Press de banca agarre amplio con barra | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1804 | Press de banca declinado con barra | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1805 | Pullover declinado con barra | chest | deltoids, triceps | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1806 | Jalón tras nuca agarre amplio | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1807 | Dominada de agarre amplio posterior | upper-back | biceps, deltoids, upper-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1809 | Sentadilla con barra piernas abiertas | quadriceps | calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1810 | Peso muerto piernas abiertas | hamstring | adductors, gluteal, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1811 | Esprints | abs | — | — | Rechazado — el canónico no declara secundarios; no hay candidato a co-primario. |
| 1817 | Caminata con yugo | quadriceps | abs, adductors, calves, gluteal, hamstring, lower-back | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
| 1818 | Zercher sentadilla | quadriceps | calves, gluteal, hamstring | — | Diferido — sin evidencia específica por ejercicio para elevar un secundario. |
