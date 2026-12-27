# Fase 161 — Wearables: datos del reloj por Health Connect (A) y pulso en vivo (B, después)

Rama `feat/f161-wearables` (apilada sobre `feat/f150-sync`, para no chocar versiones de Dexie). Sin push ni merge sin OK del dueño.

## Specs

- **S1**: «hay un apartado de reloj inteligente, que dice coming soon, vamos a intentar hacer funcionar esa parte de la app, para que sea capaz de conectar con ese tipo de dispositivo».
- **S2**: «empieza por los relojes normales, apple para despues, si es lo mismo hazlo a la vez». Elegido: «Dejar el código compartido listo»; la pantalla sigue diciendo «pronto» para Apple hasta probarlo con Mac y iPhone.
- **S3**: alcance elegido «A primero, B después»: A = leer Health Connect; B = pulso en vivo por Bluetooth (0x180D) durante el entreno.
- **S4**: datos elegidos: «Entrenos con pulso y calorías», «Pulso en reposo del día», «Sueño».
- **S5**: reloj de prueba: «no recuerdo la marca, fue un reloj inteligente sin marca de amazon» ; app: «fitcloudpro».
- **S6**: entrenos del reloj sin pareja: «Solo verlos en Wearables»; «No cuentan para racha, logros ni historial; evita duplicados».
- **S7**: sueño y pulso en reposo: «De momento solo mostrarlos»; la puntuación de recuperación sigue igual.

- **S8**: mockup elegido «01 · Última sesión primero»; 04 (pulso en el detalle de sesión) y 05 (conexión) van con él. Fuente: `Desktop/design/gymlab-wearables/` (fuera del repo).
- **S9**: «no debe ser cualquier reloj en cualquier android?» → sí: ninguna lógica depende de una marca o app concreta; vale cualquier origen que escriba en Health Connect, también uno desconocido. FitCloudPro es solo el reloj de prueba. Los nombres de paquete solo sirven para mostrar la etiqueta.

- **S10** (pulso en vivo, decisiones del dueño): «Solo con GymLab en pantalla» (sin servicio en segundo plano; al volver se reconecta y queda un hueco); «Sí, guardarlo» (en la sesión al terminar; con datos también en Health Connect gana la fuente más completa, sin mezclarlas); Android 8 a 11: «Buscador del sistema» (sin permiso de ubicación).

## Diseño (aprobado 2026-12-22)

- Lectura con plugin Kotlin propio (`GymLabHealthPlugin`), detrás de una interfaz compartida: `capacitor-health` no trae sueño ni pulso en reposo, omite en silencio los datos sin permiso y no pagina. iOS necesitará su propio lector Swift; hoy no tiene HealthKit enlazado.
- Permisos parciales admitidos; dato ausente = estado explícito, nunca 0.
- **Pulso de la sesión**: se calcula con las muestras de `HeartRateRecord` entre `startedAt` y `finishedAt` del `Workout` (medio, máximo, curva). No depende de que el reloj escriba un entreno: FitCloudPro no lo declara. `workouts` no se modifica.
- Si además hay `ExerciseSessionRecord` que solapa, aporta calorías; los que no solapan se listan solo en Wearables (S6).
- Pocas muestras en la sesión (relojes que miden cada varios minutos): mostrar cuántas hubo; sin muestras, estado vacío explícito.
- Pulso en reposo solo si la app lo escribe; no se estima.
- Calorías del reloj separadas de las estimadas por pasos.
- Tablas nuevas (Dexie v27) en `TABLE_POLICY` y en la copia de seguridad; primer rango 30 días.
- Antes de publicar: política (app y web), Data safety y declaración de Health Connect; el inglés tiene ~0,3 kB libres de 118 kB.

## Tasks

