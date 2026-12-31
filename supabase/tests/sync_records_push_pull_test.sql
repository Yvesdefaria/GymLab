-- Propósito: garantiza el motor de sync_push/sync_pull: LWW C7, empate a borrado, recorte de reloj,
--   revisión C6, validación y allowlists, paginación por cursores, cuota, purga y cascada de tombstones.
-- Cubre: F150 U1 · diseño §7.2 bloques 6-9 y 11, más cuota, purga y allowlists · Ejecutar: npx supabase test db

create extension if not exists pgtap with schema extensions;

begin;

set local search_path = public, extensions;

select plan(67);

-- Ayuda de prueba: arma una fila del contrato de sync_push (Apéndice B del diseño).
create function public.sync_engine_row(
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

-- Ayuda de prueba: empuja una sola fila y devuelve su resultado (sin el índice).
create function public.sync_engine_push1(p_row jsonb) returns jsonb
language sql
as $$
  select public.sync_push(jsonb_build_array(p_row)) -> 'results' -> 0;
$$;

grant execute on function public.sync_engine_row(text, text, uuid, timestamptz, jsonb, boolean, timestamptz, text, text) to authenticated;
grant execute on function public.sync_engine_push1(jsonb) to authenticated;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'lww@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000002', 'clock@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000003', 'valid@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000004', 'pull@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000005', 'other@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000006', 'qrows@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000007', 'qbytes@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000008', 'purge@sync.engine.test'),
  ('d0000000-0000-4000-8000-000000000009', 'memquota@sync.engine.test');

-- ============================================================================
-- Bloque 6: LWW (C7), empate gana borrado y reenvío idempotente
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000001"}';

select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-10T10:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000001","notes":"t1"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'LWW: edición t1 aplicada'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-10T09:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000001","notes":"t0"}'::jsonb)) - 'index',
  '{"status":"stale"}'::jsonb,
  'LWW: reenvío con t0 < t1 queda stale'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-10T11:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000001","notes":"t2"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'LWW: edición t2 > t1 aplicada'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-10T11:00:00Z',
    '{}'::jsonb, true, timestamptz '2026-01-10T11:00:00Z')) - 'index',
  '{"status":"applied"}'::jsonb,
  'LWW: empate entre edición y borrado gana el borrado'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2026-01-10T10:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000002","notes":"b1"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'LWW: edición inicial de la segunda fila aplicada'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2026-01-10T10:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000002","notes":"b2"}'::jsonb)) - 'index',
  '{"status":"stale"}'::jsonb,
  'LWW: empate entre ediciones queda stale (gana la existente)'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002'::uuid,
    timestamptz '2026-01-10T10:00:00Z',
    '{"uid":"e1000000-0000-4000-8000-000000000002","notes":"b1"}'::jsonb)) - 'index',
  '{"status":"stale"}'::jsonb,
  'LWW: reenvío idéntico es stale idempotente'
);
reset role;

select is(
  (select deleted from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'e1000000-0000-4000-8000-000000000001'),
  true,
  'LWW: la primera fila queda como tombstone'
);
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000001'
      and table_name = 'workouts'
      and record_key = 'e1000000-0000-4000-8000-000000000002'),
  'b1',
  'LWW: la segunda fila conserva la primera edición'
);

-- ============================================================================
-- Bloque 7: recorte de reloj del cliente
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000002"}';

