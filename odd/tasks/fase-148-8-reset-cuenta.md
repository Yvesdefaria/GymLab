# Fase 148.8 (parte local) — Restablecer la app cuando hay cuentas

Rama `feat/f148-8-reset-cuenta` (apilada sobre `feat/f161-wearables`). Detrás de `ACCOUNTS_UI_ENABLED = false`. Sin push ni merge sin OK del dueño. El borrado de la cuenta en la nube (`delete-account`, C14) queda fuera.

## Specs

- **S1** (decisión 2026-12-13, `PLAN.md` 148.8): el reset con cuenta borra «todo lo local del teléfono (base de la cuenta y su copia, base anónima `GymLabDB` y `GymLabBackup`, bases de otras cuentas) y cierra la sesión; la nube no se toca». Usuario: «si, borra todo y cierra sesion».
- **S2** (cambio del 2026-12-13): «el reset con cuenta primero sube a la nube lo que falte y **no borra hasta que la nube lo confirma**; sin red, avisa y no borra».
- **S3**: hoy no existe la subida (F150 U4/U7). Mientras no exista, con sesión abierta el reset **no borra nada** y lo dice. No se finge una confirmación: una cola vacía no prueba que la nube tenga los datos.
- **S4** (decisión 2026-12-27): datos sin subir de otra cuenta → «Avisar y dejar elegir»: «Dice que hay datos sin subir de otra cuenta; pide confirmar otra vez o cancelar para entrar con ella».
- **S5**: sin cuentas en el dispositivo (la app publicada hoy), el reset se comporta exactamente igual que antes.

## Reglas

- Orden: comprobar → (con sesión) subir y confirmar → cerrar sesión → borrar bases → borrar claves → recargar. Un fallo antes de borrar deja todo intacto y la sesión abierta.
- Bases a borrar: `GymLabDB`, `GymLabBackup` y todas las `GymLabDB__<uuid>` / `GymLabBackup__<uuid>` que existan, por enumeración; si el navegador no puede enumerar (`indexedDB.databases` ausente), por las cuentas conocidas en el dispositivo. Nunca bases ajenas a GymLab.
- Una base bloqueada por otra pestaña no puede dejar el reset colgado ni terminar como si hubiera borrado: se vacían sus tablas o se informa el fallo.
- Tras empezar a borrar, un corte (app cerrada) se completa en el arranque siguiente, antes de abrir ninguna base: nunca queda una cuenta a medio borrar visible.
- Claves: también `activeAccountId`, `deviceMetaCarried.*`, `sessionValidated.*` y la sesión de Supabase (web y Keystore en Android). Se conservan `sessionClockHighest`, `debug` y `devAccountsUi`.
- Cerrar sesión sin red borra igual la sesión local; no revoca en el servidor y no bloquea.
- «Sin subir» de otra cuenta = entradas en su `syncOutbox` o tombstones pendientes, o que nunca se haya sincronizado (`syncState` sin confirmación). Ante la duda, cuenta como sin subir.
- Los datos anónimos no llevan aviso extra: la confirmación normal ya dice que se borran.
- Nada se registra en telemetría con ids de cuenta.

## Tasks

- [x] T1 (S1–S5): borrado local completo, cierre de sesión, bloqueo con sesión y aviso de otra cuenta, con tests
- [x] T1b: el borrado incompleto no puede llevarse datos creados después (L6)
- [x] T1c: marca de borrado que resista un cierre inmediato en Android (D1), sesión del Keystore (D2) y menores de L8
- [x] T2: verificación independiente (riesgo ítem 1 y 2), web y emulador

## Log

