# AGENTS.md — GymLab

Reglas del proyecto para agentes. Es el único `AGENTS.md`: Pi lee el de la carpeta de inicio (raíz del repo) y sus padres, nunca subcarpetas; `gymlab-app/AGENTS.md` solo apunta acá. No se repite lo que inyecta Gentle Shell (persona, idioma de respuestas, ODD, TDD, commits, Engram, review); acá va solo lo específico de GymLab.

## 1. Contexto y layout

- **Raíz `ProyectoGymLab/`** = gestión del proyecto: `AGENTS.md`, `PLAN.md`, `COMPLETED.md`, `CHANGELOG.md`, `README.md`, `LICENSE`, `odd/tasks/`, `docs/`, `scripts/`, `release/`, `.github/`, `content/training-library/`.
- **`gymlab-app/` = solo la app**: `src/`, `tests/`, `android/`, `ios/`, `public/`, `assets/` y configuración (`package.json`, `vite.config.ts`, `tsconfig*.json`, `wrangler.jsonc`, `capacitor.config.ts`). Cloudflare, Gradle y el CI esperan esta carpeta: no la muevas ni la renombres. Se distribuye en Google Play Store y Apple App Store vía Capacitor; diseñá y optimizá para producción en tiendas.
- **Una fuente de verdad por tema: enlaza, no copies.** `docs/README.md` es el índice. `docs/archivo/` es historial finalizado o superado y **nunca** se usa como referencia vigente; lo archivado lleva cabecera «Archivado el AAAA-MM-DD: …».
- `docs/`: `docs/producto.md`, `docs/arquitectura.md` (detalle de capas y verificación), `docs/diseno.md` (tokens y sistema de diseño), `docs/datos.md` (modelo Dexie y métricas), `docs/specs/`, `docs/guias/`, `docs/play/`, `docs/legal/`, `docs/auditoria-2026-12/`, `docs/archivo/`.
- Fases: `PLAN.md` tiene solo lo pendiente o por revisar; al cerrar una fase se mueve a `COMPLETED.md`. Specs/planes terminados o superados se archivan en `docs/archivo/`.
- No se versionan `dist/`, `gymlab-app/tests/screenshots/` ni `.worktrees/`.

## 2. Stack y capas/fronteras

- Stack fijado (no cambiar sin acuerdo explícito): Vite + React 19 + TypeScript, Tailwind CSS v4, react-router-dom, Dexie (IndexedDB, local-first), Zustand, Recharts, lucide-react, vite-plugin-pwa; Capacitor 8 (`android/` funcional; `ios/` incompleto). Sin Next.js, Expo ni Redux. Supabase es futuro (F148).
- Hay Cloudflare Worker en `gymlab-app/src/worker/` (`wrangler.jsonc`, `app.gymlab.dev`) que sirve la SPA; todavía no hay backend de datos ni cuentas (Supabase, F148).
- `src/domain/`: TypeScript puro, sin React, Dexie ni UI (volumen, PRs, rachas, fatiga, calculadoras en `domain/calculators/`).
- `src/data/repositories/`: interfaces + implementación Dexie; la UI no importa `db` directamente. La UI va por `src/hooks/`; `src/store/` son stores Zustand de estado de app (5 de 6 persisten en localStorage; `tourStore` es efímero y su persistencia va a `meta` desde componentes).
- `src/app/` (router, providers, seeding), `lib/`, `i18n/`, `config/` y `worker/` completan `src/`. Detalle de árbol y fronteras en [docs/arquitectura.md](docs/arquitectura.md).
- Nombres de dominio (`WorkoutRepository`, `calculateImc`, `activeWorkoutStore`); evita archivos cajón (utils/helpers) con funciones sin relación. Archivos camelCase/kebab; componentes React en PascalCase.
- Comentarios breves del «por qué» en lógica, fórmulas o decisiones no obvias; evita los que repiten el código.
- Rutas: la fuente de verdad es `gymlab-app/src/app/router.tsx`; no copies la tabla de rutas acá.

## 3. Comandos y verificación

Los comandos npm corren **dentro de `gymlab-app/`**:

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite dev server |
| `npm test` | Vitest (`tests/unit/**` y `tests/integracion/**`) |
| `npm run lint` | oxlint |
| `npm run build` | `tsc -b && vite build`; **typecheck real** |
| `npx tsc -b` | typecheck por project references (alternativa) |
| `npm run preview` | sirve el build |
| `npm run android:sync` | build web + `cap sync android` (solo copia assets) |
| `npm run android:open` | abre Android Studio |

