-- Propósito: garantiza D1 (un mismo envío recortado se aplica como mucho una vez), tombstones, dos teléfonos adelantados, edición nueva con reloj corregido, batch repetido, RLS/grants de sync_clipped_sends, cascada de cuenta y purga >= 90 días.
-- Cubre: F150 U4 T2b (S6 D1, §3.3, §3.4, §3.6, §3.7) · Ejecutar: npx supabase test db

create extension if not exists pgtap with schema extensions;

begin;

set local search_path = public, extensions;

select plan(58);

create function public.sync_clip_row(
  p_table text,
  p_key text,
  p_uid uuid,
  p_ts timestamptz,
  p_data jsonb,
  p_send text,
  p_deleted boolean default false,
  p_deleted_at timestamptz default null
) returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'table', p_table,
    'record_key', p_key,
    'uid', p_uid,
    'client_updated_at', p_ts,
    'data', p_data,
    'deleted', p_deleted,
    'deleted_at', case when p_deleted then coalesce(p_deleted_at, p_ts) else null end,
    'device', 'test-device',
    'send_id', p_send
  );
$$;

grant execute on function public.sync_clip_row(text, text, uuid, timestamptz, jsonb, text, boolean, timestamptz) to authenticated;

insert into auth.users (id, email) values
  ('c1000000-0000-4000-8000-000000000001', 'd1@sync.clip.test'),
  ('c1000000-0000-4000-8000-000000000002', 'ahead@sync.clip.test'),
  ('c1000000-0000-4000-8000-000000000003', 'tomb@sync.clip.test'),
  ('c1000000-0000-4000-8000-000000000004', 'cascade@sync.clip.test'),
  ('c1000000-0000-4000-8000-000000000005', 'purge@sync.clip.test');

-- ============================================================================
-- D1: A adelantado + respuesta perdida + B correcto; reintentos no pisan a B
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'a1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'D1: A envía con reloj adelantado y el servidor aplica recortado'
);
reset role;
select ok(
  exists(
    select 1 from public.sync_clipped_sends c
     where c.user_id = 'c1000000-0000-4000-8000-000000000001'
       and c.send_id = 'a1'
       and c.raw_client_updated_at = timestamptz '2099-01-01T00:00:00Z'
       and c.applied_at < c.raw_client_updated_at
  ),
  'D1: la memoria guarda la hora original del envío recortado'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp(),
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"B"}'::jsonb, 'b1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'D1: B con reloj correcto aplica una edición posterior'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'd1000000-0000-4000-8000-000000000001'),
  'B',
  'D1: la edición de B quedó guardada'
);
create temporary table sync_clip_rev as
  select revision from public.sync_records
   where user_id = 'c1000000-0000-4000-8000-000000000001'
     and table_name = 'workouts'
     and record_key = 'd1000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'a1'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'D1: reintento idéntico de A queda stale'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-02T00:00:00Z',
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'a1'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'D1: reintento de A con otra hora futura (minutos) queda stale'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp() - interval '2 days',
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'a1'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'D1: reintento de A con la hora cruda ya vencida queda stale'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'd1000000-0000-4000-8000-000000000001'),
  'B',
  'D1: la edición de B sobrevive a todos los reintentos de A'
);
select is(
  (select revision from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'd1000000-0000-4000-8000-000000000001'),
  (select revision from sync_clip_rev),
  'D1: los reintentos stale no gastan revisiones'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-03T00:00:00Z',
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A2"}'::jsonb, 'a2'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'D1: una edición nueva de A después de B sí se aplica'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'd1000000-0000-4000-8000-000000000001'),
  'A2',
  'D1: la edición nueva de A reemplaza a B con send_id nuevo'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp(),
    '{"uid":"d1000000-0000-4000-8000-000000000001","notes":"A3"}'::jsonb, 'a3'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'D1: con el reloj corregido hacia atrás, una edición nueva se aplica'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'd1000000-0000-4000-8000-000000000001'),
  'A3',
  'D1: la edición con reloj corregido no fue bloqueada por la hora futura recordada'
);

