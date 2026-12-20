# 07a — Acoplamiento de datos: esquema Dexie, listas de tablas, `meta`, backup/merge/reset/migraciones (T1)

- **Fecha:** 2026-12-19
- **Tarea:** T1 · `odd/tasks/acoplamientos-2026-12.md` (rama `chore/saneamiento-proyecto`, HEAD `4d1cb6c1`)
- **Specs cubiertas:** **S1** (búsqueda de acoplamientos para optimizar) y **S2** (repaso read-only; este documento es el único cambio).
- **Alcance:** `gymlab-app/src/data/**` (98 archivos), el conocimiento de datos que vive fuera de `data/` (`gymlab-app/src/domain/{identityMerge,syncableTables,perDayTables,accountCohort,metaKeys,storageKeys,dates,catalogRefs}.ts`), los consumidores de `meta`/`localStorage` y repositorios en `app/`, `hooks/`, `store/`, `lib/`, `components/`, `pages/`, los tests que fijan listas y claves, y el guardrail `gymlab-app/scripts/architecture-audit.mjs` + `architecture-baseline.json`.
- **Fuera de alcance:** frontera web↔nativo (T2 → `07b-acoplamiento-plataforma.md`), grafo de imports/capas/features (T3 → `07c`). No se ejecutó build, tests, ni comandos que cambien estado; `node scripts/architecture-audit.mjs` se ejecutó **solo** para leer métricas (no escribe). Sin archivos temporales en el repo.
- **Referencias:** `docs/auditoria-2026-12/06-acoplamientos.md` §2 (D1–D5), `docs/auditoria-2026-12/03-src-datos-dominio.md` (H12, H16–H18), `docs/arquitectura.md`, `docs/datos.md`, `AGENTS.md` §2/§4.
- **Método:** parser estático con `@babel/parser` (el `typescript` 7.0.2 instalado es el compilador nativo sin API JS) ejecutado desde el directorio temporal del SO, sobre 743 archivos TS/TSX de `src`: extracción de arrays de tablas/claves, AST de llamadas a `meta`/`db`/`Dexie`, literales de tablas y claves, y lectura íntegra de los orquestadores de datos y de los tests de partición.

**Cifras del árbol actual (HEAD `4d1cb6c1`):** 743 archivos TS/TSX (28.805 aristas internas; `node scripts/architecture-audit.mjs`: `files=743 lines=78819 edges=2805 (value=2228, type=577)`, `cycles=0`, `ui->db=0`, `ui->repos=0`, `dead=5`); **30 tablas** en `GymLabDB`; **24 versiones** Dexie (máx. v24) con **359 declaraciones de tabla** en `stores()`; **10 módulos runtime** fuera de `data/repositories` importan `db`/`Dexie` (**69 referencias `db.*`**, **19 `db.transaction`** en 10 archivos); **33 claves `meta`** clasificadas y **41 literales** de esas claves en 19 archivos fuera de `metaKeys.ts`; **14 claves de storage** (8 literales duplicados en `factoryReset.ts`); **26 repositorios** expuestos por la fachada.

---

## 0. Resumen ejecutivo — top 10

| # | Hallazgo | Sev. | Evidencia ancla |
|---|---|---|---|
| 1 | **El esquema sigue repartido en 9 listas manuales + 6 agregados** sin enlace de compilación: `GymLabDB` es una aserción (`as GymLabDB`), `stores()` son strings, y hay `EXPECTED_TABLES` duplicado en 2 tests (30 literales cada uno). Hoy la matriz está consistente; el riesgo es deriva silenciosa. | **alta** | `gymlab-app/src/data/repositories/dexie/schema.ts:39-70,77` · `gymlab-app/src/data/backup.ts:37-68` · `gymlab-app/src/domain/identityMerge.ts:47-83` · `gymlab-app/tests/unit/data/copias/backup.test.ts:99-130,165-168` |
| 2 | **`MERGED_TABLES` no obliga a tener handler en `planIdentityMerge`**: la lista (22) y el pipeline (16 llamadas + 6 en bucle) son independientes y ningún test verifica cobertura de handlers. Una tabla añadida a `MERGED_TABLES` sin handler pasa todas las suites y se pierde en «Añadir» sin blocker. | **alta** | `gymlab-app/src/domain/identityMerge.ts:47-70,463-531` · `gymlab-app/tests/unit/data/cuenta/identityMergeApply.test.ts:164-171` · `gymlab-app/tests/unit/domain/cuenta/identityMerge.test.ts:49-52` |
| 3 | **Backup/restore/migración/legacy mezclan 7 responsabilidades y dos motores de merge.** `backup.ts` (364 L, 18 imports) hace export, entrega Capacitor, consentimiento, merge por día, claims, backfill de catálogo, PRs y notas; la rama `importBackup(..., {mode:'merge'})` está **muerta en producción** (solo tests) y tiene semántica distinta de `identityMerge`. | **alta** | `gymlab-app/src/data/backup.ts:5-22,37-68,266-364` · `gymlab-app/src/data/restoreBackup.ts:33-49,58-63` · `gymlab-app/src/data/identityMergeApply.ts:33-80` |
| 4 | **10 módulos runtime fuera de `data/repositories` tocan `db`/`Dexie` (69 refs)**, y `saveWorkoutSession` crea el workout y luego inserta las series **fuera de transacción** (`nextId` + `bulkAdd`): un fallo a mitad deja entreno vacío y PRs huérfanos; `app/seeding.tsx` importa `db` y el guardrail `ui->db` no mira `app/`. | **media** | `gymlab-app/src/data/workoutSession.ts:68,111-117,120-124` · `gymlab-app/src/app/seeding.tsx:6,21,24` · `gymlab-app/scripts/architecture-audit.mjs:168` |
| 5 | **Predicado de serie de trabajo duplicado**: `rebuildPrsAndVolumes.ts:21` reimplementa `isWorkingSet` (y `REP_CAP=12` vs `MAX_E1RM_REPS`). Lo usan migración v17, import de backup y merge de identidad; si cambia `domain/setFilters.ts:15-16`, los PRs reconstruidos divergen de los detectados en vivo. | **media** | `gymlab-app/src/data/migrations/rebuildPrsAndVolumes.ts:8,21,29` · `gymlab-app/src/domain/setFilters.ts:15-16` · `gymlab-app/src/domain/prs.ts:37,94-95` |
| 6 | **33 claves `meta` con 41 literales duplicados en 19 archivos**; `MetaRepository`/hooks genéricos aceptan `key: string` (sin unión tipada) y `metaKeys.ts` no exporta constantes pese a que `AGENTS.md:55` pide «literales siempre desde `metaKeys.ts`». Hay claves **escritas y nunca leídas** (`theme`, `palette`, `migrationV23Dropped/Unresolved`) y **leídas y nunca escritas** (`strideLengthCm`). | **media** | `gymlab-app/src/domain/metaKeys.ts:7-64` · `gymlab-app/src/data/repositories/types.ts:136-142` · `gymlab-app/src/hooks/useTheme.ts:47,55` · `gymlab-app/src/data/repositories/dexie/stepRepo.ts:13,94` |
| 7 | **14 claves de storage con 8 literales duplicados en `factoryReset.ts`**; el test fija la lista duplicada, no los dueños: renombrar la clave en su store deja el reset incompleto **sin fallar ningún test**. | **media** | `gymlab-app/src/data/factoryReset.ts:19-31` · `gymlab-app/src/store/goalStore.ts:27` · `gymlab-app/tests/unit/data/ajustes/factoryReset.test.ts:204-229` |
| 8 | **Contratos de repositorio sanos en `types.ts` (0 imports Dexie) pero incompletos**: `StepRepository` vive en el archivo Dexie e importa `type Table`; `accountCohortRepo` (19 tablas) y `foodRepo` no tienen interfaz; ninguna interfaz ofrece transacción/bulk → los orquestadores tocan `db`; 19 líneas con casts en `data/`. | **media** | `gymlab-app/src/data/repositories/dexie/stepRepo.ts:3,15` · `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:16-23,52` · `gymlab-app/src/data/repositories/types.ts:92-106` |
| 9 | **Normalización de fecha local duplicada** en migración v2, notificaciones (dominio y hook) y nombre de backup; y `usePhotoRestore` guarda la foto con fecha **UTC** (ya reportado en `07b` H8). Cambiar `toLocalDateStr` no rompe estas copias. | **media-baja** | `gymlab-app/src/data/repositories/dexie/migrations.ts:58` · `gymlab-app/src/hooks/useNotifications.ts:166` · `gymlab-app/src/domain/notifications.ts:66` · `gymlab-app/src/hooks/usePhotoRestore.ts:27` |
| 10 | **Política «seed vs usuario» no codificada por tabla**: `supplements` se siembra en la DB (8 filas con uid aleatorio por instalación) y el merge de identidad lo une solo por uid → «Añadir» en un segundo dispositivo duplica los 8 suplementos; en cambio `workoutTemplates` filtra `isBuiltIn` y las rutinas filtran ids seed. | **media** | `gymlab-app/src/data/repositories/dexie/supplementRepo.ts:7-15` · `gymlab-app/src/domain/identityMerge.ts:246-287,515-522` · `gymlab-app/src/domain/supplements.ts:6-15` |

---

## 1. Re-verificación de 06 §2 sobre el árbol actual

### 1.1 D1 — Dónde vive el conocimiento del esquema

| Lista / conocimiento | Archivo:línea | Tamaño | Quién lo consume |
|---|---|---|---|
| Tipo `GymLabDB` (tablas e índices tipados) | `gymlab-app/src/data/repositories/dexie/schema.ts:39-70` | 30 tablas | `createDb` hace `as GymLabDB` (`schema.ts:77`), repos, `syncHooks.ts:33`, `migrations.ts:18` |
| Declaraciones `db.version(n).stores()` | `gymlab-app/src/data/repositories/dexie/migrations.ts:20-578` | 24 versiones, **359 declaraciones** (v1–v15 repiten el esquema completo; desde v16 solo deltas) | `applyMigrations(db)` (`gymlab-app/src/data/repositories/dexie/db.ts:12`) |
| `SYNC_TABLES` (= `ORIGINAL_SYNC_TABLES`, congelado) | `gymlab-app/src/data/repositories/dexie/schema.ts:74` ← `gymlab-app/src/domain/syncableTables.ts:8-16` | 7 | `backfillUidV7.ts:10`; upgrade v18 (`migrations.ts:483`) |
| `NEW_SYNCABLE_TABLES` | `gymlab-app/src/domain/syncableTables.ts:19-30` | 10 | upgrade v23 (`migrations.ts:565`) |
| `SYNCABLE_TABLES` | `gymlab-app/src/domain/syncableTables.ts:33-37` | 18 (7+10+1) | hooks de sync (`syncHooks.ts:34`), `canAddBackup` (`restoreBackup.ts:26`) |
| `ALL_TABLES` (backup) | `gymlab-app/src/data/backup.ts:37-68` | 30 | `exportBackup` (`:75-80`), `importBackup` (`:272,281`) |
| `MERGED_TABLES` / `EXCLUDED_TABLES` | `gymlab-app/src/domain/identityMerge.ts:47-70` / `:74-83` | 22 / 8 | `restoreBackup.addBackup` (`restoreBackup.ts:36`), `identityMergeApply.ts:25,38`, tests de partición |
| `CUSTOM_ID_TABLES` | `gymlab-app/src/domain/identityMerge.ts:88` | 3 | asignación de ids libres (`identityMerge.ts:131-141`) |
| `PER_DAY_TABLES` / `PER_DAY_DEDUPE_ON_MIGRATION` | `gymlab-app/src/domain/perDayTables.ts:5` / `:8` | 4 / 3 | `backup.ts:288`, `identityMerge.ts:86`, upgrade v23 (`migrations.ts:540`) |
| `USER_DATA_TABLES` / `USER_META_KEYS` | `gymlab-app/src/domain/accountCohort.ts:16-31` / `:35-41` | 14 / 5 | `accountCohortRepo.ts:16-26,35` |
| `SYNCED_META_KEYS` / `DEVICE_META_KEYS` / `CARRIED_DEVICE_META_KEYS` | `gymlab-app/src/domain/metaKeys.ts:7-18,21-49,55-64` | 10 / 23 / 8 | `identityMerge.ts:87`, `deviceMetaCarry.ts:11`, test `metaKeys.test.ts:34-38` |
| Transacción del reseeder (lista literal de 8) | `gymlab-app/src/data/seed/reseeder.ts:49-59` | 8 | `ensureSeeded` (`:48-92`) |
| `EXPECTED_TABLES` (oráculos de test, literales) | `gymlab-app/tests/unit/data/copias/backup.test.ts:99-130` · `gymlab-app/tests/unit/data/ajustes/factoryReset.test.ts:53-84` | 30 + 30 | `backup.test.ts:165-168`, `factoryReset.test.ts:204-211` |
| Tablas nombradas a mano en orquestadores | `gymlab-app/src/data/identityMergeApply.ts:40,73-76` · `gymlab-app/src/data/sessionNoteMigration.ts:8-21` · `gymlab-app/src/data/migrations/backfillCatalogRefs.ts:25-28` · `gymlab-app/src/data/repositories/dexie/migrations.ts:548,561` · `gymlab-app/src/data/deviceMetaCarry.ts:26-30` · `gymlab-app/src/data/backup.ts:282,312,333` | — | varios |

### 1.2 Matriz tabla × lista (30 tablas)

Leyenda: ✓ presente · · ausente. `dedupe v23` = `PER_DAY_DEDUPE_ON_MIGRATION`; `última stores()` = última versión de `migrations.ts` que declara la tabla (índice único por día en v24 para peso/medidas/pliegues).

| Tabla | `GymLabDB` | `ALL_TABLES` | `MERGED` | `EXCLUDED` | `SYNCABLE` | `PER_DAY` | dedupe v23 | `USER_DATA` | reseeder | última `stores()` | repo |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|---|---|
| `exercises` | ✓ | ✓ | · | ✓ | · | · | · | · | ✓ | v15 (L402) | exerciseRepo |
| `routines` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | ✓ | v18 (L474) | routineRepo |
| `routineDays` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | ✓ | v18 (L475) | routineRepo |
| `routineItems` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | ✓ | v18 (L476) | routineRepo |
| `workouts` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v18 (L472) | workoutRepo |
| `workoutSets` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | · | v18 (L473) | workoutSetRepo |
| `papers` | ✓ | ✓ | · | ✓ | · | · | · | · | ✓ | v15 (L408) | paperRepo |
| `guides` | ✓ | ✓ | · | ✓ | · | · | · | · | ✓ | v15 (L409) | guideRepo |
| `profile` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | ✓ | v18 (L478) | profileRepo |
| `activeProgram` | ✓ | ✓ | ✓ | · | · | · | · | · | · | v15 (L411) | activeProgramRepo |
| `prs` | ✓ | ✓ | · | ✓ | · | · | · | · | · | v17 (L447) | prRepo |
| `exerciseAlias` | ✓ | ✓ | · | ✓ | · | · | · | · | · | v17 (L448) | — |
| `meta` | ✓ | ✓ | ✓ | · | · | · | · | · | ✓ | v15 (L413) | metaRepo / accountCohortRepo |
| `socialProfiles` | ✓ | ✓ | · | ✓ | · | · | · | · | · | v15 (L414) | socialRepo |
| `posts` | ✓ | ✓ | · | ✓ | · | · | · | ✓ | · | v15 (L415) | socialRepo |
| `postMedia` | ✓ | ✓ | · | ✓ | · | · | · | · | · | v15 (L416) | socialRepo |
| `bodyWeight` | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | · | v24 (L576) | bodyWeightRepo |
| `dailySteps` | ✓ | ✓ | ✓ | · | ✓ | ✓ | · | ✓ | · | v23 (L525) | stepRepo |
| `exerciseNotes` | ✓ | ✓ | ✓ | · | · | · | · | ✓ | · | v15 (L419) | exerciseNoteRepo |
| `bodyMeasurements` | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | · | v24 (L577) | bodyMeasurementRepo |
| `skinfolds` | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | · | v24 (L578) | skinfoldRepo |
| `sessionJournals` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L528) | sessionJournalRepo |
| `benchmarkResults` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L529) | benchmarkRepo |
| `foods` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L530) | foodRepo |
| `mealEntries` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L531) | mealRepo |
| `supplements` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | · | v23 (L532) | supplementRepo |
| `progressPhotos` | ✓ | ✓ | ✓ | · | · | · | · | ✓ | · | v15 (L427) | progressPhotoRepo |
| `workoutTemplates` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L533) | workoutTemplateRepo |
| `periodizationPlans` | ✓ | ✓ | ✓ | · | ✓ | · | · | ✓ | · | v23 (L534) | periodizationRepo |
| `achievementClaims` | ✓ | ✓ | ✓ | · | ✓ | · | · | · | · | v22 (L516) | achievementClaimRepo |

