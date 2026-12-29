# Supabase — sincronización (F150)

Esta carpeta contiene el esquema del servidor de sincronización: la migración
`migrations/20261222000000_sync_records.sql` (tablas `sync_records`, `sync_tables`,
`sync_meta_keys` y `sync_clipped_sends` —memoria de envíos con hora recortada para D1,
también los que salieron `stale` (S7), sin acceso directo de roles cliente y contada en
la cuota y en la vista—, RPC `sync_push`/`sync_pull`, trigger `sync_records_serialize` que serializa escrituras
por usuario para que la revisión confirme en orden (C6), vista `sync_usage_by_user` y
purga de tombstones + memoria >= 90 días) y las pruebas pgTAP de
`tests/` (incluye `sync_records_clipped_sends_test.sql`). `sync_push` exige `send_id`
por fila: un mismo envío con el mismo `send_id` se aplica como mucho una vez aunque su
hora se haya recortado. El diseño de referencia es
[`docs/specs/2026-12-22-sync-supabase-design.md`](../docs/specs/2026-12-22-sync-supabase-design.md).

CLI fijada: **Supabase CLI 3.8.0** (`npx supabase@3.8.0 …`). Los comandos se corren desde la
raíz del repo y requieren Docker Desktop iniciado.

## Correr las pruebas en local

```bash
npx supabase@3.8.0 start        # primera vez: descarga imágenes de Docker
npx supabase@3.8.0 db reset     # recrea la base local y aplica supabase/migrations/*
npx supabase@3.8.0 test db      # corre supabase/tests/*.sql (pgTAP)
npx supabase@3.8.0 stop
```

- `supabase start` imprime las claves del stack **local** (URL, anon key, service_role key de
  desarrollo). Son de juguete y no van a ningún archivo del repo: no las copies a `.env` ni a la app.
- `db reset` también avisa que no existe `supabase/seed.sql`; es esperado, este proyecto no usa seed
  del servidor.
- Las pruebas instalan la extensión `pgtap` en el esquema `extensions` si falta (solo base local).
- `supabase/.temp/`, `supabase/.branches/` y `supabase/config.jsonc.bak` están ignorados por git
  (estado local de la CLI; no se versionan).

## Aplicar al proyecto real (solo el owner)

La migración **no** se aplica sola: este repo no está linkeado ni se hizo `db push`. Cuando el
owner quiera llevar U1 al proyecto real (`dhcjhuenuvfjtkkqvbug`, región EU):

```bash
npx supabase@3.8.0 login
npx supabase@3.8.0 link --project-ref dhcjhuenuvfjtkkqvbug
npx supabase@3.8.0 db push
```

`db push` escribe el esquema en el proyecto real (es irreversible sin una migración nueva). Antes
de correrlo, revisar que el proyecto sea el correcto y que no haya migraciones pendientes ajenas.
El proyecto real ya existe; no hace falta `supabase init`.

## Regla de secretos

- **`service_role` (y la `sb_secret_…`) nunca van a la app.** La app solo usa la URL del proyecto
  y la clave anon/publishable (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Las operaciones
  administrativas (por ejemplo la Edge Function `delete-account`) usan `service_role` únicamente
  del lado servidor.
- No se commitean `.env`, claves, tokens ni el contenido de `supabase/.temp/`.
