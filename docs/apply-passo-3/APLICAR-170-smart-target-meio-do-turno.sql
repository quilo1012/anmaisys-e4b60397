-- APLICAR 170 — o Smart Target lê o iTouch outra vez a meio de cada turno.
--
-- PT: Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), no dashboard
-- do Supabase, o ficheiro inteiro. Não é o SQL editor do Lovable. É o BLOCO 170 do
-- APPLY-ALL-IN-ORDER.sql, byte a byte. Colar duas vezes não faz mal.
--
-- Porquê: a 14/12 o alvo da Line 3 das 05:30 foi todo Critical Greens. O iTouch ainda
-- tinha a ordem de Greens que a noite fez, e a noite só a registou às 05:52. Ao meio-dia
-- o sistema já sabia tudo e ninguém o lia outra vez.
--
-- O que muda:
-- 1. Tabela nova smart_target_revisions: um alvo revisto por linha e turno. O alvo de
--    antes do turno não muda e continua a ser o medido.
-- 2. save_smart_target_revisions(): só o servidor grava. Ganha a primeira gravação.
-- 3. smart_target_line_targets() devolve também a revisão (o tablet mostra-a).
-- 4. Cron novo smart-target-midshift às :00 e :20 das 00, 11, 12 e 23 UTC.
--
-- Antes disto: publicar smart-target-ahead a partir do main, com --no-verify-jwt.
-- Depois: correr VERIFY-170-smart-target-meio-do-turno.sql.

-- ================================================================
-- BLOCO 170
-- 20261215120000_smart_target_midshift.sql
-- ================================================================
-- Smart Target: a second read of iTouch halfway through each shift (BLOCO 170).
--
-- Decided 30/11/2026; it never reached production then. On 14/12 Line 3's target, made at
-- 05:30, was all Critical Greens: iTouch still queued the Greens order the night shift
-- had made, and the night logged it only at 05:52. By 12:00 everything needed to see the
-- line was on Marine Collagen was in the system, and nothing read it.
--
-- 1. smart_target_revisions keeps one revised target per line and shift, made by
--    smart-target-ahead from the queue as it stands halfway through. The target made
--    before the shift (smart_target_forecasts) is never changed and stays the measured one.
-- 2. save_smart_target_revisions() is called by the server only. First save per line wins.
-- 3. smart_target_line_targets() also returns the revision, with the same rule for the
--    lines held back: no numbers. Its result gains columns, so it is dropped and made again.
-- 4. pg_cron calls smart-target-ahead at :00 and :20 of 00, 11, 12 and 23 UTC. The function
--    acts only 0–40 minutes after the midpoint, so 12:00 and 00:00 London in GMT and BST.
--
-- Needs smart-target-ahead deployed from main with --no-verify-jwt.

create table if not exists public.smart_target_revisions (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  shift text not null check (shift in ('DAY', 'NIGHT')),
  line integer not null check (line between 1 and 6),
  shown boolean not null default false,
  expected_total integer,
  expected_per_hour numeric,
  status text not null,
  confidence text not null default 'none',
  factor numeric,
  factor_shifts integer,
  jobs jsonb not null default '[]'::jsonb,
  notes jsonb not null default '[]'::jsonb,
  engine_version text not null default 'unknown',
  queue_read_at timestamptz,
  revised_at timestamptz not null default now(),
  unique (session_date, shift, line)
);

alter table public.smart_target_revisions enable row level security;

revoke all on public.smart_target_revisions from anon, public;
grant select on public.smart_target_revisions to authenticated;
grant all on public.smart_target_revisions to service_role;

drop policy if exists "smart_target_revisions read with smart target"
  on public.smart_target_revisions;
create policy "smart_target_revisions read with smart target"
  on public.smart_target_revisions
  for select
  to authenticated
  using (public.has_action((select auth.uid()), 'smarttarget.view',
                           array['admin', 'production_office_admin']::app_role[]));

