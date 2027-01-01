# Dónde está GymLab — 2027-01-01
Punto de entrada para retomar. Sustituye a `handoff-2026-12-22-cuentas.md`. El detalle de cada pieza está en su documento; aquí solo el estado y lo que falta.

**En producción no cambió nada**: `main` y `app.gymlab.dev` siguen igual, las cuentas están apagadas (`ACCOUNTS_UI_ENABLED = false`) y el proyecto real de Supabase no se ha tocado. Todo está en GitHub, en la rama `feat/f150-u7-vincular`, que contiene a todas las anteriores (379 commits por delante de `main`).

## Hecho desde el 2026-12-22
| Bloque | Qué hace | Comprobado | Documento |
|---|---|---|---|
| F161 Reloj | Pulso del EF18 en GymLab por Gadgetbridge y Health Connect | Teléfono y reloj reales | `fase-161-wearables.md` |
| F148.8 Reinicio con cuenta | Borra todo lo del teléfono y cierra sesión, aunque la app se cierre a mitad | Android, 19 cierres forzados | `fase-148-8-reset-cuenta.md` |
| F148.7 Gracia de 7 días | Plazo si falla el servidor desde el día 91, con «Reintentar» | Navegador, servidor simulado | `fase-148-7-ventana-legacy-ui.md` |
| F160 Orden del proyecto | Fechas locales, libras, nombres accesibles, versión única, guías | Cerrada salvo iOS | `fase-160-cierre.md` |
| Actualización desde la versión publicada | Base v21 → v27 sin perder datos | Navegador real; corre en cada propuesta de cambio | `PLAN.md` Fase 148 |
| F150 U4 y U5 Subir y bajar | Sincroniza entre teléfonos, sin conexión y con cortes | **Verificación independiente aprobada** | `fase-150-u4-u5-motor-sync.md` |
| F150 U6 Cuándo sincroniza | Al volver la red, al abrir, tras escribir, cada 10 min y a mano; línea de estado en «Más» | Dos navegadores reales | `fase-150-u6-disparadores.md` |
| F150 U7 y F148.6 Vincular | Lleva a la cuenta los datos que ya hay en el teléfono; copia de seguridad; primera subida | En curso, ver abajo | `fase-150-u7-vincular-datos.md` |

## Decisiones del dueño en este tramo
- Un entreno borrado en un teléfono vuelve si después se corrige una serie en otro: gana lo último que se hizo.
- Estado de la sincronización: una línea dentro de «Más».
- Vincular datos: hoja sobre «Más». «Ahora no» deja todo como estaba y no entra en la cuenta. La copia se queda en el teléfono hasta que la persona la borre.
- Las ramas se suben a GitHub sin preguntar; `main` solo con permiso.
- Antes de pasar a `main`: PostHog y Sentry bien configurados.

## Fallos graves que encontraron las verificaciones (todos corregidos)
1. Un reenvío tardío podía pisar un cambio más nuevo hecho en otro teléfono.
2. Borrar y recuperar un entreno perdía series o correcciones. Ahora cada registro tiene su propia versión y el borrado de los hijos se deduce, no se sube.
3. Borrar el último entreno y registrar otro subía las series nuevas al entreno borrado (número interno reutilizado).
4. Con la app cerrada a mitad, la primera subida no se reanudaba.
5. Un teléfono con la hora adelantada podía acabar con datos distintos. Ahora cada registro descargado tiene una sola hora, la del servidor.
6. Un intento de vincular fallido se reutilizaba en el siguiente, y un entreno nuevo quedaba fuera de la cuenta. Ahora unir y comprobar es un solo paso.
7. Los contadores de logros eran del teléfono: al cambiar de móvil se perdía el avance.

## Frentes abiertos
### 1. Cuentas y sincronización (en curso)
- [ ] **U7**: pasada completa de `72b87f36` (32 min): pasan las 4336 pruebas, los cinco cierres a mitad, la copia de seguridad (28 de 28) y 14 de 14 de logros, copias y actualización. Quedan dos fallos:
  - `test_vinculacion_datos.py`: la fila del **perfil** no queda idéntica al vincular. Sospecha sin confirmar: el `userId` propio del teléfono, que se rellena al abrir la cuenta. No relajar la comparación sin confirmarlo.
  - `test_sincronizacion_cuenta.py`: a mitad del recorrido no aparece «Sincronizar ahora» en 8 s. Sin diagnosticar; registro en `AppData/Local/Temp/gl-logs-u7b`.
