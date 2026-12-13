-- Reverses migration_rag_sync_v28.sql (run together with redeploying Edge Function v27).
-- Restores rag_apply_sharepoint_records exactly as it was live before v28.
begin;
-- the optional delete guard depends on rag_is_sharepoint_line; remove it first (no-op if not applied)
drop policy if exists rag_weekly_no_client_delete_integrated on public.rag_weekly_entries;
drop function if exists public.rag_sync_sharepoint_week(jsonb, date, uuid, uuid, text, jsonb, boolean);
drop table if exists public.rag_sync_confirmations;
drop trigger if exists trg_guard_rag_sharepoint_sync_flag on public.lines;
drop function if exists public.rag_guard_sharepoint_sync_flag();
drop function if exists public.rag_is_sharepoint_line(text);
-- restore the audit_logs table privileges exactly as before v28
-- Production before v28 (verified 13 Dec 2026): authenticated = SELECT, TRUNCATE,
-- REFERENCES, TRIGGER, MAINTAIN; anon = none. v28 only removed TRUNCATE from
-- authenticated (its other revokes were no-ops), so only TRUNCATE is restored.
-- Do NOT grant INSERT/UPDATE/DELETE here: that would widen access beyond production.
grant truncate on table public.audit_logs to authenticated;
drop function if exists public.rag_sync_release(date, uuid);
drop function if exists public.rag_sync_acquire(date, uuid, uuid, integer);
drop table if exists public.rag_sync_leases;
alter table public.lines drop column if exists rag_sharepoint_sync;

