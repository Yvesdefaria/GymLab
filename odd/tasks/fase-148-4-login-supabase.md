# F148.4 — Login real con Supabase EU (detrás del interruptor apagado)

Implementa 148.4 de `PLAN.md` (manda el bloque «148.4 — Auth con Supabase EU» y `odd/tasks/fase-148-2-decisiones.md`). Proyecto Supabase `gymlab` (ref `dhcjhuenuvfjtkkqvbug`, Frankfurt) creado por el dueño; `gymlab-app/.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (publishable) verificado por el dueño. Todo detrás de `ACCOUNTS_UI_ENABLED = false`: la app publicada no cambia. Rama `feat/f148-4-login` desde `test/e2e-saneamiento`. Riesgo alto (item 2: credenciales/sesión; item 5: dependencia nueva): commits separados y verificador independiente.

## Specs

- **S1** (L1) — «listo, ya he podido poner todo, verificalo y si esta bien vamos con el siguiente paso». Verificación del dueño: «Clave: publishable OK», «Supabase responde: OK», «Email: True  Google: False  Confirmar email: True».
- **S2** (PLAN 148.4, subtarea 1) — «Cliente Supabase detrás de una interfaz de repositorio (`src/data/repositories/authRepo.ts`), siguiendo la regla de capas de `AGENTS.md`: la UI no importa Supabase directo.» Hacia afuera solo viaja `AuthSession`, nunca tokens (`AuthRepository` en `src/data/repositories/types.ts`).
- **S3** (PLAN 148.4, subtarea 0) — «si el inicio de sesión crea una cuenta nueva, avisar antes de seguir («Esta cuenta es nueva. Si ya usabas GymLab con otro correo o con Google, entra con ese») y mostrar siempre en «Más» con qué cuenta estás (correo y método).»
- **S4** (PLAN 148.4, subtareas 2 y 4; Q9) — proveedores: enlace por correo ahora; Google cuando el dueño cargue el cliente OAuth (hoy `Google: False`). Al iniciar sesión se abre `GymLabDB__<userId>` (ya hecho: `accountDb`, `activeAccount`, `accountSession.applySession` recarga solo si cambia la cuenta).
- **S5** (PLAN 148.4, subtarea 3) — «Sesión persistida en almacenamiento seguro (Keychain/Keystore vía plugin de Capacitor; en web, almacenamiento del SDK). El refresh token **nunca** en IndexedDB en claro.»
- **S6** (PLAN 148.4, Tests y Aceptación) — «interfaz con un fake; login → abre `GymLabDB__<id>`; logout → vuelve a la anónima sin borrar nada; credenciales nunca en logs ni telemetría.» «login y logout funcionan en web y en el emulador, y la base de cada cuenta queda aislada.»

## Tasks

- [ ] T1 (S2, S6) — worker · dependencia `@supabase/supabase-js` + `authRepo` Supabase detrás de `AuthRepository` + cliente perezoso (fuera de la entrada) + tests con fake · commit propio (riesgo ítems 2 y 5)
- [ ] T2 (S3, S4, S6) — worker · login por enlace de correo en la pantalla borrador, aviso de cuenta nueva, «Más» muestra la cuenta, logout · commit propio
- [ ] T3 (S5) — decisión del dueño: plugin de almacenamiento seguro en Android; luego worker
- [ ] T4 (S6) — verificación: verify independiente + prueba real con `admin@gymlab.dev` en web (y emulador tras T3)

## Log

- **L1** (usuario, 2026-12-22): «listo, ya he podido poner todo, verificalo y si esta bien vamos con el siguiente paso»; salida de su verificación: URL ok, «Clave: publishable OK», «Supabase responde: OK», «Email: True  Google: False  Confirmar email: True».
