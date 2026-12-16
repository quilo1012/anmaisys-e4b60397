-- APLICAR 172 — o alvo do turno do Smart Target passa a ser feito às 07:15 e 19:15.
--
-- PT: Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), no dashboard
-- do Supabase, o ficheiro inteiro. É o BLOCO 172 do APPLY-ALL-IN-ORDER.sql. Colar duas
-- vezes não faz mal.
--
-- Porquê: às 05:30/17:30 a fila do iTouch ainda não estava corrigida pelo office.
-- O que muda: o cron smart-target-ahead passa de '30,50 4,5,16,17' para
-- '15,35 6,7,18,19' (UTC). A leitura do meio do turno (BLOCO 170) fica igual.
--
-- ATENÇÃO: só colar DEPOIS de publicar smart-target-ahead a partir do main. Com a função
-- antiga, estas horas não fazem nada e o turno fica sem alvo.
-- Depois: VERIFY-172-smart-target-as-0715.sql.

-- ================================================================
-- BLOCO 172
-- 20261216110000_smart_target_at_0715.sql
-- ================================================================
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
