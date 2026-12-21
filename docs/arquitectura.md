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
        ├── contracts/          # vocabulario y políticas puras sin React/Dexie (idioma, tiempo, storage, logger, telemetría, URLs seguras)
        ├── content/            # datos estáticos puros (seed de rutinas/días)
        ├── domain/             # TypeScript puro: fechas, rachas, fatiga, PRs, volumen, calculadoras
        ├── data/               # orquestadores, seed y repositories/ (interfaces + Dexie + facades/ por feature)
        ├── platform/           # adaptador de plataforma: capacidades y wrappers de Capacitor
        ├── lib/                # utilidades de plataforma (intl, logger, telemetría…)
        ├── config/             # configuración de contacto/app
        └── worker/             # Cloudflare Worker de assets/SPA (wrangler.jsonc)
```

## Capas

| Capa | Regla | Detalle |
|------|-------|---------|
| `contracts/` | Sin React, Dexie ni UI | Vocabulario y políticas puras compartidas entre capas (`language.ts`, `time.ts`, `storage.ts`, `logger.ts`, `telemetry.ts`, `safeAssetUrl.ts`). |
| `content/` | Datos estáticos puros | Seed de rutinas y días; lo consumen `data/seed` e `i18n` sin acoplarse a `data/`. |
| `domain/` | Sin React, Dexie ni UI | TypeScript puro; volumen, PRs, rachas, fatiga y calculadoras (`domain/calculators/`). |
| `data/repositories/` | Interfaces + implementación Dexie + fachadas por feature | La UI no importa `db`; hooks y orquestadores consumen `repositories/facades/<feature>` (catalog, routines, workouts, body, nutrition, steps, meta, achievements), nunca `dexie/*` ni un barrel global (retirado en la Ola 2). Hoy Dexie, mañana API/Supabase sin cambiar la UI. |
| `platform/` | Adaptador de plataforma | Expone `isNative()`, `platformName()`, `PlatformCapabilities` y wrappers tipados de los plugins Capacitor; única vía para consultar plataforma desde UI, hooks, `lib/` y `data/`. |
| `pages/` + `components/` | UI vía `hooks/` | Cero queries Dexie directas (hooks OK); sin lógica de negocio en presentación. |
| `store/` | Zustand de estado de app | 5 de 6 stores persisten en localStorage (`activeWorkout`, `equipment`, `goal`, `planner`, `routineDraft`); `tourStore` es efímero y su persistencia en `meta` la escriben componentes. |
| `app/` | Composition root | Router (`router.tsx` es la fuente de verdad de rutas), providers y seeding. |
| `i18n/` | `es` es el esquema fuente | `EsSchema` tipa `t()`; locales es/en; default del producto inglés. |
| `worker/` | Cloudflare Worker | Sirve assets y fallback de la SPA en `app.gymlab.dev` (`wrangler.jsonc`). |

Fronteras: `domain/` no importa capas superiores; `data/` puede importar `domain/`; la UI consume `hooks/`, `store/` e `i18n/`; `lib/` es infraestructura de plataforma y `contracts/` es vocabulario neutral. `@capacitor/*` solo se importa en `platform/**` y en los puentes de `data/**`; la UI, los hooks y `lib/` usan el adaptador (y `data/**` también para sus chequeos de plataforma).

## Reglas de dependencia

Las direcciones prohibidas se miden en `gymlab-app/scripts/architecture-audit.mjs` contra `scripts/architecture-baseline.json` (el baseline es el techo: una arista nueva falla).

| Origen → destino prohibido | Qué implica | Métrica del guardrail |
|---|---|---|
| `domain/**` → `lib/`, `data/`, `store/`, `hooks/`, `pages/`, `components/`, `i18n/` | Dominio puro sin salir de dominio | `domainExternal`, `domainToLib`, `domain→data/hooks/i18n` (0) |
| `lib/**` → `domain/`, `data/`, `store/`, UI | Infraestructura sin conocer la app; puertos inyectados desde `app/` | `libToDomain`, `libToData` (0) |
| `i18n/**` → `data/`, `lib/` | Traducciones sin seeds ni infraestructura; lo estático vive en `content/` | `i18nToData` (0) |
| `hooks/**` → `app/` | Los hooks no importan el composition root | `hooksToApp` (0) |
| `components/**` + `pages/**` → `data/` de orquestadores/repositorios/`db`, `@capacitor/*` | UI vía `hooks/`; plataforma vía `platform/` | `uiToData` (0), `uiToCapacitor` (0); además `uiDb`/`uiRepoBypass` (0) |
| `components/**` + `pages/**` + `hooks/**` + `lib/**` → `@capacitor/*` | Solo `platform/**` y los puentes de `data/**` importan plugins Capacitor; el resto consulta el adaptador | `capacitorOutsidePlatform` (0) |
| fuera de `data/**` → `data/repositories/dexie/*` o `data/repositories/index.ts` | Los repositorios se consumen por las fachadas de feature; el barrel global no vuelve y nadie fuera de `data/` toca la implementación Dexie | `repositoriesDexieOutsideData` (0), `repositoriesBarrelImporters` (0) |
| `data/**` → `store/`, `hooks/`, UI, `i18n/`, `app/` | Datos sin depender de UI/estado de app | `dataToStoreValue` (0) y regla estructural |
| `store/**` → `data/`, `hooks/`, UI, `i18n/` | Stores de app aislados de datos | regla estructural |

`contracts/**` no importa `domain/`, `data/`, `hooks/`, UI, `lib/` ni `i18n/`; `domain/`, `lib/`, `i18n/`, `data/`, `store/` y la UI pueden importarlo. Las métricas con valor 0 se bloquean solas; `uiToData`, `uiToCapacitor` y `capacitorOutsidePlatform` ya están en 0 tras la Ola 2 y no pueden volver a subir.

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