- [x] T1 (S1–S5): mapa del código, compatibilidad por marca y diseño aprobado por el dueño
- [x] T2 (S1–S7): mockups en `Desktop/design/gymlab-wearables/` (fuera del repo, donde los sirve el canvas) (pantalla Wearables y bloque de pulso en el detalle de sesión)
- [x] T3 (S1, S4): lectura nativa Android — plugin Kotlin, manifest, contrato nativo, tests
- [x] T4 (S4, S6, S7): dominio, puente TS, Dexie v27 y servicio de sincronización, tests
- [x] T5 (S2, S6, S8): pantalla Reloj, conexión y bloque de pulso en el detalle; i18n; e2e (depende de T4)
- [x] T6: política en la app y web, Data safety, declaración de Health Connect, PLAN (depende de T5)
- [x] T7: prueba en emulador con datos de Health Connect + verificación independiente (depende de T3–T5)
- [x] T7b: corregir los cinco hallazgos de T7 (ver L8) y repetir solo esas pruebas
- [x] T8a (S3, S9, S10): mockups del pulso en vivo aprobados por el dueño
- [x] T8b: plugin Kotlin propio (0x180D/0x2A37), servicio TS, interfaz, guardado al terminar, textos legales
- [x] T8b-fix: corregir los hallazgos de T8c (L13)
- [x] T8c: verificación (transporte simulado; Bluetooth real solo con un reloj físico)
- [x] T9b (S3, S9): ofrecer los dispositivos ya conectados al vincular (ver L16, L17)
- [x] T9c: verificación independiente de T9b y verlo en el teléfono del dueño
- [x] T9 (S5): prueba con el teléfono y el reloj reales del dueño (app aparte `com.gymlab.app.f161test`, nunca `com.gymlab.app`)

- [ ] T10 (S5): sueño, pulso en reposo y medición automática con el EF18; desinstalar la app de prueba

## Contrato nativo (T3 lo implementa, T4 lo consume)

Plugin Capacitor existente `GymLabHealth`. Tiempos en epoch ms. Nunca rechaza por falta de permiso: responde `granted: false` con lista vacía. Un fallo de lectura real sí rechaza. Todas las lecturas paginan hasta el final.

- `getWearableStatus()` y `requestWearablePermissions()` → `{ available: boolean, granted: { heartRate, sleep, restingHeartRate, exercise, calories: boolean } }`. `request` abre un solo diálogo con lo que falte; cancelar no es error.
- `readHeartRate({ startMs, endMs })` → `{ granted, samples: { t, bpm, source }[] }`, orden ascendente.
- `readSleep({ startMs, endMs })` → `{ granted, sessions: { id, startMs, endMs, asleepMinutes, source }[] }`; `asleepMinutes` descuenta los tramos despierto cuando hay fases; sin fases = duración.
- `readRestingHeartRate({ startMs, endMs })` → `{ granted, records: { t, bpm, source }[] }`.
- `readExerciseSessions({ startMs, endMs })` → `{ granted, sessions: { id, startMs, endMs, type, title: string|null, calories: number|null, source }[] }`; `type` es una cadena estable en minúsculas (`walking`, `running`, `strength_training`, …, `other`); `calories` null si falta permiso o dato.
- `getSourceLabels({ sources: string[] })` → `{ labels: Record<string, string> }`; si el paquete no es visible devuelve el propio nombre de paquete.

## Reglas de datos (T4)

- Nunca se mezclan ni suman orígenes: por sesión gana el origen con más muestras; por noche, el sueño más largo; empate → orden alfabético del paquete.
- Noche = fecha local del despertar. Pulso en reposo del día = último registro del día.
- Curva con ≥ 10 muestras y al menos 1 cada 5 min de media; si no, `sparse` (puntos). Se guardan como mucho 120 puntos por sesión; medio, máximo y cantidad se calculan antes de reducir.
- Un entreno del reloj está asociado si solapa ≥ 50 % de la duración del más corto con un `Workout` terminado; si no, va a «Entrenos solo del reloj». Nunca crea ni cambia filas de `workouts`, rachas o logros.
- Calorías de un entreno: solo registros del mismo origen con ≥ 50 % de su duración dentro de la sesión, prorrateando lo que sobresale; si los aceptados cubren < 80 % de la sesión, `null`. Un total diario nunca se reparte.
- El mismo entreno escrito por dos apps (solape ≥ 50 % del más corto, orígenes distintos) se lista una vez: gana el que trae calorías; empate → orden alfabético del paquete.
- Al combinar una copia, los días del reloj se fusionan por grupo (sueño, pulso en reposo): un grupo ausente nunca borra el que existe. El pulso de un entreno inexistente no se importa.
- El tope de 12 h limita la lectura de pulso, no la asociación de un entreno del reloj.
- Las tablas nuevas son solo del dispositivo + copia de seguridad: **no** entran en la sincronización con Supabase (datos de salud).
- Primera lectura 30 días; luego incremental releyendo los últimos 3 días (los relojes escriben con retraso). Idempotente: releer lo mismo no escribe.

