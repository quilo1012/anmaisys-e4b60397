-- AN Maintenance only. Read-only checks after APLICAR-169.
SELECT pg_get_viewdef('public.v_leader_weekly_scorecard'::regclass, true)
       LIKE '%lower(btrim(o.value)) <> ''foreign body''%' AS foreign_body_excluded_from_gate;
SELECT public.scorecard_quality_gate_counts('Maintenance', ARRAY['Fail CCP']) AS ccp_attribution_does_not_waive_gate,
       public.scorecard_quality_gate_counts('Maintenance', ARRAY['Wrong weight volume check']) AS weight_attribution_does_not_waive_gate;

SELECT action_no, recorded_at, leader_name, line, labels, root_cause_area, validation_status
FROM public.quality_actions
WHERE action_no = 'AC-7219';

SELECT leader_name, line_name, week_ending, score_final, cap_applied, cap_reason, overall_rag, rag_driver
FROM public.v_leader_weekly_scorecard
WHERE lower(btrim(leader_name)) = 'nilton'
  AND week_ending BETWEEN '2026-11-01' AND '2026-12-06'
ORDER BY week_ending, line_name;