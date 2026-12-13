-- =============================================================================
-- RAG SharePoint sync - release v28 (single migration)
-- Deploy ONLY as part of the coordinated Edge Function v28 + frontend release.
-- Reverse with rollback_rag_sync_v28.sql.
--
--  1. lines.rag_sharepoint_sync  - which production lines are integrated with
--     SharePoint (configuration, not hardcoded). Seeded from evidence: active
--     lines that already hold SharePoint-sourced RAG rows.
--  2. rag_sync_leases + rag_sync_acquire / rag_sync_release - cross-instance
--     synchronisation lease per week (owner token, expiry, automatic recovery).
--  3. rag_sync_sharepoint_week - the only way the sync writes: verifies the
--     lease, plans every field change with its previous source, requires an
--     explicit confirmation token before manual values are replaced with
--     different SharePoint values, applies, and writes one audit_logs record -
--     all in one transaction.
--     Changing the flag is restricted to administrators and audited.
--  4. Drops the previous rag_apply_sharepoint_records(jsonb,date,uuid), which
--     had no lease, no confirmation and no audit. Only Edge Function v27's
--     unused `sync` mode called it; that call now fails closed (no writes).
--  5. rag_sync_confirmations: one-time manual-overwrite confirmations bound to
--     user, week, source data and proposed changes, valid 10 minutes.
--  6. audit_logs: browser roles lose UPDATE/TRUNCATE (and anon all writes).
--
-- Why a lease table and not a native PostgreSQL lock: each database call from
-- the Edge Function is its own transaction on a pooled connection. Transaction
-- advisory locks end when the acquiring call commits (cannot span the ~130 s
-- retrieval); session advisory locks can only be released by the connection
-- that took them, never expire and have no owner.
-- =============================================================================

-- 1) Integrated-line configuration ------------------------------------------------
alter table public.lines
  add column if not exists rag_sharepoint_sync boolean not null default false;

comment on column public.lines.rag_sharepoint_sync is
  'True when this line''s RAG plan/actual are owned by the SharePoint RAG workbook and filled by "Sync from SharePoint". Only administrators can change it.';

-- Only administrators (role admin, or the owner) may change the flag from the
-- browser. Managers / production-office admins keep managing every other column
-- of `lines` exactly as before. Server-side changes (service role, migrations:
-- no auth.uid()) are allowed. Every change is written to audit_logs.
create or replace function public.rag_guard_sharepoint_sync_flag()
returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if tg_op = 'UPDATE' and new.rag_sharepoint_sync is not distinct from old.rag_sharepoint_sync then
    return new;
  end if;
  if tg_op = 'INSERT' and not new.rag_sharepoint_sync then
    return new;
  end if;
  if v_uid is not null and not (public.has_role(v_uid, 'admin'::app_role) or coalesce(public.is_owner(v_uid), false)) then
    raise exception 'Only administrators can change the SharePoint sync setting of a production line'
      using errcode = '42501';
  end if;
  select coalesce(p.name, p.email) into v_name from public.profiles p where p.id = v_uid;
  insert into public.audit_logs (user_id, user_name, action, entity_type, entity_id, details)
  values (v_uid, coalesce(v_name, 'system'), 'rag_sharepoint_sync_line_config', 'line', new.id::text,
          jsonb_build_object('line', new.name,
                             'before', case when tg_op = 'UPDATE' then old.rag_sharepoint_sync end,
                             'after', new.rag_sharepoint_sync));
  return new;
end;
$function$;

-- Is this line SharePoint-integrated? SECURITY DEFINER so callers (e.g. the
-- browser delete guard policy) get the same answer whatever their own read
-- access to `lines` is.
create or replace function public.rag_is_sharepoint_line(_line text)
returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select exists (
    select 1 from public.lines l
     where l.active and l.rag_sharepoint_sync
       and lower(regexp_replace(l.name, '\s+', '', 'g')) = lower(regexp_replace(coalesce(_line, ''), '\s+', '', 'g')));
