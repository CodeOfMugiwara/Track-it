-- Track-IT — Initial Supabase PostgreSQL Schema, RLS, Idempotent Sync & Delta Feed.
-- Target: Dedicated Track-IT Supabase project (separate from Spendly).

create extension if not exists pgcrypto;

-- 1. Program Settings (one row per user, key='active')
create table if not exists public.program_settings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null default 'active' check (key = 'active'),
  start_date date not null,
  phase_override smallint check (phase_override is null or phase_override in (1, 2, 3)),
  deload_auto boolean not null default true,
  ladder_levels jsonb not null default '{"pushup":1,"leg":3,"core":2}'::jsonb,
  evening_walk_goal_min integer not null default 25 check (evening_walk_goal_min between 5 and 180),
  rest_seconds_default integer not null default 75 check (rest_seconds_default between 15 and 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 2. Workouts
create table if not exists public.workouts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  template text not null check (template in ('full_body_a', 'full_body_b', 'full_body_c', 'mobility', 'cardio', 'rest')),
  date date not null,
  day_number integer not null check (day_number between 1 and 90),
  phase smallint not null check (phase in (1, 2, 3)),
  status text not null check (status in ('in_progress', 'completed')),
  duration_sec integer not null default 0 check (duration_sec between 0 and 18000),
  warmup_done boolean not null default false,
  cooldown_done boolean not null default false,
  is_deload boolean not null default false,
  warmup_checks jsonb not null default '{}'::jsonb,
  cooldown_checks jsonb not null default '{}'::jsonb,
  sets jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_workouts_user_date on public.workouts (user_id, date desc);

-- 3. Daily Logs (evening walks, mobility flag, sleep consistency)
create table if not exists public.daily_logs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  evening_walk_min integer not null default 0 check (evening_walk_min between 0 and 300),
  evening_walk_done boolean not null default false,
  morning_mobility_done boolean not null default false,
  sleep_target_met boolean not null default false,
  bedtime text not null default '',
  wake_time text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, date)
);

create index if not exists idx_daily_logs_user_date on public.daily_logs (user_id, date desc);