-- ============================================================================
-- Dos teléfonos de la misma cuenta adelantados: gana el envío posterior
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000002"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d2000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'phone-a-1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'dos adelantados: A aplica primero'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-02T00:00:00Z',
    '{"uid":"d2000000-0000-4000-8000-000000000001","notes":"B"}'::jsonb, 'phone-b-1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'dos adelantados: B, llamado después, se recorta más tarde y gana'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'd2000000-0000-4000-8000-000000000001'),
  'B',
  'dos adelantados: queda la edición de B'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000002"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d2000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'phone-a-1'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'dos adelantados: reintento de A queda stale'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'd2000000-0000-4000-8000-000000000001'),
  'B',
  'dos adelantados: B sobrevive al reintento de A'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000002"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-03T00:00:00Z',
    '{"uid":"d2000000-0000-4000-8000-000000000001","notes":"A-new"}'::jsonb, 'phone-a-2'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'dos adelantados: una edición nueva de A se aplica'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'd2000000-0000-4000-8000-000000000001'),
  'A-new',
  'dos adelantados: la edición nueva de A queda'
);

-- ============================================================================
-- Tombstones: el recuerdo también bloquea reintentos de borrado
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d3000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb, 'tomb-a1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'tombstones: A aplica una edición futura'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp(),
    '{"uid":"d3000000-0000-4000-8000-000000000001","notes":"B"}'::jsonb, 'tomb-b1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'tombstones: B aplica una edición correcta posterior'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-02T00:00:00Z',
    '{}'::jsonb, 'tomb-del1', true, timestamptz '2099-01-02T00:00:00Z'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'tombstones: un borrado nuevo de A se aplica recortado'
);
reset role;
select ok(
  (select deleted from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000001'),
  'tombstones: el borrado quedó como tombstone'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp() + interval '1 second',
    '{"uid":"d3000000-0000-4000-8000-000000000001","notes":"B2"}'::jsonb, 'tomb-b2'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'tombstones: una edición posterior de B revive la fila'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000001'
      and not deleted),
  'B2',
  'tombstones: la edición de B quedó viva'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-02T00:00:00Z',
    '{}'::jsonb, 'tomb-del1', true, timestamptz '2099-01-02T00:00:00Z'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'tombstones: reintentar el mismo borrado recortado queda stale'
);
reset role;
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000001'
      and not deleted
      and data ->> 'notes' = 'B2'),
  1,
  'tombstones: el reintento del borrado no mata la edición posterior de B'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001'::uuid,
    clock_timestamp() - interval '2 days',
    '{}'::jsonb, 'tomb-del1', true, clock_timestamp() - interval '2 days'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'tombstones: reintentar el borrado con la hora cruda vencida queda stale'
);
reset role;
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000001'
      and not deleted
      and data ->> 'notes' = 'B2'),
  1,
  'tombstones: la fila de B sigue viva tras el segundo reintento'
);

-- ============================================================================
-- send_id obligatorio
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(jsonb_build_object(
    'table', 'bodyWeight', 'record_key', '2026-12-22',
    'client_updated_at', timestamptz '2026-12-22T10:00:00Z',
    'data', '{"localDate":"2026-12-22","weightKg":80}'::jsonb,
    'deleted', false
  ))) -> 'results' -> 0 ->> 'reason',
  'invalid_fields',
  'validación: una fila sin send_id se rechaza'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'bodyWeight', '2026-12-22', null, timestamptz '2026-12-22T10:00:00Z',
    '{"localDate":"2026-12-22","weightKg":80}'::jsonb, ''
  ))) -> 'results' -> 0 ->> 'reason',
  'invalid_fields',
  'validación: un send_id vacío se rechaza'
);
reset role;