$function$;
revoke all on function public.rag_is_sharepoint_line(text) from public;
grant execute on function public.rag_is_sharepoint_line(text) to anon, authenticated, service_role;

drop trigger if exists trg_guard_rag_sharepoint_sync_flag on public.lines;
create trigger trg_guard_rag_sharepoint_sync_flag
  before insert or update of rag_sharepoint_sync on public.lines
  for each row execute function public.rag_guard_sharepoint_sync_flag();

update public.lines l
   set rag_sharepoint_sync = true
 where l.active
   and exists (
     select 1 from public.rag_weekly_entries w
      where lower(regexp_replace(w.line, '\s+', '', 'g')) = lower(regexp_replace(l.name, '\s+', '', 'g'))
        and (w.plan_source = 'sharepoint' or w.actual_source = 'sharepoint'));

-- 2) Synchronisation lease ---------------------------------------------------------
create table if not exists public.rag_sync_leases (
  week_start  date        primary key,
  holder      uuid        not null,          -- per-request ownership token
  acquired_by uuid,                          -- user who pressed Sync
  acquired_at timestamptz not null default now(),
  expires_at  timestamptz not null
);
alter table public.rag_sync_leases enable row level security;   -- no policies: no client access
revoke all on table public.rag_sync_leases from public, anon, authenticated;
comment on table public.rag_sync_leases is
  'RAG SharePoint sync lease per week. Managed only by rag_sync_acquire / rag_sync_release / rag_sync_sharepoint_week.';

create or replace function public.rag_sync_acquire(
  _week_start date, _holder uuid, _user uuid default null, _ttl_seconds integer default 180
) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row public.rag_sync_leases%rowtype;
begin
  if _week_start is null or _holder is null then
    raise exception 'rag_sync_acquire: week_start and holder are required';
  end if;
  if _ttl_seconds is null or _ttl_seconds < 30 or _ttl_seconds > 900 then
    raise exception 'rag_sync_acquire: ttl must be between 30 and 900 seconds';
  end if;

  insert into public.rag_sync_leases as l (week_start, holder, acquired_by, acquired_at, expires_at)
  values (_week_start, _holder, _user, now(), now() + make_interval(secs => _ttl_seconds))
  on conflict (week_start) do update
     set holder = excluded.holder, acquired_by = excluded.acquired_by,
         acquired_at = excluded.acquired_at, expires_at = excluded.expires_at
   where l.expires_at <= now()                 -- only an expired lease can be taken over
  returning * into v_row;

  if found then
    delete from public.rag_sync_leases where expires_at < now() - interval '1 day';
    return jsonb_build_object('acquired', true, 'week_start', _week_start, 'expires_at', v_row.expires_at);
  end if;

  select * into v_row from public.rag_sync_leases where week_start = _week_start;
  return jsonb_build_object('acquired', false, 'week_start', _week_start,
                            'held_since', v_row.acquired_at, 'expires_at', v_row.expires_at);
end;
$function$;

create or replace function public.rag_sync_release(_week_start date, _holder uuid)
returns boolean
 language sql security definer set search_path to 'public'
as $function$
  with d as (delete from public.rag_sync_leases where week_start = _week_start and holder = _holder returning 1)
  select exists (select 1 from d);
$function$;

-- Manual-overwrite confirmations. A token is valid only for the user it was
-- issued to, the same week, the same SharePoint data (hash of the normalised
-- records), the same proposed replacements (hash of the list shown), for 10
-- minutes, and once. No client access.
create table if not exists public.rag_sync_confirmations (
  token        uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null,
  week_start   date        not null,
  records_hash text        not null,
  changes_hash text        not null,
  overwrites   jsonb       not null,
  issued_at    timestamptz not null default now(),
  expires_at   timestamptz not null,
  used_at      timestamptz,
  audit_id     uuid
);
alter table public.rag_sync_confirmations enable row level security;
revoke all on table public.rag_sync_confirmations from public, anon, authenticated;
comment on table public.rag_sync_confirmations is
  'One-time confirmations for replacing manual RAG values with SharePoint values. Managed only by rag_sync_sharepoint_week.';

