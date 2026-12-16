-- Synced GitHub Issues for project-bound repos (two-way sync; Phase 2+).
-- Prisma-only: lock out PostgREST roles (same hybrid pattern as branches/commits).

-- CreateTable
CREATE TABLE "version_control_issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "work_item_id" UUID,
    "vendor" "VersionControlVendor" NOT NULL DEFAULT 'github',
    "repo_owner" TEXT NOT NULL,
    "repo_name" TEXT NOT NULL,
    "issue_number" INTEGER NOT NULL,
    "external_id" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "state" TEXT NOT NULL,
    "state_reason" TEXT,
    "labels" JSONB NOT NULL DEFAULT '[]',
    "assignees" JSONB NOT NULL DEFAULT '[]',
    "author_login" TEXT,
    "html_url" TEXT NOT NULL,
    "github_created_at" TIMESTAMPTZ(6),
    "github_updated_at" TIMESTAMPTZ(6),
    "last_synced_at" TIMESTAMPTZ(6) NOT NULL,
    "sync_status" TEXT NOT NULL DEFAULT 'synced',
    "sync_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "version_control_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "version_control_issues_project_id_vendor_repo_owner_repo_name_issue_number_key" ON "version_control_issues"("project_id", "vendor", "repo_owner", "repo_name", "issue_number");

-- CreateIndex
CREATE INDEX "version_control_issues_project_id_state_idx" ON "version_control_issues"("project_id", "state");

-- CreateIndex
CREATE INDEX "version_control_issues_project_id_github_updated_at_idx" ON "version_control_issues"("project_id", "github_updated_at");

-- CreateIndex
CREATE INDEX "version_control_issues_work_item_id_idx" ON "version_control_issues"("work_item_id");

-- AddForeignKey
ALTER TABLE "version_control_issues" ADD CONSTRAINT "version_control_issues_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_control_issues" ADD CONSTRAINT "version_control_issues_work_item_id_fkey" FOREIGN KEY ("work_item_id") REFERENCES "work_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma-only (worker / API): lock out PostgREST roles.
ALTER TABLE "version_control_issues" ENABLE ROW LEVEL SECURITY;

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
REVOKE ALL ON TABLE public.version_control_issues FROM anon, authenticated;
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
GRANT SELECT, INSERT, DELETE ON TABLE public.notification_email_events TO postgres;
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