**Particiones comprobadas hoy (0 huecos):** `GymLabDB` = `ALL_TABLES` (30); `MERGED ∪ EXCLUDED = ALL_TABLES` sin solape; `SYNCABLE ⊂ MERGED` (faltan a propósito `activeProgram`, `exerciseNotes`, `progressPhotos`, `meta`); `PER_DAY ⊂ USER_DATA ⊂ ALL_TABLES`; toda tabla referenciada por `migrations.ts` (`tx.table('…')`) existe en el esquema; `SYNC_TABLES (7) ⊂ SYNCABLE (18)`.

**Inconsistencias y huecos que la matriz deja ver (no rompen hoy, pero son el acoplamiento):**

1. **`MERGED_TABLES` no está atado a los handlers de `planIdentityMerge`.** La lista tiene 22 entradas (`identityMerge.ts:47-70`); el pipeline es una secuencia escrita a mano de 16 llamadas + un bucle de 6 tablas (`identityMerge.ts:476-531`). El test de partición solo verifica `MERGED ∪ EXCLUDED = ALL_TABLES` (`identityMergeApply.test.ts:164-171`) y `SYNCABLE ⊆ MERGED` (`identityMerge.test.ts:49-52`); **ninguno** verifica que cada tabla de `MERGED_TABLES` tenga handler. Añadir una tabla a `MERGED_TABLES` sin handler deja todas las suites en verde y la tabla se pierde en silencio en «Añadir» (ver §2 D1(c)).
2. **`USER_DATA_TABLES` no es toda la definición de «dato del usuario».** Incluye `posts` (stub social sin uso, `EXCLUDED` del merge, `docs/datos.md:124,127`) y omite `routines`, `activeProgram`, `supplements`, `profile`, que `accountCohortRepo.ts:18-22` suma a mano; además `USER_META_KEYS` tiene 5 claves (`accountCohort.ts:35-41`) mientras `SYNCED_META_KEYS` tiene 10 (`metaKeys.ts:7-18`): `profileName`, `heightCm`, `bodySex`, `birthDate`, `exerciseFavorites`, `routineFavorites` son datos de usuario sincronizables que la cohorte **no** cuenta. Un legado que solo tenga `profileName`/`heightCm` y sin `onboardingDone` se clasifica `new`, y `decideOnce` lo persiste en `meta.accountCohort` (`accountCohortRepo.ts:61-70`, `accountCohort.ts:44`).
3. **«Una fila por día» vive en 3 sitios**: `PER_DAY_TABLES`, `PER_DAY_DEDUPE_ON_MIGRATION` (es «per-day excepto `dailySteps`», regla implícita) y la declaración `&localDate` en las `stores()` de la migración (v13 para `dailySteps`, v24 para las otras 3, `migrations.ts:576-578`). El test fija solo los 4+3 literales (`perDayTables.test.ts:41-44`).
4. **`GymLabDB` es una aserción, no se deriva del esquema real**: `createDb` hace `new Dexie(name) as GymLabDB` (`schema.ts:77`) y las `stores()` son strings que TypeScript no valida contra el tipo. Un índice mal escrito en `migrations.ts` o una tabla en `GymLabDB` sin `stores()` compila; lo detectan solo tests de runtime (`identityMergeApply.test.ts:169-170` abre DB real y compara `real.tables` con `ALL_TABLES`; `backup.test.ts` y `factoryReset.test.ts` usan listas `EXPECTED_TABLES` mockeadas/duplicadas).
5. **`migrations.ts` repite el esquema completo en v1–v15**: 359 declaraciones de tabla; las versiones 19–21 son solo `upgrade` sin `stores()` (`migrations.ts:498-511`), así que quien lee el esquema ve deltas parciales a partir de v16.
6. **El reseeder conoce 8 tablas por su cuenta** (`reseeder.ts:48-59,65-79`): una tabla sembrada nueva que no se agregue ahí no se re-siembra al subir `SEED_VERSION` (`schema.ts:80`) y queda obsoleta; ningún test fija el conjunto de tablas del reseeder (solo preservación de custom: `reseeder.test.ts:37-38`, `reseederCustomRoutine.test.ts:63-80`).
7. **Política seed vs usuario no codificada**: `supplements` se siembra en la DB (8 filas, `supplementRepo.ts:7-15` · `domain/supplements.ts:6-15`) y se fusiona por uid sin filtro (`identityMerge.ts:515-517`), mientras `workoutTemplates` filtra `isBuiltIn` (`identityMerge.ts:521`) y las rutinas filtran ids seed (`identityMerge.ts:466-487`). Ver escenario en §2 D1(c).
8. **Deriva documental**: `docs/datos.md:127` dice «El sync de F150 cubre las tablas de usuario + `meta`», pero `SYNCABLE_TABLES` no incluye `meta` (viaja por clave con `SYNCED_META_KEYS` en `identityMerge.ts:418-427`). Verificar si F150 tratará `meta` aparte o si el doc está desactualizado.
9. **Oráculos de test duplicados**: `EXPECTED_TABLES` está copiado en dos tests (`backup.test.ts:99-130`, `factoryReset.test.ts:53-84`) y hay listas literales en `v23.migration.test.ts:66-77` (10), `perDayTables.test.ts:42-43`, `accountCohort.test.ts:70` y `metaKeys.test.ts:46,56,64`. Un cambio de lista toca decenas de literales repartidos.

### 1.3 D2 — Acceso directo a `db`/`Dexie` fuera de `data/repositories/` (H12 re-verificado)

**14 archivos** importan `db`/`Dexie`/`schema` fuera de `gymlab-app/src/data/repositories/`: **10 de runtime** y **4 solo tipos**. Suma **69 referencias `db.*`** y **19 llamadas `db.transaction`** en 10 archivos.

| Archivo | Import (línea) | Refs `db.*` | Transacciones | Qué toca |
|---|---|---:|---|---|
| `gymlab-app/src/app/seeding.tsx` | `db, SEED_VERSION` @`:6` | 1 (`db.verno` @`:21`) | no | pasa `db` a `carryDeviceMeta` @`:24`; `metaRepo.get('seedVersion')` @`:28` |
| `gymlab-app/src/data/backup.ts` | `db` @`:8` | 20 | **2**: `r`/`ALL_TABLES` @`:75`; `rw`/`ALL_TABLES` @`:272` | `db.table(...)` ×11 (`:77,231,290,291,295,346-349,353,355`), `db.verno` (`:83,155-156`), `db.achievementClaims` (`:315-316,332`), `db.meta.delete` (`:333`) |
| `gymlab-app/src/data/factoryReset.ts` | `db` @`:4` | 3 | **1** vía deps: `db.transaction('rw', db.tables)` @`:77` | `db.tables` @`:77-78` (dinámico, las 30) |
| `gymlab-app/src/data/importWorkouts.ts` | `db` @`:5` | 4 | **1**: `rw [workouts, workoutSets, prs]` @`:26` | orquesta repos dentro de la tx (`:71-115`) |
| `gymlab-app/src/data/restoreBackup.ts` | `db` @`:8` | 0 | no (pasa `db` a `applyIdentityMerge` @`:40`) | `addBackup` (`:33-49`) |
| `gymlab-app/src/data/seed/reseeder.ts` | `db, SEED_VERSION` @`:3` | 34 | **1**: `rw` sobre 8 tablas @`:48-60` | lecturas fuera de tx (`:15-28,32,42`); clears + bulkAdd dentro (`:62-90`) |
| `gymlab-app/src/data/workoutDeletion.ts` | `db` @`:4` | 5 | **1**: `rw [workouts, workoutSets, sessionJournals, prs]` @`:25` | cascada (`:43-54`) |
| `gymlab-app/src/data/workoutSession.ts` | `db` @`:8` (+ `nextId` de `dexie/base` @`:9`) | 2 | **ninguna** | `nextId(db.workoutSets)` @`:111`; `db.workoutSets.bulkAdd(rows)` @`:117` |
| `gymlab-app/src/data/deviceMetaCarry.ts` | `Dexie` @`:9` | 0 | tx propia de `source`/`target` no usada | `new Dexie(ANON_DB_NAME)` @`:23`; `source.table('meta')` @`:27`; `target.table('meta')` @`:30` |
| `gymlab-app/src/data/migrationSnapshot.ts` | `Dexie, type Table` @`:6` | 0 | **4**: `:208,283,287,356` | `new Dexie(...)` @`:134,267,352`; abre la app y la copia en modo dinámico; `src.tables` @`:284,357` |
| `gymlab-app/src/data/identityMergeApply.ts` | `type Dexie` @`:5` | — | **2**: `:27,40` | solo tipos; recibe la instancia |
| `gymlab-app/src/data/migrations/backfillCatalogRefs.ts` | `type Table` @`:5` | — | no | solo tipos (recibe `Table`) |
| `gymlab-app/src/data/migrations/backfillUidV7.ts` | `type Transaction` @`:5` | — | no | importa `SYNC_TABLES`/`uid` de repositorios (`:6-7`) |
| `gymlab-app/src/data/sessionNoteMigration.ts` | `type Transaction` @`:4` | — | no | recibe `tx` |

Notas:
- **La UI sí cumple:** `ui->db=0` y `ui->repos=0` (`gymlab-app/scripts/architecture-audit.mjs:168-171`). Pero esa métrica solo mira `hooks`, `pages`, `components`: **`app/seeding.tsx:6` no aparece** en `uiDbFiles`.
- **Tipos solo:** 4 archivos, aceptable (reciben `Dexie`/`Transaction`/`Table`, no importan el singleton `db`).
- **`migrationSnapshot.ts` abre la app sin importar el singleton** a propósito (`:1-5`) y usa `source.tables` dinámico (`:284,357`) en vez de `ALL_TABLES`; `factoryReset.ts:33-34,77-78` hace lo mismo con `db.tables`. Ambos son buenos: no se desactualizan al añadir una tabla.
- **`restoreBackup.ts:40`** pasa el singleton `db` a `applyIdentityMerge`, así que el motor de identidad queda atado a Dexie.

#### 1.3.1 Las 19 transacciones de `src` (todas las declara el propio código)

| Archivo:línea | Modo | Tablas | Nota |
|---|---|---|---|
| `gymlab-app/src/data/backup.ts:75` | `r` | 30 (`ALL_TABLES`) | export consistente en un solo instante |
| `gymlab-app/src/data/backup.ts:272` | `rw` | 30 (`ALL_TABLES`) | restauración atómica; anida `claimIfAbsent` (`achievementClaimRepo.ts:24`) |
| `gymlab-app/src/data/factoryReset.ts:77` | `rw` | `db.tables` (30, dinámico) | wipe de todas las tablas reales |
| `gymlab-app/src/data/identityMergeApply.ts:27` | `r` | `MERGED_TABLES` existentes (22) | lee fuente |
| `gymlab-app/src/data/identityMergeApply.ts:40` | `rw` | 22 + `prs` | escribe plan y reconstruye PRs (`:73-76`) |
| `gymlab-app/src/data/importWorkouts.ts:26` | `rw` | `workouts`, `workoutSets`, `prs` | import CSV atómico |
| `gymlab-app/src/data/migrationSnapshot.ts:208` | `rw` | `restoreCopies`, `restoreCopyTables` (DB copia) | copia previa a sobrescribir |
| `gymlab-app/src/data/migrationSnapshot.ts:283` | `r` | `src.tables` (30, dinámico) | snapshot pre-migración |
| `gymlab-app/src/data/migrationSnapshot.ts:287` | `rw` | `snapshots`, `snapshotTables` (DB copia) | |
| `gymlab-app/src/data/migrationSnapshot.ts:356` | `r` | `source.tables` (DB instalada) | export sin migrar |
| `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:53` | `r` | `USER_DATA_TABLES` (14) + `routines`, `activeProgram`, `supplements`, `profile`, `meta` (19) | snapshot de cohorte |
| `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:61` | `rw` | las mismas 19 | `decideOnce` |
| `gymlab-app/src/data/repositories/dexie/achievementClaimRepo.ts:24` | `rw` | `achievementClaims` | inserción idempotente |
| `gymlab-app/src/data/repositories/dexie/routineRepo.ts:84,104,124` | `rw` | `routines`, `routineDays`, `routineItems` | crear/actualizar/borrar rutina |
| `gymlab-app/src/data/repositories/dexie/routineRepo.ts:132` | `rw` | `routineItems` | reordenar |
| `gymlab-app/src/data/seed/reseeder.ts:48` | `rw` | 8 tablas sembrables | clears + bulkAdd |
| `gymlab-app/src/data/workoutDeletion.ts:25` | `rw` | `workouts`, `workoutSets`, `sessionJournals`, `prs` | cascada atómica |

**Transacciones que cruzan features:** `importWorkouts` (entrenos + series + PRs), `workoutDeletion` (4 tablas), `accountCohortRepo` (19 tablas, lectura y `rw`), `reseeder` (8), `backup` (30), `identityMergeApply` (23), `factoryReset` (30). **Asimetría:** las dos primeras son atómicas y `saveWorkoutSession` **no** (§2 D2/D6).

### 1.4 D3 — Claves `meta`: clasificación central, 33 literales duplicados, API sin tipo

- **Registro:** `metaKeys.ts` clasifica 33 claves: `SYNCED_META_KEYS` 10 (`:7-18`), `DEVICE_META_KEYS` 23 (`:21-49`), `CARRIED_DEVICE_META_KEYS` 8 (`:55-64`). `isSyncedMetaKey` (`:68`) es el único predicado.
- **API sin tipo:** `MetaRepository` usa `key: string` en los 4 métodos (`gymlab-app/src/data/repositories/types.ts:136-142`); los hooks genéricos también (`useMetaValue.ts:6-7`, `useMetaActions.ts:6-8`, `useMetaIdFavorites.ts:6-15`). Ningún `MetaKey` existe en `metaKeys.ts`. `AGENTS.md:55` pide «literales de claves `meta` siempre desde `src/domain/metaKeys.ts`», pero `metaKeys.ts` exporta **arrays**, no constantes: cada dueño redeclara el literal.
- **Acceso:** 50 llamadas `metaRepo.*` en 18 archivos (29 `getJson`, 18 `setJson`, 2 `set`, 1 `get`), **9 llamadas `db.meta.*` crudas** fuera de `metaRepo.ts` en 3 archivos (`accountCohortRepo.ts:35,56,62,69`; `reseeder.ts:32,42,89,90`; `backup.ts:333`), **4 `tx.table('meta')`** (`backup.ts:276`, `deviceMetaCarry.ts:27`, `migrations.ts:548,561`) y 4 llamadas al puerto inyectado `deps.meta` (`achievementClaimsBootstrap.ts:85,88,92,93`).
- **Duplicación de literales:** las 33 claves tienen literal fuera de `metaKeys.ts` (**41 ocurrencias en 19 archivos**; 6 claves con 2–3 lugares fuera del registro: `stepsGoal`, `strideLengthCm`, `avatarUri`, `onboardingAnswers`, `onboardingDone`, `seedVersion`).

Tabla completa (clave · clasificación · lugares fuera de `metaKeys.ts` · estado):

