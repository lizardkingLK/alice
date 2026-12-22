-- Issues list realtime: project members may SELECT version_control_issues
-- (RLS). Writes stay Prisma / API. REPLICA IDENTITY FULL so filtered DELETE
-- events include project_id. Publication is required for postgres_changes.

ALTER TABLE public.version_control_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.version_control_issues REPLICA IDENTITY FULL;

REVOKE ALL ON TABLE public.version_control_issues FROM anon;
GRANT SELECT ON TABLE public.version_control_issues TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.version_control_issues FROM authenticated;

DROP POLICY IF EXISTS "vc_issues_select_accessible" ON public.version_control_issues;
CREATE POLICY "vc_issues_select_accessible" ON public.version_control_issues
  FOR SELECT TO authenticated
  USING (public.can_access_project(project_id));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'version_control_issues'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.version_control_issues;
  END IF;
END $$;
