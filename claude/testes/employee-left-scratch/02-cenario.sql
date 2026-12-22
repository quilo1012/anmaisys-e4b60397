-- People: Ana (employee, will leave), Bea (employee, stays), Sam (supervisor, not an
-- admin: marks the leaver), Ada (admin), Pip (signed up, never approved).
insert into auth.users (id, email) values
 ('a0000000-0000-0000-0000-00000000000a','ana@x'),('b0000000-0000-0000-0000-00000000000b','bea@x'),
 ('5a000000-0000-0000-0000-000000000005','sam@x'),('ad000000-0000-0000-0000-0000000000ad','ada@x'),
 ('99000000-0000-0000-0000-000000000099','pip@x');
insert into public.profiles (id, name, active) values
 ('a0000000-0000-0000-0000-00000000000a','Ana',true),('b0000000-0000-0000-0000-00000000000b','Bea',true),
 ('5a000000-0000-0000-0000-000000000005','Sam',true),('ad000000-0000-0000-0000-0000000000ad','Ada',true),
 ('99000000-0000-0000-0000-000000000099','Pip',false);
insert into public.user_roles (user_id, role) values
 ('a0000000-0000-0000-0000-00000000000a','employee'),('b0000000-0000-0000-0000-00000000000b','employee'),
 ('5a000000-0000-0000-0000-000000000005','supervisor'),('ad000000-0000-0000-0000-0000000000ad','admin');
insert into public.employees (id, full_name, user_id, department) values
 ('e000000a-0000-0000-0000-000000000000','Ana','a0000000-0000-0000-0000-00000000000a','Production'),
 ('e000000b-0000-0000-0000-000000000000','Bea','b0000000-0000-0000-0000-00000000000b','Production'),
 ('e0000099-0000-0000-0000-000000000000','Pip','99000000-0000-0000-0000-000000000099','Production');
insert into auth.sessions (id, user_id) values ('5e550000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-00000000000a'),('5e550001-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-00000000000a'),('5e550000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-00000000000b');
insert into auth.refresh_tokens (token, user_id, session_id) values ('t1','a0000000-0000-0000-0000-00000000000a','5e550000-0000-0000-0000-00000000000a'),('t2','b0000000-0000-0000-0000-00000000000b','5e550000-0000-0000-0000-00000000000b');
insert into public.chat_groups (id, name) values ('c0000000-0000-0000-0000-000000000001','Production Day');
insert into public.chat_group_members (group_id, user_id) values ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a'),('c0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b');
insert into public.chat_group_messages (group_id, sender_id, body) values ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','Ana''s old group message');
insert into public.direct_messages (sender_id, recipient_id, body) values ('a0000000-0000-0000-0000-00000000000a','b0000000-0000-0000-0000-00000000000b','Ana''s old DM');
insert into public.communication_connection_leases values ('a0000000-0000-0000-0000-00000000000a', gen_random_uuid(), gen_random_uuid(), now() + interval '3 minutes');
insert into public.push_subscriptions (user_id, endpoint) values ('a0000000-0000-0000-0000-00000000000a','https://push/ana');
insert into public.attendance_days (employee_id, work_date, minutes) values ('e000000a-0000-0000-0000-000000000000','2026-12-20',600);
insert into public.overtime_responses (employee_id, decision) values ('e000000a-0000-0000-0000-000000000000','accepted');
insert into public.payroll_lines (employee_id, amount) values ('e000000a-0000-0000-0000-000000000000',812.40);
