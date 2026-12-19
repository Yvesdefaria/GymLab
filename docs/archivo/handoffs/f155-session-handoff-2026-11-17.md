> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Handoff — F155 (superficies) y cierre muscular — sesión 2

- **Fecha:** 2026-11-17 (segunda sesión del día)
- **Rama:** `main` · base `137a8d94` · último commit **`460a0b25`**
- **Working tree:** tracked limpio. Queda ruido **untracked fuera de `gymlab-app`** (`.claude/`, `.config/`, `.opencode/`, `reports/`, `*.bak`): es tooling, no se commitea.
- **Documento anterior (leer primero si hace falta contexto):** `docs/muscle-dummy-handoff-2026-11-17.md` (mapa muscular, F151-F154).
- **Actualización 2026-11-18:** F155.5 y **F156 cerradas**. Para retomar, usar **`docs/f156-heatmap-session-handoff-2026-11-18.md`**; este documento queda como historial de la sesión del 17.
- **Verificación al cerrar:** `npm run build` limpio · suite **274 archivos / 2414 passed + 1 skipped** · emulador Pixel_10 API 37 **corriendo** (app instalada con el build de F155.2; F155.3/F155.4 no se instalaron).
- **Verificación posterior (2026-11-18):** build actual instalado en Pixel_10 y **F155.3 + F155.4 verificadas en el emulador** (ver tabla).

---

## 1. Qué se entregó en esta sesión (commits)

| Commit | Qué |
|---|---|
| `56373545` | Fix: la rampa de fatiga no se invierte en la paleta `crimson` (alfa 25/25/40/55). |
| `3d4c5092` | Docs: verificación visual del mapa en las 6 paletas × 2 temas. |
| `67a7727c` | Docs: auditoría del lote 1 (114 ejercicios, F153.4). |
| `ab8ebeac` | Docs: contraste con EMG/fuentes; dos propuestas revertidas (pullover, rack pull). |
| `d6f9fbf8` | Feat: aplicación de los 59 `muscles` del lote 1 al catálogo. |
| `d54387b4` | Feat: 50 Remo al mentón y 51 Patada de tríceps. Cobertura 866/873 (99 %). |
| `bd6ef667` | Docs: pendientes no bloqueantes en PLAN. |
| `56dc04f5` / `374d5570` | F155.1: spec + cobertura planeada en el editor de rutina. |
| `45c62f68` | Fix: «1 día» en el resumen de cobertura. |
| `ec5cbd1d` / `4c293e7b` | F155.2: spec + explorador `/musculos` + **catálogo runtime v3/seed 26**. |
| `f454d10f` / `a4f83eb2` | F155.3: spec + veredicto de progresión en el resumen. |
| `460a0b25` | F155.4: discos inline por serie. |

**Catálogo runtime — importante:** el runtime lee `public/catalog/exercises-v3.json` (821 extras), no los `.ts` de `exercisesExtra`. Se generó v3 con los 11 `muscles` de los extras, se borró v2, `CATALOG_VERSION = 'v3'` y `SEED_VERSION = '26'`. **Cualquier cambio futuro de `muscles` en ids ≥ 1000 exige regenerar el JSON y subir `CATALOG_VERSION` + `SEED_VERSION`.** Lo protege `tests/unit/data/catalogRuntime.test.ts`.

---

## 2. Arquitectura que hay que respetar (pedido explícito del usuario)

> «acoplamiento mínimo… que la lógica no esté repetida ni tenga varios cálculos dependiendo del componente… unificada… y que la info que dé sea veraz».

- **Una sola fuente de verdad por regla.** Ejemplos ya hechos:
  - Músculos: `domain/muscleMap.ts` + `data/exerciseMuscles.ts`.
  - Cobertura: `domain/plannedCoverage.ts` + `useRoutineCoverage` (la hoja solo pinta).
  - Explorador: `domain/muscleExplorer.ts` + `useMuscleExplorer`.
  - Progresión: `domain/progression.ts` (umbrales exportados) + `useSessionVerdicts` (único adaptador) + `SessionVerdicts` (presentacional).
  - Discos: `domain/calculators/plates.ts` + `PlateLine` (solo formatea).
- **Nada de cálculos en componentes.** Si una superficie necesita un número, va a dominio puro + un hook adaptador; el componente recibe el resultado.
- **Veracidad antes que completar:** si falta el dato se dice («Sin plan registrado», «faltan X kg»), no se inventa.
- **Sin auto-aplicar:** los veredictos son informativos; no modifican rutinas ni sesiones.

---

## 3. Estado de F155

