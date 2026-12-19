# F116 follow-up — equipo real de los ejercicios "peso corporal"

**Objetivo:** corregir las 12 filas que declaraban solo `peso corporal` y en realidad exigen barra de dominadas, barras paralelas, banco o cajón. Con F116 (`peso corporal` siempre disponible) esas filas se volvían visibles/prescribibles para cualquiera con equipo no vacío.

**Decisión del usuario:** agregar categorías específicas (recomendado) en lugar de reutilizar `barra`/`otro`.

## Cambios

- **Tokens nuevos** en `EQUIPMENT_OPTIONS` + labels ES/EN + iconos:
  `barra de dominadas` (Pull-up bar), `barras paralelas` (Dip bars), `cajón` (Plyo box / step).
- **12 filas corregidas** (conservan `peso corporal` + el soporte real):
  - `barras paralelas`: 5 `fondos-en-paralelas`, 1196 `dips-triceps-version`.
  - `barra de dominadas`: 7 `dominadas`, 38 `hanging-leg-raise`, 1149 `chin-up`, 1283 `gorilla-chin-crunch`, 1296 `hanging-pike`, 1792 `v-bar-pullup`, 1807 `wide-grip-rear-pull-up`.
  - `banco`: 1064 `bench-jump`, 1252 `flat-bench-leg-pull-in`.
  - `cajón`: 1742 `step-up-with-knee-raise`.
- **Catálogo runtime:** `exercises-v10.json` regenerado; `CATALOG_VERSION = 'v10'`.
- **Reseed:** `SEED_VERSION` 32 → 33 (las instalaciones existentes re-siembran y ven el equipo corregido).
- **Precache PWA:** `exercises-v8.json` y `exercises-v9.json` se **excluyen del precache** (`globIgnores`) y quedan en disco como rollback; solo v10 se precachea. Comentario de `vite.config.ts` actualizado.
- **Tests:** nuevas aserciones de los 12 equipos y de que, con solo `peso corporal`, `filterExercises` ya no los ofrece; whitelist de `bancoTagging` ampliada con `bench-jump` y `flat-bench-leg-pull-in` (exigen banco libre).

## Verificación

- `npx tsc -b`: OK.
- `npm run build`: OK.
- `npm test`: **2524 passed + 1 skipped (2525)**.

## Notas

- `Gimnasio` (preset del onboarding) deriva de `EQUIPMENT_OPTIONS`, así que ahora incluye los tres tokens nuevos.
- Usuarios existentes que tenían solo `barra`/`máquina` dejarán de ver dominadas/fondos hasta declarar el soporte; es el comportamiento buscado.
- Rollback: `git` conserva v8/v9; el seed embebido sigue funcionando sin JSON.
