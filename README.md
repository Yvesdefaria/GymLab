# GymLab

Monorepo de GymLab: aplicación de entrenamiento local-first (Vite + React + TypeScript + Dexie) en `gymlab-app/`. Documentación: [docs/README.md](docs/README.md).

## Licencia

Propietaria — **All Rights Reserved**. El código fuente es público para su consulta
(*source-available*), pero **no** es open source: no está permitido usar, copiar,
modificar ni redistribuir el software sin permiso escrito del autor.

Ver `LICENSE` para los términos completos. El material de terceros (fotos de
free-exercise-db bajo Unlicense, paquetes npm bajo sus licencias) conserva sus
propios términos.

## Fuentes de imágenes

Las fotos de referencia de los ejercicios (`gymlab-app/public/exercises/*/0.jpg`, `1.jpg`) provienen de [free-exercise-db](https://github.com/yuhonas/free-exercise-db), dataset publicado bajo **Unlicense (dominio público)**: uso libre, también comercial, sin atribución obligatoria.

El catálogo completo (873 ejercicios, 1.746 fotos) se sembra desde `gymlab-app/src/data/seed/exercises.ts` (52 curados) y `gymlab-app/src/data/seed/exercisesCatalog.ts` (821 extra). Los nombres del catálogo extra están en español híbrido: los ejercicios con traducción fiable se traducen; los técnicos/complejos se mantienen en inglés.

Los placeholders SVG (`gymlab-app/public/exercises/placeholders/`) son propios del proyecto.
