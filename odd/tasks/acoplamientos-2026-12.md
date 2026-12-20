# Acoplamientos del código — evidencia para optimizar (Fase 160.E) — solo lectura

Repaso de solo lectura del código de GymLab (web y Android) en busca de acoplamientos, con evidencia `path:línea`, cuantificación y propuesta concreta por hallazgo. Parte de `docs/auditoria-2026-12/06-acoplamientos.md` (2026-12-18) y lo profundiza sobre el árbol ya ordenado por la Fase 160 (`chore/saneamiento-proyecto`). Nada se cambia hasta que el owner elija qué atacar con la evidencia en mano.

## Specs

- **S1** (L1) — «ahora vamos en busqueda de acomplamientos en el codigo del proyecto, para optimizarlo».
- **S2** (L1) — «este repaso sera read only , cuando tengamos la evidencia ya podemos actuar sobre los posibles cambios».
- **S3** (L1) — «documenta todo».

## Tasks

- [x] T1 (S1, S2) — worker · `docs/auditoria-2026-12/07a-acoplamiento-datos.md` (esquema Dexie, listas de tablas, `meta`, backup/merge/reset/migraciones, acceso a Dexie fuera de repositorios)
- [x] T2 (S1, S2) — worker · `docs/auditoria-2026-12/07b-acoplamiento-plataforma.md` (frontera web↔nativo, Capacitor en UI, contrato widget/preferencias, Android)
- [x] T3 (S1, S2) — worker · `docs/auditoria-2026-12/07c-acoplamiento-capas-y-features.md` (grafo de imports, capas invertidas, módulos dios, providers/hooks anchos, features entrelazadas, coste en renders)
- [x] T4 (S1–S3) — inline · síntesis priorizada en `docs/auditoria-2026-12/07-acoplamientos-evidencia.md` (decisión del owner pendiente)

## Log

- **L1** (usuario, 2026-12-19): «ok, documenta todo, y ahora vamos en busqueda de acomplamientos en el codigo del proyecto, para optimizarlo, este repaso sera read only , cuando tengamos la evidencia ya podemos actuar sobre los posibles cambios»
- **L2** (contexto): base `docs/auditoria-2026-12/06-acoplamientos.md` (top 10: D1 esquema en 8 listas, P2 contrato web↔nativo, C1 `AchievementsDataProvider`, F1 cadena health→steps→achievements/widget, D5 backup/restore/legacy, D2 Dexie fuera de repos, A1/A2 capas invertidas y `AppLanguage`, P1 Capacitor en UI, D3/D4 claves `meta`/storage, A4 módulos dios). Rama `chore/saneamiento-proyecto` en `3bd4715f`; los tests cambiaron de ruta en la Fase 160 T5.
- **L3** (T1–T4, 2026-12-19): 07a datos (869 l., 759 citas), 07b plataforma (470 l., 484 citas), 07c capas y features (1.048 l., 539 citas), todas verificadas sin inválidas; síntesis en 07-acoplamientos-evidencia.md con 5 errores reales nuevos, 4 decisiones del owner (D-1 meta 7 000/10 000, D-2 idioma por defecto del widget, D-3 los 5 módulos de cuentas sin cablear, D-4 rama `merge` muerta) y plan en 3 olas. `audit:architecture` sale en rojo por `deadFiles: 5` (preexistente).
- **L4** (usuario, 2026-12-19): D-1 «7000 en las dos pero se cambia al modificar la meta en la app»; D-2 «Usar el idioma del producto (recomendada)»; D-3 «Conservarlos como pendientes (recomendada)»; inicio «Errores reales + Ola 1 (recomendada)». Implementación en `odd/tasks/fase-160-errores-y-ola1.md`.