-- ============================================================================
-- S7: send_id no texto se rechaza
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000009', 'd3000000-0000-4000-8000-000000000009'::uuid,
    timestamptz '2026-01-01T00:00:00Z',
    '{"uid":"d3000000-0000-4000-8000-000000000009"}'::jsonb, 'x'
  ) || jsonb_build_object('send_id', 123))) -> 'results' -> 0 ->> 'reason',
  'invalid_fields',
  'validación: un send_id numérico se rechaza'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000009', 'd3000000-0000-4000-8000-000000000009'::uuid,
    timestamptz '2026-01-01T00:00:00Z',
    '{"uid":"d3000000-0000-4000-8000-000000000009"}'::jsonb, 'x'
  ) || jsonb_build_object('send_id', true))) -> 'results' -> 0 ->> 'reason',
  'invalid_fields',
  'validación: un send_id booleano se rechaza'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000009', 'd3000000-0000-4000-8000-000000000009'::uuid,
    timestamptz '2026-01-01T00:00:00Z',
    '{"uid":"d3000000-0000-4000-8000-000000000009"}'::jsonb, 'x'
  ) || jsonb_build_object('send_id', '{"a":1}'::jsonb))) -> 'results' -> 0 ->> 'reason',
  'invalid_fields',
  'validación: un send_id objeto se rechaza'
);
reset role;