-- 4. 30-Day & Bi-Weekly Check-ins
create table if not exists public.checkins (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  milestone_day integer check (milestone_day is null or milestone_day in (1, 30, 60, 90)),
  max_pushups integer check (max_pushups is null or max_pushups between 0 and 500),
  max_plank_sec integer check (max_plank_sec is null or max_plank_sec between 0 and 3600),
  weight_kg numeric(5,1) check (weight_kg is null or weight_kg between 25 and 300),
  waist_cm numeric(5,1) check (waist_cm is null or waist_cm between 40 and 200),
  run_duration_min numeric(5,1) check (run_duration_min is null or run_duration_min between 0 and 300),
  form_video_recorded boolean not null default false,
  photos_recorded boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_checkins_user_date on public.checkins (user_id, date desc);

-- 5. Sync Operations (idempotency log)
create table if not exists public.sync_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  operation_type text not null,
  entity_type text not null,
  entity_id text not null,
  payload jsonb not null,
  client_created_at timestamptz,
  processed_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

-- 6. Sync Change Feed (monotonic cursor per transaction)
create table if not exists public.sync_change_log (
  seq_id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  operation_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_sync_change_log_user_seq on public.sync_change_log (user_id, seq_id asc);

-- Enable Row Level Security on every table
alter table public.program_settings enable row level security;
alter table public.workouts enable row level security;
alter table public.daily_logs enable row level security;
alter table public.checkins enable row level security;
alter table public.sync_operations enable row level security;
alter table public.sync_change_log enable row level security;

-- Strict per-user RLS policies
create policy "program_settings_owner_all" on public.program_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "workouts_owner_all" on public.workouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "daily_logs_owner_all" on public.daily_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "checkins_owner_all" on public.checkins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "sync_operations_owner_select" on public.sync_operations
  for select using (auth.uid() = user_id);

create policy "sync_change_log_owner_select" on public.sync_change_log
  for select using (auth.uid() = user_id);

-- Idempotent RPC: apply_sync_operation
create or replace function public.apply_sync_operation(
  p_operation_id uuid,
  p_operation_type text,
  p_entity_type text,
  p_entity_id text,
  p_payload jsonb,
  p_client_created_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing public.sync_operations%rowtype;
  v_rec jsonb;
  v_canonical jsonb;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select * into v_existing
  from public.sync_operations
  where user_id = v_user_id and operation_id = p_operation_id;

  if found then
    return jsonb_build_object('status', 'duplicate', 'operation_id', p_operation_id);
  end if;

  if p_operation_type = 'settings:upsert' then
    v_rec := p_payload->'settings';
    insert into public.program_settings (
      user_id, key, start_date, phase_override, deload_auto,
      ladder_levels, evening_walk_goal_min, rest_seconds_default, updated_at
    ) values (
      v_user_id,
      'active',
      (v_rec->>'startDate')::date,
      nullif(v_rec->>'phaseOverride', '')::smallint,
      coalesce((v_rec->>'deloadAuto')::boolean, true),
      coalesce(v_rec->'ladderLevels', '{"pushup":1,"leg":3,"core":2}'::jsonb),
      coalesce((v_rec->>'eveningWalkGoalMin')::integer, 25),
      coalesce((v_rec->>'restSecondsDefault')::integer, 75),
      coalesce((v_rec->>'updatedAt')::timestamptz, now())
    )
    on conflict (user_id, key) do update set
      start_date = excluded.start_date,
      phase_override = excluded.phase_override,
      deload_auto = excluded.deload_auto,
      ladder_levels = excluded.ladder_levels,
      evening_walk_goal_min = excluded.evening_walk_goal_min,
      rest_seconds_default = excluded.rest_seconds_default,
      updated_at = excluded.updated_at;
    v_canonical := v_rec;

  elsif p_operation_type = 'workout:upsert' then
    v_rec := p_payload->'workout';
    insert into public.workouts (
      id, user_id, template, date, day_number, phase, status,
      duration_sec, warmup_done, cooldown_done, is_deload,
      warmup_checks, cooldown_checks, sets, notes, created_at, updated_at, deleted_at
    ) values (
      (v_rec->>'id')::uuid,
      v_user_id,
      v_rec->>'template',
      (v_rec->>'date')::date,
      (v_rec->>'dayNumber')::integer,
      (v_rec->>'phase')::smallint,
      v_rec->>'status',
      coalesce((v_rec->>'durationSec')::integer, 0),
      coalesce((v_rec->>'warmupDone')::boolean, false),
      coalesce((v_rec->>'cooldownDone')::boolean, false),
      coalesce((v_rec->>'isDeload')::boolean, false),
      coalesce(v_rec->'warmupChecks', '{}'::jsonb),
      coalesce(v_rec->'cooldownChecks', '{}'::jsonb),
      coalesce(v_rec->'sets', '[]'::jsonb),
      coalesce(v_rec->>'notes', ''),
      coalesce((v_rec->>'createdAt')::timestamptz, now()),
      coalesce((v_rec->>'updatedAt')::timestamptz, now()),
      nullif(v_rec->>'deletedAt', '')::timestamptz
    )
    on conflict (id) do update set
      template = excluded.template,
      date = excluded.date,
      day_number = excluded.day_number,
      phase = excluded.phase,
      status = excluded.status,
      duration_sec = excluded.duration_sec,
      warmup_done = excluded.warmup_done,
      cooldown_done = excluded.cooldown_done,
      is_deload = excluded.is_deload,
      warmup_checks = excluded.warmup_checks,
      cooldown_checks = excluded.cooldown_checks,
      sets = excluded.sets,
      notes = excluded.notes,
      updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at
    where public.workouts.user_id = v_user_id;
    v_canonical := v_rec;

  elsif p_operation_type = 'workout:delete' then
    update public.workouts
    set deleted_at = coalesce(nullif(p_payload->>'deletedAt', '')::timestamptz, now()),
        updated_at = now()
    where id = (p_payload->>'id')::uuid and user_id = v_user_id;
    select jsonb_build_object(
      'id', w.id, 'template', w.template, 'date', w.date,
      'dayNumber', w.day_number, 'phase', w.phase, 'status', w.status,
      'durationSec', w.duration_sec, 'warmupDone', w.warmup_done,
      'cooldownDone', w.cooldown_done, 'isDeload', w.is_deload,
      'warmupChecks', w.warmup_checks, 'cooldownChecks', w.cooldown_checks,
      'sets', w.sets, 'notes', w.notes,
      'createdAt', w.created_at, 'updatedAt', w.updated_at, 'deletedAt', w.deleted_at
    ) into v_canonical from public.workouts w where w.id = (p_payload->>'id')::uuid and w.user_id = v_user_id;

  elsif p_operation_type = 'daily_log:upsert' then
    v_rec := p_payload->'dailyLog';
    insert into public.daily_logs (
      id, user_id, date, evening_walk_min, evening_walk_done,
      morning_mobility_done, sleep_target_met, bedtime, wake_time,
      notes, created_at, updated_at, deleted_at
    ) values (
      (v_rec->>'id')::uuid,
      v_user_id,
      (v_rec->>'date')::date,
      coalesce((v_rec->>'eveningWalkMin')::integer, 0),
      coalesce((v_rec->>'eveningWalkDone')::boolean, false),
      coalesce((v_rec->>'morningMobilityDone')::boolean, false),
      coalesce((v_rec->>'sleepTargetMet')::boolean, false),
      coalesce(v_rec->>'bedtime', ''),
      coalesce(v_rec->>'wakeTime', ''),
      coalesce(v_rec->>'notes', ''),
      coalesce((v_rec->>'createdAt')::timestamptz, now()),
      coalesce((v_rec->>'updatedAt')::timestamptz, now()),
      nullif(v_rec->>'deletedAt', '')::timestamptz
    )
    on conflict (user_id, date) do update set
      evening_walk_min = excluded.evening_walk_min,
      evening_walk_done = excluded.evening_walk_done,
      morning_mobility_done = excluded.morning_mobility_done,
      sleep_target_met = excluded.sleep_target_met,
      bedtime = excluded.bedtime,
      wake_time = excluded.wake_time,
      notes = excluded.notes,
      updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at;
    v_canonical := v_rec;

  elsif p_operation_type = 'checkin:upsert' then
    v_rec := p_payload->'checkin';
    insert into public.checkins (
      id, user_id, date, milestone_day, max_pushups, max_plank_sec,
      weight_kg, waist_cm, run_duration_min, form_video_recorded,
      photos_recorded, notes, created_at, updated_at, deleted_at
    ) values (
      (v_rec->>'id')::uuid,
      v_user_id,
      (v_rec->>'date')::date,
      nullif(v_rec->>'milestoneDay', '')::integer,
      nullif(v_rec->>'maxPushups', '')::integer,
      nullif(v_rec->>'maxPlankSec', '')::integer,
      nullif(v_rec->>'weightKg', '')::numeric,
      nullif(v_rec->>'waistCm', '')::numeric,
      nullif(v_rec->>'runDurationMin', '')::numeric,
      coalesce((v_rec->>'formVideoRecorded')::boolean, false),
      coalesce((v_rec->>'photosRecorded')::boolean, false),
      coalesce(v_rec->>'notes', ''),
      coalesce((v_rec->>'createdAt')::timestamptz, now()),
      coalesce((v_rec->>'updatedAt')::timestamptz, now()),
      nullif(v_rec->>'deletedAt', '')::timestamptz
    )
    on conflict (id) do update set
      date = excluded.date,
      milestone_day = excluded.milestone_day,
      max_pushups = excluded.max_pushups,
      max_plank_sec = excluded.max_plank_sec,
      weight_kg = excluded.weight_kg,
      waist_cm = excluded.waist_cm,
      run_duration_min = excluded.run_duration_min,
      form_video_recorded = excluded.form_video_recorded,
      photos_recorded = excluded.photos_recorded,
      notes = excluded.notes,
      updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at
    where public.checkins.user_id = v_user_id;
    v_canonical := v_rec;

  elsif p_operation_type = 'checkin:delete' then
    update public.checkins
    set deleted_at = coalesce(nullif(p_payload->>'deletedAt', '')::timestamptz, now()),
        updated_at = now()
    where id = (p_payload->>'id')::uuid and user_id = v_user_id;
    select jsonb_build_object(
      'id', c.id, 'date', c.date, 'milestoneDay', c.milestone_day,
      'maxPushups', c.max_pushups, 'maxPlankSec', c.max_plank_sec,
      'weightKg', c.weight_kg, 'waistCm', c.waist_cm,
      'runDurationMin', c.run_duration_min,
      'formVideoRecorded', c.form_video_recorded,
      'photosRecorded', c.photos_recorded, 'notes', c.notes,
      'createdAt', c.created_at, 'updatedAt', c.updated_at, 'deletedAt', c.deleted_at
    ) into v_canonical from public.checkins c where c.id = (p_payload->>'id')::uuid and c.user_id = v_user_id;

  else
    raise exception 'Invalid sync operation type: %', p_operation_type using errcode = '22023';
  end if;

  insert into public.sync_operations (user_id, operation_id, operation_type, entity_type, entity_id, payload, client_created_at)
  values (v_user_id, p_operation_id, p_operation_type, p_entity_type, p_entity_id, p_payload, p_client_created_at);

  if v_canonical is not null then
    insert into public.sync_change_log (user_id, entity_type, entity_id, operation_type, payload)
    values (v_user_id, p_entity_type, p_entity_id, p_operation_type, v_canonical);
  end if;

  return jsonb_build_object('status', 'applied', 'operation_id', p_operation_id);
end;
$$;

-- Consistent delta pull RPC
create or replace function public.pull_sync_changes(
  p_after_cursor bigint default 0,
  p_limit integer default 200
)
returns table (
  seq_id bigint,
  entity_type text,
  entity_id text,
  operation_type text,
  payload jsonb,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select c.seq_id, c.entity_type, c.entity_id, c.operation_type, c.payload, c.created_at
  from public.sync_change_log c
  where c.user_id = auth.uid()
    and c.seq_id > coalesce(p_after_cursor, 0)
  order by c.seq_id asc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

revoke all on function public.apply_sync_operation(uuid, text, text, text, jsonb, timestamptz) from public;
grant execute on function public.apply_sync_operation(uuid, text, text, text, jsonb, timestamptz) to authenticated;

revoke all on function public.pull_sync_changes(bigint, integer) from public;
grant execute on function public.pull_sync_changes(bigint, integer) to authenticated;
