-- BLOCO 200 — Quem saiu (Employee Left) perde o acesso: no login, na API e no chat.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Não mexe em quem já saiu antes de hoje: isso é o APLICAR-200b, depois de aprovado.

-- ================================================================
-- BLOCO 200
-- 20261222130000_employee_left_revokes_access.sql
-- ================================================================
-- An employee who has left loses the app, on the server (BLOCO 200), 22/12/2026.
--
-- Found 22/12: "Mark as left" (EmployeeDetailPanel) sets employees.active = false and
-- left_on, and nothing else. The login linked to that person (employees.user_id) kept
-- profiles.active = true, its sessions and refresh tokens, its group memberships and its
-- phone subscription. Two leavers in production were in that state (Miguel Pereira,
-- Jeanini Spagolla). And even the Users screen's own "deactivate", which does set
-- profiles.active = false, only ever stopped the browser: update-user's
-- `auth.admin.signOut(userId, "global")` passes a user id where Supabase wants the
-- user's JWT, so it fails and is swallowed, and nothing on the server refused the
-- access token or a new sign-in.
--
-- What this block does:
--
--   login_revocations          one row per revocation (why, when, by whom, how many
--                              sessions ended), closed with restored_at, never deleted.
--                              An open row is THE rule: login_is_active(uid) is false.
--   login_revoke / restore     the only doors. Revoke bans the auth user (banned_until
--                              infinity: no sign-in, no refresh), deletes its sessions and
--                              refresh tokens, sets profiles.active = false (what the app's
--                              open tabs watch, and what every chat list already filters),
--                              takes the login out of its chat groups (left_at; messages
--                              and membership history stay), ends its presence and removes
--                              its phone subscriptions. Restore lifts only what revoke set.
--   employees trigger          Employee Left (active false, with a login) revokes;
--                              back on the active list restores. Repeating either is a
--                              no-op.
--   profiles trigger           the Users screen's deactivate now revokes on the server
--                              too; an admin cannot switch back on the login of someone
--                              who has left without putting the employee back first.
--   reject_disabled_logins     PostgREST runs it before every API request: a revoked login
--                              is refused (42501, ACCOUNT_DISABLED) even with an access
--                              token that has not expired yet.
--   direct_messages trigger    no new message to or from a revoked login, whatever path.
--   chat_may_start             a revoked login is nobody's to start a chat with.
--
-- Nothing is deleted from employees, attendance, overtime, payroll, messages, groups or
-- any audit. Logins with no employee row (shared tablets, kiosks, admins) are only
-- touched by the Users screen's deactivate, as before.
--
-- Not done here: the two existing leavers. Revoking them is
-- docs/apply-passo-3/APLICAR-200b-quem-ja-saiu.sql, to run once the owner approves.

-- ---------------------------------------------------------------------------
-- 1. The record
-- ---------------------------------------------------------------------------
create table if not exists public.login_revocations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,            -- no FK: deleting a login keeps its history
  employee_id      uuid references public.employees(id) on delete set null,
  reason           text not null check (reason in ('employee_left', 'deactivated')),
  revoked_at       timestamptz not null default now(),
  revoked_by       uuid,
  sessions_ended   integer not null default 0,
  was_banned_until timestamptz,
  was_profile_active boolean,
  restored_at      timestamptz,
  restored_by      uuid
);
create unique index if not exists login_revocations_one_open
  on public.login_revocations (user_id) where restored_at is null;
create index if not exists login_revocations_user on public.login_revocations (user_id, revoked_at desc);

alter table public.login_revocations enable row level security;
drop policy if exists login_revocations_read on public.login_revocations;
create policy login_revocations_read on public.login_revocations
  for select to authenticated
  using (public.has_action(auth.uid(), 'users.manage', array['admin']::app_role[]));
revoke all on public.login_revocations from anon;
revoke insert, update, delete, truncate on public.login_revocations from authenticated;
grant select on public.login_revocations to authenticated;

