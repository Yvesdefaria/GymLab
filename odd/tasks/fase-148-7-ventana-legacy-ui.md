# F148.7 — UI de la ventana legacy y solo lectura, detrás de un interruptor apagado

Construye la UI aprobada de la ventana legacy (`docs/specs/2026-12-12-ventana-legacy-design.md`, manda sobre este resumen) usando la lógica ya hecha (`src/domain/legacyWindow.ts`, `src/data/legacyWindowClock.ts`). **No se activa antes del login (148.4)**: todo queda detrás de un interruptor apagado y la app publicada no cambia. Rama `feat/f148-7-ventana-legacy` desde `refactor/fase-160-ola3`.

## Specs

- **S1** (L1) — «148.7 UI de la ventana legacy (recomendada)»: «Diseño y textos ya aprobados: línea de la home, aviso en «Más», ventanas día 1/60/80/87/90/91, solo lectura. Apagado hasta el login.»
- **S2** (PLAN 148.7, diseño aprobado 2026-12-12) — «No activar la UI antes del login (148.4): se construye detrás de un interruptor apagado.» Reglas y textos exactos: los de `docs/specs/2026-12-12-ventana-legacy-design.md` (Q1–Q13), sin reescribirlos.
- **S3** (guardrail de cuentas dormidas, `verificacion-cuentas-pre-merge.md` L5) — con el interruptor apagado, el build publicado no muestra ni ejecuta nada de la ventana legacy; el test `tests/integracion/accountsDormant.test.ts` pasa a exigir «interruptor apagado y nada montado» en vez de «módulo no importado» para los módulos que esta tarea cablea (cambio de contrato registrado en el Log).

## Tasks

- [ ] T1 (S1–S3) — worker · interruptor + línea de la home + aviso en «Más» + ventanas emergentes + solo lectura + pantalla de login con motivo (borrador), con tests · commits por unidad
- [ ] T2 (S1–S3) — verificación: interruptor apagado = app idéntica (e2e de inicio y «Más», build sin cambios visibles); encendido en test = comportamiento de la spec

## Log

- **L1** (usuario, 2026-12-22): elige avanzar «148.7 UI de la ventana legacy (recomendada)» mientras crea el proyecto de Supabase con guía.
