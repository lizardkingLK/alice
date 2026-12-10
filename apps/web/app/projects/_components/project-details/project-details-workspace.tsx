'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useSoftInvalidateProject } from '@/lib/soft-invalidate/use-soft-invalidate-project';
import {
  ProjectDetailsSidebar,
  resolveVisibleProjectTab,
} from '@/app/projects/_components/project-details/project-details-sidebar';
import { ProjectTeamsPanel } from '@/app/projects/_components/project-details/project-teams-panel';
import { ProjectSummaryBanner } from '@/app/projects/_components/project-details/project-summary-banner';
import { ProjectDetailsTab } from '@/app/projects/_components/project-details/project-details-tab';
import { ProjectMembersTab } from '@/app/projects/_components/project-details/project-members-tab';
import type { UserLimitStatus } from '@repo/types';
import { ProjectIntegrationsTab } from '@/app/projects/_components/project-details/project-integrations-tab';
import { ProjectFieldsWorkspace } from '@/app/projects/_components/project-details/project-fields-workspace';
import { ProjectSettingsTab } from '@/app/projects/_components/project-details/project-settings-tab';
import type {
  Project,
  ProjectMemberWithUser,
} from '@/app/projects/_services/projects.mutations.client';
import type { Team } from '@/app/manager/_services/teams.mutations.client';
import type { User } from '@/app/users/_services/users.mutations.client';
import type { ProjectMemberInvitation } from '@/app/projects/_types/projects.types';
import WorkItemsWorkspace from '@/app/work-items/_components/work-items-workspace';
import type {
  DbWorkItem,
  WorkItemAncestor,
} from '@/app/work-items/_services/work-items.reads.server';
import { SprintsWorkspace } from '@/app/sprints/_components/sprints-workspace';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import {
  countProjectFields,
  countProjectIntegrations,
} from '@/app/projects/_helpers/project-summary-counts';
import {
  parseProjectDetailsTab,
  type ProjectDetailsTab as ProjectDetailsTabId,
} from '@/lib/search-params';
import { isAppRole, isManagerOrAdmin } from '@/lib/rbac/roles';
import type { VisibilityState } from '@tanstack/react-table';

const WorkflowDesignerWorkspace = dynamic(
  () =>
    import('@/app/projects/_components/project-details/workflow-designer-workspace').then(
      (mod) => mod.WorkflowDesignerWorkspace
    ),
  {
    ssr: false,
    loading: () => (
      <div className="text-muted-foreground rounded-lg border border-dashed p-6 text-sm">
        Loading workflow designer…
      </div>
    ),
  }
);

interface ProjectWorkItemsProps {
  readonly initialWorkItems: DbWorkItem[];
  readonly initialChildrenByParentId: Record<string, DbWorkItem[]>;
  readonly searchPanelItems: DbWorkItem[];
  readonly searchMatchIds: readonly string[];
  readonly ancestorsById: Record<string, WorkItemAncestor[]>;
  readonly hierarchyMode: 'tree' | 'search';
  readonly totalCount: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
  readonly search: string;
  readonly typeFilter: string;
  readonly assigneeFilter: string;
  readonly sprintFilter: string;
  readonly labelsFilter?: readonly string[];
  readonly listView: 'flat' | 'hierarchy';
  readonly tab: 'active' | 'archived';
}

interface ProjectTeamsProps {
  readonly items: Team[];
  readonly totalCount: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
  readonly search: string;
  readonly status: 'active' | 'inactive' | 'archived';
}

interface ProjectSprintsProps {
  readonly sprints: Sprint[];
  readonly pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
  readonly filterTab: 'active' | 'archived';
  readonly search: string;
}

interface ProjectDetailsWorkspaceProps {
  readonly project: Project;
  readonly members: ProjectMemberWithUser[];
  readonly memberInvitations?: ProjectMemberInvitation[];
  readonly allUsers: User[];
  readonly userLimit?: UserLimitStatus | null;
  readonly currentUserId?: string | null;
  readonly currentUserRole?: string | null;
  readonly workItems: ProjectWorkItemsProps;
  readonly teams: ProjectTeamsProps;
  readonly sprints: ProjectSprintsProps;
  readonly boardRuleTeams?: Team[];
  readonly initialColumnVisibility?: VisibilityState;
  readonly columnVisibilityHasCookie?: boolean;
  /** SSR cookie seed — expanded by default. */
  readonly initialSidebarOpen?: boolean;
  /** SSR cookie seed for workflow designer Settings — expanded by default. */
  readonly initialWorkflowSettingsOpen?: boolean;
  /** SSR cookie seed for Dynamic Fields JSON editor — expanded by default. */
  readonly initialFieldsEditorOpen?: boolean;
  /** Path-selected Project Details tab (`/projects/{KEY}/details/{tab}`). */
  readonly initialTab?: ProjectDetailsTabId;
  /** True when `details/layout.tsx` renders the persistent sidebar outside `{children}`. */
  readonly hideSidebar?: boolean;
}

