# F150 U6 — Cuándo sincroniza y estado en «Más»
Rama `feat/f150-u6-disparadores` (sobre `feat/f150-u4-subida`). Contra Supabase local o simulado; el proyecto real no se toca. Todo detrás de `ACCOUNTS_UI_ENABLED = false`.
Diseño: `docs/specs/2026-12-22-sync-supabase-design.md` §4.5–§4.7 y fila U6 de §8. Boceto elegido: `Desktop/design/gymlab-sincronizacion/01-linea-en-mas.html`.

## Specs
- **S1** Disparadores (§4.6): al volver la conexión, al volver a primer plano (si pasaron ≥ 5 min), 5 s después de escribir (una ráfaga = un ciclo), cada 10 min con la app visible, y a mano. Mínimo 5 min entre ciclos automáticos; lo que llegue antes se junta en el siguiente, no se pierde. A mano corre siempre. Reintentos del motor (`nextAttemptAt`) también despiertan un ciclo.
- **S2** Un entreno activo aplaza todo y el ciclo corre al terminar (§4.5). A mano durante un entreno: «Se sincronizará al terminar tu entreno». El estado nunca aparece durante un entreno.
- **S3** Solo con sesión válida y con la base de esa cuenta abierta. Cambiar de cuenta, cerrar sesión, restaurar o reiniciar cancela lo programado y no arranca nada más; volver a entrar retoma.
- **S4** Nada se ejecuta, importa ni escucha con el interruptor apagado o sin sesión. Sin sondeo agresivo ni websockets. Dos pestañas no hacen dos ciclos a la vez.
- **S5** Línea en «Más», dentro del bloque de cuenta, según el boceto 01:
  - Todo subido: «Sincronizado hace 4 min» y «Sincronizar ahora».
  - En curso: «Sincronizando…» con barra.
  - Sin conexión: «Sin conexión» y «3 cambios guardados en este teléfono. Se subirán cuando vuelva la conexión.»
  - Error: «No se pudo sincronizar», «Reintentar» y «3 cambios guardados en este teléfono. Última vez: hoy, 09:12.»
  - Cambios `failed`: «2 cambios no se pudieron subir», «Siguen en este teléfono. Vuelve a intentarlo o guarda una copia.», «Exportar mis datos» y «Reintentar». «Reintentar» devuelve esos cambios a la cola; «Exportar mis datos» usa la copia que ya existe.
  - Primera vez, sin ningún ciclo todavía: estado propio, sin afirmar que está sincronizado.
  - Sin cambios pendientes no se dice «0 cambios». Singular y plural correctos. `es` y `en`, tokens del proyecto, áreas de 44 px, el cambio de estado se anuncia a lectores de pantalla sin repetirse cada minuto.
- **S6** Sesión caducada: sigue mandando el aviso de «Reconectar» que ya existe; no se duplica.
- **S7** Cuota llena (`quota_exceeded`): se muestra como error con los cambios guardados, sin prometer que se arreglará solo.

## Tasks
- [x] T1 programador de ciclos (S1–S4) · worker
- [x] T2 línea de estado (S5–S7) · worker, misma tanda
- [x] T3 dos navegadores reales contra Supabase local, cada estado visible y smoke · worker + padre

## Log
- **L1** (dueño, 2026-12-30): «Subir y seguir con U6 (recomendada)».
- **L2** (dueño, 2026-12-30): bocetos 01 «Una línea en Más» y 02 «Pantalla Cuenta» → «Una línea dentro de Más (recomendada)».
- **L3** (2026-12-30): T1 y T2 hechos (63 pruebas nuevas, 4218 en total). Decisiones: el mínimo de 5 min vale para todos los disparos automáticos; estado extra «Cambios sin subir» cuando hay cola y conexión; la cuota llena ofrece exportar y reintentar. La barra no muestra porcentaje porque el motor no sabe cuánto falta. Las simulaciones pesadas pasan de 40 a 12 semillas en la suite normal (vencían 60 s con carga); 150 con `CONV_LARGE=1`. Entrada para U7: `requestSyncNow()` en `data/sync/statusBus.ts`.
- **L4** (2026-12-31): T3 hecho. `tests/e2e/sincronizacion/test_sincronizacion_cuenta.py`: dos navegadores y un tercero nuevo con la misma cuenta contra Supabase local, entrando por la pantalla de acceso; 66 comprobaciones, dos veces seguidas; 0 peticiones fuera de este PC. Encontró y se corrigió, con prueba: al abrir con cambios pendientes no se programaba nada hasta 10 min; una bajada correcta borraba el error de subida; «Reintentar» no adelantaba la espera; recuperar un padre no despertaba la subida; si la app se cerraba a mitad de un ciclo, el siguiente no se reintentaba solo. Con la cuenta llena se siguen recibiendo cambios de otros teléfonos. En reposo: unas 7 peticiones por hora. Capturas en `Desktop/design/gymlab-sincronizacion/capturas/`. 4227 pruebas. Sin probar en Android.
- **L5** (2026-12-31): al mirar las capturas, dos errores de texto que las pruebas no veían: «Sincronizadohace» (el flex se comía el espacio) y «Siguen» con un solo cambio. Corregidos con prueba.