| Clave | Clase | Dónde se declara/usa (fuera de `metaKeys.ts`) | R/W |
|---|---|---|---|
| `profileName` | SYNCED | `profileMeta.ts:8`, `useProfileName.ts:8,11`, `OnboardingWizard.tsx:225` | R/W |
| `heightCm` | SYNCED | `profileMeta.ts:4`, `stepRepo.ts:96`, `OnboardingWizard.tsx:222`, `CuerpoTab.tsx:18`, `useBodyProfile.ts:16`, `MedidasCorporalesPage.tsx:38,98`, `NutritionRoute.tsx:18` | R/W |
| `bodySex` | SYNCED | `profileMeta.ts:5`, `SexSelector.tsx:11,22`, `OnboardingWizard.tsx:223`, `CuerpoTab.tsx:19`, `useBodyProfile.ts:17`, `CuerpoPage.tsx:44`, `GrasaCorporalPage.tsx:38`, `MedidasCorporalesPage.tsx:45`, `NutritionRoute.tsx:19` | R/W |
| `birthDate` | SYNCED | `profileMeta.ts:6`, `OnboardingWizard.tsx:224`, `useProfileAge.ts:8` | R/W |
| `stepsGoal` | SYNCED | `stepRepo.ts:12`, `accountCohort.ts:39` | R/W (`stepRepo.ts:85,89`) |
| `strideLengthCm` | SYNCED | `stepRepo.ts:13`, `accountCohort.ts:40` | **solo lectura** (`stepRepo.ts:94`); sin escritor |
| `onboardingAnswers` | SYNCED | `onboarding.ts:7`, `accountCohort.ts:37`, `OnboardingWizard.tsx:184`, `PlanificadorPage.tsx:124` | R/W |
| `onboardingDone` | SYNCED | `onboarding.ts:6`, `accountCohort.ts:36`, `accountCohortRepo.ts:40`, `OnboardingWizard.tsx:235`, `useOnboardingStatus.ts:11`, `useTourMeta.ts:36` | R/W |
| `exerciseFavorites` | SYNCED | `useExerciseFavorites.ts:7` | R/W vía `useMetaIdFavorites` |
| `routineFavorites` | SYNCED | `useRoutineFavorites.ts:4` | R/W vía `useMetaIdFavorites` |
| `settings` | DEVICE+CARRIED | `settings.ts:101`, `seeding.tsx:26`, `useSettings.ts:15,31`, `backup.ts:278` (pin) | R/W |
| `theme` | DEVICE+CARRIED | `useTheme.ts:47` | **solo escritura** |
| `palette` | DEVICE+CARRIED | `useTheme.ts:55` | **solo escritura** |
| `seedVersion` | DEVICE | `seeding.tsx:28`, `reseeder.ts:32,90` | R/W |
| `accountCohort` | DEVICE | `accountCohort.ts:44` | R/W (`accountCohortRepo.ts:56,62,69`) |
| `tourDone` | DEVICE+CARRIED | `gymlab-app/src/domain/tour.ts:2`, `useTourMeta.ts:38,53` | R/W |
| `tourPending` | DEVICE+CARRIED | `gymlab-app/src/domain/tour.ts:3`, `useTourMeta.ts:37,49,54`, `OnboardingWizard.tsx:181` | R/W |
| `sectionTipsSeen` | DEVICE+CARRIED | `gymlab-app/src/domain/tour.ts:4`, `useTourMeta.ts:39,57,62` | R/W |
| `notificationLastChecked` | DEVICE | `useNotifications.ts:27,149,167` | R/W |
| `healthLastSyncAt` | DEVICE | `stepsSync.ts:24,77,114` | R/W |
| `healthBackgroundPrompt` | DEVICE+CARRIED | `healthBackgroundPreference.ts:10,13,18` | R/W |
| `healthPermissionAskedAt` | DEVICE+CARRIED | `healthSyncController.ts:17,95,139,161` | R/W |
| `exerciseRecents` | DEVICE | `useExerciseFavorites.ts:8,16,21` | R/W |
| `avatarUri` | DEVICE | `useAvatar.ts:6,9,12`, `accountCohort.ts:38` | R/W |
| `migrationV23Dropped` | DEVICE | `migrations.ts:548` | **solo escritura** |
| `migrationV23Unresolved` | DEVICE | `migrations.ts:561` | **solo escritura** |
| `unlockedAchievements` | DEVICE | `achievementKeys.ts:3`, `achievementClaimsBootstrap.ts:92` | solo lectura (legacy) |
| `achievementCounts` | DEVICE | `achievementKeys.ts:4`, `achievementClaimsBootstrap.ts:93` | solo lectura (legacy) |
| `collectibles` | DEVICE | `achievementKeys.ts:5`, `useAchievementsData.tsx:123` | solo lectura (legacy) |
| `achievementClaimsActivatedAt` | DEVICE | `achievementKeys.ts:6`, `achievementClaimsBootstrap.ts:85,88`, `useAchievementsData.tsx:110`, `backup.ts:333` (delete) | R/W/borrado |
| `achievementCumulativeBase` | DEVICE | `achievementKeys.ts:8`, `useAchievements.ts:131,137`, `useAchievementsData.tsx:115` | R/W |
| `achievementPolicyActivation` | DEVICE | `achievementKeys.ts:10`, `useAchievements.ts:143,152`, `useAchievementsData.tsx:119` | R/W |
| `achievementPrBase` | DEVICE | `achievementKeys.ts:12`, `useAchievements.ts:157,163` | R/W |

(Todas las rutas de la columna «Dónde» están bajo `gymlab-app/src/`: `domain/`, `data/`, `hooks/`, `components/`.)

**Claves muertas / asimétricas:**
- **Escritas y nunca leídas:** `theme` y `palette` (`useTheme.ts:47,55`; nadie lee `meta.theme/palette`: `useTheme.ts:15,24` lee `localStorage`), `migrationV23Dropped` y `migrationV23Unresolved` (`migrations.ts:548,561`; ningún lector en `src`). Las dos primeras además se copian entre bases anónima→cuenta por estar en `CARRIED_DEVICE_META_KEYS` (`metaKeys.ts:56-59`, `deviceMetaCarry.ts:27`).
- **Leídas y nunca escritas:** `strideLengthCm` (`stepRepo.ts:94`; sin escritor en `src`), `collectibles`, `unlockedAchievements`, `achievementCounts` (legacy: se leen en bootstrap/acumulados y no se escriben en el camino actual).

**Guardrail actual (`metaKeys.test.ts:20-31,34-38`):** escanea `src` con regex buscando `_KEY… = '…'`, `metaRepo.algo('…')` y `key: '…'` en líneas que contengan `meta`; falla si la clave resultante no está en `SYNCED ∪ DEVICE`. **Huecos:** (a) no ve literales pasados a hooks genéricos (`useMetaValue('nuevaClave', 0)`, `useMetaActions().setJson('nuevaClave', …)`) porque no son llamadas a `metaRepo` ni líneas con «meta»; (b) no detecta claves duplicadas entre archivos ni renombres en el dueño; (c) `dev` sólo acepta camelCase (las de storage quedan fuera a propósito).

### 1.5 D4 — Claves de `localStorage`/`sessionStorage` y reset de fábrica

**14 claves de storage** (13 claves + 1 prefijo) en `src`:

| Clave | Dónde vive | Reset (`factoryReset.ts`) | ¿Duplicada como literal? |
|---|---|---|---|
| `gymLab-activeWorkout` | `store/activeWorkout/persistence.ts:7` (zustand) | `:20` | **sí** |
| `gymlab-goals` | `store/goalStore.ts:27` (zustand) | `:21` | **sí** |
| `gymlab-equipment` | `store/equipmentStore.ts:33` (zustand) | `:22` | **sí** |
| `gymlab.theme` | `hooks/useTheme.ts:10` | `:23` | **sí** |
| `gymlab.palette` | `hooks/useTheme.ts:11` | `:24` | **sí** |
| `gymlab.recentCalculators` | `components/calculators/catalog.ts:36` | `:25` | **sí** |
| `gymlab-pending-photo-angle` | `lib/photoCapture.ts:10` | `:26` | **sí** |
| `gymLab-routineDraft` | `domain/storageKeys.ts:4` | `:27` (constante compartida) | no |
| `gymLab-plannerConfig` | `domain/storageKeys.ts:3` | `:28` (constante compartida) | no |
| `gymLab-preloadReload` (sesión) | `main.tsx:18` | `:31` | **sí** |
| `gymlab.activeAccountId` | `data/activeAccount.ts:6` | no | — |
| `gymlab.sessionClockHighest` | `data/sessionClock.ts:6` | no | — |
| `gymlab.debug` | `domain/logger.ts:5` | no | — |
| `gymlab.deviceMetaCarried.<id>` (prefijo) | `data/deviceMetaCarry.ts:16` | no | — |

- **8 de las 10 claves que limpia el reset son literales duplicados** (`factoryReset.ts:19-31`); solo `ROUTINE_DRAFT_STORAGE_KEY`/`PLANNER_STORAGE_KEY` vienen de una constante compartida (`domain/storageKeys.ts:3-4`).
- `RESET_LOCAL_STORAGE_KEYS` está tipado `readonly string[]` (`factoryReset.ts:19`): no hay unión de claves ni registro que derive la lista.
- Las 4 claves que **no** se resetean: `activeAccountId` (decisión de cuenta, `activeAccount.ts:1-3`), `deviceMetaCarried.*` (marca por cuenta para no reinyectar, `deviceMetaCarry.ts:6-8`) están documentadas; `gymlab.debug` y `gymlab.sessionClockHighest` no tienen comentario que justifique no resetearlas (y `sessionClock.ts` es código muerto según el audit: `dead=5`).
- Los stores de Zustand usan `persist({ name })` con literal (`goalStore.ts:27`, `equipmentStore.ts:33`) o constante (`plannerStore.ts:51`, `routineDraftStore.ts:52`, `activeWorkoutStore.ts:123`). El storage diferido `debouncedPersistStorage.ts:42-57` usa el `name` que le pasa Zustand, no conoce claves.

### 1.6 D5 — Pipelines de backup / restore / migración / legacy

**Quién conoce todas las tablas:**

| Módulo | Cómo recorre tablas | Líneas |
|---|---|---|
| `gymlab-app/src/data/backup.ts` (`exportBackup`/`importBackup`) | lista fija `ALL_TABLES` (30) en transacción única | `:37-68,75-80,272-296` |
| `gymlab-app/src/data/repositories/dexie/migrations.ts` | 24 versiones con `stores()` + upgrades que nombran tablas a mano | `:20-578` (upgrades en `:498-573`) |
| `gymlab-app/src/domain/identityMerge.ts` | `MERGED_TABLES`/`EXCLUDED_TABLES` + pipeline por tabla | `:47-83,463-538` |
| `gymlab-app/src/data/identityMergeApply.ts` | `MERGED_TABLES` + `'prs'` literal | `:20-21,25,38,40,73-76` |
| `gymlab-app/src/data/restoreBackup.ts` | `MERGED_TABLES` para «Añadir»; `SYNCABLE_TABLES` para `canAddBackup` | `:6-11,25-31,33-49` |
| `gymlab-app/src/data/factoryReset.ts` | `db.tables` en runtime (dinámico) | `:77-78,110-114` |
| `gymlab-app/src/data/migrationSnapshot.ts` | `src.tables`/`source.tables` en runtime (dinámico) + 4 tablas propias de `GymLabBackup` (`openBackupDb`) | `:131-159,283-285,356-358` |
| `gymlab-app/src/data/seed/reseeder.ts` | 8 tablas sembrables escritas a mano | `:48-59,62-90` |
| `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts` | `USER_DATA_TABLES` + 5 tablas a mano | `:16-23,25-50` |
| `gymlab-app/src/data/deviceMetaCarry.ts` | solo `meta` | `:26-31` |
| `gymlab-app/src/data/importWorkouts.ts:26` / `gymlab-app/src/data/workoutDeletion.ts:25` | 3 / 4 tablas en transacción | ver celdas |
| `gymlab-app/src/data/sessionNoteMigration.ts` | `sessionJournals` + `workouts` | `:8-21` |
| `gymlab-app/src/data/migrations/backfillCatalogRefs.ts` | `routines`, `routineDays`, `workouts`, `activeProgram` | `:25-28` |

**Ordenaciones que el código exige (conocimiento implícito):**

1. **`importBackup` (`backup.ts:266-364`):** (1) `markRestoreTransaction(tx)` `:274`; (2) lee consentimiento vigente `:276-279`; (3) por tabla en `ALL_TABLES` (salvo `prs`/`achievementClaims`, `:282`): fija consentimiento si es `meta` `:286`, deduplica per-day `:288`, `clear`+`bulkAdd` (replace) o merge `:289-296`; (4) claims (`:312-326`) o bootstrap legacy desde `meta` (`:327-339`); (5) `backfillCatalogRefs` (`:343-350`); (6) reconstruye `prs` desde `workoutSets` (`:353-360`); (7) `migrateJournalNotesToWorkouts(tx)` (`:361-363`). Todo en una sola transacción `rw` sobre 30 tablas (`:272`).
2. **`applyIdentityMerge` (`identityMergeApply.ts:33-80`):** lee fuente (`readMergeSource`, `:24-31`) → tx `rw` sobre `MERGED_TABLES` + `prs` (`:40`) → `markRestoreTransaction` (`:42`) → borrados (`:55-58`) → escrituras (`:59-63`) → verificación de conteos (`:64-72`) → reconstruye PRs (`:73-76`). Con bloqueantes no escribe (`identityMerge.ts:532-536`).
3. **`ensureSeeded` (`reseeder.ts:31-95`):** `meta.seedVersion` (`:32`) → si coincide, solo `profileRepo.ensure()` (`:35-37`) → si no: `preserveCustom()` (`:41`), `meta.toArray()` (`:42`), `loadCatalog()` (`:43-44`) **fuera** de la transacción → tx `rw` de 8 tablas (`:48-60`) con clears, bulkAdd de seeds y restauración de custom → `seedVersion` (`:90`) → `profileRepo.ensure()` (`:94`).
4. **Cadena de versiones (`migrations.ts`):** v15 migra nota de journal (`:400-436`), v16 tira `prs` (`:438`), v17 la recrea con clave `[exerciseId+reps]` y la reconstruye (`:445-461`), v18 añade `uid`/`updatedAt` a 7 tablas y borra `totalVolume` (`:470-496`), v19/v20 reclasifican ejercicios (`:498-509`), v21 reasigna uid v7 en `SYNC_TABLES` (`:511`), v22 crea `achievementClaims` (`:515-517`), v23 deduplica per-day + `backfillCatalogRefs` + uid/updatedAt en 10 tablas (`:523-573`), v24 añade índice único `&localDate` (`:575-579`).
5. **`restoreBackup` (`restoreBackup.ts:65-78`):** «Sobrescribir» guarda copia previa (`exportCurrent` → `saveRestoreCopy`) y solo entonces `importBackup(..., {mode:'replace'})`; «Añadir» va directo a `addBackup` → `applyIdentityMerge`.
6. **`factoryReset` (`factoryReset.ts:97-139`):** notificaciones → widget en vivo → tx `db.tables` → copias previas (`deleteAllSnapshots`) → stores → storage → reload.

**Bootstraps legacy / one-shot:**
- `achievementClaimsBootstrap.ts` (raíz de `data/`, 107 L): convierte `unlockedAchievements`+`achievementCounts` en claims; lo invocan `useAchievementsData.tsx:21` (hook de UI) y `backup.ts:335` (rama de backup viejo).
- `sessionNoteMigration.ts` (raíz de `data/`): lo invocan el upgrade v15 (`migrations.ts:400-436`, llamada en `:435`) y `backup.ts:361`.
- `data/migrations/*` (5 archivos): `backfillCatalogRefs.ts`, `backfillUidV7.ts`, `rebuildPrsAndVolumes.ts`, `reclassifyChestPushExercises.ts`, `reclassifyRowExercises.ts`.
- `deviceMetaCarry.ts` (identidad anónima→cuenta) y `restoreBackup.ts`/`identityMergeApply.ts` (motor de identidad).
- `data/accountSession.ts`, `data/legacyWindowClock.ts`, `data/sessionClock.ts`, `domain/legacyWindow.ts`, `domain/sessionValidity.ts`: **código muerto** para `architecture-audit` (`dead=5`, ninguno alcanzable desde `main.tsx`/`App.tsx`/`worker/index.ts`).

**Dos motores de merge coexisten:**
- `importBackup(..., { mode: 'merge' })` (`backup.ts:297-304`): `bulkPut` por **id** con `keepExistingUid` (`:214-227`) y `mergePerDayRows` (`:230-259`). **No se usa en producción**: solo lo llaman tests (`backup.test.ts:202`, `backupClaims.test.ts:131,146,156`, `backupMergeIdentity.test.ts:39,52,65`, `backupPerDay.test.ts:42,50,66`).
- `restoreBackup` «Añadir» → `applyIdentityMerge` → `planIdentityMerge` (uid / `localDate` / `claimKey` / clave natural, remapeo de ids, bloqueantes). Es el camino real (`restoreBackup.ts:33-49,61-62`; UI en `DataSection.tsx:85`).

**Canal oculto `markRestoreTransaction`:** `syncHooks.ts:16-30` guarda en un `WeakSet` las transacciones marcadas para que los hooks `creating`/`updating` no re-estampen `updatedAt`; solo lo llaman `backup.ts:274` e `identityMergeApply.ts:42`. Cualquier camino de restauración nuevo que lo olvide re-sella las filas restauradas con la hora actual (`syncHooks.ts:36-47`).

**`backup.ts` mezcla 7 responsabilidades:** export/import (`:73-87,266-364`), entrega nativa/web con plugins Capacitor (`:5-7,96-145`), validación de schema (`:148-166`), consentimiento de telemetría (`:173-200`), merge per-day (`:202-259`), claims/legacy (`:305-339`), backfill de catálogo + PRs + notas (`:343-363`). 18 imports (`:5-22`).

