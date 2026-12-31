-- F150 U1 — sync_records: esquema, RLS y RPC de sincronización.
-- Diseño: docs/specs/2026-12-22-sync-supabase-design.md §3, §6, §7 y Apéndice A (revisado en U1).
-- Decisiones: C3 (clave natural), C4 (localDate), C6 (cursor por revision), C7 (LWW con recorte de reloj).
-- Modelo de escritura: único escritor public.sync_push (security definer). Los roles cliente solo
-- pueden leer sus propias filas por RLS; no tienen privilegios de escritura directa.

-- 1. Cursor de revisión (C6): cada insert/update aplicado consume un nextval.
create sequence public.sync_revision_seq as bigint;
revoke all on sequence public.sync_revision_seq from public, anon, authenticated;

-- 2. Allowlists de orígenes (copia servidor de SYNCABLE_TABLES + singletons + meta; diseño §2.1-2.2).
create table public.sync_tables (
  name text primary key,
  identity_kind text not null check (identity_kind in
    ('uid', 'local_date', 'claim_key', 'singleton', 'exercise_note', 'meta_key', 'supplement'))
);

insert into public.sync_tables (name, identity_kind) values
  ('workouts', 'uid'),
  ('workoutSets', 'uid'),
  ('routines', 'uid'),
  ('routineDays', 'uid'),
  ('routineItems', 'uid'),
  ('bodyWeight', 'local_date'),
  ('profile', 'singleton'),
  ('bodyMeasurements', 'local_date'),
  ('skinfolds', 'local_date'),
  ('dailySteps', 'local_date'),
  ('mealEntries', 'uid'),
  ('foods', 'uid'),
  ('sessionJournals', 'uid'),
  ('benchmarkResults', 'uid'),
  ('periodizationPlans', 'uid'),
  ('workoutTemplates', 'uid'),
  ('supplements', 'supplement'),
  ('achievementClaims', 'claim_key'),
  ('activeProgram', 'singleton'),
  ('exerciseNotes', 'exercise_note'),
  ('meta', 'meta_key');

-- Allowlist de claves de meta (copia de SYNCED_META_KEYS; la paridad la vigila un test).
create table public.sync_meta_keys (
  key text primary key
);

insert into public.sync_meta_keys (key) values
  ('profileName'),
  ('heightCm'),
  ('bodySex'),
  ('birthDate'),
  ('stepsGoal'),
  ('strideLengthCm'),
  ('onboardingAnswers'),
  ('onboardingDone'),
  ('exerciseFavorites'),
  ('routineFavorites'),
  -- C8: puntero al plan de periodización activo (U2, Dexie v25).
  ('periodization.activeUid'),
  -- F150 U7 T3a (S13): contadores de logros de la cuenta.
  ('achievementClaimsActivatedAt'),
  ('achievementCumulativeBase'),
  ('achievementPolicyActivation'),
  ('achievementPrBase');

revoke all on table public.sync_tables from public, anon, authenticated;
revoke all on table public.sync_meta_keys from public, anon, authenticated;
grant select on table public.sync_tables to authenticated;
grant select on table public.sync_meta_keys to authenticated;

-- 3. Registros genéricos: una fila por (cuenta, tabla, clave natural).
create table public.sync_records (
  user_id           uuid        not null references auth.users (id) on delete cascade,
  table_name        text        not null references public.sync_tables (name),
  record_key        text        not null,
  uid               uuid        null,
  data              jsonb       not null default '{}'::jsonb,
  deleted           boolean     not null default false,
  deleted_at        timestamptz null,
  client_updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  revision          bigint      not null,
  device_id         text        null,
  constraint sync_records_pkey primary key (user_id, table_name, record_key),
  constraint sync_records_record_key_len check (char_length(record_key) between 1 and 120),
  constraint sync_records_data_object check (jsonb_typeof(data) = 'object'),
  -- Tamaño lógico del JSON (sin depender de la compresión TOAST del almacenamiento).
  constraint sync_records_data_size check (octet_length(data::text) <= 65536),
  constraint sync_records_deleted_at check (
    (deleted and deleted_at is not null) or (not deleted and deleted_at is null)
  ),
  constraint sync_records_revision_positive check (revision > 0),
  constraint sync_records_device_id_len check (device_id is null or char_length(device_id) between 1 and 64)
);