select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e2000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001'::uuid,
    now() + interval '1 hour',
    '{"uid":"e2000000-0000-4000-8000-000000000001","notes":"future"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'recorte: edición con hora futura aplicada'
);
select is(
  public.sync_push(jsonb_build_array(
    public.sync_engine_row(
      'workouts', 'e2000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000002'::uuid,
      now() + interval '2 hours',
      '{"uid":"e2000000-0000-4000-8000-000000000002","notes":"first"}'::jsonb),
    public.sync_engine_row(
      'workouts', 'e2000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000002'::uuid,
      now() + interval '3 hours',
      '{"uid":"e2000000-0000-4000-8000-000000000002","notes":"second"}'::jsonb)
  )) -> 'results',
  '[{"index":1,"status":"applied"},{"index":2,"status":"applied"}]'::jsonb,
  'recorte: dos ediciones futuras del mismo lote no quedan empatadas'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e2000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000003'::uuid,
    now() + interval '1 hour',
    '{"uid":"e2000000-0000-4000-8000-000000000003","notes":"future"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'recorte: primera edición futura aplicada'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e2000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000003'::uuid,
    (select r.client_updated_at from public.sync_records r
      where r.user_id = 'd0000000-0000-4000-8000-000000000002'
        and r.table_name = 'workouts'
        and r.record_key = 'e2000000-0000-4000-8000-000000000003') + interval '1 microsecond',
    '{"uid":"e2000000-0000-4000-8000-000000000003","notes":"correct"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'recorte: una edición con hora correcta posterior al recorte gana'
);
reset role;

select ok(
  (select client_updated_at <= clock_timestamp() from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'e2000000-0000-4000-8000-000000000001'),
  'recorte: la hora futura guardada no supera el reloj del servidor'
);
select ok(
  (select client_updated_at > now() - interval '5 minutes' from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'e2000000-0000-4000-8000-000000000001'),
  'recorte: la hora guardada queda cerca de ahora'
);
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'e2000000-0000-4000-8000-000000000002'),
  'second',
  'recorte: la segunda edición futura del lote gana'
);
select is(
  (select data ->> 'notes' from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000002'
      and table_name = 'workouts'
      and record_key = 'e2000000-0000-4000-8000-000000000003'),
  'correct',
  'recorte: la edición con hora correcta posterior gana'
);

-- ============================================================================
-- Bloque 8: cada applied cambia revision y server_updated_at
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-11T10:00:00Z',
    '{"uid":"e3000000-0000-4000-8000-000000000001","notes":"v1"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'revisión: insert aplicado'
);
reset role;

create temporary table sync_engine_rev as
  select revision as r1, server_updated_at as s1
    from public.sync_records
   where user_id = 'd0000000-0000-4000-8000-000000000001'
     and table_name = 'workouts'
     and record_key = 'e3000000-0000-4000-8000-000000000001';

select ok((select r1 > 0 from sync_engine_rev), 'revisión: el insert recibe una revisión positiva');

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000001"}';
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-11T11:00:00Z',
    '{"uid":"e3000000-0000-4000-8000-000000000001","notes":"v2"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'revisión: update aplicado'
);
reset role;

select ok(
  (select r.revision > t.r1 from public.sync_records r, sync_engine_rev t
    where r.user_id = 'd0000000-0000-4000-8000-000000000001'
      and r.table_name = 'workouts'
      and r.record_key = 'e3000000-0000-4000-8000-000000000001'),
  'revisión: cada update aplicado asigna una revisión nueva'
);
select ok(
  (select r.server_updated_at > t.s1 from public.sync_records r, sync_engine_rev t
    where r.user_id = 'd0000000-0000-4000-8000-000000000001'
      and r.table_name = 'workouts'
      and r.record_key = 'e3000000-0000-4000-8000-000000000001'),
  'revisión: cada update aplicado cambia server_updated_at'
);

-- ============================================================================
-- Bloque 9: validación y allowlists
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000003"}';

