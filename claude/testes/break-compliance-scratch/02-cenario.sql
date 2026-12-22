\set QUIET on
insert into public.shift_patterns (id, starts_at, ends_at) values ('00000000-0000-0000-0000-0000000000aa', '06:00', '18:00');
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-000000000001', 'manager'), ('00000000-0000-0000-0000-000000000002', 'admin'), ('00000000-0000-0000-0000-000000000003', 'employee');
insert into public.profiles values ('00000000-0000-0000-0000-000000000001', 'Rita Supervisor'), ('00000000-0000-0000-0000-000000000002', 'Owner Admin');
insert into public.employees (id, full_name, department, shift_pattern_id, user_id) values
 ('10000000-0000-0000-0000-000000000001', 'Ana',   'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000002', 'Bruno', 'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000003', 'Carla', 'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000004', 'Diego', 'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000005', 'Eva',   'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000006', 'Fabio', 'Production', '00000000-0000-0000-0000-0000000000aa', null),
 ('10000000-0000-0000-0000-000000000007', 'Rita',  'Office',     '00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000008', 'Gil',   'Production', '00000000-0000-0000-0000-0000000000aa', null);
-- Everyone is on the board on these days (BLOCO 196 raises not_on_board otherwise),
-- except Gil, who takes a break on a day he is not on it.
insert into public.daily_allocations (employee_id, on_date, shift, status)
select e.id, (now() at time zone 'Europe/London')::date - g, 'Day', 'assigned'
from public.employees e, generate_series(1, 3) g where e.full_name <> 'Gil';
create function pg_temp.brk(emp text, d int, s text, e text) returns void language sql as $$
  insert into public.time_punches (employee_id, kind, punched_at) values
   (('10000000-0000-0000-0000-00000000000' || emp)::uuid, 'break_start', ((((now() at time zone 'Europe/London')::date - d) + s::time) at time zone 'Europe/London')),
   (('10000000-0000-0000-0000-00000000000' || emp)::uuid, 'break_end',   ((((now() at time zone 'Europe/London')::date - d) + e::time) at time zone 'Europe/London')); $$;
select pg_temp.brk('1', 1, '17:52', '17:58');
select pg_temp.brk('2', 1, '17:30', '18:03');
select pg_temp.brk('3', 1, '18:27', '18:40');
select pg_temp.brk('4', 1, '10:00', '11:35');
select pg_temp.brk('5', 1, '18:03', '18:10');
select pg_temp.brk('6', 3, '18:30', '18:40');
select pg_temp.brk('6', 2, '18:30', '18:40');
select pg_temp.brk('6', 1, '18:03', '18:08');
select pg_temp.brk('7', 1, '18:40', '18:50');
select pg_temp.brk('8', 1, '12:00', '12:20');
\set QUIET off
\echo '--- first pass: the 3 days back, as the dashboard would'
select public.break_compliance_scan(3) as found;
\echo '--- the cron loop: find, settle, alert'
select public.break_compliance_run() as run;
\echo '--- outcome per person'
select e.full_name, o.kind, o.status, o.decided_by is null and o.decided_at is not null as automatic, o.notified_at is not null as alerted, left(o.justification, 70) why
from public.break_compliance_occurrences o join public.employees e on e.id = o.employee_id order by e.full_name, o.work_date;
\echo '--- alerts'
select user_id, title, priority, action_url, kind, body from public.notifications;
\echo '--- a second run sends nothing new'
select public.break_compliance_run() as run_again, (select count(*) from public.notifications) as alerts_total;
