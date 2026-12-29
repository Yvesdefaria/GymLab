-- Propósito: garantiza privilegios, RLS y aislamiento de sync_records, el único escritor por RPC,
--   el rechazo de anon, tombstones, la cascada desde auth.users y la vista de uso sin grants.
-- Cubre: F150 U1 · diseño §7.2 bloques 1-5, 10, 12 y 13 · Ejecutar: npx supabase test db

create extension if not exists pgtap with schema extensions;

begin;

set local search_path = public, extensions;

select plan(44);

-- Ayuda de prueba: arma una fila del contrato de sync_push (Apéndice B del diseño).
create function public.sync_test_row(
  p_table text,
  p_key text,
  p_uid uuid default null,
  p_ts timestamptz default now(),
  p_data jsonb default '{}'::jsonb,
  p_deleted boolean default false,
  p_deleted_at timestamptz default null,
  p_device text default null,
  p_send text default null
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
    'device', p_device,
    'send_id', coalesce(p_send, gen_random_uuid()::text)
  );
$$;

grant execute on function public.sync_test_row(text, text, uuid, timestamptz, jsonb, boolean, timestamptz, text, text) to authenticated;

-- Usuarios de prueba (A dueño, B otro, C para la cascada).
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'a@sync.rls.test'),
  ('b0000000-0000-4000-8000-000000000001', 'b@sync.rls.test'),
  ('c0000000-0000-4000-8000-000000000001', 'c@sync.rls.test');

-- ============================================================================
-- Bloque 1: privilegios
-- ============================================================================
select ok(not has_table_privilege('anon', 'public.sync_records', 'select'), 'anon no tiene select sobre sync_records');
select ok(not has_table_privilege('anon', 'public.sync_records', 'insert'), 'anon no tiene insert sobre sync_records');
select ok(not has_table_privilege('anon', 'public.sync_records', 'update'), 'anon no tiene update sobre sync_records');
select ok(not has_table_privilege('anon', 'public.sync_records', 'delete'), 'anon no tiene delete sobre sync_records');
select ok(not has_function_privilege('anon', 'public.sync_push(jsonb)', 'execute'), 'anon no ejecuta sync_push');
select ok(not has_function_privilege('anon', 'public.sync_pull(jsonb, integer)', 'execute'), 'anon no ejecuta sync_pull');
select ok(has_table_privilege('authenticated', 'public.sync_records', 'select'), 'authenticated tiene select sobre sync_records');
select ok(not has_table_privilege('authenticated', 'public.sync_records', 'insert'), 'authenticated no tiene insert sobre sync_records');
select ok(not has_table_privilege('authenticated', 'public.sync_records', 'update'), 'authenticated no tiene update sobre sync_records');
select ok(not has_table_privilege('authenticated', 'public.sync_records', 'delete'), 'authenticated no tiene delete sobre sync_records');
select ok(has_function_privilege('authenticated', 'public.sync_push(jsonb)', 'execute'), 'authenticated ejecuta sync_push');
select ok(has_function_privilege('authenticated', 'public.sync_pull(jsonb, integer)', 'execute'), 'authenticated ejecuta sync_pull');
select ok(not has_function_privilege('authenticated', 'public.sync_purge_tombstones(integer)', 'execute'), 'authenticated no ejecuta la purga de tombstones');
select ok(not has_sequence_privilege('authenticated', 'public.sync_revision_seq', 'usage'), 'authenticated no puede asignar revisiones');
select ok(not has_sequence_privilege('anon', 'public.sync_revision_seq', 'usage'), 'anon no puede asignar revisiones');

-- ============================================================================
-- Bloque 2: anon recibe 42501 antes de cualquier política
-- ============================================================================
set local role anon;
select throws_ok('select count(*) from public.sync_records', '42501', null, 'anon recibe 42501 al leer sync_records');
select throws_ok($$ select public.sync_push('[]'::jsonb) $$, '42501', null, 'anon recibe 42501 al llamar sync_push');
reset role;

-- Sesión authenticated sin sub (auth.uid() nulo): sync_push responde unauthorized (28000).
set local role authenticated;
set local request.jwt.claims = '';
select throws_ok($$ select public.sync_push('[]'::jsonb) $$, '28000', 'unauthorized', 'sync_push rechaza una sesión sin auth.uid()');
reset role;

-- ============================================================================
-- Bloque 3: A empuja una fila; B no la ve por select ni por pull; A sí
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(
    public.sync_test_row(
      'workouts',
      'a1000000-0000-4000-8000-000000000001',
      'a1000000-0000-4000-8000-000000000001'::uuid,
      timestamptz '2026-01-02T10:00:00Z',
      '{"uid":"a1000000-0000-4000-8000-000000000001","notes":"A"}'::jsonb
    )
  )) -> 'results' -> 0 ->> 'status',
  'applied',
  'A empuja una fila propia'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.sync_records), 0, 'B no ve por select directo la fila de A');
select is((select count(*)::int from public.sync_pull('{}'::jsonb, 500)), 0, 'B no ve por sync_pull la fila de A');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.sync_records), 1, 'A ve su propia fila por select directo');
select is((select count(*)::int from public.sync_pull('{}'::jsonb, 500)), 1, 'A ve su propia fila por sync_pull');
reset role;