### 1.7 Contratos de repositorio y fugas de Dexie

- **`gymlab-app/src/data/repositories/types.ts` está limpio:** 0 imports de `dexie`, 0 `Table`/`EntityTable` en interfaces (`grep` sobre el archivo). 24 interfaces (`:44-293`): 23 contratos de repositorio + `AuthRepository`.
- **Fugas y huecos:**
  - `StepRepository` se declara en la implementación Dexie y esta importa `type { Table }` (`gymlab-app/src/data/repositories/dexie/stepRepo.ts:3,15`); los otros 21 contratos viven en `types.ts`.
  - `accountCohortRepo` (objeto literal, `accountCohortRepo.ts:52`, toca 19 tablas) y `foodRepo` (`foodRepo.ts:5`) **no tienen interfaz**.
  - **Ninguna interfaz ofrece transacción ni operaciones bulk** (p. ej. `WorkoutSetRepository` solo tiene `create`, `gymlab-app/src/data/repositories/types.ts:100`): por eso `workoutSession.ts:111-117` hace `nextId(db.workoutSets)` + `db.workoutSets.bulkAdd(rows)` y `importWorkouts.ts`/`workoutDeletion.ts` necesitan `db` para abrir la transacción.
  - Uniones `as any`/`as unknown as`/`as never` en `src/data`: **19 líneas (21 ocurrencias)** — `base.ts:39,45`; `stepRepo.ts:45,54,78`; `activeProgramRepo.ts:21`; `workoutTemplateRepo.ts:17`; `achievementClaimRepo.ts:43`; `backup.ts:242,249,256,291,304,316,357`; `migrationSnapshot.ts:148,149,153,154`. Todas son casts a `never`/`Table`/`any` por el tipo `EntityTable` de Dexie, no lógica.
- **Singletons con PK fija = 1** repartida: `profileRepo.ts:10,18,21,25,33`; `accountCohortRepo.ts:34`; `activeProgramRepo.ts:21`; `identityMerge.ts:398`. Ninguna constante compartida define `SINGLETON_ID = 1`.

### 1.8 Acoplamientos de datos que 06 no listó

| # | Acoplamiento | Evidencia | Consecuencia |
|---|---|---|---|
| N1 | **Predicado de serie de trabajo duplicado**: `rebuildPrsAndVolumes` reimplementa `isWorkingSet` y `REP_CAP=12` | `gymlab-app/src/data/migrations/rebuildPrsAndVolumes.ts:8,21,29` vs `gymlab-app/src/domain/setFilters.ts:15-16` y `gymlab-app/src/domain/prs.ts:37,94-95`; regla en `docs/datos.md:17` | PRs reconstruidos (migración v17, backup, merge) pueden divergir de los detectados en vivo |
| N2 | **Fecha local duplicada**: formateo inline en migración v2 y en notificaciones (dominio y hook); el nombre de archivo de backup usa fecha UTC | `gymlab-app/src/data/repositories/dexie/migrations.ts:58`, `gymlab-app/src/hooks/useNotifications.ts:166`, `gymlab-app/src/domain/notifications.ts:66`, `gymlab-app/src/data/backup.ts:90`; `toLocalDateStr` en `gymlab-app/src/domain/dates.ts:5-7` | Cambiar el formateador en `dates.ts` no rompe estas copias; `backup.ts:90` (UTC) es cosmético, `usePhotoRestore.ts:27` (UTC) es bug de dato → ver `07b` H8 |
| N3 | **«Rutina propia» definida de 4 maneras**: `isSeededRoutineId(id)` (heurística numérica), `id>=CUSTOM_ID_BASE \|\| isCustom`, solo `id>=CUSTOM_ID_BASE`, y `!isCustom && id<CUSTOM_ID_BASE` | `gymlab-app/src/domain/catalogRefs.ts:6,8-9`; `gymlab-app/src/data/seed/reseeder.ts:16`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:31`; `gymlab-app/src/domain/identityMerge.ts:467` | Una rutina propia legacy con `isCustom:true` e id<10000 se preserva en reseed, se trata como seed en backfill/merge y no cuenta en la cohorte |
| N4 | **`CUSTOM_ID_BASE` se importa a través del repositorio** (que lo reexporta desde dominio) | `gymlab-app/src/data/repositories/dexie/routineRepo.ts:11-12`; `gymlab-app/src/data/seed/reseeder.ts:9`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:4`; origen `gymlab-app/src/domain/catalogRefs.ts:6` | Indirección innecesaria: el repositorio es la fuente aparente; si se mueve/borra el repo, se rompen `data/` |
| N5 | **Defaults del perfil en el módulo de cohorte**: `profileRepo` importa `DEFAULT_PROFILE_NAME`/`DEFAULT_WEEKLY_GOAL` de `accountCohort.ts` | `gymlab-app/src/data/repositories/dexie/profileRepo.ts:6` ← `gymlab-app/src/domain/accountCohort.ts:12-13`; usado en `accountCohort.ts:74-76` | Cambiar el default del perfil cambia la clasificación de cohorte (y al revés); dueño equivocado |
| N6 | **Seed de suplementos en la DB**: se siembran 8 filas con uid aleatorio por instalación; el merge las une por uid | `gymlab-app/src/data/repositories/dexie/supplementRepo.ts:7-15`; `gymlab-app/src/hooks/useSupplements.ts:10`; `gymlab-app/src/domain/identityMerge.ts:246-287,515-517` | «Añadir» entre dos dispositivos con suplementos sembrados duplica los 8 (16 filas); los seeds no llevan marca `isBuiltIn` |
| N7 | **`markRestoreTransaction` como canal oculto** (WeakSet de módulo) | `gymlab-app/src/data/repositories/dexie/syncHooks.ts:16-30`, llamados en `gymlab-app/src/data/backup.ts:274` y `gymlab-app/src/data/identityMergeApply.ts:42` | Un nuevo camino de restauración que lo olvide re-sella `updatedAt` (rompe «gana lo más reciente» en futuros merges) |
| N8 | **Versión de seed manual**: `SEED_VERSION = '34'` acoplada a todos los módulos de `data/seed` | `gymlab-app/src/data/repositories/dexie/schema.ts:80`; comparación `gymlab-app/src/app/seeding.tsx:28` y `gymlab-app/src/data/seed/reseeder.ts:35,90` | Cambiar contenido seed sin subir la versión deja devices existentes con el seed viejo para siempre; ningún test lo detecta |
| N9 | **`app/seeding.tsx` importa el singleton `db`** (`db.verno`, pasa `db` a `carryDeviceMeta`) | `gymlab-app/src/app/seeding.tsx:6,21,24`; `gymlab-app/src/data/deviceMetaCarry.ts:41-45` | El guardrail `uiDb` (`gymlab-app/scripts/architecture-audit.mjs:168`) no cuenta `app/`: el bypass no se mide |
| N10 | **Apertura dinámica de Dexie duplicada** en dos módulos (`new Dexie` + `open()` sobre base ajena) | `gymlab-app/src/data/deviceMetaCarry.ts:22-31`; `gymlab-app/src/data/migrationSnapshot.ts:266-268,352-354` | Dos copias de la lógica de apertura dinámica; ambas usan `domain/accountDb.ts`, bien, pero la próxima cambia en 2 sitios |
| N11 | **Código muerto de datos** detectado por el audit | `architecture-audit` → `dead=5`: `src/data/accountSession.ts`, `src/data/legacyWindowClock.ts`, `src/data/sessionClock.ts`, `src/domain/legacyWindow.ts`, `src/domain/sessionValidity.ts` | Mantenimiento: rutas legacy de ventana de cuenta y reloj anti-retroceso sin consumidores; su clave de storage (`gymlab.sessionClockHighest`) sigue viva en la lista |
| N12 | **Drift documento ↔ código** | `docs/datos.md:127` («sync … tablas de usuario + `meta`») vs `gymlab-app/src/domain/syncableTables.ts:33-37` (sin `meta`) y `gymlab-app/src/domain/identityMerge.ts:418-427` (meta por clave) | Decidir si es error del doc o política pendiente de F150 |

### 1.9 Diagrama de flujo de datos

```mermaid
flowchart LR
  subgraph UI["UI / composition root"]
    hooks["hooks/ · 100 archivos"]
    appSeeding["app/seeding.tsx"]
    dataSection["components/settings/DataSection.tsx"]
  end

  subgraph REPOS["data/repositories/dexie · 26 repos"]
    facade["index.ts (fachada)"]
    repos["repos tipados (types.ts)"]
    metaRepo["metaRepo (meta)"]
    hooksSync["syncHooks · SYNCABLE_TABLES (18)"]
  end

  subgraph DB["IndexedDB"]
    db[("GymLabDB · 30 tablas")]
    backupDb[("GymLabBackup · snapshots/restoreCopies")]
  end

  subgraph ORCH["data/ orquestadores (db directo, D2)"]
    seeding["seedingStore + reseeder.ts"]
    snapshot["migrationSnapshot.ts"]
    migrate["migrations.ts · 24 versiones · 359 decl."]
    backup["backup.ts · ALL_TABLES (30)"]
    restore["restoreBackup.ts"]
    merge["identityMergeApply.ts + domain/identityMerge.ts · MERGED (22)"]
    reset["factoryReset.ts"]
    cohort["accountCohortRepo.ts"]
    carry["deviceMetaCarry.ts"]
    wsession["workoutSession.ts (sin tx)"]
    importCsv["importWorkouts.ts · workoutDeletion.ts"]
  end

  subgraph KEYS["Registros/constantes de claves"]
    metaKeys["domain/metaKeys.ts · 33 claves"]
    storageKeys["domain/storageKeys.ts + dueños · 14 claves"]
  end

  hooks --> facade --> repos --> db
  hooks --> metaRepo --> db
  metaRepo --> metaKeys
  hooksSync --> db
  repos --> hooksSync

  appSeeding --> seeding
  appSeeding --> carry
  appSeeding --> metaRepo
  appSeeding --> snapshot
  seeding --> migrate
  seeding --> backupDb
  snapshot --> backupDb
  snapshot -->|"lee dinámicamente src.tables"| db
  migrate --> db

  dataSection --> backup
  dataSection --> restore
  backup -->|"tx r / rw sobre ALL_TABLES"| db
  backup --> metaKeys
  restore --> merge
  restore --> backup
  merge -->|"tx rw MERGED + prs"| db
  merge --> metaKeys

  reset -->|"db.tables"| db
  reset --> backupDb
  reset --> storageKeys
  cohort -->|"tx r sobre USER_DATA + 5"| db
  cohort --> metaKeys
  carry -->|"abre GymLabDB anónima y copia CARRIED"| db
  carry --> metaKeys

  wsession -->|"nextId + bulkAdd sin tx"| db
  wsession --> repos
  importCsv -->|"tx rw workouts+sets+prs"| db
  importCsv --> repos

  storageKeys -->|"reset lista 9+1"| reset
```

---

## 2. Hotspots y propuestas

### D1 — Conocimiento del esquema en listas manuales (06 D1 re-verificado)

**(a) Re-verificación de 06 D1.** Confirmado y más preciso: sigue habiendo **9 listas manuales** en `src` (`GymLabDB` 30, `ALL_TABLES` 30, `MERGED_TABLES` 22, `EXCLUDED_TABLES` 8, `SYNCABLE_TABLES` 18 = `ORIGINAL_SYNC_TABLES` 7 + `NEW_SYNCABLE_TABLES` 10 + `achievementClaims`, `PER_DAY_TABLES` 4, `PER_DAY_DEDUPE_ON_MIGRATION` 3, `USER_DATA_TABLES` 14, `USER_META_KEYS` 5) más `metaKeys.ts` (33), la lista de 8 tablas del `reseeder` y 6 agregados que nombran tablas a mano. 06 decía «30 tablas en `ALL_TABLES` y 5 tests de partición»: correcto; hoy además hay **24 versiones** con **359 declaraciones** en `migrations.ts` y `EXPECTED_TABLES` está copiado en **2 tests** (30 literales cada uno). La matriz de §1.2 está consistente hoy (0 huecos de partición), así que el hallazgo es de **deriva y coste de cambio**, no de datos perdidos ya.

**(b) Evidencia.** Ver §1.1 (tabla de listas) y §1.2 (matriz). Puntos críticos:
- `gymlab-app/src/data/repositories/dexie/schema.ts:39-70,74,77,80`
- `gymlab-app/src/data/repositories/dexie/migrations.ts:20-578` (upgrades con nombres de tabla: `:451,455-457,483-490,499,506,548,555-561,565-570,575-579`)
- `gymlab-app/src/data/backup.ts:37-68,75-80,272,281-296`
- `gymlab-app/src/domain/identityMerge.ts:47-70,74-83,88,463-531`
- `gymlab-app/src/domain/syncableTables.ts:8-37` · `gymlab-app/src/domain/perDayTables.ts:5-11` · `gymlab-app/src/domain/accountCohort.ts:16-44,74-84`
- `gymlab-app/src/data/seed/reseeder.ts:16,48-59,65-79`
- `gymlab-app/src/data/repositories/dexie/supplementRepo.ts:7-15` · `gymlab-app/src/domain/supplements.ts:6-15`
- Tests oráculo: `gymlab-app/tests/unit/data/copias/backup.test.ts:99-130,165-168` · `gymlab-app/tests/unit/data/ajustes/factoryReset.test.ts:53-84,204-211` · `gymlab-app/tests/unit/data/cuenta/identityMergeApply.test.ts:164-171` · `gymlab-app/tests/unit/domain/cuenta/identityMerge.test.ts:49-52` · `gymlab-app/tests/unit/domain/migraciones/perDayTables.test.ts:41-44` · `gymlab-app/tests/unit/domain/cuenta/accountCohort.test.ts:33-37,68-78` · `gymlab-app/tests/unit/data/migraciones/v23.migration.test.ts:62-80`
- Inconsistencias: §1.2 puntos 1–9 (`posts` en `USER_DATA`, `USER_META_KEYS` vs `SYNCED_META_KEYS`, 3 sitios per-day, `GymLabDB` como aserción, `supplements` mergeado por uid sin filtro de seed, deriva `docs/datos.md:127`).

**(c) Escenario de fallo habilitado hoy.**
1. **Tabla nueva sin `ALL_TABLES`:** `exportBackup` recorre `ALL_TABLES` (`backup.ts:75-80`) e `importBackup` también (`:281`); la tabla nueva nunca entra al JSON ni se restaura. Falla el test de longitud/oráculo (`backup.test.ts:165-168`), **no la compilación**.
2. **Tabla en `schema.ts` + `ALL_TABLES` pero no en `MERGED`/`EXCLUDED`:** rompe `identityMergeApply.test.ts:164-171`; si se corrige solo `backup`/schema sin `MERGED`, `restoreBackup.addBackup` (`restoreBackup.ts:36-39`) no copia sus filas → «Añadir» reporta `nothing-new`/`added` sin esa tabla y sus datos quedan fuera.
3. **Tabla en `MERGED_TABLES` sin handler en `planIdentityMerge`:** **ningún test falla** (no hay test de handlers). `readMergeSource`/`addBackup` leen la tabla (`identityMergeApply.ts:25`, `restoreBackup.ts:36`), `planIdentityMerge` no la toca (`identityMerge.ts:463-531`), no hay blockers (`:532-536`) y la tabla no se escribe ni se cuenta → pérdida silenciosa en «Añadir».
4. **Seed vs usuario (`supplements`):** ambos dispositivos siembran 8 filas con uid aleatorio (`supplementRepo.ts:7-15` + hook `syncHooks.ts:36-37`); `mergeByUid` empareja solo por uid (`identityMerge.ts:246-287`) y `supplements` va en el bucle sin filtro (`:515-517`), a diferencia de `workoutTemplates` que filtra `isBuiltIn` (`:521`). Tras «Añadir» de un backup v23+ sobre un dispositivo con suplementos ya sembrados, el destino queda con 16 filas (se duplican los 8 seeds); `canAddBackup` da vía libre porque todas tienen uid (`restoreBackup.ts:25-31`). Lectura de código; no hay test de seed de suplementos en merge (`identityMerge.test.ts:279` solo cubre `workoutTemplates`).
5. **Tabla per-day nueva sin los 3 sitios** (lista, dedupe, `&localDate` en `stores()`): `isPerDayTable` la trata por día en backup/merge pero la DB no tiene índice único → vuelven duplicados del mismo día; el test fija los 4+3 literales y obliga a tocar 2 archivos, pero el índice de `migrations.ts` no está ligado.
6. **Tabla sembrada nueva sin `reseeder`:** `ensureSeeded` solo limpia/reinserta las 8 tablas de `reseeder.ts:49-59`; al subir `SEED_VERSION` (`schema.ts:80`) las demás nunca se refrescan y la app muestra el catálogo viejo.

