> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Handoff — F155.5 y cierre F156 (sesión 2026-11-18)

- **Rama:** `main` · commits de esta sesión: **`d25863d4`** (verificación F155.3/4), **`4c35bc53`** + **`83843423`** (F155.5), **`8f4c16b4`** (cierre F156), **`610fae3e`** (F156.4).
- **Working tree:** tracked limpio. Sigue habiendo ruido untracked fuera de `gymlab-app` y `gymlab-app/.claude/`: no se commitea.
- **Baseline nuevo:** build limpio · suite **278 archivos / 2440 passed + 1 skipped** (tras F155.6).
- **Documento base:** `docs/f155-session-handoff-2026-11-17.md` (leer primero si hace falta el contexto de F151-F155.4).
- **Sesión siguiente:** `docs/handoff-2026-11-19.md` (F155.6, F156.2, F153.7 completa y F157.6).

---

## 0. Actualización 2026-11-19 — F155.6 inventario de discos

| Commit | Qué |
|---|---|
| `12ae479a` | Spec `docs/superpowers/specs/2026-11-19-inventario-discos-design.md`. |
| `54e1beb0` | **F155.6**: Ajustes → Discos (pares por medida) y faltante en discos por lado. |

- Decisiones del usuario: **sin inventario hasta configurar** (sigue «faltan 1 kg») y **pares por medida, faltante por lado** («faltan 2×20 kg por lado»).
- Dominio: `platesForWeight(target, bar, available, inventory?)`; con topes busca la mejor combinación (el greedy pedía 25+15 donde 20+20 sí entra); si el resto no es representable no inventa discos y la UI vuelve a kg.
- UI: `PlatesSection` en Ajustes; `PlateLine` y el modal leen `settings.plateInventory` (sin cadena de props).
- Verificado en Pixel_10: toggle + 1 par de 20 persiste tras recargar; calculadora 100 kg → «Faltan 1×20 kg por lado»; 0 `pageerror`; el emulador quedó sin inventario.
- **Pendiente del inventario:** discos en lb y set no estándar (fuera de alcance), peso de barra configurable.

### F156.2 — hardware real (2026-11-19)
- **RMX5085 (Android 16 / API 36)**, build **release firmado** con la keystore del repo. La app ya instalada era release: la instalación conservó los datos.
- Rutas: `/cuerpo`, `/ejercicios/press-de-pecho-con-barra`, `/musculos/chest`, `/calendario` → `root=1`, texto, **0 `pageerror`**.
- Render del mapa (`/mas` → `/cuerpo`): 5 corridas **331, 340, 353, 394, 435 ms** → **mediana 353 ms · 0 longtasks**. Emulador: 217 ms (referencia).
- El release no expone WebView debugging: se habilitó `android.webContentsDebuggingEnabled` **solo en el build de medición** y se revirtió con `git checkout -- capacitor.config.ts`; el build final reinstalado quedó sin debugging.
- Script: `%TEMP%\opencode\f15534\verify_f156_device.py` (CDP en `127.0.0.1:9223`).


---

## 1. Qué se hizo en esta sesión

| Commit | Qué |
|---|---|
| `d25863d4` | Docs: F155.3 y F155.4 verificadas en Pixel_10 (4×8 @60 → «Subir» 62.5 kg · 5-8; 61 kg → «faltan 1 kg»; 60 → discos; 20 → «Solo barra»). |
| `4c35bc53` | Spec del heatmap anual (`docs/superpowers/specs/2026-11-18-f155-5-heatmap-anual-design.md`). |
| `83843423` | **F155.5**: heatmap anual en `/calendario` (53×7, minutos, cuartiles). |
| `8f4c16b4` | Docs: cierre F156.1/F156.2 + chequeo AGPL. |
| `610fae3e` | **F156.4**: sección «Acerca de» en Ajustes + `legal/TERCEROS.md`. |

