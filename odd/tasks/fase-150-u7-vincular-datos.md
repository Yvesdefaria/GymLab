# F150 U7 + F148.6 — Llevar a la cuenta los datos que ya hay en el teléfono
Rama `feat/f150-u7-vincular` (sobre `feat/f150-u6-disparadores`). Supabase local; el proyecto real no se toca. Detrás de `ACCOUNTS_UI_ENABLED = false`. Riesgo **alto** (datos guardados).
Diseño: `docs/specs/2026-12-22-sync-supabase-design.md` §5; motor de unión: `docs/specs/2026-12-13-motor-identidad.md`; decisiones C1, C2, C5 y L9b. Boceto elegido: `Desktop/design/gymlab-vincular-datos/02-hoja-sobre-mas.html`.

## Specs
- **S1** Al iniciar sesión con datos de usuario en la base sin cuenta, la app **sigue mostrando esos datos** hasta que la persona decide. No se abre la base de la cuenta, no se sube ni se borra nada. Si cierra la app sin decidir, al volver sigue igual y se vuelve a preguntar. Durante un entreno no aparece.
- **S2** Cuenta vacía en el servidor: hoja «¿Guardar los datos de este teléfono en tu cuenta?» con recuentos reales («142 entrenos, 6 rutinas propias, 88 días de peso y 315 comidas.»; lo que sea 0 no se nombra) y «Las fotos se quedan en este teléfono.» solo si hay fotos. «Guardar en mi cuenta» y «Ahora no».
- **S3** Cuenta con datos: «Tu cuenta ya tiene datos», «96 entrenos en la cuenta, 142 en este teléfono.» y dos opciones: «Unir los dos» (marcada) «Tendrás los entrenos de la cuenta y los de este teléfono. Lo repetido no se duplica.» y «Usar solo los de la cuenta» «Los de este teléfono se guardan en una copia que puedes recuperar en Ajustes.». «Continuar» y «Ahora no». Nunca se une sin elegir.
- **S4** «Ahora no» (dueño): «Sigue como antes, sin entrar»: cancela el inicio de sesión, no cambia ningún dato y puede entrar otro día desde Más. Tocar fuera no cierra la hoja; Atrás equivale a «Ahora no».
- **S5** Copia de seguridad (dueño): «Sí, hasta que la persona la borre»: antes de mover nada se guarda y se comprueba una copia completa en el teléfono, con fotos. Aparece en Ajustes › Datos con descargar y borrar. Si no se puede guardar (sin espacio), no se mueve nada y se explica.
- **S6** Unir: todo o nada. Se conserva la hora original de cada registro, se comprueban los recuentos antes de dar el paso por hecho y las relaciones no se rompen. También pasan a la base de la cuenta los datos que **no** viajan (fotos, datos del reloj, ajustes del teléfono): solo se quedan en este teléfono, no se pierden. Si algo no se puede unir sin pérdida, no se cambia nada y sale «No se pudieron guardar en tu cuenta», «No ha cambiado nada: tus datos siguen en este teléfono, igual que antes.» con «Reintentar», «Exportar mis datos» y «Ahora no».
- **S7** Con datos en la cuenta: primero se descarga **todo**, después se une, y solo se sube lo que la unión escribió. Con la cuenta vacía se sube todo.
- **S8** Cerrar la app en cualquier punto (copia, descarga, unión, marcado, vaciado) nunca pierde ni duplica: al volver, sigue o queda como antes. La marca `gymlab.legacyLinked` y el vaciado de la base sin cuenta van juntos: nunca marca sin datos en la cuenta, nunca base vacía sin copia comprobada.
- **S9** Después de vincular, el teléfono se comporta como uno nuevo (L9b): cerrar sesión muestra solo la pantalla de acceso. Volver a entrar no repite la unión ni vuelve a subir. Otra cuenta en el mismo teléfono no ve ni recibe esos datos.
- **S10** Primera subida: la línea de Más muestra «Subiendo tus datos» y «3.200 de 10.400» con barra real; se puede seguir usando la app; se reanuda sola tras cerrar o perder la conexión; el cambio que se haga mientras sube también sube.
- **S11** Teléfono nuevo con cuenta con datos: descarga todo; mientras, la línea dice «Descargando tus datos». Las bases y activaciones de logros (`meta`) no se crean antes de terminar esa primera descarga (U4–U5 L9), y no se celebra historial.
- **S12** Sin conexión al decidir: no empieza; se dice que hace falta conexión y todo sigue como antes.

