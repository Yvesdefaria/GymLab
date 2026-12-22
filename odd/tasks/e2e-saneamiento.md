# e2e en verde y verificación proporcional al riesgo (160.B)

Arreglar los 45 e2e que fallan desde antes (`PLAN.md` §160.P P1) y dejar una política de verificación por niveles para no correr todo en cada cambio. Rama `test/e2e-saneamiento` desde `feat/f148-7-ventana-legacy`. No se cambia comportamiento de la app: si un e2e revela un fallo real de la app, se reporta y se decide con el usuario.

## Specs

- **S1** (L1) — «si arreglalo y usa los necesarios para cada caso, si el caso amerita todos pues sin problemas pero si no es necesario es perdida de tiempo».
- **S2** (P1) — los 45 e2e de P1 pasan, agrupados por causa: selectores en español viejos y onboarding/modales que bloquean (helper común que fija idioma y completa el onboarding, o selectores por rol/`data-testid`); carrera de IndexedDB (esperar a que termine el sembrado); contenido o conteos que cambiaron (actualizar el test si cambió el producto, reportar si es fallo real); import roto `test_f158_claims`; simulación de chunk (correr contra build/preview).
- **S3** (S1) — conjunto e2e chico y estable («smoke») y una regla escrita de qué verificación corre según el riesgo del cambio.

## Tasks

- [x] T1 (S2) — worker A · helper común (idioma + onboarding + sembrado listo) y los e2e de selectores ES / onboarding-modales
- [x] T2 (S2) — worker B · e2e de carrera IndexedDB, contenido cambiado, import roto y chunk
- [x] T3 (S3) — parent · smoke e2e + niveles de verificación en `AGENTS.md`
- [x] T4 (S2) — corrida completa de e2e: 108/108 (o los restantes justificados)

## Log

- **L1** (usuario, 2026-12-22): «si arreglalo y usa los necesarios para cada caso, si el caso amerita todos pues sin problemas pero si no es necesario es perdida de tiempo, ademas refrescame que debo hacer en supabase detallado».
- **L2** (2026-12-22): los 45 de P1 arreglados sin tocar la app (`ef294459`): 23 por cambios intencionales del producto (commit citado en cada test), el resto selectores ES/onboarding, carrera de sembrado (`scripts/seed_ready.py`), import y modo preview. Helpers `scripts/app_boot.py` y `seed_ready.py`; runner `scripts/run_suite.py` (un servidor caliente; smoke en `smoke.txt`); niveles de verificación en `AGENTS.md` §3. Corrida completa: 107/108 en 28 min; el restante (`ui/test_info_tip_accessibility`) pasa solo y dentro del runner (2/2 tras mostrar errores y forzar UTF-8 en la salida). Error real de la app hallado y no arreglado: `MonthCalendar.tsx:145` usa la letra del día como `key` (en EN «T»/«S» se repiten → 4 errores de consola en `/calendario`).
