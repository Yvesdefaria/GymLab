# Arquitectura — GymLab

> Detalle de «Arquitectura de carpetas», «Capas» y «Verificación» migrado de `PLAN.md`. Las reglas operativas viven en [AGENTS.md](../AGENTS.md); acá va el detalle de referencia.

## Arquitectura de carpetas

Raíz del proyecto = gestión y documentación; `gymlab-app/` = solo la app.

```text
ProyectoGymLab/
├── AGENTS.md  PLAN.md  COMPLETED.md  CHANGELOG.md  README.md  LICENSE
├── content/training-library/   # fuente offline de seeds y guías
├── docs/                       # producto, arquitectura, diseño, datos, specs, guías, play, legal, archivo
├── odd/tasks/                  # planes y tareas ODD
├── scripts/                    # worktree.ps1 (raíz)
├── release/                    # material de publicación
└── gymlab-app/
    ├── package.json  vite.config.ts  tsconfig*.json  wrangler.jsonc  capacitor.config.ts
    ├── public/                 # media de ejercicios (free-exercise-db) y assets estáticos
    ├── android/                # Capacitor Android (+ tests JVM en app/src/test)
    ├── ios/                    # Capacitor iOS (incompleto)
    ├── tests/                  # unit, e2e, integracion, helpers
    └── src/
        ├── app/                # composition root: router, providers, seeding
        ├── pages/ components/  # UI
        ├── hooks/              # puente UI ↔ datos
        ├── store/              # Zustand de estado de app
        ├── i18n/               # locales es (EsSchema) / en
        ├── domain/             # TypeScript puro: fechas, rachas, fatiga, PRs, volumen, calculadoras
        ├── data/               # orquestadores, seed y repositories/ (interfaces + Dexie)
        ├── lib/                # utilidades de plataforma (intl, logger, telemetría…)
        ├── config/             # configuración de contacto/app
        └── worker/             # Cloudflare Worker de assets/SPA (wrangler.jsonc)
```

## Capas

| Capa | Regla | Detalle |
|------|-------|---------|
| `domain/` | Sin React, Dexie ni UI | TypeScript puro; volumen, PRs, rachas, fatiga y calculadoras (`domain/calculators/`). |
| `data/repositories/` | Interfaces + implementación Dexie | La UI no importa `db`; hoy Dexie, mañana API/Supabase sin cambiar la UI. |
| `pages/` + `components/` | UI vía `hooks/` | Cero queries Dexie directas (hooks OK); sin lógica de negocio en presentación. |
| `store/` | Zustand de estado de app | 5 de 6 stores persisten en localStorage (`activeWorkout`, `equipment`, `goal`, `planner`, `routineDraft`); `tourStore` es efímero y su persistencia en `meta` la escriben componentes. |
| `app/` | Composition root | Router (`router.tsx` es la fuente de verdad de rutas), providers y seeding. |
| `i18n/` | `es` es el esquema fuente | `EsSchema` tipa `t()`; locales es/en; default del producto inglés. |
| `worker/` | Cloudflare Worker | Sirve assets y fallback de la SPA en `app.gymlab.dev` (`wrangler.jsonc`). |

Fronteras: `domain/` no importa capas superiores; `data/` puede importar `domain/`; la UI consume `hooks/`, `store/` e `i18n/`; `lib/` es infraestructura de plataforma.

## Verificación

| Check | Método |
|-------|--------|
| Dev | `npm run dev` (desde `gymlab-app/`) |
| Build + typecheck | `npm run build` (`tsc -b && vite build`); `npx tsc -b` como alternativa |
| Lint | `npm run lint` (oxlint) |
| Tests unit | `npm test` (Vitest: `tests/unit/**` y `tests/integracion/**`) |
| E2E | `python tests/e2e/scripts/with_server.py tests/e2e/<funcionalidad>/test_<comportamiento>.py [--port 5220]` (Playwright Python; no `playwright-cli`) |
| Android JVM | `android/app/src/test/...` (Gradle, un archivo por clase) |
| CI | `.github/workflows/ci.yml`: push/PR a `main` con cambios en `gymlab-app/**` → lint, test, build y e2e de migración v15→v18 |
| Emulador | cambios nativos o de rutas: [docs/guias/emulador-y-cdp.md](guias/emulador-y-cdp.md); probar al menos una ruta multi-segmento |
| Streak/calendario | fechas locales correctas |
| Media | offline en `gymlab-app/public/exercises` |
| Mobile | 375×812 |

`npx tsc --noEmit` **no** es evidencia de typecheck: `gymlab-app/tsconfig.json` tiene `files: []` + `references`, no chequea ningún archivo y devuelve exit 0 con salida vacía (caso real 2026-09-17: 6 `TS2345` con `--noEmit` OK).