## Pulso en vivo (T8b)

- **S11**: mockup elegido «06 · En la cabecera»; 09 (vincular) va con él. Sin dispositivo vinculado la sesión queda igual que hoy.

### Contrato nativo: plugin nuevo `GymLabHeartRate`

Sin eventos: la app consulta. Nunca expone la dirección MAC. No rechaza por permiso, Bluetooth apagado ni cancelación; un fallo inesperado sí rechaza.

- `getLiveStatus()` → `{ supported: boolean, bluetoothOn: boolean, permission: boolean, device: { name: string } | null, state }`; `state` = `idle | connecting | connected | lost | noHeartRate` (`noHeartRate`: el dispositivo no ofrece 0x180D; no reintenta hasta un `startLive` nuevo o volver a vincular).
- `pairDevice({ showAll: boolean })` → `{ result, device: { name } | null }`; `result` = `paired | cancelled | notFound | bluetoothOff | locationOff | permissionDenied | unsupported`. `showAll: false` filtra por el servicio 0x180D.
- `listConnectedDevices()` → `{ permission: boolean, bluetoothOn: boolean, devices: { ref: string, name: string, heartRate: 'yes' | 'no' | 'unknown' }[] }`. Dispositivos BLE que ya tienen conexión abierta en el teléfono (`BluetoothManager.getConnectedDevices(GATT)`), sin escanear. Pide `BLUETOOTH_CONNECT` si falta, igual que `pairDevice`; denegado → `permission: false` y lista vacía. Comprueba 0x180D reutilizando la conexión abierta (conectar, leer servicios, cerrar): como mucho 5 dispositivos, 3 s cada uno; si no se pudo comprobar, `unknown`. Solo lee: no se suscribe ni escribe. `ref` es opaco y vale solo en este proceso; nunca la dirección. `name` puede ser `''`.
- `pairConnected({ ref })` → `{ result, device }`; `result` = `paired | notFound | bluetoothOff | permissionDenied`. Guarda ese dispositivo sin asociación del sistema; a partir de ahí funciona igual que uno vinculado con el buscador.
- `unpairDevice()` → `{ device: null }`: desconecta, olvida el dispositivo y su asociación, y vacía el búfer.
- `startLive()` / `stopLive()` → `{ state }`. Idempotentes. Entre ambos reintenta la conexión con espera creciente; con la actividad en pausa se desconecta y al volver reconecta (S10).
- `readLive({ afterSeq: number })` → `{ state, samples: { seq, t, bpm }[] }`; búfer nativo acotado, `seq` creciente durante el proceso. Se descartan 0 lpm, valores fuera de 25–250 y muestras con contacto detectado como ausente.

### Reglas