create or replace function public.save_smart_target_revisions(p_date date, p_shift text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server saves Smart Target revisions.' using errcode = '42501';
  end if;
  if p_shift not in ('DAY', 'NIGHT') then
    raise exception 'Shift must be DAY or NIGHT.' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'The revisions must be a list.' using errcode = '22023';
  end if;

  insert into public.smart_target_revisions
    (session_date, shift, line, shown, expected_total, expected_per_hour, status, confidence,
     factor, factor_shifts, jobs, notes, engine_version, queue_read_at)
  select p_date, p_shift,
         (r->>'line')::integer,
         coalesce((r->>'shown')::boolean, false),
         nullif(r->>'expected_total', '')::integer,
         nullif(r->>'expected_per_hour', '')::numeric,
         coalesce(nullif(r->>'status', ''), 'insufficient_data'),
         coalesce(nullif(r->>'confidence', ''), 'none'),
         nullif(r->>'factor', '')::numeric,
         nullif(r->>'factor_shifts', '')::integer,
         case when jsonb_typeof(r->'jobs') = 'array' then r->'jobs' else '[]'::jsonb end,
         case when jsonb_typeof(r->'notes') = 'array' then r->'notes' else '[]'::jsonb end,
         coalesce(nullif(r->>'engine_version', ''), 'unknown'),
         nullif(r->>'queue_read_at', '')::timestamptz
    from jsonb_array_elements(p_rows) as r
   where (r->>'line') ~ '^[1-6]$'
  on conflict (session_date, shift, line) do nothing;

  get diagnostics v_inserted = row_count;
  return jsonb_build_object('saved', v_inserted);
end;
$$;

revoke all on function public.save_smart_target_revisions(date, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_smart_target_revisions(date, text, jsonb) to service_role;

-- The tablet's read, now with the revision. Same permission and held-back rule as before.
drop function if exists public.smart_target_line_targets(date, text);
create function public.smart_target_line_targets(p_date date, p_shift text)
returns table (
  line integer,
  held_back boolean,
  expected_total integer,
  expected_per_hour numeric,
  status text,
  jobs jsonb,
  notes jsonb,
  source text,
  frozen_at timestamptz,
  revised_total integer,
  revised_per_hour numeric,
  revised_status text,
  revised_jobs jsonb,
  revised_notes jsonb,
  revised_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not public.has_action(auth.uid(), 'smarttarget.line_target',
                              array['admin', 'manager', 'maintenance_manager', 'operator', 'production_office_admin']::app_role[]) then
    raise exception 'Not allowed to read the line targets.' using errcode = '42501';
  end if;
  return query
    select f.line,
           not f.shown,
           case when f.shown then f.expected_total end,
           case when f.shown then f.expected_per_hour end,
           f.status,
           case when f.shown then f.jobs else '[]'::jsonb end,
           case when f.shown then f.notes else '[]'::jsonb end,
           f.source,
           f.frozen_at,
           case when f.shown then r.expected_total end,
           case when f.shown then r.expected_per_hour end,
           r.status,
           case when f.shown and r.id is not null then r.jobs else '[]'::jsonb end,
           case when f.shown and r.id is not null then r.notes else '[]'::jsonb end,
           r.revised_at
      from public.smart_target_forecasts f
      left join public.smart_target_revisions r
        on r.session_date = f.session_date and r.shift = f.shift and r.line = f.line
     where f.session_date = p_date and f.shift = p_shift
     order by f.line;
end;
$$;

revoke all on function public.smart_target_line_targets(date, text) from public, anon;
grant execute on function public.smart_target_line_targets(date, text) to authenticated;

-- 11:00–12:20 and 23:00–00:20 UTC: in GMT the runs at 12:00/12:20 and 00:00/00:20 count,
-- in BST those at 11:00/11:20 and 23:00/23:20. The others return "no shift" at once.
-- cron.schedule with a name replaces a job of the same name, so a second paste is safe.
select cron.schedule(
  'smart-target-midshift',
  '0,20 0,11,12,23 * * *',
  $cron$
  select net.http_post(
    url := 'https://apblxaaktftinstoidvp.supabase.co/functions/v1/smart-target-ahead',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'CRON_SECRET' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);

notify pgrst, 'reload schema';
