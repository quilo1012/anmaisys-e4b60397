-- BLOCO 199 on the scratch database, after 02-cenario.sql.
\echo '--- no list yet: both the manager (Rita) and the admin review, as before'
select public.can_review_breaks('00000000-0000-0000-0000-000000000001') rita, public.can_review_breaks('00000000-0000-0000-0000-000000000002') admin;
\echo '--- the list is Rita only'
update public.punch_settings set break_reviewers = array['00000000-0000-0000-0000-000000000001'::uuid];
select public.can_review_breaks('00000000-0000-0000-0000-000000000001') rita, public.can_review_breaks('00000000-0000-0000-0000-000000000002') admin;
\echo '--- the admin can no longer decide'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false) is not null;
select public.break_occurrence_decide_many(array(select id from public.break_compliance_occurrences where status = 'open' limit 1), 'rejected', 'Admin outside the list');
\echo '--- the next alert goes to Rita alone'
select set_config('request.jwt.claim.sub', '', false) is not null;
update public.break_compliance_occurrences set notified_at = null where status = 'open';
delete from public.notifications;
select public.break_compliance_alert() as alerts_sent;
select user_id from public.notifications;
\echo '--- the change is in the audit'
select count(*) as settings_changes from public.break_compliance_audit where action = 'settings_changed';
\echo '--- candidates: managers only'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false) is not null;
select * from public.break_reviewer_candidates();
