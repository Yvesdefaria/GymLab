# Fase 160 — Ola 2 de desacoplamiento: servicios y fronteras

Implementa la Ola 2 de `docs/auditoria-2026-12/07-acoplamientos-evidencia.md` §4 (evidencia en 07a, 07b y 07c). Rama `refactor/fase-160-ola2` desde `refactor/fase-160-ola1` (`71759bd0`). Sin cambios de comportamiento salvo la retirada decidida de la rama `merge`; un commit por tarea; lo que toca datos guardados va solo en su commit y con verificación independiente.

## Specs

- **S1** (L1) — «sigue»: continuar con la Ola 2 tras la Ola 1.
- **S2** (L2, D-4) — rama `importBackup({ mode: 'merge' })`: «Retirarla (recomendada)»: «Fuera la rama y sus ~20 tests (copiados a limpiezaproyecto); se conservan reemplazar y sus pasos, y los casos de reemplazar de los tests mixtos».
- **S3** (07 §4 Ola 2) — «Adaptador de plataforma `platform/` y fuera `@capacitor/*` de componentes y páginas (07b H1)»; «Fachadas de repositorios por feature en lugar del barrel global (07c H5)»; «`SettingsProvider` + `useSetting` que cierra la carrera de `update` (07c H3)»; «`WorkoutSessionRepository` atómico (07a D6) y `data/maintenance/` para copia/restauración/reset con un puerto de mantenimiento (07a D5/D10)»; «`stepsService` como única vía para los pasos diarios (07c H2)».
- **S4** (Ola 1, guardrail) — la deuda medida por `audit:architecture` (`UI→data` 15 aristas en 10 archivos, `UI→@capacitor` 6 en 5) baja con esta ola y el baseline se actualiza a los valores nuevos.

## Tasks

- [ ] T1 (S2, S3, S4) — worker · `data/maintenance/` (copia, restauración, reset, snapshot) con puerto de mantenimiento, retirada de la rama `merge`, y los componentes de Ajustes usan hooks en vez de importar `data/` · commit propio (riesgo ítem 1)
- [ ] T2 (S3, S4) — worker · adaptador `platform/` y fuera `@capacitor/*` de componentes, páginas y hooks · commit propio
- [ ] T3 (S3) — worker · fachadas de repositorios por feature y fin del barrel global · commit propio
- [ ] T4 (S3) — worker · `SettingsProvider` + `useSetting` · commit propio
- [ ] T5 (S3) — worker · `stepsService` como única vía para los pasos diarios · commit propio
- [ ] T6 (S1, S4) — verificación final contra la línea base y baseline del audit

## Log

- **L1** (usuario, 2026-12-20): «sigue».
- **L2** (usuario, 2026-12-20): sobre la rama `merge`, primero «busca como se iba a usar y verifica si ahora hay algo que la sustituye o si son cosas diferentes lo de añadir copias, despues ya vemos que hacemos»; investigación: misma función, sustituida por «Añadir copia» (`restoreBackup('add')` → `applyIdentityMerge`, F150.2 Q6/Q7, `fef90766`), nunca conectada a la UI; luego eligió «Retirarla (recomendada)».
