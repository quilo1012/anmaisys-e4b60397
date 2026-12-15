-- BLOCO 169
-- Apply only to AN Maintenance; supersedes APLICAR-168, which is not required first.
BEGIN;
CREATE OR REPLACE FUNCTION public.scorecard_quality_gate_counts(_root_cause text, _labels text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $gate$ SELECT true; $gate$;
REVOKE ALL ON FUNCTION public.scorecard_quality_gate_counts(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_quality_gate_counts(text, text[]) TO authenticated, service_role;
COMMENT ON FUNCTION public.scorecard_quality_gate_counts(text, text[]) IS
  'Compatibility helper: attribution never waives quality gates. Foreign Body is excluded per label in the weekly view, not per action, so a separate Fail CCP still gates.';
DO $patch$
DECLARE
  definition text;
  anchor text := 'o.kind = ''label''::text';
BEGIN
  definition := pg_get_viewdef('public.v_leader_weekly_scorecard'::regclass, true);
  IF position('lower(btrim(o.value)) <> ''foreign body''' in definition) = 0 THEN
    IF array_length(string_to_array(definition, anchor), 1) <> 2 THEN
      RAISE EXCEPTION 'Expected exactly one quality gate label anchor in v_leader_weekly_scorecard';
    END IF;
    definition := replace(definition, anchor,
      anchor || ' AND lower(btrim(o.value)) <> ''foreign body''');
    EXECUTE 'CREATE OR REPLACE VIEW public.v_leader_weekly_scorecard WITH (security_invoker = true) AS ' || definition;
  END IF;
END;
$patch$;
COMMENT ON VIEW public.v_leader_weekly_scorecard IS
  'Foreign Body remains a BRC record but never caps a leader. Fail CCP, Wrong weight volume check and other configured quality gates retain occurrence-based ceilings regardless of fault. Safety gates and points attribution are unchanged. Rollups and rankings read this source.';
NOTIFY pgrst, 'reload schema';
COMMIT;
