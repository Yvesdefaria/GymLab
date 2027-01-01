# Handoff 2026-12-22 — Cuentas, login, puerta y sincronización (EN PAUSA)
> Reemplazado por `handoff-2027-01-01-cuentas.md` (estado al 2027-01-01).

Trabajo pausado por el dueño: «documenta por donde nos hemos quedado y vamos a pausar de momento y seguir con otra tarea». Este documento dice dónde quedó todo y cómo retomarlo. **Todo lo de cuentas está detrás de `ACCOUNTS_UI_ENABLED = false`** (`gymlab-app/src/contracts/featureFlags.ts`): la app publicada no cambia aunque se haga merge.

## Ramas (apiladas, solo en la PC salvo las de Fase 160)

| Rama | Contenido | Subida | Doc de la tarea |
|---|---|---|---|
| `refactor/fase-160-ola3` | Saneamiento + Olas 1–3 + verificación pre-merge de cuentas | sí (origin) | `odd/tasks/fase-160-ola3.md`, `odd/tasks/verificacion-cuentas-pre-merge.md` |
| `feat/f148-7-ventana-legacy` | UI ventana legacy (avisos 90 días, solo lectura, login borrador) | no | `odd/tasks/fase-148-7-ventana-legacy-ui.md` |
| `test/e2e-saneamiento` | 45 e2e arreglados, `run_suite.py`, smoke, niveles de verificación en `AGENTS.md`, fix calendario | no | `odd/tasks/e2e-saneamiento.md` |
| `feat/f148-4-login` | Supabase `authRepo`, login enlace + código de 6 dígitos, sesión en Keystore, deep link `com.gymlab.app://auth-callback` | no | `odd/tasks/fase-148-4-login-supabase.md` |
| `feat/f149-puerta` | Puerta de arranque (sin sesión → login; red de seguridad S4) y revalidación de 30 días | no | `odd/tasks/fase-149-1-2-puerta-y-revalidacion.md` |
| `feat/f150-sync` (**HEAD**) | Diseño de sync + U1 servidor (`supabase/`, 113 pgTAP) + U2 base v25 + U3 cola local v26 + auditoría | no | `odd/tasks/fase-150-sync-diseno.md`, `docs/specs/2026-12-22-sync-supabase-design.md` |

Commits clave de `feat/f150-sync`: `c4768e5b` U1, `70a5d1bf` U2, `cbf76b47` pruebas extra U1, `a94b7a51` U3, `e75ae0e4` auditoría.

## Estado verificado (2026-12-22, auditoría L8 de `fase-150-sync-diseno.md`)

- vitest 438 archivos / 3527 passed (2 timeouts solo con la PC cargada); tsc, lint, audit, build y presupuesto OK (entrada 649,7/660 kB; **EN 117,7/118 kB, casi sin margen**); Android 145/0; e2e 106/108 (`test_calendario_nocturno` falla también en `main`, depende de la fecha).
- **Actualización real producción v21 → rama v26 en web y emulador: sin pérdida**; copia previa 21→26 completa; cola de sync vacía con el interruptor apagado.
- Login y logout reales en web probados por el dueño; puerta de arranque probada en incógnito.
- Supabase: proyecto `gymlab` (ref `dhcjhuenuvfjtkkqvbug`), cuenta `admin@gymlab.dev`; **U1 NO aplicado al proyecto real** (falta `npx supabase@3.8.0 login/link/db push`).

## Dónde retomar (orden recomendado)

1. **148.8 reset con cuenta (parte local)**: hoy borra solo la base activa (`src/data/maintenance/reset.ts:77-117`); debe borrar todas las bases/copias locales, marcas por cuenta y cerrar la sesión.
2. **148.7 gracia de 7 días + «Reintentar»** sin cablear (`src/hooks/useLegacyWindow.ts:21,43`).
3. **e2e de migración en CI**: llevar de v15→v18 a v21→v26 (`.github/workflows/ci.yml`).
4. **F150 U4 push y U5 pull/aplicar**, luego U6 disparadores/estado, U7 primera subida, U8 uso/purga/cuota/avisos, U9 dos dispositivos.
5. **148.6 adopción** («guardar los datos de este teléfono en tu cuenta»; escribe `gymlab.legacyLinked` y vacía la base anónima) — necesita mockups aprobados.
6. **Privacidad / Data safety / C13 titular / C14 `delete-account`** antes de encender el interruptor.

Lista completa de bloqueos para encender: `PLAN.md` Fase 148 «Antes de encender `ACCOUNTS_UI_ENABLED`».

## Pendiente del dueño

- SMTP propio (probablemente **Brevo**) y plantillas «Magic Link» / «Confirm signup» con `{{ .Token }}` (sin SMTP Supabase no deja editarlas; el código de 6 dígitos no llega).
- Redirect URL `com.gymlab.app://auth-callback` en Supabase › Authentication › URL Configuration.
- OAuth de Google (paso 5 de la guía).
- `npx supabase@3.8.0 login` para aplicar U1 al proyecto real.
- Aprobar textos pendientes (L6/L12 de 148.4, L5/L6 de 149).
- Decidir si se borra el archivo suelto `gymlab-app/Nuevo Imagen de mapa de bits.bmp`.

## Avisos para quien retome

- El emulador `Pixel_10` quedó con una APK debug firmada con otra clave: desinstalar `com.gymlab.app` antes del próximo `adb install -r`.
- Para probar cuentas en local: `npm run dev` y en la consola `localStorage.setItem('gymlab.dev.accountsUi','1')` (solo dev; producción lo ignora). Requiere `gymlab-app/.env.local` (lo crea el dueño; el agente no puede leer `.env*`).
- Supabase local: `npx --yes supabase@3.8.0 start`, `db reset`, `test db`, `stop` (Docker).
- El control de permisos del entorno bloqueó commits sin orden explícita en esta sesión; los commits de U1/U2 se hicieron con «commiteá U1 y U2 en la rama feat/f150-sync, no main no prod».


> **Retomado el 2026-12-27** en `feat/f148-8-reset-cuenta` (apilada sobre `feat/f161-wearables`). Punto 1 (148.8 local): código en `722d4eee`, falta la verificación independiente. Seguimiento: `odd/tasks/fase-148-8-reset-cuenta.md`.

> **Estado al 2026-12-29.** Hecho: 148.8 en el teléfono (verificado en Android, `fase-148-8-reset-cuenta.md` L11) y 148.7 gracia de 7 días (`fase-148-7-ventana-legacy-ui.md` L6, rama `feat/f148-7-gracia`). Orden que sigue: prueba automática de actualización v21 → versión actual en CI, F150 U4–U9 (subida y descarga; desbloquea el reset con sesión abierta), 148.6 adopción (mockups), borrado de la cuenta en la nube (C14) y textos de privacidad. Del dueño: configurar correo (SMTP y plantillas), Google y Supabase para la app. Ramas subidas a GitHub sin tocar `main`.
> **Prueba de actualización hecha (2026-12-29)**: `tests/e2e/migraciones/test_actualizacion_desde_publicada.py`, también en CI. Encontró que actualizar el catálogo borraba los ejercicios añadidos a rutinas predefinidas (afecta a la app publicada en cada cambio de `SEED_VERSION`); corregido en `reseeder.ts` con test. Comprobado que los números de rutinas, días y ejercicios del catálogo son los mismos en `main` y en esta rama. Sigue: F150 U4.