| Tarea | Estado |
|---|---|
| 155.1 Cobertura planeada en el editor | ✅ botón fijo + hoja; rutina completa, 10 grandes, neutral; verificado en emulador |
| 155.2 Explorador de músculos | ✅ `/musculos` + `/musculos/:slug`; entrada desde `/cuerpo`; verificado en emulador (multi-segmento y slug inválido) |
| 155.3 Veredicto por ejercicio en el resumen | ✅ regla aprobada (OpenGym + ACSM); `planSnapshot`; **verificado en emulador** (4×8 @60 → «Subir» 62.5 kg · 5-8; sesión libre → «Sin plan registrado») |
| 155.4 Discos inline por serie | ✅ `PlateLine` bajo cada serie de barra; **verificado en emulador** (61 kg → «faltan 1 kg», 60 → discos, 20 → «Solo barra»); faltante en **kg** |
| 155.5 Heatmap anual | ✅ `/calendario` con 53×7, minutos y cuartiles; verificado en emulador (ver handoff del 18) |

### Specs
- `docs/superpowers/specs/2026-11-17-f155-1-cobertura-planeada-design.md`
- `docs/superpowers/specs/2026-11-17-f155-2-explorador-musculos-design.md`
- `docs/superpowers/specs/2026-11-17-f155-3-veredicto-progresion-design.md`

### Regla de progresión (F155.3), resumen
Tope = `targetReps`; base = tope−3. Series del plan, sin warmups; extra no mueve el plan.
- **Subir:** todas ≥ tope → +2,5 kg (superior) / +5 kg (inferior), reps a la base.
- **Mantener:** todas completas, alguna < tope, ninguna ≥2 bajo la base; próxima = serie baja + 1.
- **Bajar:** una serie ≥2 bajo la base → −5 %.
- **Deload:** 3 sesiones seguidas sin cumplir, sin mejorar la serie baja → −10 % y ~50 % de series.
- Escapes: cambio de peso, cambio de plan, mejora de la serie baja al mismo peso.
- Cuerpo a cuerpo: reps, nunca kg. Sin plan: «Sin plan registrado». Asistidas: no aplica.

---

## 4. Lo que queda (en orden sugerido)

1. **F155.5 — Heatmap anual.** ✅ hecho el 2026-11-18 (commit `83843423`): `/calendario`, 53×7, minutos y cuartiles; spec `docs/superpowers/specs/2026-11-18-f155-5-heatmap-anual-design.md`.
2. **Inventario de discos (follow-up de F155.4).** Si se quiere «faltan X discos» literal: pares por tamaño en Ajustes (default estándar), `plateStack` con faltante, `PlateLine`/modal. Hoy el faltante es en kg porque no hay inventario.
3. **Verificar F155.3 y F155.4 en el emulador.** ✅ hecho el 2026-11-18 (build actual en Pixel_10).
   - F155.3: 4×8 @60 completadas → «Subir» 62.5 kg · 5-8; plantilla rápida sin plan → «Sin plan registrado».
   - F155.4: 61 kg → «faltan 1 kg», 60 kg → «Por lado» (20), 20 kg → «Solo barra». 0 pageerror.
4. **F156 — cierre y verificación.**
   - Emulador: `root.children > 0`, body con texto, **0 pageerror**, ruta multi-segmento.
   - Rendimiento del mapa en dispositivo real.
   - CHANGELOG/PLAN al día (ya se fueron marcando).
   - **156.4:** nota de licencias **y pantalla de licencias dentro de la app** (Ajustes → Acerca de): MIT MuscleMap + Unlicense Free Exercise DB.
   - Ningún archivo AGPL en el repo.
5. **F153.5 — pase ciego 20 %.** Bloqueado: el runtime denegó permiso de subagentes. Requiere auditor independiente.
6. **F153.7 — lotes 2..N.** 739 ejercicios con semilla sin auditar; incremental, por grupos de mayor uso.
7. **F153.8 — huérfanos.** `serratus` y `tibialis` en 0; `hip-flexors` solo 0,4. Contenido nuevo.
8. **F157 — casos borde (diferida por el usuario).**
   - 157.1 `neck`: 7 ejercicios sin precisión (ids `1335, 1336, 1414, 1415, 1446, 1605, 1627`); decisión #2 (recomendación: `trapezius`).
   - 157.2 multi-primario en compuestos (la evidencia de peso muerto lo respalda; 464 compuestos).
   - 157.3 `obliques`; 157.4 errores del dataset; 157.5 `abductors → gluteal`; 157.6 `1587 Bíceps sentado` (estiramiento usado como ejercicio).
9. **154.6 — kg reales** en peso corporal/asistidas/unilaterales: afecta volumen y 1RM, no fatiga.
10. **Decisiones de producto abiertas:** #2 `neck`, #3 multi-primario, #4 secundario 0,4 vs 0,5 (cambia números de F137), #5 modo volumen/balance.

---

## 5. Cómo retomar

```powershell
cd gymlab-app
npm run build     # typecheck real (tsc -b)
npm test          # 274 archivos / 2414 + 1 skipped
git log --oneline -5
```

Leer, en este orden: este documento → `PLAN.md` (F155/F156/F157) → las specs de F155.1-3 → el documento anterior del mapa si se toca músculos/fatiga.

