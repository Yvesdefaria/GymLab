# F148.7 — UI de la ventana legacy y solo lectura, detrás de un interruptor apagado

Construye la UI aprobada de la ventana legacy (`docs/specs/2026-12-12-ventana-legacy-design.md`, manda sobre este resumen) usando la lógica ya hecha (`src/domain/legacyWindow.ts`, `src/data/legacyWindowClock.ts`). **No se activa antes del login (148.4)**: todo queda detrás de un interruptor apagado y la app publicada no cambia. Rama `feat/f148-7-ventana-legacy` desde `refactor/fase-160-ola3`.

## Specs

- **S1** (L1) — «148.7 UI de la ventana legacy (recomendada)»: «Diseño y textos ya aprobados: línea de la home, aviso en «Más», ventanas día 1/60/80/87/90/91, solo lectura. Apagado hasta el login.»
- **S2** (PLAN 148.7, diseño aprobado 2026-12-12) — «No activar la UI antes del login (148.4): se construye detrás de un interruptor apagado.» Reglas y textos exactos: los de `docs/specs/2026-12-12-ventana-legacy-design.md` (Q1–Q13), sin reescribirlos.
- **S3** (guardrail de cuentas dormidas, `verificacion-cuentas-pre-merge.md` L5) — con el interruptor apagado, el build publicado no muestra ni ejecuta nada de la ventana legacy; el test `tests/integracion/accountsDormant.test.ts` pasa a exigir «interruptor apagado y nada montado» en vez de «módulo no importado» para los módulos que esta tarea cablea (cambio de contrato registrado en el Log).

- **S4** (L4) — día ≥ 91: «Mostrarla al primer uso desde el día 91 (recomendada)»: «Una sola vez, el primer día ≥ 91 que abre la app; nadie llega al solo lectura sin la explicación.»
- **S5** (L4) — entreno 90→91: «Dejar terminar y guardar (recomendada)»: «El entreno empezado antes del solo lectura se guarda al terminar; respeta la regla «nunca durante un entrenamiento».»

## Tasks

- [x] T1 (S1–S3) — worker · interruptor + línea de la home + aviso en «Más» + ventanas emergentes + solo lectura + pantalla de login con motivo (borrador), con tests · commits por unidad
- [x] T2 (S1–S3) — verificación: interruptor apagado = app idéntica (e2e de inicio y «Más», build sin cambios visibles); encendido en test = comportamiento de la spec
- [x] T3 (S4, S5) — worker · ventana del día 91 al primer uso ≥ 91 y entreno empezado antes del solo lectura se guarda

## Log

- **L1** (usuario, 2026-12-22): elige avanzar «148.7 UI de la ventana legacy (recomendada)» mientras crea el proyecto de Supabase con guía.
- **L2** (verificador independiente, 2026-12-22): contrato de `tests/integracion/accountsDormant.test.ts` actualizado: ya no exige «7 módulos dormidos no importados», sino solo `data/accountSession.ts` no importado, el interruptor `ACCOUNTS_UI_ENABLED = false` en la fuente (sin variables de entorno) y que con el interruptor apagado el AppShell no monta UI legacy ni lee/escribe cohorte o almacenamiento legacy (render de home y «Más» incluido). Preguntas abiertas registradas: la ventana del día 91 se muestra solo el día 91 exacto (¿debería salir en la primera apertura ≥91?); la persistencia/detección de los 7 días de gracia y el «Reintentar» real esperan al cliente de 148.4; la pantalla de login es borrador con etiquetas de proveedores y transporte del motivo (`?reason=readOnly`/estado de ruta) a confirmar en 148.4; en solo lectura restaurar una copia bloqueada muestra «backupAddBlocked» y navega al login (revisar copy/UX); y un entreno empezado el día 90 que termina el día 91 no se puede guardar (Q2 vs S7).
- **L3** (verificación, 2026-12-22): verify independiente PASS (interruptor fijo en `false`, guardia transparente con el interruptor apagado en 14 caminos revisados, nada nuevo en el arranque, textos ES/EN iguales a la spec). Seguimientos aplicados: `runUserDataWrite` síncrono, cadenas de la ventana cargadas con `lazy` (precarga de entrada 641,1 kB; antes 638,8), test `readOnlyGuardOff`, «90 días» en negrita, `accountsDormant` espera la home y visita `/mas`. vitest 395 archivos, 3252 passed | 1 skipped; tsc, lint, audit, build y presupuesto en 0. e2e completo con el interruptor apagado: 63/108, mismas fallas que P1 (una de P1 pasó; `test_session_share_layout` falló una vez por el modal de logros y pasó al repetir); `/`, `/mas` sin textos legacy, `/cuenta/iniciar-sesion` redirige a `/`, 0 pageerror.
- **L4** (usuario, 2026-12-22): «Mostrarla al primer uso desde el día 91 (recomendada)» y «Dejar terminar y guardar (recomendada)».
- **L5** (T3, 2026-12-22): S4 ventana del día 91 una vez al primer uso ≥ 91; S5 la guardia decide por la fecha de inicio del entreno activo frente a `readOnlyFrom`: solo pasan las escrituras de ese entreno (alcance `workout`/`finishWorkout`/`workoutNote`), una sola evaluación de logros tras terminarlo; peso, comidas, rutinas y entrenos nuevos siguen bloqueados. Arreglado el timeout de `accountsDormant` bajo carga. vitest 397 archivos, 3263 passed | 1 skipped; tsc, lint, audit, build y presupuesto (641,6 kB) en 0.
