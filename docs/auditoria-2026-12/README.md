# Auditoría del proyecto GymLab — diciembre 2026

Auditoría **de solo lectura** (2026-12-18, rama `feat/logros-repetibles`, `49338631`): inventario archivo a archivo, posibles errores, archivos fuera de lugar, duplicados y acoplamientos. **No se cambió ni se movió nada**; cada documento termina con acciones P1/P2/P3 propuestas, sin ejecutar. Especificación y registro de decisiones: [`odd/tasks/auditoria-proyecto-2026-12.md`](../../odd/tasks/auditoria-proyecto-2026-12.md).

## Documentos

| # | Documento | Alcance | Tamaño |
|---|---|---|---|
| 01 | [Raíz y herramientas](01-raiz-y-herramientas.md) | Raíz del repo, skills de agentes (`.opencode`, `.agents`, `.claude`, `.config`, `.superpowers`), `odd/`, `legal/`, `scripts/`, `reports/`, archivos locales | 250 líneas |
| 02 | [gymlab-app fuera de `src`](02-gymlab-app-fuera-de-src.md) | Configuración, `android/`, `ios/`, `release/`, `docs/`, `public/` (agrupado + anomalías), locales ignorados | 457 líneas |
| 03 | [`src`: datos y dominio](03-src-datos-dominio.md) | 265 archivos de `data`, `domain`, `lib`, `worker`, `config`, `store`, `app` (hallazgos H1–H20) | 464 líneas |
| 04 | [`src`: interfaz](04-src-ui.md) | 479 archivos de componentes, páginas, hooks, i18n (hallazgos U01–U26) | 884 líneas |
| 05 | [Tests](05-tests.md) | 478 archivos de `tests/` (unit y 115 e2e) + tests Android | 350 líneas |
| 06 | [Acoplamientos](06-acoplamientos.md) | Grafo de imports, datos, estado global, frontera web↔nativo, features; arquitectura objetivo y roadmap | 460 líneas |
| 07 | [Acoplamientos — evidencia](07-acoplamientos-evidencia.md) | Síntesis del repaso de solo lectura (2026-12-19): 07a datos, 07b plataforma, 07c capas y features | — |

## Errores reales (comprobados por el orquestador en el código)

| Hallazgo | Dónde | Efecto | Doc |
|---|---|---|---|
| Clave i18n inexistente `session.repsPesoCorporal` (la real es `workout.repsPesoCorporal_one/_other`), oculta con `as never` | `src/components/workout/SessionProgress.tsx:56`, `SessionSummaryView.tsx:101` | Se muestra la clave en crudo en vez de «N reps de peso corporal» | 04 · U01 |
| El GPS de cardio nunca se detiene: `watchPosition` no guarda su id, así que `clearWatch` no hace nada | `src/hooks/useCardioTracking.ts:176` | Batería y ubicación activas tras terminar el cardio; errores de GPS silenciados | 04 · U10 |
| Meta de pasos por defecto distinta en web y Android | `src/domain/stepsTracker.ts:9` (7 000) vs `WidgetRender.java:32` (10 000) | Sin meta guardada, el widget y la app muestran objetivos distintos | 06 · P2 |
| Página de pruebas publicada | `public/test-animations.html` (se copia a `dist/`) | Se sirve en `app.gymlab.dev` y viaja en el APK | 02 |

## Otros hallazgos de prioridad alta (según los auditores, sin re-verificar uno a uno)

- **Tests e2e**: `test_t2.py` y `test_f127_tour_logros.py` siguen leyendo `meta.unlockedAchievements` y fallarían tras F158; solo 1 de 115 e2e corre en CI; 7 «sondas» sin asserts (05).
- **Android**: `ExampleInstrumentedTest` de plantilla espera `com.getcapacitor.app` y fallaría (02, 05).
- **iOS** versionado pero incompleto (rutas Windows en `Package.swift`, 4 de 10 plugins, sin claves HealthKit) (02).
- **Versiones sin fuente única**: `package.json` `0.0.0`, Android `versionCode 1` (02).
- **Docs operativos obsoletos**: `MULTIPLATAFORMA.md`, `REQUISITOS-SO.md` (02).
- **Fechas locales inconsistentes** (corte de ISO UTC en `setStats.ts`) y conversión kg↔lb duplicada con constantes distintas (03 · H4, H5).
- **Esquema Dexie repartido en 8 listas manuales**: añadir una tabla no falla en compilación y puede quedar fuera de copias, fusión o reset (06 · D1).

## Fuera de lugar y duplicados (resumen)

- **Skills de agentes dentro del repo**: 936 archivos en `.opencode/skills` (incluye repos completos como `marketingskills`, sin referencias del proyecto), 23 skills **duplicadas con hash idéntico** en `gymlab-app/.agents/skills`, dos `skills-lock.json` que no coinciden, y `grill-me`/`grilling` exigidas por `AGENTS.md` pero sin versionar (01).
- **Copias y backups locales**: `.config/opencode/` (copia de la config global), `opencode.json.bak-pre-fix-20261013`, `.gentle-ai-default-agent.json`, `reports/`, `.claude/` sin ignorar (01).
- **Carpetas con el mismo propósito**: `odd/tasks` (raíz) vs `gymlab-app/odd/tasks`; `scripts/` vs `gymlab-app/scripts`; `legal/TERCEROS.md` en dos sitios con contenido distinto; `docs/superpowers` vs `odd/tasks` vs handoffs (01, 02).
- **`public/`**: 27 archivos duplicados exactos (~0,8 MB), 11 placeholders y 5 SVG de marca sin uso, catálogos `exercises-v8/v9.json` sin uso que se publican (02).
- **Interfaz**: 13 hojas/modales con estructura propia en vez de `ui/BottomSheet`; 201 claves i18n sin uso (04).

## Acoplamientos (resumen de 06)

1. Esquema de tablas sin registro único (D1).
2. Contrato web↔nativo (preferencias, snapshot del widget, deep link) duplicado en TS/Java/Manifest sin test cruzado (P2).
3. `AchievementsDataProvider` con 12 repositorios y 15 consultas en vivo; claims escritos desde un hook de UI (C1).
4. Acceso directo a Dexie fuera de repositorios en 10 módulos (D2/H12) y 12 archivos de UI que importan `data/` (U06).
5. Capas invertidas `lib→data/domain`, `i18n→data`, `AppLanguage` en `domain/onboarding` con 129 importadores (A1/A2).
6. Chequeos de plataforma (`Capacitor`) en 31 archivos, 5 de UI con `@capacitor/*` directo (P1).

## Decisiones que necesitan al owner antes de ejecutar nada

1. Qué skills de agentes quedan en el repo (las que el proyecto exige en `AGENTS.md`) y cuáles van a la config global.
2. iOS: reparar o marcar explícitamente como suspendido.
3. Suite e2e: definir un subconjunto «smoke» para CI y archivar sondas/obsoletos.
4. Orden del roadmap de desacoplamiento (06 §8): empezar por los contratos de bajo riesgo (registro de tablas, contrato web↔nativo, constantes de `meta`).
5. Unificación de carpetas (`odd/tasks`, `scripts`, `legal`) y política para binarios en `release/`.

## Límites

- Análisis estático (grep, hashes, parser de imports); no se ejecutaron builds ni e2e para esta auditoría. Los conteos (claves sin uso, casts, cobertura) pueden variar algo por usos dinámicos.
- Secretos (`.env`, keystore, `local.properties`) solo listados por nombre, tamaño y estado de git; no se leyó su contenido. Siguen correctamente ignorados.
- `node_modules` fuera de alcance.
