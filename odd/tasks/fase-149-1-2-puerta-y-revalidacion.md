# F149.1 puerta de arranque y F149.2 revalidación de la sesión (detrás del interruptor apagado)

Implementa 149.1 y 149.2 de `PLAN.md` (bloque «Fase 149»; lee también `odd/tasks/fase-149-offline-real.md` y C1/C5/C7 de `odd/tasks/fase-148-2-decisiones.md`). Login real disponible por enlace de correo (`odd/tasks/fase-148-4-login-supabase.md`). Todo detrás de `ACCOUNTS_UI_ENABLED = false`: la app publicada no cambia. Rama `feat/f149-puerta` desde `feat/f148-4-login`.

## Specs

- **S1** (L1) — «F149.1 puerta de arranque y luego 149.2 (recomendada)»: «Sin sesión → login; con sesión → tu base sin red; revalidación de 30 días. Detrás del interruptor apagado.»
- **S2** (PLAN 149.1) — «con sesión local válida, la app abre sin red y usa la base de la cuenta (C1). Sin sesión: cohorte `new` → login; cohorte `legacy` → app normal (148.3).» Precisión del usuario (L9b de 148.4): «si cierras sesion entonces solo ves login, excepto las cuentas legacys como ya hemos visto antes, que van a tener un periodo de gracia, pero una vez que ya vinculen su cuenta con los datos de la app , el comportamiento sera como el de alguien normal nuevo».
- **S3** (PLAN 149.1, cableado 148.3) — «en el primer arranque del release F148, llamar `accountCohortRepo.decideOnce(new Date(), <versión de la app>)` **después** de abrir Dexie y antes de decidir qué pantalla mostrar.»
- **S4** (PLAN 149.1, red de seguridad) — «en cada arranque sin sesión, recalcular `hasUserData(await accountCohortRepo.snapshot())`; si da `true`, **nunca** mostrar un login bloqueante aunque la cohorte guardada diga `new`. Test explícito de ese caso.»
- **S5** (PLAN 149.1, tests) — «arranque sin red con sesión válida, con sesión vencida y sin sesión; cada cohorte ve lo que corresponde.»
- **S6** (PLAN 149.2) — «ventana de 30 días desde la última validación online, aviso a los 7 días y flujo de reconexión que no borra nada. Vencida la ventana sin red, la app queda en solo lectura (nunca pierde datos).» Tests: «bordes 23/30 días, cambio de zona horaria, revalidación exitosa que reinicia la ventana.» Requisito: «con el reloj atrasado, una sesión vencida vuelve a quedar vigente … guardar la hora más alta observada y usar `max(ahora, hora más alta vista)`» (`observeNow` de `src/data/sessionClock.ts`).

## Tasks

- [ ] T1 (S2–S5) — worker · puerta de arranque + cableado de cohorte + red de seguridad · commit propio (riesgo ítem 1/2: decide qué base se abre y puede bloquear la app)
- [ ] T2 (S6) — worker · revalidación de 30 días cableada a la sesión real, aviso y solo lectura al vencer · commit propio
- [ ] T3 (S1–S6) — verify independiente + prueba real web con el interruptor DEV

## Log

- **L1** (usuario, 2026-12-22): con el SMTP en pausa, elige «F149.1 puerta de arranque y luego 149.2 (recomendada)».
