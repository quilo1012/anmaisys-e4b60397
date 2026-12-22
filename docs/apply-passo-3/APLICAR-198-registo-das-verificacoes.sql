-- BLOCO 198 — Compliance das pausas: uma verificação de cada vez, cada passo isolado, registo de cada verificação.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 197.

-- ================================================================
-- BLOCO 198
-- 20261222100000_break_compliance_run_log.sql
-- ================================================================
-- Break compliance: one run at a time, each step on its own, and a record of every run
-- (BLOCO 198), 22/12/2026.
--
-- The end-to-end check of BLOCO 190–197 found two things the 5-minute loop did not do:
--
--   1. Two runs could overlap (a run longer than 5 minutes, or the cron and a manual call)
--      and both alert the supervisors about the same occurrences before either marked
--      them `notified_at`. Now a run takes a lock first and, if another run holds it,
--      records that it was skipped and stops.
--   2. One failing step (the scan, say) failed the whole run, so nothing was settled or
--      announced, and nobody could see it: cron only keeps a short "failed" line. Now
--      each step runs on its own — a failure is caught, written down, and the next step
--      still runs — and every run leaves a row in `break_compliance_runs`, which the
--      Compliance tab reads to show when the last check was and whether it went wrong.
--
-- Needs BLOCO 197. Nothing is deleted except run-log rows older than 30 days, which are
-- the log's own housekeeping, not records of breaks or decisions.

create table if not exists public.break_compliance_runs (
  id            bigint generated always as identity primary key,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  found         integer,
  auto_approved integer,
  alerts        integer,
  skipped       boolean not null default false,
  errors        jsonb not null default '[]'::jsonb
);
create index if not exists break_compliance_runs_started on public.break_compliance_runs (started_at desc);

alter table public.break_compliance_runs enable row level security;
drop policy if exists break_compliance_runs_read on public.break_compliance_runs;
create policy break_compliance_runs_read on public.break_compliance_runs
  for select to authenticated using (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid()));
revoke all on public.break_compliance_runs from anon;
revoke insert, update, delete, truncate on public.break_compliance_runs from authenticated;
grant select on public.break_compliance_runs to authenticated;

create or replace function public.break_compliance_run()
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_run    bigint;
  v_found  integer;
  v_auto   integer;
  v_sent   integer;
  v_errors jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null then
    raise exception 'The compliance run is the server''s' using errcode = '42501';
  end if;

  -- One run at a time. The lock is held to the end of this transaction.
  if not pg_try_advisory_xact_lock(hashtext('break_compliance_run')) then
    insert into public.break_compliance_runs (finished_at, skipped) values (now(), true);
    return jsonb_build_object('skipped', true);
  end if;

  insert into public.break_compliance_runs default values returning id into v_run;

  -- Each step on its own: a failure is written down and the next step still runs.
  begin
    v_found := public.break_compliance_scan(2);
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'scan', 'error', sqlerrm);
  end;
  begin
    v_auto := public.break_compliance_auto_review();
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'auto_review', 'error', sqlerrm);
  end;
  begin
    v_sent := public.break_compliance_alert();
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'alert', 'error', sqlerrm);
  end;

  update public.break_compliance_runs
     set finished_at = now(), found = v_found, auto_approved = v_auto, alerts = v_sent, errors = v_errors
   where id = v_run;

  -- The log's own housekeeping: a month of runs is plenty to see a pattern.
  delete from public.break_compliance_runs where started_at < now() - interval '30 days';

  return jsonb_build_object('found', v_found, 'auto_approved', v_auto, 'alerts', v_sent, 'errors', v_errors);
end;
$$;

revoke all on function public.break_compliance_run() from public, anon, authenticated;

notify pgrst, 'reload schema';
