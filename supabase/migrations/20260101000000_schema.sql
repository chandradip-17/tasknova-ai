-- TASKNOVA schema.
--
-- Tenancy: every user-owned row carries user_id, and child rows reference their
-- parent through a composite key (parent_id, user_id). Foreign-key checks bypass
-- RLS, so without this a user could attach a row to somebody else's task by
-- guessing its id. With it, Postgres itself rejects the cross-tenant link.

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ── People ────────────────────────────────────────────────────────────────
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  headline     text not null default '' check (char_length(headline) <= 160),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.user_preferences (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  primary_goal        text not null default '' check (char_length(primary_goal) <= 200),
  work_start_min      int  not null default 540  check (work_start_min between 0 and 1439),
  work_end_min        int  not null default 1020 check (work_end_min between 1 and 1440),
  working_days        int[] not null default '{1,2,3,4,5}' check (working_days <@ '{0,1,2,3,4,5,6}'::int[]),
  theme               text not null default 'system' check (theme in ('system', 'light', 'dark')),
  timezone            text not null default 'UTC' check (char_length(timezone) <= 64),
  focus_minutes       int  not null default 25 check (focus_minutes between 5 and 120),
  break_minutes       int  not null default 5  check (break_minutes between 1 and 60),
  current_energy      text check (current_energy in ('low', 'medium', 'high')),
  energy_set_at       timestamptz,
  notify_deadlines    boolean not null default true,
  notify_overdue      boolean not null default true,
  notify_daily_plan   boolean not null default true,
  notify_focus        boolean not null default true,
  notify_achievements boolean not null default true,
  notify_push         boolean not null default false,
  notify_email        boolean not null default false,
  onboarded_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (work_end_min > work_start_min)
);

-- ── Goals → milestones / projects → tasks ─────────────────────────────────
create table public.goals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 4000),
  category     text not null default 'personal' check (char_length(category) <= 40),
  target_date  date,
  status       text not null default 'active' check (status in ('active', 'completed', 'archived')),
  source       text not null default 'manual' check (source in ('manual', 'ai', 'template')),
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)
);

create table public.milestones (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id      uuid not null,
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 2000),
  position     int  not null default 0,
  start_date   date,
  target_date  date,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade
);

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id     uuid,
  name        text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  color       text not null default 'violet' check (color in ('violet', 'blue', 'aqua', 'amber', 'rose', 'green')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id)
);

create table public.tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id          uuid,
  milestone_id     uuid,
  project_id       uuid,
  title            text not null check (char_length(title) between 1 and 300),
  description      text not null default '' check (char_length(description) <= 8000),
  status           text not null default 'todo' check (status in ('backlog', 'todo', 'in_progress', 'completed', 'archived')),
  priority         text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  impact           int  not null default 3 check (impact between 1 and 5),
  energy           text not null default 'medium' check (energy in ('low', 'medium', 'high')),
  estimate_minutes int  not null default 30 check (estimate_minutes between 5 and 2400),
  due_at           timestamptz,
  tags             text[] not null default '{}' check (cardinality(tags) <= 12),
  recurrence       text not null default 'none' check (recurrence in ('none', 'daily', 'weekdays', 'weekly', 'monthly')),
  position         double precision not null default 0,
  postponed_count  int  not null default 0 check (postponed_count >= 0),
  source           text not null default 'manual' check (source in ('manual', 'ai', 'template', 'recurrence')),
  last_activity_at timestamptz not null default now(),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id),
  check ((status = 'completed') = (completed_at is not null) or status = 'archived'),
  foreign key (goal_id, user_id)      references public.goals (id, user_id)      on delete set null (goal_id),
  foreign key (milestone_id, user_id) references public.milestones (id, user_id) on delete set null (milestone_id),
  foreign key (project_id, user_id)   references public.projects (id, user_id)   on delete set null (project_id)
);

create table public.task_dependencies (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id       uuid not null,
  depends_on_id uuid not null,
  created_at    timestamptz not null default now(),
  unique (task_id, depends_on_id),
  check (task_id <> depends_on_id),
  foreign key (task_id, user_id)       references public.tasks (id, user_id) on delete cascade,
  foreign key (depends_on_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create table public.subtasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id    uuid not null,
  title      text not null check (char_length(title) between 1 and 300),
  done       boolean not null default false,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create table public.attachments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id      uuid not null,
  kind         text not null check (kind in ('link', 'file')),
  name         text not null check (char_length(name) between 1 and 200),
  url          text check (url is null or url ~ '^https?://'),
  storage_path text check (char_length(storage_path) <= 1024),
  mime_type    text,
  size_bytes   int check (size_bytes is null or size_bytes between 0 and 10485760),
  created_at   timestamptz not null default now(),
  check ((kind = 'link' and url is not null) or (kind = 'file' and storage_path is not null)),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);

-- ── Time ──────────────────────────────────────────────────────────────────
create table public.schedule_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id    uuid,
  kind       text not null check (kind in ('task', 'break')),
  title      text not null check (char_length(title) between 1 and 300),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create table public.calendar_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 300),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  source      text not null default 'manual' check (source in ('manual', 'ics')),
  external_id text,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (user_id, external_id)
);

create table public.focus_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id         uuid,
  planned_minutes int not null check (planned_minutes between 1 and 180),
  actual_seconds  int not null check (actual_seconds between 0 and 10800),
  status          text not null check (status in ('completed', 'abandoned')),
  started_at      timestamptz not null,
  ended_at        timestamptz not null,
  created_at      timestamptz not null default now(),
  check (ended_at >= started_at),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id)
);