- [ ] Repetir la verificación independiente de lo corregido (S14), 45 minutos como máximo.
- [ ] Android: sincronizar, vincular y cerrar a la fuerza. Nada de U4–U7 se ha probado allí.
- [ ] U8: límites por cuenta, limpieza a los 90 días y avisos al dueño.
- [ ] U9: prueba final con dos dispositivos reales.
- [ ] Borrar la cuenta en la nube (C14), con su página web.
- [ ] Textos legales: la política y Data safety dicen que los entrenos no salen del teléfono, y con cuentas sí salen.
- [ ] Aplicar las tablas al Supabase real.

### 2. PostHog y Sentry (requisito antes de `main`)
- [ ] Comprobar el envío en Android y que sin consentimiento no sale nada.
- [ ] `$opt_in` se envía en cada arranque y gasta cuota.
- [ ] Eventos de inicio de sesión, sincronización y actualización, sin datos personales.
- [ ] Errores legibles en Sentry (mapas de código y versión) y alertas por correo.

### 3. Pasar a `main`
Espera a los frentes 1 (U7 y Android) y 2, y al permiso del dueño. Despliega `app.gymlab.dev`, con las cuentas todavía apagadas. Queda ver correr en GitHub el recorrido básico y la prueba de actualización.

### 4. Reloj (F161)
- [ ] T10: sueño, pulso en reposo y medición automática, tras una noche con el reloj puesto. Después, quitar «GymLab test» con permiso.
- [ ] Antes de publicar: declaración de Health Connect y política de privacidad pública. Android 8–11 sin probar. Apple Watch, más adelante.

### 5. Publicar en Play Store (F130)
Espera a la empresa: cuenta de organización, D-U-N-S y titular de la política. Después, firma de Play, prueba interna, ficha y declaraciones.

### 6. Sin empezar o en espera
- F117: rediseño del planificador y la bienvenida.
- F159.3: panel de uso, con las preguntas que elija el dueño.
- F129: monetización.
- F131: MFA, DNSSEC y Bot Fight Mode en Cloudflare.
- iOS: se repara cuando se decida publicar.

## Lo que solo puede hacer el dueño
1. Dormir con el reloj puesto y sincronizar Gadgetbridge.
2. Supabase real: `npx supabase@3.8.0 login` y autorizar las tablas.
3. Correo de acceso (SMTP de Brevo y plantillas con el código), enlace de vuelta a la app y acceso con Google.
4. Ver en PostHog y Sentry un evento y un error reales, y confirmar las claves en Cloudflare.
5. Elegir las preguntas del panel de uso.
6. Empresa, D-U-N-S y titular legal; segunda copia de la clave de firma.
7. Cloudflare: MFA, DNSSEC y Bot Fight Mode.

## Para retomar
- Supabase local: abrir Docker y `npx --yes supabase@3.8.0 start` desde la raíz; `stop` al terminar. Nunca `login`, `link` ni `db push` sin permiso.
- Pruebas de navegador de cuentas: `tests/e2e/sincronizacion/` (se saltan si Supabase local está apagado; no están en el recorrido básico). `test_vinculacion_cierre.py` va por partes con `ONLY=probing|copying|merging|linked|upload`.
- Simulaciones largas: `CONV_LARGE=1` y `CONV_SQL_LARGE=1`. El reloj de Docker en este PC retrocede varios segundos y puede hacer fallar las de SQL; el modelo lo avisa.
- Las pruebas de navegador y la suite, una detrás de otra: a la vez, el PC se satura y aparecen fallos por tiempo.
- Bocetos y capturas: `Desktop/design/gymlab-sincronizacion` y `Desktop/design/gymlab-vincular-datos`.
- `gymlab-app/Nuevo Imagen de mapa de bits.bmp` está vacío y sin guardar en git; no se borra sin permiso.
