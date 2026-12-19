# Auditoría de multi-primario, oblicuos y abductores

- **Objetivo:** cerrar F157.2, F157.3 y F157.5 sin inventar segundos primarios, con un registro por ID y verificación reproducible.
- **Rama:** `main` · **Entrega:** un commit por trabajo revisable; sin push.
- **Runner:** `npx vitest run` y `npm test`; build con `npm run build`.

## Specs

- **S1.** Permitir varios músculos primarios solo cuando cada uno tenga evidencia de ser motor principal. No asignar `1.0` solo porque el músculo participa.
- **S2.** Registrar los **464** compuestos del catálogo con una fila por ID: movimiento, evidencia canónica, primario propuesto/vigente y decisión (aprobado, rechazado o diferido).
- **S3.** Aplicar solo los casos aprobados; no crear ejercicios nuevos ni tocar `tibialis`/`serratus`.
- **S4.** Definir el criterio de oblicuos para rotación y flexión lateral, revisar todas las asignaciones manuales vigentes y fijar casos positivos y negativos.
- **S5.** Resolver `abductors`: usar `gluteal` mientras el mapa de 18 músculos no tenga un slug separado para glúteo medio; conservar los alias `pierna:abductor`, `gluteo:mayor` y `gluteo:medio`.
- **S6.** No cambiar la regla de volumen, la exclusión de estiramientos/SMR ni los pesos ya aprobados de 1302.
- **S7.** Verificar con tests dirigidos, build y suite completa; registrar resultados y commit.

## Tasks

- [x] **T1** — Generar el informe de 464 compuestos y resolver su dictamen. Doc: `docs/archivo/auditorias/muscle-seed-edge-cases-2026-12-03.md`. **464 filas; 0 segundos primarios; 0 cambios de datos.**
- [x] **T2** — Fijar el criterio de oblicuos y los casos de frontera en tests. **19 overrides revisados; directos y fronteras negativas pineados.**
- [x] **T3** — Fijar la decisión de abductores y verificar que no aparecen mismatches nuevos. **`gluteal`; 8 IDs; test en `muscleSeed.test.ts`.**
- [x] **T4** — Actualizar `PLAN.md`, `CHANGELOG.md` y handoff; ejecutar la verificación completa y commitear.

## Log

- **L1 (2026-12-03):** «que tareas faltan para terminar el bloque ?» · «dale , terminalo». Aprobación contextual para cerrar F157.2/157.3/157.5 con la política conservadora de multi-primario.
- **L2:** Generador reproducido: 464 candidatos exactos; 1152/1742 diferidos sin cambios.
- **L3:** Dirigidos 27/27; build limpio; suite **282 archivos / 2475 passed + 1 skipped**. Sin cambios de catálogo ni de seed; no se requiere regenerar v8/31.