-- ============================================================================
-- Bloque 4: B empuja con user_id de A en el payload; queda con user_id = B
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(
    public.sync_test_row(
      'workouts',
      'b1000000-0000-4000-8000-000000000001',
      'b1000000-0000-4000-8000-000000000001'::uuid,
      timestamptz '2026-01-03T10:00:00Z',
      '{"uid":"b1000000-0000-4000-8000-000000000001","notes":"B"}'::jsonb
    ) || jsonb_build_object('user_id', 'a0000000-0000-4000-8000-000000000001')
  )) -> 'results' -> 0 ->> 'status',
  'applied',
  'B empuja una fila con user_id de A en el payload'
);
reset role;

select is(
  (select user_id::text from public.sync_records
    where table_name = 'workouts' and record_key = 'b1000000-0000-4000-8000-000000000001'),
  'b0000000-0000-4000-8000-000000000001',
  'la fila de B queda con user_id = B (el user_id del payload se ignora)'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.sync_records where record_key = 'b1000000-0000-4000-8000-000000000001'),
  0,
  'A no ve la fila que B empujó con user_id falso'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.sync_records where record_key = 'b1000000-0000-4000-8000-000000000001'),
  1,
  'B ve su propia fila'
);
reset role;

-- ============================================================================
-- Bloque 5: B intenta update/delete directo sobre una fila de A → 42501
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000001"}';
select throws_ok(
  $$ update public.sync_records set data = '{}'::jsonb where user_id = 'a0000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'B no puede hacer update directo sobre filas de A'
);
select throws_ok(
  $$ delete from public.sync_records where user_id = 'a0000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'B no puede hacer delete directo sobre filas de A'
);
reset role;

select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'a0000000-0000-4000-8000-000000000001'
      and record_key = 'a1000000-0000-4000-8000-000000000001'),
  'A',
  'la fila de A sigue intacta'
);

-- ============================================================================
-- Bloque 10: tombstones
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(
    public.sync_test_row(
      'workouts',
      'a1000000-0000-4000-8000-000000000001',
      'a1000000-0000-4000-8000-000000000001'::uuid,
      timestamptz '2026-01-02T11:00:00Z',
      '{}'::jsonb,
      true,
      timestamptz '2026-01-02T11:00:00Z'
    )
  )) -> 'results' -> 0 ->> 'status',
  'applied',
  'A borra su fila con un tombstone'
);
select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object(
      'table', 'workouts',
      'record_key', 'a2000000-0000-4000-8000-000000000001',
      'uid', 'a2000000-0000-4000-8000-000000000001',
      'client_updated_at', timestamptz '2026-01-02T12:00:00Z',
      'data', jsonb_build_object('uid', 'a2000000-0000-4000-8000-000000000001'),
      'deleted', true,
      'send_id', 'rls-tomb-missing'
    )
  )) -> 'results' -> 0 ->> 'status',
  'rejected',
  'deleted = true sin deleted_at se rechaza'
);
reset role;

select is(
  (select count(*)::int from public.sync_records
    where user_id = 'a0000000-0000-4000-8000-000000000001'
      and record_key = 'a1000000-0000-4000-8000-000000000001'
      and deleted
      and deleted_at is not null),
  1,
  'el tombstone queda en sync_records con deleted_at'
);
select is(
  (select count(*)::int from public.sync_records where record_key = 'a2000000-0000-4000-8000-000000000001'),
  0,
  'el tombstone inválido no escribe'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select is(
  (select count(*)::int from public.sync_pull('{}'::jsonb, 500) p
    where p.record_key = 'a1000000-0000-4000-8000-000000000001' and p.deleted),
  1,
  'sync_pull devuelve el tombstone'
);
reset role;

-- ============================================================================
-- Bloque 12: cascada al borrar el usuario en auth.users
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "c0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_push(jsonb_build_array(
    public.sync_test_row(
      'workouts',
      'c1000000-0000-4000-8000-000000000001',
      'c1000000-0000-4000-8000-000000000001'::uuid,
      timestamptz '2026-01-04T10:00:00Z',
      '{"uid":"c1000000-0000-4000-8000-000000000001"}'::jsonb
    )
  )) -> 'results' -> 0 ->> 'status',
  'applied',
  'C empuja una fila'
);
reset role;

select is(
  (select count(*)::int from public.sync_records where user_id = 'c0000000-0000-4000-8000-000000000001'),
  1,
  'la fila de C existe antes de borrar el usuario'
);
select lives_ok(
  $$ delete from auth.users where id = 'c0000000-0000-4000-8000-000000000001' $$,
  'borrar el usuario de auth funciona'
);
select is(
  (select count(*)::int from public.sync_records where user_id = 'c0000000-0000-4000-8000-000000000001'),
  0,
  'on delete cascade limpia sync_records al borrar auth.users'
);

-- ============================================================================
-- Bloque 13: la vista de uso no es legible por roles cliente
-- ============================================================================
select ok(not has_table_privilege('anon', 'public.sync_usage_by_user', 'select'), 'anon no puede leer sync_usage_by_user');
select ok(not has_table_privilege('authenticated', 'public.sync_usage_by_user', 'select'), 'authenticated no puede leer sync_usage_by_user');
select ok(
  exists(
    select 1 from public.sync_usage_by_user u
     where u.user_id = 'a0000000-0000-4000-8000-000000000001' and u.rows >= 1
  ),
  'el dueño de la base lee la vista de uso'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001"}';
select throws_ok('select * from public.sync_usage_by_user', '42501', null, 'authenticated recibe 42501 sobre la vista de uso');
reset role;

set local role anon;
select throws_ok('select * from public.sync_usage_by_user', '42501', null, 'anon recibe 42501 sobre la vista de uso');
reset role;

select * from finish();
rollback;
