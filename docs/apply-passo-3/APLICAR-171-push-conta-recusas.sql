-- APLICAR 171 — contador de recusas do push por telemóvel.
--
-- PT: JÁ APLICADO em produção (AN Maintenance, apblxaaktftinstoidvp) a 15/12/2026 pelo MCP.
-- Não precisa de ser colado. Se for, não faz mal: é o BLOCO 171 do APPLY-ALL-IN-ORDER.sql,
-- byte a byte, e o IF NOT EXISTS torna-o inofensivo.
--
-- send-push counts the refusals a push service gives one subscription (HTTP 400, e.g.
-- Apple's BadDeviceToken) and removes the row after three in a row; a success resets it.
-- Before this, only 404/410 removed a row, so one iPhone refused with 400 failed every
-- send, ten logged errors a day (15/12/2026).
--
-- Applied to production (AN Maintenance, apblxaaktftinstoidvp) on 15/12/2026 through MCP
-- as `push_subscriptions_failure_count`; this file is that change, so a fresh database
-- gets it too. IF NOT EXISTS makes it a no-op there.
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS failure_count integer NOT NULL DEFAULT 0;
