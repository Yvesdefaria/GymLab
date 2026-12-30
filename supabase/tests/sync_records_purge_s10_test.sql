-- Propósito: purga S10 a los 90 días: se lleva junto el tombstone del padre y sus hijos ocultos vivos; nunca quita hijos de un padre vivo; un hijo vivo más nuevo que el borrado del padre (esperando renacimiento) conserva padre e hijo; días e ítems anidados y activeProgram caen juntos.
-- Cubre: F150 T4d (S10 regla 8, §3.6) · Ejecutar: npx supabase test db

create extension if not exists pgtap with schema extensions;

begin;

set local search_path = public, extensions;

select plan(17);

insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-000000000001', 'purge-s10@sync.test');

create function public.s10_insert(
  p_table text,
  p_key text,
  p_data jsonb,
  p_deleted boolean,
  p_deleted_at timestamptz,
  p_client timestamptz,
  p_server timestamptz
) returns void
language sql
as $$
  insert into public.sync_records (
    user_id, table_name, record_key, uid, data, deleted, deleted_at,
    client_updated_at, server_updated_at, revision
  ) values (
    'f0000000-0000-4000-8000-000000000001', p_table, p_key, null, p_data,
    p_deleted, p_deleted_at, p_client, p_server, nextval('public.sync_revision_seq')
  );
$$;

-- 1. Padre viejo + hijo oculto viejo: se van juntos (cuenta 2).
select public.s10_insert('workouts', 'w-old', '{}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('workoutSets', 's-old', '{"workoutUid":"w-old"}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');

-- 2. Padre vivo viejo + hijo viejo: no se toca ninguno.
select public.s10_insert('workouts', 'w-live', '{"uid":"w-live"}'::jsonb, false,
  null, now() - interval '110 days', now() - interval '110 days');
select public.s10_insert('workoutSets', 's-live', '{"workoutUid":"w-live"}'::jsonb, false,
  null, now() - interval '110 days', now() - interval '110 days');

-- 3. Padre viejo + hijo vivo más nuevo que el borrado: quedan ambos (esperando renacimiento).
select public.s10_insert('workouts', 'w-wait', '{}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('sessionJournals', 'j-wait', '{"workoutUid":"w-wait"}'::jsonb, false,
  null, now() - interval '99 days', now() - interval '99 days');

-- 4. Rutina vieja + día oculto + ítem oculto + activeProgram: se van los 4 juntos.
select public.s10_insert('routines', 'r-old', '{}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('routineDays', 'd-old', '{"routineUid":"r-old","dayIndex":0}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');
select public.s10_insert('routineItems', 'i-old', '{"routineDayUid":"d-old"}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');
select public.s10_insert('activeProgram', '1', '{"routineUid":"r-old"}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');

-- 5. Rutina vieja + ítem nieto más nuevo que el borrado: quedan los tres.
select public.s10_insert('routines', 'r-wait', '{}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('routineDays', 'd-wait', '{"routineUid":"r-wait","dayIndex":1}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');
select public.s10_insert('routineItems', 'i-wait', '{"routineDayUid":"d-wait"}'::jsonb, false,
  null, now() - interval '98 days', now() - interval '98 days');

-- 6. Día viejo bajo rutina viva + ítem oculto viejo: se va el día y su ítem, la rutina queda.
select public.s10_insert('routines', 'r-live', '{"uid":"r-live"}'::jsonb, false,
  null, now() - interval '110 days', now() - interval '110 days');
select public.s10_insert('routineDays', 'd-liveparent', '{}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('routineItems', 'i-liveparent', '{"routineDayUid":"d-liveparent"}'::jsonb, false,
  null, now() - interval '101 days', now() - interval '101 days');

-- Ejecuta la purga con retención por defecto (90 días).
create temporary table purge_result as
select public.sync_purge_tombstones() as deleted;

select is((select deleted from purge_result), 8::bigint,
  'purga S10: borra 8 filas (2 workouts hijos, rutina+día+item+program y día+item; conserva vivos y esperas)');

select ok(not exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key in ('w-old','s-old')),
  'purga S10: padre viejo y su hijo oculto viejo desaparecen juntos');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'w-live')
  and exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 's-live'),
  'purga S10: un padre vivo conserva a su hijo aunque ambos sean viejos');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'w-wait')
  and exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'j-wait'),
  'purga S10: un hijo vivo más nuevo que el borrado del padre conserva ambos');
select ok(not exists(select 1 from public.sync_records
    where user_id = 'f0000000-0000-4000-8000-000000000001' and (record_key in ('r-old','d-old','i-old') or (table_name = 'activeProgram' and record_key = '1'))),
  'purga S10: rutina vieja se lleva día, nieto oculto y activeProgram');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'r-wait')
  and exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'd-wait')
  and exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'i-wait'),
  'purga S10: un nieto vivo más nuevo que el borrado de la abuela conserva la cadena');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'r-live'),
  'purga S10: la rutina viva queda aunque se purgue un día hijo');
select ok(not exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key in ('d-liveparent','i-liveparent')),
  'purga S10: día viejo se lleva su ítem oculto');

-- Un teléfono nuevo no recibe hijos sin padre: las filas borradas por la purga ya no salen en sync_pull.
select is((select count(*) from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key in ('w-old','s-old','r-old','d-old','i-old')), 0::bigint,
  'purga S10: no quedan huérfanos que un teléfono nuevo pueda bajar');

-- Purga normal de tombstones de tablas sin hijos sigue igual y respeta los 90 días.
select public.s10_insert('bodyWeight', '2020-01-01', '{"localDate":"2020-01-01"}'::jsonb, true,
  now() - interval '100 days', now() - interval '100 days', now() - interval '100 days');
select public.s10_insert('bodyWeight', '2020-01-02', '{"localDate":"2020-01-02"}'::jsonb, true,
  now() - interval '10 days', now() - interval '10 days', now() - interval '10 days');
select is(public.sync_purge_tombstones(), 1::bigint, 'purga S10: borra solo el tombstone simple de más de 90 días');
select ok(not exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = '2020-01-01'),
  'purga S10: tombstone simple viejo desaparece');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = '2020-01-02'),
  'purga S10: tombstone simple reciente queda');
select throws_ok(
  $$select public.sync_purge_tombstones(0)$$,
  '22023', 'invalid_days', 'purga S10: p_days inválido no ejecuta');

-- Repetir la purga no cambia nada ni rompe por tombstones ya ausentes.
select is(public.sync_purge_tombstones(), 0::bigint, 'purga S10: segunda pasada idempotente sin borrados');
select ok(exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 's-live')
  and exists(select 1 from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key = 'j-wait'),
  'purga S10: repetir no toca hijos conservados');
select is((select count(*) from public.sync_records where user_id = 'f0000000-0000-4000-8000-000000000001' and record_key in ('r-wait','d-wait','i-wait')), 3::bigint,
  'purga S10: la cadena en espera sigue completa tras repetir');

-- Roles cliente no pueden ejecutar la purga.
set local role authenticated;
set local request.jwt.claims = '{"sub": "f0000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$select public.sync_purge_tombstones()$$,
  '42501', null, 'purga S10: authenticated no puede ejecutar la purga');
reset role;

select * from finish();
rollback;