- ⚠️ **Nunca uses `npx tsc --noEmit` como evidencia de typecheck**: `tsconfig.json` tiene `files: []` + `references`, no chequea ningún archivo y da falso verde (caso 2026-09-17: 6 `TS2345` con `--noEmit` OK).
- Antes de commitear: `npm run build`, `npm test` y `npm run lint` según el alcance; sin regresiones.
- **Verificación proporcional al riesgo** (no correr todo por defecto; sí todo cuando el caso lo amerita):

  | Nivel | Cuándo | Qué corre |
  |---|---|---|
  | Bajo | docs, textos, estilos, un componente sin lógica compartida | tests de la funcionalidad + `npx tsc -b` + `npm run lint` |
  | Medio | lógica de una funcionalidad, hooks/repos de un área | lo anterior + `npm test` + `npm run build` + e2e de la carpeta tocada + **smoke** |
  | Alto | datos guardados/migraciones/copias, seguridad, código compartido por varias áreas, router/`vite.config.ts`, nativo, antes de un merge a `main` | todo: `npm test`, build, lint, audit, `npm run bundle:budget`, e2e **completo**, verificador independiente y emulador si toca nativo o rutas (§9) |

- E2E: biblioteca Python de Playwright. Uno: `python tests/e2e/scripts/with_server.py tests/e2e/<funcionalidad>/test_<comportamiento>.py [--port 5220] [--mode preview]`. Varios con un solo servidor caliente: `python tests/e2e/scripts/run_suite.py smoke|all|<carpeta>` (smoke = `tests/e2e/smoke.txt`; los tests con `--mode preview` en la cabecera corren contra el build, hacer `npm run build` antes). Estado inicial común en `tests/e2e/scripts/app_boot.py` (`boot_app(page, lang)`: idioma explícito, onboarding hecho, sembrado listo) y `seed_ready.py`. Navegadores con `python -m playwright install chromium`; el CLI Node `playwright-cli` **no** es parte del workflow de tests.
- CI (`.github/workflows/ci.yml`): push/PR a `main` con cambios en `gymlab-app/**` → lint, tests, build y un e2e de migración Dexie v15→v18.
- Tests JVM Android: `gymlab-app/android/app/src/test/...` (Gradle). Si tocas algo nativo o rutas, prueba en emulador (§9).
- Verificación detallada en [docs/arquitectura.md](docs/arquitectura.md).

## 4. Convenciones de código, i18n y defaults

- Early returns, funciones cortas, archivos < ~200 líneas cuando se pueda; arrow functions preferidas.
- Copy de UI en español (con «tú») e inglés; el idioma por defecto del producto es inglés. `es` es el esquema fuente de i18n (`EsSchema` en `src/i18n/locales/es`): una clave nueva entra primero ahí y luego en `src/i18n/locales/en`; `t()` se tipa contra `EsSchema`.
- Código e identificadores pueden ir en inglés si el scaffold ya está en inglés.
- **Defaults de producto**: un cambio de default (idioma, unidades, formato…) aplica solo a instalaciones nuevas o preferencias sin persistir; nunca pisa una preferencia guardada por el usuario. Si debe alcanzar a usuarios existentes, requiere pedido explícito y se trata como migración de datos.
- Calculadoras: lógica en `src/domain/calculators/`, UI en `src/components/calculators/` + rutas `calculadoras/*`; disclaimer «informativo, no consejo médico»; nueva calculadora = domain + componente + entrada en el hub, sin acoplarla al resto.
- Fechas de negocio en local `YYYY-MM-DD`; IDs seed < 10000.
- **Datos Dexie**: agregar una tabla obliga a actualizar **todas las listas manuales de tablas** (`gymlab-app/src/data/repositories/dexie/schema.ts`, `gymlab-app/src/data/repositories/dexie/migrations.ts`, `gymlab-app/src/data/backup.ts` `ALL_TABLES`, `gymlab-app/src/domain/identityMerge.ts`, `gymlab-app/src/domain/syncableTables.ts`, `gymlab-app/src/domain/perDayTables.ts`, `gymlab-app/src/domain/accountCohort.ts`; ver D1 en [docs/auditoria-2026-12/06-acoplamientos.md](docs/auditoria-2026-12/06-acoplamientos.md)); literales de claves `meta` siempre desde `src/domain/metaKeys.ts`.
- Producto/alcance: [docs/producto.md](docs/producto.md); datos y métricas: [docs/datos.md](docs/datos.md).