### Emulador (receta probada)

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_10   # si no corre
npm run android:sync
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\android\gradlew.bat -p .\android assembleDebug
& $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
& $adb shell input keyevent KEYCODE_WAKEUP; & $adb shell wm dismiss-keyguard
& $adb shell am force-stop com.gymlab.app
& $adb shell am start -n com.gymlab.app/.MainActivity
$p = ((& $adb shell pidof com.gymlab.app) -join '').Trim()
& $adb forward --remove-all; & $adb forward tcp:9222 localabstract:webview_devtools_remote_$p
```

**Trampas ya pagadas:**
- **CDP:** usar `http://127.0.0.1:9222`, no `localhost` (resuelve IPv6 y da `ECONNREFUSED`).
- **Service worker:** tras `adb install -r`, el SW sirve el bundle viejo; desregistrar SW y borrar cachés antes de medir (los scripts e2e ya lo hacen).
- **Arranque en frío:** el seed tarda ~45 s; esperar a que desaparezca «Cargando GymLab», no usar timeouts fijos.
- **`npm run android:sync`** reescribe `android/app/capacitor.build.gradle` y `android/capacitor.settings.gradle` con rutas locales: **no commitear**, revertir con `git checkout --`.
- **Python en `%TEMP%\opencode`:** hay un `struct.py` ajeno que shadowea el stdlib. Correr scripts en un subdirectorio limpio (p. ej. `%TEMP%\opencode\f1552\`).
- **Review nativo:** el switch global está ON; el candidato es el **diff del workspace antes de commitear**. `gentle-ai review assess --cwd . --agent opencode --json --untracked-scope=exclude --expected-untracked-inventory=<hash de status>`. Con `medium/under_budget` no hay review debido.
- **No push:** el usuario pushea a mano.

### Capturas / mockups
- Mockups de F155.1: `.superpowers/brainstorm/f155-coverage/content/` (local, ignorado).
- Capturas de F155.1/F155.2: `%TEMP%\opencode\palette-check\` y `%TEMP%\opencode\f1552\`.

---

## 6. Archivos nuevos/importantes de esta sesión

**Dominio:** `domain/muscleMap.ts`, `domain/plannedCoverage.ts`, `domain/muscleExplorer.ts`, `domain/progression.ts`, `domain/calculators/plates.ts`.
**Datos:** `data/exerciseMuscles.ts`, `data/seed/muscles/muscleSeed.ts`, `public/catalog/exercises-v3.json`, `scripts/build-muscle-seed.mjs`.
**Hooks:** `useRoutineCoverage`, `useMuscleExplorer`, `useSessionVerdicts`.
**UI:** `components/body/MuscleDummy.tsx` (modo `heat`), `components/routines/RoutineCoverageSheet.tsx`, `pages/MusculosPage.tsx`, `pages/MusculoDetailPage.tsx`, `components/workout/SessionVerdicts.tsx`, `components/workout/PlateLine.tsx`.
**Tests clave:** `tests/unit/domain/{progression,plannedCoverage,muscleExplorer,muscleMap,muscleFatigueByMuscle}.test.ts`, `tests/unit/data/{muscleSeed,manualMuscles,catalogRuntime,workoutSession}.test.ts`, `tests/unit/components/workout/{sessionVerdicts,plateLine}.test.tsx`, `tests/unit/pages/{musculosPage,musculoDetailPage,rutinaBuilderCoverage}.test.tsx`.
**Docs:** las 3 specs de F155, `docs/muscle-audit-lote1-2026-11-17.md`, `docs/muscle-dummy-handoff-2026-11-17.md`, `docs/muscle-seed-report-2026-11-16.md`.

---

## 7. Riesgos / cosas a no olvidar

- **Sesiones sin `planSnapshot`** (viejas, «repetir última», ejercicios sueltos): el veredicto dice «Sin plan registrado». Es deliberado.
- **`SEED_VERSION` 26:** si se toca, la app re-siembra catálogo/rutinas; conserva rutinas custom y metadatos. No lo subas sin motivo.
- **Catálogo JSON:** editar solo los `.ts` de extras no cambia el runtime. Regenerar el JSON y subir versión.
- **`PlateLine`** asume barra de **20 kg** y discos en **kg**; en lb la conversión del modal/plate line es la heredada. Inventario real = follow-up.
- **Cobertura** 866/873 (99 %): 61 manuales, 805 semilla, 7 `neck`. La sección de Ajustes la muestra.
- **F155.3/155.4 sin emulador:** el build instalado es el de F155.2. Verificar antes de F156.
- **Ruido untracked:** no stagear `.claude/`, `.config/`, `.opencode/`, `reports/`, `*.bak`.
- **Baseline de tests:** 274 archivos / 2414 passed + 1 skipped. Si cambia, revisar antes de commitear.