-- 3) The synchronisation itself ---------------------------------------------------
-- _records: normalised DAY/NIGHT entries [{entry_date, line, shift, plan_qty,
--   actual_qty, upm_target, upm_actual, downtime_min}]; null = SharePoint has no
--   value (never written); 0 is a value.
-- _confirm_token: null on the first call. If non-SharePoint values (manual
--   entries, floor-derived actuals) would be replaced by different SharePoint
--   values, nothing is written: the call returns 'confirmation_required' with the
--   list (grouped by provenance) and a one-time token stored in
--   rag_sync_confirmations. The token applies only for the same user, week,
--   SharePoint data and proposed replacements, within 10 minutes, once.
--   Otherwise a fresh confirmation is issued with the reason.
-- _context: non-confidential source details for the audit record.
-- _dry_run: plan only, write nothing (no lease needed). For previews and tests.
create or replace function public.rag_sync_sharepoint_week(
  _records       jsonb,
  _week_start    date,
  _user          uuid,
  _holder        uuid,
  _confirm_token text    default null,
  _context       jsonb   default '{}'::jsonb,
  _dry_run       boolean default false
) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  r jsonb; i int := 0;
  v_date date; v_line_in text; v_line text; v_shift text; v_key text;
  v_plan numeric; v_actual numeric; v_upm_t numeric; v_upm_a numeric; v_down numeric;
  e public.rag_weekly_entries%rowtype;
  seen text[] := '{}';
  ops jsonb := '[]'; op jsonb; f jsonb; fields jsonb;
  skipped jsonb := '[]'; failed jsonb := '[]';
  conflicts jsonb := '[]';
  n_ins int := 0; n_upd int := 0; n_same int := 0; n_skip int := 0; n_fail int := 0;
  k_sp int := 0; k_manual int := 0; k_auto int := 0; k_owner int := 0; k_untracked int := 0;
  applied jsonb := '[]'; v_user_name text; v_audit_id uuid;
  k_floor int := 0; v_floor numeric; v_prov text; k_recalc int := 0; v_after_actual numeric;
  v_records_hash text; v_changes_hash text; v_tok uuid; v_reason text;
  v_conf public.rag_sync_confirmations%rowtype; v_conf_used uuid;