- Vincular con `CompanionDeviceManager` en todas las versiones; permisos: solo `BLUETOOTH_CONNECT` (12+) y `BLUETOOTH` con `maxSdkVersion=30`. Ningún permiso de ubicación ni `BLUETOOTH_SCAN`. `uses-feature` de Bluetooth y companion con `required=false`.
- **Ya conectados primero** (T9): un reloj conectado a su propia app deja de anunciarse y no sale en la búsqueda, ni con «Mostrar todos». Al tocar «Vincular dispositivo»: (1) si algún dispositivo ya conectado comparte el pulso o no se pudo comprobar, se ofrece por su nombre, con «Buscar otro dispositivo» debajo; (2) si hay conectados pero ninguno lo comparte, se dice con su nombre («EF18 está conectado a tu teléfono, pero no comparte el pulso por Bluetooth.») y se ofrece «Buscar otro dispositivo», sin abrir una búsqueda vacía; (3) si no hay ninguno, o falla la comprobación, se abre la búsqueda como hasta ahora.
- La búsqueda del sistema lista todos los que coinciden; nunca impone el primero.
- Un dispositivo sin nombre se muestra como «Dispositivo sin nombre» y cuenta como vinculado; nunca se enseña su dirección.
- Se conecta solo con un entreno activo a la vista (o en la pantalla Reloj para probar); al salir, terminar o descartar se detiene.
- Sin muestras durante 10 s → «—» y «Sin señal»; nunca se muestra un número viejo.
- «Sin señal» manda sobre «conectando»: pasados 10 s sin muestras se ve «—» aunque el plugin siga reintentando. «Conectando» solo antes de la primera muestra y durante 10 s como mucho.
- Sin entreno activo no hay indicador en la cabecera.
- Dispositivo sin pulso: se dice claro («Este dispositivo no comparte el pulso») y se ofrece vincular otro.
- Cancelar la búsqueda muestra también la ayuda para cuando el reloj no aparece.
- Las calorías se atribuyen a la app que las escribió, nunca a «Bluetooth».
- El valor por segundo solo vuelve a pintar el indicador, no la página.
- Las muestras del entreno en curso sobreviven a que Android cierre la app; se descartan al descartar el entreno y nunca pasan a otro.
- Al terminar se guarda en `workoutHeartRates` con `source: 'live:bluetooth'`, sin MAC ni nombre del dispositivo. Entre fuentes gana la que cubre más minutos distintos de la sesión (no la que tiene más muestras); empate → más muestras. Nunca se mezclan.
- La curva se corta donde faltan más de 2 min de datos en vivo; el hueco no se une con una línea.
- El restablecimiento de fábrica también desvincula.
- Un fallo del Bluetooth nunca bloquea ni retrasa guardar el entreno.

## Log

