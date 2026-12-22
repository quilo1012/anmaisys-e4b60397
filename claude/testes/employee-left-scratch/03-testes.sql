-- The owner's ten checks, on the scratch database (after 01, the migration, 02).
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false); $$;
create or replace function pg_temp.check(what text, ok boolean) returns text language sql as $$ select case when ok then 'PASS ' else 'FAIL ' end || what $$;

\echo '--- 1. an active employee works normally'
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
select pg_temp.check('1 Bea passes the API hook', (select true from (select public.reject_disabled_logins()) x));
select pg_temp.check('1 Bea is active', public.login_is_active('b0000000-0000-0000-0000-00000000000b'));

\echo '--- Sam (supervisor, not admin) marks Ana as left'
select pg_temp.as_user('5a000000-0000-0000-0000-000000000005');
update public.employees set active = false, left_on = '2026-12-22' where id = 'e000000a-0000-0000-0000-000000000000';

\echo '--- 2. Ana cannot sign in (banned) and 3. her sessions and refresh tokens are gone'
select pg_temp.check('2 banned until infinity', (select banned_until = 'infinity' from auth.users where id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('2 profile switched off despite Sam not being admin', (select active = false from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('3 no sessions left', not exists (select 1 from auth.sessions where user_id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('3 no refresh tokens left', not exists (select 1 from auth.refresh_tokens where user_id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('3 Bea''s session untouched', exists (select 1 from auth.sessions where user_id = 'b0000000-0000-0000-0000-00000000000b'));
select pg_temp.check('3 the record says 2 sessions ended, by Sam', (select sessions_ended = 2 and revoked_by = '5a000000-0000-0000-0000-000000000005' and reason = 'employee_left' from public.login_revocations where user_id = 'a0000000-0000-0000-0000-00000000000a'));

\echo '--- 4. Ana''s still-valid access token is refused by the API (expect an ERROR line)'
select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
select public.reject_disabled_logins();

\echo '--- 5. Ana is not in chat lists, groups, presence or push'
select pg_temp.check('5 nobody may start a chat with Ana', not public.chat_may_start('b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('5 out of the group, membership row kept', (select left_at is not null from public.chat_group_members where user_id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('5 group says why', exists (select 1 from public.chat_group_events where target_user_id = 'a0000000-0000-0000-0000-00000000000a' and action = 'member_removed' and detail->>'reason' = 'left the company'));
select pg_temp.check('5 not online', not exists (select 1 from public.communication_connection_leases where user_id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('5 phone subscription removed', not exists (select 1 from public.push_subscriptions where user_id = 'a0000000-0000-0000-0000-00000000000a'));

\echo '--- 6. Bea cannot send Ana a new message (expect an ERROR line)'
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set role authenticated;
insert into public.direct_messages (sender_id, recipient_id, body) values ('b0000000-0000-0000-0000-00000000000b','a0000000-0000-0000-0000-00000000000a','hello?');
reset role;

\echo '--- 7. Ana cannot be put back in a group through the membership rule'
select pg_temp.check('7 Ana does not count as active for groups', not public.login_is_active('a0000000-0000-0000-0000-00000000000a'));

\echo '--- 8. history stays readable to Bea'
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set role authenticated;
select pg_temp.check('8 Bea still reads Ana''s old DM', exists (select 1 from public.direct_messages where body = 'Ana''s old DM'));
reset role;
select pg_temp.check('8 group message kept', exists (select 1 from public.chat_group_messages where body = 'Ana''s old group message'));

\echo '--- 9. attendance, overtime and payroll untouched'
select pg_temp.check('9 attendance, overtime, payroll, employee row all there',
  (select count(*) from public.attendance_days where employee_id = 'e000000a-0000-0000-0000-000000000000') = 1
  and (select count(*) from public.overtime_responses where employee_id = 'e000000a-0000-0000-0000-000000000000') = 1
  and (select amount from public.payroll_lines where employee_id = 'e000000a-0000-0000-0000-000000000000') = 812.40
  and exists (select 1 from public.employees where id = 'e000000a-0000-0000-0000-000000000000' and left_on = '2026-12-22'));

\echo '--- 10. repeated updates stay consistent'
select pg_temp.as_user('5a000000-0000-0000-0000-000000000005');
update public.employees set active = false where id = 'e000000a-0000-0000-0000-000000000000';
update public.employees set left_on = '2026-12-23' where id = 'e000000a-0000-0000-0000-000000000000';
select pg_temp.check('10 still one revocation, open', (select count(*) = 1 and bool_and(restored_at is null) from public.login_revocations where user_id = 'a0000000-0000-0000-0000-00000000000a'));
\echo '--- an admin may not switch Ana''s login back on while she has left (expect an ERROR line)'
select pg_temp.as_user('ad000000-0000-0000-0000-0000000000ad');
update public.profiles set active = true where id = 'a0000000-0000-0000-0000-00000000000a';
select pg_temp.check('10 profile still off', (select active = false from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'));
\echo '--- Ana does not switch herself back on'
select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
update public.profiles set active = true where id = 'a0000000-0000-0000-0000-00000000000a';
select pg_temp.check('10 self-reactivation ignored', (select active = false from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'));
\echo '--- back on the active list: access returns, the record is closed, not deleted'
select pg_temp.as_user('5a000000-0000-0000-0000-000000000005');
update public.employees set active = true, left_on = null where id = 'e000000a-0000-0000-0000-000000000000';
select pg_temp.check('10 unbanned and profile on', (select banned_until is null from auth.users where id = 'a0000000-0000-0000-0000-00000000000a') and (select active from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'));
select pg_temp.check('10 revocation closed and kept', (select count(*) = 1 and bool_and(restored_at is not null) from public.login_revocations where user_id = 'a0000000-0000-0000-0000-00000000000a'));
update public.employees set active = true where id = 'e000000a-0000-0000-0000-000000000000';
update public.employees set active = false where id = 'e000000a-0000-0000-0000-000000000000';
update public.employees set active = true where id = 'e000000a-0000-0000-0000-000000000000';
select pg_temp.check('10 left, back, left, back: two records, none open', (select count(*) = 2 and bool_and(restored_at is not null) from public.login_revocations where user_id = 'a0000000-0000-0000-0000-00000000000a'));

\echo '--- an account never approved stays unapproved after leave + return'
update public.employees set active = false where id = 'e0000099-0000-0000-0000-000000000000';
update public.employees set active = true where id = 'e0000099-0000-0000-0000-000000000000';
select pg_temp.check('Pip still waiting for approval', (select active = false from public.profiles where id = '99000000-0000-0000-0000-000000000099'));

\echo '--- the Users screen deactivate now revokes on the server too, and reactivates'
select pg_temp.as_user('ad000000-0000-0000-0000-0000000000ad');
update public.profiles set active = false where id = 'b0000000-0000-0000-0000-00000000000b';
select pg_temp.check('Bea deactivated: banned, sessions gone, reason deactivated', (select banned_until = 'infinity' from auth.users where id = 'b0000000-0000-0000-0000-00000000000b') and not exists (select 1 from auth.sessions where user_id = 'b0000000-0000-0000-0000-00000000000b') and exists (select 1 from public.login_revocations where user_id = 'b0000000-0000-0000-0000-00000000000b' and reason = 'deactivated' and restored_at is null));
update public.profiles set active = true where id = 'b0000000-0000-0000-0000-00000000000b';
select pg_temp.check('Bea reactivated by the admin', (select banned_until is null from auth.users where id = 'b0000000-0000-0000-0000-00000000000b') and public.login_is_active('b0000000-0000-0000-0000-00000000000b'));

\echo '--- the API hook is installed on the authenticator role'
select pg_temp.check('pre-request set', exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and 'pgrst.db_pre_request=public.reject_disabled_logins' = any (s.setconfig)));
\echo '--- an employee cannot read the revocation record'
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set role authenticated;
select pg_temp.check('employee sees no revocations', (select count(*) = 0 from public.login_revocations));
reset role;
