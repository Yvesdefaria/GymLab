# GymLab App — Plan de implementación

Stack: **Vite + React 18 + TypeScript + Tailwind + Dexie + Zustand + Recharts + PWA → Capacitor (Android)**

Prototipo HTML en `../GymLab/` = solo referencia de marca. No modificar.

Fuente de contenido offline: `../content/training-library/`.

> **Fases totalmente cerradas → `COMPLETED.md`** (no requieren revisión).
> **Este archivo contiene SOLO lo pendiente o por revisar.**

---

## Play Store — revisión de políticas (2026-10-19 · código cerrado 2026-10-21)

Contexto: la web ya publica la política de privacidad y los términos en `https://gymlab.dev/privacidad` y `/terminos` (repo `WebGymLab`, T9/T10). Estado de cada punto para la revisión de Play Console:

> Detalle completo, specs y evidencia por tarea: `odd/tasks/play-store-revision.md`.

- [ ] **Health apps declaration** en Play Console (App content → Health apps) — **acción del usuario**. Declarar: acceso a Health Connect, tipo «Activity / steps», lectura diaria de pasos + lectura en segundo plano para el widget; uso solo en el dispositivo, sin publicidad, sin venta; permiso revocable por el usuario.
- [ ] **Data safety** — **acción del usuario**. Respuestas listas en `docs/PLAY-STORE-DATA-SAFETY.md`:
  - `App activity → App interactions` — recogido · **opcional** (toggle `telemetry`, **OFF por defecto**) · no compartido · cifrado.
  - `App info and performance → Crash logs` (Sentry) — recogido · opcional · no compartido · cifrado.
  - `Device or other IDs` (distinct_id pseudónimo de PostHog) — recogido · opcional · no compartido · cifrado.
  - **No** se declara `Diagnostics`: PostHog tiene `capture_performance` y `capture_performance_opt_in` en `false`.
  - `Health and fitness`, `Location`, `Personal info`, `Financial info`, `Photos` — **no recogidos** (todo queda en IndexedDB; PostHog no usa autocapture y el `before_send` borra texto, valores, hrefs y atributos).
  - Ads: **No** (AdMob no instalado). IAP: **No**.
  - Sentry y PostHog son encargados del tratamiento bajo DPA; ambos tienen IP descartada. Sin `Approximate location`.
- [ ] **Titular** — no bloquea Play; sí GDPR. Requiere nombre/razón social y NIF del responsable en la política (dato del usuario, no del código).
- Términos: no son requisito de Play; no bloquean.

---

## Fase 94 — Limpieza de emojis y checks textuales de UI — CERRADA (2026-12-05)

> **Handoff y próxima sesión:** `docs/f94-handoff-2026-12-03.md`. La implementación del alcance identificado está cerrada; **94.6** queda abierta para buscar casos omitidos por el inventario original.

**Objetivo**: retirar los emojis y glifos de check usados como marca/icono en la interfaz, sin convertir flechas tipográficas en iconos ni cambiar el comportamiento accesible de los controles. No generar assets IA por defecto.

**Pipeline si se aprueba una marca gráfica**: únicamente asset local, incluido en build; nunca llamadas a una API de imágenes en runtime. Ese asset requiere aprobación explícita aparte.

### Inventario actualizado (escaneo de `src/`, 2026-12-03)

El inventario de 2026-09 quedó obsoleto. El escaneo actual encontró cuatro ocurrencias renderizables: dos `💪` en el texto localizado del footer de la imagen de sesión y dos `✓` usados como checks visuales. Los demás caracteres direccionales (`→`, `↔`, `↑`, `↓`) son contenido tipográfico y se mantienen.

| Glyph | Ubicación y contexto real | Tratamiento propuesto |
|---|---|---|
| `💪` ES/EN | `src/i18n/locales/{es,en}/features.ts:100`, `share.footer`; `SessionImageExport.tsx:58-65` lo pasa a `sessionTemplates.ts:80,150,203,248`, que dibuja el texto en un canvas exportable. No es un footer DOM. | **Aprobado y aplicado:** retirar `💪` y dejar texto limpio. No se agregó un asset ni se creó un `<img>` DOM. |
| `✓` serie completada | `src/components/workout/WorkoutExerciseBlock.tsx:81-84`, detalle de sesión guardada; el `span` ya conserva `aria-label`. No es la pantalla activa de entrenamiento. | Reemplazar el carácter por Lucide `Check` decorativo (`aria-hidden`), manteniendo el nombre accesible existente. |
| `✓` modo Auto | `src/components/workout/RestTimerOptions.tsx:54-75`, indicador del modo seleccionado; botón con `aria-pressed` y `aria-label`. | Reemplazar el carácter por Lucide `Check` (`aria-hidden`), manteniendo `aria-pressed`, etiqueta y lógica. |

**Fuera de alcance**: flechas en copy/conversor y comentarios; iconos Lucide ya existentes. No es objetivo eliminar todos los símbolos Unicode de prosa.

**Auditoría completada**: no se hallaron otros emoji pictográficos renderizables en `src/` en el escaneo de esta pasada. El conteo histórico global de emoji en `PLAN.md`, docs y skills no es parte de F94.

### Contexto de la convención

- `AGENTS.md` ya exige **"Iconos: lucide-react (nunca emoji como icono)"** — esta fase ejecuta esa regla donde aún hay huecos.
- El resto de la UI usa iconos lucide (la norma); no se reemplazan iconos lucide, solo emojis/símbolos residuales.
- **No confundir**: los 431 emojis que aparecen globalmente en el repo viven en `PLAN.md`, docs de auditoría y skills (`.agents/`, `.opencode/`) — **no son UI** y **no** entran en esta fase.

### Tareas

- [x] **94.1 — Reauditar el inventario real** (2026-12-03): 2 textos `💪` usados en el footer del canvas de compartir (ES/EN) y 2 checks textuales `✓` (`WorkoutExerciseBlock.tsx`, `RestTimerOptions.tsx`). El footer no es DOM; se dibuja con `fillText`. Los controles ya tienen `aria-label`/`aria-pressed`. Las flechas `→`, `↔`, `↑`, `↓` son copy tipográfico y no se convierten en iconos.

- [x] **94.2 — Resolver el copy del footer antes del código**: el usuario aprobó quitar `💪` y dejar `Entrena con GymLab` / `Train with GymLab`. No se generó ni agregó ningún asset; el canvas conserva una sola línea de texto localizada.
- [x] **94.3 — Tests RED de los símbolos que sí son iconos**: los tres tests nuevos/actualizados fallaron antes del cambio (footer con `💪`, y checks sin `svg.lucide-check`). Ver `workoutExerciseBlock.test.tsx`, `restTimerOptions.test.tsx` y `f94ShareFooter.test.ts`.
- [x] **94.4 — Reemplazo mínimo**: `WorkoutExerciseBlock` y `RestTimerOptions` usan `Check` de Lucide con `aria-hidden`; se preservaron `aria-label`, `aria-pressed` y la lógica de selección. El footer ES/EN quedó en texto limpio.
- [x] **94.5 — Verificación y cierre**: `git grep -n -e '💪' -e '✓' -- src` sin coincidencias; tests focalizados **6/6**; `npm run build` exit 0; suite **284 archivos / 2479 passed + 1 skipped**; `test_f75.py` **ALL OK** (copy EN; el test unitario fija ES/EN). Se ajustó `test_f75.py` para abrir el disclosure «Share as image», que ya existía y hacía fallar la expectativa antigua del canvas inline. `CHANGELOG.md` actualizado.

- [x] **94.6 — Auditoría ampliada (otra sesión)**: re-escanear `src`, `public` e `index.html` para emoji pictográficos y `✓`, excluyendo flechas tipográficas y assets binarios; revisar UI nueva desde 2026-12-03 y strings de canvas. No usar `android/app/src/main/assets/public` como evidencia de fuente: ya fue sincronizada el 2026-12-03 y quedó limpia, pero es una copia generada. El release quedó construido; el `adb install -r` sigue pendiente porque no hay dispositivo conectado. Si aparece un caso, clasificarlo, añadir test RED→GREEN, ejecutar focalizados/build/suite/e2e y actualizar plan/changelog. Detalle: `docs/f94-handoff-2026-12-03.md`. **Hecho (2026-12-05)**: escaneo de `src/`, `public/` e `index.html` (excluyendo `public/catalog/*.json`) con regex de rangos pictográficos + `✓` → **0 coincidencias**. Sin cambios de código.

### Criterio de aceptación

1. No queda `💪` en los dos textos ES/EN; los dos checks de UI se dibujan con Lucide, no con el carácter `✓`.
2. Se preservan el `aria-label` del set, `aria-pressed`/`aria-label` del modo Auto y su lógica de selección.
3. Las flechas tipográficas permanecen intactas; el footer del canvas conserva su localización y disposición.
4. No se añadió peso/asset ni petición de red; la marca visual queda fuera de esta fase.
5. Tests, build, suite y e2e indicados pasan; `CHANGELOG.md` actualizado; commit sin push.

### Riesgos / decisiones abiertas

- **Decisión cerrada:** footer de texto limpio; no se conserva el gesto `💪` ni se agrega una marca visual en esta fase.
- El check de serie completada aparece en el historial/detalle de sesión, no en la pantalla activa; el otro check marca Auto en la hoja del temporizador.
- Las flechas `→`, `↔`, `↑`, `↓` se mantienen como texto, no son iconos de esta fase.
- No se generó ningún asset IA; si en el futuro se quiere una marca visual, requiere una fase/aprobación aparte.

---

## Fase 100 — Con cuentas: telemetría + sync nube (post-cuentas)

*(Origen: 26 notas de prueba ordenadas y agrupadas en 6 clusters. La exploración de cada fase puede reestructurar estos ítems en tareas concretas; cuando una fase se cierra, marcar sus checkboxes y actualizar CHANGELOG.md.)*

**NOTA: hacerlo más adelante.** Depende de completar el modelo de cuentas y sync dividido entre F147–F150 (hoy la app es local-first: Dexie/IndexedDB, PWA, Capacitor). F133 conserva el diseño histórico, pero no es una fase ejecutable; no marcar trabajo de F147–F150 como hecho por referencia a F133.

Notas origen: **#3, #5**