- **L1** (2026-12-27): «ok, documenta lo ocurrido, y vamos a continuar por cuentas». Orden del handoff `odd/tasks/handoff-2026-12-22-cuentas.md`: primero 148.8 local.
- **L2** (2026-12-27): datos sin subir de otra cuenta → «Avisar y dejar elegir (recomendada)».
- **L3** (2026-12-28): T1 hecho en `722d4eee` (30 archivos, +3168/−90). Nuevos: `resetStorage.ts`, `resetUpload.ts`, `wipeDatabases.ts`, `resetRecovery.ts` (`src/data/maintenance/`), `accountDbInspection.ts`, `accountReset.ts`, `browserStorage.ts` (`src/data/`) y `ResetOtherAccountsSheet.tsx`. Con sesión abierta el reset no borra nada: el puerto de subida devuelve `unavailable` hasta F150 U4/U7. Único test previo modificado: `factoryResetReal.test.ts` (ahora las claves de cuenta se borran, S1). `maxEnLocaleKb` 126 → 127.
- **L4** (2026-12-28, incidente): dueño: «se quedo trabado? verifica el estado y los cambios , documenta lo ocurrido». Tras el commit, la limpieza `rm -rf …/AppData/Local/Temp/*/tmp.…` no terminó y el dueño cortó el turno. Un `ls` con el mismo comodín volvió a agotar 40 s, así que la causa es recorrer todo `Temp`, no el código. La verificación independiente (T2) no llegó a empezar. Sin pérdidas: el commit es anterior a la limpieza, árbol limpio, sin bloqueos de git ni procesos colgados. Regla: no usar comodines sobre `AppData/Local/Temp`; borrar por ruta exacta.
- **L5** (2026-12-28, comprobación tras el incidente, sobre `722d4eee`): 486 archivos, 3843 tests pasan, 1 omitido; `tsc`, lint, auditoría de arquitectura y build en 0; entrada 648.5/660 kB, EN 126.6/127 kB. Los e2e de reset pasaron en T1 y no se repitieron. **Falta T2**: hasta entonces 148.8 local no se da por cerrada.
- **L6** (2026-12-28, T2 parcial): dueño: «si , continua» y después «por que se cuelga el chat?». No estaba colgado: la verificación llevaba unos 40 min trabajando en primer plano (política de subagentes en segundo plano apagada), y eso ocupa el chat; se canceló a la 1:26. Se enciende con `/gentle:background-subagents enable` (lo hace el dueño).
  - Pasa: S5 idéntico a la versión anterior (web dev y producción); S1, S3 y S4 en web; cancelar deja todo byte a byte igual; cierre forzado en las 8 etapas → siempre borrado completo y los datos nuevos sobreviven; smoke 10/10.
  - **Defecto grave (abierto, T1b)**: si el borrado no puede completarse (base dañada o bloqueada por otra pestaña), el marcador queda puesto, la app arranca igual y lo que el usuario cree después **se borra en el arranque siguiente**, en bucle si la base sigue dañada. Contradice «nunca una cuenta a medio borrar visible» y pierde datos nuevos.
  - Defecto menor corregido: `test_factory_reset_cuenta.py` esperaba el texto anterior de `resetUploadUnavailable`.
  - Observación: si `localStorage` no deja listar claves, el reset ahora se niega sin borrar nada; antes borraba.
  - Sin verificar: emulador (la APK de prueba compila) y revisión de código (C).
- **L7** (2026-12-29): T1b corregido. Causa: una sola marca para todo el borrado; si una base fallaba, cada arranque repetía el borrado entero sobre los datos nuevos. Ahora:
  - `gymlab.resetInProgress` vale `1` solo mientras falta el borrado completo. Después guarda la lista JSON de lo que no se pudo borrar, y solo eso se reintenta.
  - La base que la app va a abrir nunca queda en la lista. Si no se pudo borrar, se conserva y el usuario puede repetir el reset.
  - Una base cuenta como borrada si sus tablas quedaron vacías, aunque otra pestaña impida borrar el archivo.
  - Una apertura que responde después del plazo ya no vacía nada (antes podía hacerlo con la app en uso).
  - Si falla antes de vaciar la base activa, se quita la marca y se informa. Si falla después, recarga y el arranque completa el resto.
  - Sesión segura de Android que no se pudo quitar: se reintenta, salvo que haya un ingreso posterior.
  - Aviso en Ajustes (`resetPendiente`): «Quedaron datos antiguos que no se pudieron borrar. GymLab lo vuelve a intentar cada vez que se abre.»
  - Pruebas: `resetCuentaPendiente.test.ts` y caso de cuenta dañada en `test_factory_reset_cuenta.py`. Test previo modificado: «informa el fallo si no puede vaciar una base de cuenta» mantiene la base abierta por otra pestaña, porque una base que no se vacía pero sí se borra ya no es un fallo.
  - Suite: 3915 bien, 1 omitida. **Falta T2** sobre este cambio: emulador y revisión independiente.