select is(
  public.sync_engine_push1('"no-es-fila"'::jsonb) - 'index',
  '{"status":"rejected","reason":"invalid_fields"}'::jsonb,
  'validación: una fila que no es objeto se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'notATable', 'x', null, timestamptz '2026-01-12T10:00:00Z', '{}'::jsonb)) - 'index',
  '{"status":"rejected","reason":"unknown_table"}'::jsonb,
  'validación: tabla desconocida se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-12T10:00:00Z', '"no-es-objeto"'::jsonb)) - 'index',
  '{"status":"rejected","reason":"invalid_data"}'::jsonb,
  'validación: data no objeto se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-12T10:00:00Z',
    jsonb_build_object('uid', 'e4000000-0000-4000-8000-000000000001', 'notes', repeat('x', 70000)))) - 'index',
  '{"status":"rejected","reason":"invalid_data"}'::jsonb,
  'validación: data de más de 64 KiB se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'bodyWeight', '2026-13-45', null, timestamptz '2026-01-12T10:00:00Z',
    '{"localDate":"2026-13-45"}'::jsonb)) - 'index',
  '{"status":"rejected","reason":"invalid_key"}'::jsonb,
  'validación: localDate inválido se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'achievementClaims', '', null, timestamptz '2026-01-12T10:00:00Z',
    '{"claimKey":""}'::jsonb)) - 'index',
  '{"status":"rejected","reason":"invalid_key"}'::jsonb,
  'validación: claimKey vacío se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'meta', 'theme', null, timestamptz '2026-01-12T10:00:00Z',
    '{"key":"theme"}'::jsonb)) - 'index',
  '{"status":"rejected","reason":"invalid_key"}'::jsonb,
  'validación: clave de meta fuera de la allowlist se rechaza'
);
select is(
  public.sync_engine_push1(
    public.sync_engine_row(
      'workouts', 'e4000000-0000-4000-8000-000000000001', null,
      timestamptz '2026-01-12T10:00:00Z', '{"uid":"e4000000-0000-4000-8000-000000000001"}'::jsonb)
    || jsonb_build_object('uid', 'no-es-uuid')
  ) - 'index',
  '{"status":"rejected","reason":"invalid_fields"}'::jsonb,
  'validación: uid inválido se rechaza'
);
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'otra-clave', 'e4000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-01-12T10:00:00Z',
    '{"uid":"e4000000-0000-4000-8000-000000000001"}'::jsonb)) - 'index',
  '{"status":"rejected","reason":"invalid_key"}'::jsonb,
  'validación: record_key que no coincide con la identidad se rechaza'
);

select throws_ok(
  $$ select public.sync_push((
       select jsonb_agg(public.sync_engine_row(
         'workouts', gen_random_uuid()::text, gen_random_uuid(),
         timestamptz '2026-01-12T10:00:00Z', '{}'::jsonb))
       from generate_series(1, 501))) $$,
  '22023', 'batch_too_large',
  'validación: un lote de 501 filas se rechaza con batch_too_large'
);
select throws_ok(
  $$ select public.sync_push((
       select jsonb_agg(public.sync_engine_row(
         'workouts', gen_random_uuid()::text, gen_random_uuid(),
         timestamptz '2026-01-12T10:00:00Z', jsonb_build_object('notes', repeat('a', 60000))))
       from generate_series(1, 20))) $$,
  '22023', 'batch_too_large',
  'validación: un lote de más de 1 MB se rechaza con batch_too_large'
);
select throws_ok(
  $$ select public.sync_push('{}'::jsonb) $$,
  '22023', 'invalid_batch',
  'validación: un lote que no es array se rechaza con invalid_batch'
);

select is((select count(*)::int from public.sync_records), 0, 'validación: los rechazos no escriben nada');
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'meta', 'profileName', null, timestamptz '2026-01-12T10:00:00Z',
    '{"key":"profileName","value":"Ana"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'validación: una clave de meta de la allowlist sí se aplica'
);
select is((select count(*)::int from public.sync_records), 1, 'validación: solo la clave permitida quedó escrita');
reset role;