**(d) Refactor propuesto — registro exhaustivo de políticas de tabla.**

Forma objetivo (`gymlab-app/src/data/schema/tableRegistry.ts`, nuevo; el tipo puro de política puede vivir en `domain/identityMerge/policy.ts` para que `domain` no importe `data`):

```ts
export type TableName = Exclude<keyof GymLabDB, keyof Dexie>   // 30 literales, derivados del tipo

export type MergeHandlerId =
  | 'routineTree' | 'foods' | 'workouts' | 'workoutSets' | 'sessionJournals'
  | 'mealEntries' | 'perDayAndScalars' | 'workoutTemplates' | 'periodizationPlans'
  | 'achievementClaims' | 'profile' | 'activeProgram' | 'exerciseNotes'
  | 'progressPhotos' | 'meta'

export interface TablePolicy {
  readonly backup: boolean                 // ALL_TABLES
  readonly identity: 'merge' | 'exclude'   // MERGED | EXCLUDED
  readonly mergeHandler: MergeHandlerId | null  // obligatorio si identity==='merge'
  readonly syncable: boolean               // SYNCABLE_TABLES
  readonly perDay: boolean                 // PER_DAY_TABLES
  readonly perDayDedupeOnMigration: boolean
  readonly userData: boolean               // USER_DATA_TABLES
  readonly seeded: 'none' | 'reseeder' | 'on-demand'
  readonly builtInMarker?: 'isCustom' | 'isBuiltIn' | 'none'  // política seed en merge
}

// Exhaustivo: añadir una tabla a GymLabDB rompe la compilación hasta registrarla.
export const TABLE_POLICY: Record<TableName, TablePolicy> = { /* … */ }

export const ALL_TABLES = namesWhere((p) => p.backup)
export const MERGED_TABLES = namesWhere((p) => p.identity === 'merge')
export const EXCLUDED_TABLES = namesWhere((p) => p.identity === 'exclude')
export const SYNCABLE_TABLES = namesWhere((p) => p.syncable)
export const PER_DAY_TABLES = namesWhere((p) => p.perDay)
export const PER_DAY_DEDUPE_ON_MIGRATION = namesWhere((p) => p.perDayDedupeOnMigration)
export const USER_DATA_TABLES = namesWhere((p) => p.userData)
```

Y el planificador puro pasa a recibir la política y los handlers (sin cambiar la lógica de cada uno):

```ts
// domain/identityMerge.ts (puro)
export interface IdentityMergePolicy {
  readonly mergedTables: readonly string[]
  readonly perDayTables: readonly string[]
  readonly syncedMetaKeys: readonly string[]
  readonly customIdTables: readonly string[]
}
export type MergeHandler = (ctx: Ctx) => void
export const planIdentityMerge = (
  source: TableRows,
  target: TableRows,
  policy: IdentityMergePolicy,
  handlers: Record<MergeHandlerId, MergeHandler>,   // exhaustivo por unión
): MergePlan
```

Pasos de migración (commits pequeños, cada uno verde):
1. Crear `tableRegistry.ts` con `TABLE_POLICY: Record<TableName, TablePolicy>` reflejando exactamente las listas actuales + `namesWhere` tipado; test nuevo `tests/unit/data/schema/tableRegistry.test.ts` que compare los derivados contra `ALL_TABLES`/`MERGED_TABLES`/`EXCLUDED_TABLES`/`SYNCABLE_TABLES`/`PER_DAY_TABLES`/`USER_DATA_TABLES` actuales. Sin tocar consumidores.
2. Reemplazar los exports de `backup.ts` (`ALL_TABLES`), `syncableTables.ts`, `perDayTables.ts`, `accountCohort.ts` (`USER_DATA_TABLES`) por re-exports del registro (mismos nombres y mismo orden); suites actuales en verde.
3. Mover la secuencia de `planIdentityMerge` a un mapa `MERGE_HANDLERS: Record<MergeHandlerId, MergeHandler>` (conservando el orden padre→hijo y las reglas por tabla) y pasar `policy` desde `data`; añadir test de **cobertura de handlers**: `Object.keys(MERGE_HANDLERS)` ⊇ handlers por tabla `mergeHandler` de `TABLE_POLICY` y `planIdentityMerge` escribe cada tabla de `MERGED_TABLES` con una fuente de una fila válida (fixture por tabla).
4. Añadir test de **índice único per-day** contra `db` real: para cada `t` con `perDay: true`, `db.table(t).schema.indexes` contiene `localDate` único; y test de que `db.tables` (nombres) ≡ `TABLE_POLICY`.
5. Codificar la política `seeded`/`builtInMarker` y corregir `supplements`: filtrar filas seed en `mergeByUid` de `supplements` (p. ej. `name ∈ SUPPLEMENT_SEED` sin `lastCheckedAt` y sin `updatedAt` distinto del de siembra, o marcar las sembradas con `builtIn: true` en `supplementRepo`); test «dos instalaciones con seed de suplementos → añadir backup no duplica».
6. Compartir el oráculo `EXPECTED_TABLES` entre `backup.test.ts` y `factoryReset.test.ts` en `tests/helpers/expectedTables.ts` (mantenerlo literal e independiente: es oráculo, no se importa de `src`); en `v23.migration.test.ts:66-77` y `perDayTables.test.ts:42-43` mantener las listas como literal compartido (no derivarlas de la misma lista que prueban).
7. Guardrail en `gymlab-app/scripts/architecture-audit.mjs`: nueva métrica de cobertura (p. ej. `tableListsOutsideRegistry = 0`) contando arrays de strings que igualen nombres de tabla fuera de `tableRegistry.ts`.

**Tests existentes que protegen:** `backup.test.ts` (30 tablas, export/import), `factoryReset.test.ts:204-211`, `identityMergeApply.test.ts:164-171`, `identityMerge.test.ts:49-52,130-136,279`, `perDayTables.test.ts:41-44`, `accountCohort.test.ts:33-37,68-78`, `v23.migration.test.ts:62-80`, `reseeder.test.ts:37-38`, `reseederCustomRoutine.test.ts:63-80`. **Tests nuevos:** registro exhaustivo (compilación: `satisfies Record<TableName, TablePolicy>`), handlers cobren `MERGED_TABLES`, índice único per-day en DB real, seed de suplementos no duplicado en merge, `reseeder` ≡ `TABLE_POLICY.seeded==='reseeder'`, `USER_META_KEYS` cubra las claves de usuario de `SYNCED_META_KEYS` (o decida excluirlas con test).

**(e) Esfuerzo / riesgo / beneficio.** **M** (2–4 días) · **Riesgo: sí toca item 1 (datos persistidos)** — las listas derivadas gobiernan export/import/merge/reset; un error de derivación podría omitir una tabla del backup o del merge. Mitigación: los pasos 1–2 son mecánicos y las 5 suites de partición existentes ya cubren `ALL = schema`, partición MERGED/EXCLUDED y `db.tables` real; los tests nuevos de handlers/índice cierran los huecos. · **Beneficio:** añadir una tabla pasa de ~9–12 archivos (7 listas + reseeder + tests duplicados + migración) a **2–3** (registro + versión de migración + handler si se fusiona); exhaustividad en compilación; una sola tabla de políticas legible; elimina la clase de bug «tabla en MERGED sin handler» y el seed duplicado de suplementos.

---

### D2 — Acceso directo a `db`/Dexie fuera de `data/repositories/` (06 D2 / H12 re-verificado)

**(a) Re-verificación de 06 D2.** Confirmado en estructura; los números cambiaron: 06 decía 9 módulos runtime y ~65 operaciones; hoy son **10 módulos runtime + 4 solo tipos**, **69 referencias `db.*`**, **19 `db.transaction`** en 10 archivos (detalle completo en §1.3 y transacciones en §1.3.1). El módulo `migrationSnapshot.ts` ya no aparece con `Dexie` dinámico sino con `import Dexie` normal (`:6`), y `deviceMetaCarry.ts` sigue abriendo la base anónima aparte (`:9,22-31`). `ui->db=0` se mantiene (la UI cumple).

**(b) Evidencia.** Lista completa de los 14 archivos en §1.3 (líneas, refs, transacciones). Críticos:
- `gymlab-app/src/data/workoutSession.ts:8-9,68,111-117` (sin transacción)
- `gymlab-app/src/data/backup.ts:8,75,272` (tx 30 tablas)
- `gymlab-app/src/data/seed/reseeder.ts:3,15-28,32,42,48-60` (tx 8 tablas, lecturas fuera)
- `gymlab-app/src/data/factoryReset.ts:4,77-78` (dinámico, correcto)
- `gymlab-app/src/data/importWorkouts.ts:5,25-26` · `gymlab-app/src/data/workoutDeletion.ts:4,24-25` (tx 3/4 tablas)
- `gymlab-app/src/data/restoreBackup.ts:8,40` (pasa `db` a `applyIdentityMerge`)
- `gymlab-app/src/data/deviceMetaCarry.ts:9,22-31` · `gymlab-app/src/data/migrationSnapshot.ts:6,131-159,266-290,352-358`
- `gymlab-app/src/app/seeding.tsx:6,21,24` (capa `app`, invisible a `uiDb`)
- Solo tipos: `identityMergeApply.ts:5`, `backfillCatalogRefs.ts:5`, `backfillUidV7.ts:5-6`, `sessionNoteMigration.ts:4`
- Guardrail: `gymlab-app/scripts/architecture-audit.mjs:145-171` (`uiDb` solo `hooks/pages/components`; no hay métrica `data->db`).

**(c) Escenario de fallo habilitado hoy.**
1. **Sesión a medias:** `saveWorkoutSession` crea el workout (`workoutSession.ts:68-78`) y recién después calcula e inserta las series con `nextId(db.workoutSets)` + `db.workoutSets.bulkAdd(rows)` **fuera de transacción** (`:111-117`). Si el `bulkAdd` falla (cuota, app matada, error de IndexedDB), queda un workout sin series en el historial; además `detectPRsFromSets` + `prRepo.upsert` (`:120-124`) se ejecutan con `savedSets` que pueden no haberse persistido. Si dos pestañas guardan a la vez, ambas calculan el mismo `nextId` y chocan en la PK (ConstraintError). Comparar con `importWorkouts.ts:26` y `workoutDeletion.ts:25`, que sí abren transacción.
2. **Reseed con carrera:** `preserveCustom()` (`reseeder.ts:14-28`) y `metaRows` (`:42`) se leen antes de abrir la transacción (`:48`), y entre medio hay `await import('@/data/catalogLoader')` (`:43`). En una sola pestaña la UI está bloqueada hasta `ready` (`AppShell.tsx:88`), pero con dos pestañas (o un escritor futuro) una rutina creada entre la lectura y el `clear` se pierde.
3. **El guardrail no ve `app/`:** `app/seeding.tsx:6` importa `db`; `uiDbFiles` no lo mide (`architecture-audit.mjs:168`). Un refactor a un adaptador de datos remoto (F148/F150) tendría que tocar `app/seeding.tsx:21,24` y `restoreBackup.ts:40` sin que ninguna métrica lo recuerde.
4. **Doble lógica de apertura dinámica:** `deviceMetaCarry.ts:22-31` y `migrationSnapshot.ts:266-268,352-354` abren bases ajenas con `new Dexie` + `open()` cada uno por su lado; un cambio en nombres/cuenta (`domain/accountDb.ts`) tiene 2 implementaciones que mantener.

**(d) Refactor propuesto — puerto de mantenimiento y apertura dinámica centralizada.**

Forma objetivo (`gymlab-app/src/data/maintenance/ports.ts` + adaptador `gymlab-app/src/data/repositories/dexie/maintenanceDexie.ts`):

```ts
export type RawRow = Record<string, unknown>

export interface MaintenanceTable {
  toArray(): Promise<RawRow[]>
  get(key: unknown): Promise<RawRow | undefined>
  put(row: RawRow): Promise<unknown>
  bulkAdd(rows: RawRow[]): Promise<unknown>
  bulkPut(rows: RawRow[]): Promise<unknown>
  bulkDelete(keys: unknown[]): Promise<void>
  delete(key: unknown): Promise<void>
  clear(): Promise<void>
  count(): Promise<number>
}

export interface MaintenanceTx { table(name: TableName): MaintenanceTable }

export interface MaintenancePort {
  readonly tables: readonly TableName[]        // db.tables.map(t => t.name)
  readonly schemaVersion: number                // db.verno
  read<T>(tables: readonly TableName[], scope: (tx: MaintenanceTx) => Promise<T>): Promise<T>
  write<T>(
    tables: readonly TableName[],
    scope: (tx: MaintenanceTx) => Promise<T>,
    options?: { restore?: boolean },            // encapsula markRestoreTransaction
  ): Promise<T>
}

// data/repositories/dexie/maintenanceDexie.ts
export const dexieMaintenance: MaintenancePort = { /* usa db */ }

// data/repositories/dexie/openDynamicDb.ts
export interface DynamicDb {
  readonly verno: number
  readonly tableNames: readonly string[]
  readAll<T>(scope: (tables: Record<string, RawRow[]>) => T): Promise<T>  // un solo read tx
}
export const openDynamicDb = (name: string): DynamicDb => { /* new Dexie(name), open() */ }
```

Pasos de migración:
1. Crear `MaintenancePort` + `dexieMaintenance` y test unitario contra `fake-indexeddb` (tx r/rw, restore option); crear `openDynamicDb` con test (no crea base si no existe, abre sin migrar).
2. Migrar los orquestadores a deps inyectables con default `dexieMaintenance`: `backup.ts` (export/import), `factoryReset.ts`, `restoreBackup.ts`, `identityMergeApply.ts`, `importWorkouts.ts`, `workoutDeletion.ts`, `reseeder.ts`. Quitar los imports de `db`/`Dexie` de esos archivos (los tipos `Dexie` de `identityMergeApply.ts:5` se cambian por el puerto).
3. `app/seeding.tsx`: quitar el import de `db`; `ensureSnapshot()` llama a un `snapshotPort.schemaVersion()` y `carryDeviceMeta(id)` deja de recibir `db` (lo resuelve `data`). `seeding.tsx:21,24,28` quedan sin `db`.
4. `deviceMetaCarry.ts` y `migrationSnapshot.ts` usan `openDynamicDb`; se elimina la duplicación de `new Dexie(...)`+`open()`.
5. `workoutSession.ts` (punto 3 de (c)) se resuelve en D6 con un `WorkoutSessionRepository` (o `MaintenancePort.write`) y se borra `nextId`+`bulkAdd` directo.
6. Guardrail: en `gymlab-app/scripts/architecture-audit.mjs` añadir `dataDbOutsideReposFiles` (archivos bajo `src/` que importan `data/repositories/dexie/db` o `dexie` fuera de `data/repositories/`) y sumar `app` a `uiDb`; baseline a 0 después del paso 2–3.

**Tests existentes que protegen:** `backup.test.ts` (todo el flujo), `backupClaims.test.ts`, `backupPerDay.test.ts`, `backupMergeIdentity.test.ts`, `restoreBackup.test.ts`, `restoreSafetyCopy*.test.ts`, `restoreTimestamps*.test.ts`, `identityMergeApply.test.ts`, `migrationSnapshot.test.ts`, `migrationSnapshot.findings.test.ts`, `factoryReset.test.ts` (harness con deps inyectadas), `workoutDeletion.test.ts`, `importWorkouts.test.ts`, `workoutSession.test.ts`, `reseeder.test.ts`, `reseederCustomRoutine.test.ts`, `snapshotBlocksMigration.test.tsx:15`. **Tests nuevos:** `MaintenancePort` contrato (tx atómica, rollback), `openDynamicDb`, test de que `app/seeding.tsx` no importa `db` (guard de fuente o métrica del audit), test de fallo parcial en `saveWorkoutSession` (D6).

**(e) Esfuerzo / riesgo / beneficio.** **M** (3–4 días) · **Riesgo: sí toca item 1** (backup/restore/reseed/reset son rutas de datos; el puerto debe conservar transacciones y `markRestoreTransaction`). Mitigación: los orquestadores ya tienen deps inyectables y tests; se migra archivo por archivo. · **Beneficio:** elimina 69 referencias `db.*` dispersas y la posibilidad de escrituras no atómicas nuevas; permite sustituir el adaptador (API/Supabase) sin tocar orquestadores; `uiDb`/`dataDbOutsideRepos` vigilados; menos imports por archivo y una única apertura dinámica.

---

### D3 — Claves `meta`: literales duplicados y API sin tipo (06 D3 re-verificado)

