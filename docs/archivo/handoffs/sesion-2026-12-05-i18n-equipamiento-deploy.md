> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Sesión 2026-12-05 — i18n, equipamiento real y deploy

> Informe de cierre de la sesión. Reúne la auditoría i18n, la corrección de equipamiento, la verificación en dispositivo físico, el review, el push y la reconciliación de `PLAN.md`.

## 1. Resumen ejecutivo

- **Auditoría i18n completa:** locales ES/EN con paridad total; los leaks eran de render/datos, no del diccionario. Se corrigieron textos crudos y se agregó re-localización de rutinas/días.
- **Equipamiento real:** se agregaron 3 tokens (`barra de dominadas`, `barras paralelas`, `cajón`) y se re-etiquetaron 12 ejercicios que exigían implemento; catálogo **v10** y `SEED_VERSION 33`.
- **Verificación:** `tsc -b` OK, build OK, suite **2524 passed + 1 skipped**; smoke en **RMX5085** y en **producción** (`app.gymlab.dev`) sin `pageerror`.
- **Entrega:** `main` pusheado y deployado por Cloudflare; `origin/main` quedó al día.
- **Pendiente:** `PLAN.md` 147.6 (validación de `uid` v7 en teléfono) quedó a medias porque el dispositivo se desconectó.

## 2. Auditoría i18n

### Cobertura

- 2.838 claves ES / 2.838 EN, **0 faltantes**. Los 146 valores idénticos son marcas/unidades/nombres propios.
- 873 ejercicios, 68 rutinas, 220 días, 36 guías, 6 papers y 171 alimentos con overlay EN completo.
- Los nombres propios en inglés (Hip Thrust, Zottman, etc.) se preservan.

### Correcciones (Fase 1)

| Área | Problema | Archivos |
|---|---|---|
| Perfil | Mejores marcas con nombres crudos | `pages/PerfilPage.tsx` |
| Objetivos | Nombres crudos en metas/picker | `pages/ObjetivosPage.tsx` |
| Estadísticas | Selector y gráfico de carga crudos | `components/stats/EntrenoTab.tsx`, `EntrenamientoStats.tsx`, `LoadRangeChart.tsx` |
| Home | Alertas de estancamiento crudas | `pages/EntrenarPage.tsx` |
| «Más» | Título de rutina activa crudo | `pages/MasPage.tsx` |
| Ejercicios | 6 instrucciones extra en español | `i18n/catalog/instructionTemplatesEn.ts` |
| Medidas/Grasa | Tooltips de «cómo medir» en español | `i18n/catalog/bodyGuidesEn.ts`, páginas |
| Suplementos | 8 nombres por defecto persistidos en español | `i18n/catalog/supplements.ts`, `SupplementRow.tsx` |
| Accesibilidad | aria-labels en español | `CompositionDonut.tsx`, `DrillDownPanel.tsx` |
| Reporte | Cuerpo/asunto del email en español | `domain/report.ts`, `ReportBugSection.tsx` |
| Arranque | Error del seed en español | `SeedingGate.tsx` |
| Sesión | Fallbacks de undo/repetir | `useActiveSession.ts`, `RepeatLastButton.tsx`, `RutinaDetailPage.tsx` |

### Nombres de rutina/día (Fase 2)

- Metadatos aditivos **sin migración**: `Routine.titleAuto` (`'plan' | 'source'`) y `RoutineDay.nameAuto` (`'day' | 'source'`).
- `localizeRoutine`/`localizeRoutineDay` reconstruyen planes y días automáticos en el idioma activo, en **ambas direcciones** (ES↔EN), y respetan cualquier texto editado.
- Propagación por `routineDraftPayload`, `routines`, `routineResolution`, `routinePersistence`, `routineRepo`, `routineDraftStore`, `useRoutineDraft`, `OnboardingWizard`.
- El builder localiza título/días y conserva la descripción cruda (evita persistir texto de otro idioma al editar solo el título).

## 3. Equipamiento real (F116 follow-up)

### Decisión

El usuario aprobó agregar categorías específicas en vez de reutilizar `barra`/`otro`.

### Tokens nuevos

`barra de dominadas` (Pull-up bar), `barras paralelas` (Dip bars), `cajón` (Plyo box / step), con labels ES/EN e iconos.

### 12 filas corregidas

| Implemento | IDs |
|---|---|
| `barras paralelas` | 5 `fondos-en-paralelas`, 1196 `dips-triceps-version` |
| `barra de dominadas` | 7 `dominadas`, 38 `hanging-leg-raise`, 1149 `chin-up`, 1283 `gorilla-chin-crunch`, 1296 `hanging-pike`, 1792 `v-bar-pullup`, 1807 `wide-grip-rear-pull-up` |
| `banco` | 1064 `bench-jump`, 1252 `flat-bench-leg-pull-in` |
| `cajón` | 1742 `step-up-with-knee-raise` |

### Catálogo y versiones

