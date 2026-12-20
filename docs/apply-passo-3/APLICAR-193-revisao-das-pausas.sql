-- BLOCO 193 — Revisão das pausas: índices e ninguém decide sobre a própria pausa.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 191.

-- ================================================================
-- BLOCO 193
-- 20261220233000_break_review_hardening.sql
-- ================================================================
-- Break review hardening (BLOCO 193), 20/12/2026: the senior review of BLOCO 190–191.
--
-- 1. Indexes for what the tracker looks up per break and per shift, and for counting a
--    decision's corrections.
-- 2. Segregation of duties: a supervisor cannot decide on an occurrence of their own break
--    (their employee record is the occurrence's). The owner (Admin Premium) is the one
--    exception. Everything else in the decision is BLOCO 190's, unchanged.
-- ---------------------------------------------------------------------------
-- 1. Indexes for the tracker's per-break and per-shift look-ups
-- ---------------------------------------------------------------------------
create index if not exists break_compliance_occurrences_break on public.break_compliance_occurrences (break_start_id);
create index if not exists break_compliance_occurrences_shift on public.break_compliance_occurrences (employee_id, shift_start);
create index if not exists break_registration_corrections_occurrence on public.break_registration_corrections (occurrence_id);

-- ---------------------------------------------------------------------------
-- 2. A supervisor never decides on their own break
-- ---------------------------------------------------------------------------
-- BLOCO 190's decision, unchanged but for the check marked BLOCO 193.
create or replace function public.break_occurrence_decide(
  p_id uuid, p_status text, p_justification text,
  p_corrected_start timestamptz default null, p_corrected_end timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_occ   public.break_compliance_occurrences%rowtype;
  v_just  text := btrim(coalesce(p_justification, ''));
  v_pair  record;
  v_start timestamptz;
  v_end   timestamptz;
begin
  if not public.can_review_breaks(auth.uid()) then
    raise exception 'Only an authorised supervisor can decide on break occurrences' using errcode = '42501';
  end if;
  if p_status not in ('open', 'approved_exception', 'registration_error', 'rejected') then
    raise exception 'Unknown decision: %', p_status using errcode = '22023';
  end if;
  if length(v_just) < 5 then
    raise exception 'A justification is required for every decision' using errcode = '22023';
  end if;
  if (p_corrected_start is not null or p_corrected_end is not null) and p_status <> 'registration_error' then
    raise exception 'Corrected times go with a registration error' using errcode = '22023';
  end if;

  select * into v_occ from public.break_compliance_occurrences where id = p_id for update;
  if v_occ.id is null then
    raise exception 'No such occurrence' using errcode = 'P0002';
  end if;
  -- Segregation of duties (BLOCO 193): nobody decides on their own break. The owner
  -- (Admin Premium) is the one exception, as the last word in the factory.
  if v_occ.employee_id = public.my_employee_id() and not public.is_owner(auth.uid()) then
    raise exception 'You cannot decide on your own break occurrence: ask another supervisor' using errcode = '42501';
  end if;
  if v_occ.status = p_status and p_corrected_start is null and p_corrected_end is null then
    raise exception 'It is already %', replace(p_status, '_', ' ') using errcode = 'P0001';
  end if;

  if p_corrected_start is not null or p_corrected_end is not null then
    select * into v_pair from public.break_pairs(
      (select t.punched_at from public.time_punches t where t.id = v_occ.break_start_id) - interval '1 minute',
      (select t.punched_at from public.time_punches t where t.id = v_occ.break_start_id) + interval '1 minute',
      v_occ.employee_id) bp
    where bp.start_id = v_occ.break_start_id;
    if v_pair.start_id is null then
      raise exception 'The break''s start punch is no longer there; it cannot be corrected' using errcode = 'P0002';
    end if;
    v_start := coalesce(p_corrected_start, v_pair.start_at);
    v_end   := coalesce(p_corrected_end, v_pair.end_at);
    if greatest(coalesce(p_corrected_start, '-infinity'), coalesce(p_corrected_end, '-infinity')) > now() + interval '5 minutes' then
      raise exception 'A corrected time cannot be in the future' using errcode = '22023';
    end if;
    if abs(extract(epoch from (v_start - v_pair.orig_start))) > 86400 then
      raise exception 'A corrected start must be within a day of the punch' using errcode = '22023';
    end if;
    if v_end is not null and (v_end <= v_start or v_end - v_start > interval '16 hours') then
      raise exception 'The corrected break must end after it starts, within 16 hours' using errcode = '22023';
    end if;

    if p_corrected_start is not null then
      insert into public.break_registration_corrections
        (occurrence_id, employee_id, break_start_id, field, original_value, corrected_value, justification)
      values (v_occ.id, v_occ.employee_id, v_occ.break_start_id, 'break_start', v_pair.orig_start, p_corrected_start, v_just);
      insert into public.break_compliance_audit (action, occurrence_id, employee_id, justification, details)
      values ('correction', v_occ.id, v_occ.employee_id, v_just, jsonb_build_object(
        'field', 'break_start', 'original_value', v_pair.orig_start,
        'previous_value', v_pair.start_at, 'corrected_value', p_corrected_start));
    end if;
    if p_corrected_end is not null then
      insert into public.break_registration_corrections
        (occurrence_id, employee_id, break_start_id, field, original_value, corrected_value, justification)
      values (v_occ.id, v_occ.employee_id, v_occ.break_start_id, 'break_end', v_pair.orig_end, p_corrected_end, v_just);
      insert into public.break_compliance_audit (action, occurrence_id, employee_id, justification, details)
      values ('correction', v_occ.id, v_occ.employee_id, v_just, jsonb_build_object(
        'field', 'break_end', 'original_value', v_pair.orig_end,
        'previous_value', v_pair.end_at, 'corrected_value', p_corrected_end));
    end if;
  end if;

  update public.break_compliance_occurrences
     set status = p_status, justification = v_just,
         decided_at = case when p_status = 'open' then null else now() end,
         decided_by = case when p_status = 'open' then null else auth.uid() end,
         updated_at = now()
   where id = v_occ.id;

  insert into public.break_compliance_audit (action, occurrence_id, employee_id, from_status, to_status, justification, details)
  values ('decision', v_occ.id, v_occ.employee_id, v_occ.status, p_status, v_just,
          jsonb_build_object('kind', v_occ.kind, 'work_date', v_occ.work_date,
                             'corrected_start', p_corrected_start, 'corrected_end', p_corrected_end));

  return jsonb_build_object('id', v_occ.id, 'status', p_status);
end;
$$;

revoke all on function public.break_occurrence_decide(uuid, text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.break_occurrence_decide(uuid, text, text, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
