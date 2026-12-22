# Break compliance on a scratch Postgres

Runs BLOCO 190, 191, 193, 196 and 197 against a throwaway Postgres with the few PMSYSTEM
tables they read stubbed (`01-stubs.sql`). Never against AN Maintenance.

```sh
initdb -D /tmp/pg/data -A trust && pg_ctl -D /tmp/pg/data -o '-p 5499 -k /tmp/pg' start
P="psql -h /tmp/pg -p 5499 -U postgres -v ON_ERROR_STOP=1"
$P -c "create database scratch"
$P -d scratch -f 01-stubs.sql
for m in 20261220210000_break_compliance 20261220220000_break_tracker_outside_shift \
         20261220233000_break_review_hardening 20261222090000_break_not_on_board \
         20261222093000_break_compliance_automatic 20261222100000_break_compliance_run_log \
         20261222103000_break_reviewers; do
  $P -d scratch -f ../../../supabase/migrations/$m.sql
done
$P -d scratch -f 02-cenario.sql            # find, settle the minor ones, alert once
psql -h /tmp/pg -p 5499 -U postgres -d scratch -f 03-decisao-em-lote.sql   # expects 4 refusals
```

Expected (22/12/2026, Postgres 16):

| Person | Break (yesterday, shift 06–18) | Outcome |
|---|---|---|
| Ana | 17:52–17:58 | approved automatically: near the end |
| Bruno | 17:30–18:03 | approved automatically: 3 min past, within the 5 min grace |
| Eva | 18:03 | approved automatically: +3 min, within the grace |
| Carla | 18:27 | open, alerted (+27 min) |
| Diego | 95 min in one break | open, alerted (15 min over the limit) |
| Fabio | +30, +30, then +3 | open, alerted: a recurring pattern is never settled automatically |
| Rita | her own +40 | open, alerted; she cannot decide it herself |
| Gil | 12:00–12:20, not on the board that day | open, alerted: `not_on_board` (BLOCO 196) is never settled automatically |

One alert per supervisor (2), none on the second run. In the bulk decision Rita decides
Carla and Diego and her own break is skipped with the reason; a short justification, an
employee login and a logged-in call to the server loop are refused; the audit refuses a
delete.

`04-uma-verificacao-de-cada-vez.sql` (BLOCO 198): a run leaves a row; a run while another
holds the lock is recorded as skipped; with the scan broken on purpose, the error is
written down with its step and the automatic review and the alert still run.

`05-so-os-supervisores-escolhidos.sql` (BLOCO 199): with no list both the manager and the
admin review; with the list set to Rita, the admin is refused, the alert goes to Rita
alone, the change is audited, and an employee login cannot list the candidates.
