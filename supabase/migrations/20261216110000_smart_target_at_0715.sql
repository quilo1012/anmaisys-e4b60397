-- Smart Target: the shift's target is made at 07:15 and 19:15, not 30 minutes before (BLOCO 172).
--
-- Decided 16/12/2026. At 05:30 and 17:30 iTouch's queue was often not yet the plan the
-- shift would run: the office corrects it in the first hour. smart-target-ahead now acts
-- only 75–115 minutes after a shift starts (`aheadShift`), so 07:15 with a last try at
-- 07:35, and 19:15 / 19:35, London. The midshift revision (BLOCO 170) is unchanged.
--
-- 07:15/07:35 London is 07:15/07:35 UTC in GMT and 06:15/06:35 UTC in BST, and the same
-- twelve hours later, so the job runs at :15 and :35 of 06, 07, 18 and 19 UTC. The runs
-- outside the window answer at once without reading iTouch.
--
-- cron.schedule with an existing name replaces that job, so a second paste is safe.
-- Needs smart-target-ahead deployed from main with --no-verify-jwt: the build before
-- this change would read nothing at these hours, and the old hours would no longer run.

select cron.schedule(
  'smart-target-ahead',
  '15,35 6,7,18,19 * * *',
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
