select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false) is not null as logged_in_as_rita;
\echo '--- Rita approves Carla, Diego and her own break in one go'
select public.break_occurrence_decide_many(
  array(select o.id from public.break_compliance_occurrences o join public.employees e on e.id = o.employee_id where e.full_name in ('Carla','Diego','Rita') and o.status = 'open'),
  'approved_exception', 'Line stoppage at 17:45, team kept on until the restart');
select e.full_name, o.status, coalesce(p.name, 'System') decided_by from public.break_compliance_occurrences o join public.employees e on e.id = o.employee_id left join public.profiles p on p.id = o.decided_by where e.full_name in ('Carla','Diego','Rita');
\echo '--- no justification: refused'
select public.break_occurrence_decide_many(array(select id from public.break_compliance_occurrences where status = 'open' limit 1), 'rejected', 'ok');
\echo '--- an employee login: refused'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false) is not null;
select public.break_occurrence_decide_many(array(select id from public.break_compliance_occurrences where status = 'open' limit 1), 'rejected', 'Rejected by an employee');
\echo '--- a logged-in user cannot run the server loop'
select public.break_compliance_run();
\echo '--- the audit trail: one row per decision'
select a.action, coalesce(p.name, 'System') actor, a.from_status, a.to_status, (a.details->>'automatic') automatic, left(a.justification, 45) why
from public.break_compliance_audit a left join public.profiles p on p.id = a.actor where a.action = 'decision' order by a.at;
\echo '--- audit is append-only'
select set_config('request.jwt.claim.sub', '', false) is not null;
delete from public.break_compliance_audit;