-- Pull: cursor por tabla dentro de un usuario.
create index sync_records_pull_idx on public.sync_records (user_id, table_name, revision);
-- Purga diaria de tombstones: solo filas borradas.
create index sync_records_purge_idx on public.sync_records (server_updated_at) where deleted;

-- RLS: lectura de lo propio por la API; las escrituras van por sync_push().
alter table public.sync_records enable row level security;

revoke all on table public.sync_records from public, anon, authenticated;
grant select on table public.sync_records to authenticated;

create policy sync_records_select_own
  on public.sync_records
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Defensa en profundidad para escrituras privilegiadas: la clave de meta debe estar en la allowlist.
create function public.sync_records_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.table_name = 'meta'
     and not exists (select 1 from public.sync_meta_keys k where k.key = new.record_key) then
    raise exception 'invalid_meta_key' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.sync_records_guard() from public, anon, authenticated;

create trigger sync_records_guard
  before insert or update on public.sync_records
  for each row execute function public.sync_records_guard();

-- C6: serializa las escrituras de un mismo usuario hasta el commit para que la
-- revision asignada por nextval respete el orden de commit tambien si otra via
-- (mantenimiento/pruebas) escribe sin pasar por sync_push. Sin esto, una
-- transaccion que confirma tarde con una revision menor podria quedar por debajo
-- del cursor y no volver a salir nunca en sync_pull.
create function public.sync_records_serialize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text, 0)
  );
  return new;
end;
$$;

revoke all on function public.sync_records_serialize() from public, anon, authenticated;

create trigger sync_records_serialize
  before insert or update on public.sync_records
  for each row execute function public.sync_records_serialize();

-- 3b. Memoria de envíos recortados (D1): solo se recuerdan los envíos cuya hora el
-- servidor recortó, con su send_id, para que un mismo envío no se aplique dos veces
-- aunque la hora recortada vuelva a superar a la fila vigente. Sin acceso directo de
-- roles cliente, en cascada con la cuenta y purgada junto a los tombstones (>= 90 días).
create table public.sync_clipped_sends (
  user_id               uuid        not null references auth.users (id) on delete cascade,
  table_name            text        not null references public.sync_tables (name),
  record_key            text        not null,
  send_id               text        not null,
  raw_client_updated_at timestamptz not null,
  raw_deleted_at        timestamptz null,
  applied_at            timestamptz not null,
  created_at            timestamptz not null default clock_timestamp(),
  constraint sync_clipped_sends_pkey primary key (user_id, table_name, record_key, send_id),
  constraint sync_clipped_sends_send_id_len check (char_length(send_id) between 1 and 120),
  constraint sync_clipped_sends_record_key_len check (char_length(record_key) between 1 and 120)
);

create index sync_clipped_sends_purge_idx on public.sync_clipped_sends (created_at);

alter table public.sync_clipped_sends enable row level security;
revoke all on table public.sync_clipped_sends from public, anon, authenticated;

-- 4. Clave de identidad derivada del payload (nunca se confía en la clave enviada).
create function public.sync_record_key(
  p_table text,
  p_kind text,
  p_uid uuid,
  p_data jsonb,
  p_hint text
) returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_key text;
begin
  case p_kind
    when 'uid' then
      if p_uid is null then
        return null;
      end if;
      if (p_data ->> 'uid') is not null and (p_data ->> 'uid') <> p_uid::text then
        return null;
      end if;
      v_key := p_uid::text;
    when 'local_date' then
      v_key := p_data ->> 'localDate';
      if v_key is null or v_key !~ '^\d{4}-\d{2}-\d{2}$' then
        return null;
      end if;
      begin
        perform v_key::date;
      exception when others then
        return null;
      end;
    when 'claim_key' then
      v_key := p_data ->> 'claimKey';
      if v_key is null or btrim(v_key) = '' or char_length(v_key) > 120 then
        return null;
      end if;
    when 'singleton' then
      v_key := '1';
    when 'exercise_note' then
      v_key := p_data ->> 'exerciseId';
      if v_key is null or v_key !~ '^\d{1,9}$' then
        return null;
      end if;
      v_key := 'ex:' || v_key;
    when 'meta_key' then
      v_key := p_data ->> 'key';
      if v_key is null
         or not exists (select 1 from public.sync_meta_keys k where k.key = v_key) then
        return null;
      end if;
    when 'supplement' then
      if p_hint is not null and p_hint ~ '^seed:[a-z0-9-]{1,60}$' then
        v_key := p_hint;
      elsif p_uid is not null then
        v_key := p_uid::text;
      else
        return null;
      end if;
    else
      return null;
  end case;

  if p_hint is not null and p_hint <> '' and p_hint <> v_key then
    return null;
  end if;
  return v_key;