- **L1** (2026-12-22, pedido original): «hay un apartado de reloj inteligente, que dice coming soon, vamos a intentar hacer funcionar esa parte de la app, para que sea capaz de conectar con ese tipo de dispositivo, empieza por los relojes normales, apple para despues, si es lo mismo hazlo a la vez»
- **L2** (2026-12-22, respuestas): A primero, B después; los tres datos; reloj Xiaomi/Amazfit/Huawei/Realme u otro; Apple: código compartido listo.
- **L3** (2026-12-22, respuestas): reloj «no recuerdo la marca, fue un reloj inteligente sin marca de amazon»; sin pareja → solo verlos en Wearables; recuperación → de momento solo mostrarlos.
- **L4** (2026-12-22): dueño: «fitcloudpro». Evidencia: su política (19-12-2025, https://fitcloud.pro/fitcloudpro-privacy) dice que escribe en Health Connect «steps, sleep, heart rate, blood pressure, blood oxygen, body temperature, and other data types»; no nombra entrenos, pulso en reposo ni calorías. Un usuario de Home Assistant (oct-2025) reporta que el pulso llega de forma esporádica. Falta comprobarlo en el teléfono del dueño.
- **L5** (2026-12-22): mockups en `Desktop/design/gymlab-wearables/`: 01-ultima-sesion (recomendado), 02-noche-primero, 03-que-llega, 04-detalle-sesion y 05-conexion (comunes a las tres). Sin desborde a 360 px. Falta que el dueño elija.
- **L6** (2026-12-22): dueño elige «01 · Última sesión primero (recomendada)». Decisiones técnicas: contrato nativo propio y tablas de salud fuera de la sincronización con Supabase.
- **L7** (2026-12-22): dueño: «pero vamos a hacerlo para fitcloudpro? no debe ser cualquier reloj en cualquier android? o se van sumando opciones hasta cubrir todo?» → S9.
- **L8** (2026-12-24, verificación T7 sobre `7f67fbb8`): emulador E2E con app falsa desconocida, migración v26→v27 idéntica en 33 tablas, 3649 tests, 159 Gradle, smoke 10/10 y logros 8/8. Bloqueantes: calorías diarias atribuidas a una caminata; «Añadir» copia borraba el sueño. Avisos: pulso huérfano al combinar, entreno duplicado por dos apps, tope de 12 h aplicado a la asociación. Se corrigen los cinco (T7b). El presupuesto EN 118→123 lo decidió el agente por los textos nuevos; el dueño no lo pidió.
- **L9** (2026-12-24): commits: T3 `c27bc9cc`, T4 `4881e1fc`, T5 `8f6c0929`, T6 `7f67fbb8`, T7b `a4db2f51` + arreglo de duplicados encadenados. Reverificación en emulador: los cinco hallazgos corregidos; apareció un sexto (un entreno real podía ocultarse al fundir tres solapados), corregido con test de regresión y sin repetir el emulador. Final: 453 archivos / 3673 tests, 166 Gradle, auditoría, build y presupuesto OK. **Pendiente**: reloj real del dueño (FitCloudPro), exportar/importar por la pantalla del teléfono, declaración de Play y política pública antes de publicar, T8.
- **L10** (2026-12-24): «tu sigue con tu trabajo» → T8. Decisiones en S10. Técnica: vincular con `CompanionDeviceManager` en todas las versiones (evita ubicación y `BLUETOOTH_SCAN`; solo `BLUETOOTH_CONNECT` en Android 12+), plugin propio en vez de `@capacitor-community/bluetooth-le` porque su manifest añade ubicación.
- **L11** (2026-12-24): mockups del pulso en vivo en `Desktop/design/gymlab-wearables/`: 06 cabecera (recomendado), 07 contadores, 08 descanso; 09 vincular, común. Falta que el dueño elija.
- **L12** (2026-12-24): dueño elige «06 · En la cabecera (recomendada)».
- **L13** (2026-12-25, T8c sobre `14f9e32f`, emulador API 37 con periférico BLE virtual Bumble 0.0.236 por netsim): bloqueantes: `readLive` rechazaba siempre (`call.getLong` no acepta enteros JSON cortos, `GymLabHeartRatePlugin.kt:224`); «conectando» tapaba «sin señal». Menores: botón muerto en la cabecera tras terminar; «Dispositivo vinculado.» seguía tras desvincular. Avisos a corregir: dispositivo sin pulso, ayuda al cancelar, reloj del teléfono atrasado descarta muestras, RR mal formado descarta el pulso, calorías atribuidas a Bluetooth. Con la línea corregida en una copia pasaron conexión, reconexión, segundo plano, cierre forzado, guardado, descarte y restablecimiento. `test_session_share_layout` ya fallaba en `bb09b459`.
- **L14** (2026-12-25, T8c repetido sobre `7556b0ff` sin parchear): todos los hallazgos corregidos, sin defectos nuevos; la numeración que reinicia tras `am kill` no pierde muestras. 3784 tests (un timeout de `repositoriesFacades` con el emulador arrancando; solo, pasa), 218 Gradle. Commits T8: `ae7e81b8`, `14f9e32f`, `7556b0ff`. Sin verificar: Android 8–11 (no hay AVD) y reloj real. Avisos menores aceptados: «Dispositivo vinculado.» casi no se ve; «Vincular otro dispositivo» desvincula y pide un segundo toque; reloj atrasado + cierre forzado pierde muestras hasta alcanzar la hora anterior.
- **L15** (2026-12-27): dueño: «ya esta conectado el telefono y el reloj», «continua» → OK para instalar GymLab como app aparte (propuesto en el turno anterior). Teléfono realme RMX5085, Android 17 (API 37). FitCloudPro 2.6.6 declara escribir en Health Connect calorías activas, tensión, temperatura, distancia, pulso, oxígeno, sueño y pasos; **los ocho permisos estaban denegados** al empezar. **No declara entrenos (`WRITE_EXERCISE`) ni pulso en reposo**: con este reloj esos dos datos nunca llegarán. El volcado GATT público de un reloj de la misma familia (Zeblaze GTR 3 Pro, github.com/Leandro-74/OpenBlaze) no incluye el servicio 0x180D.
- **L16** (2026-12-27, teléfono y reloj reales, `5b7740e3`): (a) `setSingleDevice(true)` hacía que Android ofreciera solo el primer aparato: corregido y visto en el teléfono (lista para elegir). (b) El reloj («EF18», dual, vinculado al sistema, conectado a FitCloudPro) no aparece en la búsqueda con filtro de pulso ni en «Mostrar todos» (3 aparatos ajenos sin nombre): conectado a su app deja de anunciarse. (c) `getConnectedDevices(GATT)` sí lo devuelve con nombre y permite leer sus servicios por la conexión abierta (63 ms) sin cortar FitCloudPro. (d) **Ofrece 8 servicios y ninguno es 0x180D: con este reloj no hay pulso en vivo.** (e) Con los 8 permisos concedidos, FitCloudPro aún no había escrito nada en Health Connect (ni pasos). (f) realme no permite `pm grant` por adb: los permisos los acepta el dueño.
- **L17** (2026-12-27): T9b lo escribió un worker que se cortó dos veces (sesión y cuota del proveedor de subagentes) y lo terminó el agente principal: la lista ya no se borra al republicarse el estado, el tope de espera deja tiempo para el diálogo de permiso (120 s) y la lista lleva título. 3797 tests, 229 Gradle, auditoría, build y presupuesto OK (EN 125,7/126), e2e de pulso en vivo y smoke 10/10 (la pasada conjunta la cortó un tope de 400 s; `test_router_smoke_empty_db` sola pasa en 253 s). Permisos sin cambios. **Sin verificación independiente todavía** (cuota). FitCloudPro: a las 14:54 no había escrito nada; después el teléfono se desconectó del USB, así que la espera de 45 min no es concluyente.
- **L18** (2026-12-27, teléfono del dueño, app con T9b): al vincular dice en 207 ms «EF18 is connected to your phone, but does not share heart rate over Bluetooth», FitCloudPro sigue conectada y el cliente GATT se abre y cierra en el mismo segundo. **FitCloudPro 2.6.6 no escribe en Health Connect en este teléfono** (0 registros en 4,5 h, también tras sincronizar y reiniciarla): su registro dice `HealthConnectRepository: use none writer`. Lectura de su APK: ningún dex contiene la API de Android 14+ (`android.health.connect`); consulta el proveedor antiguo `com.google.android.apps.healthdata`, que sigue instalado pero sin los permisos (los guarda Android). Conclusión: el EF18 con FitCloudPro no da datos a GymLab en Android 14+. GymLab sí lee Health Connect en ese teléfono (pasos del propio Android). Se quita FitCloudPro de los ejemplos de apps compatibles. Falta ver datos reales de un reloj cuya app sí escriba. La app de diagnóstico `.f161test.test` se desinstaló; `com.gymlab.app.f161test` sigue instalada.
- **L19** (2026-12-27): T9c independiente sobre `170ddc73` (emulador API 37, periféricos Bumble y app auxiliar que retiene la conexión): A1–A6 cumplidos, 3798 tests, 229 Gradle. Único bloqueante: T9b había acortado 15 textos en inglés sin pedido; restaurados (caben en el límite de 126 kB). Avisos aceptados: `pairConnected` con otro dispositivo ya vinculado y sesión activa sigue con el anterior hasta reiniciar (la app no lo permite); una referencia vieja aún vincula. Sin verificar: Android 8–11.
- **L20** (2026-12-27): dueño: «hay alguna forma de usar este reloj? ya sea otra app que no sea fitcloudpro? o alguna alternativa?». Propuesto: Gadgetbridge (soporta FitCloud: AK75 Pro, AK86, AK102, Colmi i31, Swiss Military DOM 4; el EF18 no figura, se puede añadir como dispositivo de prueba; exporta pulso, sueño y pulso en reposo a Health Connect) o FitCloudPro → Google Fit → Health Connect. Espera su decisión; nada probado con el EF18.
- **L21** (2026-12-27, teléfono y reloj reales): **pulso real del EF18 en GymLab** por EF18 → Gadgetbridge 2026.11.1 (F-Droid, añadido como AK102) → Health Connect → GymLab. 4 mediciones llegan al detalle de una sesión de prueba y a la pantalla Reloj (puntos sueltos con aviso, origen «Gadgetbridge»). Claves: vincular de nuevo pone el reloj a cero; en Gadgetbridge hay que encender «Sincronizar tras la sincronización del dispositivo» (apagado por defecto). Sin confirmar: que la medición automática del pulso se aplique al EF18 (al cambiarla registra `Preference ak102_cfg_36 not found`), el sueño y el pulso en reposo. La pantalla no se refrescó hasta recargar porque la sesión se insertó por fuera de Dexie; el caso de escritura tardía ya se verificó en el emulador (T7).
- **L22** (2026-12-27): dueño: «ok, documenta lo ocurrido, y vamos a continuar por cuentas». F161 queda a la espera de T10; `GymLab test` sigue instalada en su teléfono.
