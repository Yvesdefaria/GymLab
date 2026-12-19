# Fase 149 — Modo sin conexión estilo Steam

**Objetivo**: que la app funcione completa sin red después de un login online, con revalidación diferida y una cola de salida que se vacía sola al reconectar. Depende de F148. Rama `main`, sin push. Runner: `npm test` (vitest) + `npm run build`.

**Estado**: 0/6 abierta (2026-11-13).

## Specs

- **S1 — Un login online, después offline completo.** El primer inicio de sesión exige red. Desde ahí, todos los inicios funcionan sin conexión.
- **S2 — Revalidación cada 30 días con aviso a los 7.** Pasado el plazo, la app pide reconectar. El aviso aparece con siete días de anticipación, no de golpe el día 30.
- **S3 — Escritura offline limitada a registros de entrenamiento.** Se puede registrar un entreno terminado sin red. **No** se editan rutinas offline: multiplicaría los conflictos sin valor proporcional.
- **S4 — Cola de salida con estados.** Cada acción pendiente guarda `pending` / `sent` / `failed` con su `uid` y su `client_updated_at`. Un fallo no se reintenta indefinidamente ni se descarta en silencio.
- **S5 — Listener de conectividad global.** La app detecta red y cambia de modo sin molestar. El cambio no interrumpe un entreno en curso.
- **S6 — El token se valida localmente por su expiración.** Sin red, la sesión se valida contra la fecha guardada. El refresh token vive en almacenamiento seguro (Keychain/Keystore), nunca en `localStorage` ni en IndexedDB.

## Tasks

- [ ] T1 (S1) — Gate de arranque: sesión local válida habilita la app sin red. `inline`
- [ ] T2 (S2) — Ventana de 30 días, aviso a los 7, y flujo de reconexión. `inline`
- [ ] T3 (S3) — Escritura offline de entrenos terminados, con RED previo. `delegated`
- [ ] T4 (S4) — Outbox persistida con estados y reintento acotado. `delegated`
- [ ] T5 (S5) — Listener de conectividad y transición de modo sin interrumpir entrenos. `inline`
- [ ] T6 (S6) — Refresh token en almacenamiento seguro y validación local por expiración. `inline`

## Log

- **L1 (verbatim)**:
  > q2 opcion b
- **L2 (verbatim)**:
  > q3 opcion b ,
- **L3 (2026-11-13) — Modelo Steam, no "offline para siempre".** La opción elegida exige login previo y revalida cada 30 días con aviso a los 7. Dejar offline indefinido mantiene tokens vencidos circulando; degradar funciones sin revalidar castiga justo cuando el usuario más necesita la app.
- **L4 (2026-11-13) — Escritura append-only.** Registrar entrenamientos es el caso de uso real (los sótanos no tienen señal). Editar rutinas offline se descarta: el costo en conflictos supera el valor.
- **L5 (2026-11-13) — Precisión sobre el modelo de tokens.** Una recomendación externa proponía "Refresh Token de larga duración"; se acota a 30 días con aviso a los 7, y se exige almacenamiento seguro — `@capacitor/preferences` guarda en claro y no sirve para esto.
- **L5 (2026-12-11) — S3 reemplazada.** El usuario eligió **escritura offline completa** («Todo, como hoy»): con la base por cuenta (C1) y «gana lo más reciente» (C7), el recorte a entrenos terminados ya no evita conflictos y sería una regresión. T3 pasa a cubrir toda escritura local, con outbox y hora del dispositivo.
- **L6 (2026-12-13) — 149.2 lógica pura.** `sessionValidity` con TDD (RED: módulo inexistente). Cableado pendiente de 148.4.
- **L7 (2026-12-14) — próxima tarea recomendada.** 149.2: guardar la hora más alta observada y usar `max(ahora, más alta vista)` en `sessionValidity` (seguimiento del verificador: reloj atrasado reactiva una sesión vencida). Ver `docs/archivo/handoffs/handoff-2026-12-14.md`.
