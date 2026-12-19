# Sesiones paralelas — worktree aislado solo a pedido

> Extraído de `AGENTS.md` (Fase 160 T4). Rutas relativas a la raíz del repo (`ProyectoGymLab/`).

**Por defecto se trabaja en el directorio normal del repo** (`gymlab-app/` en el repo principal), sin worktree. El aislamiento con worktree se activa **solo cuando el usuario lo pide explícitamente** (p. ej. «multisesión», «sesiones en paralelo», «trabajá aislado»); en ese caso, esa fase o tarea va aislada **desde el minuto cero**.

Cuando hay varias sesiones activas, comparten el mismo worktree; sin aislamiento eso ya rompió cosas **reales** — no es teórico.

### Qué se rompe sin aislamiento

1. **El índice es compartido.** Si una sesión stagea sus archivos y otra corre un `git commit` sin rutas, **se barre lo stageado ajeno dentro de su commit**. Caso real (2026-09-17): el WP0b de F66/F67 (12 archivos, 415 líneas) terminó dentro de `430bcb4`, un commit cuyo mensaje dice «docs: spec de F69». El contenido quedó bien; la historia quedó **mal etiquetada**.
2. **El HEAD es compartido.** Un commit ajeno mueve el `base_tree` bajo tus pies e invalida cualquier candidato de review ya congelado.
3. **El candidato de review se contamina.** Con archivos ajenos sin commitear o stageados, el review evalúa una mezcla que nunca existió como unidad → **falsos positivos**. Caso real: un reviewer marcó como grave que el catálogo v2 no normalizara `equipment`, cuando la migración ya estaba commiteada **fuera de su ventana de evidencia**.

### La regla

- **Default: directorio normal del proyecto.** Una fase o tarea —simple o compleja— se trabaja en `gymlab-app/`, sin worktree.
- **Worktree aislado: solo a pedido explícito** de multisesión (p. ej. «multisesión», «sesiones en paralelo», «trabajá aislado») **→ desde el minuto cero.**
- **Primero mirar qué hay abierto**: `git worktree list` muestra los worktrees vivos, incluidos los que quedaron sin cerrar de fases anteriores. No sumar aislamiento nuevo sin mirar.
- **Ubicación: dentro del proyecto, en su propio directorio** — `.worktrees\<fase>` en la raíz del repo (`ProyectoGymLab`). **Nunca afuera del proyecto** (en el Desktop quedaban fuera del repo y fáciles de perder de vista). `.worktrees/` está en `.gitignore` y no se versiona.

El ciclo es un script del repo: **`scripts\worktree.ps1`**.

```powershell
# Desde la RAÍZ del repo (ProyectoGymLab):
.\scripts\worktree.ps1 open  <fase>   # crea .worktrees\<fase> + rama + junction; valida el ignore
.\scripts\worktree.ps1 close <fase>   # audita y limpia; si quedó algo importante, frena y lo muestra
```

Cada sesión corre su dev server, su review y su commit contra su propio `--cwd` (`.worktrees\<fase>\gymlab-app`).

**Es desde el minuto cero, no después:** migrar una sesión ya sucia obliga a commitear o stashear primero, y con escritores activos el `stash` es otra carrera.

Mientras se trabaje en el directorio compartido (el default), aplican las reglas de «Mientras no haya aislamiento».

### Mientras no haya aislamiento (sesiones ya corriendo)

- **Nunca** `git add -A`, `git add .`, ni `git stash`.
- Stagear **solo rutas exactas y nombradas**.
- **Commitear inmediatamente** después de stagear, sin dejar nada en el índice: el índice compartido es una ventana de exposición.
- Verificar con `git diff --cached --name-only` antes de cada commit que no haya archivos ajenos.

### Contratos de datos: un solo candidato

Un cambio que altera la **forma de un dato** (p. ej. `equipment` de string a array) y la migración de sus **consumidores** van **en el mismo candidato de review**. Partirlos hace que el reviewer vea media verdad y produzca hallazgos falsos. Caso real: `c58478a` (tipo + consumidores) quedó fuera del candidato de `404c9f4` (publicación), y el reviewer infirió un riesgo de consumidores **ya resuelto**.

