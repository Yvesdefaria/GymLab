# Fase 146 — Calculadoras compartidas con la web

**Objetivo**: convertir `src/domain/calculators/` en una fuente única de verdad consumible por el repo web (`..\WebGymLab`), con vectores fijos que detecten cualquier deriva entre las dos copias. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 0/4 abierta (2026-11-13).

## Specs

- **S1 — Las nueve calculadoras siguen puras.** `oneRepMax`, `imc`, `tdee`, `macros`, `navy`, `bodyComposition`, `water`, `plates`, `converter` no importan React, ni estado, ni repositorios, ni i18n. Un test lo verifica por análisis de imports.
- **S2 — Vectores fijos.** Un archivo `calculators.vectors.json` cubre cada calculadora con al menos tres casos, incluidos los bordes que la fórmula nombra: cero, valores negativos o inválidos, y las unidades cuando aplican.
- **S3 — Test de paridad en la app.** Un test corre los vectores contra la implementación real. Cambiar una fórmula sin actualizar los vectores lo hace fallar.
- **S4 — Consumo desde la web.** El repo web recibe una copia de las funciones puras y los mismos vectores, y corre el mismo test de paridad en su propio CI. Sin monorepo, sin paquete npm publicado: copia explícita y test que la blinda.

## Tasks

- [ ] T1 (S1) — Auditar imports y pureza de las nueve calculadoras. `inline`
- [ ] T2 (S2) — Escribir `calculators.vectors.json` con tres casos por calculadora. `inline`
- [ ] T3 (S3) — Test de paridad app ↔ vectores, con RED observado al mutar una fórmula. `inline`
- [ ] T4 (S4) — Entregar al repo web la copia y su test de paridad (se ejecuta en la fase del repo web). `delegated`

## Log

- **L1 (verbatim)**:
  > colocar todas las calculadoras de la app en la web(se debe colocar en plan.md de el directorio de la web)
- **L2 (2026-11-13) — Reutilizar la lógica existente, no reimplementarla.** Decisión del usuario: usar la lógica que ya vive en la app para dar a la web un apartado de contenido más rico. Las fórmulas están aisladas en funciones puras (`src/domain/calculators/`) con tests de dominio ya existentes, así que el trabajo es empaquetar y blindar, no reescribir.
- **L3 (2026-11-13) — Sin monorepo ni paquete publicado.** Descartadas las dos alternativas: un monorepo es semanas de trabajo para un problema que hoy no existe; publicar un paquete interno agrega versionado y release para nueve funciones. La copia con test de paridad detecta la deriva igual y cuesta una fracción.
