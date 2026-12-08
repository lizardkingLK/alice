-- Seats for project members who do not have a users row yet.
-- Pending users (row exists, membership_status = pending) stay on project_members.
-- This table is claimed when registration confirms the email.

CREATE TYPE "ProjectMemberInvitationStatus" AS ENUM ('pending', 'accepted', 'revoked');

CREATE TABLE "project_member_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "status" "ProjectMemberInvitationStatus" NOT NULL DEFAULT 'pending',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_member_invitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_member_invitations_project_id_email_key"
  ON "project_member_invitations"("project_id", "email");

CREATE INDEX "project_member_invitations_email_status_idx"
  ON "project_member_invitations"("email", "status");

ALTER TABLE "project_member_invitations"
  ADD CONSTRAINT "project_member_invitations_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "project_member_invitations"
  ADD CONSTRAINT "project_member_invitations_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_member_invitations"
  ADD CONSTRAINT "project_member_invitations_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE public.project_member_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "project_member_invitations_select_accessible"
  ON public.project_member_invitations;
CREATE POLICY "project_member_invitations_select_accessible"
  ON public.project_member_invitations
  FOR SELECT TO authenticated
  USING (public.can_access_project(project_id));

-- Attach pending invitations once Auth has confirmed the email.
CREATE OR REPLACE FUNCTION public.claim_project_member_invitations(
  p_user_id uuid,
  p_email text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_count integer := 0;
BEGIN
  IF p_user_id IS NULL OR v_email = '' THEN
    RETURN 0;
  END IF;

  INSERT INTO public.project_members (
    project_id,
    user_id,
    status,
    created_by,
    created_at,
    updated_by,
    updated_at
  )
  SELECT
    i.project_id,
    p_user_id,
    'active'::"RecordStatus",
    i.created_by,
    CURRENT_TIMESTAMP,
    p_user_id,
    CURRENT_TIMESTAMP
  FROM public.project_member_invitations i
  WHERE i.email = v_email
    AND i.status = 'pending'::"ProjectMemberInvitationStatus"
    AND NOT EXISTS (
      SELECT 1
      FROM public.project_members pm
      WHERE pm.project_id = i.project_id
        AND pm.user_id = p_user_id
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.project_member_invitations
  SET
    status = 'accepted'::"ProjectMemberInvitationStatus",
    updated_by = p_user_id,
    updated_at = CURRENT_TIMESTAMP
  WHERE email = v_email
    AND status = 'pending'::"ProjectMemberInvitationStatus";

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_project_member_invitations(uuid, text) FROM PUBLIC;

-- Include membership_status so the members tab can show invited pending users.
CREATE OR REPLACE FUNCTION public.get_project_workspace_bundle(
  p_project_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_project_id IS NULL THEN NULL
    WHEN NOT EXISTS (
      SELECT 1 FROM public.projects pr WHERE pr.id = p_project_id
    ) THEN NULL
    ELSE
      jsonb_build_object(
        'project',
        (
          SELECT jsonb_build_object(
            'id', p.id,
            'key', p.key,
            'name', p.name,
            'description', p.description,
            'status', p.status,
            'owner_id', p.owner_id,
            'start_date', p.start_date,
            'end_date', p.end_date,
            'jira_connection_id', p.pm_connection_id,
            'jira_project_key', p.pm_external ->> 'project_key',
            'github_repo', p.vc_external ->> 'repo',
            'logo_url', p.logo_url,
            'cover_picture', p.cover_picture,
            'attributes_config', p.attributes_config,
            'workflow_config', p.workflow_config,
            'created_by', p.created_by,
            'created_at', p.created_at,
            'updated_by', p.updated_by,
            'updated_at', p.updated_at,
            'deleted_at', p.deleted_at,
            'has_github_token', (p.vc_connection_id IS NOT NULL),
            'owner',
            CASE
              WHEN u.id IS NULL THEN NULL
              ELSE jsonb_build_object(
                'id', u.id,
                'name', u.name,
                'email', u.email,
                'profile_picture', u.profile_picture
              )
            END
          )
          FROM public.projects p
          LEFT JOIN public.users u ON u.id = p.owner_id
          WHERE p.id = p_project_id
        ),
        'members',
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'project_id', pm.project_id,
                'user_id', pm.user_id,
                'status', pm.status,
                'created_at', pm.created_at,
                'user',
                CASE
                  WHEN mu.id IS NULL THEN NULL
                  ELSE jsonb_build_object(
                    'id', mu.id,
                    'name', mu.name,
                    'email', mu.email,
                    'role', mu.role,
                    'profile_picture', mu.profile_picture,
                    'membership_status', mu.membership_status
                  )
                END
              )
              ORDER BY mu.name NULLS LAST
            )
            FROM public.project_members pm
            LEFT JOIN public.users mu ON mu.id = pm.user_id
            WHERE pm.project_id = p_project_id
              AND pm.status = 'active'
          ),
          '[]'::jsonb
        ),
        'work_item_total',
        (
          SELECT count(*)::int
          FROM public.work_items wi
          WHERE wi.project_id = p_project_id
            AND wi.record_status = 'active'
        ),
        'team_total',
        (
          SELECT count(*)::int
          FROM public.teams t
          WHERE t.project_id = p_project_id
            AND t.status <> 'deleted'
        ),
        'sprint_total',
        (
          SELECT count(*)::int
          FROM public.sprints s
          WHERE s.project_id = p_project_id
            AND s.status IN ('planned', 'active', 'closed')
        )
      )
  END;
