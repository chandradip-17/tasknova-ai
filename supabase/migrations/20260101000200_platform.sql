-- Supabase platform features. Guarded so the schema also runs on plain Postgres (tests use PGlite).

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.tasks, public.notifications;
  end if;

  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('attachments', 'attachments', false, 10485760)
    on conflict (id) do nothing;

    -- Objects live at <user id>/<task id>/<uuid>-<file name>.
    execute $p$create policy "attachments owner read" on storage.objects for select to authenticated
      using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "attachments owner write" on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "attachments owner delete" on storage.objects for delete to authenticated
      using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  end if;
end $$;
