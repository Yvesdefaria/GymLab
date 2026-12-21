# Fase 160 — Ola 3 de desacoplamiento: rendimiento y estructura

Implementa la Ola 3 de `docs/auditoria-2026-12/07-acoplamientos-evidencia.md` §4 (evidencia en 07c). Rama `refactor/fase-160-ola3` desde `refactor/fase-160-ola2` (`a6fe0da1`). Sin cambios de comportamiento visibles; un commit por tarea; lo que toca escrituras de logros (claims) va solo en su commit con verificación independiente.

## Specs

- **S1** (L1) — «ok dale»: continuar con la Ola 3 tras la Ola 2.
- **S2** (07 §4 Ola 3) — «Partir el contexto de logros por familias y sacar el escritor de claims de la UI (07c H1): el mayor ahorro de renders»; «Catálogo compartido y fuera las lecturas completas duplicadas (07c H4)»; «Dividir `EntrenarPage` y `useActiveSession` (07c H8/H9)»; «Presupuesto de bundle: separar recharts de `useThemeColors` y partir los textos EN (07c H11)».
- **S3** (cierre de la Ola 2, L3) — la carga inicial no bajó con las fachadas (750,5 kB → 754,2 kB): esta ola debe medir y reducir el JS precargado en la entrada.

## Tasks

- [x] T1 (S2) — worker · contexto de logros partido por familias + escritor de claims fuera de la UI · `6aba292a` (riesgo ítem 1; verify independiente PASS)
- [x] T2 (S2) — worker · catálogo compartido y sin lecturas completas duplicadas · `8ab224ce`
- [x] T3 (S2) — worker · `EntrenarPage` y `useActiveSession` divididos · `a6109d13` (verify independiente PASS)
- [x] T4 (S2, S3) — worker · presupuesto de bundle: recharts fuera de la entrada, textos EN partidos, chunks de la entrada medidos · `d2d3d45b`
- [x] T5 (S1) — verificación final (suites, e2e con servidor caliente, emulador) contra la línea base

## Log

- **L1** (usuario, 2026-12-21): «ok dale» tras el cierre de la Ola 2 (propuesta: Ola 3; push y T10 quedan aparte).
- **L2** (evidencia T1, 2026-12-21): vitest 368 archivos, 3139 passed | 1 skipped; tsc -b/lint/audit/build 0. Verify PASS con 2 avisos: (a) tras desmontar se hace una lectura `getAll()` extra sin escrituras; (b) el disparo de la evaluación sigue en `AchievementsHost` (misma conducta que antes; el disparo por servicio queda fuera para no cambiar comportamiento). Consumidores multi-familia (`useAchievementProgress`, `useNotifications`, `CuerpoPage`, `PerfilPage`, `PerfilHistorialPage`) siguen en la fachada `useAchievementsData`.
- **L3** (evidencia T2): vitest 370 archivos, 3146 passed | 1 skipped; tsc -b/lint/audit/build 0. `ExerciseCatalogProvider` con una sola query; `useSessionVerdicts` recibe historial del proveedor. Restos: `src/data/importCsv.ts` conserva su `getAll()` puntual (allowlist); `usePRs`/`useStreak`/`useWorkouts` quedan como API de compatibilidad sin consumidores de app.
- **L4** (evidencia T3): `EntrenarPage` 423→93 L, `useActiveSession` 450→157 L (fachada, mismas 47 claves). vitest 376 archivos, 3175 passed | 1 skipped; tsc -b/lint/audit/build 0; filesOver200 96→94. Verify PASS: mismas llamadas de escritura, orden y argumentos.
- **L5** (evidencia T4): precarga de entrada 759,4 → 638,8 kB (−120,6 kB: el locale ES dejó de ir estático). `useThemeColors` 0,9 kB sin recharts; recharts en `vendor-recharts` (425,8 kB) solo en estadísticas, pasos, peso/medidas/grasa y detalle de ejercicio. Catálogo EN partido por dominio (home: labels+exercises+routines). Locale EN (114,5 kB) sigue entero y esperado antes del primer render: partirlo por namespaces tocaría `t()` tipado en 48 archivos (aplazado). `exercisesExtra` no carga en el arranque. `npm run bundle:budget` con presupuesto 660/116/435 kB. vitest 377 archivos, 3178 passed | 1 skipped.
- **L6** (evidencia T5, 2026-12-21): vitest 377/3178 passed | 1 skipped; tsc -b, lint, audit, build y bundle:budget en 0; Android 145/0; emulador Pixel_10: 9 rutas × ES/EN, 0 pageerror, 0 errores de consola, 0 claves crudas. e2e completo: 63/108; las 45 fallas se reproducen igual en la base de la Ola 2 (`a6fe0da1`): deuda previa (selectores ES viejos desde que el idioma por defecto es EN, carrera de arranque de IndexedDB, deriva de contenido, import faltante en `test_f158_claims`). Sin regresiones. Capturas sueltas movidas a `limpiezaproyecto/_e2e-artefactos-2026-12-21/`.
