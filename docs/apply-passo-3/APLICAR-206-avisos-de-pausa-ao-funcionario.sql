-- BLOCO 206: the employee is told about their own break. Off until turned on in Settings. 02/01/2027.
-- Paste into the SQL Editor of the AN Maintenance project (apblxaaktftinstoidvp), after BLOCO 205.
-- Same SQL as supabase/migrations/20270102110000_the_employee_hears_about_their_break.sql. Safe to run twice.

-- The employee is told about their own break on their phone (BLOCO 206), 02/01/2027.
--
-- Owner, 02/01/2027: the employee hears when their break started and how long is left.
-- Until now nothing about breaks was shown to employees. Production only, by shift, and off
-- until the office turns it on in Clock & Breaks -> Settings.
--
-- One bell row per break (kind 'my_break'), rewritten at each step, so the phone replaces
-- the last message instead of stacking them (the tag is the row's id):
--   started   when they pass at the kiosk: time left this shift and the time to be back
--   warned    5 minutes before the time left runs out
--   over      once, when the break passes break_limit_min (the supervisors' own limit)
--   ended     when they pass again: minutes taken and what is left
--
-- Same counting as the kiosk: break_allowance, break_used_minutes, break_limit_min.
-- A punch is never held up or refused by any of this. Nothing writes a punch or the board.

alter table public.punch_settings
  add column if not exists break_notices_enabled boolean not null default false,
  add column if not exists break_notice_shifts text[] default array['Weekend'];
alter table public.punch_settings drop constraint if exists punch_settings_notice_shifts_not_empty;
alter table public.punch_settings add constraint punch_settings_notice_shifts_not_empty
  check (break_notice_shifts is null or cardinality(break_notice_shifts) > 0);

-- One row per break that was announced: what it promised, and which steps were sent.
create table if not exists public.break_notices (
  break_start_id  uuid primary key,
  employee_id     uuid not null references public.employees(id) on delete cascade,
  notification_id uuid not null,
  started_at      timestamptz not null,
  due_back        timestamptz not null,
  limit_at        timestamptz not null,
  warned_at       timestamptz,
  over_at         timestamptz,
  ended_at        timestamptz
);
create index if not exists break_notices_open on public.break_notices (employee_id) where ended_at is null;
alter table public.break_notices enable row level security;
revoke all on public.break_notices from anon, authenticated;

create or replace function public.break_notices_for(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.employees e cross join public.punch_settings s
    where s.id and s.break_notices_enabled
      and e.id = p_employee and e.active and e.user_id is not null
      and lower(btrim(coalesce(e.department, ''))) = 'production'
      and (s.break_notice_shifts is null
           or lower(btrim(coalesce(e.shift_group, ''))) in (select lower(btrim(x)) from unnest(s.break_notice_shifts) x)));
$$;
revoke all on function public.break_notices_for(uuid) from public, anon, authenticated;

-- The same row again, unread and now: the bell moves it up and the phone replaces it.
create or replace function public.break_notice_say(p_notification uuid, p_title text, p_body text, p_priority text)
returns void language sql volatile security definer set search_path = public
as $$
  update public.notifications
     set title = p_title, body = p_body, priority = p_priority, read_at = null, created_at = clock_timestamp()
   where id = p_notification;
$$;
revoke all on function public.break_notice_say(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.time_punches_tell_the_employee()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_user  uuid;
  v_allow record;
  v_used  integer;
  v_left  integer;
  v_limit integer;
  v_note  uuid;
  v_row   public.break_notices;
  v_hm    text := to_char(new.punched_at at time zone 'Europe/London', 'HH24:MI');
begin
  if new.kind = 'break_start' and new.source = 'kiosk' and public.break_notices_for(new.employee_id) then
    select e.user_id into v_user from public.employees e where e.id = new.employee_id;
    select * into v_allow from public.break_allowance(new.employee_id);
    v_used  := public.break_used_minutes(new.employee_id, v_allow.shift_start);
    v_left  := v_allow.allowance_min - v_used;
    v_limit := public.break_limit_min(v_allow.allowance_min, public.break_count(new.employee_id, v_allow.shift_start)) - v_used;
    insert into public.notifications (user_id, kind, title, body, priority, action_url)
    values (v_user, 'my_break', format('Break started, %s', v_hm),
            case when v_left > 0
                 then format('You have %s min left this shift. Be back by %s.', v_left,
                             to_char((new.punched_at + make_interval(mins => v_left)) at time zone 'Europe/London', 'HH24:MI'))
                 else 'You have no break time left this shift. Please return as soon as you can.' end,
            'medium', '/dashboard/my-home')
    returning id into v_note;
    insert into public.break_notices (break_start_id, employee_id, notification_id, started_at, due_back, limit_at, warned_at)
    values (new.id, new.employee_id, v_note, new.punched_at,
            new.punched_at + make_interval(mins => greatest(v_left, 0)),
            new.punched_at + make_interval(mins => greatest(v_limit, 0)),
            -- With 5 minutes or less to begin with, the first message already said it.
            case when v_left <= 5 then now() end);

  elsif new.kind = 'break_end' then
    select * into v_row from public.break_notices n
     where n.employee_id = new.employee_id and n.ended_at is null and n.started_at <= new.punched_at
     order by n.started_at desc limit 1 for update;
    if v_row.break_start_id is not null then
      update public.break_notices set ended_at = new.punched_at where break_start_id = v_row.break_start_id;
      -- A time the office corrects later closes the break without a message.
      if new.source <> 'admin' then
        select * into v_allow from public.break_allowance(new.employee_id);
        v_left := v_allow.allowance_min - public.break_used_minutes(new.employee_id, v_allow.shift_start);
        perform public.break_notice_say(v_row.notification_id, format('Break ended, %s', v_hm),
          format('%s min taken. %s', floor(extract(epoch from new.punched_at - v_row.started_at) / 60)::integer,
                 case when v_left > 0 then format('%s min left this shift.', v_left)
                      else 'You have no break time left this shift.' end), 'medium');
      end if;
    end if;
  end if;
  return null;
exception when others then
  -- A message never stands in the way of a punch.
  raise warning 'time_punches_tell_the_employee(%): %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function public.time_punches_tell_the_employee() from public, anon, authenticated;
drop trigger if exists time_punches_tell_the_employee on public.time_punches;
create trigger time_punches_tell_the_employee after insert on public.time_punches
  for each row execute function public.time_punches_tell_the_employee();

-- Every minute: the two messages nobody's punch triggers.
create or replace function public.break_notices_due()
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  r      public.break_notices;
  v_n    integer := 0;
  v_mins integer;
begin
  if auth.uid() is not null then
    raise exception 'Break notices are sent by the server only' using errcode = '42501';
  end if;
  for r in select * from public.break_notices n
            where n.ended_at is null and (n.warned_at is null or n.over_at is null)
              and now() >= n.due_back - interval '5 minutes'
            for update skip locked
  loop
    -- The break was removed or closed some other way: nothing more to say about it.
    if not exists (select 1 from public.punch_state(r.employee_id) st where st.state = 'break' and st.since = r.started_at) then
      update public.break_notices set ended_at = now() where break_start_id = r.break_start_id;
      continue;
    end if;
    continue when not public.break_notices_for(r.employee_id);

    if r.over_at is null and now() >= r.limit_at + interval '1 minute' then
      update public.break_notices set over_at = now(), warned_at = coalesce(warned_at, now()) where break_start_id = r.break_start_id;
      perform public.break_notice_say(r.notification_id, 'Your break has ended',
        'Please return and clock back in at the kiosk.', 'high');
      v_n := v_n + 1;
    elsif r.warned_at is null then
      update public.break_notices set warned_at = now() where break_start_id = r.break_start_id;
      v_mins := ceil(extract(epoch from r.due_back - now()) / 60)::integer;
      if v_mins > 0 then
        perform public.break_notice_say(r.notification_id,
          case when v_mins = 1 then '1 minute left' else format('%s minutes left', v_mins) end,
          format('Please head back. Your break ends at %s.', to_char(r.due_back at time zone 'Europe/London', 'HH24:MI')), 'medium');
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.break_notices_due() from public, anon, authenticated;

-- The phone: a rewritten 'my_break' row rings again, as a rewritten group chat row does.
-- The body is the one running in production on 02/01/2027 (BLOCO 136 included), plus the ttl.
create or replace function public.notification_push()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_secret text;
  v_ttl    integer;
begin
  -- BLOCO 136: posted, logged and retried by overtime_booking_notice_send.
  if new.kind in ('overtime_confirmed', 'overtime_reminder_24h', 'overtime_reminder_1h') then
    return null;
  end if;

  begin
    if not exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
      return null;
    end if;

    select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'CRON_SECRET' limit 1;
    if v_secret is null then
      raise warning 'notification_push(%): CRON_SECRET missing from the vault', new.id;
      return null;
    end if;

    -- BLOCO 133: a reminder is worth nothing once the shift has started.
    if new.kind in ('overtime_reminder_2h') and new.overtime_request_id is not null then
      select greatest(60, least(86400, floor(extract(epoch from
               ((q.on_date + q.starts_at) at time zone 'Europe/London') - now()))::integer))
        into v_ttl
        from public.overtime_requests q where q.id = new.overtime_request_id;
    end if;

    -- BLOCO 206: a word about a break is worth nothing a quarter of an hour later.
    if new.kind = 'my_break' then v_ttl := 900; end if;

    perform net.http_post(
      url := 'https://apblxaaktftinstoidvp.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', v_secret
      ),
      body := jsonb_strip_nulls(jsonb_build_object(
        'user_id', new.user_id,
        'title', left(coalesce(nullif(new.title, ''), 'PMSystem'), 200),
        'body', left(new.body, 2000),
        'priority', case when new.priority in ('low', 'medium', 'high', 'critical')
                         then new.priority else 'medium' end,
        -- BLOCO 132: the notices about one ask share one tag, so on the phone each
        -- replaces the last. Every other row keeps `<kind>:<id>`.
        'tag', left(case
                      when new.overtime_request_id is not null
                       and new.kind in ('overtime_changed', 'overtime_cancelled',
                                        'overtime_reminder_24h', 'overtime_reminder_2h',
                                        'overtime_reminder_1h', 'overtime_confirmed')
                      then 'overtime-notice-' || new.overtime_request_id
                      else new.kind || ':' || new.id
                    end, 100),
        'ttl', v_ttl,
        'action_url', left(new.action_url, 2048),
        'wo_id', new.wo_id,
        'in_app', false
      )),
      timeout_milliseconds := 10000
    );
  exception when others then
    raise warning 'notification_push(%): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notification_push() from public, anon, authenticated;

drop trigger if exists notification_push_again on public.notifications;
create trigger notification_push_again after update of created_at on public.notifications
  for each row when (new.kind in ('chat_group', 'my_break') and new.read_at is null and new.created_at > old.created_at)
  execute function public.notification_push();

-- cron.schedule with a name replaces the job of that name: a second paste adds nothing.
select cron.schedule('break-notices', '* * * * *', 'select public.break_notices_due();');

notify pgrst, 'reload schema';
