> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Handoff — migración del mapa muscular (dummy)

- **Fecha de cierre:** 2026-11-17
- **Rama:** `main` · commit base `137a8d94` (docs: cerrar la sesion de F114)
- **Estado del working tree:** **todo sin commitear** (ver §10). Nada roto: build y suite verdes.
- **Documentos de contexto:** `docs/muscle-dummy-audit-2026-11-16.md` (auditoría completa de OpenGym) y `docs/muscle-seed-report-2026-11-16.md` (join con Free Exercise DB).

---

## 1. Qué se hizo, en una línea

Se sustituyó el muñeco de rectángulos por el **mapa anatómico de 18 músculos** (geometría MIT), se construyó el **modelo de pesos por ejercicio** con una **semilla legal de 823 ejercicios**, y la fatiga pasó de «horas desde el último entreno por grupo» a **dosis acumulada con decaimiento por músculo**.

---

## 2. Criterio de trabajo que fijó el usuario

> «No necesito toda la lógica de OpenGym porque sí, solo lo que falte para que funcione bien y aquello que sea más acertado en cálculos y métricas.»

Cada pieza entra **solo** por (a) sin ella el mapa no funciona, o (b) hace un cálculo más exacto que el nuestro. Todo lo demás se documenta y se deja fuera, aunque exista en el proyecto de origen.

---

## 3. Estado por fase (`PLAN.md`)

| Fase | Estado | Nota |
|---|---|---|
| **151** Base legal y geometría | ✅ hecha | falta la pantalla de licencias dentro de la app |
| **152** Modelo de 18 slugs | ✅ hecha | 152.6 (migración Dexie) **no necesaria** |
| **153** Semilla y auditoría | 🟡 parcial | 153.1-3, 153.6 y 153.9 hechas; **falta 153.4/153.5/153.7/153.8** |
| **154** Motor de fatiga por músculo | ✅ hecha | 154.1 y 154.3-154.7 **diferidas por criterio** |
| **155** Superficies derivadas | ⬜ pendiente | cobertura planeada, explorador, veredicto, discos inline, heatmap |
| **156** Cierre y verificación | ⬜ pendiente | emulador ✅ ya hecho para lo construido; falta CHANGELOG/PLAN de cierre |
| **157** Casos borde de la semilla | ⏸ diferida por el usuario | `neck`, multi-primario, oblicuos, errores del dataset |

---

## 4. Lo construido (por archivo)

### Geometría y componente

| Archivo | Qué |
|---|---|
| `src/lib/body-paths.ts` (nuevo, 92,1 KB) | Geometría de MuscleMap (Melih Colpan, **MIT**). Header intacto. **No** renombrar a `.js`: rompe `tsc -b` con `TS7016`. |
| `src/components/body/MuscleDummy.tsx` (reescrito) | Render de 18 músculos + 7 inertes, 4 vistas, carga diferida con caché, teclado/ARIA, hairline `stroke-bg`. Misma API de props + `slugLevels` y `highlightMuscles`. |
| `src/components/body/muscleLabels.ts` (nuevo) | 18 claves i18n tipadas. |
| `src/domain/muscleMap.ts` (nuevo) | `MUSCLE_SLUGS`, `MUSCLE_GROUP_SLUGS`, `SLUG_GROUP`, `ZONE_SLUG`, `resolveMuscles`, `muscleCoverage`, pesos `PRIMARY_WEIGHT = 1` / `SECONDARY_WEIGHT = 0.4`. |

### Datos

| Archivo | Qué |
|---|---|
| `scripts/build-muscle-seed.mjs` (nuevo) | Genera la semilla desde el recorte versionado. BOM-safe, determinista. |
| `scripts/data/free-exercise-db.trim.json` (nuevo, 102 KB) | Recorte de Free Exercise DB (**The Unlicense**, dominio público). Claves cortas `p/s/m/f/c`. |
| `src/data/seed/muscles/muscleSeed.ts` (nuevo, **generado**, 46 KB) | 823 ejercicios: `p` (primarios) y `s` (secundarios). |
| `src/data/exerciseMuscles.ts` (nuevo) | `musclesOf(ex)` (semilla + cascada) y `musclesForWorkoutExercise(snapshot, ex)`. |
| `src/domain/types.ts` | `Exercise.muscles?` y `Workout.muscleSnapshot?`. |

### Motor de fatiga