- [ ] **100.1 — Mapa de calor de uso (#3)**: telemetría de qué usan los usuarios para saber en qué mejorar/enfocarse.
- [ ] **100.2 — Sync local ↔ nube (#5)**: al crear la cuenta real, sincronizar los datos de usuario con Supabase manualmente o por periodo. Depende de Auth en F148 y se implementa/prueba en F150; no marcar como entregado hasta el test de dos dispositivos.

### Qué cambia en telemetría y datos cuando exista backend (decidido 2026-10-22)

> Con cuentas, la telemetría deja de ser anónima por definición y aparecen obligaciones nuevas. Nada de esto se hace ahora; queda registrado para que la Fase 124 no se diseñe como si el backend no fuera a existir.

- [ ] **100.3 — Identidad en telemetría**: resolver C10 en F148.2 antes de decidir si `distinct_id` se vincula a `user.id` o permanece pseudónimo por dispositivo. Implementar solo la decisión aprobada, mantener el gate de consentimiento y actualizar política/Data safety en F126.
- [ ] **100.4 — Borrado a pedido**: implementar el borrado local/remoto de cuenta en F148.8 y la propagación de tombstones en F150.2; verificar además borrado de persona/contexto en PostHog/Sentry. No marcarlo hecho hasta comprobar que datos borrados no reaparecen tras sync.
- [ ] **100.5 — Warehouse de PostHog**: recién con backend tiene sentido conectar Supabase/Postgres como fuente para cruzar producto con datos de cuenta. Hoy no hay nada que conectar: los datos viven en el IndexedDB de cada teléfono.
- [ ] **100.6 — Región del backend**: la decisión de diseño es Supabase EU (Frankfurt); crear/verificar el proyecto en F148.4 y comprobar que la app usa esa región antes de actualizar la política. No declarar la región como implementada hasta tener evidencia del proyecto activo.


---

## Fases 114–117 — Deuda declarada del pulido de F66/F67 (sesión 2026-09-26)

> Al cerrar el diseño del pulido (`docs/superpowers/specs/2026-09-26-f66-f67-pulido-design.md`, commit `87a4f9c`) se declararon límites explícitos. Para que no se pierdan ni se cuelen como trabajo suelto, quedan acá como fases propias: cada una necesita su diseño (brainstorming → spec) cuando se tome. Los límites que ya estaban cubiertos quedaron anotados en su fase de origen (F88: i18n del seed; F97: recomendación de pesos).

### Fase 114 — Re-autoría del contenido de las rutinas predefinidas — COMPLETADA

**Objetivo**: subir la **calidad** del catálogo de rutinas predefinidas, no la cantidad. Contenido que cumple lo que promete, días coherentes con su nombre, sin duplicados internos, cobertura de casa en los tres niveles y rutinas del mismo combo **diferenciadas**. No se llenan los 75 combos de la matriz: se acepta el gap y se mide.

**Diseño aprobado**: `docs/superpowers/specs/2026-11-15-f114-reautoria-rutinas-design.md` (commit `bbf1984f`). **Detalle de ejecución**: `odd/tasks/f114-reautoria-rutinas.md`.

**Decisiones**

- **Opción B**: curaduría con fuente (artículos de `cambiatufisico.com`) + consolidación. Los 75 combos dejan de ser objetivo.
- **Mismo nombre o combo no implica duplicado**: se midió el solapamiento (r13/r61 0.26, r14/r62 0.17, r15/r63 0.23, r12/r66 0.29, r8/r32 0.75). Se diferencian con nombre y estructura; **no se fusiona ni se borra ninguna rutina**.
- **Casa = sin equipo de gimnasio**: peso corporal, parque (barra de dominadas), mobiliario, mancuernas, banco, bandas y carga improvisada (botellas/mochila). Sin máquinas, poleas ni barra olímpica.
- **Una sola categoría Casa** (opción A) con 4 rutinas: r10 principiante (mancuernas, 3d), r28 principiante (peso corporal/parque, 3d), r40 intermedio (mancuernas, 3d), r41 avanzado (calistenia, 4d). Las express r19/r23/r25 quedan de 1 día.
- **i18n obligatorio**: toda rutina y día en ES/EN. Se arreglan las fugas de runtime (clon de rutina, tarjeta para compartir y comparador de sesiones).
- **Criterio de calidad de 9 reglas**: veracidad, completitud, sin duplicados internos, equipamiento coherente, números sanos, fuente verificada, diferenciación, i18n y sin referencias muertas.
- **Slugs estables** e **ids de día reutilizados** para no orfanar `workouts.routineDayId`. `SEED_VERSION` se bumpea una sola vez, al cierre.

**Tareas**

- [x] **114.0 — i18n runtime**: clon traducible (`basedOnId`/`basedOnDayId`), `basedOnId` persistido, tarjeta y comparador localizados. Commit `d67693fc`.
- [x] **114.1 — Criterio y línea base**: test `seedQuality` con las 9 reglas y baseline (117 defectos), más test de cobertura i18n. Commit `593dcccd`.
- [x] **114.2 — Anexo de fuentes**: 68 rutinas → artículo/canónico/autoría + mapeo de ejercicios. Commit `01161a76`.
- [x] **114.3 — Reconstrucción desde fuente**: definición (r42–r48), deportes (r54–r60), mujer (r12–r15, r61–r69), full body (r26), cardio (r38, r39, r49–r53) y GZCLP (r33). Baseline de calidad: **0 defectos**. Commits `2f682ee9`…`7926b69a`.
- [x] **114.4 — Diferenciación**: nombres y estructura de las 19 rutinas de combos repetidos (r9, r12–r15, r40, r61–r63, r66, r69, r70). Commit `dec3e3af`.
- [x] **114.5 — Casa**: r10, r28, r40 y r41 con sustituciones ES/EN. Commit `9af53062`.
- [x] **114.6 — Cierre**: `SEED_VERSION` 24, claves EN, fences (30/75 y 70/75 medidos, sin cambios), CHANGELOG y re-siembra v23→v24 en emulador con custom preservada. Commit `89f8580d`.
- [x] **114.7 — Sincronizar el handoff**: actualizar `odd/tasks/f114-reautoria-rutinas.md` para quitar el “Próximo: T3” ya completado y enlazar el estado actual. No reabrir tareas de contenido ni cambiar la semilla. **Hecho (2026-12-03)**: el doc cierra con L27 y enlaza `odd/tasks/sesion-2026-11-16-f114.md`; sin cambios de contenido ni semilla.

### Fase 115 — Equipamiento v2: clasificación, disponibilidad y catálogo — CERRADA (2026-12-05; merge y deploy en `main`)

**Objetivo**: representar con precisión el equipo que requiere cada ejercicio y dejar de agrupar casos distintos bajo `otro`, sin cambiar silenciosamente qué ejercicios aparecen en el catálogo, en los filtros ni en los planes.

**Estado de ejecución (2026-12-04)**: implementación completa y verificada localmente. El usuario levantó la pausa («ahora con f115 corregida, empieza a implementar»); 115.2 y 115.3 se aplicaron. Handoff para revisión/entrega: `docs/f115-handoff-2026-12-04.md`. **Cierre (2026-12-05)**: auditoría de revisión F115/F116 sin blockers (`docs/f115-f116-audit-2026-12-05.md`), build + suite verdes y push a `origin/feat/f116-peso-corporal`.

**Línea base de F115.1**: `EQUIPMENT_OPTIONS` contiene nueve tokens: `barra`, `mancuernas`, `maquina`, `polea`, `peso corporal`, `banco`, `kettlebell`, `banda` y `otro`. El seed total combina 52 filas curadas de `src/data/seed/exercises.ts` y 821 filas ampliadas de `public/catalog/exercises-v8.json` (`CATALOG_VERSION = 'v8'`); `SEED_VERSION = '31'`. **Recuento, 2026-12-04**: 873 ejercicios totales; 237 contienen `otro` (27,1%). Los 52 curados contienen cero filas `otro`; las 237 están en el catálogo ampliado (28,9% de esas 821 filas). Ocurrencias por token en el total: `barra` 178, `mancuernas` 124, `maquina` 67, `polea` 81, `peso corporal` 112, `banco` 117, `kettlebell` 52, `banda` 20 y `otro` 237. Los conteos de tokens se solapan porque un ejercicio puede requerir varios equipos. Se comprobó paridad exacta de las 821 filas ampliadas entre `exercisesExtra/` y el JSON runtime por `id + slug + externalId`: 0 faltantes, extra o distintos; las 237 con `otro` coinciden exactamente. El valor antiguo ~237 / 29%, medido el **2026-09-16**, usaba el subconjunto ampliado, no el total de 873. `otro` mezcla casos distintos (por ejemplo, rodillo abdominal, pelota de ejercicio, balón medicinal y un estiramiento); son ejemplos, no el inventario completo.

**Contrato actual que no se debe confundir**

- `Exercise.equipment` es un conjunto de requisitos del ejercicio. `fits(required, available)` usa subconjunto: cada equipo requerido debe estar disponible; disponibilidad vacía significa “sin filtro”. No representa alternativas OR.
- Hay dos filtros distintos: la consulta puntual de equipo usa coincidencia exacta (`includes`); la disponibilidad guardada por el usuario usa el subconjunto anterior. No unificarlos ni invertir su semántica.
- La selección de disponibilidad persiste en Zustand/localStorage (`gymlab-equipment`). El reseeder preserva ejercicios y rutinas custom; por eso un cambio de seed no autoriza limpiar preferencias ni reescribir datos custom.
- La versión del catálogo público (`CATALOG_VERSION`, URL/archivo `exercises-vN.json`) y la versión de re-siembra local (`SEED_VERSION`) tienen propósitos distintos. Un cambio de valores no es por sí mismo una migración de esquema Dexie.

**Comparativa externa, fuentes oficiales consultadas (2026-12-03)**

- [Fitbod: cómo elige ejercicios](https://help.fitbod.me/hc/en-us/articles/43489509474455-How-does-Fitbod-choose-which-exercises-to-give-me) describe el equipo disponible como filtro duro; [sus ejercicios personalizados](https://help.fitbod.me/hc/en-us/articles/28062570249623-Custom-Exercises) permiten registrar movimientos que faltan, pero no los incorporan a las recomendaciones automáticas.
- [Hevy Trainer](https://www.hevyapp.com/features/workout-plan-generator/) toma el equipo disponible como entrada del plan; [Hevy Custom Exercises](https://www.hevyapp.com/features/custom-exercises/) documenta filtros de equipo y el campo “Required equipment (if any)”.
- Strong documenta crear ejercicios personalizados, pero la página consultada no establece un contrato de equipo. JEFIT menciona filtros de equipo en texto indexado, pero sus páginas devolvieron una pantalla de cookies; no usar ese texto como evidencia confirmada.
- La comparación respalda mantener separados **requisitos del ejercicio** y **disponibilidad del usuario**. No documenta una convención común para alternativas OR, equipo vacío, alias ni equipos personalizados; esas decisiones deben basarse en el contrato de GymLab y aprobarse aquí, no copiarse por inferencia.

**Fuera de alcance**: sustitución automática de ejercicios (F116), agregar ejercicios nuevos, cambiar el flujo del planificador/onboarding, redefinir reglas de fuerza/músculo o crear equipo personalizado. Si el catálogo actualizado cambia qué rutina coincide, medir y explicar el efecto; no esconderlo ajustando fences sin evidencia.

#### Tareas

- [x] **115.1 — Inventario actual, propuesta y aprobación (solo documentación)** — **Hecho 2026-12-04**:
  1. Se fijó la entrada: `CATALOG_VERSION = 'v8'`, `SEED_VERSION = '31'`, 52 ejercicios curados + 821 ampliados = 873 en total.
  2. Se comparó `exercisesExtra/` con `public/catalog/exercises-v8.json` por `id + slug + externalId`: 821/821 coincidencias; 0 filas faltantes, extra o distintas. Las 237 filas con `otro` coinciden exactamente; los 52 curados no usan `otro`.
  3. Se produjo el inventario completo en `docs/f115-equipment-audit.csv` y el resumen/criterio en `docs/f115-equipment-audit.md`: 237 filas únicas, 84 grupos candidatos y 153 sin evidencia suficiente para proponer otro token.
  4. **Aprobación del usuario (2026-12-04)**: añadir `fitball` (5 IDs), `balón medicinal` (5), `trineo` (8) y `disco` (7); reasignar 3 IDs al token existente `banda`; conservar los otros 209 como `otro`, sin convertirlo en comodín y sin token genérico `rodillo`.
  5. La aprobación no incluye cambios a presets de casa ni a la clasificación “doméstico / solo gimnasio”. No se modificaron código, tipos, seeds, catálogo, preferencias ni datos persistidos.

- [x] **115.2 — Aplicar el contrato aprobado de extremo a extremo (código, datos y tests juntos)** — **Hecho 2026-12-04**:
  1. Preflight de solo lectura: se verificó que `Gimnasio` deriva de `EQUIPMENT_OPTIONS`; los presets de casa no cambian. La intersección entre los 28 IDs reasignados y los `exerciseId` de `items.ts` es **vacía**: el `1061` de `items.ts:1023` es un id de ítem, no un ejercicio, así que ninguna rutina predefinida cambia de elegibilidad.
  2. Se preservó `gymlab-equipment` sin migración: `selected=['otro']` no desbloquea los nuevos tokens; la persona debe elegir el equipo específico.
  3. RED observado en `equipmentMapping`, `catalogRuntime` y los nuevos casos de `filterExercises`; después GREEN con el mapeo, labels e iconos.
  4. Se añadieron `fitball`, `balón medicinal`, `trineo` y `disco`; `banda` se reutilizó. Labels ES/EN y mapa exhaustivo de iconos completos.
  5. Se reasignaron exactamente 28 IDs en `exercisesExtra/`; los otros 209 conservan `otro`. No se tocó `src/data/seed/exercises.ts`.
  6. `public/catalog/exercises-v9.json` generado con 821 filas (`$env:CATALOG_VERSION='v9'`); `exercises-v8.json` intacto.
  7. `CATALOG_VERSION='v9'`, `SEED_VERSION='32'`. La versión de esquema Dexie no cambió.
  8. Resultado: build limpio; suite completa **287 archivos / 2494 passed + 1 skipped**; reseed aislado preserva custom y aplica `[1147] → ['fitball']`.
  9. Commits de código/tests/catálogo: `ad4175e0` + probes durables `bc3685df`; verifier independiente: **0 blockers, 6 advisories corregidas**.

- [x] **115.3 — Verificación y cierre** — **Hecho 2026-12-04**:
  1. Focused, full suite y build verdes.
  2. Los tres e2e F66 pasan (`ALL OK`). Se fijó español en `test_f66_equipamiento.py` y se adaptó `test_f66_f67_rutina_guiada.py` al onboarding actual de 7 pasos; eran fallos preexistentes de infraestructura, no del cambio de equipamiento.
  3. Upgrade aislado comprobado desde seed 30/31: custom exercise, rutinas custom y `gymlab-equipment` se preservan; `1147` recibe `fitball`.
  4. Se regeneró el audit CSV con 237 filas, 28 implementadas y 209 conservadas; se actualizaron PLAN, CHANGELOG y task doc.
  5. Cierre: commits `ad4175e0` + `bc3685df`; assessment nativo `medium/under_budget`; verifier independiente **0 blockers**. Sin push/PR.

**Riesgo principal**: una reclasificación incorrecta puede ocultar un ejercicio disponible o recomendar uno imposible; una versión de seed omitida deja a usuarios existentes con el catálogo viejo. La aprobación previa, el test de subconjunto y la prueba de upgrade son las barreras para ambos casos.

**Criterio de aceptación de F115**

1. La propuesta auditó cada fila actual con `otro`, documentó los casos ambiguos y recibió aprobación explícita antes de tocar datos.
2. Todo token entregado tiene tipo, etiqueta ES/EN e icono; cada fila reclasificada coincide con el mapeo aprobado y todo `otro` restante aparece como excepción justificada.
3. La consulta exacta por equipo y la disponibilidad por subconjunto conservan su semántica; no se introducen alternativas OR ni sustituciones automáticas.
4. El catálogo generado concuerda con sus fuentes; versiones públicas/seed solo avanzan cuando sus datos cambiaron. Las preferencias existentes, ejercicios custom y rutinas custom sobreviven al upgrade simulado.
5. Las diferencias de selección de rutinas antes/después están medidas y explicadas; suites, build y e2e indicados pasan; `CHANGELOG.md` y este plan registran la evidencia.

### Fase 116 — Peso corporal implícito en la disponibilidad de equipamiento — CERRADA (2026-12-05; merge y deploy en `main`)

**Objetivo**: que la app no reporte como imposible un grupo que sí se puede entrenar sin material. `peso corporal` deja de ser un requisito de disponibilidad: no es equipo que se pueda no tener.

**Origen y corrección de alcance (2026-12-04)**: la fase se escribió como «sustitución automática por equipamiento faltante» con el criterio *mismo grupo muscular/subzona, categoría strength, equipamiento ⊆ disponible*. La verificación previa mostró que ese criterio es **tautológico**, así que quedó retirado:

1. El generador omite un grupo exactamente cuando no existe ejercicio con ese grupo, categoría strength y equipo ⊆ disponible (`routineResolution.ts:193-203`). Un sustituto con el mismo predicado no puede existir: no hay nada que sustituir.
2. `muscleZones` existe en **20 de 873** ejercicios (0 en el catálogo ampliado): la «subzona» no es un criterio utilizable.
3. Ningún ejercicio del seed declara `category`, así que el filtro de categoría es inerte en los 873.
4. «No repetir en el día» ya es más débil que el dedupe **plan-wide** de `fitPlanToDuration` (`66c14943`).

**Causa real medida**: `peso corporal` se modela como un token opcional. Medición sobre el catálogo v9 (821 + 52) antes del cambio: `maquina` omitía glúteo (8/9), `banda` bíceps (8/9) y `kettlebell` bíceps, tríceps y glúteo (6/9), aunque existen **8 ejercicios de glúteo a peso corporal**. Después: todo set con equipo real cubre 9/9 y solo queda el hueco genuino de **trapecios**, el único grupo sin ningún ejercicio sin implemento en el catálogo (queda fuera de alcance).

#### Tareas

- [x] **116.1 — Decisión de producto (2026-12-04)**: el usuario eligió «peso corporal implícito» y descartó la sustitución entre grupos. Sin tocar datos: ningún ejercicio cambia de `equipment`.
- [x] **116.2 — Regla + tests**: `fits` (`src/domain/equipmentMatch.ts`) trata `peso corporal` como siempre disponible; `filterExercises` reutiliza `fits` en vez de duplicar el subconjunto. RED observado en 9 tests antes del cambio; GREEN después. Tests nuevos: `equipmentMatch.test.ts` (4) y `pesoCorporalImplicito.test.ts` (3, con filas reales `butt-lift-bridge` y `press-inclinado-mancuernas`); casos nuevos en `routineResolution` (matcher y generador) y expectativas actualizadas en `filterExercises`.
- [x] **116.3 — Verificación y cierre**: build limpio; suite **289 archivos / 2503 passed + 1 skipped**; e2e `test_f66_equipamiento.py` y `test_f66_f67_planificador.py` **ALL OK** en modo preview sobre el build.
- [x] **116.4 — Cierre del hallazgo de producto (2026-12-05)**: se agregaron los tokens `barra de dominadas`, `barras paralelas` y `cajón` y se re-etiquetaron las 12 filas que exigían un implemento real (dominadas/colgados, fondos, banco y cajón). Catálogo runtime **v10**, `SEED_VERSION 33`; `exercises-v8/v9` fuera del precache. Verificado en RMX5085: con `['maquina']` los 3 casos probados dan **0 resultados**; al agregar su soporte, **1**. Build limpio; suite **2524 passed + 1 skipped**. Detalle: `odd/tasks/f116-equipment-followup.md`.

**Verificación física (2026-12-04, RMX5085 · Android 16/API 36)**: release firmado instalado sobre el existente (misma firma, datos conservados) y medido por CDP con el bundle de F116:

- `[maquina]` → **171 de 873** ejercicios; `[maquina, peso corporal]` → **171 de 873**. Idénticos: el peso corporal dejó de ser un requisito real en el dispositivo.
- `[barra]` → **240**; `[barra, banco]` → **292**. Estrictamente mayor: el subconjunto de equipo real sigue vigente.
- Planificador con `[maquina]` en `/rutinas/planificador`: genera el plan y el aviso de cobertura queda **sin omisiones** (antes reportaba glúteo).
- **0 `pageerrors`** en las rutas medidas.
- La app quedó con el release limpio (sin `webContentsDebuggingEnabled`) instalado y funcionando.
- Efecto colateral: la verificación dejó `mi equipamiento` en `['maquina']`; sin debugging ya no se puede revertir por CDP, así que el usuario debe tocar «Mostrar todo» en los chips. El entreno #28 que creó una ruta mal escrita (`/planificador` en vez de `/rutinas/planificador`) se borró por el flujo de la app (28 → 27, 0 series huérfanas).

Detalle completo: `docs/f116-handoff-2026-12-04.md`.

**Criterio de aceptación**

1. Declarar solo un implemento no oculta los ejercicios que solo piden peso corporal; el equipo real sigue exigiendo el subconjunto completo.
2. `peso corporal` se conserva en datos y etiquetas: no se migran ejercicios ni preferencias.
3. Un grupo sin ningún ejercicio disponible sigue reportándose en `omittedGroups`.
4. Suite, build y e2e indicados pasan; `CHANGELOG.md` actualizado.

**Riesgo**: la regla es compartida por el generador, el matcher de predefinidas y el filtro del catálogo; el cambio amplía lo que aparece con cualquier selección no vacía. Cubierto por tests de la regla y por la medición antes/después.

**Pendiente declarado (no es F116)**: `trapecios` no tiene ningún ejercicio sin implemento en el catálogo; cubrirlo con peso corporal es una tarea de catálogo con fuente, no de matching.

### Fase 117 — Rediseño de flujo del planificador y onboarding (más allá de lo visual) — PENDIENTE

**Objetivo**: repensar la **estructura** del wizard del planificador y del resumen del onboarding — menos pasos, todo en una pantalla, otra secuencia de decisión — no solo su piel.

**Overlap:** el pulido de F66/F67 es **solo visual** (dirección A: cards de día, pill de duración, encabezado con músculos) y mantiene el flujo de 3 pasos. Esta fase cambia la estructura y necesita su propio diseño (con mockups en el navegador) y e2e del flujo nuevo.

**Deuda que deja F114 (recomendación del onboarding)**

F114 no toca el onboarding, pero cambia el catálogo que alimenta la recomendación. Al cerrar F114 hay que revisar:

- **Matcher**: `findPredefinedRoutine` (`src/domain/routineResolution.ts:57`) exige objetivo y nivel exactos, equipamiento ⊆ el declarado y, si no hay días exactos, la más cercana. Nunca relaja nivel ni equipamiento. `planRoutine` cae a `generateRoutinePlan` si no hay match.
- **Datos que cambian con F114**: nivel de r40 (pasa a intermedio), contenido de r28/r10/r41, equipamiento de las rutinas de casa (dejan de pedir máquinas) y nombres/descripciones. La rutina recomendada puede cambiar aunque el código del matcher no.
- **Fences**: `routineResolution.test.ts` mide 30/75 combos exactos y 70/75 relajando días. T6 los actualiza a los valores medidos después de la curaduría; no son un objetivo de autoría.
- **Clon del onboarding**: al terminar, el onboarding guarda el plan como rutina custom con `basedOnId` (`OnboardingWizard.tsx:192-211`), no como referencia viva. Los usuarios que ya lo hicieron conservan su copia; los nuevos reciben el contenido corregido. T0 hace que ese clon se traduzca.
- **Decisión pendiente para F117**: ¿la recomendación debe priorizar casa, calidad o duración? ¿Debe evitar clonar y referenciar la predefinida? ¿Qué hacemos con los clones existentes? No se decide en F114.

- [ ] **117.1 — Diseño del flujo**: brainstorming + mockups del wizard y resumen; documentar pasos, estados vacíos/parciales, accesibilidad y decisiones de navegación. No implementar hasta aprobación del diseño.
- [ ] **117.2 — Implementación + e2e**: implementar exactamente el flujo aprobado; probar navegación atrás/adelante, no-match, errores y generación de plan en el e2e del flujo completo.
- [ ] **117.3 — Revisión de la recomendación del onboarding**: decidir prioridad casa/calidad/duración, clon vs referencia y tratamiento de clones existentes. Actualizar las fences con valores medidos tras F114 y fijar la decisión con tests del matcher; no cambiar el matcher por preferencia sin registrar la decisión.

---

## Fases 124 y 126 — Telemetría móvil y legal (2026-10-22)

> Origen: verificación del build publicado en `app.gymlab.dev` y del contenedor Android. Hallazgos: (1) el build de producción corre **sin** `VITE_SENTRY_DSN` ni `VITE_POSTHOG_PROJECT_KEY`, así que la telemetría está apagada y la declaración de Data safety redactada no coincide con el código; (2) `android:allowBackup="true"` sin reglas permite que Android Auto Backup suba el almacenamiento del WebView al Drive del usuario; (3) los avatares predefinidos se piden a `images.unsplash.com`, el único request a un tercero en runtime; (4) iOS es solo scaffolding de Capacitor y no implementa HealthKit, aunque la política lo menciona.

### Fase 124 — Telemetría móvil activa: Sentry + PostHog — EN CURSO (red verificada 2026-12-06; queda el transporte de Sentry)

**Objetivo**: que el APK y el build web envíen telemetría pseudónima de verdad, con el gate de consentimiento intacto y verificable por red.

**Contexto técnico (verificado en código, 2026-10-22)**

- `src/lib/telemetry.ts`: gate `producción && claves && consentimiento`. Los SDK se importan dinámicamente **dentro** del gate (`import('posthog-js')`, `import('@sentry/react')`): sin claves no se descargan.
- PostHog: `api_host: 'https://eu.i.posthog.com'`, `capture_pageview: false`, `autocapture: false`, `capture_performance: false` y `before_send` que borra `text`, `innerText`, `value`, `href`, `name`, `$el_text` y `attr__*`.
- Sentry: `tracesSampleRate: 0` y replays 0 — solo excepciones con contexto etiquetado.
- Transporte en Android: JS del WebView (origen `https://localhost`, default de `androidScheme`) → `fetch`/`XHR` de Chromium → permiso `INTERNET` → TLS a `eu.i.posthog.com` / `ingest.de.sentry.io`. **Sin SDK nativo, sin plugin Capacitor intermedio, sin servicio en background.**
- Identidad: `distinct_id` = UUID pseudónimo en `localStorage` del origen; sin GAID/AAID ni huella de dispositivo.

**Tareas**

- [x] **Verificar la red del build release** — *reformulada 2026-11-03*: `chrome://inspect` **no aplica** (la build release no es inspeccionable por CDP, comprobado en la validación física). En el APK release instalado: activar el toggle de telemetría → **Ajustes → Datos → Backup → Exportar** (emite `data_exported`) → el evento debe aparecer en **PostHog EU (proyecto 316300)**. Apagar el toggle, repetir el gesto → sin eventos nuevos (`telemetry.ts` ya expone `close()` para Sentry). **Hecho (2026-12-06)**: RMX5085 (Android 16/API 36), release firmado instalado con `adb install -r`; la telemetría ya estaba **ON** en el teléfono. Con el toggle ON, Exportar produjo **`data_exported` en PostHog EU proyecto 316300** (`2026-12-06T13:06:56Z`, `distinct_id` pseudónimo `01a1a2b0-…` UUID v7, `api_host eu.i.posthog.com`). Con el toggle **OFF**, el export terminó OK y el proyecto **no recibió ningún evento** desde `13:07:59Z`. El flag se restauró a **ON** (estado previo del dispositivo). Nota de método: el selector de compartir de este OEM rechaza al descartarse con BACK, así que el export se completó eligiendo **Quick Share** como destino y saliendo sin enviar el archivo; la inspección del DOM usó un release temporal con `webContentsDebuggingEnabled` (revertido y reinstalado el release limpio). **Pendiente de la fase**: el transporte de Sentry sigue sin verificarse aquí (requiere su dashboard; el guion de la spec lo trata aparte).

**Trampa de verificación (2026-10-22)**: `posthog-js` descarta eventos si el user-agent parece un bot, y `HeadlessChrome` está en esa lista. Con Chrome headless se ve `config.js` y `surveys.js` pero **cero POST**, aunque todo funcione. Hay que falsear el UA (`Network.setUserAgentOverride`) antes de concluir que la telemetría está rota.

**Criterio de aceptación**: con el toggle ON y claves válidas, Exportar produce `data_exported` visible en PostHog EU. Con OFF no se envía ese evento ni sale una captura nueva de PostHog. Sentry no recibe eventos de éxito; su transporte se verifica aparte con una excepción sintética sin datos personales y con el gate correspondiente. Sin claves, los builds de desarrollo no descargan ningún SDK.

### Fase 126 — Legal y Play alineados con el código — EN CURSO (faltan las declaraciones de Play y el texto de HealthKit)

**Objetivo**: que política, términos y declaraciones digan lo que el código hace, y nada más.

- [ ] **Data safety**: respuestas en `docs/PLAY-STORE-DATA-SAFETY.md` (App interactions, Crash logs, Device IDs; **sin Diagnostics**; telemetría **OFF por defecto**; Ads/IAP: no; eliminación: reset/desinstalar/email). Falta cargar en Play Console.
- [ ] **Health apps declaration**: sin cambios por estas fases (pasos + Health Connect); la declaración está en `docs/PLAY-STORE-DATA-SAFETY.md`; falta cargarla en Play Console.
- [ ] **iOS / HealthKit en la política**: el build iOS no implementa HealthKit y la política lo menciona en 4+ cadenas es/en (`privacidad.secciones.salud`, `permisos` y sus equivalentes de Términos). **Decisión 2026-11-03: ajustar el texto** — iOS no se publica — en vez de implementarlo.
- **Cuentas (Fases 148–150)**: actualizar política, Data safety y App Privacy solo después de resolver C10 y el contrato de borrado. F148.8 cubre la baja de cuenta y F150.2 la propagación de borrados; no usar F133 como fase ejecutable.

**Criterio de aceptación**: una fila de Data safety por cada dato que sale del dispositivo y ninguna que declare algo que el código no hace; la política nombra los hosts externos reales (`eu.i.posthog.com`, `ingest.de.sentry.io`) y el backup del sistema está desactivado.

## Fase 129 — Monetización — PROPUESTA (2026-10-22)

**Objetivo**: definir e implementar un modelo de ingresos que no rompa el local-first ni el posicionamiento de privacidad.

**Detalle completo**: `odd/tasks/monetizacion.md` — canales evaluados uno por uno, requisitos técnicos, esfuerzo, ingreso esperado, riesgos, fiscalidad (merchant of record vs IVA propio), legal por opción, métricas y preguntas abiertas.

**Decisión pendiente del owner**: qué opción se ejecuta primero. El documento recomienda afiliados → pack digital → Pro de pago único, y **no** anuncios antes de validar pago.

- [ ] **M1 — Afiliados + apoyo** (0 infraestructura): divulgación de enlaces, 5–10 enlaces contextualizados, página de apoyo, eventos `affiliate_click` / `support_click`. Estos eventos solo miden usuarios con telemetría consentida; reportar el denominador como cohorte opt-in y no cambiar el gate de privacidad.
- [ ] **M2 — Pack digital con merchant of record** (Lemon Squeezy/Paddle): un programa de 12 semanas, página de venta, entrega automática, términos de venta y reembolso.
- [ ] **M3 — Pro de pago único con Play Billing**: 3–5 extras (nunca el catálogo, las calculadoras ni el registro), restauración de compras, pruebas con licencia de prueba.
- [ ] **M4 — Suscripción**: bloqueada hasta que F148 (cuenta) y F150 (sync) estén entregadas; el único argumento honesto es backup/sync en la nube. Necesita fase propia de billing (entitlement, restore, compra anónima → reclamar; resolver C9 antes de implementar).
- [ ] **M5 — Anuncios AdMob**: condicional, solo si M3 falla y con revisión explícita del costo de marca (contradice la banda de privacidad).
- [ ] **Fase 126 absorbe el legal** de la opción elegida: términos de venta, reembolsos, renuncia al desistimiento, ID de publicidad si aplica.

## Fase 130 — Publicación en Play Store — PRIORIDAD ACTUAL (2026-10-22)

**Objetivo**: publicar en el track de producción desde una cuenta **de organización**.

**Detalle completo y check-list de salida**: `odd/tasks/play-publicacion.md`.

**Prioridad declarada por el owner**: esta fase pasa delante de la 129, que queda documentada pero no urgente.

**Estado (2026-10-30)**: keystore + properties + signingConfig + **AAB y APK release firmados** (`jarsigner`/`apksigner` OK). La ficha está preparada en `release/play-store/`; la subida a testing interno sigue bloqueada por la cuenta de organización/D-U-N-S y por las declaraciones.

**Bloqueadores actuales**: (1) cuenta de organización/D-U-N-S; (2) declaraciones (Health apps/Data safety/content rating/público); (3) subida y verificación desde testing interno. La política live 29/10 ya está desplegada.

- [ ] **Play App Signing**: activar/decidir al subir el AAB.
- [ ] **AAB probado desde testing interno**: instalación desde Play y verificación en dispositivo real.
- [ ] **Subir la ficha** (`release/play-store/`) a Play Console — activos y textos ES/EN listos (2026-10-30).
- [ ] **Declaraciones**: Health apps, Data safety con la telemetría activa, content rating, público objetivo.
- [ ] **Cuenta de organización** verificada (D-U-N-S si aplica): exime del closed testing con 12 testers que se exige a las cuentas personales nuevas.
- [ ] **Segunda copia del keystore fuera de KeePass** — la copia en KeePass está confirmada (2026-10-30).
- [ ] **Verificación final** en dispositivo real desde producción: instalación, onboarding, entreno completo, export de backup.
- [ ] **Cuentas (Fases 148–150)**: incluir account data/deletion en las declaraciones solo si login/sync se publican en este release. La verificación de cuenta depende de F148 y la de sync de F150; no declarar funciones que no estén en el candidato publicado.

## Fase 131 — Endurecimiento de Cloudflare — CASI CERRADA (quedan MFA/DNSSEC/Bot Fight Mode)

**Objetivo**: cerrar los hallazgos del audit de la zona `gymlab.dev` (incluye `app.gymlab.dev`), la cuenta y la landing.

**Detalle, evidencia y comandos de verificación**: `odd/tasks/cloudflare-endurecimiento.md`.

**Resumen**: 2 Moderate (MFA de la cuenta, Bot Fight Mode apagado), 2 de transporte (HSTS apagado, TLS mínimo 1.0), 3 de DNS/correo (DMARC y CAA ausentes, DNSSEC deshabilitado), 2 de código web (`security.txt` y headers en la landing) y 2 que no aplican o son decisión (Turnstile sin formularios, AI Labyrinth). **Aplicados 2026-10-24:** HSTS, TLS 1.2, DMARC, CAA, `security.txt` y headers.

- [ ] **MFA** en la cuenta de Cloudflare — detrás de ese login están DNS, Workers, certificados y el dominio. **(Requiere dashboard + teléfono; sigue abierto.)**
- [ ] **DNSSEC**: activar en Cloudflare **y** cargar el DS en DonDominio (sin DS el dominio deja de resolver). **(Sigue abierto: falta el DS en DonDominio.)**
- [ ] **Decidir** Bot Fight Mode y AI Labyrinth (el primero puede desafiar scrapers y previews). **(Decisión de producto pendiente.)**

**Límite de ejecución**: MFA, DNSSEC y Bot Fight Mode son acciones del owner en Cloudflare/DonDominio. No acceder ni modificar esas cuentas sin autorización explícita para el dominio, la operación y la sesión/credencial; registrar evidencia y comprobar resolución/TLS después del cambio.

---

## Fase 133 — Cuentas + sync multi-dispositivo — REFERENCIA HISTÓRICA (reemplazada por F147–F150)

> **2026-11-13 — Esta fase se parte en 147 (UUID v7), 148 (cuentas + legacy), 149 (offline) y 150 (sync).** El diseño y C1–C14 se conservan como referencia para F148. No ejecutar ni marcar los ítems 133.0–133.5; el tracking vigente está en F147–F150.

**Objetivo**: que el usuario pueda crear una cuenta (Google, Apple o email) y ver **los mismos datos en cualquier dispositivo**, sin romper el local-first: la app sigue funcionando sin cuenta y sin red, y el servidor no es requisito para usarla.

**Origen (verbatim)**: «activa multisesion, vamos a pensar como implementar el backend y cuentas con oauth con gmail, etc, vamos a planificar».

**Diseño de referencia**: `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` (rama histórica `cuentas-oauth`, worktree `.worktrees/cuentas-oauth`). Las decisiones pendientes C1–C14 se cierran en F148.2; la implementación se divide entre F147–F150.

**Decisiones base**: Supabase (Postgres + Auth) región EU/Frankfurt; login Google + Apple + email link mágico; cuenta opcional con prompt después del primer entreno; sync bidireccional por outbox + cursor + LWW + tombstones; identidad global `uid` (UUID) con ids numéricos locales; referencias al catálogo por `slug`/`foodKey`; servidor con tabla genérica `sync_records` + RLS; privado por defecto; fotos, social y Watch/Wear fuera de esta fase.

### Desglose histórico (referencia, no ejecutable)

- **133.0 — Decisiones abiertas** → F148.2 (C1–C14).
- **133.1 — Preparación local** → F147 (UUID v7) y F148.5 (migración).
- **133.2 — Supabase + Auth** → F148.4; borrado de cuenta → F148.8.
- **133.3 — Motor de sync** → F150; modo offline → F149.
- **133.4 — Endurecimiento + legal** → F148.2/F148.4 y F126.
- **133.5 — Cierre** → F150.5 para sync multi-dispositivo y F156.5 para el smoke de release.

### Impacto en otras fases

| Ítem de PLAN.md | Qué pasa |
|---|---|
| 100.2 — Sync local ↔ nube | F150; requiere cuenta de F148 |
| 100.3 — Identidad en telemetría | Decidir C10 en F148.2; implementar con consentimiento y actualizar F126 |
| 100.4 — Borrado a pedido | F148.8 (cuenta/local/telemetría) + F150.2 (tombstones) |
| 100.6 — Región del backend | F148.4, después de cerrar decisiones de F148.2 |
| 100.1 — Mapa de calor | Sigue pendiente; es analítica de uso y requiere definir población opt-in |
| 100.5 — Warehouse de PostHog | Posponer hasta que el backend de F148–F150 exista y haya una pregunta de producto concreta |
| M4 — Suscripción (Fase 129) | Depende de F148/F150; necesita fase propia (billing, entitlement, restore, compra anónima → reclamar) |
| Fase 126 — Legal | Actualizar datos de cuenta/borrado después de decisiones y tareas de F148.2/F148.8 |
| Fase 130 — Play | Declaraciones y verificación de login/sync dependen de F148–F150 y del contenido del release |
| Sección Producto — “Supabase en fase social” | Actualizada: Supabase entra para cuentas/sync en F148–F150; social puede reutilizarlo después |
| Modelo Dexie (sección Producto) | Actualizado a las 29 tablas reales |
| AGENTS.md — “no auth/backend en MVP sin pedirlo” | Cumplido: esta fase lo pide explícitamente |

### Conflictos / decisiones abiertas (resolver en la próxima sesión)

- **C1 — Cambio de cuenta en el mismo dispositivo**: la spec conserva lo local al hacer logout (S8) y sube todo en el primer login (S6). Entrar con otra cuenta subiría los datos de A a B, y el cursor de A saltearía los de B. Decidir: particionar Dexie/outbox/cursor por cuenta, o bloquear el cambio hasta borrar lo local.
- **C2 — FKs al seed**: `workoutSets.workoutId`, `routineDays.routineId`, `routineItems.routineDayId` y `sessionJournals.workoutId` son ids numéricos locales; `workouts.routineId`/`routineDayId` y `activeProgram.routineId` apuntan a rutinas del seed, que no viajan y cuyo `uid` se regenera en cada `SEED_VERSION`. Decidir: traducir todo a uid o usar `slug` + `dayIndex` para el seed.
- **C3 — Singletons**: `profile` (id=1), `activeProgram` (id=1), `meta` (PK=key) y `exerciseNotes` (PK=exerciseId). `activeProgramRepo.set` hace `clear()`+`add`, así que cada activación genera un `uid` nuevo. Decidir: uid determinístico por singleton/clave, o apply por clave ignorando el uid.
- **C4 — Tablas por día**: `dailySteps` tiene índice único `&localDate`; `bodyWeight`, `bodyMeasurements`, `skinfolds` y `mealEntries` también son por día. La spec los trata como hechos que se suman, pero dos dispositivos el mismo día chocan con el índice único. Decidir: merge por día (LWW) o unión por uid quitando el índice.
- **C5 — Restore de backup con sync**: `importBackup` hace `clear()`+`bulkAdd`; `clear()` no dispara hooks `deleting`, así que no hay tombstones y `bulkAdd` encola todo. Decidir: restore solo local (y el pull revive lo borrado), “verdad local” (push + tombstones de lo que falta) o exigir logout/wipe antes.
- **C6 — Contrato de revisión/cursor**: el `revision` del push no debe avanzar el cursor (saltearía registros de otros dispositivos), y un UPDATE debe generar revisión nueva (hoy el default `nextval` solo aplica en INSERT). Definir el RPC y el loop.
- **C7 — Tombstone vs edición posterior**: la spec define la regla solo para series. Para workouts, rutinas y notas: ¿una edición posterior resucita? Es la garantía central de S5.
- **C8 — `periodizationPlans.isActive`**: dos dispositivos activan planes distintos → dos filas `isActive: true`; el LWW por fila no lo resuelve. Decidir si activar uno desactiva el resto.
- **C9 — Compra anónima (M4)**: si la cuenta es opcional, un usuario puede comprar sin cuenta. Definir el flujo de “reclamar compra” al registrarse.
- **C10 — Identidad en telemetría**: `identify` con `user.id` cambia Data safety de “pseudónimo” a “vinculado a la identidad”. Confirmar la decisión y el gate de consentimiento.
- **C11 — Stub social obsoleto**: `socialProfiles`/`posts`/`postMedia` con `remoteId`/`syncedAt` no se sincronizan en esta fase; no construir sobre ese stub.
- **C12 — Auto Backup apagado**: la Fase 125 dejó `allowBackup="false"`; los anónimos no tienen respaldo. Mitigación: prompt de cuenta + export. Confirmar que se mantiene.
- **C13 — Titular de la política**: el titular de la Fase 126 sigue pendiente; con cuenta pasa a ser más urgente (GDPR).
- **C14 — Borrado de cuenta en Play**: requiere URL web además del flujo in-app.

### Fuera de alcance

Fotos de progreso, feed social, Watch/Wear OS, tiempo real, CRDT, cuenta obligatoria y billing.

---

## Fase 135 — Widget en tiempo real (podómetro + notificación) — PLANIFICADA (2026-11-02)

**Objetivo**: que el widget de pasos (y, más adelante, una notificación) se actualice casi al instante, como una app de podómetro, sin abrir la app.

**Origen (verbatim)**: «no se puede actualizar mas seguido? tengo una app que se llama podometro y se actualiza con cada paso detectado del healt connect, cada que se refresca el dato se refresca la app, por lo que me gustaria que fuera asi, dime que limitaciones tenemos y cuales son las posibles soluciones para que se refresque el wifget/notificacion(en un futuro) cada vez que healt connect actualiza el dato».

**Estado**: planificada para otra sesión. No se escribe código hasta cerrar 135.0.

**Punto de partida (ya resuelto, 2026-11-02)**: el refresco best-effort con la app cerrada funciona y está verificado en teléfono real (worker de WorkManager cada ~15 min + tick del widget cada 30 min; commit `d63b3620`). Esta fase baja la latencia de 15–60 min a segundos.

**Orden decidido por el usuario (2026-11-02)**: **Plan A como principal, Plan B como alternativa.**

### Plan A — Podómetro (principal)

Servicio en primer plano con `Sensor.TYPE_STEP_COUNTER`: un evento por paso, la misma vía que usa una app de podómetro. La notificación permanente del servicio **es** el vehículo de la notificación futura.

- **Latencia**: por paso (con throttle de render).
- **Costo**: notificación permanente, permiso `ACTIVITY_RECOGNITION`, declaración de foreground service de salud en Play Console.
- **Limitación**: cuenta solo el sensor del teléfono; Health Connect agrega reloj y otras apps → reconciliar cada 15 min.
- **Throttle**: actualizar widget/notificación cada 30–60 s o cada N pasos; nunca un `RemoteViews` por paso.

### Plan B — Servicio en primer plano + polling a Health Connect (alternativa)

Servicio en primer plano que consulta `aggregate` cada 30–60 s y actualiza el widget.

- **Latencia**: ~1 min.
- **Costo**: notificación permanente + batería (IPC a Health Connect cada minuto) + declaración de FGS.
- **Ventaja**: refleja todas las fuentes (reloj + teléfono), no solo el sensor del teléfono.
- **Cuándo usarlo**: si el Plan A no cubre pasos de reloj/otras apps, o si el dispositivo no expone el sensor.

### Límites de plataforma (no negociables)

- Health Connect **no tiene push**: `aggregate`/`getChanges` son consultas; nada despierta la app cuando entra un paso.
- WorkManager periódico: mínimo **15 min**, best-effort (Doze / App Standby / gestores OEM).
- `updatePeriodMillis` de widget: mínimo **30 min**.
- Alarmas exactas (<15 min): restringidas por Play desde Android 14; no fiables para esto.
- **Solo Android**. En iOS, WidgetKit no permite refresco continuo (15–60 min); Live Activities no es equivalente.

### Subtareas

- [ ] **135.0 — Cerrar decisiones restantes** (próxima sesión): Plan A ya es el principal y Plan B el fallback según las condiciones de arriba; no reabrir esa decisión sin evidencia nueva. Definir throttle de render, lectura inicial/reconciliación con Health Connect, copy de la notificación permanente y comportamiento si el usuario apaga el servicio.
- [ ] **135.1 — Servicio en primer plano** (`FOREGROUND_SERVICE_HEALTH`): ciclo de vida, `START_STICKY`, arranque desde Ajustes, parada explícita, sobrevivir a reinicio si quedó activo.
- [ ] **135.2 — Sensor** (`TYPE_STEP_COUNTER` + `ACTIVITY_RECOGNITION`): obtener primero el total de Health Connect del día como baseline, luego sumar el delta desde el arranque del servicio. Si todavía no hay baseline, marcar el conteo como provisional y no mostrar el delta como total diario. Probar arranque a mitad del día y reinicio/reset del contador.
- [ ] **135.3 — Reconciliación**: `aggregate` de Health Connect cada 15 min para incluir reloj/apps; usarlo como fuente de verdad y reconciliar idempotentemente, sin sumar dos veces datos ya contados por el sensor. Probar llegada tardía de datos y el cruce de medianoche.
- [ ] **135.4 — Widget + notificación**: render throttled, estados (activo / inactivo / sin permiso), deep link a `/pasos`, copy es/en.
- [ ] **135.5 — Ajustes → Permisos**: sumar `ACTIVITY_RECOGNITION` y el estado del servicio al lugar único ya existente.
- [ ] **135.6 — Play Console**: declaración de FGS de salud y de `ACTIVITY_RECOGNITION`; actualizar Data safety.
- [ ] **135.7 — Cierre**: verificación en teléfono real (app cerrada, pantalla apagada, Doze), CHANGELOG, PLAN, commit.

### Criterios de aceptación (borrador)

- Con el servicio activo y baseline establecido, el widget refleja un nuevo paso en ≤60 s con la app cerrada y la pantalla apagada; antes del baseline muestra estado provisional, no un total falso.
- El número del widget converge con `/pasos` (Health Connect) después de la reconciliación.
- Apagar el servicio devuelve el comportamiento best-effort de 15–30 min sin romper nada.
- Consumo: el servicio no aparece en el top de batería en 24 h.

---

## Fase 145 — Convivencia con ponytail — EN CURSO (145.1 hecha, 2026-12-05)

**Objetivo**: fijar el contrato de precedencia entre ponytail (cómo se escribe), ODD (alcance, specs y tests) y RDD (aprobación), y verificarlo en una tarea real.

**Origen (verbatim)**: «ver la compatibilidad en el flujo de la skill ponytail en el proyecto»

**Trabajo previo ya hecho**: `ponytail 5.3.3` instalado global (`opencode plugin add @dietrichgebert/ponytail`) con sus seis skills. Análisis de compatibilidad: ~90%. El único roce estructural es la doble autoridad de review — `/ponytail-review` nunca reemplaza `gentle-ai review`.

**Doc**: `odd/tasks/fase-145-convivencia-ponytail.md`

### Tareas

- [x] **145.1 — Verificar la instalación existente**: `opencode plugin list` debe mostrar `ponytail 5.3.3`, y las seis skills (`ponytail`, `-review`, `-audit`, `-debt`, `-gain`, `-help`) deben cargar. Registrar el comando y el resultado; si ya están disponibles, cerrar la tarea sin reinstalar ni actualizar versiones. **Hecho (2026-12-05)**: `opencode plugin list` → `ponytail 5.3.3 @dietrichgebert/ponytail`; el modo ponytail está activo en la sesión. Sin reinstalar.
- [ ] **145.2 — Escribir el contrato de precedencia** en el `AGENTS.md` del proyecto: ponytail gobierna la autoría, ODD el alcance/los `S#`/la política test-first, RDD la aprobación. `/ponytail-review` y `/ponytail-audit` son consejo, nunca reemplazo de `gentle-ai review`.
- [ ] **145.3 — Verificación en una tarea real**: ejecutar un cambio chico con las dos reglas activas y registrar si ponytail recortó un `S#`, si salteó el RED de ODD o si generó ruido.

---

## Fase 146 — Movida al repo web (2026-11-14)

Las calculadoras en la web no son de este dominio. La fase vive en `WebGymLab/PLAN.md` → **T18**: copia de las funciones puras, `calculators.vectors.json` y test de paridad en su CI. Este repo solo mantiene puras las fórmulas de `src/domain/calculators/`. Para cerrar F146, registrar el repo/commit de WebGymLab y el resultado del test de paridad en su CI; esta tarea no se cierra solo por cambiar el plan local.

---

## Fase 147 — UUID v7 para los identificadores de sincronización — CERRADA (2026-11-14) — validación en teléfono pendiente

**Objetivo**: `uid` y `accountId` con UUID v7 antes de que cuentas construya identidad encima.

**Origen (verbatim)**: «actualiza a uuid v7 en un fase para otra sesion» · «no es necesario sql entonces, uuid de cuenta»

**Decisiones**: ULID descartado (no entra en columna `uuid` nativa de Postgres); el `id` numérico local **no** se sincroniza; `deviceId` separado de `accountId`; sin SQLite, sigue IndexedDB/Dexie; migración v20→v21 idempotente.

**Doc**: `odd/tasks/fase-147-uuid-v7.md`

### Tareas

- [x] **147.1 — RED de orden temporal**: 3 de 4 tests fallaron con v4; GREEN 9/9 en `tests/unit/data/uid.test.ts`.
- [x] **147.2 — Cambiar la generación** de `uid`: `newUid()` v7 con contador de 12 bits. Un solo punto (`syncHooks.ts:12`); F144.7 ya había consolidado los siete.
- [x] **147.3 — Migración v20 → v21**: `backfillUidV7` reasigna los v4 y rellena los ausentes; upgrade real con `fake-indexeddb` + idempotencia probada.
- [x] **147.4 — Aislar el `id` numérico**: verificado que no existe serializador de sync, `id` sigue PK y `deviceId` aún no existe (F148).
- [x] **147.5 — Documentar la dependencia**: sin dependencia nueva; suite 256 / 2335 passed + 1 skipped; build 0.
- [x] **147.6 — Validación en teléfono físico**: instalar la actualización con `adb install -r` sin desinstalar la app; comprobar que los `uid` v7 preexistentes se conservan, la migración v20→v21 no pierde ni duplica filas y un segundo arranque no reasigna ids. Guardar el resultado como evidencia de cierre; si no hay dispositivo disponible, mantener la fase como pendiente. **Intento 2026-12-05**: el APK release se compiló y se instaló, pero el dispositivo se desconectó antes de la inspección por CDP; queda pendiente reconectar y medir. **Hecho (2026-12-06)**: RMX5085 (Android 16/API 36), release firmado con `adb install -r` sin desinstalar. Base en **Dexie 210 (esquema v21)**, `seedVersion 33`; las 7 tablas de sync suman **1.643 filas** (`workouts` 27, `workoutSets` 199, `routines` 69, `routineDays` 223, `routineItems` 1120, `bodyWeight` 4, `profile` 1), **todas con `uid` v7 válido, 0 inválidos y 0 duplicados**, y **0 huérfanos** en `workoutSets→workouts`, `routineItems→routineDays` y `routineDays→routines`. Un `install -r` del mismo release y un segundo arranque dejaron **exactamente el mismo conjunto de `uid`** (hash SHA-256 `F0996B4C…1DF21A62` idéntico en los tres arranques): la migración no pierde filas ni reasigna ids. `root=1` y **0 `pageerror`**. Límite honesto: la v21 ya había corrido en este teléfono (datos desde agosto), así que se verificó el estado v21 y su idempotencia, no un upgrade desde v20; el upgrade real v18→v21 se validó en emulador (L12). La inspección por CDP usó un release temporal con `webContentsDebuggingEnabled`; se revirtió y se reinstaló el release limpio (sin socket `webview_devtools_remote`, `MainActivity` en primer plano, 0 `FATAL EXCEPTION`).

---

## Fase 148 — Cuentas y migración de usuarios legacy — EN CURSO (2026-11-14): T1 hecha, T2 pendiente

**Objetivo**: cuentas reales y migración de los usuarios existentes **sin perder un solo dato**, con ventana de tres meses y solo-lectura al final.

**Origen (verbatim)**: «añadir en la app, tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app,la app debe tener un modo sin conexion como steam, al principio debe poder usarse sin registar pero pudiendo hacer login en mas, mas adelante sera obligatorio el login pero tendra modo sin coneixon»

**Decisiones base**: las versiones anteriores a F148 permiten uso anónimo; en el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque y la cohorte legacy conserva el modo anónimo **solo** durante tres meses. Migración aditiva con backup previo/export disponible; adopción automática si la cuenta está vacía y elección explícita si ya tiene datos; al día 91 solo-lectura con explicación. Auditar las 29 tablas y cerrar C1–C14 antes de escribir código.

**Rollout confirmado por el usuario (C15)**: desde el release de F148, las instalaciones nuevas requieren cuenta desde el primer arranque; la cohorte legacy conserva el uso anónimo durante tres meses desde el corte. Registrar en el release la versión/fecha exacta y probar ambas cohortes.

**Depende de**: 147. **Supersede**: Fase 133.

**Doc**: `odd/tasks/fase-148-cuentas-y-migracion-legacy.md`

### Tareas

- [x] **148.1 — Auditoría de las 29 tablas**: hecha (2026-11-14); toda fila admite uid v7, las FKs sobreviven al upgrade pero no a un merge, y hay 3 mecanismos de huérfanos + 3 de duplicados. Detalle en `odd/tasks/fase-148-0-auditoria-tablas.md`.
- [ ] **148.2 — Cerrar C1–C14** contra `docs/superpowers/specs/2026-10-31-cuentas-sync-design.md` y registrar cada decisión antes de escribir código. C15 ya está confirmado; registrar la versión/fecha de corte al preparar el release F148.
- [ ] **148.3 — Detección legacy/nueva**: no usar la mera existencia de filas como detector, porque el seed crea ejercicios y rutinas en una instalación nueva. Detectar la cohorte antes del seed o distinguir filas de usuario de filas sembradas con un marcador fiable. Aplicar C15: desde el release F148, las instalaciones nuevas requieren cuenta; la cohorte legacy mantiene acceso anónimo tres meses desde el corte. Probar base limpia después del seed y base legacy con datos reales; ninguna debe clasificarse como legacy por filas de catálogo.
- [ ] **148.4 — Auth**: Supabase EU, Google/Apple/magic-link, sesión persistida en almacenamiento seguro.
- [ ] **148.5 — Migración sin pérdida**: backup previo exportable, export siempre disponible y migración aditiva a **v22** (la v21 es de F147).
- [ ] **148.6 — Adopción**: cuenta vacía → adopción automática; cuenta con datos → elegir entre fusionar por `uid` o conservar lo local como copia exportada. Antes de habilitar merge, mapear cada FK numérica local al padre ya fusionado y remapear las relaciones en una transacción. Probar dos bases con ids numéricos coincidentes pero `uid` distintos, incluyendo `workoutSets→workouts`, `routineDays→routines` y `routineItems→routineDays`; no debe haber huérfanos, cruces entre usuarios ni pérdida de filas. Si una relación no puede remapearse sin pérdida, detener el merge automático y usar la opción explícita de conservar/exportar.
- [ ] **148.7 — Ventana y cierre**: tres meses con recordatorios; al día 91, solo-lectura con un mensaje que explique el motivo y la salida. El prompt nunca aparece en medio de un entrenamiento.
- [ ] **148.8 — Borrado de cuenta end-to-end**: borrar datos locales y remotos, revocar/invalidar la sesión y retirar la identidad/contexto de PostHog y Sentry. Coordinar tombstones con F150.2 y publicar la URL web de eliminación para Play. Probar que una sincronización posterior no resucita registros borrados; no declarar el borrado terminado hasta verificar el flujo in-app y la URL.

---

## Fase 149 — Modo sin conexión estilo Steam — PLANIFICADA (2026-11-13)

**Objetivo**: app completa sin red después de un login online, con revalidación diferida y cola de salida que se vacía sola.

**Decisiones**: login online una vez; revalidación cada 30 días con aviso a los 7; escritura offline limitada a entrenos terminados (append-only, sin editar rutinas); outbox con `pending`/`sent`/`failed`; refresh token en almacenamiento seguro (Keychain/Keystore).

**Depende de**: cerrar F148.2–148.5 y tener sesión/token persistidos de forma segura en 148.4. **Doc**: `odd/tasks/fase-149-offline-real.md`. No empezar el flujo offline antes de aprobar el gate de cuenta y la detección legacy/nueva.

### Tareas

- [ ] **149.1 — Gate de arranque**: con sesión local válida, la app abre sin red.
- [ ] **149.2 — Revalidación**: ventana de 30 días, aviso a los 7 y flujo de reconexión.
- [ ] **149.3 — Escritura offline**: registrar entrenos terminados sin red (append-only), con RED previo. Editar rutinas offline queda fuera de alcance.
- [ ] **149.4 — Outbox**: `pending`/`sent`/`failed` persistida, reintento acotado, nada se descarta en silencio.
- [ ] **149.5 — Listener de conectividad**: transición de modo automática que no interrumpe un entreno en curso.
- [ ] **149.6 — Token**: refresh token en Keychain/Keystore y validación local por expiración.

---

## Fase 150 — Sincronización multi-dispositivo — PLANIFICADA (2026-11-13)

**Objetivo**: dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.

**Decisiones**: LWW con `updated_at` asignado por el servidor; `client_updated_at` guardado aparte y usado solo para mostrar; tombstones para borrados; push/pull con cursor; cierre con prueba de dos dispositivos reales.

**Depende de**: 147, 149 y los contratos de merge/borrado de 148.6/148.8. **Doc**: `odd/tasks/fase-150-sync-multidispositivo.md`.

### Tareas

- [ ] **150.1 — Contrato de escritura**: `updated_at` lo asigna el servidor; `client_updated_at` queda local y solo informa.
- [ ] **150.2 — Tombstones**: borrados que se propagan como marca, con test de no-resurrección.
- [ ] **150.3 — Push/pull con cursor**: subida de la outbox y bajada desde el último cursor, idempotente por `uid`.
- [ ] **150.4 — Colisiones**: resolución por `uid`; solo ante colisión real se ofrece el flujo de elección de 148.6.
- [ ] **150.5 — Prueba de dos dispositivos**: ambos offline, ambos escriben y reconectan; comparar la misma proyección normalizada de datos de usuario sincronizados por `uid` y sus relaciones. Excluir `client_updated_at`, ids locales, cursores, outbox y estado propio del dispositivo; no exigir igualdad byte a byte de las bases Dexie. Verificar además que no queden FKs huérfanas ni tombstones que resuciten.

---

## Fases 151–157 — Mapa muscular anatómico (migración del dummy de OpenGym) — EN CURSO (2026-11-16)

> **Estado y handoff:** `docs/muscle-dummy-handoff-2026-11-17.md`. Ahí está qué se hizo, los números de referencia, lo pendiente en orden, las decisiones abiertas y la receta del emulador. Leer eso primero.

**Entregado**: 151.1-151.9, 152.1-152.7, 153.1-153.10, 154.2/154.8, 155.1-155.7, 156.1-156.5 y 157.1-157.7. F153.8 aplicó únicamente la asignación aprobada para 1302.
**Pendiente de cierre**: ninguna tarea del bloque 151–157. Siguen abiertas, fuera de este bloque, las decisiones de producto `forearm` sistemático y #4 (0.4 vs 0.5).

**Objetivo**: sustituir el muñeco de rectángulos por un mapa anatómico de **18 músculos**, con el color significando **fatiga por músculo** — no por grupo. El dibujo deja de mentir: «pierna» deja de ser un solo color para cuádriceps, isquios, gemelos y aductores.

**Origen (verbatim)**: «vamos a cambiar nuestro dummy, tenemos que adaptar el codigo con el nuevo dummy a nuestro proyecto» · «que este mas detalla los musculos, ahora son solo rectangulos que no me dan informacion concreta ya que pierna ocupa mucho por ejemplo, ademas de visualmente es muy superior al nuestro» · «deben estar los 18 musculos» · «la fatiga» · «no podemos recortar contenido del dummy» · «solo tenemos 20 musculos con presicion, lo que debemos aumentar lo maximo posible, manualmente con ayuda» · «arrancamos desde la semilla como dices y me das un informe detallado para que yo lo revise, si me das evidencia que puedas buscar en internet mejor aun».

**Auditoría previa (cerrada)**: `docs/muscle-dummy-audit-2026-11-16.md` — lectura completa de `opengym-main/frontend/src` (237 archivos, ~50.000 líneas) con 5 auditorías paralelas. Contiene la matriz de los 18 músculos, las fórmulas heredadas y el backlog D1–D25 que este plan ejecuta.

### Bloqueante legal (no negociable)

`NOTICE.md:4` de OpenGym: **AGPL v3.0**; `NOTICE.md:15-27`: la geometría deriva de **MuscleMap (Melih Colpan) bajo MIT**.

| Pieza | Licencia | Acción |
|---|---|---|
| `body-paths.js` (geometría) | **MIT** | Se copia, conservando el aviso |
| `BodyMap.jsx`, `muscles.js`, `recovery.js`, 4 JSON de músculos, `structuralBalance*` | **AGPL v3** | **No se copian.** Se leen como especificación y se reimplementan |
| Mapa curado de 485 ejercicios de OpenGym | AGPL v3 | **No se importa** |

**Semilla legal verificada (2026-11-16)**: `yuhonas/free-exercise-db` → `"spdx_id": "Unlicense"` (API de GitHub), dominio público, >800 ejercicios con `primaryMuscles`/`secondaryMuscles`. **823 de nuestros 873** `externalId` son exactamente sus ids.

### Estado de partida (medido, no estimado)

| Métrica | Hoy | Meta mínima | Meta ideal |
|---|---:|---:|---:|
| Ejercicios con músculos de precisión (18 slugs) | **0** | 114 | 873 |
| Ejercicios con `muscleZones` explícitas | **20** (2,3 %) | — | — |
| Ejercicios usados por las rutinas del seed | 114 | — | — |
| Músculos pintables con dato | 15/18 (por grupo) | 18/18 | 18/18 |
| Geometría | importable | importada | importada |
| Motor de fatiga por músculo | no existe | ~70 líneas | + ancla RIR + agudo:crónico |

### Regla de no-recorte

Los **18 músculos se dibujan siempre**. Ningún músculo se quita del SVG. Cada uno tiene tres estados legítimos: **con dato** (nivel 0–4), **sin datos** (color base + etiqueta, ya existe en `fatigueLabels.ts`), **inerte** (solo partes del cuerpo). «Sin datos» es información verdadera, no contenido faltante.

---

### Fase 151 — Base legal y geometría — COMPLETADA

**Objetivo**: tener el cuerpo anatómico renderizando en la app, con la licencia en regla, antes de tocar datos.

#### Tareas

- [x] **151.1 — Aviso MIT**: `legal/TERCEROS.md` con el copyright de MuscleMap (Melih Colpan) y la nota de dominio público de Free Exercise DB. La pantalla in-app quedó entregada en F156.4.
- [x] **151.2 — Geometría como TypeScript**: `src/lib/body-paths.ts` (92,1 KB) con el header MIT intacto. El build confirma que importarlo como `.js` habría roto `tsc -b` (`TS7016`).
- [x] **151.3 — Carga diferida**: chunk propio `body-paths-*.js` de **93,27 kB / 40,92 kB gzip**, caché de módulo compartida y placeholder de 220 px para que el layout no salte.
- [x] **151.4 — Componente del mapa**: se reescribió `MuscleDummy.tsx` sobre la geometría (no se renombró, para no tocar los llamadores): 18 músculos + 7 partes inertes, 4 vistas (`male`/`female` × `front`/`back`), misma API pública de props.
- [x] **151.5 — Interacción y a11y**: `role="button"`, `tabIndex`, `aria-label` traducido por músculo, `aria-pressed`, Enter y Espacio; con `role="img"` y cero botones cuando no hay `onSelect`.
- [x] **151.6 — Cinco niveles con tokens de GymLab**: se reutiliza `fatigueColorClass`, que pasó a ser **solo relleno** (el contorno lo pone el mapa); hairline `stroke-bg` de 2,5 unidades separa músculos vecinos y el seleccionado sube a 6. Sin CSS copiado.
- [x] **151.7 — Test de componente**: 4 tests en `tests/unit/components/body/muscleDummy.test.tsx`, incluido el que exige que las dos vistas dibujen los 18 slugs (no recortar).
- [x] **151.8 — Completar pruebas de teclado y accesibilidad del mapa**: en `tests/unit/components/body/muscleDummy.test.tsx`, comprobar activación con Enter y Espacio, etiquetas accesibles por músculo, `aria-pressed` seleccionado/no seleccionado y modo no interactivo (`role="img"` sin botones). Probar las cuatro combinaciones `male`/`female` × `front`/`back` y verificar que la unión de cada par frontal/posterior conserva los 18 slugs. Ejecutar `npm test -- tests/unit/components/body/muscleDummy.test.tsx`. **Hecho (2026-11-21)**: 9 tests en el archivo; Enter y Espacio (con `preventDefault`), nombre accesible y `aria-pressed`, las 4 combinaciones con los 18 slugs y `role="img"` sin botones. Dirigido **9/9**.
- [x] **151.9 — Cerrar verificación visual pendiente**: en emulador o dispositivo, revisar las **6 paletas** (`gold`, `energy`, `crimson`, `electric`, `violet`, `gray`) × 2 temas; registrar evidencia de que los 18 músculos y sus contornos se distinguen, no se recortan y no producen saltos de layout. Incluir una comprobación de scroll fluido en el mapa. **Hecho (2026-11-21)** en Pixel_10 (API 37): 12 combinaciones, ambas vistas por combinación (24 capturas), unión frente/espalda = 18 slugs, los 18 paths dentro del `viewBox`, SVG entero en viewport, contorno visible y sin `pageerror`; scroll avanzó 216 px. `PerformanceObserver` registró **CLS 0** al cargar la geometría. Revisión visual de `night-matrix.jpg` y `day-matrix.jpg` en `%TEMP%\opencode\f1519`; los músculos se distinguen también en el tema claro.

#### Criterio de aceptación

- `npm run build` y `npm test` verdes: **259 archivos / 2345 passed + 1 skipped**, build limpio.
- El chunk de geometría no está en el bundle inicial: confirmado (93,27 kB / 40,92 kB gzip aparte).
- Aviso MIT: en el repo y en Ajustes → Acerca de (entregado en F156.4).
- **Pendiente de verificación visual**: las **6 paletas** × 2 temas y el detalle fino en pantalla real.

#### Riesgos

- Precarga PWA: +~25 KB comprimidos por instalación. Medirlo antes de aceptar.
- Nodos SVG: de ~30 a ~130 por render. Verificar scroll fluido en el emulador, no solo en dev.

---

### Fase 152 — Modelo muscular de 18 slugs — COMPLETADA

**Objetivo**: que exista el vocabulario de 18 músculos en el dominio y que **cualquier** ejercicio pueda resolver a slugs, con o sin dato fino.

#### Tareas

- [x] **152.1 — `domain/muscleMap.ts`**: tipo `MuscleSlug` (18 valores), `MUSCLE_SLUGS` en orden cabeza→pies, `MUSCLE_GROUP_SLUGS` (10 grupos → regiones) y `SLUG_GROUP` para la selección. Independiente de `MuscleGroup` (10) y de `VolumeGroup` (12).
- [x] **152.2 — `Exercise.muscles`**: `Partial<Record<MuscleSlug, number>>`, opcional, con la convención de **ceros explícitos** (dominadas → tríceps `0`). El seed actual compila sin tocarlo.
- [x] **152.3 — Cascada `resolveMuscles`**: `muscles` manual → semilla por `externalId` (primarios 1.0, secundarios 0.4) → `muscleZones` → `muscleGroup` expandido. Las dos últimas reparten **1.0 en total**, para no multiplicar el volumen por 4. 9 tests: de los 823 con semilla, **816 resuelven por semilla y 7 por grupo** (los de `neck`).
- [x] **152.4 — Selección 18 → 10**: `SLUG_GROUP` + prop `highlightMuscles`. La ficha de ejercicio ya resalta los músculos reales en vez del grupo entero.
- [x] **152.5 — `muscleSnapshot`**: `Workout.muscleSnapshot` congela `exerciseId → pesos` al terminar la sesión (`saveWorkoutSession` resuelve el catálogo con `exerciseRepo.getByIds`). La lectura pasa por `musclesForWorkoutExercise`, que usa el snapshot y, si no hay, resuelve en vivo con el catálogo actual.
- [x] **152.6 — Migración Dexie: no hace falta.** Dexie no indexa propiedades del objeto, así que un campo opcional no pide versión de esquema nueva; los entrenos previos usan el fallback en vivo. Se evita una migración de riesgo sobre datos que todavía no se leen.
- [x] **152.7 — Probar snapshot, fallback y exclusión histórica**: **crear** `tests/unit/data/exerciseMuscles.test.ts` (no existe) con los tres casos de `musclesForWorkoutExercise`. Caso A: un snapshot guardado gana aunque los músculos del catálogo cambien después. Caso B: sin snapshot, un entreno anterior a F152 resuelve con el catálogo actual. Caso C (absorbe 157.7): un snapshot viejo con músculos para el id `1587` o para un ejercicio reconocido por nombre como stretch/SMR debe devolver `{}`; «Rodillo abdominal con barra» conserva su resolución, y esos ejercicios no suman a fatiga, explorador ni denominador de cobertura. No introducir migración ni escribir datos de usuario. Ejecutar `npm test -- tests/unit/data/exerciseMuscles.test.ts tests/unit/data/workoutSession.test.ts tests/unit/domain/stretchExercise.test.ts tests/unit/domain/muscleMap.test.ts`. **Hecho (2026-11-21)**: archivo creado con 6 casos (snapshot gana, fallback, entreno viejo, 1587 con snapshot, stretch por nombre, «Rodillo abdominal con barra» de control). Dirigidos **27/27** con las otras tres suites.

#### Criterio de aceptación

- Test: recorrer el catálogo completo; cada ejercicio que cuenta como entreno resuelve ≥1 slug y estiramientos/SMR quedan explícitamente sin músculos por F157.6. Cada uno de los 10 grupos expande a sus slugs esperados.
- Test: un entreno terminado conserva su mapa aunque el catálogo cambie después; los entrenos sin snapshot usan el fallback en vivo.
- No se exige migración: el campo es opcional y los tests cubren snapshot, fallback y exclusión de estiramientos históricos.

#### Riesgos

- Si el snapshot se llena al vuelo en vez de al terminar, el primer render de un entreno viejo lo congela con datos posiblemente incompletos.

---

### Fase 153 — Semilla y auditoría de ejercicios — COMPLETADA

**Objetivo**: subir la cobertura de precisión de **0 → 114** ejercicios (meta mínima) y **maximizarla** hacia 873, con criterio consistente y evidencia revisable.

#### Tareas

- [x] **153.1 — Script de join** con Free Exercise DB por igualdad exacta `externalId === dataset.id` (sin normalización ni fuzzy matching). Snapshot reproducible: `scripts/data/free-exercise-db.trim.json`, descargado 2026-11-16, 876 entradas, commit local `38a946c42a920d0ef53392992d25e47ad5564c79`, SHA-256 `51023B71D35458D1695FC223850F4824428F6553BA25AE74F238CF7626CA19F3`. Verificado: 823 `externalId` únicos, 823/823 exactos, 0 sin match, dataset con 876 IDs únicos. `tests/unit/data/buildMuscleSeed.test.ts` comprueba salida determinista y que un ID casi igual no se una. **Hecho 2026-11-22**; no se escribió catálogo.
- [x] **153.2 — Informe de match** para revisión del usuario: conteos separados de exactos, candidatos fuzzy, ambiguos y sin semilla; documentar el criterio exact-only y una muestra reproducible de 20 pares con entrada, candidato y razón. Informe: `docs/muscle-seed-join-audit-2026-11-22.md` (823 exactos, 0 fuzzy/ambiguos/no-match entre los que tienen ID; 50 de la base curada no tienen `externalId`). **Aprobado por el usuario (2026-11-22)**; no hubo escrituras de catálogo en esta fase.
- [x] **153.3 — Conversión de vocabulario**: `primaryMuscles`/`secondaryMuscles` → `MuscleSlug` mediante la tabla explícita `MAP` del generador. Los alias desconocidos se descartan y reportan, nunca se adivinan; los alias que convergen al mismo slug se deduplican. `tests/unit/data/buildMuscleSeed.test.ts` fija los 17 tokens admitidos, `neck → null`, un token desconocido y la colisión `abductors`/`glutes`; el generador reproduce byte por byte `muscleSeed.ts` desde el snapshot versionado. Dirigidos **16/16**; suite **281 archivos / 2467 passed + 1 skipped**; sin cambios al catálogo.
- [x] **153.4 — Lote 1 (los 114)**: auditar los ejercicios que usan las rutinas del seed, arrancando de la semilla. Contrato del campo: motor principal `1.0` (admite varios), asistencia real `0.4`, «el catálogo lo sugiere pero no lo trabaja» `0` explícito, irrelevante omitido. **Aplicada 2026-11-17**: 114/114 auditados, **59 `muscles`** escritos (48 manuales + 11 correcciones), 1 sin auditar (1587), cobertura **864/873 (99 %)**; invariantes en `tests/unit/data/manualMuscles.test.ts`. Detalle y evidencia en `docs/muscle-audit-lote1-2026-11-17.md`.
- [x] **153.5 — Revisión a ciegas**: segundo pase sobre el 20 % del lote, sin ver la propuesta anterior. Se registra el desacuerdo; si supera el 20 %, se revisa el criterio antes de seguir. **Ejecutado 2026-11-21** sobre **23 de 114** (uno de cada cinco por id) con una sesión CLI independiente que solo vio metadatos e instrucciones: **13/23 de desacuerdo total (56,5 %) → umbral superado**, pero el **primario coincide en 22/23 (4,3 %)** — el único caso (1742, step-up) es la decisión #3 con el mismo conjunto. El desacuerdo es de **secundarios en 12 de 13 casos y en las dos direcciones**, así que lo que falta es el criterio (`forearm` sistemático, #4, #3), no reescribir el catálogo. **Nada se escribió al catálogo.** Hallazgo colateral para 157.4: instrucciones cruzadas en 1104, 1573, 1742 y 1767. Doc: `docs/muscle-audit-blind-pass-2026-11-21.md`. **Revisión con evidencia (2026-11-21)**: el umbral se mide sobre el **primario** → 1/23 (4,3 %; 1742 diferido a #3) y pasa; de los 12 desacuerdos de secundarios, 10 se rechazan con evidencia de convención interna y quedan **2 correcciones** (1006 `+hip-flexors 0.4`, 1344 `+calves 0.4`) más **4 instrucciones rotas** (1104, 1573, 1742, 1767) que se corrigen en 157.4. Las **2 correcciones de músculos quedaron aplicadas en 153.10** (catálogo v6 / seed 29). **Límite metodológico**: el pase usó el mismo modelo que la auditoría original; valida **consistencia del criterio**, no anatomía de forma independiente, y no habilita los secundarios sin su propio criterio.
- [x] **153.6 — Invariantes automáticos**: `tests/unit/data/muscleSeed.test.ts` (6 tests): slugs válidos, sin duplicados ni solapamiento primario/secundario, ≤4 primarios y ≤12 secundarios, pesos exactos 1.0/0.4, los únicos sin primario son los 8 de `neck`, todos los ids existen en el catálogo y **el primario cae en el grupo del ejercicio** salvo los 8 abreviados documentados (abductores que el catálogo archiva como `pierna` y la semilla como `gluteal`; `volumeGroup` ya los overridea al glúteo).
- [x] **153.7 — Lotes 2..N**: resto del catálogo por grupos de mayor uso. **Completo (2026-11-19)**: los **812** ejercicios sin `muscles` que quedaban tras el lote 1 quedaron auditados — 557 de los 4 grupos grandes (lote 2), 241 de grupos chicos (lote 3) y 14 de trapecios (lote 4, sin cambios). **27 correcciones** aplicadas: patadas de glúteo, bíceps fuera del cruce de bandas, `upper-back`/`biceps`/`hamstring` faltantes y **16 oblicuos** primarios. Catálogo `v5`, `SEED_VERSION 28`, manuales 61 → **88**. Lo que queda no es auditoría sino decisiones propias: estiramientos/SMR (**157.6**), `forearm` sistemático (producto), multi-primario (**#3**) y ejercicios mal agrupados por el dataset (**157.4**). Docs: `docs/muscle-audit-lote2-2026-11-19.md` y `...-lote3-...`.
- [x] **153.8 — Los 3 huérfanos**: auditoría con fuentes en `docs/muscle-orphan-audit-2026-11-22.md`. `tibialis`: solo hay SMR/estiramiento (1021/1513); no se inventa ejercicio nuevo. `serratus`: 1578 se rechaza como primario por su patrón de depresión escapular; un push-up plus requeriría aprobación aparte. **Aprobado por el usuario:** `1302 Flexión de cadera con banda → { 'hip-flexors': 1 }` como único primario, sin secundarios. `attributeVolume` conserva `excluded`; no cambia la regla de volumen. Catálogo **v8**, `SEED_VERSION 31`; el reseeder preserva en su transacción los ejercicios existentes cuyos IDs no pertenecen al seed ni al catálogo nuevo. Cobertura: **800/805**, ahora 91 manuales + 709 por semilla y 5 por grupo. Sin altas de ejercicios.
- [x] **153.9 — Medidor de cobertura** en Ajustes con `muscleCoverage`. **Línea base (v7): 802/807**; tras excluir 1371/1720 (F157.6): **800/805**, 68 fuera. Con la asignación aprobada de 1302 en v8: **91 manuales + 709 por semilla + 5 por grupo**; total **873 / 68 / 805 / 800**, fijado por `catalogRuntime.test.ts`.
- [x] **153.10 — Aplicar las correcciones aprobadas del pase ciego**: solo después del visto bueno del usuario, añadir `hip-flexors: 0.4` al id `1006` y `calves: 0.4` al id `1344`; no aplicar por inferencia los demás desacuerdos secundarios. Fijar ambos resultados en `tests/unit/data/manualMuscles.test.ts` y volver a ejecutar los invariantes. Si se aprueban y cambian datos de ejercicios ≥1000, regenerar el catálogo runtime como v6, subir `CATALOG_VERSION` y `SEED_VERSION` a 29, y comprobar paridad en `catalogRuntime.test.ts`. Ejecutar `npm test -- tests/unit/data/manualMuscles.test.ts tests/unit/data/muscleSeed.test.ts tests/unit/data/catalogRuntime.test.ts`. Las cuatro instrucciones rotas enumeradas en 157.4 se corrigen allí, no en esta tarea. **Hecho (2026-11-21)**: los dos `muscles` quedaron escritos en `exercisesExtra` y en `exercises-v6.json` (v5 retirado); `CATALOG_VERSION 'v6'`, `SEED_VERSION '29'`, manuales **89**, pins nuevos. Build limpio; dirigidos **14/14**; suite **279 archivos / 2449 passed + 1 skipped**; assess **medium / under_budget**.

#### Criterio de aceptación

- El informe de 153.2 está aprobado por el usuario antes de escribir datos.
- 114/114 del lote 1 auditados; el desacuerdo de primarios del pase ciego es ≤ 20 %. Registrar por separado los desacuerdos secundarios y aplicar únicamente las correcciones aprobadas.
- Invariantes verdes y medidor funcionando.
- Regla de honestidad respetada: todo ejercicio ambiguo queda **sin auditar y listado**, nunca con un peso inventado.

#### Riesgos

- Ciclo eterno: 873 sin criterio de parada. **La meta mínima son 114**; el resto es incremental.
- El join difuso puede meter errores silenciosos. Probado a mano: 1 de 4 nombres coincidió exacto; el resto necesitó normalizar.

---

### Fase 154 — Motor de fatiga por músculo — HECHA (2026-11-16) · 154.1 y 154.3-154.7 diferidas; criterio de datos pendiente

**Objetivo**: que el color signifique fatiga real por músculo, no horas desde el último entreno por grupo.

**Depende de**: 152 (modelo) y 153.4 (lote 1 auditado).

#### Tareas

- [~] **154.1 — `levelsOf(load, thresholds?)`**: **no se implementó y no hace falta para fatiga.** Solo sirve al modo volumen/balance, que no es el modo pedido; el corte de la leyenda lo cubre `muscleFatigueLevelOf`. Queda para cuando exista ese modo.
- [x] **154.2 — `fatigueByMuscle`**: por cada músculo, suma los pesos de cada serie de trabajo, topa la sesión en 12, normaliza 8 = 1.0, acumula cronológicamente con la vida media del músculo (24 h brazos/core, 30 h torso, 48 h piernas/lumbar) y satura con `1-exp(-v)`. Ventana de 30 días. Un músculo nunca entrenado devuelve **`null`**, no 0.
- [ ] **154.3 — Peso por esfuerzo (RIR)**: **diferido.** Con RIR apagado —el default— no cambia un solo número.
- [ ] **154.4 — `strengthOf` por slug**: **diferido.** Es un modo distinto (fuerza retenida), no pedido.
- [ ] **154.5 — Re-indexar `attributeVolume`** de 12 `VolumeGroup` a 18 slugs: **diferido.** Solo lo necesita el modo volumen y toca F137 entero (targets, cobertura, señales).
- [ ] **154.6 — kg real en peso corporal / asistidas / unilaterales**: **pendiente, sí es más exacto.** Pero afecta volumen y 1RM, no la fatiga.
- [ ] **154.7 — Modo fuerza**: **diferido.** No pedido.
- [x] **154.8 — Alinear y fijar el contrato de “sin datos”**: los tests de dominio ya fijan `null` sin historial y el decaimiento con el descanso (`tests/unit/domain/muscleFatigueByMuscle.test.ts`); esta tarea es la **presentación visible** de «Sin datos» en las superficies de fatiga (mapa, leyenda y detalle), sin duplicar el test de cálculo. Comprobar que `null` se pinta «Sin datos» y que una fatiga medida `0` se distingue. Ejecutar la prueba de presentación pertinente y `npm test -- tests/unit/domain/muscleFatigue.test.ts tests/unit/domain/muscleFatigueByMuscle.test.ts`. **Hecho (2026-11-21)**: el mapa pinta `fresh` (`fill-muted/25`) distinto de «sin datos» (`fill-muted/10`); la leyenda y el detalle ya estaban cubiertos (`cuerpoSelected`: «sin datos de fatiga no inventa un estado recuperado»). Test nuevo en `muscleDummy.test.tsx`.

#### Criterio de aceptación

- Determinista con `now` inyectado; descansar nunca aumenta la fatiga.
- Los slugs con historial devuelven su nivel calculado; los que no tienen historial devuelven `null` y se pintan como «Sin datos».
- F137 sigue verde y su cobertura no empeora.

#### Riesgos

- Doble modelo de volumen si 154.5 se parte: dos verdades sobre el mismo dato. Va en el mismo candidato de review que el tipo.
- Con RIR apagado el motor es «series × peso»; decirlo en la UI para no prometer precisión que el dato no tiene.

---

### Fase 155 — Superficies derivadas — COMPLETADA

**Objetivo**: que la nueva resolución se vea donde sirve, sin inventar producto nuevo.

**Depende de**: 152 y 154 (implementaciones centrales) y 153.4/153.7 (auditorías del catálogo).

#### Tareas

- [x] **155.1 — Cobertura planeada en el editor de rutina**: qué músculos toca la rutina **antes** de entrenarla, con el mapa y el top-6. Botón fijo en el footer + hoja; suma todos los días, top-6 por series directas y los 10 grandes sin series (neutro). Dominio `plannedMuscleSets` + `useRoutineCoverage`; spec en `docs/superpowers/specs/2026-11-17-f155-1-cobertura-planeada-design.md`.
- [x] **155.2 — Explorador de músculos**: conteo de ejercicios por músculo, «objetivo principal» vs «también trabaja», mejor peso histórico. Rutas `/musculos` + `/musculos/:slug`, entrada desde `/cuerpo`; dominio `countMuscles` + `useMuscleExplorer`; verificado en Pixel_10 (multi-segmento y slug inválido). Spec en `docs/superpowers/specs/2026-11-17-f155-2-explorador-musculos-design.md`.
- [x] **155.3 — Veredicto por ejercicio en el resumen de sesión**: subir / mantener / bajar / deload. Regla única en `domain/progression.ts`; plan congelado en `Workout.planSnapshot`; adaptador `useSessionVerdicts`; UI presentacional. Verificado con 12 tests de dominio + snapshot + lista y en Pixel_10: 4×8 @60 cumplido → «Subir» 62.5 kg · 5-8; sesión libre → «Sin plan registrado». Spec en `docs/superpowers/specs/2026-11-17-f155-3-veredicto-progresion-design.md`.
- [x] **155.4 — Desglose de discos inline por serie** + «te faltan X discos». Hoy solo existe como modal. Implementado con `PlateLine` bajo cada serie (barra de 20 kg, set estándar); el faltante se muestra en **kg** («faltan 1 kg»), no como número de discos: no hay inventario de discos. Verificado en Pixel_10: 61 kg → «faltan 1 kg», 60 kg → discos por lado, 20 kg → «Solo barra». Inventario de pares por tamaño = follow-up.
- [x] **155.5 — Heatmap anual** por tiempo o volumen, con umbrales por cuartiles. Implementado en `/calendario`: 53 semanas × 7 días, **minutos entrenados** (no volumen: peso corporal/cardio quedarían en 0), 4 niveles por cuartiles sobre los días activos y fallback nivel 2 con <4 días. Dominio `buildYearHeatmap` + `YearHeatmap` presentacional; verificado en Pixel_10 (371 celdas, selección con nivel, 0 pageerror). Spec en `docs/superpowers/specs/2026-11-18-f155-5-heatmap-anual-design.md`.
- [x] **155.6 — Inventario de discos (follow-up de 155.4)**: pares por medida en Ajustes → Discos. Sin inventario el faltante sigue en kg; con inventario dice **qué discos y cuántos faltan por lado** («faltan 2×20 kg por lado»). Dominio único `platesForWeight(..., inventory)` con búsqueda acotada (el greedy podía pedir 25+15 cuando 20+20 sí entra); `PlateLine` y el modal leen el inventario. Spec en `docs/superpowers/specs/2026-11-19-inventario-discos-design.md`.
- [x] **155.7 — Regresión después de corregir semilla/catálogo**: tras cerrar 153.10 y 157.4, volver a ejecutar las pruebas de cobertura planeada, explorador, progresión, discos y heatmap (`plannedCoverage`, `muscleExplorer`, `progression`, `plates`, `calendar` y sus pruebas de UI). Confirmar que las superficies siguen usando los helpers centrales y que los cambios de músculos no alteran superficies no relacionadas. Ejecutar `npm test -- tests/unit/domain/plannedCoverage.test.ts tests/unit/domain/muscleExplorer.test.ts tests/unit/domain/progression.test.ts tests/unit/domain/calculators/plates.test.ts tests/unit/domain/calendar.test.ts tests/unit/components/routines/routineCoverageSheet.test.tsx tests/unit/components/settings/platesSection.test.tsx tests/unit/components/workout/plateLine.test.tsx tests/unit/components/calendar/yearHeatmap.test.tsx`. **Hecho (2026-11-21)**: **9 archivos / 61 tests verdes**; build limpio y suite completa **279 / 2452 + 1 skipped** después de 157.4. Las superficies leen `musclesOf`/helpers centrales: no se tocó código de UI, solo datos del catálogo.

#### Criterio de aceptación

Las superficies que muestran atribución muscular (cobertura planeada y explorador) tienen test propio y no recalculan: leen `musclesOf`/helpers centrales. Progresión, discos y heatmap no muestran atribución muscular: solo corren su regresión.

---

### Fase 156 — Cierre y verificación — COMPLETADA

#### Tareas

- [x] **156.1 — Verificación en emulador** con al menos una ruta multi-segmento (`/ejercicios/:slug`, `/cuerpo`), criterio del repo: `root.children > 0`, body con texto, **0 `pageerror`**. Hecho el 2026-11-18 en Pixel_10 API 37 con el APK: `/cuerpo`, `/ejercicios/press-de-pecho-con-barra`, `/musculos/chest`, `/estadisticas` y `/calendario` con `root=1`, texto visible y 0 `pageerror`.
- [x] **156.2 — Rendimiento**: medir el render del mapa en un dispositivo real, no en dev. Hecho el 2026-11-19 en **RMX5085 (Android 16 / API 36, build release firmado)**: 5 corridas de `/mas` → `/cuerpo` dieron **331–435 ms, mediana 353 ms**, **0 longtasks**; las mismas 4 rutas con `root=1` y 0 `pageerror`. Referencia del emulador: mediana 217 ms. Para medir por CDP se habilitó `webContentsDebuggingEnabled` solo en ese build y se revirtió.
- [x] **156.3 — `CHANGELOG.md`** con lo entregado y **`PLAN.md`** con los checkboxes marcados. Hecho: entrada de cierre F156 en `[Unreleased] → Changed` y checkboxes 156.1/156.3 actualizados con la evidencia del emulador.
- [x] **156.4 — Nota de licencias** actualizada con lo efectivamente incorporado y **pantalla de licencias dentro de la app** (Ajustes → Acerca de): MIT de MuscleMap y Unlicense de Free Exercise DB, con el aviso de `legal/TERCEROS.md`. Hecho el 2026-11-18: `legal/TERCEROS.md` (MuscleMap MIT con su copyright, Free Exercise DB Unlicense, OpenGym AGPL **no** incorporado) y sección **«Acerca de»** al final de Ajustes con créditos, **texto MIT completo** desplegable y links a MuscleMap y a la Unlicense.
- [x] **156.5 — Revalidar el candidato de cierre en emulador/dispositivo**: candidato v8/seed 31 verificado el 2026-12-03: `npm run build` y `npm test` limpios (**282 archivos / 2472 passed + 1 skipped**); Pixel_10 smoke **12 rutas / 0 `pageerror`**. En RMX5085 (Android 16/API 36), release firmado instalado con `adb install -r`: smoke CDP de solo lectura **12 rutas / 0 `pageerror`**, mapa **18 slugs** (front 14/back 10), cobertura **/805**, Unlicense presente; DB observada con `seedVersion 31` y `1302 → { hip-flexors: 1 }`. Rendimiento `/mas` → `/cuerpo`: **299, 241, 262, 208, 280 ms**, mediana **262 ms**, peor **299 ms**, **0 longtasks**; 91 ms bajo la referencia de 353 ms, dato informativo sin gate. El smoke evitó `smoke_emulator.py` porque escribe preferencias y limpia SW/cache. `webContentsDebuggingEnabled` se habilitó solo para medir; luego se restauró, se generó el release normal sin el flag y se reinstaló con `adb install -r`. No se desinstaló ni se borraron datos.

#### Criterio de aceptación

Build + tests verdes, emulador sin pantalla negra, y ningún archivo AGPL en el repo.

---

### Fase 157 — Casos borde de la semilla muscular — COMPLETADA

**Objetivo**: cerrar las aristas que la semilla automática deja abiertas, sin frenar la migración. El usuario decidió explícitamente dejar estos puntos para una fase propia: «de momento lo vamos a dejar como pendiente, y lo haremos mas tarde si no hay problema» · «se verifica en una fase propia».

**Depende de**: 153.2 (informe de la semilla aprobado). **No bloquea** a 152 ni a 154: la cascada `muscleGroup → slugs` cubre estos casos mientras tanto.

**Origen**: `docs/muscle-seed-report-2026-11-16.md` §5 y §9.

#### Tareas

- [x] **157.1 — Los 8 ejercicios sin primario** (ids `1150, 1335, 1336, 1414, 1415, 1446, 1605, 1627`): **decisión del usuario (2026-11-22): no mapear `neck → trapezius`; conservar el fallback a `espalda` para los cinco ejercicios de fuerza y `{}`/fuera del cómputo para los tres de estiramiento/SMR (F157.6).** Motivo: trapecio superior puede contribuir a extensión/flexión lateral cervical con la clavícula fija, pero los ejercicios incluyen flexión cervical y reclutan SCM, escalenos, erectores y flexores profundos; una asignación uniforme inventaría precisión. Evidencia: Camargo & Neumann 2019 (PMC6849087) y Borisut et al. 2013 (PMC3818764); los ocho JSON canónicos de Free Exercise DB están en el commit `f00c92c7`. No se modificaron pesos ni catálogo. Pins por id en `tests/unit/data/muscleSeed.test.ts`: los cinco activos resuelven a `upper-back/lower-back` por grupo; `1150`, `1446` y `1627` devuelven `source: none`. Cobertura permanece **802/807**. Dirigidos **13/13**; suite **280 archivos / 2464 passed + 1 skipped**.
- [x] **157.2 — Multi-primario en los 464 compuestos**: auditoría en `docs/muscle-seed-edge-cases-2026-12-03.md`. El generador reproduce exactamente **464** candidatos (`mechanic=compound` y un primario tras `MAP`). Se revisó una fila por ID: **0 segundos primarios aprobados**, **0 cambios de datos**; los 464 quedaron aprobados, sin cambio, rechazados o diferidos con razón. 1152 conserva `quadriceps` (el canónico propone `hamstring`; falta EMG del Clean) y 1742 conserva `gluteal` (discrepancia con cuádriceps, sin evidencia independiente). No se infló ningún compuesto. `buildMuscleSeed.test.ts` fija los 464.
- [x] **157.3 — `obliques`**: criterio registrado en el mismo informe: rotación cargada o flexión lateral con oblicuo motor recibe `obliques:1`; un crunch sagital o combinado conserva `abs:1` y como máximo `obliques:0.4`. Se revisaron **19** overrides manuales con `obliques` (16 del lote 3 + 3 anteriores); **0 cambios de datos**. `manualMuscles.test.ts` fija los 16 directos, los tres casos de asistencia y un crunch sin override como frontera negativa.
- [x] **157.4 — Errores y contradicciones del dataset**: para cada caso, contrastar nombre, slug, `externalId`, grupo, instrucciones y músculos contra la fuente canónica; no forzar la semilla a coincidir con un grupo que también podría estar mal. Resolver y documentar con evidencia antes de editar:
  - `1104` («Cadera adducción con polea»): instrucciones de crunch; verificar y corregir instrucciones y grupo/músculo si corresponde.
  - `1767` («Muslo abductor»): instrucciones de crunch; verificar el patrón y conservar `gluteal` solo con evidencia.
  - `1573` («Remo, estacionario»): instrucciones de remo con polea para un remo ergómetro; sustituirlas por instrucciones del movimiento correcto.
  - `1742` (paso al cajón): reemplazar las instrucciones genéricas por instrucciones verificables; no cambiar el primario sin resolver la decisión #3.
  - `1403` («Curl lumbar»): resolver la contradicción entre el nombre y las instrucciones de curl de bíceps, además de revisar grupo y `abs`.
  - `1098` («Elevaciones de glúteo»): resolver la contradicción entre nombre, grupo `abdomen` y semilla `abs`; las instrucciones actuales son genéricas y no bastan como evidencia.
  - `Cargada` (id `1152`, externalId `Clean`): revisar el primario de cadena posterior y documentar la decisión; **decidido 2026-11-21: se mantiene `quadriceps`** (isquios biarticulares casi isométricos en el tirón; la cadena posterior va por #3).
  Después del visto bueno del usuario, corregir los campos necesarios, fijar cada corrección por id en pruebas, regenerar el catálogo runtime y subir versión de catálogo/semilla según la regla de ids ≥1000. Dejar un procedimiento breve para registrar futuras discrepancias sin inventar asignaciones. Ejecutar `npm test -- tests/unit/data/manualMuscles.test.ts tests/unit/data/muscleSeed.test.ts tests/unit/data/catalogRuntime.test.ts`. **Propuesta lista (2026-11-21)**: `docs/muscle-dataset-contradictions-2026-11-21.md` — los 7 casos contrastados contra free-exercise-db `f00c92c7`; **6 casos con cambio propuesto** (1104 instrucciones; 1767 instrucciones + bug de traducción «Aductor»; 1573 instrucciones; 1742 instrucciones; 1403 nombre + instrucciones + grupo `espalda` + `lower-back 1`; 1098 nombre + instrucciones) y **Cargada sin cambio** (se mantiene `quadriceps`, con la razón documentada). **Hecho (2026-11-21)**: aplicados los 6 casos con visto bueno — `1104`, `1767` (más el fix de traducción «Abductor de muslo»), `1573`, `1742`, `1403` (grupo `espalda`, `lower-back 1` y excepción en `KNOWN_GROUP_MISMATCHES`) y `1098` («Plancha en pico»); Cargada queda con `quadriceps`. Catálogo **v7**, `SEED_VERSION 30`, manuales **90**, pins en `manualMuscles`/`muscleSeed`/`catalogRuntime`. Build limpio; dirigidos 17/17; suite **279 / 2452 + 1 skipped**; assess **medium / under_budget**.
- [x] **157.5 — `abductors` → `gluteal`**: decisión registrada en el mismo informe: se mantiene **`gluteal`** porque el mapa de 18 músculos solo dibuja un glúteo y `gluteo:medio` ya es alias de ese slug; separar el glúteo medio exigiría un slug y geometría nuevos, fuera de esta fase. Los ocho IDs abreviados (`1300, 1309, 1310, 1412, 1437, 1719, 1767, 1812`) conservan la excepción documentada. `muscleSeed.test.ts` fija el mapa y que no aparece un noveno mismatch.
- [x] **157.6 — Procedimiento de reporte**: cualquier ejercicio ambiguo entra con nota, no con peso inventado. **Resuelto (2026-11-19)**: `isStretchExercise` reconoce nombres de estiramiento/SMR y el ID 1587. Los estiramientos no cuentan como entreno: `musclesOf` devuelve vacío y `musclesForWorkoutExercise` ignora snapshots históricos. Evidencia general: revisiones y consenso Delphi 2025 indican que el estiramiento no es una estrategia de masa con las duraciones del catálogo. **Corrección F153.8 (2026-11-22):** el dataset marca 1371 y 1720 como `stretching`, pero sus nombres no activan el patrón; se añadieron ambos a `STRETCH_IDS`. `catalogRuntime.test.ts` fija el recuento actual en **68/873 excluidos** y **800/805 de cobertura**.

- [x] **157.7 — Probar exclusión de ejercicios históricos**: añadir pruebas de `musclesForWorkoutExercise` con un snapshot antiguo que contenga músculos para el id `1587` y para un ejercicio reconocido por nombre como stretch/SMR. La función debe devolver `{}` incluso con snapshot; un ejercicio real como «Rodillo abdominal con barra» debe conservar su resolución. Comprobar también que estos ejercicios no suman a fatiga, explorador ni denominador de cobertura. **Absorbida por 152.7 (2026-11-21)**: los tres casos —snapshot, fallback y stretch histórico— viven en `tests/unit/data/exerciseMuscles.test.ts`; no se mantiene un archivo aparte.

#### Criterio de aceptación

- Ningún ejercicio del catálogo queda sin primario, o queda declarado como «sin datos» a propósito.
- Los multi-primario asignados tienen justificación anatómica escrita, no solo el nombre del ejercicio.
- El informe de la semilla queda actualizado con las decisiones tomadas.

#### Riesgos

- Si 157.2 se resuelve inflando primarios, el balance del mapa se aplana: todo compuesto pinta todo. El criterio tiene que ser «motor principal», no «músculo que participa».

---

## Mejoras identificadas (sin fase asignada)

- **Follow-up iOS — Abrir ajustes del sistema:** el botón se oculta en iOS; falta el plugin Swift y la verificación en Xcode/Mac (no se puede compilar en este equipo).

---

## Referencia del proyecto

## Producto

App web mobile-first de entrenamiento:
- Seguimiento de series/reps/peso
- Catálogo de rutinas + programa activo
- Calendario (días hechos vs programados)
- Anillo de progreso (sesión + programa)
- Dummy muscular con fatiga
- Papers científicos + **Guías** (nutrición/entrenamiento)
- Perfil, calculadoras, biblioteca de ejercicios con media
- Offline PWA → Capacitor Android
- **Cimiento** de red social (schema/repos; UI feed futura)

Datos: **local-first (Dexie)**. Repositorios desacoplados → Supabase entra en las **Fases 148–150** (cuentas, offline y sync); la fase social puede reutilizarlo.

---

## Arquitectura de carpetas

```
ProyectoGymLab/
├── content/training-library/   # fuente offline seeds/guías
└── gymlab-app/
    ├── PLAN.md, AGENTS.md, CHANGELOG.md
    ├── public/exercises/     # media free-exercise-db + SVG
    └── src/
        ├── domain/           # puro: dates, streak, calendar, fatigue, progress, social types
        ├── data/seed + repositories/
        ├── store/            # sesión activa
        ├── pages/ components/
        └── ...
```

### Capas

| Capa | Regla |
|------|-------|
| `domain/` | Sin React/Dexie |
| `data/repositories/` | Interfaces; hoy Dexie, mañana API |
| `pages/` + `components/` | Cero queries Dexie directas preferible (hooks OK) |
| `store/` | Solo sesión efímera |

---

## Site map

```
/
├── Entrenar (/)                         # stats, anillo programa, mini-calendario bajo racha, CTA
│   ├── Sesión (/entrenamiento/active)   # anillo % sesión, finalizar ejercicio
│   └── Calendario (/calendario)         # vista mes completa (comparte MonthCalendar)
├── Rutinas (/rutinas)                   # Mis rutinas (custom) + Predefinidas
│   ├── Nueva (/rutinas/nueva)           # builder rutina custom
│   ├── Editar (/rutinas/:slug/editar)   # solo custom
│   └── Detalle (/rutinas/:slug)         # play, ETA, seguir programa
├── Papers (/papers)
├── Más (/mas)
│   ├── Ajustes (/ajustes)               # toggle modo noche/día
│   ├── Perfil (/perfil)
│   ├── Guías (/guias, /guias/:slug)
│   ├── Cuerpo (/cuerpo)                 # dummy + fatiga
│   ├── Calculadoras (/calculadoras/*)
│   ├── Ejercicios (/ejercicios/*)
│   └── [futuro] Comunidad
```

Tab bar: `Entrenar · Rutinas · Papers · Más`

---

## Design system

Tema **dual** (modo noche/día), acento dorado en ambos:

| Token | Noche | Día |
|-------|-------|-----|
| `--bg` | `#121214` | `#FFFFFF` |
| `--bg-elevated` | `#242422` | `#F5F3EE` |
| `--fg` | `#F8FAFC` | `#17171A` |
| `--accent` / `--cta` | `#D9B384` | `#B07F2E` (dorado oscuro p/ contraste) |
| `--accent-soft` | `#FDDDB4` | `#8A6620` |
| `--success` | `#22C55E` | `#15803D` |
| `--danger` | `#EF4444` | `#B91C1C` |
| `--border` | `#3A352B` | `#E3DACB` |

- Se aplica vía `data-theme="night|day"` en `<html>`; gold-gradient/text se mantienen dorados.
- Persistencia: `localStorage` (primer paint sin flash) + `meta.theme` (Dexie).

Oswald + Barlow · Lucide · motion 150–300ms · `prefers-reduced-motion`

---

## Modelo Dexie (v2+)

```
meta, exercises, routines, routineDays, routineItems,
workouts, workoutSets, papers, guides, profile, activeProgram, prs,
exerciseAlias, socialProfiles, posts, postMedia,        # social stub (sin uso)
bodyWeight, bodyMeasurements, skinfolds, exerciseNotes,
dailySteps, sessionJournals, benchmarkResults,
foods, mealEntries, supplements,
progressPhotos, workoutTemplates, periodizationPlans
```

- **29 tablas**. El sync de F150 cubre las tablas de usuario + `meta`; no viajan catálogo, `prs`, `exerciseAlias`, social ni `progressPhotos`.

- Fechas de negocio en **local** `YYYY-MM-DD`.
- Seed versionado (`meta.seedVersion`).
- IDs seed < 10000; user/custom ≥ 10000 o UUID en social.

### Media ejercicios

- Fuente primaria: **free-exercise-db** (Unlicense).
- Campos: `imageUrls[]`, `externalId`, fallback SVG por grupo.
- Componente `ExerciseMedia` (2 frames inicio/fin).

---

## Verificación

| Check | Método |
|-------|--------|
| Dev | `npm run dev` |
| Build | `npm run build` |
| Typecheck + production build | `npm run build` (ejecuta `tsc -b`; no usar `npx tsc --noEmit` como evidencia) |
| Streak/calendario | fechas locales correctas |
| Media | offline en public/exercises |
| Mobile | 375×812 |

---

## Skills

`.opencode/skills/`: frontend-design, ui-ux-pro-max, site-architecture, software-architecture, accessibility, seo, webapp-testing.

Skills remota (*installed on demand*): **`mobile-app-ui-design`** (https://github.com/ceorkm/mobile-app-ui-design) — metodología de UI/UX móvil (paleta 60/30/10, grid 8-pt, sombras tintadas, Peak-End, Trojano Horse/Vanity Mirror/Comfort Trap). Referenciada desde la Fase 31.