select throws_ok(
  $$ insert into public.sync_records (user_id, table_name, record_key, data, client_updated_at, revision)
     values ('d0000000-0000-4000-8000-000000000003', 'notATable', 'x', '{}'::jsonb, now(),
             nextval('public.sync_revision_seq')) $$,
  '23503', null,
  'allowlist: la FK rechaza una tabla desconocida'
);
select throws_ok(
  $$ insert into public.sync_records (user_id, table_name, record_key, data, client_updated_at, revision)
     values ('d0000000-0000-4000-8000-000000000003', 'meta', 'theme', '{"key":"theme"}'::jsonb, now(),
             nextval('public.sync_revision_seq')) $$,
  '23514', 'invalid_meta_key',
  'allowlist: el trigger rechaza una clave de meta fuera de la allowlist'
);
select set_eq(
  'select name from public.sync_tables',
  array[
    'workouts', 'workoutSets', 'routines', 'routineDays', 'routineItems', 'bodyWeight',
    'profile', 'bodyMeasurements', 'skinfolds', 'dailySteps', 'mealEntries', 'foods',
    'sessionJournals', 'benchmarkResults', 'periodizationPlans', 'workoutTemplates',
    'supplements', 'achievementClaims', 'activeProgram', 'exerciseNotes', 'meta'
  ]::text[],
  'allowlist: sync_tables contiene los 21 orígenes del diseño'
);
select set_eq(
  'select key from public.sync_meta_keys',
  array[
    'profileName', 'heightCm', 'bodySex', 'birthDate', 'stepsGoal',
    'strideLengthCm', 'onboardingAnswers', 'onboardingDone', 'exerciseFavorites', 'routineFavorites', 'periodization.activeUid',
    'achievementClaimsActivatedAt', 'achievementCumulativeBase', 'achievementPolicyActivation', 'achievementPrBase'
  ]::text[],
  'allowlist: sync_meta_keys contiene las 15 claves de SYNCED_META_KEYS'
);