export function ProjectDetailsWorkspace({
  project,
  members,
  memberInvitations = [],
  allUsers,
  userLimit = null,
  currentUserId,
  currentUserRole,
  workItems,
  teams,
  sprints,
  boardRuleTeams = [],
  initialColumnVisibility,
  columnVisibilityHasCookie,
  initialSidebarOpen = true,
  initialWorkflowSettingsOpen = true,
  initialFieldsEditorOpen = true,
  initialTab,
  hideSidebar = false,
}: Readonly<ProjectDetailsWorkspaceProps>) {
  const searchParams = useSearchParams();
  const requestedTab =
    initialTab ?? parseProjectDetailsTab(searchParams.get('tab'));
  useSoftInvalidateProject(project.id);

  const appRole = isAppRole(currentUserRole) ? currentUserRole : null;
  const canEditProject = isManagerOrAdmin(appRole);

  const activeTab = resolveVisibleProjectTab(requestedTab, canEditProject);

  const workflowDesignerSharedProps = {
    project,
    canEdit: canEditProject,
    currentUserId,
    currentUserRole,
    teams: boardRuleTeams.map((team) => ({
      id: team.id,
      name: team.name,
    })),
    members: members
      .filter((member) => member.user !== null)
      .map((member) => ({
        userId: member.user_id,
        name: member.user?.name ?? member.user_id,
        email: member.user?.email,
        role: member.user?.role,
      })),
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col md:flex-row">
      {!hideSidebar ? (
        <ProjectDetailsSidebar
          project={project}
          canEditProject={canEditProject}
          currentUserId={currentUserId}
          initialSidebarOpen={initialSidebarOpen}
          activeTab={activeTab}
        />
      ) : null}

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {activeTab === 'details' && (
          <div className="space-y-6 p-6">
            <ProjectSummaryBanner
              project={project}
              canEditBranding={canEditProject}
              canEditDetails={canEditProject}
              isAdmin={appRole === 'admin'}
              currentUserId={currentUserId}
              ownerOptions={allUsers}
            />
            <ProjectDetailsTab
              project={project}
              memberCount={members.length}
              teamCount={teams.totalCount}
              workItemCount={workItems.totalCount}
              sprintCount={sprints.pagination.totalCount}
              integrationCount={countProjectIntegrations(project)}
              fieldCount={countProjectFields(project.attributes_config)}
              isManagerOrAdmin={canEditProject}
            />
          </div>
        )}

        {activeTab === 'members' && (
          <div className="p-6">
            <ProjectMembersTab
              project={project}
              members={members}
              invitations={memberInvitations}
              allUsers={allUsers}
              userLimit={userLimit}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
            />
          </div>
        )}

        {activeTab === 'teams' && canEditProject && (
          <div className="p-6">
            <ProjectTeamsPanel
              project={project}
              members={members}
              teams={teams.items}
              totalCount={teams.totalCount}
              page={teams.page}
              limit={teams.limit}
              totalPages={teams.totalPages}
              tab={teams.status}
              search={teams.search}
              users={allUsers}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
            />
          </div>
        )}

        {activeTab === 'work-items' && (
          <div className="p-6">
            <WorkItemsWorkspace
              projects={[project]}
              projectMembers={members
                .map((member) => member.user)
                .filter((user): user is NonNullable<typeof user> =>
                  Boolean(user)
                )
                .map((user) => ({
                  id: user.id,
                  name: user.name,
                  email: user.email,
                  profile_picture: user.profile_picture ?? null,
                }))}
              projectMembersByProjectId={{ [project.id]: members }}
              sprints={sprints.sprints}
              initialWorkItems={workItems.initialWorkItems}
              initialChildrenByParentId={workItems.initialChildrenByParentId}
              searchPanelItems={workItems.searchPanelItems}
              searchMatchIds={workItems.searchMatchIds}
              ancestorsById={workItems.ancestorsById}
              hierarchyMode={workItems.hierarchyMode}
              totalCount={workItems.totalCount}
              page={workItems.page}
              limit={workItems.limit}
              totalPages={workItems.totalPages}
              search={workItems.search}
              projectFilter={project.id}
              sprintFilter={workItems.sprintFilter}
              typeFilter={workItems.typeFilter}
              assigneeFilter={workItems.assigneeFilter}
              labelsFilter={workItems.labelsFilter ?? []}
              listView={workItems.listView}
              tab={workItems.tab}
              lockedProjectId={project.id}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole ?? undefined}
              initialColumnVisibility={initialColumnVisibility}
              columnVisibilityHasCookie={columnVisibilityHasCookie}
            />
          </div>
        )}

        {activeTab === 'sprints' && canEditProject && (
          <div className="p-6">
            <SprintsWorkspace
              sprints={sprints.sprints}
              pagination={sprints.pagination}
              projects={[project]}
              filterTab={sprints.filterTab}
              search={sprints.search}
              userRole={appRole ?? 'member'}
              currentUserId={currentUserId}
              lockedProjectId={project.id}
            />
          </div>
        )}

        {activeTab === 'integrations' && (
          <div className="space-y-6 p-6">
            <ProjectIntegrationsTab
              project={project}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              canEditProject={canEditProject}
            />
          </div>
        )}

        {activeTab === 'fields' && canEditProject && (
          <div className="p-6">
            <ProjectFieldsWorkspace
              project={project}
              isManagerOrAdmin={canEditProject}
              currentUserId={currentUserId}
              initialEditorOpen={initialFieldsEditorOpen}
            />
          </div>
        )}

        {activeTab === 'workflow' && canEditProject && (
          <div className="p-6 pb-8">
            <WorkflowDesignerWorkspace
              {...workflowDesignerSharedProps}
              initialSettingsOpen={initialWorkflowSettingsOpen}
            />
          </div>
        )}

        {activeTab === 'types' && canEditProject && (
          <div className="p-6">
            <ProjectSettingsTab
              project={project}
              isManagerOrAdmin={canEditProject}
              userId={currentUserId}
            />
          </div>
        )}
      </main>
    </div>
  );
}