| Archivo | Qué |
|---|---|
| `src/domain/muscleFatigue.ts` | `fatigueByMuscle`, `muscleFatigueLevelOf`, `groupLevelsFromMuscles`, `fatigueHalfLifeHours`, `workoutInstant` exportado. `fatigueColorClass` pasó a **solo relleno**. |
| `src/domain/bodyProgress.ts` | `fatigueCounts(fatigue, universe)` — ahora recibe el universo (10 grupos o 18 músculos). |
| `src/data/workoutSession.ts` | Al terminar, resuelve el catálogo y persiste `muscleSnapshot`. |
| `src/pages/CuerpoPage.tsx` | Fatiga por músculo; el grupo vale lo que su músculo más fatigado. |
| `src/pages/EjercicioDetailPage.tsx` + `ExerciseMuscleCard` | La ficha resalta los músculos reales. |
| `src/components/settings/MuscleCoverageSection.tsx` (nuevo) + `AjustesPage` | Medidor de cobertura. |

### Tests nuevos

`tests/unit/domain/muscleMap.test.ts` (11) · `tests/unit/domain/muscleFatigueByMuscle.test.ts` (10) · `tests/unit/data/muscleSeed.test.ts` (6) · `tests/unit/data/workoutSession.test.ts` (+2) · `tests/unit/components/body/muscleDummy.test.tsx` (reescrito, 4).

### Scripts de emulador

`tests/e2e/scripts/smoke_emulator.py` (ampliado a 10 rutas, con purge de service worker y espera de arranque) · `tests/e2e/scripts/verify_muscle_map.py` (nuevo: inyecta un entreno y comprueba el color por músculo).

---

## 5. Decisiones tomadas y por qué

| Decisión | Razón |
|---|---|
| Solo se copia la **geometría** (MIT); el resto de OpenGym es **AGPL v3** y no se toca | GymLab es propietario y va a las stores |
| La semilla sale de **Free Exercise DB** (Unlicense, verificado por API de GitHub) | es legal, gratuita y ya indexada a nuestros `externalId` |
| Los dos fallbacks (**zonas** y **grupo**) reparten **1.0 en total** | si `pierna` expandiera 1.0 por músculo, una serie contaría como cuatro |
| Un músculo nunca entrenado devuelve **`null`**, no `0` | «sin datos» ≠ «recuperado» |
| El nivel de un **grupo** = el de su músculo **más fatigado** | no se inventa un dato de grupo que ya no existe |
| Fatiga: `8 series = 1.0`, tope **12**/sesión/músculo, vida media **24/30/48 h**, saturación `1-exp(-v)`, ventana **30 días** | es la dosis; el reloj anterior no distinguía 20 series de 2 |
| **Sin migración de Dexie** para `muscleSnapshot` | Dexie no indexa propiedades del objeto; los entrenos previos se resuelven en vivo |
| RIR, ancla de 1RM y ganancia agudo:crónico **diferidos** | con RIR apagado (default) no cambian un solo número |
| `levelsOf` y el re-indexado de `attributeVolume` **no hechos** | solo sirven al modo volumen/balance, que no se pidió |
| Los 8 ejercicios `neck` quedan como baseline documentado | decisión del usuario: se ven en la Fase 157 |

---

## 6. Números de referencia (no volver a medirlos)

| Métrica | Valor |
|---|---|
| Catálogo | **873** ejercicios (`seedExercises` 52 + `seedExercisesExtra` 821) |
| Con `externalId` | **823** |
| Join con Free Exercise DB | **823 / 823 (100 %)** exacto, 0 sin match |
| Resuelven por semilla | **816** |
| Resuelven por grupo (solo `neck`) | **7** |
| Sin semilla (base curada) | **50** (48 de ellos los usan las rutinas) |
| Cobertura de precisión | **816 / 873 = 93 %** |
| Ejercicios distintos en las rutinas del seed | **114** (66 con semilla + 48 a mano) |
| Músculos | **18** · pintables por grupo **15** · huérfanos **3** (`serratus`, `hip-flexors`, `tibialis`) |
| Chunk de geometría | 93,27 kB · **40,92 kB gzip** (precache PWA) |
| `muscleSeed.ts` | 46 KB (va en el chunk de la ficha, no en el inicial) |
| Suite | **262 archivos / 2374 passed + 1 skipped** |
| Build | limpio |
| Emulador | Pixel_10 · API 37 · **10 rutas · 0 pageerror** · mapa 66 paths · ficha 6/66 con foco |

### Ids que hay que recordar

