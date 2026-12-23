-- Row Level Security. Deny by default, then allow owners only.

do $$
declare t text;
begin
  -- Tables where the owner may do everything with their own rows.
  foreach t in array array[
    'user_preferences','goals','milestones','projects','tasks','task_dependencies','subtasks','attachments',
    'schedule_blocks','calendar_events','focus_sessions','notifications','push_subscriptions',
    'ai_conversations','ai_messages'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  -- Ledgers: append-only for their owner.
  foreach t in array array['productivity_logs','user_achievements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "owner select" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "owner insert" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "owner update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

alter table public.achievements enable row level security;
create policy "catalogue is readable" on public.achievements for select to authenticated using (true);
revoke all on public.achievements from anon, authenticated;
grant select on public.achievements to authenticated;
grant all on public.achievements to service_role;

-- RLS on with no policy: nobody but the definer function below can touch it.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant all on public.ai_usage to service_role;

-- Atomic per-user rate limiter shared by every server instance.
create or replace function public.consume_ai_quota(p_per_minute int, p_per_day int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  minute_count int;
  day_count int;
begin
  if uid is null then return false; end if;

  delete from public.ai_usage where user_id = uid and window_start < now() - interval '2 days';

  insert into public.ai_usage as u (user_id, bucket, window_start, count)
  values (uid, 'minute', date_trunc('minute', now()), 1)
  on conflict (user_id, bucket, window_start) do update set count = u.count + 1
  returning count into minute_count;
  if minute_count > p_per_minute then return false; end if;

  insert into public.ai_usage as u (user_id, bucket, window_start, count)
  values (uid, 'day', date_trunc('day', now()), 1)
  on conflict (user_id, bucket, window_start) do update set count = u.count + 1
  returning count into day_count;
  return day_count <= p_per_day;
end $$;
revoke all on function public.consume_ai_quota(int, int) from public, anon;
grant execute on function public.consume_ai_quota(int, int) to authenticated;

-- A profile and preferences row exist from the moment an account does.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', ''), 80))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
