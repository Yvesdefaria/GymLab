# i18n — Auditoría y corrección de textos que no se traducen

**Objetivo:** que al cambiar ES↔EN ninguna superficie quede en el idioma anterior. Se preservan los nombres propios/conocidos en inglés (Hip Thrust, Zottman, etc.).  
**Rama:** trabajo directo (sin worktree).  
**Estrategia de entrega:** `ask-on-risk` (default).  
**Runner:** `npm test` (Vitest). Typecheck real: `npm run build` (`tsc -b`).

## Specs

- **S1.** Los textos de UI sin `t()` deben usar i18n o un overlay EN; los nombres de ejercicio/rutina se muestran en el idioma activo.
- **S2.** Los nombres que son propios en inglés no se traducen (regla ya respetada por el catálogo EN).
- **S3.** Los títulos de rutina generados por onboarding/planificador y los días automáticos "Día N" se re-localizan al cambiar de idioma, salvo que el usuario los haya editado.
- **S4.** Los clones de rutinas se re-localizan en ambas direcciones (ES→EN y EN→ES) mientras no se editen.
- **S5.** Verificación: `npm run build` limpio y `npm test` verde.

## Tasks

- **T1 — Textos crudos (Fase 1)** · S1 · inline · commit: muestra nombres localizados en Perfil/Objetivos/Estadísticas/Home/“Más”, guías de medición EN, suplementos, aria-labels, 6 instrucciones de ejercicios, email de reporte y gate de arranque.
- **T2 — Nombres de rutina/día (Fase 2)** · S3, S4 · inline · commit: metadatos aditivos `titleAuto`/`nameAuto` + inferencia para filas viejas; defaults del builder localizados.

## Log

**L1 (pedido original):** «audita cada pagina de la app, en busqueda de errores en cuanto a la traduccion ... por ejemplo hip trust ... el nombre de las rutinas ... antes de aplicar cambios, consultamelo». Aprobado: «Fase 1 + Fase 2 con metadata».

**L2 (auditoría):** locales ES/EN 2.838/2.838 claves (0 faltantes); 873 ejercicios con nombre EN (salvo 6 instrucciones); 68 rutinas/220 días/36 guías/6 papers/171 alimentos completos. Hallazgos confirmados documentados en el reporte al usuario.

**L3 (implementación):**
- Fase 1: `instructionTemplatesEn` (+6), `i18n/catalog/bodyGuidesEn` (nuevo), `CompositionDonut`, `DrillDownPanel`, `MasPage`, `PerfilPage`, `ObjetivosPage`, `EntrenarPage`, `EntrenoTab`, `SupplementRow` (+ claves `supplement.names`), `report.ts` + `ReportBugSection` (+ claves), `SeedingGate`, `RepeatLastButton`, `useActiveSession`, `RutinaDetailPage`, `useRoutineDraft`.
- Fase 2: `Routine.titleAuto`/`RoutineDay.nameAuto` (aditivo), `localizeRoutine`/`localizeRoutineDay` reconstruyen planes y días automáticos e infieren filas viejas; `cloneRoutineDraft`, `routineDraftFrom`, `planRoutine`, `planToRoutineDraft`, `routineRepo`, `routineDraftStore`, `useRoutineDraft`, `OnboardingWizard` propagan los flags; builder localiza título/días y limpia el flag al editar.
- Tests nuevos: `tests/unit/i18n/translationGaps.test.ts` (13 casos).

**L4 (verificación):** `tsc -b` OK; `npm run build` OK; `npm test` 2521 passed / 1 skipped.

**L5 (review):** primer candidato `review-8f5ca719b4e37983` → finding crítico R3-1 corroborado por el refuter; el validador rechazó la primera corrección (la descripción localizada se persistía al editar sólo el título). Corrección: el builder vuelve a guardar la descripción cruda y `localizeSourceText` acepta filas mixtas (título EN + descripción ES). Candidato nuevo `review-d665978b1c94e5ff` → **aprobado**; findings restantes informativos (días con índice desplazado si el planificador descarta un día, tests de productores, relleno de descripción vacía).**

**L6 (pendiente / fuera de alcance):** nombres de planes de periodización (`PeriodizationSection`) se localizan al generarse pero no al cambiar idioma; fallback `Ejercicio #id` en dominio solo si el ejercicio ya no existe en el catálogo. Documentado como follow-up.
