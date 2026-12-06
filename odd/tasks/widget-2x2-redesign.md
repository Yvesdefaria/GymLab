# Widget 2×2 de pasos — rediseño «hero + footer» con kcal y km

**Objetivo:** rediseñar el widget nativo 2×2 (F84d) para que muestre pasos + meta **y** calorías quemadas y distancia, legible en la celda real del launcher.

**Entrega:** commit `6849e0de` en `main`, sin push (el usuario pushea). Review `assess`: **medium / `under_budget`** (sin review nativo).
**Runner:** `npm run build` (typecheck real), `npm test`, `gradlew :app:testDebugUnitTest`, emulador Pixel_10 + RMX5085 físico.

## Diseño aprobado

De cuatro mockups, el usuario eligió **#2 «Hero + footer»**:

- Fila superior: `STEPS` a la izquierda y `%` a la derecha (acento; verde si cumple).
- Número de pasos grande (30sp).
- Barra de progreso (6dp): tope 100 %, % real.
- Pie de dos columnas **anclado al fondo**: `KCAL` | `KM`.
- Se quitó la línea «of 10,000» (la meta se lee en la barra y el %).

Mockups locales (`.superpowers/` está ignorado): `.superpowers/brainstorm/widget-2x2-20261206/mockups.html` — 4 direcciones, día normal y meta cumplida.

## Decisiones

1. **kcal:** ya existían en `DailyStepsEntry.calories` = pasos × 0.04 (`calculateCalories`). No hay meta de kcal: se muestran como dato, sin barra.
2. **km:** `calculateDistance` = pasos × zancada / 100 / 1000; la zancada sale de la estatura/ajuste (`stepRepo.getStrideLengthCm`) o 70 cm.
3. **Worker con la app cerrada:** solo recibe pasos de Health Connect, así que el snapshot web→nativo suma `strideCm` y `WidgetRender` recalcula kcal y km con las mismas fórmulas (`caloriesForSteps`, `distanceKmForSteps`, testeadas en JVM).
4. **Footer al fondo:** `layout_gravity` vertical **se ignora** en un `LinearLayout` vertical; se ancla con un `TextView` spacer `layout_weight=1`.
5. **Divisores:** `ImageView` de 1dp; una `View` pelada no es RemoteViews-safe.
6. **Mini widget:** sin cambios.

## Specs

- **S1** — Snapshot: `steps`, `goal`, `date`, `strideCm`; zancada inválida → 70.
- **S2** — kcal = round(pasos × 0.04); km = pasos × zancada(cm) / 100 / 1000 con un decimal.
- **S3** — Fecha vieja → 0 pasos; meta inválida → 10.000; pasos negativos → 0.
- **S4** — Barra tope 100 %, % real, verde si pasos ≥ meta.
- **S5** — Tap abre la app en `/pasos` (sin cambios).
- **S6** — Widget mini sin cambios.

## Tareas (cerradas)

| T | Qué | Evidencia |
|---|---|---|
| T1 | Tests RED de `buildWidgetSnapshot` (stride) y `WidgetRender` (kcal/km) | 3 fallos TS + métodos JVM inexistentes |
| T2 | Snapshot + hook: `strideCm`, guardas, liveQuery de zancada | `widgetBridge.test.ts` y `useWidgetHosts.test.tsx` verdes |
| T3 | Nativo: pref `strideCm`, `saveSteps` conserva meta/zancada, `Resolved` con kcal/km | `WidgetRenderTest` 16/16 |
| T4 | Layout #2 + strings KCAL/KM | APK debug en emulador |
| T5 | Emulador: dos estados y tamaños reales | Pixel_10: 179×204 dp; 3.000 → 43 %/120 kcal/2.1 km; 10.412 → 149 %/416/7.3 |
| T6 | Físico: release firmado `install -r` | RMX5085: 138×154 dp; 2.008 → 20 %/80 kcal/1.4 km; 0 `FATAL` |

## Verificación

- `npm run build` limpio.
- `npm test`: **290 archivos / 2526 passed + 1 skipped**.
- `:app:testDebugUnitTest`: `WidgetRenderTest` **16/16**.
- Emulador Pixel_10 (API 37): inflado real, footer anclado, sin «Problem loading widget».
- Físico RMX5085: release firmado, datos intactos, app sin crash, widgets 17/18 con el layout nuevo.
- `gentle-ai review assess`: medium / `under_budget` → sin review nativo.

## Próximos pasos / riesgos

- El estado «meta cumplida» no se inyecta en release: `DEBUG_SYNC_WIDGETS` es debug-only. Quedó verificado en emulador (verde).
- No probado en launcher de 4 columnas ni con font scale grande; el pie tiene ~17 dp de margen en el equipo más chico medido.
- El launcher Realme dibuja el label «GymLab · Steps» dentro del área del host: no es parte del widget.