-- ============================================================================
-- Bloque 11: sync_pull con cursores por tabla, límite y orden por revisión
-- ============================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000004"}';
select is(
  (select string_agg(e ->> 'status', ',')
     from jsonb_array_elements(
       public.sync_push(jsonb_build_array(
         public.sync_engine_row(
           'bodyWeight', '2026-02-10', null, timestamptz '2026-02-10T08:00:00Z',
           '{"localDate":"2026-02-10","weightKg":80}'::jsonb),
         public.sync_engine_row(
           'workouts', 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001'::uuid,
           timestamptz '2026-02-10T09:00:00Z',
           '{"uid":"f1000000-0000-4000-8000-000000000001","notes":"w1"}'::jsonb),
         public.sync_engine_row(
           'bodyWeight', '2026-02-11', null, timestamptz '2026-02-11T08:00:00Z',
           '{"localDate":"2026-02-11","weightKg":79.5}'::jsonb),
         public.sync_engine_row(
           'workouts', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000002'::uuid,
           timestamptz '2026-02-11T09:00:00Z',
           '{"uid":"f1000000-0000-4000-8000-000000000002","notes":"w2"}'::jsonb)
       )) -> 'results') e),
  'applied,applied,applied,applied',
  'pull: P empuja 4 filas en orden causal'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000005"}';
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'workouts', 'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001'::uuid,
    timestamptz '2026-02-12T10:00:00Z',
    '{"uid":"f2000000-0000-4000-8000-000000000001"}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'pull: otro usuario empuja su propia fila'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000004"}';

select results_eq(
  $$ select table_name, record_key from public.sync_pull('{}'::jsonb, 500) $$,
  $$ values
       ('bodyWeight'::text, '2026-02-10'::text),
       ('workouts', 'f1000000-0000-4000-8000-000000000001'),
       ('bodyWeight', '2026-02-11'),
       ('workouts', 'f1000000-0000-4000-8000-000000000002') $$,
  'pull: ordena por revisión, lee desde 0 y no devuelve filas ajenas'
);
select results_eq(
  $$ select table_name, record_key from public.sync_pull(
       jsonb_build_object('workouts', (
         select revision from public.sync_records
          where table_name = 'workouts' and record_key = 'f1000000-0000-4000-8000-000000000001')),
       500) $$,
  $$ values
       ('bodyWeight'::text, '2026-02-10'::text),
       ('bodyWeight', '2026-02-11'),
       ('workouts', 'f1000000-0000-4000-8000-000000000002') $$,
  'pull: respeta el cursor por tabla y una tabla ausente se lee desde 0'
);
select results_eq(
  $$ select table_name, record_key from public.sync_pull('{}'::jsonb, 2) $$,
  $$ values
       ('bodyWeight'::text, '2026-02-10'::text),
       ('workouts', 'f1000000-0000-4000-8000-000000000001') $$,
  'pull: respeta el límite de página'
);
select results_eq(
  $$ select table_name, record_key from public.sync_pull(
       jsonb_build_object(
         'bodyWeight', (select revision from public.sync_records
                         where table_name = 'bodyWeight' and record_key = '2026-02-10'),
         'workouts', (select revision from public.sync_records
                       where table_name = 'workouts' and record_key = 'f1000000-0000-4000-8000-000000000001')
       ), 2) $$,
  $$ values
       ('bodyWeight'::text, '2026-02-11'::text),
       ('workouts', 'f1000000-0000-4000-8000-000000000002') $$,
  'pull: la página siguiente avanza con los cursores por tabla'
);
select results_eq(
  $$ select table_name, record_key from public.sync_pull('{}'::jsonb, 500) $$,
  $$ select table_name, record_key from public.sync_pull('{}'::jsonb, 500) $$,
  'pull: repetir el mismo cursor devuelve el mismo lote'
);
select ok(
  (select coalesce(bool_and(rev > prev), true)
     from (
       select revision as rev, lag(revision) over (order by ord) as prev
         from public.sync_pull('{}'::jsonb, 500) with ordinality as t(
           table_name, record_key, uid, data, deleted, deleted_at,
           client_updated_at, server_updated_at, revision, ord
         )
     ) s),
  'pull: las revisiones crecen estrictamente en el orden devuelto'
);
select is(
  (select count(*)::int from public.sync_pull(
     jsonb_build_object(
       'bodyWeight', (select max(revision) from public.sync_records where table_name = 'bodyWeight'),
       'workouts', (select max(revision) from public.sync_records where table_name = 'workouts')
     ), 500)),
  0,
  'pull: con los cursores al día no devuelve filas'
);
reset role;

-- ============================================================================
-- Cuota por usuario: 50.000 filas y 20 MB se rechazan sin escrituras parciales
-- ============================================================================
insert into public.sync_records (
  user_id, table_name, record_key, uid, data, deleted, deleted_at,
  client_updated_at, server_updated_at, revision, device_id
)
select 'd0000000-0000-4000-8000-000000000006', 'workouts', 'seed-' || g, null,
       '{}'::jsonb, false, null, now(), now(), nextval('public.sync_revision_seq'), null
  from generate_series(1, 49999) g;

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000006"}';
select throws_ok(
  $$ select public.sync_push(jsonb_build_array(
       public.sync_engine_row(
         'bodyWeight', '2027-02-01', null, timestamptz '2027-01-01T10:00:00Z',
         '{"localDate":"2027-02-01","weightKg":80}'::jsonb),
       public.sync_engine_row(
         'bodyWeight', '2027-02-02', null, timestamptz '2027-01-01T10:00:00Z',
         '{"localDate":"2027-02-02","weightKg":81}'::jsonb)
     )) $$,
  '54000', 'quota_exceeded',
  'cuota: superar 50.000 filas rechaza el lote con quota_exceeded'
);
reset role;

select is(
  (select count(*)::bigint from public.sync_records where user_id = 'd0000000-0000-4000-8000-000000000006'),
  49999::bigint,
  'cuota: el rechazo por filas no deja escrituras parciales'
);
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000006'
      and record_key in ('2027-02-01', '2027-02-02')),
  0,
  'cuota: ninguna fila del lote rechazado quedó escrita'
);

