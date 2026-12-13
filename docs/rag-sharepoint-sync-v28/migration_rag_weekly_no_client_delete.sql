-- =============================================================================
-- RAG SharePoint sync - release v28: browser delete guard (apply AFTER
-- migration_rag_sync_v28.sql, which adds lines.rag_sharepoint_sync).
-- CONDITIONAL: include only after the frontend code review confirms no
-- legitimate browser feature deletes RAG rows of SharePoint-integrated lines.
-- Evidence so far: 6-13 Dec 2026 API logs show no client DELETE on this table
-- except the three legacy "Sync from SharePoint" deletes (11 Dec 10:25-10:27).
--
-- Scope, chosen so legitimate administration keeps working:
--  * Blocks browser (anon / authenticated) DELETE only for rows of active
--    SharePoint-integrated lines - exactly the rows the legacy delete-and-upsert
--    removed and the only rows the sync owns.
--  * Rows of every other line (Gel Packing, capsule machines, ...) can be
--    deleted from the browser exactly as before, by whoever could before.
--  * Server-side administration is unaffected: the admin tools clear-system
--    and clear-audit-logs check the admin role and then use the service role,
--    which bypasses row-level security; cron jobs and SQL functions likewise.
--  * INSERT / UPDATE / SELECT unchanged: manual editing keeps working.
-- A RESTRICTIVE policy is ANDed with the existing permissive policies.
-- Reverse with rollback_rag_weekly_no_client_delete.sql.
-- =============================================================================

create policy rag_weekly_no_client_delete_integrated
  on public.rag_weekly_entries
  as restrictive
  for delete
  to anon, authenticated
  -- rag_is_sharepoint_line is SECURITY DEFINER: the answer does not depend on
  -- whether the caller can read `lines` (a session that cannot must not slip past).
  using (not public.rag_is_sharepoint_line(line));