- **L8** (2026-12-29, T2 en emulador API 37 sobre `2d97d9ee`, 14 min de un límite de 45): **no se cierra**. Pasa: S5, S1 y S4 en Android; cuenta dañada con datos nuevos que sobreviven a 2 reinicios; sin ids de cuenta en registros; ningún camino borra datos creados después ni borra sin confirmar. Defectos:
  - **D1 (importante, Android)**: la marca de borrado en curso vive en `localStorage`, que el WebView escribe a disco cerca de 1 s después; IndexedDB persiste antes. Cerrando la app a 0,18, 0,38 y 0,69 s: bases borradas, pero sin marca, y vuelven objetivos, equipo y `gymlab.sessionValidated.<id>`. A 1,56 s, bien. No pierde datos nuevos.
  - **D2 (medio, inalcanzable con cuentas apagadas)**: un reset completado no quita la sesión del Keystore si `localStorage` no tiene marcas de cuenta (`reset.ts` solo cierra sesión si la detecta; `accountReset.ts:58-63`). En ese estado también se salta S3.
  - Menores, por lectura: `secure.keys()` e `indexedDB.databases()` sin plazo en el arranque; una apertura tardía sin cerrar en `accountDbInspection.ts:81-84`; una copia `GymLabBackup` pendiente podría borrar una copia posterior; el aviso de Ajustes no sale si solo queda pendiente la sesión.
  - Sin verificar: otras pestañas escribiendo durante el borrado, pulso y pasos en vivo (solo lectura de código), y si D1 existía antes de este cambio.
- **L9** (2026-12-29): «ok dale» a corregir D1 y D2 y repetir la prueba con 45 min de límite. T1c:
  - **D1**: `resetJournal.ts` guarda la marca también en IndexedDB (`GymLabReset`), escrita y confirmada antes de borrar. Fases: `wiping` (repetir el borrado entero), `settling` (terminado; localStorage quizá sin guardar) y `pending` (reintentar por nombre). Se quita 3 s después de arrancar. Un arranque tras cerrarse la app en `settling` limpia solo claves y recarga una vez; lo distingue de la recarga propia con sessionStorage, que no sobrevive al cierre. Si la marca no se puede escribir, no se borra nada.
  - **D2**: el reset quita siempre la sesión `sb-` del almacenamiento seguro; si falla, el arranque la reintenta.
  - Menores: plazo de 3 s para el almacenamiento seguro y para listar bases, cierre de aperturas tardías, y el aviso de Ajustes también sale si queda la sesión. Aceptado sin cambio: una copia `GymLabBackup` pendiente podría borrar una copia posterior; exige un fallo de disco y una actualización entre medio, y la copia no es la base de trabajo.
- **L10** (2026-12-29, verificación independiente de `e9a6416f`, 23 min): D1 y D2 **cumplen** en Android: 13 cierres forzados entre 0,05 y 8 s, los 13 borrados por completo, sin bucles y con los datos nuevos a salvo tras 2 reaperturas. Arranque normal sin base auxiliar y sin demora medible. Hallazgo nuevo, solo con un fallo provocado: si la marca quedaba en `settling`, otra pestaña u otro arranque borraba las claves creadas después (objetivos, equipo, ingreso). **Corregido**: el reset deja un sello con su id en localStorage (`gymlab.resetSeal`); se limpia solo si el sello falta, que es justo cuando lo escrito no llegó a disco. Ya no depende de sessionStorage. Además un reset nuevo espera al cierre del anterior. Pruebas: `resetCuentaDurable.test.ts` y `test_reset_journal_settle.py`. Falta repetir en Android sobre este cambio.
- **L11** (2026-12-29, verificación independiente de `8ff8cffc`, 23 min): **T2 cerrada, 148.8 local terminada**. Android: 6 cierres forzados más (0,28–3,06 s) borrados por completo; con la marca atascada en `settling`, los datos nuevos sobreviven a 2 reaperturas; dos resets seguidos con corte, bien. Aceptado: un objetivo escrito 0,2 s antes de matar la app se pierde, como cualquier escritura en ese margen; dos pestañas con un reset dentro de 3 s podrían quitar la marca. **Queda de 148.8**: subida previa (F150 U4/U7) y borrado de la cuenta en la nube (C14).
