-- Apply only to AN Maintenance. Read-only score rules; no action data changes.
BEGIN;
-- BLOCO 168
-- 20261215111800_quality_gates_follow_root_cause.sql
-- Quality ceilings follow the current effective root cause, not the points charge.
-- Explicit causes override the Maintenance-label default. Blank/unknown causes gate.
-- This is a read-only rule: no quality action, frozen charge or safety rule is rewritten.
CREATE OR REPLACE FUNCTION public.scorecard_quality_gate_counts(_root_cause text, _labels text[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $gate$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.quality_options rc
    WHERE rc.kind = 'root_cause'
      AND rc.counts_against_leader = false
      AND lower(btrim(rc.value)) = lower(btrim(coalesce(
        nullif(btrim(_root_cause), ''),
        CASE WHEN EXISTS (SELECT 1 FROM unnest(_labels) label(value)
                          WHERE lower(btrim(label.value)) = 'maintenance')
             THEN 'Maintenance' END
      )))
  );
$gate$;
REVOKE ALL ON FUNCTION public.scorecard_quality_gate_counts(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_quality_gate_counts(text, text[]) TO authenticated, service_role;

-- Patch the installed view, preserving later additions (e.g. punctuality),
-- its column signature, dependents, access rules and all non-quality calculations.
-- Abort rather than guess if the known quality-action gate anchor is missing.
DO $patch$
DECLARE
  definition text;
  anchor text := 'WHERE a.validation_status IS DISTINCT FROM ''rejected''::text';
  label_anchor text := '(o.value = ANY (a.labels))';
BEGIN
  definition := pg_get_viewdef('public.v_leader_weekly_scorecard'::regclass, true);
  IF position('scorecard_quality_gate_counts(a.root_cause_area, a.labels)' in definition) = 0 THEN
    IF array_length(string_to_array(definition, anchor), 1) <> 2 THEN
      RAISE EXCEPTION 'Expected exactly one quality-action gate anchor in v_leader_weekly_scorecard';
    END IF;
    definition := replace(definition, anchor,
      anchor || ' AND (a.domain = ''safety'' OR public.scorecard_quality_gate_counts(a.root_cause_area, a.labels))');
    IF array_length(string_to_array(definition, label_anchor), 1) <> 2 THEN
      RAISE EXCEPTION 'Expected exactly one quality gate label match in v_leader_weekly_scorecard';
    END IF;
    definition := replace(definition, label_anchor,
      'EXISTS (SELECT 1 FROM unnest(a.labels) label(value) WHERE lower(btrim(label.value)) = lower(btrim(o.value)))');
    EXECUTE 'CREATE OR REPLACE VIEW public.v_leader_weekly_scorecard WITH (security_invoker = true) AS ' || definition;
  END IF;
END;
$patch$;
COMMENT ON VIEW public.v_leader_weekly_scorecard IS
  'Weekly leader scores: quality action gates follow effective root-cause attribution (undefined still gates); other-area events remain recorded without a leader ceiling. Safety and check-sheet gates are unchanged. Rollups and rankings read this single source.';
NOTIFY pgrst, 'reload schema';
COMMIT;
