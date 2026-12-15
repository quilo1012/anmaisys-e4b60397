-- AN Maintenance only. Read-only verification after APLICAR-168.
-- Confirm behaviour, not just the existence of a function with the same signature.
SELECT public.scorecard_quality_gate_counts('Maintenance', ARRAY['Foreign Body']) AS maintenance_must_be_false,
       public.scorecard_quality_gate_counts('Production', ARRAY['Foreign Body']) AS production_must_be_true,
       public.scorecard_quality_gate_counts(NULL, ARRAY['Foreign Body']) AS undefined_must_be_true,
       public.scorecard_quality_gate_counts(NULL, ARRAY['Foreign Body','Maintenance']) AS derived_maintenance_must_be_false,
       public.scorecard_quality_gate_counts('Production', ARRAY['Foreign Body','Maintenance']) AS production_override_must_be_true;

SELECT a.action_no, a.recorded_at, a.leader_name, a.line, a.labels, a.root_cause_area,
       public.scorecard_quality_gate_counts(a.root_cause_area, a.labels) AS root_cause_allows_quality_gate,
       a.validation_status
FROM public.quality_actions a
WHERE a.recorded_at >= '2026-11-01' AND a.recorded_at < '2026-12-01'
  AND (lower(btrim(a.leader_name)) = 'nilton' OR a.action_no = 'AC-7219')
ORDER BY a.recorded_at, a.id;

SELECT leader_name, line_name, week_ending, score_final, cap_applied, cap_reason, overall_rag, rag_driver
FROM public.v_leader_weekly_scorecard
WHERE lower(btrim(leader_name)) = 'nilton'
  AND week_ending BETWEEN '2026-11-01' AND '2026-12-06'
ORDER BY week_ending, line_name;

SELECT pg_get_viewdef('public.v_leader_weekly_scorecard'::regclass, true)
       LIKE '%scorecard_quality_gate_counts(a.root_cause_area, a.labels)%' AS weekly_rule_installed;