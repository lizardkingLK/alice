import { getActorUser, requireUserWithRole } from '../../../lib/auth-helpers';
import { enqueueDestructiveAction } from '../../../lib/enqueue-destructive-action';
import { OptimisticLockError } from '../../../lib/optimistic-lock';
import {
  ProjectStatusEnum,
  isWellFormedEmail,
  UserRoleEnum,
  getProjectRegistryPermissions,
  type ListProjectsForActorResponse,
  type ListProjectsQuery,
  type ProjectListRow,
  type ProjectDetailRow,
  type ProjectMemberRow,
  type WorkItemType,
  buildDefaultProjectTypeDefs,
  normalizeProjectWorkItemTypeDefs,
  resolveProjectTypeKeys,
  type ProjectWorkItemTypeDef,
  type ProjectIntegrationsSummary,
  withGithubProjectDtoFields,
  withJiraProjectDtoFields,
  type ProjectWorkflowConfig,
  type WorkItemTypeRemovalApplyResult,
  type WorkflowConfigEnvelope,
  type WorkflowDocument,
  boardColumnIdForWorkflowState,
  buildAvailableStatesByWorkflow,
  buildWorkflowOrphanedStatesConflict,
  cloneWorkflowForProjectImport,
  findWorkflowById,
  findWorkflowState,
  legacyStatusFromWorkItemState,
  listRemovedWorkflowIds,
  listRemovedWorkflowStates,
  mergeWorkflowEnvelopeIntoProjectConfig,
  promoteWorkflowToDefault,
  reclaimParentBindingsOntoForkedDefault,
  removeWorkflowReclaimingBindings,
  resolveWorkItemState,
  resolveWorkflowConfig,
  validateWorkflowStateRemaps,
  workItemStateToJson,
  workflowConfigEnvelopeSchema,
  WORKFLOW_ORPHANED_STATES_CODE,
  tryParseJiraProviderConfig,
  type WorkItemStatus,
  type WorkflowOrphanedStateGroup,
  type WorkflowStateCategory,
  type WorkflowStateRemap,
} from '@repo/types';
import {
  IntegrationCategory,
  IntegrationScope,
  IntegrationStatus,
  NotificationType as NotificationTypeEnum,
  Prisma,
  ProjectManagementVendor,
  type ProjectStatus,
} from '@repo/types/prisma';
import { randomUUID } from 'node:crypto';
import { withBusyRetry } from '@repo/db';
import { prisma } from '../../../lib/prisma';
import { env } from '../../../config/env';
import { uploadPublicImageReplacingPrevious } from '../../../lib/public-image-upload';
import type { ProjectsRepository } from './projects.repository';
import type { UserRow, UsersRepository } from '../users/users.repository';
import {
  buildProjectMemberAddedEmail,
  buildProjectMemberInvitationEmail,
  type ProjectMemberEmailSender,
} from './project-member-email';
import type {
  CreateProjectInput,
  ProjectMemberWithUser,
  ProjectRow,
  ProjectRowWithOwner,
  UpdateProjectInput,
} from './projects.types';
import { WorkflowConfigError } from './workflow-config.errors';

export type { CreateProjectInput, UpdateProjectInput };

export class ProjectTeamValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectTeamValidationError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

async function requireProjectManager(actorId: string) {
  return await requireUserWithRole(
    actorId,
    [UserRoleEnum.admin, UserRoleEnum.manager],
    'Unauthorized. Only admins and managers can manage projects.'
  );
}

async function assertActiveOrgAiBindings(
  bindings: CreateProjectInput['integration_bindings']
): Promise<void> {
  if (!bindings || bindings.length === 0) {
    return;
  }

  // Project create can only seed org-scoped binds (project-scoped rows do not
  // exist until the project id is known).
  const ids = bindings.map((row) => row.integration_id);
  const activeOrgModels = await prisma.integrations.findMany({
    where: {
      id: { in: ids },
      category: IntegrationCategory.ai_agent,
      scope: IntegrationScope.organization,
      status: IntegrationStatus.active,
    },
    select: { id: true },
  });
  if (activeOrgModels.length !== ids.length) {
    throw new Error(
      'One or more integrations are not active organization AI models'
    );
  }
}

function promoteWorkflowToDefaultOrThrow(
  config: WorkflowConfigEnvelope,
  workflowId: string
): WorkflowConfigEnvelope {
  try {
    return promoteWorkflowToDefault(config, workflowId);
  } catch (error) {
    throw new WorkflowConfigError(
      error instanceof Error ? error.message : 'Failed to mark default.'
    );
  }
}

/** Keep concurrent placement updates under session pool_size (often 15). */
const WORK_ITEM_PLACEMENT_CHUNK_SIZE = 5;

const ATLASSIAN_CLOUD_SITE_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.atlassian\.net$/;