end;
$$;

revoke all on function public.sync_record_key(text, text, uuid, jsonb, text) from public, anon, authenticated;

-- 5. Subida: LWW de C7 con recorte de reloj, empate gana borrado, revision nueva en cada
--    insert/update aplicado (C6), estado por fila y cuota por cuenta (20 MB o 50.000 filas).
create function public.sync_push(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_batch_rows  constant bigint := 500;
  c_max_batch_bytes constant bigint := 1048576;
  c_quota_rows      constant bigint := 50000;
  c_quota_bytes     constant bigint := 20971520; -- 20 MiB
  v_user        uuid := auth.uid();
  v_row         jsonb;
  v_idx         int := 0;
  v_out         jsonb := '[]'::jsonb;
  v_table       text;
  v_kind        text;
  v_key         text;
  v_uid         uuid;
  v_data        jsonb;
  v_device      text;
  v_deleted     boolean;
  v_ts          timestamptz;
  v_raw_ts      timestamptz;
  v_del_at      timestamptz;
  v_raw_del_at  timestamptz;
  v_was_clipped boolean;
  v_send        text;
  v_eff         timestamptz;
  v_now         timestamptz;
  v_cur         public.sync_records%rowtype;
  v_cur_eff     timestamptz;
  v_wins        boolean;
  v_used_rows   bigint;
  v_used_bytes  bigint;
  v_old_bytes   bigint;
  v_proj_rows   bigint;
  v_proj_bytes  bigint;
  v_mem_bytes   bigint;
  v_need_mem    boolean;
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;

  if jsonb_array_length(p_rows) > c_max_batch_rows
     or octet_length(p_rows::text) > c_max_batch_bytes then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;

  -- Serializa los pushes de un mismo usuario para que el orden de commit respete la revisión (C6).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));

  -- La cuota incluye la memoria de envíos recortados (S7) para que no crezca sin límite.
  select coalesce((select count(*) from public.sync_records r where r.user_id = v_user), 0)
           + coalesce((select count(*) from public.sync_clipped_sends c where c.user_id = v_user), 0),
         coalesce((select sum(pg_column_size(r.data)) from public.sync_records r where r.user_id = v_user), 0)
           + coalesce((select sum(pg_column_size(c)) from public.sync_clipped_sends c where c.user_id = v_user), 0)
    into v_used_rows, v_used_bytes;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;

    if jsonb_typeof(v_row) is distinct from 'object' then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_fields');
      continue;
    end if;

    -- clock_timestamp() por fila: dos horas futuras del mismo lote no quedan empatadas al recortarse.
    v_now := clock_timestamp();
    v_table := v_row ->> 'table';

    select t.identity_kind into v_kind
      from public.sync_tables t
     where t.name = v_table;
    if v_kind is null then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'unknown_table');
      continue;
    end if;

    v_data := v_row -> 'data';
    if v_data is null
       or jsonb_typeof(v_data) <> 'object'
       or octet_length(v_data::text) > 65536 then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_data');
      continue;
    end if;

    begin
      v_uid := nullif(v_row ->> 'uid', '')::uuid;
      v_deleted := coalesce((v_row ->> 'deleted')::boolean, false);
      v_device := nullif(v_row ->> 'device', '');
      if char_length(coalesce(v_device, '')) > 64 then
        raise exception 'device_id too long';
      end if;

      if jsonb_typeof(v_row -> 'send_id') is distinct from 'string' then
        raise exception 'invalid send_id';
      end if;
      v_send := nullif(v_row ->> 'send_id', '');
      if v_send is null or btrim(v_send) = '' or char_length(v_send) > 120 then
        raise exception 'invalid send_id';
      end if;

      v_ts := (v_row ->> 'client_updated_at')::timestamptz;
      if v_ts is null then
        raise exception 'missing client_updated_at';
      end if;
      v_raw_ts := v_ts;
      v_ts := least(v_ts, v_now);

      if v_deleted then
        v_del_at := (v_row ->> 'deleted_at')::timestamptz;
        if v_del_at is null then
          raise exception 'deleted without deleted_at';
        end if;
        v_raw_del_at := v_del_at;
        v_del_at := least(v_del_at, v_now);
      else
        v_del_at := null;
        v_raw_del_at := null;
      end if;
      v_was_clipped := v_raw_ts > v_now or (v_deleted and v_raw_del_at > v_now);
    exception when others then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_fields');
      continue;
    end;

    v_key := public.sync_record_key(v_table, v_kind, v_uid, v_data, v_row ->> 'record_key');
    if v_key is null then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'rejected', 'reason', 'invalid_key');
      continue;
    end if;

    -- D1: el recuerdo del envío recortado se consulta siempre antes de aplicar.
    if exists (
      select 1
        from public.sync_clipped_sends c
       where c.user_id = v_user
         and c.table_name = v_table
         and c.record_key = v_key
         and c.send_id = v_send
    ) then
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'stale');
      continue;
    end if;

    select * into v_cur
      from public.sync_records r
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key
       for update;

    if not found then
      v_need_mem := v_was_clipped;
      if v_need_mem then
        v_mem_bytes := pg_column_size(row(
          v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
        )::public.sync_clipped_sends);
      else
        v_mem_bytes := 0;
      end if;
      if v_used_rows + 1 + (case when v_need_mem then 1 else 0 end) > c_quota_rows
         or v_used_bytes + pg_column_size(v_data) + v_mem_bytes > c_quota_bytes then
        raise exception 'quota_exceeded' using errcode = '54000';
      end if;

      insert into public.sync_records (
        user_id, table_name, record_key, uid, data, deleted, deleted_at,
        client_updated_at, server_updated_at, revision, device_id
      ) values (
        v_user, v_table, v_key, v_uid, v_data, v_deleted, v_del_at,
        v_ts, v_now, nextval('public.sync_revision_seq'), v_device
      );

      v_used_rows := v_used_rows + 1 + (case when v_need_mem then 1 else 0 end);
      v_used_bytes := v_used_bytes + pg_column_size(v_data) + v_mem_bytes;
      if v_was_clipped then
        insert into public.sync_clipped_sends (
          user_id, table_name, record_key, send_id,
          raw_client_updated_at, raw_deleted_at, applied_at
        ) values (
          v_user, v_table, v_key, v_send,
          v_raw_ts, v_raw_del_at, v_now
        );
      end if;
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'applied');
      continue;
    end if;

    v_cur_eff := case when v_cur.deleted then v_cur.deleted_at else v_cur.client_updated_at end;
    v_eff := case when v_deleted then v_del_at else v_ts end;
    v_wins := v_eff > v_cur_eff
              or (v_eff = v_cur_eff and v_deleted and not v_cur.deleted);

    if not v_wins then
      -- S7: el recuerdo cubre también los envíos recortados que salieron stale.
      if v_was_clipped then
        v_mem_bytes := pg_column_size(row(
          v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
        )::public.sync_clipped_sends);
        if v_used_rows + 1 > c_quota_rows
           or v_used_bytes + v_mem_bytes > c_quota_bytes then
          raise exception 'quota_exceeded' using errcode = '54000';
        end if;
        insert into public.sync_clipped_sends (
          user_id, table_name, record_key, send_id,
          raw_client_updated_at, raw_deleted_at, applied_at
        ) values (
          v_user, v_table, v_key, v_send,
          v_raw_ts, v_raw_del_at, v_now
        );
        v_used_rows := v_used_rows + 1;
        v_used_bytes := v_used_bytes + v_mem_bytes;
      end if;
      v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'stale');
      continue;
    end if;

    select pg_column_size(r.data) into v_old_bytes
      from public.sync_records r
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key;
    v_need_mem := v_was_clipped;
    if v_need_mem then
      v_mem_bytes := pg_column_size(row(
        v_user, v_table, v_key, v_send, v_raw_ts, v_raw_del_at, v_now, v_now
      )::public.sync_clipped_sends);
    else
      v_mem_bytes := 0;
    end if;
    v_proj_rows := v_used_rows + (case when v_need_mem then 1 else 0 end);
    v_proj_bytes := v_used_bytes - coalesce(v_old_bytes, 0) + pg_column_size(v_data) + v_mem_bytes;
    if v_proj_rows > c_quota_rows or v_proj_bytes > c_quota_bytes then
      raise exception 'quota_exceeded' using errcode = '54000';
    end if;

    update public.sync_records r
       set uid = v_uid,
           data = v_data,
           deleted = v_deleted,
           deleted_at = v_del_at,
           client_updated_at = v_ts,
           server_updated_at = v_now,
           revision = nextval('public.sync_revision_seq'),
           device_id = v_device
     where r.user_id = v_user
       and r.table_name = v_table
       and r.record_key = v_key;

    v_used_rows := v_proj_rows;
    v_used_bytes := v_proj_bytes;
    if v_was_clipped then
      insert into public.sync_clipped_sends (
        user_id, table_name, record_key, send_id,
        raw_client_updated_at, raw_deleted_at, applied_at
      ) values (
        v_user, v_table, v_key, v_send,
        v_raw_ts, v_raw_del_at, v_now
      );
    end if;
    v_out := v_out || jsonb_build_object('index', v_idx, 'status', 'applied');
  end loop;

  return jsonb_build_object('results', v_out);
