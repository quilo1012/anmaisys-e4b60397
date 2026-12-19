-- BLOCO 179 — Login do quiosque: cria a função `kiosk`. Rodar SOZINHO, antes do 180.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 179
-- 20261219090000_a_kiosk_login.sql
-- ================================================================
-- A kiosk login (BLOCO 179): the break-kiosk tablets get a role of their own.
--
-- The tablets at the reception and on the production floor were signed in as an
-- operator or an admin, which can open the rest of the system from the same screen.
-- `kiosk` holds one action, `breaks.kiosk` — look a FOB up and punch for it — and the
-- app sends it to /kiosk/breaks and nowhere else.
--
-- ALONE, ON PURPOSE. Postgres refuses to use an enum value in the same transaction that
-- adds it ("unsafe use of new value"), and the SQL editor runs a paste as one
-- transaction. 20261219090100 uses the value and must be run after this one, in a
-- separate run.
--
-- Idempotent.

alter type public.app_role add value if not exists 'kiosk';

notify pgrst, 'reload schema';
