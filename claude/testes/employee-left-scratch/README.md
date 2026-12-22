# Employee Left loses access (BLOCO 200) on a scratch Postgres 16

```
psql -c "create database leftscratch"
psql -d leftscratch -f 01-stubs.sql        # production's shapes: auth.users/sessions/refresh_tokens, profiles + its two guards, chat, presence, push
psql -d leftscratch -f ../../../supabase/migrations/20261222130000_employee_left_revokes_access.sql
psql -d leftscratch -f 02-cenario.sql      # Ana (leaves), Bea, Sam (supervisor, not admin), Ada (admin), Pip (never approved)
psql -d leftscratch -t -f 03-testes.sql    # every line PASS; the three ERROR lines are the refusals the test asks for
```

Run 22/12/2026: all PASS — the owner's ten checks plus: a non-admin supervisor's "Mark as
left" switches the login off, an admin cannot switch it back on while the person has
left, the person cannot switch it on themselves, left/back/left/back leaves two closed
records, an account never approved stays unapproved, the Users screen's deactivate now
bans and ends sessions too, the API hook is on `authenticator`, and an employee cannot
read the revocation record. `APLICAR-200b` (people who had already left) revokes once and
is a no-op the second time; `VERIFY-200` then lists nobody.
