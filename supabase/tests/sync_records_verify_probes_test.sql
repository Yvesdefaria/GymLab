-- Propósito: fija bordes de LWW, límites de pull y grants de funciones internas hallados en el verify de U1.
-- Cubre: F150 U1 · diseño §3.4, §3.5, §3.7 · Ejecutar: npx supabase test db
create extension if not exists pgtap with schema extensions;
begin;
set local search_path = public, extensions;
select plan(12);
insert into auth.users (id, email) values ('99000000-0000-4000-8000-000000000001', 'probe@sync.test');
select ok(not has_function_privilege('anon', 'public.sync_purge_tombstones(integer)', 'execute'), 'anon no ejecuta la purga');
select ok(not has_function_privilege('authenticated', 'public.sync_record_key(text,text,uuid,jsonb,text)', 'execute'), 'authenticated no ejecuta sync_record_key');
select ok(not has_function_privilege('anon', 'public.sync_record_key(text,text,uuid,jsonb,text)', 'execute'), 'anon no ejecuta sync_record_key');
select ok(
  exists(
    select 1 from pg_trigger t
     where t.tgname = 'sync_records_serialize'
       and t.tgrelid = 'public.sync_records'::regclass
       and not t.tgisinternal
       and t.tgenabled <> 'D'
  ),
  'C6: trigger sync_records_serialize existe y está habilitado'
);
select ok(
  not has_function_privilege('authenticated', 'public.sync_records_serialize()', 'execute'),
  'authenticated no ejecuta sync_records_serialize'
);
select ok(
  not has_function_privilege('anon', 'public.sync_records_serialize()', 'execute'),
  'anon no ejecuta sync_records_serialize'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"99000000-0000-4000-8000-000000000001"}';
select is(sync_push(jsonb_build_array(jsonb_build_object('table','bodyWeight','client_updated_at','2026-01-01T00:00:00Z','data','{"localDate":"2026-01-01"}'::jsonb,'deleted',true,'deleted_at','2026-01-01T00:00:00Z','send_id','probe-tomb')))->'results'->0->>'status','applied','tombstone inicial');
select is(sync_push(jsonb_build_array(jsonb_build_object('table','bodyWeight','client_updated_at','2026-01-01T00:00:00Z','data','{"localDate":"2026-01-01"}'::jsonb,'deleted',true,'deleted_at','2026-01-01T00:00:00Z','send_id','probe-tomb')))->'results'->0->>'status','stale','empate borrado/borrado queda stale');
select is(sync_push(jsonb_build_array(jsonb_build_object('table','bodyWeight','client_updated_at','2026-01-01T00:00:00Z','data','{"localDate":"2026-01-01","w":1}'::jsonb,'deleted',false,'send_id','probe-edit')))->'results'->0->>'status','stale','edición empatada no revive el tombstone');
select is(sync_push(jsonb_build_array(jsonb_build_object('table','meta','client_updated_at','2026-01-01T00:00:00Z','data','{"key":"periodization.activeUid","value":null}'::jsonb,'deleted',false,'send_id','probe-meta')))->'results'->0->>'status','applied','periodization.activeUid está permitida');
select is((select count(*)::int from sync_pull('{}'::jsonb, 0)), 1, 'p_limit 0 se acota a 1');
select is((select count(*)::int from sync_pull('{"bodyWeight":"abc"}'::jsonb, 500)), 2, 'cursor inválido lee desde 0');
reset role;
select * from finish();
rollback;