$$;
-- Restore Supabase Data API access after Prisma DDL.
-- Prisma runs as postgres; PostgREST uses anon, authenticated, and service_role.
-- Without these grants, seed (service_role) and client queries fail with
-- "permission denied for schema public".

GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;

GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, service_role;
GRANT EXECUTE ON ALL ROUTINES IN SCHEMA public TO anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON ROUTINES TO anon, authenticated;

-- Hybrid RLS P0: re-lock secrets / admission tables after the blanket GRANTs above.
-- See docs/guides/RLS_HYBRID_ROLLOUT.md. Idempotent for migrate:deploy / create:migrate.
REVOKE ALL ON TABLE public.integrations FROM anon, authenticated;
REVOKE ALL ON TABLE public.project_management_connections FROM anon, authenticated;
REVOKE ALL ON TABLE public.version_control_connections FROM anon, authenticated;
REVOKE ALL ON TABLE public.figma_oauth_credentials FROM anon, authenticated;
REVOKE ALL ON TABLE public.figma_connections FROM anon, authenticated;
REVOKE ALL ON TABLE public.figma_oauth_attempts FROM anon, authenticated;
REVOKE ALL ON TABLE public.figma_oauth_operations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.figma_oauth_operations_journal_sequence_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.figma_oauth_operations_journal_sequence_seq TO postgres, service_role;
REVOKE ALL ON TABLE public.version_control_branches FROM anon, authenticated;
REVOKE ALL ON TABLE public.version_control_commits FROM anon, authenticated;
REVOKE ALL ON TABLE public.job_runs FROM anon, authenticated;
REVOKE ALL ON TABLE public.chat_attachments FROM anon, authenticated;
-- Chat agent catalogs: authenticated may SELECT (RLS); writes via service_role / API.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.chat_tools FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.chat_skills FROM anon, authenticated;
REVOKE ALL ON TABLE public.access_allowlist FROM anon, authenticated;
REVOKE ALL ON TABLE public.access_requests FROM anon, authenticated;
REVOKE ALL ON TABLE public.work_item_links FROM anon, authenticated;
REVOKE ALL ON TABLE public.work_item_chart_rollups FROM anon, authenticated;
REVOKE ALL ON TABLE public.work_item_chart_hierarchy_rollups FROM anon, authenticated;
REVOKE ALL ON TABLE public.sprint_burndown_rollups FROM anon, authenticated;
REVOKE ALL ON TABLE public.sprint_contribution_rollups FROM anon, authenticated;
REVOKE ALL ON TABLE public.email_outbox FROM anon, authenticated;
REVOKE ALL ON TABLE public.notification_email_events FROM PUBLIC, anon, authenticated, service_role, postgres;
GRANT SELECT, INSERT ON TABLE public.notification_email_events TO postgres;
REVOKE ALL ON TABLE public.weekly_project_reports FROM anon, authenticated;
REVOKE ALL ON TABLE public._prisma_migrations FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.users FROM anon, authenticated;

-- Pending external project seats: members may read (RLS); writes stay service-role.
-- Guarded so this file can append to migrations created before the table exists.
DO $$
BEGIN
  IF to_regclass('public.project_member_invitations') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE ON TABLE public.project_member_invitations FROM anon, authenticated;
  END IF;
  IF to_regprocedure('public.claim_project_member_invitations(uuid, text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.claim_project_member_invitations(uuid, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.claim_project_member_invitations(uuid, text) TO postgres, service_role;
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.get_project_workspace_bundle(uuid)
  TO postgres, anon, authenticated, service_role;
