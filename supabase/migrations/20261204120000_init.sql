-- Схема PeriodisationApp. Таблиці 1:1 з Dexie-схемою (src/data/dexie/db.ts), snake_case.
-- Кожен рядок належить користувачу (user_id) і захищений RLS: бачиш і змінюєш лише своє.
-- Розбори та чат AI-тренера тут НЕ зберігаються (вони на пристрої) — лише денний лічильник викликів.

-- ───────────────────────── Таблиці ─────────────────────────

create table public.profiles (
  id uuid primary key,
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  bodyweight_kg double precision,
  weight_class text not null default '',
  competition_name text not null default '',
  competition_date date,
  one_rep_max_kg jsonb not null,
  goal_kg jsonb not null,
  priority_lift text check (priority_lift in ('squat', 'bench', 'deadlift')),
  injuries text not null default '',
  technique_notes text not null default '',
  equipment jsonb not null,
  periodization text not null check (periodization in ('block', 'dup', 'linear')),
  days_per_week int not null check (days_per_week in (3, 4)),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  type text not null check (type in ('block', 'dup', 'linear')),
  start_date date not null,
  competition_date date,
  total_weeks int not null,
  days_per_week int not null,
  one_rep_max_kg jsonb not null,
  active boolean not null default true,
  revision int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_user_active_idx on public.plans (user_id, active);

create table public.plan_weeks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  week_index int not null,
  phase text not null,
  start_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_weeks_plan_idx on public.plan_weeks (plan_id);

create table public.planned_sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  week_index int not null,
  day_index int not null,
  date date not null,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index planned_sessions_plan_idx on public.planned_sessions (plan_id);

create table public.planned_exercises (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  session_id uuid not null references public.planned_sessions (id) on delete cascade,
  sort_order int not null,
  lift text not null check (lift in ('squat', 'bench', 'deadlift')),
  sets int not null check (sets >= 1),
  reps int not null check (reps >= 1),
  percent_1rm double precision not null,
  weight_kg double precision not null check (weight_kg >= 0),
  target_rpe double precision not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index planned_exercises_plan_idx on public.planned_exercises (plan_id);
create index planned_exercises_session_idx on public.planned_exercises (session_id);

create table public.plan_revisions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  revision int not null,
  reason text not null,
  coach_review_id text, -- розбір живе на пристрої, тому без FK
  recommendation_index int,
  changes jsonb not null, -- [{exerciseId, before: {...}, after: {...}}]
  reverted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_revisions_plan_idx on public.plan_revisions (plan_id);

create table public.workout_logs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  session_id uuid not null unique references public.planned_sessions (id) on delete cascade,
  date date not null,
  status text not null check (status in ('in_progress', 'completed', 'skipped')),
  notes text not null default '',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workout_logs_plan_idx on public.workout_logs (plan_id);

create table public.logged_sets (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_id uuid not null references public.workout_logs (id) on delete cascade,
  planned_exercise_id uuid references public.planned_exercises (id) on delete set null,
  lift text not null check (lift in ('squat', 'bench', 'deadlift')),
  set_index int not null,
  weight_kg double precision not null,
  reps int not null,
  rpe double precision,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index logged_sets_log_idx on public.logged_sets (log_id);
create index logged_sets_exercise_idx on public.logged_sets (planned_exercise_id);

-- ───────────────────────── RLS ─────────────────────────

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'plans', 'plan_weeks', 'planned_sessions', 'planned_exercises',
    'plan_revisions', 'workout_logs', 'logged_sets'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;

-- ───────────────────────── Атомарні операції ─────────────────────────
-- security invoker: виконуються з правами користувача, тож RLS діє.

-- Зберігає згенерований план (рядки в snake_case) і робить його єдиним активним.
create or replace function public.save_generated_plan(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_id uuid := (p -> 'plan' ->> 'id')::uuid;
begin
  update public.plans set active = false, updated_at = now()
    where user_id = auth.uid() and active;

  insert into public.plans select * from jsonb_populate_record(null::public.plans, p -> 'plan');
  insert into public.plan_weeks select * from jsonb_populate_recordset(null::public.plan_weeks, p -> 'weeks');
  insert into public.planned_sessions select * from jsonb_populate_recordset(null::public.planned_sessions, p -> 'sessions');
  insert into public.planned_exercises select * from jsonb_populate_recordset(null::public.planned_exercises, p -> 'exercises');
  return new_id;
end $$;

-- Застосовує зміни вправ (вже перевірені генератором) і записує ревізію. Повертає ревізію.
create or replace function public.apply_plan_changes(
  p_id uuid, p_plan_id uuid, p_changes jsonb, p_reason text, p_review_id text, p_rec_index int
)
returns public.plan_revisions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c jsonb;
  rev int;
  result public.plan_revisions;
begin
  for c in select * from jsonb_array_elements(p_changes) loop
    update public.planned_exercises set
      sets = (c -> 'after' ->> 'sets')::int,
      reps = (c -> 'after' ->> 'reps')::int,
      weight_kg = (c -> 'after' ->> 'weightKg')::double precision,
      percent_1rm = (c -> 'after' ->> 'percent1RM')::double precision,
      target_rpe = (c -> 'after' ->> 'targetRpe')::double precision,
      updated_at = now()
    where id = (c ->> 'exerciseId')::uuid and plan_id = p_plan_id;
    if not found then
      raise exception 'Вправу % не знайдено', c ->> 'exerciseId';
    end if;
  end loop;

  update public.plans set revision = revision + 1, updated_at = now()
    where id = p_plan_id returning revision into rev;
  if rev is null then
    raise exception 'План не знайдено';
  end if;

  insert into public.plan_revisions (id, plan_id, revision, reason, coach_review_id, recommendation_index, changes)
    values (p_id, p_plan_id, rev, p_reason, p_review_id, p_rec_index, p_changes)
    returning * into result;
  return result;
end $$;

-- Відкочує ревізію: повертає значення «до».
create or replace function public.revert_plan_revision(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.plan_revisions;
  c jsonb;
begin
  select * into r from public.plan_revisions where id = p_id;
  if r.id is null then
    raise exception 'Ревізію не знайдено';
  end if;
  if r.reverted_at is not null then
    return;
  end if;
  for c in select * from jsonb_array_elements(r.changes) loop
    update public.planned_exercises set
      sets = (c -> 'before' ->> 'sets')::int,
      reps = (c -> 'before' ->> 'reps')::int,
      weight_kg = (c -> 'before' ->> 'weightKg')::double precision,
      percent_1rm = (c -> 'before' ->> 'percent1RM')::double precision,
      target_rpe = (c -> 'before' ->> 'targetRpe')::double precision,
      updated_at = now()
    where id = (c ->> 'exerciseId')::uuid;
  end loop;
  update public.plan_revisions set reverted_at = now(), updated_at = now() where id = p_id;
end $$;

-- Повністю замінює підходи тренування.
create or replace function public.replace_logged_sets(p_log_id uuid, p_sets jsonb)
returns setof public.logged_sets
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.logged_sets where log_id = p_log_id;
  return query
    insert into public.logged_sets
    select * from jsonb_populate_recordset(null::public.logged_sets, p_sets)
    returning *;
end $$;

-- ───────────────────────── Ліміт AI-тренера ─────────────────────────
-- Лише лічильники, без тексту. Писати можна тільки через consume_coach_quota.

create table public.coach_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  reviews int not null default 0,
  chats int not null default 0,
  primary key (user_id, day)
);
alter table public.coach_usage enable row level security;
create policy "read own usage" on public.coach_usage for select to authenticated
  using (user_id = (select auth.uid()));

-- Атомарно списує один виклик. Повертає {allowed, remaining, limit}.
create or replace function public.consume_coach_quota(kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Kyiv')::date;
  lim int;
  used int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if kind = 'review' then lim := 3;
  elsif kind = 'chat' then lim := 30;
  else raise exception 'unknown kind %', kind;
  end if;

  insert into public.coach_usage (user_id, day) values (uid, today) on conflict do nothing;

  if kind = 'review' then
    update public.coach_usage set reviews = reviews + 1
      where user_id = uid and day = today and reviews < lim returning reviews into used;
  else
    update public.coach_usage set chats = chats + 1
      where user_id = uid and day = today and chats < lim returning chats into used;
  end if;

  if used is null then
    return jsonb_build_object('allowed', false, 'remaining', 0, 'limit', lim);
  end if;
  return jsonb_build_object('allowed', true, 'remaining', lim - used, 'limit', lim);
end $$;

revoke all on function public.consume_coach_quota(text) from public, anon;
grant execute on function public.consume_coach_quota(text) to authenticated;

revoke execute on function public.save_generated_plan(jsonb) from anon;
revoke execute on function public.apply_plan_changes(uuid, uuid, jsonb, text, text, int) from anon;
revoke execute on function public.revert_plan_revision(uuid) from anon;
revoke execute on function public.replace_logged_sets(uuid, jsonb) from anon;

-- ───────────────────────── Фото профілю ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: read own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
