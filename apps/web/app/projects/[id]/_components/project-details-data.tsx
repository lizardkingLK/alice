import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { ProjectDetailsWorkspace } from '@/app/projects/_components/project-details/project-details-workspace';
import { ProjectWorkspaceAccessDenied } from '@/app/projects/_components/project-details/project-workspace-access-denied';
import {
  PROJECT_DETAILS_SIDEBAR_COOKIE_NAME,
  parseProjectDetailsSidebarOpenCookie,
} from '@/app/projects/_helpers/project-details-sidebar-storage';
import {
  WORKFLOW_DESIGNER_SETTINGS_COOKIE_NAME,
  parseWorkflowDesignerSettingsOpenCookie,
} from '@/app/projects/_helpers/workflow-designer-settings-storage';
import {
  PROJECT_FIELDS_EDITOR_COOKIE_NAME,
  parseProjectFieldsEditorOpenCookie,
} from '@/app/projects/_helpers/project-fields-editor-storage';
import type { Project } from '@/app/projects/_services/projects.reads.server';
import { getProjectWorkspace } from '@/app/projects/_services/projects.reads.workspace.server';
import { readWorkItemTableColumnVisibilityBootstrap } from '@/app/work-items/_helpers/work-item-table-columns-cookie.server';
import type { ProjectDetailsTab, RawSearchParams } from '@/lib/search-params';

type ProjectDetailsDataProps = {
  readonly projectId: string;
  /** Shell-loaded project — avoids a second getProjectDetails inside the workspace. */
  readonly project: Project;
  readonly searchParams: Promise<RawSearchParams>;
  /** Path-selected Project Details tab (`/projects/{KEY}/details/{tab}`). */
  readonly initialTab?: ProjectDetailsTab;
  /** True when `details/layout.tsx` already renders the persistent sidebar. */
  readonly hideSidebar?: boolean;
};

async function readProjectPanelDefaults(): Promise<{
  readonly sidebarOpen: boolean;
  readonly workflowSettingsOpen: boolean;
  readonly fieldsEditorOpen: boolean;
}> {
  const store = await cookies();
  return {
    sidebarOpen: parseProjectDetailsSidebarOpenCookie(
      store.get(PROJECT_DETAILS_SIDEBAR_COOKIE_NAME)?.value
    ),
    workflowSettingsOpen: parseWorkflowDesignerSettingsOpenCookie(
      store.get(WORKFLOW_DESIGNER_SETTINGS_COOKIE_NAME)?.value
    ),
    fieldsEditorOpen: parseProjectFieldsEditorOpenCookie(
      store.get(PROJECT_FIELDS_EDITOR_COOKIE_NAME)?.value
    ),
  };
}

export async function ProjectDetailsData({
  projectId,
  project,
  searchParams,
  initialTab,
  hideSidebar = false,
}: Readonly<ProjectDetailsDataProps>) {
  const resolvedSearchParams = await searchParams;
  const workspaceSearchParams: RawSearchParams = initialTab
    ? { ...resolvedSearchParams, tab: initialTab }
    : resolvedSearchParams;
  const [workspace, columnVisibilityBootstrap, panelDefaults] =
    await Promise.all([
      getProjectWorkspace(projectId, workspaceSearchParams, { project }),
      readWorkItemTableColumnVisibilityBootstrap(),
      readProjectPanelDefaults(),
    ]);
  const {
    sidebarOpen: initialSidebarOpen,
    workflowSettingsOpen: initialWorkflowSettingsOpen,
    fieldsEditorOpen: initialFieldsEditorOpen,
  } = panelDefaults;

  if (!workspace) {
    notFound();
  }

  if (workspace.access === 'denied') {
    return (
      <div className="w-full p-6 py-8">
        <ProjectWorkspaceAccessDenied
          projectName={workspace.project.name}
          projectKey={workspace.project.key}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <ProjectDetailsWorkspace
        project={workspace.project}
        members={workspace.members}
        memberInvitations={workspace.memberInvitations}
        allUsers={workspace.allUsers}
        userLimit={workspace.userLimit}
        currentUserId={workspace.currentUserId}
        currentUserRole={workspace.currentUserRole}
        workItems={workspace.workItems}
        teams={workspace.teams}
        sprints={workspace.sprints}
        boardRuleTeams={workspace.boardRuleTeams}
        initialColumnVisibility={columnVisibilityBootstrap.visibility}
        columnVisibilityHasCookie={columnVisibilityBootstrap.hasCookie}
        initialSidebarOpen={initialSidebarOpen}
        initialWorkflowSettingsOpen={initialWorkflowSettingsOpen}
        initialFieldsEditorOpen={initialFieldsEditorOpen}
        initialTab={initialTab}
        hideSidebar={hideSidebar}
      />
    </div>
  );
}
