# Acoplamientos del código — síntesis de la evidencia (2026-12-19)

Repaso **de solo lectura** sobre `chore/saneamiento-proyecto` (`4d1cb6c1`). Tarea: [`odd/tasks/acoplamientos-2026-12.md`](../../odd/tasks/acoplamientos-2026-12.md). Profundiza [`06-acoplamientos.md`](06-acoplamientos.md) en tres documentos con evidencia `path:línea` verificada por script:

| Doc | Alcance | Tamaño | Citas verificadas |
|---|---|---|---|
| [07a — Datos](07a-acoplamiento-datos.md) | Esquema Dexie, listas de tablas, claves `meta`/storage, copia/merge/reset/migraciones, Dexie fuera de repositorios | 869 líneas | 759 (0 inválidas) |
| [07b — Plataforma](07b-acoplamiento-plataforma.md) | Frontera web↔nativo, Capacitor en la UI, contrato del widget, Android | 470 líneas | 484 (0 inválidas) |
| [07c — Capas y features](07c-acoplamiento-capas-y-features.md) | Grafo de imports, capas invertidas, módulos dios, contextos anchos, coste en renders y bundle | 1.048 líneas | 539 (0 inválidas) |

Estado del grafo (`npm run audit:architecture`): 743 archivos, 2.805 aristas, **0 ciclos de valor**, `ui→db = 0`, `ui→repos = 0`; **sale en rojo** por `deadFiles: 5` (los módulos de cuentas sin cablear, ver decisión D-3).

## 1. Lo que la evidencia dice, en una frase por tema

- **Datos (07a)**: el esquema vive en **9 listas manuales** (+6 agregados) que hoy coinciden, pero agregar una tabla no falla en compilación; `MERGED_TABLES` no está atado a sus handlers (una tabla sin handler se perdería en silencio al «Añadir copia»); `backup.ts` mezcla 7 responsabilidades y tiene una rama `merge` muerta; 10 módulos tocan Dexie fuera de los repositorios (69 referencias); 33 claves `meta` con 41 literales repetidos y 14 claves de storage con 8 duplicadas en el reset.
- **Plataforma (07b)**: el contrato web↔nativo (snapshot del widget, preferencias, deep link, métodos de plugins, defaults) está **duplicado en TS/Java/Kotlin/Manifest sin fuente única ni test cruzado**; Android reimplementa reglas de producto (kcal, km, %, cambio de día); 35 archivos consultan la plataforma directamente, 8 de ellos componentes/páginas.
- **Capas y features (07c)**: el contexto de logros (22 campos, 15 consultas en vivo, 13 consumidores) **re-renderiza a todos** ante cualquier escritura; `useSettings` no tiene provider (hasta 10 suscripciones por pantalla y una carrera en `update`); 25 suscripciones siempre montadas en `AppShell`; barrel global de repositorios con 64 importadores (36 KB en la carga inicial); `EntrenarPage` y `useActiveSession` son módulos dios; el chunk `useThemeColors` arrastra recharts (349 KB).

## 2. Errores reales que aparecieron (no son «solo» acoplamiento)

Se suman a los 4 de la auditoría (frente 160.A). Origen: lectura de código; cada uno necesita su test RED antes de arreglarlo.

| Error | Evidencia | Doc |
|---|---|---|
| `saveWorkoutSession` crea el entreno e inserta series **fuera de una transacción**: un fallo a mitad deja un entreno sin series | `07a` D6 | 07a |
| La reconstrucción de PRs (migración v17, copia, merge) usa otro criterio de «serie de trabajo» y otro tope de reps que la detección en vivo: los PRs pueden divergir | `rebuildPrsAndVolumes.ts:21` | 07a D7 |
| `useSettings().update` hace leer-modificar-escribir con el valor del render: dos cambios seguidos pueden pisarse | `src/hooks/useSettings.ts:13-33` | 07c H3 |
| La foto restaurada se guarda con fecha UTC (`toISOString().slice(0,10)`) y no local | `usePhotoRestore.ts:27` | 07b |
| Posible duplicación de los suplementos seed al «Añadir copia» entre dos dispositivos (a confirmar con test) | `07a` N-hallazgos | 07a |