### F155.5 — decisiones que no hay que re-discutir
- Vive en `/calendario`, entre el mes y «Esta semana»; variante **A** (grid GitHub con scroll) elegida con mockups (`/.superpowers/brainstorm/f1555-heatmap/`, ignorado).
- Métrica **tiempo** (`workoutDurationMin`), no volumen: peso corporal y cardio quedaban en 0 kg.
- Cuartiles **sobre los días activos del usuario**; <4 días activos → nivel 2 parejo; empates al nivel inferior; futuros sin color.
- Dominio `buildYearHeatmap` en `domain/calendar.ts` + `components/calendar/YearHeatmap.tsx` presentacional. Sin hook nuevo: la página tiene `useWorkouts`.
- Refactor: `workoutLocalDate` unifica el fallback de fecha en `trainedLocalDates` y `volumeByLocalDate`.

### F156 — estado real
| Tarea | Estado |
|---|---|
| 156.1 rutas | ✅ 5 rutas en Pixel_10 API 37 con APK: `/cuerpo`, `/ejercicios/press-de-pecho-con-barra`, `/musculos/chest`, `/estadisticas`, `/calendario`; `root=1`, texto, 0 `pageerror`. |
| 156.2 rendimiento | ✅ **RMX5085 (Android 16 / API 36, release)**: mediana **353 ms**, peor 435 ms, 0 longtasks; emulador 217 ms como referencia. |
| 156.3 CHANGELOG/PLAN | ✅ |
| 156.4 licencias | ✅ Sección «Acerca de» en Ajustes (créditos + MIT completo desplegable + links), `legal/TERCEROS.md`, sin AGPL en el repo. |
| Criterio de fase | ✅ build+tests verdes, emulador sin pantalla negra, sin archivos AGPL. |

---

## 2. Lo que queda (orden sugerido)

1. **F153.5 pase ciego 20 %**: bloqueado por permisos de subagentes del runtime.
2. **F153.7 lotes 2..N** (739 con semilla) y **F153.8 huérfanos** (`serratus`, `tibialis`, `hip-flexors`).
3. **F157 casos borde** (diferida por el usuario): `neck` (7 ids), multi-primario, `obliques`, errores del dataset, `abductors`, `1587`.
4. **154.6 kg reales** en peso corporal/asistidas/unilaterales.
5. **Decisiones de producto abiertas:** #2 `neck`, #3 multi-primario, #4 secundario 0,4 vs 0,5, #5 modo volumen/balance.
6. **Inventario de discos — alcance no cubierto:** discos en lb, sets no estándar y peso de barra configurable.

---

## 3. Cómo retomar

```powershell
cd gymlab-app
npm run build     # typecheck real
npm test          # 276 archivos / 2426 + 1 skipped
git log --oneline -6
```

- Emulador: misma receta del handoff anterior (sección «Emulador» de `docs/f155-session-handoff-2026-11-17.md`). El emulador **se apaga solo** entre tandas: relanzarlo y esperar `sys.boot_completed=1`.
- Verificaciones de esta sesión quedaron en `%TEMP%\opencode\f15534\`: `verify.py`/`verify2.py` (F155.3/4), `verify_heatmap.py`, `verify_f156.py`, `verify_about.py`.
- Mockups: `.superpowers/brainstorm/f1555-heatmap/content/heatmap-variants.html` (servidor del visual companion ya apagado; no hace falta para retomar).

---

## 4. Trampas nuevas

- **`<details>` en Ajustes**: el contenido está en el DOM aunque esté colapsado; para tests de visibilidad usar `is_visible()` (Playwright) y no solo presencia.
- **Menciones legales**: el texto MIT va **verbatim y en inglés** (la licencia exige el aviso). No traducirlo ni resumirlo.
- **AGPL**: las menciones en docs son sobre OpenGym, que **no** está incorporado; no confundirlas con archivos con licencia AGPL.
- **Review nativo**: el candidato es el diff del workspace; `assess` con `--untracked-scope=select --intended-untracked=<rutas desde la raíz del repo>` y el `sha256` del inventario de `git status`. Los dos candidatos de esta sesión dieron `medium / under_budget`.