**(a) Re-verificación de 06 D3.** Confirmado y cuantificado: 06 decía «33 claves re-declaradas como literales en 15+ archivos»; hoy son las **33/33** claves con literal fuera de `metaKeys.ts`, **41 ocurrencias en 19 archivos** (lista completa en §1.4), más 9 `db.meta.*` crudos fuera de `metaRepo` y 4 `tx.table('meta')`. Además, la API (`gymlab-app/src/data/repositories/types.ts:136-142`) no tiene unión de claves y `metaKeys.ts` no exporta constantes pese a `AGENTS.md:55`.

**(b) Evidencia.** Tabla completa de las 33 claves en §1.4. Dueños que redeclaran literal: `gymlab-app/src/data/repositories/dexie/stepRepo.ts:12-13`; `gymlab-app/src/domain/accountCohort.ts:36-41,44`; `gymlab-app/src/domain/onboarding.ts:6-7`; `gymlab-app/src/domain/profileMeta.ts:4-8`; `gymlab-app/src/domain/tour.ts:2-4`; `gymlab-app/src/domain/settings.ts:101`; `gymlab-app/src/domain/achievementKeys.ts:3-12`; `gymlab-app/src/hooks/useTheme.ts:10-11,47,55`; `gymlab-app/src/hooks/useNotifications.ts:27`; `gymlab-app/src/hooks/useExerciseFavorites.ts:7-8`; `gymlab-app/src/hooks/useRoutineFavorites.ts:4`; `gymlab-app/src/hooks/useAvatar.ts:6`; `gymlab-app/src/data/healthSyncController.ts:17`; `gymlab-app/src/data/stepsSync.ts:24`; `gymlab-app/src/data/healthBackgroundPreference.ts:10`; `gymlab-app/src/app/seeding.tsx:28`; `gymlab-app/src/data/seed/reseeder.ts:32,90`; `gymlab-app/src/data/repositories/dexie/migrations.ts:548,561`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:40`. API: `gymlab-app/src/data/repositories/types.ts:136-142`; hooks genéricos `useMetaValue.ts:6-7`, `useMetaActions.ts:6-8`, `useMetaIdFavorites.ts:6-15`. Test: `tests/unit/domain/cuenta/metaKeys.test.ts:20-31,34-38` (huecos en §1.4). Claves muertas: `useTheme.ts:47,55`, `migrations.ts:548,561` (escritas y nunca leídas); `stepRepo.ts:94` (`strideLengthCm` leída y nunca escrita).

**(c) Escenario de fallo habilitado hoy.**
1. **Typo compila:** `metaRepo.setJson('strideLenghtCm', 180)` o `useMetaValue('nuevaClave', 0)` compila (`key: string`) y escribe/lee una clave nueva; `isSyncedMetaKey` devuelve `false` (`metaKeys.ts:68`) así que nunca viaja, y el regex de `metaKeys.test.ts:25-27` no ve el literal pasado a un hook genérico. La clave queda huérfana en la DB.
2. **Renombre en el dueño:** cambiar el literal en `useTheme.ts:47` o `useNotifications.ts:27` deja `metaKeys.ts` clasificando la vieja; el test de `metaKeys` no detecta duplicados ni renombres (solo claves sin clasificar), y los datos viejos quedan bajo la clave antigua sin migración.
3. **Escrituras muertas:** `useTheme.ts:47,55` escribe `theme`/`palette` en `meta` en cada cambio de tema; nadie las lee (el hook lee `localStorage`, `useTheme.ts:15,24`), y además se copian a la base de una cuenta nueva por `CARRIED_DEVICE_META_KEYS` (`metaKeys.ts:56-59`, `deviceMetaCarry.ts:27`). Ruido en `meta`, backups y una copia inútil en `carryDeviceMeta`.
4. **Lectura muerta:** `getStrideLengthCm` lee `strideLengthCm` (`stepRepo.ts:94`) pero no existe escritor en `src`: siempre cae a `defaultStrideFromHeight(heightCm)` (`:96-97`); la clave viaja como SYNCED y cuenta como señal de usuario en la cohorte (`accountCohort.ts:40`) sin poder tener valor.
5. **Diagnóstico invisible:** `migrationV23Dropped`/`migrationV23Unresolved` se escriben una vez (`migrations.ts:548,561`) y ningún código los lee: el usuario no puede ver cuántas filas se descartaron en la deduplicación v23.

**(d) Refactor propuesto — `MetaKey` tipada y constantes únicas.**

```ts
// gymlab-app/src/domain/metaKeys.ts (mismo módulo, ahora con valores)
export const META_KEYS = {
  profileName: 'profileName', heightCm: 'heightCm', bodySex: 'bodySex', /* … 33 … */
} as const
export type MetaKey = keyof typeof META_KEYS

export const META_KEY_POLICY: Record<MetaKey, {
  scope: 'synced' | 'device'
  carried?: boolean
  userDataSignal?: boolean   // cuenta para la cohorte
  kind: 'string' | 'json'
}> = { /* … */ }

export const SYNCED_META_KEYS = keysWhere((p) => p.scope === 'synced')
export const DEVICE_META_KEYS = keysWhere((p) => p.scope === 'device')
export const CARRIED_DEVICE_META_KEYS = keysWhere((p) => p.carried === true)

// types.ts
export interface MetaRepository {
  get(key: MetaKey): Promise<MetaRow | undefined>
  set(key: MetaKey, value: string): Promise<unknown>
  getJson<T>(key: MetaKey, fallback: T): Promise<T>
  setJson<T>(key: MetaKey, value: T): Promise<unknown>
}
// hooks
useMetaValue<T>(key: MetaKey, fallback: T): T
useMetaActions(): { getJson<T>(key: MetaKey, fallback: T): Promise<T>; setJson<T>(key: MetaKey, value: T): Promise<unknown> }
useMetaIdFavorites(key: MetaKey)
```

Pasos (commits pequeños):
1. Añadir `META_KEYS`/`META_KEY_POLICY`/`MetaKey` a `metaKeys.ts` y derivar las 3 listas actuales (mismos valores); re-exportar las constantes existentes como alias (`export const STEPS_GOAL_META_KEY = META_KEYS.stepsGoal`) para no romper imports. Cambiar `MetaRepository` y hooks a `key: MetaKey`; el compilador señala los literales sueltos y los `string` (p. ej. `useMetaValue.ts:6`).
2. Reemplazar constantes/literales duplicados por los del registro y borrar las copias locales (`stepRepo.ts:12-13`, `useTheme.ts:47,55`, `useNotifications.ts:27`, `useAvatar.ts:6`, `useExerciseFavorites.ts:7-8`, `useRoutineFavorites.ts:4`, `seeding.tsx:28`, `reseeder.ts:32,90`, `healthSyncController.ts:17`, `stepsSync.ts:24`, `healthBackgroundPreference.ts:10`, `migrations.ts:548,561`, `accountCohortRepo.ts:40`); `accountCohort.ts:36-41` pasa a `META_KEYS`/derivado de `userDataSignal`.
3. Decidir y ejecutar limpieza de claves muertas: quitar los `metaRepo.set('theme'|'palette')` de `useTheme.ts` (y su `carried` si nadie las lee) con test de que el tema persiste por `localStorage`; dar dueño a `strideLengthCm` (escribirlo en onboarding/medidas) o retirarlo de `SYNCED`/`userData`; documentar `migrationV23*` como solo-escritura o exponerlos en diagnóstico.
4. Ampliar `metaKeys.test.ts`: escanear también literales en llamadas a `useMetaValue/useMetaActions/useMetaIdFavorites` y `setJson(…literal…)`; fallar si una clave de `META_KEYS` aparece como literal en >1 archivo fuera de `metaKeys.ts`; y si una clave se usa fuera del registro.

**Tests existentes:** `metaKeys.test.ts:34-38` (clasificación), `:40-43` (partición), `:45-67` (política sync/carried), `accountCohort.test.ts:33-37,68-78` (USER_META_KEYS), `accountCohortRepo.test.ts:57` (onboardingDone `true`), `identityMerge.test.ts:232-238` (meta por claves sync), `deviceMetaCarry.test.ts:39-56`, `useNotifications.test.ts`, `useSettings`/`useTheme` consumidores. **Tests nuevos:** compilación de `MetaKey` (los `string` dejan de compilar), guard de literales duplicados, `theme/palette` ya no se escriben en `meta` (o se leen si se decide conservar), `strideLengthCm` round-trip o ausencia de lecturas.

**(e) Esfuerzo / riesgo / beneficio.** **S** (0.5–1 día) · **Riesgo: sí toca item 1 en el sentido de que las claves son datos persistidos** — la migración no cambia ningún string, solo centraliza el literal; renombrar una clave exigiría migración de datos y no se propone. Riesgo bajo de ejecución (el tipo `MetaKey` convierte errores en compilación). · **Beneficio:** seguridad de compilación en 50 llamadas `metaRepo` y en los hooks genéricos; 41 literales menos que mantener en paridad con `metaKeys.ts`; menos escrituras inútiles (tema) y menos claves huérfanas; guardrail que detecta duplicados.

---

### D4 — Claves de storage y reset de fábrica con literales (06 D4 re-verificado)

**(a) Re-verificación de 06 D4.** Confirmado: son **14 claves** de storage; el reset limpia 10 (9 `localStorage` + 1 `sessionStorage`) y **8 de esas 10 son literales duplicados** en `factoryReset.ts:19-31` (06 decía 7+1; hoy sigue igual, con `gymlab.debug`, `gymlab.activeAccountId`, `gymlab.sessionClockHighest` y el prefijo `gymlab.deviceMetaCarried.` fuera del reset). Solo `routineDraft`/`plannerConfig` comparten constante (`domain/storageKeys.ts:3-4`).

**(b) Evidencia.** Tabla completa en §1.5. Dueños: `store/activeWorkout/persistence.ts:7`; `store/goalStore.ts:27`; `store/equipmentStore.ts:33`; `hooks/useTheme.ts:10-11`; `components/calculators/catalog.ts:36`; `lib/photoCapture.ts:10`; `domain/storageKeys.ts:3-4`; `main.tsx:18`; `data/activeAccount.ts:6`; `data/sessionClock.ts:6`; `domain/logger.ts:5`; `data/deviceMetaCarry.ts:16`. Reset: `factoryReset.ts:19-31,84-89`. Test: `tests/unit/data/ajustes/factoryReset.test.ts:213-229` (fija la lista literal).

**(c) Escenario de fallo habilitado hoy.** Renombrar `gymlab-goals` en su dueño (`goalStore.ts:27`) y olvidar `factoryReset.ts:21`: `factoryReset.test.ts:217-228` **sigue pasando** porque compara la lista duplicada de `factoryReset.ts` consigo misma, no con los dueños. Tras «borrar todos mis datos» y recargar, el store rehidrata la clave vieja y el usuario ve su objetivo pre-reset. Igual para un store nuevo de Zustand: nada obliga a añadirlo a `RESET_LOCAL_STORAGE_KEYS`, tipado `readonly string[]` (`factoryReset.ts:19`).

**(d) Refactor propuesto — `STORAGE_KEYS` con política de reset.**

```ts
// gymlab-app/src/domain/storageKeys.ts
export const STORAGE_KEYS = {
  activeWorkout: 'gymLab-activeWorkout', goals: 'gymlab-goals', equipment: 'gymlab-equipment',
  theme: 'gymlab.theme', palette: 'gymlab.palette', recentCalculators: 'gymlab.recentCalculators',
  pendingPhotoAngle: 'gymlab-pending-photo-angle', routineDraft: 'gymLab-routineDraft',
  plannerConfig: 'gymLab-plannerConfig', preloadReload: 'gymLab-preloadReload',
  activeAccountId: 'gymlab.activeAccountId', debug: 'gymlab.debug',
  sessionClockHighest: 'gymlab.sessionClockHighest', deviceMetaCarriedPrefix: 'gymlab.deviceMetaCarried.',
} as const
export type StorageKey = keyof typeof STORAGE_KEYS
export const STORAGE_KEY_POLICY: Record<StorageKey, { area: 'local' | 'session'; onReset: boolean }> = { /* … */ }
export const RESET_LOCAL_STORAGE_KEYS = resetKeys('local')
export const RESET_SESSION_STORAGE_KEYS = resetKeys('session')
```

Pasos: (1) añadir `STORAGE_KEYS` y política con los valores actuales; derivar las listas de reset (mismo orden que hoy); (2) cambiar dueños y `factoryReset.ts` a las constantes (y `zone` de zustand `name: STORAGE_KEYS.goals` etc.); (3) test nuevo que recorra los `persist({ name })` de `src/store` (y dueños conocidos) y exija que cada clave esté en `STORAGE_KEYS` y, si `onReset`, en la lista de reset; (4) ampliar guardrail con regex de literales `'gymlab[.-]…'` fuera de `storageKeys.ts`; (5) documentar la decisión sobre `debug` y `sessionClockHighest` (si no se resetean, `onReset: false` + comentario).

**Tests existentes:** `factoryReset.test.ts:204-229` (orden, transacción, lista exacta, best-effort), `factoryResetLiveWidget.test.ts`, `factoryResetNativeClear.test.tsx`, `activeAccount.test.ts` (clave de cuenta), `goalStore.test.ts`/`plannerStore.test.ts`/`activeWorkoutStore.test.ts` (persistencia). **Tests nuevos:** cobertura dueños≡registro, `onReset` presente/ausente según política, guard de literales duplicados.

**(e) Esfuerzo / riesgo / beneficio.** **S** (0.5 día) · **Riesgo: sí toca item 1** (claves persistidas que el reset debe borrar; un olvido deja datos residuales tras el reset). Riesgo medio-alto hoy, bajo tras el registro + test. · **Beneficio:** 8 literales duplicados fuera; test que realmente protege el reset; menos archivos a tocar al añadir un store (registro + dueño).

---

### D5 — Pipelines de backup / restore / migración / legacy (06 D5 re-verificado)

**(a) Re-verificación de 06 D5.** Confirmado con más detalle: `backup.ts` sigue con 18 imports y 364 L; `restoreBackup.ts:40` sigue pasando `db`; `identityMerge.ts` 538 L en `domain`; `migrationSnapshot.ts` 400 L; `factoryReset.ts` 140 L; además se confirma que la rama `merge` de `importBackup` **no tiene llamadas de producción** (solo tests) y que 5 archivos de datos/dominio son código muerto (`dead=5`, §1.8 N11).

**(b) Evidencia.** §1.6 (quién conoce cada tabla, ordenaciones, legacy, dos motores de merge, canal `markRestoreTransaction`). Anclas: `gymlab-app/src/data/backup.ts:5-22,37-68,73-87,96-145,148-166,173-200,202-259,266-364`; `gymlab-app/src/data/restoreBackup.ts:6-11,25-31,33-49,58-78`; `gymlab-app/src/data/identityMergeApply.ts:20-31,33-80`; `gymlab-app/src/domain/identityMerge.ts:47-83,463-538`; `gymlab-app/src/data/migrationSnapshot.ts:6,131-159,202-229,262-331,366`; `gymlab-app/src/data/factoryReset.ts:4,19-31,77-78,97-139`; `gymlab-app/src/data/achievementClaimsBootstrap.ts:82-107`; `gymlab-app/src/data/sessionNoteMigration.ts:7-22`; `gymlab-app/src/hooks/useAchievementsData.tsx:21`; `gymlab-app/src/data/repositories/dexie/syncHooks.ts:16-30,33-60`; `gymlab-app/src/data/seed/reseeder.ts:31-95`.

**(c) Escenario de fallo habilitado hoy.**
1. **Nueva migración de datos en restore:** las normalizaciones post-import viven en `importBackup` en un orden fijo (`backfillCatalogRefs` `gymlab-app/src/data/backup.ts:343-350` → `rebuildPrsAndVolumes` `:353-360` → `migrateJournalNotesToWorkouts` `:361-363`). Si se añade una normalización nueva al upgrade de Dexie y se olvida en `importBackup`, un backup viejo restaurado en v24 queda con la forma vieja (p. ej. si faltara `migrateJournalNotesToWorkouts`, `sessionJournals.note` no pasa a `workouts.notes` y la UI —dueña de la nota— muestra la sesión sin nota, `sessionNoteMigration.ts:7-22`). Igual en `applyIdentityMerge` para derivados (`prs` reconstruido a mano, `identityMergeApply.ts:73-76`).
2. **Trampa del merge muerto:** un consumidor futuro que copie el patrón de los tests y llame `importBackup(file, { mode: 'merge' })` obtiene `bulkPut` por **id** (`backup.ts:297-304`), sin remapeo de hijos ni reglas de uid: pisa filas del destino por id y difiere de «Añadir» (`identityMerge`). Mantener dos motores con la misma palabra «merge» es un acoplamiento de comportamiento.
3. **Canal `markRestoreTransaction`:** un camino de restauración nuevo que no llame `markRestoreTransaction(tx)` (hoy `backup.ts:274` e `identityMergeApply.ts:42`) hace que `syncHooks.ts:36-47` re-estampen `updatedAt` con la hora actual; una fila vieja restaurada “gana” después en cualquier merge por `sourceWins` (`identityMerge.ts:98-100`).
4. **Bootstrap legacy en hook de UI:** `ensureAchievementClaimsBootstrapped` se dispara desde `useAchievementsData.tsx:21` (montaje de React) y desde `backup.ts:335`. Si el proveedor cambia de lugar o se renderiza condicionalmente, la conversión legacy de claims depende del ciclo de vida de la UI, no del arranque de datos.
5. **Legacy disperso y muerto:** `achievementClaimsBootstrap.ts` y `sessionNoteMigration.ts` viven en la raíz de `data/`; `accountSession.ts`, `legacyWindowClock.ts`, `sessionClock.ts` (data) y `legacyWindow.ts`, `sessionValidity.ts` (domain) son inalcanzables (`architecture-audit` `dead=5`) mientras `gymlab.sessionClockHighest` sigue en la lista de storage.

**(d) Refactor propuesto — `data/maintenance/` con pipeline explícito.**

```text
gymlab-app/src/data/maintenance/
  backupFormat.ts       # BackupFile, parseBackup, schemaVersion guard
  exportBackup.ts       # (port: MaintenancePort) => BackupFile
  importBackup.ts       # (port, backup, {mode:'replace'}, postImport: ImportStep[]) => number
  postImport.ts         # ImportStep[] ordenados: [backfillCatalogRefs, rebuildPrs, migrateJournalNotes]
  delivery.ts           # downloadBackup/downloadNative (plugins Capacitor; alinear con 07b P1)
  restore.ts            # restoreBackup/addBackup (usa identityMergeApply)
  reset.ts              # factoryReset (deps inyectadas)
  snapshot.ts           # migrationSnapshot (openDynamicDb)