## 3. Decisiones del owner antes de tocar nada

- **D-1 Meta de pasos por defecto**: 7 000 en la web (`domain/stepsTracker.ts:9`, `stepRepo.ts:84-87`, `widgetBridge.ts:38`) vs 10 000 en Android (`WidgetRender.java:32`). ¿Cuál es la correcta? Se aplicaría solo a instalaciones nuevas o sin meta guardada (regla de defaults de `AGENTS.md`).
- **D-2 Idioma por defecto del widget en vivo**: Android arranca en `"es"` hasta que la app le pasa el idioma; el producto arranca en inglés (`LiveSteps.kt:27-38`).
- **D-3 Los 5 módulos de cuentas sin cablear** (`accountSession`, `legacyWindowClock`, `sessionClock`, `legacyWindow`, `sessionValidity`): son preparación de F148/F149. ¿Se conservan aceptándolos en el baseline del audit, o se archivan hasta que se cableen?
- **D-4 Rama `importBackup({ mode: 'merge' })`**: muerta en producción y con semántica distinta del motor de identidad. ¿Se retira?

## 4. Plan propuesto en tres olas (cada ítem = 1–3 commits chicos con tests)

### Ola 1 — Contratos y fuentes únicas (riesgo bajo, desbloquea lo demás)
1. **Registro único de tablas** (`Record<TableName, TablePolicy>`) con test de paridad contra las 9 listas, y `MergeHandlers` tipados para que una tabla sin handler no compile (07a D1).
2. **`MetaKey` y `STORAGE_KEYS` tipadas**, reset derivado de los dueños, sin literales sueltos (07a D3/D4).
3. **Contrato web↔nativo** en `contracts/native/*.json` leído por tests de Vitest y JVM: nombres de plugins, campos del snapshot, claves de preferencias y defaults (07b H2), resolviendo D-1 y D-2.
4. **Capas limpias**: `AppLanguage`/`TimeFormat` a un módulo de contratos, `lib` sin `data`/`domain`, `i18n` sin seeds y **guardrail ampliado** en `audit:architecture` (07c H6/H7).
5. **Predicado único de serie de trabajo** para PRs + test de paridad (07a D7).

### Ola 2 — Servicios y fronteras (riesgo medio)
6. **Adaptador de plataforma `platform/`** y fuera `@capacitor/*` de componentes y páginas (07b H1).
7. **Fachadas de repositorios por feature** en lugar del barrel global (07c H5).
8. **`SettingsProvider` + `useSetting`** que cierra la carrera de `update` (07c H3).
9. **`WorkoutSessionRepository` atómico** (07a D6) y **`data/maintenance/`** para copia/restauración/reset con un puerto de mantenimiento (07a D5/D10).
10. **`stepsService`** como única vía para los pasos diarios (07c H2).

### Ola 3 — Rendimiento y estructura (riesgo medio-alto)
11. **Partir el contexto de logros** por familias y sacar el escritor de claims de la UI (07c H1): el mayor ahorro de renders.
12. **Catálogo compartido** y fuera las lecturas completas duplicadas (07c H4).
13. **Dividir `EntrenarPage` y `useActiveSession`** (07c H8/H9).
14. **Presupuesto de bundle**: separar recharts de `useThemeColors` y partir los textos EN (07c H11).

## 5. Qué no conviene tocar

Resumen de las secciones «qué NO conviene tocar» de 07a–07c: Dexie como motor y las migraciones ya publicadas (se cambian solo con versión nueva), la separación actual `domain` puro (0 dependencias externas), las consultas en vivo de pantallas que solo leen lo suyo, y los plugins nativos que ya tienen test de nombre exacto. Las razones y la evidencia están en cada documento.