CREATE OR REPLACE FUNCTION public.rag_apply_sharepoint_records(_records jsonb, _week_start date DEFAULT NULL::date, _user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r jsonb;
  i int := 0;
  v_date date;
  v_line text;
  v_line_in text;
  v_shift text;
  v_key text;
  v_plan numeric; v_actual numeric; v_upm_t numeric; v_upm_a numeric; v_down numeric;
  e public.rag_weekly_entries%rowtype;
  v_found boolean;
  v_changed text[];
  seen text[] := '{}';
  n_ins int := 0; n_upd int := 0; n_same int := 0; n_skip int := 0; n_fail int := 0;
  skipped jsonb := '[]'; failed jsonb := '[]'; changes jsonb := '[]';
begin
  if jsonb_typeof(coalesce(_records, 'null')) <> 'array' then
    raise exception 'rag_apply_sharepoint_records expects a JSON array';
  end if;

  perform set_config('app.rag_sharepoint_sync', 'on', true);
  if _user is not null then
    perform set_config('request.jwt.claim.sub', _user::text, true);
  end if;

  for r in select * from jsonb_array_elements(_records) loop
    i := i + 1;
    begin
      begin
        v_date := nullif(btrim(r->>'entry_date'), '')::date;
      exception when others then
        v_date := null;
      end;
      v_line_in := nullif(btrim(coalesce(r->>'line', '')), '');
      v_shift := upper(nullif(btrim(coalesce(r->>'shift', '')), ''));
      if v_shift in ('D', 'DAYS', 'DAY SHIFT') then v_shift := 'DAY'; end if;
      if v_shift in ('N', 'NIGHTS', 'NIGHT SHIFT') then v_shift := 'NIGHT'; end if;

      if v_date is null or v_line_in is null or v_shift is null then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'record', r,
          'reason', 'missing or invalid date, line or shift');
        continue;
      end if;
      if v_shift not in ('DAY', 'NIGHT') then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
          'line', v_line_in, 'shift', v_shift, 'reason', 'unknown shift');
        continue;
      end if;
      if _week_start is not null and (v_date < _week_start or v_date > _week_start + 6) then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
          'line', v_line_in, 'shift', v_shift, 'reason', 'outside the requested week');
        continue;
      end if;

      select l.name into v_line from public.lines l
       where lower(regexp_replace(l.name, '\s+', '', 'g')) = lower(regexp_replace(v_line_in, '\s+', '', 'g'))
       order by l.active desc nulls last, (l.name = v_line_in) desc
       limit 1;
      v_line := coalesce(v_line, v_line_in);
      v_key := v_date::text || '|' || lower(regexp_replace(v_line, '\s+', '', 'g')) || '|' || v_shift;

      if v_key = any(seen) then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
          'line', v_line, 'shift', v_shift, 'reason', 'duplicate record in the SharePoint response');
        continue;
      end if;
      seen := array_append(seen, v_key);

      if exists (select 1 from public.rag_week_exclusions x
                  where x.entry_date = v_date and upper(btrim(x.shift)) = v_shift
                    and lower(regexp_replace(x.line, '\s+', '', 'g')) = lower(regexp_replace(v_line, '\s+', '', 'g'))) then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
          'line', v_line, 'shift', v_shift, 'reason', 'excluded for this week');
        continue;
      end if;

      v_plan   := (r->>'plan_qty')::numeric;
      v_actual := (r->>'actual_qty')::numeric;
      v_upm_t  := (r->>'upm_target')::numeric;
      v_upm_a  := (r->>'upm_actual')::numeric;
      v_down   := (r->>'downtime_min')::numeric;

      if v_plan < 0 or v_actual < 0 or v_upm_t < 0 or v_upm_a < 0 or v_down < 0 then
        n_skip := n_skip + 1;
        skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
          'line', v_line, 'shift', v_shift, 'reason', 'negative value in SharePoint data');
        continue;
      end if;

      select * into e from public.rag_weekly_entries w
       where w.entry_date = v_date and upper(btrim(w.shift)) = v_shift
         and lower(regexp_replace(w.line, '\s+', '', 'g')) = lower(regexp_replace(v_line, '\s+', '', 'g'))
       order by (w.line = v_line) desc, w.created_at
       limit 1
       for update;
      v_found := found;

      if not v_found then
        if v_plan is null and v_actual is null and v_upm_t is null and v_upm_a is null and v_down is null then
          n_skip := n_skip + 1;
          skipped := skipped || jsonb_build_object('index', i, 'entry_date', v_date,
            'line', v_line, 'shift', v_shift, 'reason', 'no values in SharePoint');
          continue;
        end if;
        insert into public.rag_weekly_entries
          (entry_date, line, shift, plan_qty, actual_qty, upm_target, upm_actual, downtime_min,
           plan_source, actual_source, created_by, actual_updated_by)
        values
          (v_date, v_line, v_shift, coalesce(v_plan, 0), coalesce(v_actual, 0),
           coalesce(v_upm_t, 0), coalesce(v_upm_a, 0), coalesce(v_down, 0),
           case when v_plan is not null then 'sharepoint' end,
           case when v_actual is not null then 'sharepoint' else 'manual' end,
           _user, case when v_actual is not null then _user end);
        n_ins := n_ins + 1;
        changes := changes || jsonb_build_object('entry_date', v_date, 'line', v_line,
          'shift', v_shift, 'action', 'inserted');
        continue;
      end if;

      v_changed := '{}';
      if v_plan   is not null and (v_plan is distinct from e.plan_qty or e.plan_source is distinct from 'sharepoint') then v_changed := array_append(v_changed, 'plan_qty'); end if;
      if v_actual is not null and (v_actual is distinct from e.actual_qty or e.actual_source is distinct from 'sharepoint') then v_changed := array_append(v_changed, 'actual_qty'); end if;
      if v_upm_t  is not null and v_upm_t  is distinct from e.upm_target   then v_changed := array_append(v_changed, 'upm_target'); end if;
      if v_upm_a  is not null and v_upm_a  is distinct from e.upm_actual   then v_changed := array_append(v_changed, 'upm_actual'); end if;
      if v_down   is not null and v_down   is distinct from e.downtime_min then v_changed := array_append(v_changed, 'downtime_min'); end if;

      if cardinality(v_changed) = 0 then
        n_same := n_same + 1;
        continue;
      end if;

      update public.rag_weekly_entries w set
        plan_qty      = case when 'plan_qty'     = any(v_changed) then v_plan   else w.plan_qty end,
        plan_source   = case when 'plan_qty'     = any(v_changed) then 'sharepoint' else w.plan_source end,
        actual_qty    = case when 'actual_qty'   = any(v_changed) then v_actual else w.actual_qty end,
        actual_source = case when 'actual_qty'   = any(v_changed) then 'sharepoint' else w.actual_source end,
        actual_updated_by = case when 'actual_qty' = any(v_changed) then coalesce(_user, w.actual_updated_by) else w.actual_updated_by end,
        upm_target    = case when 'upm_target'   = any(v_changed) then v_upm_t  else w.upm_target end,
        upm_actual    = case when 'upm_actual'   = any(v_changed) then v_upm_a  else w.upm_actual end,
        downtime_min  = case when 'downtime_min' = any(v_changed) then v_down   else w.downtime_min end
      where w.id = e.id;

      n_upd := n_upd + 1;
      changes := changes || jsonb_build_object('entry_date', v_date, 'line', e.line,
        'shift', v_shift, 'action', 'updated', 'fields', to_jsonb(v_changed));
    exception when others then
      n_fail := n_fail + 1;
      failed := failed || jsonb_build_object('index', i, 'entry_date', r->>'entry_date',
        'line', r->>'line', 'shift', r->>'shift', 'reason', sqlerrm);
    end;
  end loop;

  return jsonb_build_object(
    'received', jsonb_array_length(_records),
    'inserted', n_ins, 'updated', n_upd, 'unchanged', n_same,
    'skipped', n_skip, 'failed', n_fail,
    'skipped_records', skipped, 'failed_records', failed, 'changes', changes);
end;
$function$
;

revoke all on function public.rag_apply_sharepoint_records(jsonb, date, uuid) from public, anon, authenticated;
grant execute on function public.rag_apply_sharepoint_records(jsonb, date, uuid) to service_role;
commit;