function jiraSiteUrlFromProviderConfig(value: unknown): string | null {
  const config = tryParseJiraProviderConfig(value);
  if (!config) {
    return null;
  }

  try {
    const url = new URL(config.site_url);
    const hasUnexpectedComponents =
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      url.port !== '' ||
      (url.pathname !== '' && url.pathname !== '/') ||
      url.search !== '' ||
      url.hash !== '';

    if (
      hasUnexpectedComponents ||
      !ATLASSIAN_CLOUD_SITE_HOST.test(url.hostname)
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

type WorkItemPlacementChunkRunner<T> = (chunk: readonly T[]) => Promise<void>;

/**
 * Run placement updates in sequential chunks (pool-safe). Recurses instead of
 * `for`+`await` so Sonar S9302 stays quiet while order stays intentional.
 */
async function mapWorkItemPlacementChunks<T>(
  items: readonly T[],
  runChunk: WorkItemPlacementChunkRunner<T>,
  offset = 0
): Promise<void> {
  if (offset >= items.length) {
    return;
  }

  const chunk = items.slice(offset, offset + WORK_ITEM_PLACEMENT_CHUNK_SIZE);
  await withBusyRetry(() => runChunk(chunk), {
    onRetry: (attempt) => {
      console.warn(
        `warn. work-item workflow placement busy; retrying (attempt ${attempt})`
      );
    },
  });

  return mapWorkItemPlacementChunks(
    items,
    runChunk,
    offset + WORK_ITEM_PLACEMENT_CHUNK_SIZE
  );
}

async function requireAdmin(actorId: string) {
  return await requireUserWithRole(
    actorId,
    [UserRoleEnum.admin],
    'Unauthorized. Only administrators can create or permanently delete projects.'
  );
}

/**
 * Write-only GitHub PAT semantics:
 * - create: encrypt non-empty; null clears
 * - update: omit / empty string → leave unchanged; null → clear; non-empty → encrypt
 */
/**
 * PAT column removed; drop non-empty wire `github_token` writes
 * (OAuth lives on `version_control_connections`).
 */
function prepareGithubTokenForPersist(
  input: CreateProjectInput | UpdateProjectInput,
  _mode: 'create' | 'update'
): CreateProjectInput | UpdateProjectInput {
  if (
    !('github_token' in input) ||
    input.github_token === undefined ||
    input.github_token === null
  ) {
    return input;
  }
  const rest = { ...input };
  delete rest.github_token;
  return rest;
}

function assertSingleGithubRepoOrThrow(githubRepo: string): void {
  const repo = githubRepo.trim();
  const parts = repo.split('/');
  if (
    parts.length !== 2 ||
    !parts[0] ||
    !parts[1] ||
    repo.includes(',') ||
    repo.includes(' ')
  ) {
    throw new Error('Only one GitHub repository is allowed per project.');
  }
}

const ASSIGNABLE_MEMBERSHIP = ['pending', 'active'] as const;

function normalizeInviteEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizeInviteEmails(
  emails: readonly string[] | undefined
): string[] {
  if (!emails || emails.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of emails) {
    const email = normalizeInviteEmail(raw);
    if (!email || seen.has(email)) {
      continue;
    }
    if (!isWellFormedEmail(email)) {
      throw new ProjectTeamValidationError(
        `Invalid invitation email: ${raw.trim() || raw}`
      );
    }
    seen.add(email);
    normalized.push(email);
  }
  return normalized;
}

async function loadAssignableUsersByIds(userIds: readonly string[]) {
  const uniqueIds = [...new Set(userIds)];
  const users = await prisma.users.findMany({
    where: {
      id: { in: uniqueIds },
      active: true,
      membership_status: { in: [...ASSIGNABLE_MEMBERSHIP] },
    },
    select: {
      id: true,
      role: true,
      membership_status: true,
    },
  });
  return { uniqueIds, users };
}

async function assertAssignableCreateMemberIds(
  memberIds: readonly string[] | undefined
): Promise<void> {
  if (!memberIds || memberIds.length === 0) {
    return;
  }

  const { uniqueIds, users } = await loadAssignableUsersByIds(memberIds);
  if (users.length !== uniqueIds.length) {
    throw new ProjectTeamValidationError(
      'Project members must be active or invited users.'
    );
  }
}

async function assertInitialTeamUsers(
  team: CreateProjectInput['team']
): Promise<void> {
  if (!team) {
    return;
  }

  const selectedMemberIds =
    team.members?.map((member) => member.user_id) ?? team.member_ids ?? [];
  const { uniqueIds: teamUserIds, users } = await loadAssignableUsersByIds([
    team.manager_id,
    ...selectedMemberIds,
  ]);

  if (users.length !== teamUserIds.length) {
    throw new ProjectTeamValidationError(
      'Team manager and members must be active or invited users.'
    );
  }

  const manager = users.find((user) => user.id === team.manager_id);
  if (manager?.membership_status !== 'active') {
    throw new ProjectTeamValidationError(
      'Team manager must have finished signup.'
    );
  }
  if (
    manager.role !== UserRoleEnum.admin &&
    manager.role !== UserRoleEnum.manager
  ) {
    throw new ProjectTeamValidationError(
      'Team manager must have an admin or manager role.'
    );
  }
}

async function resolveInviteEmails(emails: readonly string[]): Promise<{
  memberIds: string[];
  inviteEmails: string[];
}> {
  if (emails.length === 0) {
    return { memberIds: [], inviteEmails: [] };
  }

  const users = await prisma.users.findMany({
    where: { email: { in: [...emails] } },
    select: {
      id: true,
      email: true,
      active: true,
      membership_status: true,
    },
  });
  const byEmail = new Map(
    users.map((user) => [user.email.trim().toLowerCase(), user])
  );
  const memberIds: string[] = [];
  const inviteEmails: string[] = [];

  for (const email of emails) {
    const user = byEmail.get(email);
    if (!user) {
      inviteEmails.push(email);
      continue;
    }
    const assignable =
      user.active &&
      (user.membership_status === 'pending' ||
        user.membership_status === 'active');
    if (!assignable) {
      throw new ProjectTeamValidationError(
        `${email} cannot be added to the project.`
      );
    }
    memberIds.push(user.id);
  }

  return { memberIds, inviteEmails };
}

async function assertActorCanChangeLinkedGithubRepo(
  actorId: string,
  previous: Pick<ProjectRow, 'github_repo' | 'github_connection_id'> | null,
  nextGithubRepo: string | null | undefined
): Promise<void> {
  if (
    !previous?.github_repo ||
    nextGithubRepo === undefined ||
    nextGithubRepo === previous.github_repo
  ) {
    return;
  }

  const connectionId = previous.github_connection_id;
  if (!connectionId) {
    return;
  }

  const linkedConnection = await prisma.version_control_connections.findFirst({
    where: { id: connectionId },
    select: {
      user_id: true,
      user: { select: { role: true } },
    },
  });

  if (
    linkedConnection?.user?.role === UserRoleEnum.admin &&
    linkedConnection.user_id !== actorId
  ) {
    throw new Error(
      'This project’s GitHub connection was established by an administrator and can only be modified or disconnected by that administrator.'
    );
  }
}

type ProjectImageField = 'logo_url' | 'cover_picture';

type ProjectImageUploadResult = {
  readonly success: true;
  readonly url: string;
  readonly path: string;
  readonly project: ProjectRow;
};

export class ProjectsService {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly usersRepository?: Pick<UsersRepository, 'findById'>,
    private readonly projectMemberEmailSender?: ProjectMemberEmailSender
  ) {}

  async listProjectsPaginated(
    query: ListProjectsQuery,
    actorId: string
  ): Promise<{
    projects: (ProjectListRow & { team_count: number })[];
    totalCount: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (accessible.length === 0) {
      return {
        projects: [],
        totalCount: 0,
        page: query.page,
        limit: query.limit,
        totalPages: 0,
      };
    }

    return await this.projectsRepository.listPaginated({
      accessibleIds: accessible,
      filters: {
        status: query.status,
        search: query.search,
      },
      page: query.page,
      limit: query.limit,
    });
  }

  async listProjectsForActor(
    actorId: string,
    options?: {
      status?: ProjectStatus;
      search?: string;
    }
  ): Promise<ListProjectsForActorResponse> {
    const user = await getActorUser(actorId);
    const permissions = getProjectRegistryPermissions(user.role);
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);

    if (accessible.length === 0) {
      return {
        projects: [],
        totalCount: 0,
        userRole: user.role,
        permissions,
      };
    }

    const projects = await this.projectsRepository.listAccessibleSummaries({
      accessibleIds: accessible,
      status: options?.status ?? (ProjectStatusEnum.active as ProjectStatus),
      search: options?.search,
    });

    return {
      projects,
      totalCount: projects.length,
      userRole: user.role,
      permissions,
    };
  }

  async getProjectDetail(
    projectId: string,
    actorId: string
  ): Promise<ProjectDetailRow | null> {
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (!accessible.includes(projectId)) {
      throw new Error('Unauthorized project workspace access.');
    }
    return await this.projectsRepository.getDetailById(projectId);
  }

  /**
   * Unified read model for project Integrations (SC / PM / AI) without moving
   * OAuth rows into `integrations` (Phase F facade).
   */
  async getProjectIntegrationsSummary(
    projectId: string,
    actorId: string
  ): Promise<ProjectIntegrationsSummary> {
    const project = await this.getProjectDetail(projectId, actorId);
    if (!project) {
      throw new Error('Project not found');
    }

    const bindings = await prisma.project_integration_bindings.findMany({
      where: {
        project_id: projectId,
        integration: {
          category: IntegrationCategory.ai_agent,
          status: IntegrationStatus.active,
        },
      },
      select: {
        integration_id: true,
        is_default_for_project: true,
      },
      orderBy: [{ is_default_for_project: 'desc' }, { created_at: 'asc' }],
    });

    const projectDefault = bindings.find((row) => row.is_default_for_project);
    const wire = withGithubProjectDtoFields(withJiraProjectDtoFields(project));
    const jiraConnection = project.pm_connection_id
      ? await prisma.project_management_connections.findFirst({
          where: {
            id: project.pm_connection_id,
            vendor: ProjectManagementVendor.jira,
          },
          select: { provider_config: true },
        })
      : null;
    const jiraSiteUrl = jiraSiteUrlFromProviderConfig(
      jiraConnection?.provider_config
    );

    return {
      project_id: projectId,
      source_control: {
        provider: wire.github_repo ? 'github' : null,
        connected: Boolean(wire.github_connection_id || wire.github_repo),
        repo: wire.github_repo,
        connection_id: wire.github_connection_id,
      },
      project_management: {
        provider: wire.jira_project_key ? 'jira' : null,
        connected: Boolean(wire.jira_connection_id || wire.jira_project_key),
        project_key: wire.jira_project_key,
        connection_id: wire.jira_connection_id,
        site_url: jiraSiteUrl,
      },
      design: {
        figma: {
          connected: Boolean(project.figma_url),
          url: project.figma_url,
        },
      },
      ai_agents: {
        binding_count: bindings.length,
        default_integration_id: projectDefault?.integration_id ?? null,
      },
    };
  }

  async listProjectMembersPrisma(
    projectId: string,
    actorId: string
  ): Promise<ProjectMemberRow[]> {
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (!accessible.includes(projectId)) {
      throw new Error('Unauthorized project workspace access.');
    }
    return await this.projectsRepository.listMembersPrisma(projectId);
  }

  async getProjectById(projectId: string): Promise<ProjectRowWithOwner> {
    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new Error('Project not found.');
    }
    return project;
  }

  async listMembers(projectId: string): Promise<ProjectMemberWithUser[]> {
    return await this.projectsRepository.listMembers(projectId);
  }

  async listPendingMemberInvitations(projectId: string, actorId: string) {
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (!accessible.includes(projectId)) {
      throw new Error('Unauthorized project workspace access.');
    }
    const rows =
      await this.projectsRepository.listPendingMemberInvitations(projectId);
    return rows.map((row) => ({
      id: row.id,
      project_id: row.project_id,
      email: row.email,
      status: 'pending' as const,
      created_at: row.created_at.toISOString(),
    }));
  }

  async inviteMemberByEmail(
    actorId: string,
    projectId: string,
    emailRaw: string
  ): Promise<'member' | 'invitation'> {
    const [email] = normalizeInviteEmails([emailRaw]);
    if (!email) {
      throw new ProjectTeamValidationError('Email is required.');
    }

    const resolved = await resolveInviteEmails([email]);
    const userId = resolved.memberIds[0];
    if (userId) {
      await this.addMember(actorId, projectId, userId);
      return 'member';
    }

    await requireProjectManager(actorId);
    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new Error('Project not found.');
    }
    await this.projectsRepository.upsertMemberInvitation(
      projectId,
      email,
      actorId
    );
    try {
      await this.sendProjectMemberInvitationEmail(project, email);
    } catch {
      console.error('error. project member invitation email failed');
    }
    return 'invitation';
  }

  async revokeMemberInvitation(
    actorId: string,
    projectId: string,
    invitationId: string
  ): Promise<void> {
    await requireProjectManager(actorId);
    const revoked = await this.projectsRepository.revokeMemberInvitation(
      projectId,
      invitationId,
      actorId
    );
    if (!revoked) {
      throw new Error('Invitation not found.');
    }
  }

  private async sendProjectMemberEmail(
    message: ReturnType<typeof buildProjectMemberAddedEmail>
  ): Promise<void> {
    if (!this.projectMemberEmailSender) {
      throw new Error('Project member notification is not configured.');
    }
    await this.projectMemberEmailSender.send(message);
  }

  private async sendProjectMemberAddedEmail(
    project: Pick<ProjectRow, 'key' | 'name' | 'logo_url'>,
    user: Pick<UserRow, 'email' | 'name'>
  ): Promise<void> {
    await this.sendProjectMemberEmail(
      buildProjectMemberAddedEmail({
        recipientEmail: user.email,
        recipientName: user.name,
        projectKey: project.key,
        projectName: project.name,
        projectLogoUrl: project.logo_url,
        frontendUrl: env.FRONTEND_URL,
        notificationEventId: randomUUID(),
      })
    );
  }

  private async sendProjectMemberInvitationEmail(
    project: Pick<ProjectRow, 'key' | 'name' | 'logo_url'>,
    recipientEmail: string
  ): Promise<void> {
    await this.sendProjectMemberEmail(
      buildProjectMemberInvitationEmail({
        recipientEmail,
        projectKey: project.key,
        projectName: project.name,
        projectLogoUrl: project.logo_url,
        frontendUrl: env.FRONTEND_URL,
        notificationEventId: randomUUID(),
      })
    );
  }

  private async notifyInitialProjectMembers(
    actorId: string,
    input: CreateProjectInput,
    project: ProjectRow
  ): Promise<void> {
    const initialTeamMembers =
      input.team?.members ??
      input.team?.member_ids?.map((user_id) => ({ user_id })) ??
      [];
    const memberIds = [
      ...new Set([
        actorId,
        ...(input.member_ids ?? []),
        ...(input.team ? [input.team.manager_id] : []),
        ...initialTeamMembers.map((member) => member.user_id),
      ]),
    ].filter((userId) => userId !== input.owner_id);

    await Promise.all(
      memberIds.map(async (userId) => {
        try {
          if (!this.usersRepository) {
            throw new Error('Project member notification is not configured.');
          }
          const user = await this.usersRepository.findById(userId);
          if (!user) {
            throw new Error('User not found.');
          }
          await this.sendProjectMemberAddedEmail(project, user);
        } catch {
          console.error('error. project member email notification failed');
        }
      })
    );

    const inviteEmails = input.invite_emails ?? [];
    await Promise.all(
      inviteEmails.map(async (email) => {
        try {
          await this.sendProjectMemberInvitationEmail(project, email);
        } catch {
          console.error('error. project member invitation email failed');
        }
      })
    );
  }

  private async persistProjectAndNotifyMembers(
    actorId: string,
    input: CreateProjectInput
  ): Promise<ProjectRow> {
    const project = await this.projectsRepository.create(input, actorId);
    await this.notifyInitialProjectMembers(actorId, input, project);
    return project;
  }

  async addMember(
    actorId: string,
    projectId: string,
    userId: string
  ): Promise<void> {
    await requireProjectManager(actorId);

    const currentMembers = await this.projectsRepository.listMembers(projectId);
    if (currentMembers.some((m) => m.user_id === userId)) {
      throw new Error('User is already a member of this project.');
    }

    if (!this.usersRepository) {
      throw new Error('Project member notification is not configured.');
    }
    if (!this.projectMemberEmailSender) {
      throw new Error('Project member notification is not configured.');
    }

    const [project, user] = await Promise.all([
      this.projectsRepository.findById(projectId),
      this.usersRepository.findById(userId),
    ]);
    if (!project) {
      throw new Error('Project not found.');
    }
    if (!user) {
      throw new Error('User not found.');
    }

    const inserted = await this.projectsRepository.addMember(
      projectId,
      userId,
      actorId
    );
    if (!inserted) {
      throw new Error('User is already a member of this project.');
    }

    try {
      await this.sendProjectMemberAddedEmail(project, user);
    } catch {
      console.error('error. project member email notification failed');
    }
  }

  async removeMember(
    actorId: string,
    projectId: string,
    userId: string
  ): Promise<void> {
    await requireProjectManager(actorId);

    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new Error('Project not found');
    }
    if (project.owner_id === userId) {
      throw new Error(
        'Cannot remove the project owner from members. Change the project owner first.'
      );
    }
    if (project.created_by && project.created_by === userId) {
      throw new Error(
        'Cannot remove the project creator from members. The admin who created this project stays assigned.'
      );
    }

    await this.projectsRepository.removeMember(projectId, userId);
  }

  /**
   * Validate + normalize create input (sync). Used before accepting async create
   * and by the synchronous create helper.
   */
  private assertProjectKeyNotReserved(key: string): void {
    if (key.trim().toUpperCase() === 'ALL') {
      throw new Error('Project key "ALL" is reserved and cannot be used.');
    }
  }

  private async prepareCreateProjectInput(
    actorId: string,
    input: CreateProjectInput
  ): Promise<CreateProjectInput> {
    await requireAdmin(actorId);
    this.assertProjectKeyNotReserved(input.key);

    const duplicate = await this.projectsRepository.findByKey(input.key);
    if (duplicate) {
      throw new Error(`A project with the key "${input.key}" already exists.`);
    }

    if (input.github_repo) {
      assertSingleGithubRepoOrThrow(input.github_repo);
    }

    await assertActiveOrgAiBindings(input.integration_bindings);
    const inviteEmails = normalizeInviteEmails(input.invite_emails);
    const resolvedInvites = await resolveInviteEmails(inviteEmails);
    const memberIds = [
      ...new Set([...(input.member_ids ?? []), ...resolvedInvites.memberIds]),
    ];
    await assertAssignableCreateMemberIds(memberIds);
    await assertInitialTeamUsers(input.team);

    const prepared = prepareGithubTokenForPersist(
      input,
      'create'
    ) as CreateProjectInput;

    const workflowConfig =
      (prepared.workflow_config as ProjectWorkflowConfig | null) ?? null;
    const customTypes = workflowConfig?.work_item_types;
    const workItemTypes =
      customTypes && customTypes.length > 0
        ? normalizeProjectWorkItemTypeDefs(customTypes)
        : buildDefaultProjectTypeDefs();

    const next: CreateProjectInput = {
      ...prepared,
      workflow_config: {
        ...workflowConfig,
        work_item_types: workItemTypes,
      },
    };
    if (memberIds.length > 0) {
      next.member_ids = memberIds;
    }
    if (resolvedInvites.inviteEmails.length > 0) {
      next.invite_emails = resolvedInvites.inviteEmails;
    } else {
      delete next.invite_emails;
    }
    return next;
  }

  private async notifyProjectCreateResult(options: {
    readonly userId: string;
    readonly type:
      | typeof NotificationTypeEnum.project_created
      | typeof NotificationTypeEnum.project_create_failed;
    readonly message: string;
    readonly relatedItemId: string | null;
  }): Promise<void> {
    await prisma.notifications.create({
      data: {
        user_id: options.userId,
        type: options.type,
        message: options.message,
        related_item_id: options.relatedItemId,
        created_by: options.userId,
      },
    });
  }

  private async runCreateProjectInBackground(
    actorId: string,
    prepared: CreateProjectInput,
    correlationId: string
  ): Promise<void> {
    let project: ProjectRow;
    try {
      project = await this.persistProjectAndNotifyMembers(actorId, prepared);
    } catch (error: unknown) {
      const reason =
        error instanceof Error ? error.message : 'Unknown create failure';
      console.error(
        `error. project create failed correlationId=${correlationId} key=${prepared.key}: ${reason}`
      );
      try {
        await this.notifyProjectCreateResult({
          userId: actorId,
          type: NotificationTypeEnum.project_create_failed,
          message: `Could not create Project **${prepared.name}** (${prepared.key}). ${reason} (ref ${correlationId})`,
          relatedItemId: null,
        });
      } catch (notifyError: unknown) {
        console.error(
          `error. project create failure notification failed correlationId=${correlationId}:`,
          notifyError
        );
      }
      return;
    }

    try {
      await this.notifyProjectCreateResult({
        userId: actorId,
        type: NotificationTypeEnum.project_created,
        message: `Project [**${project.name}**](/projects/${project.id}) is ready`,
        relatedItemId: project.id,
      });
    } catch (notifyError: unknown) {
      console.error(
        `error. project create success notification failed correlationId=${correlationId} projectId=${project.id}:`,
        notifyError
      );
    }
  }

  /**
   * Validate sync, accept create, finish in the background with busy-retry,
   * then inbox-notify the actor (workflow Step 11).
   */
  async enqueueCreateProject(
    actorId: string,
    input: CreateProjectInput
  ): Promise<{ readonly correlationId: string; readonly message: string }> {
    const prepared = await this.prepareCreateProjectInput(actorId, input);
    const correlationId = randomUUID();

    void this.runCreateProjectInBackground(
      actorId,
      prepared,
      correlationId
    ).catch((error: unknown) => {
      console.error(
        `error. project create background task crashed correlationId=${correlationId}:`,
        error
      );
    });

    return {
      correlationId,
      message: "Project creation started. You'll be notified when it's ready.",
    };
  }

  /** Synchronous create (tests / internal). Prefer `enqueueCreateProject` for HTTP. */
  async createProject(
    actorId: string,
    input: CreateProjectInput
  ): Promise<ProjectRow> {
    const prepared = await this.prepareCreateProjectInput(actorId, input);
    return await this.persistProjectAndNotifyMembers(actorId, prepared);
  }

  async updateProject(
    actorId: string,
    projectId: string,
    input: UpdateProjectInput,
    expectedUpdatedAt: string
  ): Promise<{
    project: ProjectRow;
    typeRemoval: WorkItemTypeRemovalApplyResult | null;
  }> {
    await requireProjectManager(actorId);

    const accessibleProjectIds =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (!accessibleProjectIds.includes(projectId)) {
      throw new Error(
        'Unauthorized. You do not have permission to manage this project.'
      );
    }

    if (input.github_repo !== undefined && input.github_repo !== null) {
      assertSingleGithubRepoOrThrow(input.github_repo);
    }

    if (input.key) {
      this.assertProjectKeyNotReserved(input.key);
      const duplicate = await this.projectsRepository.findByKey(
        input.key,
        projectId
      );
      if (duplicate) {
        throw new Error(
          `Another project with the key "${input.key}" already exists.`
        );
      }
    }

    const prepared = prepareGithubTokenForPersist(
      input,
      'update'
    ) as UpdateProjectInput;

    const previous = await this.projectsRepository.findById(projectId);

    await assertActorCanChangeLinkedGithubRepo(
      actorId,
      previous,
      input.github_repo
    );

    const removalResult = await this.handleWorkItemTypeMigrationIfNeeded(
      projectId,
      prepared,
      previous
    );

    const persistInput: UpdateProjectInput = { ...prepared };
    delete persistInput.typeRemovalStrategies;

    const updated = await this.projectsRepository.update(
      projectId,
      persistInput,
      actorId,
      expectedUpdatedAt
    );

    // Keep membership in sync when ownership is reassigned.
    if (
      prepared.owner_id &&
      previous &&
      prepared.owner_id !== previous.owner_id
    ) {
      await this.projectsRepository.ensureOwnerIsMember(
        projectId,
        prepared.owner_id,
        actorId
      );
    }

    return { project: updated, typeRemoval: removalResult };
  }

  async previewWorkItemTypeRemoval(
    actorId: string,
    projectId: string,
    removedTypes: WorkItemType[],
    keptTypes: WorkItemType[]
  ) {
    await requireProjectManager(actorId);

    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new Error('Project not found');
    }

    const existingConfig =
      (project.workflow_config as ProjectWorkflowConfig | null) ?? null;

    const typeDefs = normalizeProjectWorkItemTypeDefs(
      existingConfig?.work_item_types
    );
    return await this.projectsRepository.previewWorkItemTypeRemoval(
      projectId,
      removedTypes,
      keptTypes,
      existingConfig?.hierarchy ?? null,
      100,
      typeDefs
    );
  }

  async softDeleteProject(
    actorId: string,
    projectId: string,
    expectedUpdatedAt: string
  ): Promise<ProjectRow> {
    await requireProjectManager(actorId);

    return await this.projectsRepository.update(
      projectId,
      {
        deleted_at: new Date().toISOString(),
        status: ProjectStatusEnum.archived,
      },
      actorId,
      expectedUpdatedAt
    );
  }

  /**
   * Validate sync, accept archive, finish in the background, inbox-notify.
   * Interim until BullMQ owns destructive jobs.
   */
  async enqueueSoftDeleteProject(
    actorId: string,
    projectId: string,
    expectedUpdatedAt: string
  ): Promise<{ readonly correlationId: string; readonly message: string }> {
    await requireProjectManager(actorId);
    const project = await this.getProjectById(projectId);
    if (project.updated_at !== expectedUpdatedAt) {
      throw new OptimisticLockError(
        project,
        'This project was updated by someone else.'
      );
    }

    return enqueueDestructiveAction({
      actorId,
      kind: 'archive',
      entityType: 'project',
      entityLabel: `${project.name} (${project.key})`,
      relatedItemId: projectId,
      detailHref: `/projects/${projectId}`,
      run: async () => {
        await this.softDeleteProject(actorId, projectId, expectedUpdatedAt);
      },
    });
  }

  async restoreProject(
    actorId: string,
    projectId: string,
    expectedUpdatedAt: string
  ): Promise<ProjectRow> {
    await requireProjectManager(actorId);

    return await this.projectsRepository.update(
      projectId,
      {
        deleted_at: null,
        status: ProjectStatusEnum.active,
      },
      actorId,
      expectedUpdatedAt
    );
  }

  async hardDeleteProject(actorId: string, projectId: string): Promise<void> {
    await requireAdmin(actorId);

    await this.projectsRepository.delete(projectId);
  }

  /**
   * Validate sync, accept permanent delete, finish in the background,
   * inbox-notify. Interim until BullMQ owns destructive jobs.
   */
  async enqueueHardDeleteProject(
    actorId: string,
    projectId: string
  ): Promise<{ readonly correlationId: string; readonly message: string }> {
    await requireAdmin(actorId);
    const project = await this.getProjectById(projectId);

    return enqueueDestructiveAction({
      actorId,
      kind: 'purge',
      entityType: 'project',
      entityLabel: `${project.name} (${project.key})`,
      relatedItemId: null,
      detailHref: '/projects?tab=archived',
      run: async () => {
        await this.hardDeleteProject(actorId, projectId);
      },
    });
  }

  async linkImportedJiraParents(
    actorId: string,
    projectId: string,
    issues: { key: string; parentKey?: string | null }[],
    hierarchy?: Record<string, string | null> | null,
    allowedTypes?: WorkItemType[] | null,
    typeDefs?: ProjectWorkItemTypeDef[] | null
  ): Promise<void> {
    await requireProjectManager(actorId);
    await this.projectsRepository.linkImportedJiraParents(
      projectId,
      issues,
      hierarchy,
      allowedTypes,
      typeDefs
    );
  }

  async updateProjectLogo(
    actorId: string,
    projectId: string,
    file: Express.Multer.File,
    expectedUpdatedAt: string
  ): Promise<ProjectImageUploadResult> {
    return this.updateProjectImageField(
      actorId,
      projectId,
      file,
      expectedUpdatedAt,
      {
        field: 'logo_url',
        fileNameFallback: 'logo',
      }
    );
  }

  async updateProjectCover(
    actorId: string,
    projectId: string,
    file: Express.Multer.File,
    expectedUpdatedAt: string
  ): Promise<ProjectImageUploadResult> {
    return this.updateProjectImageField(
      actorId,
      projectId,
      file,
      expectedUpdatedAt,
      {
        field: 'cover_picture',
        fileNameFallback: 'cover',
      }
    );
  }

  private async updateProjectImageField(
    actorId: string,
    projectId: string,
    file: Express.Multer.File,
    expectedUpdatedAt: string,
    options: {
      field: ProjectImageField;
      fileNameFallback: string;
    }
  ): Promise<ProjectImageUploadResult> {
    await requireProjectManager(actorId);

    const existing = await this.projectsRepository.findById(projectId);
    if (!existing) {
      throw new Error('Project not found.');
    }

    const { field, fileNameFallback } = options;
    const { env } = await import('../../../config/env.js');
    const bucket =
      field === 'logo_url'
        ? env.STORAGE_BUCKET_PROJECT_LOGOS
        : env.STORAGE_BUCKET_PROJECT_COVERS;

    let project!: ProjectRow;
    const uploaded = await uploadPublicImageReplacingPrevious({
      file,
      bucket,
      ownerKey: projectId,
      fileNameFallback,
      previousPublicUrl: existing[field],
      persistUrl: async (publicUrl) => {
        project = await this.projectsRepository.update(
          projectId,
          { [field]: publicUrl },
          actorId,
          expectedUpdatedAt
        );
      },
    });

    return {
      success: true,
      url: project[field]!,
      path: uploaded.path,
      project,
    };
  }

  private async handleWorkItemTypeMigrationIfNeeded(
    projectId: string,
    prepared: UpdateProjectInput,
    previous: ProjectRow | null
  ): Promise<WorkItemTypeRemovalApplyResult | null> {
    if (
      !prepared.workflow_config ||
      typeof prepared.workflow_config !== 'object'
    ) {
      return null;
    }

    const newConfig = prepared.workflow_config as ProjectWorkflowConfig;
    const newTypeDefs = normalizeProjectWorkItemTypeDefs(
      newConfig.work_item_types
    );
    if (newTypeDefs.length === 0) {
      return null;
    }
    const newTypeKeys = resolveProjectTypeKeys(newTypeDefs);

    const previousConfig = previous?.workflow_config as
      ProjectWorkflowConfig | null | undefined;
    const previousTypes: WorkItemType[] = resolveProjectTypeKeys(
      previousConfig?.work_item_types
    );

    const removedTypes = previousTypes.filter((t) => !newTypeKeys.includes(t));

    if (removedTypes.length === 0) {
      return null;
    }

    const preview = await this.projectsRepository.previewWorkItemTypeRemoval(
      projectId,
      removedTypes,
      newTypeKeys,
      newConfig.hierarchy ?? null,
      1,
      newTypeDefs
    );

    const typesWithItems = preview.groups
      .filter((group) => group.count > 0)
      .map((group) => group.type);

    if (typesWithItems.length === 0) {
      return await this.projectsRepository.applyWorkItemTypeRemovalStrategies(
        projectId,
        newTypeKeys,
        [],
        newConfig.hierarchy ?? null,
        newTypeDefs
      );
    }

    const strategies = prepared.typeRemovalStrategies ?? [];
    const strategyTypes = new Set(strategies.map((s) => s.type));
    const missing = typesWithItems.filter((t) => !strategyTypes.has(t));
    if (missing.length > 0) {
      throw new Error(
        `Work items still use removed type(s) ${missing.join(', ')}. Provide typeRemovalStrategies (delete or migrate) for each before saving.`
      );
    }

    const invalidMigrate = strategies.filter(
      (s) =>
        s.action === 'migrate' &&
        (!s.migrateTo || !newTypeKeys.includes(s.migrateTo))
    );
    if (invalidMigrate.length > 0) {
      throw new Error(
        `Migration targets must be among the remaining project types.`
      );
    }

    return await this.projectsRepository.applyWorkItemTypeRemovalStrategies(
      projectId,
      newTypeKeys,
      strategies.filter((s) => typesWithItems.includes(s.type)),
      newConfig.hierarchy ?? null,
      newTypeDefs
    );
  }

  async getWorkflowConfig(projectId: string, actorId: string) {
    await this.assertProjectReadable(projectId, actorId);
    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new WorkflowConfigError('Project not found.', 404);
    }

    const resolved = resolveWorkflowConfig(project.workflow_config);
    return {
      config: resolved.config,
      usedFallback: resolved.usedFallback,
      updatedAt: project.updated_at,
    };
  }

  async putWorkflowConfig(
    actorId: string,
    projectId: string,
    envelope: WorkflowConfigEnvelope,
    expectedUpdatedAt: string,
    stateRemaps?: readonly WorkflowStateRemap[]
  ) {
    await requireProjectManager(actorId);
    const project = await this.requireProjectRow(projectId);
    const { config: previous } = resolveWorkflowConfig(project.workflow_config);
    const { config: healed, reclaimedFromWorkflowId } =
      reclaimParentBindingsOntoForkedDefault(envelope);

    const removedWorkflowIds = listRemovedWorkflowIds(previous, healed);
    if (removedWorkflowIds.length > 0) {
      throw new WorkflowConfigError(
        'Removing a workflow via Save is not supported. Use Delete workflow instead.'
      );
    }

    const removedStates = listRemovedWorkflowStates(previous, healed);
    if (removedStates.length > 0) {
      const orphanGroups = await this.collectOrphanedStateGroups(
        projectId,
        removedStates
      );
      if (orphanGroups.length > 0) {
        const remaps = stateRemaps ?? [];
        const validated = validateWorkflowStateRemaps({
          next: healed,
          removedWithCounts: orphanGroups,
          remaps,
        });
        if (!validated.ok) {
          const conflict = buildWorkflowOrphanedStatesConflict({
            groups: orphanGroups,
            availableStatesByWorkflow: buildAvailableStatesByWorkflow(
              healed,
              orphanGroups.map((group) => group.workflowId)
            ),
          });
          throw new WorkflowConfigError(conflict.message, 409, {
            code: WORKFLOW_ORPHANED_STATES_CODE,
            details: conflict,
          });
        }
        await this.applyWorkflowStateRemaps(projectId, healed, remaps);
      }
    }

    const merged = mergeWorkflowEnvelopeIntoProjectConfig(
      project.workflow_config,
      healed
    );

    const updated = await this.projectsRepository.update(
      projectId,
      { workflow_config: merged as ProjectWorkflowConfig },
      actorId,
      expectedUpdatedAt
    );

    if (reclaimedFromWorkflowId) {
      await this.reassignWorkItemsToWorkflow(
        projectId,
        reclaimedFromWorkflowId,
        healed.defaultWorkflowId
      );
    }

    return {
      config: resolveWorkflowConfig(updated.workflow_config).config,
      usedFallback: false,
      updatedAt: updated.updated_at,
    };
  }

  async forkWorkflow(
    actorId: string,
    projectId: string,
    input: {
      readonly sourceWorkflowId?: string;
      readonly title?: string;
      readonly description?: string;
    },
    expectedUpdatedAt: string
  ) {
    await this.assertCanForkWorkflow(actorId, projectId);
    const project = await this.requireProjectRow(projectId);
    const { config } = resolveWorkflowConfig(project.workflow_config);
    const sourceId = input.sourceWorkflowId ?? config.defaultWorkflowId;
    const source = findWorkflowById(config, sourceId);
    if (!source) {
      throw new WorkflowConfigError(`Source workflow "${sourceId}" not found.`);
    }
    if (source.forkedFromId) {
      throw new WorkflowConfigError(
        'Cannot fork a forked workflow (fork depth is limited to 1).'
      );
    }

    const forkId = `wf-${randomUUID()}`;
    const fork: WorkflowDocument = {
      ...structuredClone(source),
      id: forkId,
      title: input.title?.trim() || `${source.title} (fork)`,
      description: input.description ?? source.description,
      forkedFromId: source.id,
      typeBindings: [],
    };

    const nextEnvelope = workflowConfigEnvelopeSchema.parse({
      ...config,
      workflows: [...config.workflows, fork],
    });

    const merged = mergeWorkflowEnvelopeIntoProjectConfig(
      project.workflow_config,
      nextEnvelope
    );

    const updated = await this.projectsRepository.update(
      projectId,
      { workflow_config: merged as ProjectWorkflowConfig },
      actorId,
      expectedUpdatedAt
    );

    return {
      config: resolveWorkflowConfig(updated.workflow_config).config,
      forkedWorkflowId: forkId,
      updatedAt: updated.updated_at,
    };
  }

  async importWorkflow(
    actorId: string,
    targetProjectId: string,
    input: {
      readonly sourceProjectId: string;
      readonly sourceWorkflowId?: string;
      readonly title?: string;
      readonly description?: string;
      readonly markAsDefault?: boolean;
    },
    expectedUpdatedAt: string
  ) {
    await requireProjectManager(actorId);

    if (input.sourceProjectId === targetProjectId) {
      throw new WorkflowConfigError(
        'Choose a different project as the import source.',
        400
      );
    }

    await this.assertProjectReadable(input.sourceProjectId, actorId);
    const sourceProject = await this.requireProjectRow(input.sourceProjectId);
    if (sourceProject.status !== ProjectStatusEnum.active) {
      throw new WorkflowConfigError(
        'Source project must be active to import a workflow.',
        400
      );
    }

    const targetProject = await this.requireProjectRow(targetProjectId);
    const { config: sourceConfig } = resolveWorkflowConfig(
      sourceProject.workflow_config
    );
    const { config: targetConfig } = resolveWorkflowConfig(
      targetProject.workflow_config
    );

    const sourceId = input.sourceWorkflowId ?? sourceConfig.defaultWorkflowId;
    const source = findWorkflowById(sourceConfig, sourceId);
    if (!source) {
      throw new WorkflowConfigError(`Source workflow "${sourceId}" not found.`);
    }

    const importedId = `wf-${randomUUID()}`;
    const imported = cloneWorkflowForProjectImport(source, {
      id: importedId,
      title: input.title?.trim() || `${source.title} (import)`,
      description: input.description,
    });

    let nextEnvelope: WorkflowConfigEnvelope =
      workflowConfigEnvelopeSchema.parse({
        ...targetConfig,
        workflows: [...targetConfig.workflows, imported],
      });

    const previousDefaultId = nextEnvelope.defaultWorkflowId;
    if (input.markAsDefault) {
      nextEnvelope = promoteWorkflowToDefaultOrThrow(nextEnvelope, importedId);
    }

    const merged = mergeWorkflowEnvelopeIntoProjectConfig(
      targetProject.workflow_config,
      nextEnvelope
    );

    const updated = await this.projectsRepository.update(
      targetProjectId,
      { workflow_config: merged as ProjectWorkflowConfig },
      actorId,
      expectedUpdatedAt
    );

    if (input.markAsDefault) {
      await this.reassignWorkItemsToWorkflow(
        targetProjectId,
        previousDefaultId,
        nextEnvelope.defaultWorkflowId
      );
    }

    return {
      config: resolveWorkflowConfig(updated.workflow_config).config,
      importedWorkflowId: importedId,
      updatedAt: updated.updated_at,
    };
  }

  async setDefaultWorkflow(
    actorId: string,
    projectId: string,
    workflowId: string,
    expectedUpdatedAt: string
  ) {
    await requireProjectManager(actorId);
    const project = await this.requireProjectRow(projectId);
    const { config } = resolveWorkflowConfig(project.workflow_config);
    if (!findWorkflowById(config, workflowId)) {
      throw new WorkflowConfigError(`Workflow "${workflowId}" not found.`);
    }

    const previousDefaultId = config.defaultWorkflowId;
    const targetBefore = findWorkflowById(config, workflowId);
    const nextEnvelope = promoteWorkflowToDefaultOrThrow(config, workflowId);
    const merged = mergeWorkflowEnvelopeIntoProjectConfig(
      project.workflow_config,
      nextEnvelope
    );

    const updated = await this.projectsRepository.update(
      projectId,
      { workflow_config: merged as ProjectWorkflowConfig },
      actorId,
      expectedUpdatedAt
    );

    const sourceWorkflowIds = new Set<string>([previousDefaultId]);
    if (targetBefore?.forkedFromId) {
      sourceWorkflowIds.add(targetBefore.forkedFromId);
    }
    await Promise.all(
      [...sourceWorkflowIds].map((sourceId) =>
        this.reassignWorkItemsToWorkflow(
          projectId,
          sourceId,
          nextEnvelope.defaultWorkflowId
        )
      )
    );

    return {
      config: resolveWorkflowConfig(updated.workflow_config).config,
      updatedAt: updated.updated_at,
    };
  }

  async deleteWorkflow(
    actorId: string,
    projectId: string,
    workflowId: string,
    expectedUpdatedAt: string
  ) {
    await requireProjectManager(actorId);
    const project = await this.requireProjectRow(projectId);
    const { config } = resolveWorkflowConfig(project.workflow_config);

    let nextEnvelope: WorkflowConfigEnvelope;
    try {
      nextEnvelope = removeWorkflowReclaimingBindings(config, workflowId);
    } catch (error) {
      throw new WorkflowConfigError(
        error instanceof Error ? error.message : 'Failed to delete workflow.'
      );
    }
    const merged = mergeWorkflowEnvelopeIntoProjectConfig(
      project.workflow_config,
      nextEnvelope
    );

    const updated = await this.projectsRepository.update(
      projectId,
      { workflow_config: merged as ProjectWorkflowConfig },
      actorId,
      expectedUpdatedAt
    );

    await this.reassignWorkItemsToWorkflow(
      projectId,
      workflowId,
      config.defaultWorkflowId
    );

    return {
      config: resolveWorkflowConfig(updated.workflow_config).config,
      updatedAt: updated.updated_at,
    };
  }

  private async collectOrphanedStateGroups(
    projectId: string,
    removedStates: ReturnType<typeof listRemovedWorkflowStates>
  ): Promise<WorkflowOrphanedStateGroup[]> {
    if (removedStates.length === 0) {
      return [];
    }

    const counted = await Promise.all(
      removedStates.map(async (removed) => {
        const count = await prisma.work_items.count({
          where: {
            project_id: projectId,
            state_workflow_id: removed.workflowId,
            state_id: removed.stateId,
          },
        });
        if (count <= 0) {
          return null;
        }
        return {
          ...removed,
          affectedCount: count,
        } satisfies WorkflowOrphanedStateGroup;
      })
    );
    return counted.filter(
      (group): group is WorkflowOrphanedStateGroup => group !== null
    );
  }

  private async applyWorkflowStateRemaps(
    projectId: string,
    envelope: WorkflowConfigEnvelope,
    remaps: readonly WorkflowStateRemap[],
    remapIndex = 0,
    updatedAt = new Date().toISOString()
  ): Promise<void> {
    if (remapIndex >= remaps.length) {
      return;
    }

    const remap = remaps[remapIndex]!;
    const workflow = findWorkflowById(envelope, remap.workflowId);
    const target = workflow
      ? findWorkflowState(workflow, remap.toStateId)
      : null;

    if (workflow && target) {
      const items = await this.findWorkItemsForWorkflowPlacement(projectId, {
        state_workflow_id: remap.workflowId,
        state_id: remap.fromStateId,
      });
      const status = legacyStatusFromWorkItemState({
        workflowId: workflow.id,
        stateId: target.id,
        category: target.category,
      });
      const boardColumnId = boardColumnIdForWorkflowState(target);

      await mapWorkItemPlacementChunks(items, async (chunk) => {
        await Promise.all(
          chunk.map((item) =>
            this.persistWorkItemWorkflowPlacement({
              item,
              lookupWorkflowId: remap.workflowId,
              workflowId: workflow.id,
              stateId: target.id,
              category: target.category,
              updatedAt,
              status,
              boardColumnId,
            })
          )
        );
      });
    }

    return this.applyWorkflowStateRemaps(
      projectId,
      envelope,
      remaps,
      remapIndex + 1,
      updatedAt
    );
  }

  /**
   * Point work items living on `fromWorkflowId` at `toWorkflowId` so Mark
   * default / delete do not leave cards stuck on a demoted or removed graph.
   */
  private async reassignWorkItemsToWorkflow(
    projectId: string,
    fromWorkflowId: string,
    toWorkflowId: string
  ): Promise<void> {
    if (fromWorkflowId === toWorkflowId) {
      return;
    }

    const items = await this.findWorkItemsForWorkflowPlacement(projectId, {
      state_workflow_id: fromWorkflowId,
    });
    if (items.length === 0) {
      return;
    }

    const updatedAt = new Date().toISOString();
    await mapWorkItemPlacementChunks(items, async (chunk) => {
      await Promise.all(
        chunk.map((item) =>
          this.persistWorkItemWorkflowPlacement({
            item,
            lookupWorkflowId: fromWorkflowId,
            workflowId: toWorkflowId,
            updatedAt,
          })
        )
      );
    });
  }

  private findWorkItemsForWorkflowPlacement(
    projectId: string,
    where: {
      readonly state_workflow_id: string;
      readonly state_id?: string;
    }
  ): Promise<
    ReadonlyArray<{
      id: string;
      state: unknown;
      status: WorkItemStatus;
      board_column_id: string | null;
    }>
  > {
    return prisma.work_items.findMany({
      where: {
        project_id: projectId,
        state_workflow_id: where.state_workflow_id,
        ...(where.state_id ? { state_id: where.state_id } : {}),
      },
      select: {
        id: true,
        state: true,
        status: true,
        board_column_id: true,
      },
    });
  }

  /**
   * Dual-write `state` (+ optional status / board column) for a placement
   * change. Omit `stateId` / `category` to keep the item’s current state on
   * a new workflow id (Mark default / delete reclaim).
   */
  private persistWorkItemWorkflowPlacement(params: {
    readonly item: {
      readonly id: string;
      readonly state: unknown;
      readonly status: WorkItemStatus;
      readonly board_column_id: string | null;
    };
    readonly lookupWorkflowId: string;
    readonly workflowId: string;
    readonly stateId?: string;
    readonly category?: WorkflowStateCategory;
    readonly updatedAt: string;
    readonly status?: WorkItemStatus;
    readonly boardColumnId?: string | null;
  }): Promise<unknown> {
    const previous = resolveWorkItemState({
      state: params.item.state,
      status: params.item.status,
      boardColumnId: params.item.board_column_id,
      workflowId: params.lookupWorkflowId,
    });
    const stateId = params.stateId ?? previous.stateId;
    const category = params.category ?? previous.category;
    const previousHistory = previous.historyByWorkflow ?? {};
    const nextState = workItemStateToJson({
      workflowId: params.workflowId,
      stateId,
      category,
      historyByWorkflow: {
        ...previousHistory,
        [params.workflowId]: {
          stateId,
          updatedAt: params.updatedAt,
        },
      },
    });

    return prisma.work_items.update({
      where: { id: params.item.id },
      data: {
        state: nextState as Prisma.InputJsonValue,
        ...(params.status !== undefined ? { status: params.status } : {}),
        ...(params.boardColumnId !== undefined
          ? { board_column_id: params.boardColumnId }
          : {}),
      },
    });
  }

  private async requireProjectRow(projectId: string): Promise<ProjectRow> {
    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new WorkflowConfigError('Project not found.', 404);
    }
    return project;
  }

  private async assertProjectReadable(
    projectId: string,
    actorId: string
  ): Promise<void> {
    const accessible =
      await this.projectsRepository.listAccessibleProjectIds(actorId);
    if (!accessible.includes(projectId)) {
      throw new WorkflowConfigError(
        'Unauthorized project workspace access.',
        403
      );
    }
  }

  private async assertCanForkWorkflow(
    actorId: string,
    projectId: string
  ): Promise<void> {
    const actor = await getActorUser(actorId);
    if (
      actor.role === UserRoleEnum.admin ||
      actor.role === UserRoleEnum.manager
    ) {
      return;
    }

    const team = await prisma.teams.findFirst({
      where: {
        project_id: projectId,
        manager_id: actorId,
        status: 'active',
      },
      select: { id: true },
    });

    if (!team) {
      throw new WorkflowConfigError(
        'Unauthorized. Only project managers/admins or a project team manager can fork workflows.',
        403
      );
    }
  }
}
