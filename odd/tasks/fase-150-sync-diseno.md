# F149.3–F150 — Sincronización con Supabase: diseño de tablas, seguridad y motor

Primera etapa de la sincronización: diseñar las tablas de Supabase, las reglas de seguridad (RLS) y el flujo cola → servidor → otros dispositivos, y mostrarlo al dueño antes de escribir código. Fuente: `PLAN.md` (Fases 149 y 150), `odd/tasks/fase-150-sync-multidispositivo.md`, `odd/tasks/fase-149-offline-real.md`, decisiones C1–C15 de `odd/tasks/fase-148-2-decisiones.md`, `docs/specs/2026-12-12-migracion-v23-design.md`. Rama `feat/f150-sync` desde `feat/f149-puerta`.

## Specs

- **S1** (L1) — «ok dale» a la recomendación: «sincronización primero … el primer paso es diseñar las tablas y las reglas de seguridad. Te las muestro en un diagrama antes de tocar nada.»
- **S2** (origen F148, verbatim) — «tener un modo sin conexion pero asociado a una cuenta para que cuando haya internet se actualice los datos, por tanto puede usar la app sin conexion pero debe estar logueada en la app».
- **S3** (L9b de 148.4) — «si tengo la sesion iniciada puedo estar en modo sin conexion , cuando se conecte a la red , se sincronizan los datos, en caso de perder señar sigue funcionando hasta volver a tener conexion».
- **S4** (PLAN F150, objetivo) — «dos dispositivos con la misma cuenta convergen sin pérdida y sin pedirle al usuario que resuelva conflictos que no existen.»

## Tasks

- [ ] T1 (S1–S4) — worker · spec de diseño `docs/specs/2026-12-22-sync-supabase-design.md`: tablas, RLS, cola, conflictos (C7), borrados (tombstones), fotos fuera, cuotas del plan gratis; preguntas abiertas
- [ ] T2 (S1) — parent · mostrar el diagrama (ERD + secuencia) al dueño y cerrar las decisiones abiertas
- [ ] T3+ — implementación por unidades (se definen tras T2)

## Log

- **L1** (usuario, 2026-12-22): «ok dale» a «sincronización primero».