- **`neck` sin primario (8):** `1150, 1335, 1336, 1414, 1415, 1446, 1605, 1627` → Fase 157.1.
- **Desacuerdos semilla↔catálogo (8):** `1300, 1309, 1310, 1412, 1437, 1719, 1767, 1812` — abducciones que el catálogo archiva como `pierna` y la semilla como `gluteal`. `volumeGroup` ya las overridea al glúteo → **la semilla es la correcta**.

---

## 7. Pendiente, en orden sugerido

### 7.1 Inmediato

1. **Commitear el working tree** (§10) o descartarlo por partes. Sin esto, la sesión siguiente hereda 20 archivos sueltos.
2. ~~**Verificación visual** de las **8 paletas × 2 temas** en el mapa (nadie lo miró todavía).~~ **Hecha (2026-11-17, misma sesión)**: ver §12.

### 7.2 Fase 153 — la precisión

| Tarea | Qué falta | Criterio |
|---|---|---|
| **153.4** | Auditar los **114** del lote 1: revisar los 66 con semilla + asignar a mano los **48** de la base curada | tabla revisable por el usuario; contrato 1.0 / 0.4 / 0 explícito / omitido |
| **153.5** | Pase ciego sobre el 20 % | desacuerdo ≤ 20 % |
| **153.7** | Lotes 2..N del resto del catálogo | mismo formato |
| **153.8** | Contenido para los 3 huérfanos | ≥1 ejercicio real por músculo |

### 7.3 Fase 155 — superficies

Cobertura planeada en el editor de rutina · explorador de músculos con conteo · veredicto por ejercicio en el resumen de sesión · desglose de discos inline por serie · heatmap anual.

### 7.4 Fase 156 — cierre

Marcar checkboxes, CHANGELOG, nota de licencias y verificación final en emulador.

### 7.5 Fase 157 — casos borde (diferida por el usuario)

`neck` → `trapezius` o sin dato · multi-primario en los **464 compuestos** · separar `obliques` · errores del dataset · `abductors → gluteal` vs `gluteo:medio`.

### 7.6 Pendiente suelto

**154.6** — kg reales en peso corporal / asistidas / unilaterales. Es más exacto, pero afecta volumen y 1RM, no la fatiga.

---

## 8. Decisiones que necesitan al usuario

| # | Decisión | Mi recomendación |
|---|---|---|
| 1 | Los 8 abductores: ¿manda el catálogo (`pierna`) o la semilla (`gluteal`)? | **semilla** — anatomía y `volumeGroup` ya coinciden con ella |
| 2 | `neck`: ¿`trapezius` o «sin datos»? | `trapezius` (el trabajo de cuello carga trapecio superior) |
| 3 | Multi-primario en los 464 compuestos | sumar segundo primario **solo** donde es motor real (prensa, cargada); no inflar |
| 4 | Secundario **0.4** (OpenGym) vs **0.5** (nuestro actual) | 0.4 es comparable con la literatura; **cambia los números de volumen de F137**, así que es decisión de producto |
| 5 | ¿Se quiere el **modo volumen/balance** del mapa? | si sí, se justifican `levelsOf` y el re-indexado de `attributeVolume` a 18 slugs |
| 6 | Commit del trabajo de esta sesión | commitear en 3 unidades (ver §10) |

---

## 9. Cómo retomar

### Verificar

```powershell
cd gymlab-app
npm run build          # typecheck real
npm test               # 262 archivos / 2374
```

