-- Transactional RLS smoke test for Track-IT (safe rollback).
-- Run against the dedicated Track-IT development Supabase project only.

begin;

do $$
declare
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_w_id uuid := gen_random_uuid();
  v_count integer;
begin
  -- Verify RLS is enabled on all Track-IT tables
  select count(*) into v_count
  from pg_tables
  where schemaname = 'public'
    and tablename in ('program_settings', 'workouts', 'daily_logs', 'checkins', 'sync_operations', 'sync_change_log')
    and rowsecurity = true;

  if v_count <> 6 then
    raise exception 'Expected RLS enabled on 6 tables, found %', v_count;
  end if;

  raise notice 'RLS enabled check passed (6/6 tables).';
end $$;

rollback;