-- ── Motivation ────────────────────────────────────────────────────────────
create table public.achievements (
  code        text primary key,
  name        text not null,
  description text not null,
  icon        text not null,
  xp          int  not null check (xp >= 0),
  position    int  not null default 0
);

create table public.user_achievements (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  achievement_code text not null references public.achievements (code) on delete cascade,
  unlocked_at      timestamptz not null default now(),
  unique (user_id, achievement_code)
);

-- Append-only activity ledger. XP is the sum of this table, so it can always be
-- explained; dedupe_key makes every award idempotent.
create table public.productivity_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('task_created', 'task_completed', 'task_postponed', 'focus_completed', 'goal_completed', 'day_planned', 'achievement', 'challenge')),
  task_id     uuid,
  xp          int not null default 0 check (xp between 0 and 500),
  minutes     int not null default 0 check (minutes between 0 and 1440),
  meta        jsonb not null default '{}',
  dedupe_key  text not null,
  occurred_at timestamptz not null default now(),
  unique (user_id, dedupe_key),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id)
);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('deadline', 'overdue', 'daily_plan', 'focus', 'achievement')),
  title        text not null check (char_length(title) <= 200),
  body         text not null default '' check (char_length(body) <= 500),
  href         text not null default '/app' check (href like '/%' and href not like '//%'),
  dedupe_key   text not null,
  read_at      timestamptz,
  delivered_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null unique check (endpoint like 'https://%'),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- ── NOVA ──────────────────────────────────────────────────────────────────
create table public.ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null default 'New conversation' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid not null,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) <= 12000),
  actions         jsonb not null default '[]',
  source          text not null default 'user' check (source in ('user', 'claude', 'engine')),
  created_at      timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.ai_conversations (id, user_id) on delete cascade
);

-- Written only by consume_ai_quota(); users can neither read nor reset it.
create table public.ai_usage (
  user_id      uuid not null references auth.users (id) on delete cascade,
  bucket       text not null check (bucket in ('minute', 'day')),
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (user_id, bucket, window_start)
);

-- ── Indexes: every one matches a query the app issues ─────────────────────
create index goals_user_idx              on public.goals (user_id, status);
create index milestones_goal_idx         on public.milestones (goal_id, position);
create index milestones_user_idx         on public.milestones (user_id);
create index projects_user_idx           on public.projects (user_id);
create index projects_goal_idx           on public.projects (goal_id);
create index tasks_user_status_due_idx   on public.tasks (user_id, status, due_at);
create index tasks_user_completed_idx    on public.tasks (user_id, completed_at desc) where completed_at is not null;
create index tasks_goal_idx              on public.tasks (goal_id);
create index tasks_milestone_idx         on public.tasks (milestone_id);
create index tasks_project_idx           on public.tasks (project_id);
create index task_dependencies_user_idx  on public.task_dependencies (user_id);
create index task_dependencies_on_idx    on public.task_dependencies (depends_on_id);
create index subtasks_task_idx           on public.subtasks (task_id, position);
create index subtasks_user_idx           on public.subtasks (user_id);
create index attachments_task_idx        on public.attachments (task_id);
create index attachments_user_idx        on public.attachments (user_id);
create index schedule_blocks_user_idx    on public.schedule_blocks (user_id, starts_at);
create index schedule_blocks_task_idx    on public.schedule_blocks (task_id);
create index calendar_events_user_idx    on public.calendar_events (user_id, starts_at);
create index focus_sessions_user_idx     on public.focus_sessions (user_id, started_at desc);
create index focus_sessions_task_idx     on public.focus_sessions (task_id);
create index user_achievements_code_idx  on public.user_achievements (achievement_code);
create index productivity_logs_user_idx  on public.productivity_logs (user_id, occurred_at desc);
create index productivity_logs_task_idx  on public.productivity_logs (task_id);
create index notifications_user_idx      on public.notifications (user_id, created_at desc);
create index notifications_pending_idx   on public.notifications (created_at) where delivered_at is null;
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index ai_conversations_user_idx   on public.ai_conversations (user_id, updated_at desc);
create index ai_messages_conv_idx        on public.ai_messages (conversation_id, created_at);
create index ai_messages_user_idx        on public.ai_messages (user_id);

do $$
declare t text;
begin
  foreach t in array array['profiles','user_preferences','goals','milestones','projects','tasks','subtasks','ai_conversations'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ── Achievement catalogue (kept in step with src/core/engine/gamification.ts) ─
insert into public.achievements (code, name, description, icon, xp, position) values
  ('first_task',        'First Task',           'Complete your first task.',                          'sparkles', 20, 1),
  ('planner',           'Day Architect',        'Plan three different days.',                         'calendar', 30, 2),
  ('focus_master',      'Focus Master',         'Complete five focus sessions.',                      'timer',    40, 3),
  ('streak_3',          'Finding Rhythm',       'Keep a three-day streak.',                           'flame',    30, 4),
  ('streak_7',          'Consistency Champion', 'Maintain a seven-day streak.',                       'medal',    70, 5),
  ('milestone_done',    'Milestone Reached',    'Finish every task in a milestone.',                  'flag',     40, 6),
  ('goal_crusher',      'Goal Crusher',         'Complete a major goal.',                             'trophy',  100, 7),
  ('on_time_10',        'Right on Time',        'Finish ten tasks on or before their deadline.',      'clock',    50, 8),
  ('comeback',          'Comeback',             'Finish a task you had postponed three or more times.','rotate',  40, 9),
  ('tasks_50',          'Half Century',         'Complete fifty tasks.',                              'target',   80, 10);