begin
  if jsonb_typeof(coalesce(_records, 'null')) <> 'array' then
    raise exception 'rag_sync_sharepoint_week expects a JSON array';
  end if;
  if _week_start is null then
    raise exception 'rag_sync_sharepoint_week: week_start is required';
  end if;
  if not _dry_run and _user is null then
    raise exception 'rag_sync_sharepoint_week: the initiating user is required';
  end if;

  -- Lease: must be held by this request and unexpired; locked until commit so it
  -- cannot be taken over while this transaction plans and writes.
  if not _dry_run then
    perform 1 from public.rag_sync_leases
     where week_start = _week_start and holder = _holder and expires_at > now()
     for update;
    if not found then
      raise exception 'rag_sync_lease_not_held'
        using detail = 'The synchronisation lease for this week is not held by this request. Nothing was saved.';
    end if;
  end if;

  perform set_config('app.rag_sharepoint_sync', 'on', true);       -- plan-source trigger steps aside
  if _user is not null then
    perform set_config('request.jwt.claim.sub', _user::text, true); -- attribute per-row audit to the user
  end if;

  -- ---------------- plan: validate, match, diff (rows locked, nothing written) ----
  for r in select * from jsonb_array_elements(_records) loop
    i := i + 1;
    begin
      v_date := nullif(btrim(r->>'entry_date'), '')::date;
    exception when others then
      v_date := null;
    end;
    v_line_in := nullif(btrim(coalesce(r->>'line', '')), '');
    v_shift := upper(nullif(btrim(coalesce(r->>'shift', '')), ''));

    if v_date is null or v_line_in is null or v_shift is null then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'reason', 'missing or invalid date, line or shift');
      continue;
    end if;
    if v_shift not in ('DAY', 'NIGHT') then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line_in, 'shift', v_shift, 'reason', 'unknown shift');
      continue;
    end if;
    if v_date < _week_start or v_date > _week_start + 6 then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line_in, 'shift', v_shift, 'reason', 'outside the requested week');
      continue;
    end if;

    -- Only lines configured as SharePoint-integrated are ever written.
    select l.name into v_line from public.lines l
     where l.active and l.rag_sharepoint_sync
       and lower(regexp_replace(l.name, '\s+', '', 'g')) = lower(regexp_replace(v_line_in, '\s+', '', 'g'))
     limit 1;
    if v_line is null then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line_in, 'shift', v_shift, 'reason', 'line not configured for SharePoint sync');
      continue;
    end if;

    v_key := v_date::text || '|' || lower(regexp_replace(v_line, '\s+', '', 'g')) || '|' || v_shift;
    if v_key = any(seen) then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line, 'shift', v_shift, 'reason', 'duplicate record in the SharePoint response');
      continue;
    end if;
    seen := array_append(seen, v_key);

    if exists (select 1 from public.rag_week_exclusions x
                where x.entry_date = v_date and upper(btrim(x.shift)) = v_shift
                  and lower(regexp_replace(x.line, '\s+', '', 'g')) = lower(regexp_replace(v_line, '\s+', '', 'g'))) then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line, 'shift', v_shift, 'reason', 'excluded for this week');
      continue;
    end if;

    begin
      v_plan := (r->>'plan_qty')::numeric;  v_actual := (r->>'actual_qty')::numeric;
      v_upm_t := (r->>'upm_target')::numeric; v_upm_a := (r->>'upm_actual')::numeric;
      v_down := (r->>'downtime_min')::numeric;
    exception when others then
      n_fail := n_fail + 1;
      failed := failed || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line, 'shift', v_shift, 'reason', 'non-numeric value: ' || sqlerrm);
      continue;
    end;
    if v_plan < 0 or v_actual < 0 or v_upm_t < 0 or v_upm_a < 0 or v_down < 0 then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line, 'shift', v_shift, 'reason', 'negative value in SharePoint data');
      continue;
    end if;

    select * into e from public.rag_weekly_entries w
     where w.entry_date = v_date and upper(btrim(w.shift)) = v_shift
       and lower(regexp_replace(w.line, '\s+', '', 'g')) = lower(regexp_replace(v_line, '\s+', '', 'g'))
     order by (w.line = v_line) desc, w.created_at
     limit 1
     for update;

    if not found then
      if v_plan is null and v_actual is null and v_upm_t is null and v_upm_a is null and v_down is null then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date, 'line', v_line, 'shift', v_shift, 'reason', 'no values in SharePoint');
        continue;
      end if;
      ops := ops || jsonb_build_object('action', 'insert', 'entry_date', v_date, 'line', v_line, 'shift', v_shift,
               'plan_qty', v_plan, 'actual_qty', v_actual, 'upm_target', v_upm_t, 'upm_actual', v_upm_a, 'downtime_min', v_down);
      continue;
    end if;

    -- Field-level diff with provenance. kind:
    --   sharepoint_updated  : previous value came from SharePoint
    --   manual_overwritten  : previous value was manual (plan: entered/edited by a
    --                         user; actual: recorded as manual, which may also be
    --                         floor-derived) - needs confirmation when different
    --   automatic_replaced  : previous value from smart target / workbook / unknown
    --   ownership_adopted   : same value, ownership moves to SharePoint
    --   untracked_updated   : UPM / downtime (no source tracking for these fields)
    --   floor_replaced      : (actual) floor-derived value replaced by SharePoint
    --   floor_recalculated  : (apply phase) actual not sent by SharePoint but recalculated
    --                         from floor data by the existing trigger; recorded only
    fields := '[]';
    if v_plan is not null and (v_plan is distinct from e.plan_qty or e.plan_source is distinct from 'sharepoint') then
      fields := fields || jsonb_build_object('field', 'plan_qty', 'old', e.plan_qty, 'new', v_plan, 'old_source', e.plan_source,
        'kind', case when v_plan is not distinct from e.plan_qty then 'ownership_adopted'
                     when e.plan_source = 'sharepoint' then 'sharepoint_updated'
                     when e.plan_source = 'manual' then 'manual_overwritten'
                     else 'automatic_replaced' end,
        'provenance', case when e.plan_source = 'manual' and v_plan is distinct from e.plan_qty then 'manual_entry' end,
        'set_by', case when e.plan_source = 'manual' and v_plan is distinct from e.plan_qty then
                    (select a.user_name || ' at ' || to_char(a.created_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI')
                       from public.audit_logs a
                      where a.entity_type = 'rag_weekly_entry' and a.entity_id = e.id::text and a.action = 'update_rag_plan_qty'
                      order by a.created_at desc limit 1) end);
    end if;
    if v_actual is not null and (v_actual is distinct from e.actual_qty or e.actual_source is distinct from 'sharepoint') then
      -- 'manual' is also the label of floor-derived (InTouch) actuals. Tell them
      -- apart with the floor total: equal and non-zero => floor-derived; no floor
      -- data => a manual entry; different from a non-zero floor => unverified.
      v_prov := null;
      if e.actual_source = 'manual' and v_actual is distinct from e.actual_qty then
        v_floor := case when v_date >= date '2026-07-30' then public.rag_actual_from_floor(v_date, e.line, v_shift) end;
        v_prov := case when coalesce(v_floor, 0) > 0 and v_floor = e.actual_qty then 'floor_derived'
                       when coalesce(v_floor, 0) = 0 then 'manual_entry'
                       else 'unverified' end;
      end if;
      fields := fields || jsonb_build_object('field', 'actual_qty', 'old', e.actual_qty, 'new', v_actual, 'old_source', e.actual_source,
        'kind', case when v_actual is not distinct from e.actual_qty then 'ownership_adopted'
                     when e.actual_source = 'sharepoint' then 'sharepoint_updated'
                     when v_prov = 'floor_derived' then 'floor_replaced'
                     when e.actual_source = 'manual' then 'manual_overwritten'
                     else 'automatic_replaced' end,
        'provenance', v_prov,
        'floor_total', case when v_prov is not null then v_floor end);
    end if;
    if v_upm_t is not null and v_upm_t is distinct from e.upm_target then
      fields := fields || jsonb_build_object('field', 'upm_target', 'old', e.upm_target, 'new', v_upm_t, 'old_source', null, 'kind', 'untracked_updated');
    end if;
    if v_upm_a is not null and v_upm_a is distinct from e.upm_actual then
      fields := fields || jsonb_build_object('field', 'upm_actual', 'old', e.upm_actual, 'new', v_upm_a, 'old_source', null, 'kind', 'untracked_updated');
    end if;
    if v_down is not null and v_down is distinct from e.downtime_min then
      fields := fields || jsonb_build_object('field', 'downtime_min', 'old', e.downtime_min, 'new', v_down, 'old_source', null, 'kind', 'untracked_updated');
    end if;

    if jsonb_array_length(fields) = 0 then
      n_same := n_same + 1;
      continue;
    end if;
    ops := ops || jsonb_build_object('action', 'update', 'id', e.id, 'entry_date', v_date, 'line', e.line, 'shift', v_shift, 'fields', fields,
                                     'before_actual', e.actual_qty, 'before_actual_source', e.actual_source);
  end loop;

  -- ---------------- confirmation of manual overwrites ----------------------------
  select coalesce(jsonb_agg(jsonb_build_object('entry_date', o->>'entry_date', 'line', o->>'line', 'shift', o->>'shift') || fl
                            order by o->>'entry_date', o->>'line', o->>'shift', fl->>'field'), '[]')
    into conflicts
    from jsonb_array_elements(ops) o, jsonb_array_elements(coalesce(o->'fields', '[]')) fl
   where fl->>'kind' in ('manual_overwritten', 'floor_replaced');

  -- What the token is bound to: the exact SharePoint data and the exact replacements.
  select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) into v_records_hash
    from jsonb_array_elements(_records) x;
  select md5(coalesce(string_agg(concat_ws('|', c->>'entry_date', c->>'line', c->>'shift', c->>'field', c->>'old', c->>'new', c->>'old_source', c->>'provenance'), ';'
                                 order by c->>'entry_date', c->>'line', c->>'shift', c->>'field'), ''))
    into v_changes_hash from jsonb_array_elements(conflicts) c;

  if not _dry_run and jsonb_array_length(conflicts) > 0 then
    delete from public.rag_sync_confirmations where expires_at < now() - interval '1 day';
    v_reason := 'not_confirmed';
    if _confirm_token is not null then
      begin
        v_tok := _confirm_token::uuid;
      exception when others then
        v_tok := null;
      end;
      select * into v_conf from public.rag_sync_confirmations where token = v_tok for update;
      v_reason := case
        when not found                               then 'unknown_token'
        when v_conf.used_at is not null              then 'token_already_used'
        when v_conf.expires_at <= now()              then 'token_expired'
        when v_conf.user_id is distinct from _user   then 'token_issued_to_another_user'
        when v_conf.week_start <> _week_start        then 'token_for_another_week'
        when v_conf.records_hash <> v_records_hash   then 'sharepoint_data_changed'
        when v_conf.changes_hash <> v_changes_hash   then 'proposed_changes_changed'
        else null end;
    end if;

    if v_reason is not null then
      insert into public.rag_sync_confirmations (user_id, week_start, records_hash, changes_hash, overwrites, expires_at)
      values (_user, _week_start, v_records_hash, v_changes_hash, conflicts, now() + interval '10 minutes')
      returning * into v_conf;
      return jsonb_build_object(
        'status', 'confirmation_required',
        'reason', v_reason,
        'received', jsonb_array_length(_records),
        'planned', jsonb_build_object(
          'insert', (select count(*) from jsonb_array_elements(ops) o where o->>'action' = 'insert'),
          'update', (select count(*) from jsonb_array_elements(ops) o where o->>'action' = 'update'),
          'unchanged', n_same, 'skipped', n_skip, 'failed', n_fail),
        'manual_overwrites', conflicts,
        'confirm_token', v_conf.token,
        'confirm_expires_at', v_conf.expires_at,
        'skipped_records', skipped, 'failed_records', failed);
    end if;

    update public.rag_sync_confirmations set used_at = now() where token = v_conf.token;
    v_conf_used := v_conf.token;
  end if;

  if _dry_run then
    return jsonb_build_object(
      'status', 'preview',
      'received', jsonb_array_length(_records),
      'planned', jsonb_build_object(
        'insert', (select count(*) from jsonb_array_elements(ops) o where o->>'action' = 'insert'),
        'update', (select count(*) from jsonb_array_elements(ops) o where o->>'action' = 'update'),
        'unchanged', n_same, 'skipped', n_skip, 'failed', n_fail),
      'manual_overwrites', conflicts,
      'planned_changes', ops,
      'skipped_records', skipped, 'failed_records', failed);
  end if;

  -- ---------------- apply ----------------------------------------------------------
  for op in select * from jsonb_array_elements(ops) loop
    begin
      if op->>'action' = 'insert' then
        insert into public.rag_weekly_entries
          (entry_date, line, shift, plan_qty, actual_qty, upm_target, upm_actual, downtime_min,
           plan_source, actual_source, created_by, actual_updated_by)
        values ((op->>'entry_date')::date, op->>'line', op->>'shift',
                coalesce((op->>'plan_qty')::numeric, 0), coalesce((op->>'actual_qty')::numeric, 0),
                coalesce((op->>'upm_target')::numeric, 0), coalesce((op->>'upm_actual')::numeric, 0),
                coalesce((op->>'downtime_min')::numeric, 0),
                case when op->>'plan_qty' is not null then 'sharepoint' end,
                case when op->>'actual_qty' is not null then 'sharepoint' else 'manual' end,
                _user, case when op->>'actual_qty' is not null then _user end)
        returning actual_qty into v_after_actual;
        n_ins := n_ins + 1;
        applied := applied || jsonb_build_object('entry_date', op->>'entry_date', 'line', op->>'line', 'shift', op->>'shift', 'action', 'inserted',
          'values', jsonb_strip_nulls(jsonb_build_object('plan_qty', op->'plan_qty', 'actual_qty', op->'actual_qty',
                     'upm_target', op->'upm_target', 'upm_actual', op->'upm_actual', 'downtime_min', op->'downtime_min',
                     'actual_from_floor', case when op->>'actual_qty' is null and v_after_actual <> 0 then v_after_actual end)));
      else
        fields := op->'fields';
        update public.rag_weekly_entries w set
          plan_qty      = coalesce((select (x->>'new')::numeric from jsonb_array_elements(fields) x where x->>'field' = 'plan_qty'), w.plan_qty),
          plan_source   = case when exists (select 1 from jsonb_array_elements(fields) x where x->>'field' = 'plan_qty') then 'sharepoint' else w.plan_source end,
          actual_qty    = coalesce((select (x->>'new')::numeric from jsonb_array_elements(fields) x where x->>'field' = 'actual_qty'), w.actual_qty),
          actual_source = case when exists (select 1 from jsonb_array_elements(fields) x where x->>'field' = 'actual_qty') then 'sharepoint' else w.actual_source end,
          actual_updated_by = case when exists (select 1 from jsonb_array_elements(fields) x where x->>'field' = 'actual_qty') then coalesce(_user, w.actual_updated_by) else w.actual_updated_by end,
          upm_target    = coalesce((select (x->>'new')::numeric from jsonb_array_elements(fields) x where x->>'field' = 'upm_target'), w.upm_target),
          upm_actual    = coalesce((select (x->>'new')::numeric from jsonb_array_elements(fields) x where x->>'field' = 'upm_actual'), w.upm_actual),
          downtime_min  = coalesce((select (x->>'new')::numeric from jsonb_array_elements(fields) x where x->>'field' = 'downtime_min'), w.downtime_min)
        where w.id = (op->>'id')::uuid
        returning w.actual_qty into v_after_actual;
        -- The existing trigger rag_actual_is_derived recalculates a non-SharePoint
        -- actual from floor (InTouch) data on every update, as it does for manual
        -- edits. Not prevented (existing business rule), but recorded so the audit
        -- shows every value that changed.
        if not exists (select 1 from jsonb_array_elements(fields) x where x->>'field' = 'actual_qty')
           and v_after_actual is distinct from (op->>'before_actual')::numeric then
          fields := fields || jsonb_build_object('field', 'actual_qty', 'old', (op->>'before_actual')::numeric, 'new', v_after_actual,
            'old_source', op->>'before_actual_source', 'kind', 'floor_recalculated', 'provenance', 'floor_derived',
            'note', 'recalculated from floor data by the existing actual-from-floor rule');
        end if;
        n_upd := n_upd + 1;
        for f in select * from jsonb_array_elements(fields) loop
          case f->>'kind'
            when 'sharepoint_updated' then k_sp := k_sp + 1;
            when 'manual_overwritten' then k_manual := k_manual + 1;
            when 'floor_replaced'     then k_floor := k_floor + 1;
            when 'automatic_replaced' then k_auto := k_auto + 1;
            when 'ownership_adopted'  then k_owner := k_owner + 1;
            when 'floor_recalculated' then k_recalc := k_recalc + 1;
            else k_untracked := k_untracked + 1;
          end case;
        end loop;
        applied := applied || jsonb_build_object('entry_date', op->>'entry_date', 'line', op->>'line', 'shift', op->>'shift', 'action', 'updated', 'fields', fields);
      end if;
    exception when others then
      n_fail := n_fail + 1;
      failed := failed || jsonb_build_object('entry_date', op->>'entry_date', 'line', op->>'line', 'shift', op->>'shift', 'reason', sqlerrm);
    end;
  end loop;

  -- ---------------- audit: who, when, what (same transaction) -------------------
  select coalesce(p.name, p.email) into v_user_name from public.profiles p where p.id = _user;
  insert into public.audit_logs (user_id, user_name, action, entity_type, entity_id, details)
  values (_user, coalesce(v_user_name, 'system'), 'rag_sharepoint_sync', 'rag_weekly_week', _week_start::text,
          jsonb_build_object(
            'week_start', _week_start,
            'counts', jsonb_build_object('received', jsonb_array_length(_records), 'inserted', n_ins, 'updated', n_upd,
                                         'unchanged', n_same, 'skipped', n_skip, 'failed', n_fail),
            'fields', jsonb_build_object('sharepoint_values_updated', k_sp, 'manual_values_overwritten', k_manual,
                                         'floor_values_replaced', k_floor,
                                         'actuals_recalculated_from_floor', k_recalc,
                                         'automatic_values_replaced', k_auto, 'ownership_adopted', k_owner,
                                         'untracked_values_updated', k_untracked),
            'manual_overwrite_confirmed', v_conf_used is not null,
            'confirmation', case when v_conf_used is not null then jsonb_build_object(
                              'token', v_conf_used, 'issued_at', v_conf.issued_at, 'confirmed_at', now()) end,
            'changes', applied,
            'skipped', skipped,
            'failed', failed,
            'source', _context))
  returning id into v_audit_id;

  if v_conf_used is not null then
    update public.rag_sync_confirmations set audit_id = v_audit_id where token = v_conf_used;
  end if;

  return jsonb_build_object(
    'status', 'applied',
    'received', jsonb_array_length(_records),
    'inserted', n_ins, 'updated', n_upd, 'unchanged', n_same, 'skipped', n_skip, 'failed', n_fail,
    'fields', jsonb_build_object('sharepoint_values_updated', k_sp, 'manual_values_overwritten', k_manual,
                                 'floor_values_replaced', k_floor,
                                 'actuals_recalculated_from_floor', k_recalc,
                                 'automatic_values_replaced', k_auto, 'ownership_adopted', k_owner,
                                 'untracked_values_updated', k_untracked),
    'manual_overwrite_confirmed', v_conf_used is not null,
    'changes', applied, 'skipped_records', skipped, 'failed_records', failed,
    'audit_id', v_audit_id);
end;
$function$;

-- 4) Retire the unaudited, lease-less merge ----------------------------------------
drop function if exists public.rag_apply_sharepoint_records(jsonb, date, uuid);

-- 5) Audit records cannot be modified or deleted by ordinary users. Row-level
--    security already allows no INSERT/UPDATE and only admins to DELETE; also
--    remove the unused table privileges so UPDATE/TRUNCATE are impossible from
--    the browser even if a policy were added later. Admin-only clearing and
--    server-side writers (service role) are unchanged.
revoke insert, update, delete, truncate on table public.audit_logs from anon;
revoke update, truncate on table public.audit_logs from authenticated;

-- Privileges: server-side (service role) only.
revoke all on function public.rag_sync_acquire(date, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.rag_sync_release(date, uuid) from public, anon, authenticated;
revoke all on function public.rag_sync_sharepoint_week(jsonb, date, uuid, uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.rag_sync_acquire(date, uuid, uuid, integer) to service_role;
grant execute on function public.rag_sync_release(date, uuid) to service_role;
grant execute on function public.rag_sync_sharepoint_week(jsonb, date, uuid, uuid, text, jsonb, boolean) to service_role;
