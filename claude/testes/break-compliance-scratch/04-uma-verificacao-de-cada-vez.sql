-- BLOCO 198 on the scratch database, after 02-cenario.sql. Run as the server (no user).
select set_config('request.jwt.claim.sub', '', false) is not null;
\echo '--- a normal run leaves a row'
select public.break_compliance_run();
select found, auto_approved, alerts, skipped, errors from public.break_compliance_runs order by id desc limit 1;
\echo '--- another run holds the lock: this one is skipped, not doubled'
begin;
select pg_advisory_xact_lock(hashtext('break_compliance_run'));
\! psql -h /tmp/pg -p 5499 -U postgres -q -d scratch -At -c "select public.break_compliance_run()"
commit;
select skipped from public.break_compliance_runs order by id desc limit 1;
\echo '--- one step fails: written down, the others still run'
alter function public.break_compliance_scan(integer) rename to break_compliance_scan_away;
create function public.break_compliance_scan(p_days integer default 2) returns integer language plpgsql as $$ begin raise exception 'scan is broken on purpose'; end $$;
select public.break_compliance_run();
select found, auto_approved, alerts, errors from public.break_compliance_runs order by id desc limit 1;
drop function public.break_compliance_scan(integer);
alter function public.break_compliance_scan_away(integer) rename to break_compliance_scan;