gymlab-app/src/data/legacy/
  achievementClaimsBootstrap.ts
  sessionNoteMigration.ts
```

Firma clave:

```ts
export interface ImportStep { name: string; run(tx: MaintenanceTx): Promise<void> }
export const importBackup = async (
  port: MaintenancePort,
  backup: BackupFile,
  options: { mode?: 'replace'; steps?: readonly ImportStep[] } = {},
): Promise<number>
```

Pasos (commits pequeños):
1. **Retirar la rama `merge` de `importBackup`** y los helpers que solo usa (`keepExistingUid` `backup.ts:214-227`, `mergePerDayRows` `:230-259`) con sus tests (`backupMergeIdentity.test.ts`, partes de `backupPerDay.test.ts`/`backupClaims.test.ts`) — requiere OK del owner por borrado; el modo público queda `replace` (único llamado en producción, `restoreBackup.ts:61`).
2. **Extraer delivery** (Capacitor) a `delivery.ts`; `backup.ts` deja de importar plugins (`:5-7,96-145`).
3. **Extraer `parseBackup` + `pinTelemetryConsent`** a `backupFormat.ts`/`telemetryConsent.ts` (puros), con los tests existentes.
4. **Extraer `importBackup`** a `importBackup.ts` recibiendo `MaintenancePort` (D2) y `postImport.steps` como lista ordenada; test de orden con espías (los pasos corren en el orden declarado dentro de la misma tx).
5. **Mover legacy** a `data/legacy/` y llamar el bootstrap de claims desde el arranque de datos (p. ej. `seedingStore`/`accountSession` en `data`), manteniendo la llamada de `backup.ts:335`.
6. **Encapsular `markRestoreTransaction`** en el `MaintenancePort` (`write(..., { restore: true })`, D2) y quitar el import de `syncHooks` en `backup`/`identityMergeApply`.
7. Retirar los módulos muertos (con OK del owner; si no, marcarlos `@deprecated` y sacar `gymlab.sessionClockHighest` de storage).

**Tests existentes:** `backup.test.ts` (export/import/replace/telemetría/PRs/notas/parse futuro), `backupClaims.test.ts`, `backupPerDay.test.ts`, `backupMergeIdentity.test.ts` (se retiran con la rama), `restoreBackup.test.ts`, `restoreSafetyCopy.test.ts`, `restoreSafetyCopyEdges.test.ts`, `restoreTimestamps.test.ts`, `restoreTimestampsEdges.test.ts`, `identityMergeApply.test.ts`, `identityMerge.test.ts`, `migrationSnapshot.test.ts`, `migrationSnapshot.findings.test.ts`, `snapshotBlocksMigration.test.tsx`, `factoryReset*.test.ts*`, `test_calculos_migracion_v18.py` (e2e CI). **Tests nuevos:** orden del pipeline post-import, `importBackup` sin modo merge (compilación), bootstrap legacy disparado desde datos, `restore:true` del puerto conserva `updatedAt`.

**(e) Esfuerzo / riesgo / beneficio.** **M–L** (3–5 días) · **Riesgo: sí toca item 1** (backup/restore/migraciones/legacy son exactamente las rutas que pueden perder datos; el orden de pasos importa). Mitigación: cobertura de tests alta (13 archivos de copias/restore + migraciones + e2e CI) y migración por extracción con tests verdes en cada paso. · **Beneficio:** menos código muerto (~70 L de merge no usado + 5 archivos muertos), un solo motor de merge, archivos <200 L por responsabilidad, orden post-import explícito y testeado, y `backup` sin plugins Capacitor (encaja con 07b).

---

### D6 — Transacciones multi-tabla y atomicidad entre features

**(a) Re-verificación.** 06 no lo trataba como hotspot propio; §1.3.1 lista las 19 transacciones. La asimetría clave: `importWorkouts.ts:26` y `workoutDeletion.ts:25` son atómicos; `saveWorkoutSession` (`workoutSession.ts:68,111-117`) no. `accountCohortRepo` abre transacciones sobre 19 tablas (`accountCohortRepo.ts:16-23,53,61`).

**(b) Evidencia.** §1.3.1 (tabla completa). Críticos: `workoutSession.ts:68,111-117,120-124`; `importWorkouts.ts:24-30,71-115`; `workoutDeletion.ts:22-30,43-54`; `accountCohortRepo.ts:16-23,30-36,53,61`; `reseeder.ts:41-60`; `achievementClaimRepo.ts:24` (tx anidada dentro de `backup.ts:272` vía `:324`).

**(c) Escenario de fallo habilitado hoy.** El de §2 D2(c)(1): entreno creado y series no persistidas, o colisión de `nextId` entre dos pestañas, con `prRepo.upsert` sobre series que no existen. En `importBackup` la tx anidada de `claimIfAbsent` (`achievementClaimRepo.ts:24` dentro de `backup.ts:272`) funciona porque Dexie une transacciones anidadas compatibles, pero el acoplamiento hace que el repo no pueda usarse con otro adaptador sin reproducir ese comportamiento.

**(d) Refactor propuesto — unidad de trabajo por feature.**

```ts
// data/repositories/types.ts
export interface WorkoutSessionRepository {
  save(input: {
    workout: Omit<Workout, 'id'>
    sets: Omit<WorkoutSet, 'id'>[]
    existingPRs: readonly PRRecord[]
  }): Promise<SaveWorkoutSessionResult>   // una tx rw [workouts, workoutSets, prs]
}
```

Pasos: (1) añadir `WorkoutSessionRepository` (Dexie en `dexie/workoutSessionRepo.ts`) usando una sola `db.transaction('rw', [workouts, workoutSets, prs])` con `nextId` dentro de la tx; (2) `workoutSession.ts` pasa a orquestar dominio (snapshots de músculo/plan, PRs) y delegar la escritura al repo; (3) test de fallo parcial: forzar error en `bulkAdd` y verificar que no queda workout ni PRs; (4) test de concurrencia: dos `save` simultáneos no colisionan ids.

**Tests existentes:** `workoutSession.test.ts`, `workoutDeletion.test.ts`, `importWorkouts.test.ts`, `backupClaims.test.ts`, `restoreTimestamps*.test.ts`, `achievementClaimRepo.test.ts`. **Tests nuevos:** atomicidad de `save` (fallo a mitad revierte todo), concurrencia de ids.

**(e) Esfuerzo / riesgo / beneficio.** **S–M** (1–2 días) · **Riesgo: sí toca item 1** (escritura de entrenos y PRs; hoy hay ventana de inconsistencia real). · **Beneficio:** una sola política de atomicidad; desaparece la escritura directa de `workoutSession` a `db`; menos código duplicado de `nextId`/`bulkAdd`.

---

### D7 — Predicado de serie de trabajo duplicado en la reconstrucción de derivados (nuevo)

**(a) Re-verificación.** No estaba en 06. `docs/datos.md:17` (regla 3) declara `isWorkingSet` como única definición; `rebuildPrsAndVolumes.ts:21` la reimplementa inline y `REP_CAP=12` (`:8`) duplica `MAX_E1RM_REPS` (`prs.ts:37`).

**(b) Evidencia.** `gymlab-app/src/data/migrations/rebuildPrsAndVolumes.ts:8,21,29,30,37`; `gymlab-app/src/domain/setFilters.ts:15-16`; `gymlab-app/src/domain/prs.ts:37,94-95,98-117,120-137`; usos de `rebuildPrsAndVolumes`: `migrations.ts:451-461` (v17), `backup.ts:353-360`, `identityMergeApply.ts:73-76`; usos de `bestPRsFromSets`/`detectPRsFromSets`: `workoutSession.ts:120-124`, `importWorkouts.ts:109-114`, `workoutDeletion.ts:48-53`; contrato `docs/datos.md:17-21`.

**(c) Escenario de fallo habilitado hoy.** Si se cambia la definición de serie válida en `setFilters.ts:15-16` (p. ej. incluir series de peso corporal con `weightKg === 0` o cambiar la regla de warmup), la detección en vivo (`prs.ts:94-95`), el borrado (`bestPRsFromSets`) y el import cambian, pero la reconstrucción de `prs` en migración v17/backup/merge sigue con la regla vieja (`rebuildPrsAndVolumes.ts:21`). Resultado: tras borrar una sesión o restaurar un backup, los PRs reconstruidos no coinciden con los que la app detecta; la clave `[exerciseId+reps]` puede quedar con un peso que la app ya no considera PR. Ningún test compara ambos caminos.

**(d) Refactor propuesto.** Cambiar `rebuildPrsAndVolumes.ts:21` por `isWorkingSet(set)` y usar `MAX_E1RM_REPS`/`prKey` de `domain/prs.ts` (o mover la función a `domain/prs.ts` como `rebuildPRsFromSets`); `docs/datos.md` ya tiene el dueño. Un commit: (1) reemplazo + test de paridad `rebuildPrsAndVolumes(sets).prs` equivalente a `bestPRsFromSets(sets)` en `exerciseId,reps,weightKg,date` para un fixture con warmups, incompletas, 0 kg, 13 reps y cardio; (2) quitar `REP_CAP`.

**Tests existentes:** `tests/unit/data/migraciones/rebuildPrsAndVolumes.test.ts`, `tests/unit/domain/entrenamiento/prs.test.ts`, `tests/unit/domain/entrenamiento/setFilters.test.ts`, `tests/unit/data/migraciones/v23.upgradeChain.test.ts`. **Test nuevo:** paridad rebuild vs bestPRsFromSets.

**(e) Esfuerzo / riesgo / beneficio.** **S** (1–2 h) · **Riesgo: no toca datos de usuario** (solo reescribe la tabla derivada `prs`); riesgo bajo, cubierto por tests puros. · **Beneficio:** una sola definición de métrica (contrato `datos.md`), elimina divergencia silenciosa entre PR en vivo y PR reconstruido; menos constantes duplicadas.

---

### D8 — Normalización de fechas duplicada (nuevo)

**(a) Re-verificación.** No estaba en 06 (07b H8 reporta el caso UTC de `usePhotoRestore`). En datos hay 4 copias del formateo local además de `toLocalDateStr`.

**(b) Evidencia.** `gymlab-app/src/domain/dates.ts:5-7` (`toLocalDateStr`, 59 archivos lo importan); copias inline: `gymlab-app/src/data/repositories/dexie/migrations.ts:58` (upgrade v2), `gymlab-app/src/hooks/useNotifications.ts:166`, `gymlab-app/src/domain/notifications.ts:66`; UTC: `gymlab-app/src/hooks/usePhotoRestore.ts:27` (ver `07b` H8) y `gymlab-app/src/data/backup.ts:90` (nombre de archivo, cosmético). Otras conversiones legítimas: `gymlab-app/src/domain/supplements.ts:25-31` (UTC ISO → fecha local) y `gymlab-app/src/domain/importParsers.ts:23`.

**(c) Escenario de fallo habilitado hoy.** Cambiar el formato/regla en `dates.ts:5-7` no actualiza las copias: las notificaciones seguirían calculando "hoy" con el algoritmo viejo (`useNotifications.ts:166`, `notifications.ts:66`) mientras el resto de la app usa el nuevo; una migración v2 reconstruida en tests/entorno nuevo usaría el formato viejo (`migrations.ts:58`). En `usePhotoRestore.ts:27` el bug ya es real: la foto restaurada se guarda con fecha UTC (puede ser el día anterior/siguiente local) mientras `progressPhotoRepo.getByDate`/la captura normal usan local.

**(d) Refactor propuesto.** Reemplazar `migrations.ts:58` por `toLocalDateStr(started)` (misma salida, función pura de dominio), `useNotifications.ts:166` y `domain/notifications.ts:66` por `toLocalDateStr()`; añadir test de regresión de zona horaria (`TZ` con offset) para notificaciones; dejar `usePhotoRestore` para el fix de 1 línea de `07b` H8. No tocar `backup.ts:90` salvo comentario (nombre de archivo).

**Tests existentes:** `tests/unit/domain/notificaciones/notifications.test.ts`, `tests/unit/hooks/notificaciones/useNotifications.test.ts`, `tests/unit/domain/plataforma/timezoneEdge.test.ts`, `tests/unit/data/migraciones/dexieUpgrades.test.ts`. **Tests nuevos:** caso TZ no-UTC para `nextNotifications` (notificaciones) y para el upgrade v2 (fecha local).

**(e) Esfuerzo / riesgo / beneficio.** **S** (1–2 h) · **Riesgo: no toca datos de usuario** en las copias de notificaciones/migración (misma salida); el caso `usePhotoRestore` sí escribe un dato y ya está en `07b` H8. · **Beneficio:** una sola función de fecha de negocio (contrato `AGENTS.md:54`, `docs/datos.md:130`), evita divergencias futuras; menos código repetido.

---

### D9 — Identidad de filas: rutina propia, singleton id=1 y seed de suplementos (nuevo)

**(a) Re-verificación.** No estaba en 06. Tres convenciones de identidad de fila están repartidas en vez de vivir en un solo helper/constante.

**(b) Evidencia.**
- Rutina propia: `gymlab-app/src/domain/catalogRefs.ts:6,8-9`; `gymlab-app/src/data/seed/reseeder.ts:16`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:31`; `gymlab-app/src/domain/identityMerge.ts:466-487`; `gymlab-app/src/data/migrations/backfillCatalogRefs.ts:18,22,32`; `CUSTOM_ID_BASE` vía repo: `gymlab-app/src/data/repositories/dexie/routineRepo.ts:11-12` importado en `gymlab-app/src/data/seed/reseeder.ts:9` y `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:4`.
- Singleton PK 1: `gymlab-app/src/data/repositories/dexie/profileRepo.ts:10,18,21,25,33`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:34`; `gymlab-app/src/data/repositories/dexie/activeProgramRepo.ts:21`; `gymlab-app/src/domain/identityMerge.ts:398`.
- Seed de suplementos: `gymlab-app/src/data/repositories/dexie/supplementRepo.ts:7-15`; `gymlab-app/src/hooks/useSupplements.ts:10`; `gymlab-app/src/domain/identityMerge.ts:515-517`; `gymlab-app/src/domain/accountCohort.ts:82`; `gymlab-app/src/domain/supplements.ts:6-15`.

**(c) Escenario de fallo habilitado hoy.**
1. **Rutina propia con id bajo:** una rutina importada/legacy con `isCustom: true` e id < 10000 (p. ej. de versiones previas a `CUSTOM_ID_BASE`) entra en `reseeder.ts:16` como custom (se preserva), pero `isSeededRoutineId` (`gymlab-app/src/domain/catalogRefs.ts:8-9`) la considera seed en `backfillCatalogRefs.ts:18,32` (puede escribirle `routineSlug`/`dayIndex` de catálogo) y en `identityMerge.ts:466-479` (se filtra como `seedRoutineIds` → no se copia en «Añadir»); además `accountCohortRepo.ts:31` no la cuenta como rutina propia → un usuario con solo esa rutina puede quedar clasificado `new` (y `decideOnce` lo persiste).
2. **Singleton:** si una futura importación crea `profile`/`activeProgram` con id ≠ 1, `profileRepo.get()` (`profileRepo.ts:18`) y `accountCohortRepo.ts:34` no lo ven; `identityMerge` asume id 1 (`gymlab-app/src/domain/identityMerge.ts:398`).
3. **Suplementos:** el de §2 D1(c)(4) (duplicación de los 8 seeds al «Añadir» entre dos dispositivos sembrados).

**(d) Refactor propuesto.** (1) Un solo predicado en `domain/catalogRefs.ts`: `isCustomRoutine(r: { id: number; isCustom?: boolean }): boolean = r.isCustom === true || r.id >= CUSTOM_ID_BASE` (y `isSeededRoutineId` para ids cuando no hay fila), usado por `reseeder`, `accountCohortRepo`, `identityMerge` y `backfillCatalogRefs`; (2) `export const SINGLETON_ROW_ID = 1` en `domain/` (p. ej. `domain/dbIds.ts`) usado por repos y `identityMerge`; (3) `supplements` marcado como seed (`builtIn: true` en las 8 filas de `supplementRepo.seedIfNeeded`) + filtro en `mergeByUid` como `workoutTemplates`; (4) importar `CUSTOM_ID_BASE` solo desde `domain/catalogRefs.ts` (quitar `export { CUSTOM_ID_BASE }` de `routineRepo.ts:12` y actualizar los 2 imports). Tests nuevos: rutina `isCustom` con id bajo se preserva y se copia; cohorte la cuenta; merge no duplica seeds de suplementos; singletons con id = `SINGLETON_ROW_ID`.

**Tests existentes:** `identityMerge.test.ts:154-187,248-279`; `accountCohort.test.ts:39-41`; `accountCohortRepo.test.ts:42-47`; `reseederCustomRoutine.test.ts:63-80`; `backfillCatalogRefs.test.ts`; `supplementRepo.test.ts`. **Tests nuevos:** los 4 de arriba.

**(e) Esfuerzo / riesgo / beneficio.** **S** (0.5–1 día) · **Riesgo: sí toca item 1** en el caso de rutinas propias (una rutina propia excluida del merge o mal clasificada) y suplementos duplicados; con tests por caso el riesgo es bajo. · **Beneficio:** una definición de "propio" vs "seed" (menos ramas divergentes), elimina la duplicación de seeds y quita la indirección de `CUSTOM_ID_BASE`.

---

### D10 — Contratos de repositorio: fugas de tipo Dexie, casts y falta de API transaccional (nuevo)

**(a) Re-verificación.** 06/H18 no lo detallaba. `types.ts` está limpio (0 Dexie), pero hay 1 contrato fuera de `types.ts` que importa `Table`, 2 repos sin contrato, 19 líneas con casts y ninguna interfaz con transacción/bulk (esto último es la causa raíz de D2).

**(b) Evidencia.** `gymlab-app/src/data/repositories/types.ts:44-293` (24 interfaces: 23 de repositorio + `AuthRepository`; 0 `dexie`); `gymlab-app/src/data/repositories/dexie/stepRepo.ts:3,15`; `gymlab-app/src/data/repositories/dexie/accountCohortRepo.ts:52`; `gymlab-app/src/data/repositories/dexie/foodRepo.ts:5`; `gymlab-app/src/data/repositories/index.ts:3-28` (26 exports); casts: `base.ts:39,45`; `stepRepo.ts:45,54,78`; `activeProgramRepo.ts:21`; `workoutTemplateRepo.ts:17`; `achievementClaimRepo.ts:43`; `backup.ts:242,249,256,291,304,316,357`; `migrationSnapshot.ts:148,149,153,154`; interfaz sin bulk/tx: `gymlab-app/src/data/repositories/types.ts:92-106`; uso que lo evidencia: `workoutSession.ts:111-117`.

**(c) Escenario de fallo habilitado hoy.** Un adaptador no-Dexie (API/Supabase, F148/F150) no puede implementar `saveWorkoutSession` ni las transacciones de `importWorkouts`/`workoutDeletion`/`restoreBackup` sin reescribir los orquestadores, porque el contrato no declara unidad de trabajo ni operaciones bulk; `StepRepository` obliga a importar tipos de Dexie para consumirlo; `accountCohortRepo` no es sustituible (sin interfaz) y lee 19 tablas crudas. Además los casts de `EntityTable` (`as unknown as Table`, `as never`) tapan errores de tipo en escrituras de repos.

**(d) Refactor propuesto.** Mover `StepRepository` a `types.ts` y tipar `stepRepo` contra él (elimina el import `Table` del repo si se usan `EntityTable`/helpers `base`); crear interfaces `FoodRepository` y `AccountCohortRepository`; añadir `WorkoutSessionRepository` (D6) y reemplazar los casts de `base.ts`/`stepRepo.ts` por helpers tipados; los orquestadores usan `MaintenancePort` (D2) en vez de abrir transacciones. Tests existentes de repos (`stepRepo.test.ts`, `foodRepo`/`useFoods`, `accountCohortRepo.test.ts`, `routineRepo.test.ts`, `workoutSetRepo.test.ts`, `workoutSession.test.ts`) protegen el comportamiento; tests nuevos: conformidad de tipos (compilación) y contrato del puerto.

**(e) Esfuerzo / riesgo / beneficio.** **S–M** (1–2 días, se solapa con D2/D6) · **Riesgo: no toca datos de usuario** (cambios de tipos/contratos, mismo SQL de Dexie) · **Beneficio:** contratos completos y sustituibles, menos casts (`19 líneas`), y base para el swap de backend sin tocar UI/orquestadores.

---

## 3. Prioridad propuesta (P1 / P2 / P3)

Orden por beneficio/riesgo (primero lo que más reduce acoplamiento con menos riesgo sobre datos persistidos).

### Prioridad P1 (alto impacto, riesgo bajo, cambios pequeños)

1. **D7 — unificar el predicado de serie de trabajo** (`rebuildPrsAndVolumes.ts:21` → `isWorkingSet`/`MAX_E1RM_REPS`) + test de paridad rebuild vs `bestPRsFromSets`. S; no toca datos de usuario; cierra una divergencia real entre PRs en vivo y PRs reconstruidos por migración/backup/merge.
2. **D3 pasos 1–2 — `MetaKey` tipada y constantes únicas** (`META_KEYS`/`META_KEY_POLICY` en `metaKeys.ts`; `MetaRepository`/hooks con `key: MetaKey`; reemplazo de los 41 literales; `metaKeys.test.ts` ampliado con guard de literales duplicados). S; seguridad de compilación en 50 llamadas; sin cambio de strings.
3. **D4 — `STORAGE_KEYS` con política de reset y test dueños↔reset** (derivar `RESET_LOCAL/SESSION_STORAGE_KEYS`; dueños a constantes; guard de literales `gymlab…`). S; elimina 8 literales duplicados y el hueco de test que permite un reset incompleto.
4. **D1 paso 1 — registro exhaustivo `Record<TableName, TablePolicy>`** con derivados y test de paridad contra las listas actuales (sin tocar consumidores todavía). Inicio del M de D1; base para todo lo demás de tablas.
5. **D2 paso 6 + D8 — guardrail y fechas**: añadir a `architecture-audit.mjs` la métrica de `db`/`Dexie` fuera de `data/repositories` y sumar `app` a `uiDb`; unificar `toLocalDateStr` en `migrations.ts:58`, `useNotifications.ts:166`, `domain/notifications.ts:66` (y el fix de 1 línea de `usePhotoRestore` ya cubierto en `07b` H8). S.
6. **D9 — quick wins de identidad**: `isCustomRoutine` único en `domain/catalogRefs.ts`, `SINGLETON_ROW_ID`, importar `CUSTOM_ID_BASE` directo de dominio; test de rutina `isCustom` con id < 10000. S–M; riesgo de datos bajo con tests.

### Prioridad P2 (siguiente ola; más diseño/verificación)

7. **D1 pasos 2–5** — consumidores a re-exports del registro, `planIdentityMerge` dirigido por `MergeHandlers` tipados (cobertura de handlers), test de índice único per-day en DB real, política `seeded` y fix de `supplements` en merge (no duplicar seeds), test de `USER_META_KEYS` vs `SYNCED_META_KEYS`. M.
8. **D10 + D2** — `MaintenancePort`/`dexieMaintenance` + `openDynamicDb`; `StepRepository` a `types.ts`, interfaces `FoodRepository`/`AccountCohortRepository`; migrar `backup`, `factoryReset`, `restoreBackup`, `identityMergeApply`, `importWorkouts`, `workoutDeletion`, `reseeder` y `app/seeding.tsx` al puerto; baseline de guardrail a 0. M.
9. **D6 — `WorkoutSessionRepository` atómico** (tx `[workouts, workoutSets, prs]`, `nextId` dentro, test de fallo parcial y concurrencia). S–M.
10. **D5 — partir `backup.ts` en `data/maintenance/`**: retirar la rama `merge` muerta (con OK del owner), extraer delivery/parse/telemetría, `importBackup` con `MaintenancePort` + `postImport` como lista ordenada y testeada, mover legacy a `data/legacy/` y sacar el bootstrap de claims del hook de UI. M–L.

### Prioridad P3 (higiene / follow-ups)

11. **D5 higiene** — retirar/marcar los 5 módulos muertos (`accountSession`, `legacyWindowClock`, `sessionClock`, `legacyWindow`, `sessionValidity`) con OK del owner; decidir `gymlab.sessionClockHighest` en storage.
12. **D1 tests/docs** — compartir `EXPECTED_TABLES` en `tests/helpers/` (oráculo literal independiente, no importado de `src`), retirar listas literales duplicadas, corregir la deriva de `docs/datos.md:127` (sync de `meta`).
13. **D3 limpieza** — quitar escrituras muertas `theme`/`palette` en `useTheme.ts:47,55`, dar dueño a `strideLengthCm` o retirarlo de `SYNCED`/`USER_META_KEYS`, documentar `migrationV23Dropped/Unresolved` como solo-escritura (o exponerlos en diagnóstico).
14. **D8/N8** — comentario de `backup.ts:90` (fecha UTC del nombre de archivo) y documentar la regla de bump manual de `SEED_VERSION` (`schema.ts:80`).

---

## 4. Qué NO conviene tocar (y por qué)

- **`factoryReset.ts:77-78` usando `db.tables` en runtime:** es deliberado y correcto (el comentario de `:33-34` y el test `factoryReset.test.ts:207-208` lo fijan: «nunca `ALL_TABLES`, que es del backup»). No sustituirlo por una lista manual; el wipe debe seguir siendo dinámico.
- **`migrationSnapshot.ts` abriendo la base en modo dinámico y usando `src.tables`/`source.tables`** (`:1-5,266-268,283-285,356-358`): evita importar el singleton `db` y migrar por accidente, y no se desactualiza al añadir tablas. Solo centralizar la apertura en `openDynamicDb` (D2), no cambiar el enfoque.
- **Hooks de sync y `markRestoreTransaction`** (`syncHooks.ts:16-30,33-60`): el comportamiento (no re-estampar `updatedAt` en migración/restauración, sí en edición normal) está cubierto por `restoreTimestamps.test.ts:37-68` y `restoreTimestampsEdges.test.ts:35-69`. Encapsular la marca en el puerto (D2/D5), no eliminar los hooks ni cambiar su semántica.
- **Diseño de `metaKeys.ts` (partición SYNCED/DEVICE + fail-closed `isSyncedMetaKey`)**: `metaKeys.test.ts:45-53` fija que una clave desconocida no sincroniza y que idioma/tema/seed/cohorte nunca viajan. Añadir constantes tipadas (D3), pero no derivar `synced` por defecto ni unificar las listas sin decisión de producto.
- **`EXCLUDED_TABLES`** (`identityMerge.ts:74-83`): `prs` es derivado y se reconstruye (`identityMergeApply.ts:73-76`), el catálogo (`exercises`, `papers`, `guides`) no se copia nunca, `exerciseAlias`/social están fuera de sync. Es política, no deuda.
- **`progressPhotos` fuera de sync y fusionado por `localDate|createdAt`** (`syncableTables.ts:2-3`, `identityMerge.ts:430-443`): decisión explícita del usuario («Todo menos las fotos, por ahora»).
- **`mealEntries` fuera de `PER_DAY_TABLES`** (`perDayTables.ts:2`): varias comidas el mismo día son hechos distintos; no «arreglar» la lista.
- **Que `MERGED_TABLES` incluya `activeProgram`, `exerciseNotes`, `progressPhotos`, `meta` aunque no sean `SYNCABLE`** (`syncableTables.ts:3-4`, `identityMerge.ts:66-69`): son singletons/claves naturales que se fusionan por clave, no por uid; no alinear ambas listas a ciegas.
- **Transacciones únicas de `exportBackup`/`importBackup` sobre `ALL_TABLES`** (`backup.ts:75-80,272`): la copia y la restauración son atómicas a propósito; no trocearlas.
- **`pinTelemetryConsent`/`parseTelemetryConsent`** (`backup.ts:173-200`) y el rechazo de `schemaVersion` futuro (`:153-160`): política de seguridad del backup, cubierta por `backup.test.ts:209-261`. Mantener.
- **El salto de `prs` y `achievementClaims` dentro del bucle de tablas de `importBackup`** (`backup.ts:282`): no es un olvido; se procesan aparte (reconstrucción y unión por `claimKey`).
- **`uid.ts` (`newUid` v7) y su uso único** (`uid.ts:21-56`, `syncHooks.ts:37`): generador centralizado; no reimplementar uuid en otros módulos.
- **Orden congelado de `performFactoryReset`** (`factoryReset.ts:97-139`): cubierto por `factoryReset.test.ts:129-142`; no reordenar pasos.
- **`EXPECTED_TABLES` como literal independiente en tests** (`backup.test.ts:99-130`, `factoryReset.test.ts:53-84`): es un oráculo; si se importa de `src` los tests se vuelven tautológicos. Compartirlo entre los dos tests, no derivarlo de la lista que prueba.
- **`domain/identityMerge.ts` sin imports de `data/`** (`domain -> data = 0` en el audit): cualquier registro de tablas debe inyectarse como política/tipos puros (D1), nunca importar `data/schema` desde `domain`.
- **`supplementRepo.seedPromise`** (`supplementRepo.ts:20-30`): idempotencia de siembra bajo StrictMode; conservar.
- **Asignación de ids por `nextId`** (`base.ts:18-26`): la política de ids (max+1) no es el problema; el problema es usarla fuera de una transacción (D6). No cambiar la política.
- **`docs/datos.md` (contrato de métricas)**: si se cambia una fórmula o dueño (p. ej. D7), se actualiza ese doc y su test en el mismo commit (regla 1 del propio doc).

---

## 5. Cobertura de specs y verificación de referencias

- **S1:** inventario completo de acoplamientos de datos con evidencia `path:line`, cuantificación y propuesta por hotspot (§1 y §2: D1–D10, más N1–N12 de acoplamientos que 06 no listó).
- **S2:** revisión read-only; el único archivo escrito es este documento; no se ejecutó build, tests ni comandos que cambien estado del repo; el análisis estático (y el script de verificación de citas) corrió desde un directorio de scratch en el directorio temporal del SO, fuera del repo.
- **S3 (documentar):** cubierta de facto por este documento; la tarea T1 pedía S1–S2 y T4 consolidará S1–S3.
- **Comprobación de citas:** se validó con un script (ejecutado desde el directorio temporal del SO, sin escribir en el repo) que todos los `path:line` y rangos `path:a-b` citados existen, están dentro del número de líneas de cada archivo y que los archivos citados existen. Resultado: **759 referencias comprobadas** (606 con archivo adjunto + 153 abreviadas `:NN`/rangos resueltas a su archivo de contexto), **1.034 números de línea/rango** verificados contra el total de líneas de cada archivo; **0 inválidas, 0 ambiguas**.
- **Estado del árbol al terminar:** `git status --short` muestra `?? docs/auditoria-2026-12/07a-acoplamiento-datos.md` (el único archivo escrito por esta tarea) y `?? 07b-acoplamiento-plataforma.md` / `?? 07c-acoplamiento-capas-y-features.md`, documentos de otros workers de la misma fase que no se tocaron.

