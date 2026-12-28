-- Call auth.uid() once per query instead of once per row in the four
-- expo_push_tokens policies (Supabase advisor: auth_rls_initplan). Who may do what
-- stays the same: ALTER POLICY keeps each policy's name, command and roles, and there
-- is no moment without a policy.
--
-- Apply to the shared project by hand:
--   supabase db query --linked -f supabase/migrations/20261228014800_expo_push_tokens_rls_initplan.sql
-- No type or client change goes with it. Safe to run twice.

begin;

set local lock_timeout = '5s';

-- Stop if production is not what this was written against (read 2026-12-28): a policy
-- that was added, removed or changed since then would be silently overwritten or missed.
do $$
declare
  plain constant text := '(auth.uid() = user_id)';
  wrapped constant text := '(( SELECT auth.uid() AS uid) = user_id)';
  unexpected text;
begin
  select string_agg(coalesce(p.policyname, e.name), ', ' order by coalesce(p.policyname, e.name))
    into unexpected
  from (values
      ('expo_push_tokens_select_own', 'SELECT', true, false),
      ('expo_push_tokens_insert_own', 'INSERT', false, true),
      ('expo_push_tokens_update_own', 'UPDATE', true, true),
      ('expo_push_tokens_delete_own', 'DELETE', true, false)
    ) as e(name, cmd, has_using, has_check)
  full join (
      select * from pg_policies
      where schemaname = 'public' and tablename = 'expo_push_tokens'
    ) p on p.policyname = e.name
  where p.policyname is null
     or e.name is null
     or p.cmd <> e.cmd
     or p.permissive <> 'PERMISSIVE'
     or p.roles <> '{public}'
     or (p.qual is not null) <> e.has_using
     or (p.with_check is not null) <> e.has_check
     or p.qual not in (plain, wrapped)
     or p.with_check not in (plain, wrapped);

  if unexpected is not null then
    raise exception 'expo_push_tokens policies differ from what this migration expects: %', unexpected;
  end if;
end
$$;

alter policy "expo_push_tokens_select_own" on public.expo_push_tokens
  using ((select auth.uid()) = user_id);

alter policy "expo_push_tokens_insert_own" on public.expo_push_tokens
  with check ((select auth.uid()) = user_id);

alter policy "expo_push_tokens_update_own" on public.expo_push_tokens
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "expo_push_tokens_delete_own" on public.expo_push_tokens
  using ((select auth.uid()) = user_id);

commit;