end;
$$;

revoke all on function public.sync_push(jsonb) from public, anon, authenticated;
grant execute on function public.sync_push(jsonb) to authenticated;

-- 6. Bajada: una página por llamada, cursor independiente por tabla y orden por revisión (C6).
create function public.sync_pull(
  p_cursors jsonb default '{}'::jsonb,
  p_limit int default 500
)
returns table (
  table_name text,
  record_key text,
  uid uuid,
  data jsonb,
  deleted boolean,
  deleted_at timestamptz,
  client_updated_at timestamptz,
  server_updated_at timestamptz,
  revision bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with cursors as (
    select t.name as table_name,
           case
             when (p_cursors ->> t.name) ~ '^[0-9]{1,18}$' then (p_cursors ->> t.name)::bigint
             else 0
           end as rev
      from public.sync_tables t
  )
  select r.table_name, r.record_key, r.uid, r.data, r.deleted, r.deleted_at,
         r.client_updated_at, r.server_updated_at, r.revision
    from cursors c
    join public.sync_records r
      on r.table_name = c.table_name
     and r.revision > c.rev
     and r.user_id = (select auth.uid())
   order by r.revision
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

revoke all on function public.sync_pull(jsonb, integer) from public, anon, authenticated;
grant execute on function public.sync_pull(jsonb, integer) to authenticated;

-- 7. Uso por usuario para los avisos del owner (diseño §6.4). La vista es del dueño (postgres) y
--    salta RLS por defecto: NO se da select a roles cliente.
create view public.sync_usage_by_user as
  select u.user_id,
         sum(u.rows)::bigint as rows,
         sum(u.payload_bytes)::bigint as payload_bytes
    from (
      select r.user_id,
             count(*)::bigint as rows,
             coalesce(sum(pg_column_size(r.data)), 0)::bigint as payload_bytes
        from public.sync_records r
       group by r.user_id
      union all
      select c.user_id,
             count(*)::bigint as rows,
             coalesce(sum(pg_column_size(c)), 0)::bigint as payload_bytes
        from public.sync_clipped_sends c
       group by c.user_id
    ) u
   group by u.user_id;

revoke all on table public.sync_usage_by_user from public, anon, authenticated;

-- 8. Purga de tombstones con más de 90 días (job diario del owner; no ejecutable por roles cliente).
--    S10: un borrado de padre se lleva juntos sus hijos ocultos (filas vivas cuyo padre
--    está borrado) para que un teléfono nuevo no reciba hijos sin padre. Si algún hijo
--    vivo es más nuevo que el borrado del padre (esperando renacimiento) se conservan
--    ambos. Nunca toca hijos de un padre vivo.
create function public.sync_purge_tombstones(p_days int default 90)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted bigint := 0;
  v_cutoff timestamptz;
  v_parent record;
  v_has_newer boolean;
  v_count bigint;
begin
  if p_days is null or p_days < 1 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  v_cutoff := clock_timestamp() - make_interval(days => p_days);

  for v_parent in
    select r.user_id, r.table_name, r.record_key, r.deleted_at
      from public.sync_records r
     where r.deleted
       and r.server_updated_at < v_cutoff
       and r.table_name in ('routines', 'routineDays', 'workouts')
     order by case r.table_name when 'routines' then 1 when 'routineDays' then 2 else 3 end
  loop
    -- Si el registro ya no existe (p. ej. cayó con un ancestro) se omite.
    if not exists (
      select 1 from public.sync_records r
       where r.user_id = v_parent.user_id
         and r.table_name = v_parent.table_name
         and r.record_key = v_parent.record_key
         and r.deleted
    ) then
      continue;
    end if;

    if v_parent.table_name = 'workouts' then
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and c.table_name in ('workoutSets', 'sessionJournals')
           and c.data ->> 'workoutUid' = v_parent.record_key
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and c.table_name in ('workoutSets', 'sessionJournals')
         and c.data ->> 'workoutUid' = v_parent.record_key
         and not c.deleted;
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    elsif v_parent.table_name = 'routineDays' then
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and c.table_name = 'routineItems'
           and c.data ->> 'routineDayUid' = v_parent.record_key
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and c.table_name = 'routineItems'
         and c.data ->> 'routineDayUid' = v_parent.record_key
         and not c.deleted;
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    else
      -- routines: días vivos, ítems vivos de esos días y activeProgram vivo de la rutina.
      select exists (
        select 1 from public.sync_records c
         where c.user_id = v_parent.user_id
           and (
             (c.table_name = 'routineDays' and c.data ->> 'routineUid' = v_parent.record_key)
             or (c.table_name = 'routineItems' and c.data ->> 'routineDayUid' in (
                  select d.record_key from public.sync_records d
                   where d.user_id = v_parent.user_id
                     and d.table_name = 'routineDays'
                     and d.data ->> 'routineUid' = v_parent.record_key))
             or (c.table_name = 'activeProgram' and c.data ->> 'routineUid' = v_parent.record_key)
           )
           and not c.deleted
           and c.client_updated_at > v_parent.deleted_at
      ) into v_has_newer;
      if v_has_newer then
        continue;
      end if;
      delete from public.sync_records c
       where c.user_id = v_parent.user_id
         and not c.deleted
         and (
           (c.table_name = 'routineDays' and c.data ->> 'routineUid' = v_parent.record_key)
           or (c.table_name = 'routineItems' and c.data ->> 'routineDayUid' in (
                select d.record_key from public.sync_records d
                 where d.user_id = v_parent.user_id
                   and d.table_name = 'routineDays'
                   and d.data ->> 'routineUid' = v_parent.record_key))
           or (c.table_name = 'activeProgram' and c.data ->> 'routineUid' = v_parent.record_key)
         );
      get diagnostics v_count = row_count;
      v_deleted := v_deleted + v_count;
    end if;

    delete from public.sync_records r
     where r.user_id = v_parent.user_id
       and r.table_name = v_parent.table_name
       and r.record_key = v_parent.record_key
       and r.deleted
       and r.server_updated_at < v_cutoff;
    get diagnostics v_count = row_count;
    v_deleted := v_deleted + v_count;
  end loop;

  -- Tombsones de otros tipos (sin hijos ocultos) siguen la purga normal de 90 días.
  delete from public.sync_records r
   where r.deleted
     and r.table_name not in ('routines', 'routineDays', 'workouts')
     and r.server_updated_at < v_cutoff;
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;

  -- La memoria de envíos recortados se conserva al menos 90 días (misma purga diaria).
  delete from public.sync_clipped_sends c
   where c.created_at < clock_timestamp() - make_interval(days => greatest(p_days, 90));
  return v_deleted;
end;
$$;

revoke all on function public.sync_purge_tombstones(integer) from public, anon, authenticated;