-- Con la cuenta en 50.000 filas exactas, actualizar una fila existente no suma filas y sí se permite.
insert into public.sync_records (
  user_id, table_name, record_key, uid, data, deleted, deleted_at,
  client_updated_at, server_updated_at, revision, device_id
) values (
  'd0000000-0000-4000-8000-000000000006', 'bodyWeight', '2030-01-01', null,
  '{"localDate":"2030-01-01","weightKg":80}'::jsonb, false, null,
  timestamptz '2026-01-01T00:00:00Z', now(), nextval('public.sync_revision_seq'), null
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000006"}';
select is(
  public.sync_engine_push1(public.sync_engine_row(
    'bodyWeight', '2030-01-01', null, timestamptz '2026-02-01T00:00:00Z',
    '{"localDate":"2030-01-01","weightKg":81}'::jsonb)) - 'index',
  '{"status":"applied"}'::jsonb,
  'cuota: actualizar una fila existente con la cuenta en 50.000 filas se permite'
);
reset role;
select is(
  (select data ->> 'weightKg' from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000006'
      and table_name = 'bodyWeight' and record_key = '2030-01-01'),
  '81',
  'cuota: la actualización en el límite queda escrita'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000006"}';
select throws_ok(
  $$ select public.sync_push(jsonb_build_array(
       public.sync_engine_row(
         'bodyWeight', '2030-01-02', null, timestamptz '2026-02-01T00:00:00Z',
         '{"localDate":"2030-01-02","weightKg":82}'::jsonb)
     )) $$,
  '54000', 'quota_exceeded',
  'cuota: insertar una fila nueva con la cuenta en 50.000 filas se rechaza'
);
reset role;
select is(
  (select count(*)::bigint from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000006'),
  50000::bigint,
  'cuota: la actualización permitida no altera el conteo de 50.000 filas'
);
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000006'
      and record_key = '2030-01-02'),
  0,
  'cuota: la inserción rechazada en el límite no deja fila'
);

-- Siembra de ~20 MB con datos poco compresibles hasta quedar a menos de 40 KB del límite.
do $$
declare
  v_used bigint;
  v_g int := 0;
begin
  while true loop
    select coalesce(sum(pg_column_size(data)), 0) into v_used
      from public.sync_records
     where user_id = 'd0000000-0000-4000-8000-000000000007';
    exit when v_used >= 20971520 - 1500000;
    insert into public.sync_records (
      user_id, table_name, record_key, uid, data, deleted, deleted_at,
      client_updated_at, server_updated_at, revision, device_id
    )
    select 'd0000000-0000-4000-8000-000000000007', 'workouts', 'big-' || v_g || '-' || g, null,
           jsonb_build_object('blob', (
             select string_agg(md5(random()::text || g2::text), '') from generate_series(1, 1400) g2
           )),
           false, null, now(), now(), nextval('public.sync_revision_seq'), null
      from generate_series(1, 20) g;
    v_g := v_g + 1;
  end loop;

  while true loop
    select coalesce(sum(pg_column_size(data)), 0) into v_used
      from public.sync_records
     where user_id = 'd0000000-0000-4000-8000-000000000007';
    exit when v_used >= 20971520 - 40000;
    insert into public.sync_records (
      user_id, table_name, record_key, uid, data, deleted, deleted_at,
      client_updated_at, server_updated_at, revision, device_id
    )
    values (
      'd0000000-0000-4000-8000-000000000007', 'workouts', 'med-' || v_g, null,
      jsonb_build_object('blob', (
        select string_agg(md5(random()::text || g2::text), '') from generate_series(1, 1000) g2
      )),
      false, null, now(), now(), nextval('public.sync_revision_seq'), null
    );
    v_g := v_g + 1;
  end loop;
end $$;

select ok(
  (select u >= 20971520 - 40000 and u < 20971520
     from (
       select sum(pg_column_size(data)) as u
         from public.sync_records
        where user_id = 'd0000000-0000-4000-8000-000000000007'
     ) s),
  'cuota bytes: la siembra queda cerca del límite de 20 MB'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000007"}';
select throws_ok(
  $$ select public.sync_push(jsonb_build_array(
       public.sync_engine_row(
         'bodyWeight', '2027-03-01', null, timestamptz '2027-01-01T10:00:00Z',
         '{"localDate":"2027-03-01","weightKg":80}'::jsonb),
       public.sync_engine_row(
         'bodyWeight', '2027-03-02', null, timestamptz '2027-01-01T10:00:00Z',
         jsonb_build_object('localDate', '2027-03-02', 'blob', (
           select string_agg(md5(random()::text || g::text), '') from generate_series(1, 1900) g
         )))
     )) $$,
  '54000', 'quota_exceeded',
  'cuota bytes: superar 20 MB rechaza el lote con quota_exceeded'
);
reset role;

select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000007'
      and record_key in ('2027-03-01', '2027-03-02')),
  0,
  'cuota bytes: el rechazo por tamaño no deja escrituras parciales'
);