create or replace function public.login_is_active(p_uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select p_uid is null
      or not exists (select 1 from public.login_revocations r where r.user_id = p_uid and r.restored_at is null);
$$;
revoke all on function public.login_is_active(uuid) from public, anon;
grant execute on function public.login_is_active(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Revoke and restore
-- ---------------------------------------------------------------------------
create or replace function public.login_revoke(p_uid uuid, p_reason text, p_employee uuid default null)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_sessions integer;
begin
  if p_uid is null then return; end if;

  -- The open row first: the profiles guard and trigger below read it.
  if not exists (select 1 from public.login_revocations where user_id = p_uid and restored_at is null) then
    insert into public.login_revocations (user_id, employee_id, reason, revoked_by, was_banned_until, was_profile_active)
    values (p_uid, p_employee, p_reason, auth.uid(),
            (select banned_until from auth.users where id = p_uid),
            (select coalesce(active, true) from public.profiles where id = p_uid));
  end if;

  -- No new sign-in, no refresh.
  update auth.users set banned_until = 'infinity'
   where id = p_uid and (banned_until is null or banned_until < 'infinity'::timestamptz);
  delete from auth.refresh_tokens where user_id = p_uid::text;
  delete from auth.sessions where user_id = p_uid;
  get diagnostics v_sessions = row_count;
  update public.login_revocations set sessions_ended = sessions_ended + v_sessions
   where user_id = p_uid and restored_at is null;

  -- What the open tabs watch, and what the chat lists already filter on.
  update public.profiles set active = false where id = p_uid and active is distinct from false;

  -- Out of every group; the group keeps the history and says why.
  with gone as (
    update public.chat_group_members set left_at = clock_timestamp(), removed_by = null
     where user_id = p_uid and left_at is null
    returning group_id
  )
  insert into public.chat_group_events (group_id, actor_id, action, target_user_id, detail)
  select group_id, auth.uid(), 'member_removed', p_uid,
         jsonb_build_object('reason', case p_reason when 'employee_left' then 'left the company' else 'login deactivated' end)
    from gone;

  -- Not online any more, and no more pushes to the phone.
  delete from public.communication_connection_leases where user_id = p_uid;
  insert into public.communication_presence_changes (user_id, revision) values (p_uid, gen_random_uuid())
  on conflict (user_id) do update set revision = excluded.revision;
  delete from public.push_subscriptions where user_id = p_uid;
end;
$$;
revoke all on function public.login_revoke(uuid, text, uuid) from public, anon, authenticated;

-- Lifts one open revocation of the given reason, and only what it set.
create or replace function public.login_restore(p_uid uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_was    timestamptz;
  v_active boolean;
begin
  update public.login_revocations set restored_at = now(), restored_by = auth.uid()
   where user_id = p_uid and restored_at is null and (p_reason is null or reason = p_reason)
  returning was_banned_until, was_profile_active into v_was, v_active;
  if not found then return; end if;
  update auth.users set banned_until = v_was where id = p_uid and banned_until = 'infinity'::timestamptz;
  -- Back to what it was: an account never approved stays waiting for approval.
  if coalesce(v_active, true) then
    update public.profiles set active = true where id = p_uid and active is distinct from true;
  end if;
end;
$$;
revoke all on function public.login_restore(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The profiles guards let these two through, and nothing else
-- ---------------------------------------------------------------------------
-- A supervisor who may mark a leaver is not always an admin or a manager, and both
-- guards quietly put `active` back for anyone else. They now accept the one change that
-- matches the record: false while a revocation is open, true when one was closed in this
-- same transaction. A user still cannot switch their own login on.
create or replace function public.login_flag_matches_record(p_uid uuid, p_active boolean)
returns boolean language sql stable security definer set search_path = public
as $$
  select case when p_active
    then not exists (select 1 from public.login_revocations r where r.user_id = p_uid and r.restored_at is null)
         and exists (select 1 from public.login_revocations r where r.user_id = p_uid and r.restored_at = now())
    else exists (select 1 from public.login_revocations r where r.user_id = p_uid and r.restored_at is null)
  end;
$$;
revoke all on function public.login_flag_matches_record(uuid, boolean) from public, anon, authenticated;

create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.has_role(auth.uid(), 'admin')
     and not public.has_role(auth.uid(), 'manager') then
    if not (new.active is distinct from old.active and public.login_flag_matches_record(new.id, new.active)) then
      new.active := old.active;
    end if;
    new.email  := old.email;
  end if;
  return new;
end;
$$;

create or replace function public.guard_profile_sensitive()
returns trigger language plpgsql security definer set search_path = public
as $$
BEGIN
  -- Service role / internal jobs (no auth context) and admins/managers may change anything.
  IF auth.uid() IS NULL
     OR public.has_role(auth.uid(), 'admin'::app_role)
     OR public.has_role(auth.uid(), 'manager'::app_role) THEN
    RETURN NEW;
  END IF;
  -- A regular user editing their OWN profile cannot touch privilege/identity/financial fields,
  -- except the login switch that matches a revocation (BLOCO 200).
  IF NOT (NEW.active IS DISTINCT FROM OLD.active AND public.login_flag_matches_record(NEW.id, NEW.active)) THEN
    NEW.active := OLD.active;
  END IF;
  NEW.email          := OLD.email;
  NEW.labor_rate     := OLD.labor_rate;
  NEW.production_line := OLD.production_line;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Employee Left revokes, back on the list restores
-- ---------------------------------------------------------------------------
create or replace function public.employee_login_follows_status()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.user_id is null then return new; end if;
  if tg_op = 'UPDATE' and old.active is not distinct from new.active
     and old.user_id is not distinct from new.user_id then
    return new;
  end if;
  if new.active then
    perform public.login_restore(new.user_id, 'employee_left');
  else
    perform public.login_revoke(new.user_id, 'employee_left', new.id);
  end if;
  return new;
end;
$$;
revoke all on function public.employee_login_follows_status() from public, anon, authenticated;

drop trigger if exists employee_login_follows_status on public.employees;
create trigger employee_login_follows_status
  after insert or update of active, user_id on public.employees
  for each row execute function public.employee_login_follows_status();

-- ---------------------------------------------------------------------------
-- 5. The Users screen's deactivate is a revocation too
-- ---------------------------------------------------------------------------
create or replace function public.profile_login_follows_flag()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op <> 'UPDATE' or new.active is not distinct from old.active then
    return new;
  end if;
  if new.active = false then
    -- Already revoked (this is login_revoke's own update): nothing more to do.
    if not exists (select 1 from public.login_revocations where user_id = new.id and restored_at is null) then
      perform public.login_revoke(new.id, 'deactivated', null);
    end if;
  elsif old.active = false then
    if exists (select 1 from public.login_revocations
                where user_id = new.id and restored_at is null and reason = 'employee_left') then
      raise exception 'This person has left. Put them back on the active list in Employees first.'
        using errcode = '42501';
    end if;
    perform public.login_restore(new.id, 'deactivated');
  end if;
  return new;
end;
$$;
revoke all on function public.profile_login_follows_flag() from public, anon, authenticated;

drop trigger if exists profile_login_follows_flag on public.profiles;
create trigger profile_login_follows_flag
  after update of active on public.profiles
  for each row execute function public.profile_login_follows_flag();

-- ---------------------------------------------------------------------------
-- 6. Every API request: a revoked login is refused
-- ---------------------------------------------------------------------------
create or replace function public.reject_disabled_logins()
returns void
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid;
begin
  begin
    v_uid := auth.uid();
  exception when others then
    return;   -- an unreadable claim is PostgREST's to refuse, not this hook's
  end;
  if v_uid is not null
     and exists (select 1 from public.login_revocations r where r.user_id = v_uid and r.restored_at is null) then
    raise exception 'ACCOUNT_DISABLED: this account has been disabled'
      using errcode = '42501', hint = 'Contact your supervisor.';
  end if;
end;
$$;
revoke all on function public.reject_disabled_logins() from public;
grant execute on function public.reject_disabled_logins() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request to 'public.reject_disabled_logins';

-- ---------------------------------------------------------------------------
-- 7. Chat: nobody starts a chat with, or writes to, a revoked login
-- ---------------------------------------------------------------------------
create or replace function public.chat_may_start(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select p_from is not null and p_to is not null and p_from <> p_to
    and public.login_is_active(p_from) and public.login_is_active(p_to)
    and (
       (public.has_role(p_from, 'operator'::app_role)
         and (public.has_role(p_to, 'supervisor'::app_role) or public.is_operator_chat_admin(p_to)))
    or public.has_role(p_from, 'supervisor'::app_role)
    or public.is_operator_chat_admin(p_from)
    or ((public.has_role(p_from, 'admin'::app_role) or public.has_role(p_from, 'manager'::app_role)
         or public.has_role(p_from, 'maintenance_manager'::app_role) or public.has_role(p_from, 'warehouse'::app_role))
        and not public.has_role(p_to, 'operator'::app_role))
    or (public.has_role(p_from, 'employee'::app_role) and public.has_role(p_to, 'employee'::app_role))
  );
$$;

create or replace function public.direct_message_needs_active_logins()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not public.login_is_active(new.recipient_id) then
    raise exception 'This person has left and can no longer receive messages.' using errcode = '42501';
  end if;
  if not public.login_is_active(new.sender_id) then
    raise exception 'This account has been disabled.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.direct_message_needs_active_logins() from public, anon, authenticated;

drop trigger if exists direct_message_needs_active_logins on public.direct_messages;
create trigger direct_message_needs_active_logins
  before insert on public.direct_messages
  for each row execute function public.direct_message_needs_active_logins();

notify pgrst, 'reload config';

notify pgrst, 'reload schema';
