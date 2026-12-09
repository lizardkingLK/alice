-- GI-685 (Phase 6) - PREPARED FOR MANUAL REVIEW; NOT APPLIED.
-- Adds work_item_number and the current project key (project_key) to the
-- backlog bundle work-item projection so the web read path can derive
-- work_item_key via formatWorkItemKey. Signature, grants and all other
-- projections are unchanged. last_work_item_number is intentionally excluded.

CREATE OR REPLACE FUNCTION public.get_backlog_workspace_bundle(
  p_project_ids uuid[]
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_project_ids IS NULL OR cardinality(p_project_ids) = 0 THEN
      jsonb_build_object(
        'work_items', '[]'::jsonb,
        'sprints', '[]'::jsonb,
        'team_capacities', '[]'::jsonb
      )
    ELSE
      jsonb_build_object(
        'work_items',
        COALESCE(
          (
            SELECT jsonb_agg(row_to_json(wi)::jsonb ORDER BY wi.created_at DESC)
            FROM (
              SELECT
                w.id,
                w.project_id,
                w.sprint_id,
                w.parent_id,
                w.work_item_number,
                w.title,
                w.type,
                w.priority,
                w.labels,
                w.assignee_id,
                w.reporter_id,
                w.due_date,
                w.story_points,
                w.status,
                w.state,
                w.board_column_id,
                w.record_status,
                w.done_at,
                w.created_by,
                w.created_at,
                w.updated_by,
                w.updated_at,
                (w.pm_external ->> 'issue_key') AS jira_issue_key,
                p.key AS project_key
              FROM public.work_items w
              LEFT JOIN public.projects p ON p.id = w.project_id
              WHERE w.record_status = 'active'
                AND w.project_id = ANY (p_project_ids)
            ) AS wi
          ),
          '[]'::jsonb
        ),
        'sprints',
        COALESCE(
          (
            SELECT jsonb_agg(sprint_src.sprint_row ORDER BY sprint_src.start_date DESC)
            FROM (
              SELECT
                jsonb_build_object(
                  'id', s.id,
                  'project_id', s.project_id,
                  'name', s.name,
                  'goal', s.goal,
                  'start_date', s.start_date,
                  'end_date', s.end_date,
                  'status', s.status,
                  'summary_report', s.summary_report,
                  'created_by', s.created_by,
                  'created_at', s.created_at,
                  'updated_by', s.updated_by,
                  'updated_at', s.updated_at,
                  'project',
                  CASE
                    WHEN p.id IS NULL THEN NULL
                    ELSE jsonb_build_object(
                      'id', p.id,
                      'key', p.key,
                      'name', p.name,
                      'status', p.status
                    )
                  END
                ) AS sprint_row,
                s.start_date
              FROM public.sprints s
              LEFT JOIN public.projects p ON p.id = s.project_id
              WHERE s.project_id = ANY (p_project_ids)
                AND s.status IN ('planned', 'active', 'closed')
            ) AS sprint_src
          ),
          '[]'::jsonb
        ),
        'team_capacities',
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'projectId', t.project_id,
                'userId', tm.user_id,
                'capacity', tm.capacity,
                'allocation', tm.allocation
              )
            )
            FROM public.teams t
            INNER JOIN public.team_members tm ON tm.team_id = t.id
            WHERE t.status = 'active'
              AND tm.status = 'active'
              AND t.project_id = ANY (p_project_ids)
          ),
          '[]'::jsonb
        )
      )
  END;
$$;

REVOKE ALL ON FUNCTION public.get_backlog_workspace_bundle(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_backlog_workspace_bundle(uuid[])
  TO postgres, anon, authenticated, service_role;
