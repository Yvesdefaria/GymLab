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

## Diseño propuesto (pendiente de aprobar con mockups)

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

- [ ] T1 (S1–S5): mapa del código, compatibilidad por marca y diseño aprobado por el dueño
- [x] T2 (S1–S7): mockups en `Desktop/design/gymlab-wearables/` (fuera del repo, donde los sirve el canvas) (pantalla Wearables y bloque de pulso en el detalle de sesión)
- [ ] Resto de tareas: se definen al aprobar el diseño

## Log

- **L1** (2026-12-22, pedido original): «hay un apartado de reloj inteligente, que dice coming soon, vamos a intentar hacer funcionar esa parte de la app, para que sea capaz de conectar con ese tipo de dispositivo, empieza por los relojes normales, apple para despues, si es lo mismo hazlo a la vez»
- **L2** (2026-12-22, respuestas): A primero, B después; los tres datos; reloj Xiaomi/Amazfit/Huawei/Realme u otro; Apple: código compartido listo.
- **L3** (2026-12-22, respuestas): reloj «no recuerdo la marca, fue un reloj inteligente sin marca de amazon»; sin pareja → solo verlos en Wearables; recuperación → de momento solo mostrarlos.
- **L4** (2026-12-22): dueño: «fitcloudpro». Evidencia: su política (19-12-2025, https://fitcloud.pro/fitcloudpro-privacy) dice que escribe en Health Connect «steps, sleep, heart rate, blood pressure, blood oxygen, body temperature, and other data types»; no nombra entrenos, pulso en reposo ni calorías. Un usuario de Home Assistant (oct-2025) reporta que el pulso llega de forma esporádica. Falta comprobarlo en el teléfono del dueño.
- **L5** (2026-12-22): mockups en `Desktop/design/gymlab-wearables/`: 01-ultima-sesion (recomendado), 02-noche-primero, 03-que-llega, 04-detalle-sesion y 05-conexion (comunes a las tres). Sin desborde a 360 px. Falta que el dueño elija.
