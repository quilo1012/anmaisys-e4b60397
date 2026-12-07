-- Run on an isolated database with fixtures/payslip_review_bootstrap.sql,
-- never on factory records. Exercises the real migrated function and RLS, not a mock.
begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.publish_payslip_reviews('10000000-0000-0000-0000-000000000001', array[
    '20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003']::uuid[]);
  if r <> '{"sent":1,"already_notified":0,"unavailable":2}'::jsonb then raise exception 'Wrong recipients: %', r; end if;
  r := public.publish_payslip_reviews('10000000-0000-0000-0000-000000000001', array['20000000-0000-0000-0000-000000000001']::uuid[]);
  if r <> '{"sent":0,"already_notified":1,"unavailable":0}'::jsonb then raise exception 'Duplicate notice: %', r; end if;
  begin
    perform public.publish_payslip_reviews('10000000-0000-0000-0000-000000000002', array['20000000-0000-0000-0000-000000000001']::uuid[]);
    raise exception 'Future period allowed';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notifications) <> 1 then raise exception 'Wrong notification count'; end if;
  if not exists (select 1 from public.notifications where user_id='00000000-0000-0000-0000-000000000002' and kind='payslip_review' and action_url='/dashboard/my-attendance?from=2020-10-01&to=2020-10-31&payslip=1') then raise exception 'Wrong private destination'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.payslip_review_notices) <> 1 then raise exception 'Recipient cannot read own notice'; end if;
  begin
    perform public.publish_payslip_reviews('10000000-0000-0000-0000-000000000001',array['20000000-0000-0000-0000-000000000001']::uuid[]);
    raise exception 'Employee may publish';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from public.payslip_review_notices) <> 0 then raise exception 'Another person sees notice'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform public.publish_payslip_reviews('10000000-0000-0000-0000-000000000001',array['20000000-0000-0000-0000-000000000001']::uuid[]);
    raise exception 'Anonymous may publish';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