## 5. Diseño y UX (invariantes)

- Mobile-first, UI tipo app (tab bar inferior), 375×812. Touch targets ≥ 44×44 px, gap ≥ 8 px, `touch-action: manipulation`; respetar `prefers-reduced-motion`.
- **Sin scrollbar visible** en ninguna página (`scrollbar-width: none`, `-ms-overflow-style: none`, `::-webkit-scrollbar { display: none }`).
- **Scroll por arrastre** en todo lo que haga scroll (listas, carruseles, contenedores); el modo drag-scrolling de `body` ya está en `src/index.css`.
- Sistema de diseño único (tokens, paletas noche/día, tipografía, superficies, componentes, movimiento): [docs/diseno.md](docs/diseno.md). No dupliques valores; si cambia un token, se actualiza ese archivo.
- Iconos siempre `lucide-react`; nunca emojis como iconos.

## 6. Flujo: diseño → spec → plan → cierre

- **Brainstorming antes de implementar**: explorar → clarificar → 2–3 enfoques → diseño → aprobación del usuario; no escribir código antes de aprobar. Para decisiones visuales, ofrece mockups en el navegador ([docs/guias/visual-companion-windows.md](docs/guias/visual-companion-windows.md)).
- Specs vigentes en `docs/specs/YYYY-MM-DD-<tema>-design.md`; planes/tareas ODD en `odd/tasks/<nombre>.md` (rutas de la raíz; no crear copias en `gymlab-app/`).
- Flujo: brainstorming → spec en `docs/specs/` → plan ODD en `odd/tasks/` → tareas con TDD y commit por tarea → verificación → cierre. `grilling`/`grill-me` se puede sugerir para estresar un diseño; es user-invoked.
- Al cerrar una fase: marcar `PLAN.md` y mover la fase cerrada a `COMPLETED.md`; actualizar `CHANGELOG.md`; dejar `npm run build` en verde; resumir al usuario qué quedó y el próximo paso; cerrar el worktree si aplica ([docs/guias/worktrees.md](docs/guias/worktrees.md)).
- Changelog: `CHANGELOG.md` en la raíz, formato Keep a Changelog; tras cada cambio relevante agrega entradas bajo `[Unreleased]` en `Added`/`Changed`/`Fixed`/`Removed` (detalle: [docs/guias/changelog.md](docs/guias/changelog.md)).
- Commits: Conventional Commits en inglés (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`), un commit por tarea, stagear rutas exactas; **sin push sin OK explícito** del usuario; sin `amend` ni force-push sin pedido.
- **Nada se elimina sin OK del owner**: lo que sale del proyecto va a `C:\Users\Yves De Faria\Desktop\limpiezaproyecto\` con su ruta original y `LEEME.md`.

## 7. Tests

- Árbol único: `gymlab-app/tests/{unit/{data,domain,hooks,pantallas},e2e,integracion,helpers}/<funcionalidad>/` (`pantallas` = components + pages; `integracion` si no hay funcionalidad principal; `helpers` compartidos). Carpetas de funcionalidad en español (`pasos`, `logros`, `rutinas`, `widget`, `copias`…); archivos en inglés con la convención de cada herramienta (`<funcionalidad>DayChange.test.ts`, `test_<funcionalidad>.py`, `<Clase>Test.kt`); la fase va en la cabecera, no en el nombre.
- Los tests actuales están en migración (Fase 160 T5): los tests nuevos van al árbol nuevo y los que toques se mueven.
- Cabecera obligatoria en cada test:
  ```text
  // Propósito: <qué comportamiento garantiza>
  // Cubre: <fase/spec> · Ejecutar: <solo si no es el comando estándar>
  ```
- Tests JVM Android: se quedan en `gymlab-app/android/app/src/test/...` (Gradle), un archivo por clase.
- Perspectivas al escribir tests: sin datos (vacíos), datos parciales, fechas límite, textos en ambos idiomas, `prefers-reduced-motion`.
- Runners: Vitest con `npm test` en `gymlab-app/`; e2e con `tests/e2e/scripts/with_server.py` (§3); JVM con Gradle.

## 8. Skills

- Todas las skills viven en `~/.agents/skills` (sin copias en el repo); Pi carga de ahí. Sin tabla de disparadores.
- Flujo: `brainstorming` (antes de crear algo), `grilling`/`grill-me` (estresar diseño; solo a pedido del usuario), `writing-plans`/`executing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `requesting-code-review`/`receiving-code-review`, `using-git-worktrees`, `finishing-a-development-branch`.
- Diseño/UX: `frontend-design`, `ui-ux-pro-max`, `site-architecture`, `accessibility`, `mobile-app-ui-design`.
- Otras: `webapp-testing`, `writing-skills`, `using-superpowers`, `using-workflow`, `subagent-driven-development`, `dispatching-parallel-agents`, `security-audit`.
- Compañero visual de brainstorming: `~/.agents/skills/brainstorming/visual-companion.md` ([receta Windows](docs/guias/visual-companion-windows.md)).

## 9. Android y emulador (críticos)

- Un cambio nativo (manifest, `strings.xml`, plugins, permisos, notificaciones) o de rutas/router/`vite.config.ts` **se prueba en el emulador**: el e2e web no prueba la app nativa. Caso real: `base: './'` dejó 17 rutas en pantalla negra con la suite e2e verde.
- Prueba siempre al menos una ruta **multi-segmento** (`/entrenamiento/active`, `/calculadoras/imc`, `/rutinas/nueva`); las de un solo segmento no rompen.
- `npm run android:sync` (desde `gymlab-app/`) solo copia assets: no recompila el APK ni reinstala. Para instalar: `.\android\gradlew.bat -p .\android assembleDebug` + `adb install -r`.
- `am force-stop` **cancela las alarmas** pendientes (sirve para reiniciar la app, no para simular cierre); para simular app cerrada: `KEYCODE_HOME` + `am kill`.
- Aceptación en emulador: `document.getElementById('root').children.length > 0`, body con texto y **0 `pageerror`**; `root children === 0` = pantalla negra.
- Entorno de este equipo (SDK, `$adb`, AVDs), receta completa y CDP: [docs/guias/emulador-y-cdp.md](docs/guias/emulador-y-cdp.md).

## 10. Paralelo y worktrees

- **Por defecto, directorio normal sin worktree.** Worktree aislado solo si el usuario lo pide explícitamente («multisesión», «sesiones en paralelo», «trabajá aislado») y desde el minuto cero, en `.worktrees/<fase>` (ignorado), con `.\scripts\worktree.ps1 open|close <fase>` desde la raíz. Nunca cierres a mano: `git worktree remove` borra a través de la junction de `node_modules`; usa `close`.
- Ciclo completo (rebase + `merge --ff-only` + audit) en [docs/guias/worktrees.md](docs/guias/worktrees.md).
- Mientras no haya aislamiento: **nunca** `git add -A`, `git add .` ni `git stash`; stagea solo rutas exactas y commitea enseguida; verifica `git diff --cached --name-only` antes del commit. Un solo escritor a la vez; lectura en paralelo OK.
- Un cambio de forma de dato y la migración de sus consumidores van en el mismo candidato de review.
- Subagentes arrancan sin contexto: pasa alcance exacto, rutas de skills a leer y qué deben devolver. No leas imágenes en lote (límite del provider: 30 por request); alcanza el texto de `instructions`.

## 11. Qué no hacer

- No borrar ni mover fuera nada sin OK del owner; lo que sale va a `C:\Users\Yves De Faria\Desktop\limpiezaproyecto\` con su ruta y `LEEME.md`. No tocar secretos (`.env`, keystore, `local.properties`) ni commitear builds (`dist/`) o artefactos.
- No usar `npx tsc --noEmit` como typecheck; no correr `playwright-cli` para los e2e; no usar emojis como iconos.
- No introducir Next.js, Expo, Redux ni un backend de datos fuera de lo planificado en F148 sin pedido explícito; no cambiar el stack sin acuerdo.
- No crear `PLAN.md` duplicados ni copiar textos de otro doc: una fuente de verdad por tema, se enlaza.
- No meter lógica de negocio en componentes de presentación; no importar `db`/Dexie en UI ni `data` desde `domain`.
- No inventar DOIs/papers ni fuentes falsas: fuentes reales o placeholder marcado.
- No usar `docs/archivo/` como referencia vigente.
- No pushear sin OK explícito del usuario; nunca `git add -A`, `git add .`, `git stash`, `amend`, `reset --hard` ni force-push sin pedido.
