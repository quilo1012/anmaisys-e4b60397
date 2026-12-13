-- Reverses migration_rag_weekly_no_client_delete.sql (run before rollback_rag_sync_v28.sql).
drop policy if exists rag_weekly_no_client_delete_integrated on public.rag_weekly_entries;
