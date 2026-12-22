# Verificación de lo de cuentas (F148) que se publica — condición del merge a `main`

Antes del merge de las ramas apiladas (`feat/logros-repetibles` → `chore/saneamiento-proyecto` → `refactor/fase-160-ola1..3`) a `main`, verificar a fondo el código de cuentas que se publica. El login con Supabase (148.4), la adopción (148.6), la ventana legacy (148.7) y el borrado (148.8) siguen en F148 y no frenan el merge. Solo lectura y tests; cualquier error encontrado se decide con el usuario antes de arreglarlo.

## Specs

- **S1** (L1) — «para poder hacer push y merge a main debemos terminar el apartado de cuentas y verificar que su funcionamiento es correcto, es importante en un paso tan importante, vamos con eso».
- **S2** (L2, alcance elegido) — «Verificar a fondo lo de cuentas que se publica (recomendada)»: «Migración v23 sin pérdida sobre bases reales y viejas, copias/restauración, cohorte, módulos de cuentas realmente inactivos y cerrar la duda del review (e). El login con Supabase sigue en F148 sin frenar el merge.»
- **S3** (regla de F148) — «Nadie pierde datos. Toda migración es aditiva, con export previo disponible y sin `clear()` de tablas de usuario fuera de un flujo confirmado.»

## Tasks

- [ ] T1 (S1, S2) — explore · mapa de lo de cuentas que entra en `main`: diff `origin/main..refactor/fase-160-ola3`, puntos de entrada de v23/copias/cohorte, módulos de cuentas alcanzables o no, tests existentes, rango del review (e)
- [ ] T2 (S2, S3) — verify · migración v23 sin pérdida: bases de versiones viejas (todas las versiones de esquema publicadas en `main`) → v23, conteos y contenido por tabla iguales, `uid` en cada fila, idempotencia, fallo a mitad
- [ ] T3 (S2, S3) — verify · copias `GymLabBackup` y restauración: copia previa a la actualización, restaurar y «Añadir copia», reset de fábrica
- [ ] T4 (S2) — verify · cohorte y módulos de cuentas inactivos: ninguna UI ni red de cuentas alcanzable en el build; sin Supabase en el bundle; cohorte correcta en nueva/legacy
- [ ] T5 (S2) — verify independiente · tramo del review (e) escalado (`a047faa4..0486c7cd`): buscar el hallazgo de causalidad desconocida y cerrarlo con evidencia
- [ ] T6 (S2) — prueba real: build de `refactor/fase-160-ola3` instalada sobre la versión de `main` en emulador con datos sembrados (actualización real), sin perder datos
- [ ] T7 (S1) — informe y decisión del usuario sobre el merge

## Log

- **L1** (usuario, 2026-12-22): «para poder hacer push y merge a main debemos terminar el apartado de cuentas y verificar que su funcionamiento es correcto, es importante en un paso tan importante, vamos con eso».
- **L2** (usuario, 2026-12-22): alcance «Verificar a fondo lo de cuentas que se publica (recomendada)».