### Ciclo de vida del worktree: abrir, trabajar, **mergear**, limpiar

Un worktree sin cierre es basura acumulada. El ciclo completo es este:

```powershell
# --- ABRIR (desde la RAÍZ del repo) ---
.\scripts\worktree.ps1 open <fase>
#   crea .worktrees\<fase> + la rama <fase> + junction de node_modules al de la principal,
#   valida que .worktrees/ esté ignorado y muestra los worktrees ya vivos.

# --- TRABAJAR: TODO corre con cwd en el worktree, nunca en el principal ---
#   dev server, tests, build, review y commits salen de .worktrees\<fase>\gymlab-app
#   El review se congela con --cwd apuntando al worktree.

# --- CERRAR (el orden importa) ---
# 1) En el worktree de la fase: ponerse al día con main ANTES de mergear
git -C .worktrees\<fase> rebase main
# 2) Desde el repo PRINCIPAL, con las demás sesiones IDLE:
git merge --ff-only <fase>
# 3) Audit + limpieza (si el audit no da vacío, FRENA sin borrar nada):
.\scripts\worktree.ps1 close <fase>
#   vacío → quita la junction, worktree remove, branch -d y prune
#   con algo importante → no borra NADA: avisar al usuario y documentar
```

**Ojo con el `node_modules` del worktree:** `git worktree remove` a mano **borra a través de la junction** y se lleva puesto el contenido real del otro lado (comprobado el 2026-09-27 con git 2.47). El script la quita primero con `rmdir` —que solo borra el link— y recién ahí remueve. No cierres a mano: usá `close`.

**Ojo con `cap sync` adentro del worktree:** `npm run android:sync` (y `npx cap sync android`) reescribe `android/capacitor.settings.gradle` —y a veces `android/app/capacitor.build.gradle`— con rutas hacia el `node_modules` REAL (el de la copia principal), porque resuelve la junction por su ruta real. Es ruido local de build: **no se commitea** — revertir esos archivos con `git checkout --` antes de commitear (comprobado en F111, 2026-09-27).

**El cierre se audita antes de borrar.** `close` corre los dos chequeos: `status --porcelain -uall` (¿quedó algo sin commitear?) y `git log main..<fase>` (¿hay commits sin mergear?). Audit vacío = no hay nada importante → el worktree se elimina (junction + worktree + rama + prune). Audit con contenido — archivos sin commitear, untracked que existen solo ahí (planes, notas, backups) o commits que no llegaron a `main` (p. ej. si el paso 2 falló) — = hay algo importante y **no se borra nada**: el script frena y lo muestra. **Avisar al usuario** qué quedó y por qué, **documentarlo** en el doc de la fase (`docs/archivo/plans/…`) y en Engram, y dejar el worktree y la rama en pie hasta resolverlo. Los ignorados (`node_modules`, `dist/`, `.tmp/`) no cuentan: no bloquean el cierre.

**Rebase + `--ff-only` en vez de `--no-ff`:** el historial de este repo es lineal, con un commit convencional por tarea. `--no-ff` metería el primer merge commit del repo y rompería esa lectura. El rebase va en la rama de la fase, que no está pusheada, así que no reescribe nada publicado.

**El merge toca `main`, y `main` es compartido.** Antes del paso 2 las otras sesiones tienen que estar **idle**: sin escritores activos y **sin nada stageado**. Si alguna dejó el índice sucio, `git merge` choca o —peor— se lleva puesto lo suyo. Es el mismo riesgo del índice compartido, ahora en el cierre.

**Si el merge falla o hay dudas:** no forzar, no usar `git merge -X` ni `--abort` a ciegas. El worktree de la fase conserva los commits intactos; se resuelve cuando las otras sesiones estén quietas.

**Nunca** `git worktree remove --force` con trabajo sin commitear adentro: eso sí borra de verdad.