-- La memoria de envíos recortados cuenta en la cuota de filas.
insert into public.sync_records (
  user_id, table_name, record_key, uid, data, deleted, deleted_at,
  client_updated_at, server_updated_at, revision, device_id
)
select 'd0000000-0000-4000-8000-000000000009', 'workouts', 'mem-seed-' || g, null,
       '{}'::jsonb, false, null, now(), now(), nextval('public.sync_revision_seq'), null
  from generate_series(1, 49999) g;
insert into public.sync_clipped_sends (
  user_id, table_name, record_key, send_id, raw_client_updated_at, applied_at
) values (
  'd0000000-0000-4000-8000-000000000009', 'workouts', 'mem-seed-1', 'mem-send-1',
  now() + interval '1 hour', now()
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000009"}';
select throws_ok(
  $$ select public.sync_push(jsonb_build_array(
       public.sync_engine_row(
         'bodyWeight', '2026-03-01', null, timestamptz '2026-01-01T00:00:00Z',
         '{"localDate":"2026-03-01","weightKg":80}'::jsonb)
     )) $$,
  '54000', 'quota_exceeded',
  'cuota: la memoria de envíos recortados cuenta en el límite de 50.000 filas'
);
reset role;
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000009'
      and record_key = '2026-03-01'),
  0,
  'cuota: el rechazo por memoria llena no escribe la fila nueva'
);

-- ============================================================================
-- Purga de tombstones: solo los de más de 90 días
-- ============================================================================
insert into public.sync_records (
  user_id, table_name, record_key, uid, data, deleted, deleted_at,
  client_updated_at, server_updated_at, revision, device_id
) values
  ('d0000000-0000-4000-8000-000000000008', 'workouts', 'purge-old', null, '{}'::jsonb,
   true, now() - interval '100 days', now() - interval '91 days', now() - interval '91 days',
   nextval('public.sync_revision_seq'), null),
  ('d0000000-0000-4000-8000-000000000008', 'workouts', 'purge-recent', null, '{}'::jsonb,
   true, now() - interval '10 days', now() - interval '89 days', now() - interval '89 days',
   nextval('public.sync_revision_seq'), null),
  ('d0000000-0000-4000-8000-000000000008', 'workouts', 'purge-alive', null, '{"uid":"x"}'::jsonb,
   false, null, now() - interval '200 days', now() - interval '200 days',
   nextval('public.sync_revision_seq'), null);

select is(
  public.sync_purge_tombstones(),
  1::bigint,
  'purga: borra solo el tombstone con más de 90 días'
);
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000008' and record_key = 'purge-old'),
  0,
  'purga: el tombstone viejo desaparece'
);
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000008' and record_key = 'purge-recent'),
  1,
  'purga: el tombstone de 89 días queda'
);
select is(
  (select count(*)::int from public.sync_records
    where user_id = 'd0000000-0000-4000-8000-000000000008' and record_key = 'purge-alive'),
  1,
  'purga: una fila viva antigua no se toca'
);

select * from finish();
rollback;
