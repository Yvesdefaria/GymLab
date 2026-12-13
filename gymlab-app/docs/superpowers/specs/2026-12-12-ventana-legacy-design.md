# F148.7 — Ventana legacy y solo lectura (diseño)

**Estado**: aprobado por el usuario el 2026-12-12 (grilling rondas 1–3 + mockups v1: «ok dale»).
**Fuentes**: `PLAN.md` 148.7, `odd/tasks/fase-148-2-decisiones.md` (C1, C15), Log de F148 (L39–L43), mockups `.superpowers/brainstorm/1295-1797174666/content/legacy-window-v1.html` (no versionado).

## Objetivo

Que la cohorte **legacy** (instalaciones con datos del usuario, 148.3) pase a usar cuenta sin perder datos ni sentirse bloqueada de golpe: 90 días de uso completo con avisos crecientes; después, **solo lectura** con salida siempre visible (iniciar sesión o exportar).

## Reglas (decisiones del usuario)

| # | Regla |
|---|---|
| Q1 | Los 90 días se cuentan **por teléfono**, desde que abre por primera vez la versión con cuentas (`accountCohort.decidedAt`). Lógica: `src/domain/legacyWindow.ts`. |
| Q2 | En solo lectura se bloquea todo lo que **crea o modifica datos del usuario**. Se permite: ver todo, exportar, iniciar sesión, ajustes del dispositivo (idioma, tema) y resetear a fábrica. |
| Q3 | Aviso fijo en «Más» + ventanas emergentes los días **1, 60, 80, 87 y 90** + **línea pequeña en la home**. |
| Q4 | Solo avisos **dentro de la app** (sin notificaciones del sistema). |
| Q5/Q8 | Si desde el día 91 la app no logra comunicarse con el servidor de cuentas: **7 días de gracia, una sola vez**, desde el primer fallo. |
| Q6 | La línea de la home se ve los 90 días, no se cierra, lleva a «Más › Cuenta» y **no aparece durante un entreno**. |
| Q7 | Tocar algo bloqueado lleva **directo a iniciar sesión**, con el motivo arriba y el enlace «Exportar mis datos» (una sola pantalla de login; el motivo es un parámetro opcional). |
| Q9 | Exportar **no** saca del solo lectura. |
| Q10 | El reset de fábrica borra también las copias previas (`GymLabBackup`) — hecho en `510e441a`. |
| Q11 | El primer día en solo lectura (día 91) se muestra **una vez** una ventana explicativa. |
| Q12 | Durante la gracia, la línea de la home y «Más» lo avisan; la app sigue completa. |
| — | Tras un reset, una instalación con datos vuelve a decidirse como `new` y pide iniciar sesión (nadie consigue otros 90 días reseteando). |
| — | **Nunca durante un entreno** (S7): ningún aviso ni ventana se muestra con una sesión activa. |

## Textos aprobados (es, registro «tú» como el resto de la app)

1. **Home, ventana abierta**: «Quedan {{n}} días para guardar tus datos en tu cuenta» · enlace «Iniciar sesión».
2. **Más, aviso fijo**: título «Guarda tus datos en tu cuenta»; cuerpo «Te quedan {{n}} de 90 días para usar GymLab sin cuenta. Al iniciar sesión, tus entrenos y tu progreso quedan a salvo y se sincronizan.»; barra de progreso; botón «Iniciar sesión».
3. **Ventana día 1**: etiqueta «NOVEDAD»; título «Ahora GymLab tiene cuentas»; «Tus datos siguen en este teléfono. Para no perderlos si cambias de móvil o se borra la app, guárdalos en una cuenta.» / «Tienes **90 días** para hacerlo. Después, la app quedará en solo lectura hasta que inicies sesión.»; botones «Iniciar sesión» · «Ahora no».
4. **Ventanas días 60/80/87**: etiqueta «QUEDAN {{n}} DÍAS»; título «Guarda tus datos en tu cuenta»; «En {{n}} días la app pasará a solo lectura: podrás ver tus datos, pero no registrar entrenos nuevos hasta iniciar sesión.»; botones «Iniciar sesión» · «Recordármelo más tarde».
5. **Ventana día 90**: etiqueta «ÚLTIMO DÍA»; título «Mañana la app pasa a solo lectura»; «Inicia sesión hoy para seguir registrando sin interrupciones. Tus datos no se borran.»; botón «Iniciar sesión» · enlace «Exportar mis datos».
6. **Ventana día 91 (una vez)**: etiqueta «SOLO LECTURA»; título «Tu app está en solo lectura»; «Tus datos siguen aquí y puedes verlos todos. Para registrar entrenos y cambios nuevos, inicia sesión.»; botón «Iniciar sesión» · enlace «Exportar mis datos».
7. **Home en solo lectura**: «Solo lectura: inicia sesión para seguir registrando» · enlace «Iniciar sesión».
8. **Home en gracia**: «No pudimos conectar con el servidor de cuentas. Tienes {{n}} días más para iniciar sesión» · enlace «Reintentar».
9. **Iniciar sesión con motivo** (borrador hasta 148.4): aviso «Tu app está en solo lectura: inicia sesión para seguir registrando.»; Google · Apple · enlace por correo; enlace «Exportar mis datos».

Los textos en inglés se traducen al implementar y entran en la paridad de i18n (`translationGaps.test.ts`).

## Dependencias y orden

- **No activar antes de que exista el login (148.4)**: sin una forma de iniciar sesión, el día 91 dejaría a la gente en solo lectura sin salida. La UI se construye detrás de un interruptor apagado hasta el release con cuentas.
- El cableado de la cohorte (`decideOnce`) y la red de seguridad viven en 149.1.
- El detector de «servidor de cuentas no responde» depende del cliente de 148.4.

## Fuera de alcance

Notificaciones del sistema; cambios de texto del catálogo de rutinas (el «podés» de `definicion-6-dias` queda como pendiente aparte porque requiere subir `SEED_VERSION`).
