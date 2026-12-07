# Payslip review SQL tests

`payslip_review_bootstrap.sql` is a minimal isolated PostgreSQL fixture, not a migration and never for production. It stubs the established auth/permission helpers while testing the actual migrated publication function, grants and RLS.

In an empty disposable database, run these files in order with `psql -v ON_ERROR_STOP=1`:

1. `supabase/tests/fixtures/payslip_review_bootstrap.sql`
2. `supabase/migrations/20261207203000_payslip_review_notices.sql`
3. `supabase/tests/payslip_review_notices_test.sql`

The test transaction rolls back all notices. Phone delivery still needs verification against the existing production notification-push service with an authorized real session; these fixtures do not claim to test it.