- **S13** Contadores de logros (`achievementCumulativeBase`, `achievementPrBase`, `achievementPolicyActivation`, `achievementClaimsActivatedAt`):
  - Son datos de la cuenta y viajan con ella (hoy son del teléfono: al cambiar de móvil o vincular se pierde el avance, 49 de 50 vuelve a 0, y los premios siguientes chocan con los ya ganados).
  - Cuenta vacía: pasan tal cual. Teléfono nuevo: llegan con la primera descarga.
  - Unir dos historiales: el avance sigue desde **el mayor de los dos**, sin sumar ni premiar de golpe: base nueva = total unido − max(avance del teléfono, avance de la cuenta), por logro y por ejercicio en `achievementPrBase`; las fechas de activación, la más reciente. Los premios ya ganados en ambos se conservan.
  - Vincular o descargar no celebra nada del pasado: lo que corresponda se guarda sin aviso. Lo que se gane después se celebra como siempre.

## Tasks
- [x] T1 motor: sonda, copia, unión, marcado, primera subida y reanudación (S1, S4–S12) · worker
- [x] T2 hoja, progreso y copia en Ajustes (S2–S6, S10–S12) · worker
- [x] T3a contadores de logros (S13) · worker
- [ ] T3c cierre de la app durante la unión (S8) y semilla 1433 · worker
- [ ] T3b navegador real con Supabase local, dos veces en verde · worker
- [ ] T4 verificación independiente (45 min de límite)
- [ ] T5 Android: vincular, cerrar a la fuerza y primera subida · padre

## Log
- **L1** (dueño, 2026-12-31): bocetos 01 «Pantalla completa» y 02 «Hoja sobre Más» → «Hoja sobre Más». «Ahora no» → «Sigue como antes, sin entrar (recomendada)». Copia local → «Sí, hasta que la persona la borre (recomendada)». GitHub → «Sí, y las siguientes también (recomendada)»: «Subo cada rama al cerrarla sin volver a preguntar; main solo con tu permiso».
- **L2** (2026-12-31): el PC se apagó antes de empezar T1; nada perdido. T1 hecho: máquina de estados con diario en IndexedDB (`GymLabLinkJournal`, tabla en el diseño §5.1), `src/data/legacyLink/`, `src/domain/legacyLink.ts`, `useLegacyLink()`. Cortada antes de cada paso, no pierde ni duplica. 4246 pruebas y 2 contra Supabase local. Pendiente de probar: «Usar solo los de la cuenta» y el proveedor de React; la copia guarda también las claves del navegador, pero restaurarla no las devuelve.
- **L3** (2026-12-31): T2 hecho. T3 en curso: el navegador destapó y se corrigieron, con prueba: borrador perdido con «Ahora no» tras un error, motor lanzado varias veces a la vez, subida pedida antes de estar listo el programador, total de subida mal contado, unión mientras se sembraba el catálogo y copia que no devolvía las claves del navegador. **Abierto**: cerrar la app durante la unión no termina al volver; celebraciones de logros viejos sobre «Subiendo tus datos». Al mirar lo segundo: los contadores de logros son del teléfono (`metaKeys.ts:109-112`) → S13. 4256 pruebas.
- **L4** (2026-12-31): se fue la luz antes de empezar T3a; nada perdido. T3a hecho: las cuatro claves de contadores viajan con la cuenta (15 claves permitidas en el servidor), unión según S13 en `domain/achievementCounterMerge.ts`, conflictos normales por logro y no por objeto entero, e historial guardado sin celebrar (`achievementSilentBefore`). 4276 pruebas, 198 pgTAP. Por aclarar: la semilla 1433 de convergencia contra SQL real falló una vez y pasó al repetir.
- **L5** (2026-12-31): T3c. Causa del cierre a mitad: al reabrir, el programador perdía los avisos que llegaban mientras su ciclo chocaba con el turno de 60 s de la app muerta, y la subida se quedaba en 0; corregido con prueba en `data/sync/scheduler.ts`. Semilla 1433: el reloj de Postgres en Docker/WSL retrocede hasta ~7,5 s; 60 repeticiones, 60 convergen; el modelo lo detecta y lo informa como entorno. Pendiente: la copia de seguridad se rinde a los 3 s en equipos lentos; repetir el navegador completo dos veces.