-- ============================================================================
-- S7: un envío recortado que salió stale también se recuerda
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2026-01-01T00:00:00Z',
    '{"uid":"d3000000-0000-4000-8000-000000000002","notes":"vivo"}'::jsonb, 'stale-base-1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'stale recortado: la fila base se aplica'
);
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2099-01-02T00:00:00Z',
    '{}'::jsonb, 'stale-clipped-1', true, timestamptz '2025-01-01T00:00:00Z'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'stale recortado: un borrado con hora futura recortada y deleted_at viejo queda stale'
);
reset role;
select ok(
  exists(
    select 1 from public.sync_clipped_sends c
     where c.user_id = 'c1000000-0000-4000-8000-000000000003'
       and c.send_id = 'stale-clipped-1'
  ),
  'stale recortado: el envío stale con hora recortada queda en la memoria'
);
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000002'
      and not deleted),
  'vivo',
  'stale recortado: la fila vigente sigue viva tras el stale'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000003"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd3000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2099-01-05T00:00:00Z',
    '{}'::jsonb, 'stale-clipped-1', true, timestamptz '2099-01-05T00:00:00Z'
  ))) -> 'results' -> 0 ->> 'status',
  'stale',
  'stale recortado: el reintento del mismo send_id sigue stale aunque ahora su hora futura ganaría'
);
reset role;
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'
      and table_name = 'workouts'
      and record_key = 'd3000000-0000-4000-8000-000000000002'
      and not deleted),
  'vivo',
  'stale recortado: el reintento no mata la fila vigente'
);
select is(
  (select rows from public.sync_usage_by_user
    where user_id = 'c1000000-0000-4000-8000-000000000003'),
  (select count(*) from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003')
  + (select count(*) from public.sync_clipped_sends
    where user_id = 'c1000000-0000-4000-8000-000000000003'),
  'uso: la vista de uso suma las filas de la memoria de envíos recortados'
);
select ok(
  (select payload_bytes from public.sync_usage_by_user
    where user_id = 'c1000000-0000-4000-8000-000000000003')
  > (select coalesce(sum(pg_column_size(data)), 0) from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000003'),
  'uso: la vista de uso suma los bytes de la memoria de envíos recortados'
);

-- ============================================================================
-- RLS, grants y cascada de sync_clipped_sends
-- ============================================================================
select ok(not has_table_privilege('anon', 'public.sync_clipped_sends', 'select'), 'sync_clipped_sends: anon no tiene select');
select ok(not has_table_privilege('authenticated', 'public.sync_clipped_sends', 'select'), 'sync_clipped_sends: authenticated no tiene select');
select ok(
  not has_table_privilege('authenticated', 'public.sync_clipped_sends', 'insert')
  and not has_table_privilege('authenticated', 'public.sync_clipped_sends', 'update')
  and not has_table_privilege('authenticated', 'public.sync_clipped_sends', 'delete'),
  'sync_clipped_sends: authenticated no tiene escritura directa'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.sync_clipped_sends'::regclass),
  'sync_clipped_sends: tiene RLS encendida'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000001"}';
select throws_ok('select count(*) from public.sync_clipped_sends', '42501', null, 'sync_clipped_sends: authenticated recibe 42501');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000004"}';
select is(
  public.sync_push(jsonb_build_array(public.sync_clip_row(
    'workouts', 'd4000000-0000-4000-8000-000000000001', 'd4000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2099-01-01T00:00:00Z',
    '{"uid":"d4000000-0000-4000-8000-000000000001"}'::jsonb, 'cascade-1'
  ))) -> 'results' -> 0 ->> 'status',
  'applied',
  'cascada: el usuario de prueba escribe una fila recortada'
);
reset role;
select ok(
  (select count(*)::int from public.sync_clipped_sends
    where user_id = 'c1000000-0000-4000-8000-000000000004') = 1
  and (select count(*)::int from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000004') = 1,
  'cascada: antes de borrar existen sync_records y sync_clipped_sends'
);
select lives_ok(
  $$ delete from auth.users where id = 'c1000000-0000-4000-8000-000000000004' $$,
  'cascada: borrar el usuario de auth funciona'
);
select ok(
  (select count(*)::int from public.sync_clipped_sends
    where user_id = 'c1000000-0000-4000-8000-000000000004') = 0
  and (select count(*)::int from public.sync_records
    where user_id = 'c1000000-0000-4000-8000-000000000004') = 0,
  'cascada: borrar auth.users limpia sync_records y sync_clipped_sends'
);

-- ============================================================================
-- Purga de la memoria de envíos recortados (>= 90 días)
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-0000-4000-8000-000000000005"}';
select is(
  (select string_agg(e ->> 'status', ',')
     from jsonb_array_elements(
       public.sync_push(jsonb_build_array(
         public.sync_clip_row(
           'workouts', 'd5000000-0000-4000-8000-000000000001', 'd5000000-0000-4000-8000-000000000001'::uuid,
           timestamptz '2099-01-01T00:00:00Z',
           '{"uid":"d5000000-0000-4000-8000-000000000001"}'::jsonb, 'purge-1'
         ),
         public.sync_clip_row(
           'workouts', 'd5000000-0000-4000-8000-000000000002', 'd5000000-0000-4000-8000-000000000002'::uuid,
           timestamptz '2099-01-01T00:00:00Z',
           '{"uid":"d5000000-0000-4000-8000-000000000002"}'::jsonb, 'purge-2'
         )
       )) -> 'results') e),
  'applied,applied',
  'purga: las dos filas recortadas se aplican'
);
reset role;
update public.sync_clipped_sends
   set created_at = clock_timestamp() - interval '91 days'
 where user_id = 'c1000000-0000-4000-8000-000000000005' and send_id = 'purge-1';
update public.sync_clipped_sends
   set created_at = clock_timestamp() - interval '10 days'
 where user_id = 'c1000000-0000-4000-8000-000000000005' and send_id = 'purge-2';
select is(
  public.sync_purge_tombstones(90),
  0::bigint,
  'purga: sin tombstones el contador de purga es 0'
);
select ok(
  not exists(
    select 1 from public.sync_clipped_sends
     where user_id = 'c1000000-0000-4000-8000-000000000005' and send_id = 'purge-1'
  ),
  'purga: la memoria de más de 90 días desaparece'
);
select ok(
  exists(
    select 1 from public.sync_clipped_sends
     where user_id = 'c1000000-0000-4000-8000-000000000005' and send_id = 'purge-2'
  ),
  'purga: la memoria reciente queda'
);
select is(
  public.sync_purge_tombstones(1),
  0::bigint,
  'purga: un plazo menor a 90 días no purga memoria'
);
select ok(
  exists(
    select 1 from public.sync_clipped_sends
     where user_id = 'c1000000-0000-4000-8000-000000000005' and send_id = 'purge-2'
  ),
  'purga: la memoria de 10 días sigue viva con p_days menor a 90'
);

select * from finish();
rollback;