- `public/catalog/exercises-v10.json` regenerado (821 filas).
- `CATALOG_VERSION = 'v10'`; `SEED_VERSION = '33'`.
- `exercises-v8.json` y `exercises-v9.json` se conservan en disco como rollback pero **se excluyen del precache** (`globIgnores`); solo v10 se precachea.
- Tests: 12 equipos + filtro sin soporte + whitelist de `bancoTagging`.

## 4. Verificación

### Local

- `npx tsc -b`: OK.
- `npm run build`: OK.
- `npm test`: **2524 passed + 1 skipped**.

### Dispositivo físico — RMX5085 (Android 16/API 36)

- Release firmada con el keystore del repo, `adb install -r` sobre la existente (misma firma, datos preservados).
- CDP (con `webContentsDebuggingEnabled` temporal, luego revertido):
  - `root=1`, app montada, **0 `pageerror` / 0 `console.error`**.
  - Catálogo v10 servido: 821 filas; `1149 → [peso corporal, barra de dominadas]`, `1196 → [peso corporal, barras paralelas]`, `1742 → [peso corporal, cajón]`, `1064 → [peso corporal, banco]`.
  - Chips visibles ES/EN.
  - Con `['maquina']`: “Dominada supina”, “Fondos versión tríceps” y “Paso al cajón…” → **0 resultados**; al agregar soporte → **1**.
  - Idioma y equipamiento del teléfono restaurados (ES, `['maquina']`).
- Build limpia reinstalada (sin debugging); arranca sin `FATAL EXCEPTION`.

### Producción

- Push a `main` → Cloudflare buildó y publicó en ~75 s.
- `assets/index-qgNG42lD.js` (build nueva).
- `https://app.gymlab.dev/catalog/exercises-v10.json` → **200** (821 filas) con el equipo corregido.
- Chunks `i18n`/`en` publicados con los labels nuevos.
- Smoke headless: `root=1`, título correcto, **0 `pageerror`**.

## 5. Review (RDD)

- **i18n:** primer candidato `review-8f5ca719b4e37983` → finding crítico R3-1 corroborado; el validador rechazó la primera corrección (descripción localizada persistida al editar solo el título). Se corrigió (descripción cruda + filas mixtas) y el candidato `review-d665978b1c94e5ff` quedó **aprobado**.
- **Equipamiento:** el review se detuvo con `lens_context_budget_exceeded` porque `exercises-v10.json` (296 KB) no entra en el presupuesto del reviewer. No es un bug del producto: el artefacto está commiteado y `catalogRuntime.test.ts` fija la paridad TS↔JSON. Sin receipt nativo limpio para ese candidato.

## 6. Git y deploy

- `main` avanzó por fast-forward desde `feat/f116-peso-corporal`.
- Refs publicadas:
  - `origin/main` (incluye i18n + equipamiento + PLAN).
  - `origin/feat/f116-peso-corporal`.
  - `origin/feat/stats-nocturno-minimal` (4 commits que estaban sin push).
- **0 commits sin push** en cualquier rama local.
- Cloudflare despliega desde `main`; pushear la rama sola no actualizaba `app.gymlab.dev`.

## 7. PLAN.md — reconciliación

**Marcado como hecho con evidencia:**
- 94.6 (escaneo de emojis/`✓`: 0 coincidencias) → Fase 94 cerrada.
- 145.1 (`ponytail 5.3.3` verificado) → Fase 145 en curso.
- F115 y F116 cerradas (merge y deploy en `main`); 116.4 agregada como hecha.
- Encabezados de F151, F152, F153, F155, F156 y F157 corregidos a COMPLETADA (todas sus tareas ya estaban `[x]` y el bloque declaraba “ninguna tarea pendiente”).

**Pendiente verificado:**
- 147.6: el dispositivo se desconectó antes de inspeccionar `uid` v7; queda pendiente reconectar.
- F100 (cuentas/backend), 117 (flujo), F124 (red de telemetría), F126 (declaraciones Play + texto iOS/HealthKit; la política aún menciona HealthKit), M1–M5, F130 (Play), F131 (Cloudflare), F135 (widget), 145.2/145.3 (contrato ponytail), 148–150 (cuentas/sync/offline), 154.3–154.7 (diferidas; 154.6 pendiente).

## 8. Riesgos / notas

- El review de equipamiento no tiene receipt nativo por el límite de contexto del reviewer; la garantía es el test de paridad y la verificación en dispositivo/producción.
- El deploy de Cloudflare quedó atado a `main`; cualquier trabajo futuro debe mergearse a `main` para publicarse.
- La PWA puede servir shell viejo hasta que el service worker se actualice; el hash del bundle ya cambió, así que un reload normal lo toma.

## 9. Comandos reproducibles

```powershell
# Verificación
cd gymlab-app
npx tsc -b
npm run build
npm test

# Catálogo runtime
$env:CATALOG_VERSION='v10'; node scripts/tools/genCatalog.cjs

# Android (release firmada)
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
npx cap sync android
.\android\gradlew.bat -p .\android assembleRelease
adb install -r android\app\build\outputs\apk\release\app-release.apk

# Deploy (si se hiciera manual)
npx wrangler deploy
```