### Emulador (receta probada)

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_10      # si no está corriendo
npm run android:sync
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\android\gradlew.bat -p .\android assembleDebug
& $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
& $adb shell input keyevent KEYCODE_WAKEUP; & $adb shell wm dismiss-keyguard
& $adb shell am start -n com.gymlab.app/.MainActivity
$p = ((& $adb shell pidof com.gymlab.app) -join '').Trim()
& $adb forward --remove-all; & $adb forward tcp:9222 localabstract:webview_devtools_remote_$p
python tests/e2e/scripts/smoke_emulator.py
python tests/e2e/scripts/verify_muscle_map.py
```

### Dos trampas que costaron tiempo (no repetirlas)

1. **El service worker de la PWA sirve el bundle anterior** después de `adb install -r`. Sin desregistrar el SW y borrar cachés, el smoke **aprueba una versión vieja**. El script ya lo hace; cualquier verificación manual tiene que hacerlo también.
2. **Tras un arranque en frío el seed tarda ~45 s** y el emulador puede quedar con `systemui` en ANR. Los timeouts fijos dan falsos negativos: hay que esperar a que desaparezca «Cargando GymLab».

---

## 10. Working tree (todo sin commitear)

**Modificados:** `CHANGELOG.md`, `PLAN.md`, `src/components/body/MuscleDummy.tsx`, `src/components/exercise/ExerciseMuscleCard.tsx`, `src/data/workoutSession.ts`, `src/domain/bodyProgress.ts`, `src/domain/muscleFatigue.ts`, `src/domain/types.ts`, `src/i18n/locales/en/core.ts`, `src/i18n/locales/es/core.ts`, `src/pages/AjustesPage.tsx`, `src/pages/CuerpoPage.tsx`, `src/pages/EjercicioDetailPage.tsx`, `tests/e2e/scripts/smoke_emulator.py`, `tests/unit/components/body/muscleDummy.test.tsx`, `tests/unit/data/workoutSession.test.ts`, `tests/unit/domain/bodyProgress.test.ts`.

**Nuevos:** `docs/muscle-dummy-audit-2026-11-16.md`, `docs/muscle-seed-report-2026-11-16.md`, `docs/muscle-dummy-handoff-2026-11-17.md`, `scripts/build-muscle-seed.mjs`, `scripts/data/`, `src/components/body/muscleLabels.ts`, `src/components/settings/MuscleCoverageSection.tsx`, `src/data/exerciseMuscles.ts`, `src/data/seed/muscles/`, `src/domain/muscleMap.ts`, `src/lib/body-paths.ts`, `tests/e2e/scripts/verify_muscle_map.py`, `tests/unit/data/muscleSeed.test.ts`, `tests/unit/domain/muscleFatigueByMuscle.test.ts`, `tests/unit/domain/muscleMap.test.ts`, y `legal/TERCEROS.md` (raíz del repo).

**Sugerencia de 3 commits:**

1. `feat: mapa muscular anatómico de 18 músculos` (geometría, componente, i18n, muscleMap, tests, legal/TERCEROS).
2. `feat: semilla muscular y snapshot por ejercicio` (script, datos, exerciseMuscles, types, workoutSession, tests).
3. `feat: fatiga por músculo y medidor de cobertura` (muscleFatigue, bodyProgress, CuerpoPage, ficha, Ajustes, scripts e2e, docs, CHANGELOG, PLAN).

---

## 11. Riesgos abiertos

| Riesgo | Detalle |
|---|---|
| Precache PWA | +40,92 kB gzip por instalación |
| 8 paletas × 2 temas | **verificado 2026-11-17** (son 6 paletas reales; ver §12). La rampa de fatiga ya se lee de menor a mayor también en `crimson` |
| Datos de la semilla | 1 primario por ejercicio, sin oblicuos/serrato/flexores/tibial; 93 % de cobertura de precisión |
| `verify_muscle_map.py` | inyecta filas con ids `990001+` y las borra al final; si alguna vez existieran datos reales con esos ids, los pisaría |
| Modo volumen | `attributeVolume` sigue en 12 bandas; si se pide el modo volumen, hay que re-indexarlo y quedan dos modelos hasta entonces |

---

## 12. Verificación visual del mapa (2026-11-17, misma sesión)

Hecha con Playwright sobre el dev server (no emulador), inyectando 4 entrenos que producen los **4 niveles de fatiga + músculos sin datos** (pecho `sore`, bíceps `fatigued`, cuádriceps `warm`, gemelos `fresh`, resto sin datos).

- **Cobertura real: 6 paletas × 2 temas = 12 combinaciones** (el handoff decía 8; `PALETTES` tiene 6: gold, energy, crimson, electric, violet, gray).
- **Resultado objetivo:** en las 12, los 5 estados dan `fill` computado distinto entre sí y distinto de la silueta; 0 `pageerror`.
- **Defecto encontrado (corregido en la misma sesión) — `crimson` (noche y día):** `--color-gold` y `--color-danger` son el mismo rojo (`#e5484d` noche / `#b91c1c` día), así que con los valores iniciales (`fatigued` `gold/55`, `sore` `danger/35`) el estado más grave se veía **más leve**. Ahora la rampa ordena por alfa —`fresh` 25 %, `warm` 25 %, `fatigued` 40 %, `sore` 55 %— y la severidad se lee de menor a mayor en todas las paletas. Test de monotonía en `muscleFatigueByMuscle.test.ts`.
- **Observación menor:** `fresh` (`muted/25`) vs `noData` (`muted/10`) difieren solo en alfa; en noche se distinguen apenas. Es por diseño («sin datos» ≠ «recuperado»), no es defecto.
- Capturas: `%TEMP%\opencode\palette-check\*.png` (scratch, no versionado).
