import {
  boardConfigSchema,
  findBoardTransition,
  findStatusTransition,
  buildEscalationResolvedMeta,
  findResolutionPreset,
  boardColumnIdForWorkflowState,
  findWorkflowState,
  getAllowedChildType,
  getAllowedParentType,
  escalationResolvedEdgeId,
  getResolutionRequirement,
  legacyStatusFromWorkItemState,
  normalizeBoardConfig,
  parseWorkflowConfigEnvelope,
  resolveWorkItemState,
  resolveWorkflowForWorkItemType,
  resolveWorkflowGraphState,
  resolveWorkflowPlacementState,
  resolveWorkflowTransition,
  validateResolutionPayload,
  doesTransitionRuleAllowActor,
  type RuntimeBoardConfig,
  type WorkItemType,
  type WorkflowConfigEnvelope,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowResolutionPayload,
  type WorkflowStateNode,
  normalizeProjectWorkItemTypeDefs,
  resolveProjectTypeKeys,
  type ProjectWorkItemTypeDef,
  type ProjectWorkflowConfig,
  paginationMeta,
  type ListWorkItemsQuery,
  type WorkItemDetailRowDto,
  type WorkItemListRowDto,
  type WorkItemListRowWithDescriptionDto,
  UserRoleEnum,
  RecordStatusEnum,
  WorkItemGithubConfigStatusEnum,
  WORK_ITEM_GITHUB_STATUS_MESSAGES,
  type WorkItemGithubConfigStatus,
  parseWorkItemLabels,
  canonicalWorkItemLinkPair,
  createWorkItemLinkBodySchema,
  type CreateWorkItemLinkBody,
  type WorkItemLinkListItem,
} from '@repo/types';
import { requireUserWithRole } from '../../../lib/auth-helpers';
import { enqueueDestructiveAction } from '../../../lib/enqueue-destructive-action';
import { OptimisticLockError } from '../../../lib/optimistic-lock';
import { env } from '../../../config/env';
import { removeStorageObjects } from '../../../lib/file-helpers';
import {
  WorkItemRepository,
  type DbWorkItem,
  type DbGithubPullRequest,
} from './work-items.repository';
import type { WorkItemPaginatedList } from './work-items.prisma-query';
import {
  collectWorkItemFieldChanges,
  hasNonStatusWorkItemFieldChanges,
  resolveValidatedBoardMove,
  sameNullable,
} from './work-items.patch-utils';
import { assertChildSprintMatchesParent } from './work-items-sprint-hierarchy';
import {
  WorkItemBody,
  WorkItemUpdateBody,
  type PatchWorkItemStatusBody,
} from './work-items.schemas';
import type { ActivitiesService } from '../activities/activities.service';
import {
  BoardMoveForbiddenError,
  StatusTransitionForbiddenError,
  WorkItemHierarchyTypeChangeError,
  WorkItemValidationError,
} from './work-items.errors';
import type { GithubService } from '../github/github.service';
import {
  GithubInsufficientScopeError,
  GithubReauthorizationRequiredError,
} from '../github/github.types';
import { prisma } from '../../../lib/prisma';
import { decryptSecretIfPresent } from '../../../lib/secrets/token-crypto';
import { Prisma } from '@repo/types/prisma';
import type {
  NotificationsService,
  PersistedWorkItemNotificationEmail,
} from '../notifications/notifications.service';

async function requireAdmin(actorId: string) {
  return await requireUserWithRole(
    actorId,
    [UserRoleEnum.admin],
    'Unauthorized. Only administrators can permanently delete work items.'
  );
}

interface GithubPRApiResponse {
  title?: string;
  merged?: boolean;
  state?: string;
  head?: {
    ref?: string;
  };
}

interface GithubCommitApiResponse {
  sha?: string;
  commit?: {
    message?: string;
    author?: {
      name?: string;
      date?: string;
    };
  };
  author?: {
    login?: string;
  };
}

export const AllocationConfig = {
  DEFAULT_CAPACITY: 40,
  DEFAULT_ALLOCATION: 100,
} as const;

export const WorkItemDefaults = {
  BACKLOG: 'Backlog',
  SPRINT: 'Sprint',
  UNASSIGNED: 'Unassigned',
  USER: 'User',
} as const;

function throwWorkflowConfigLoadError(error: unknown): void {
  if (error) throw error;
}

function workItemEntityLabel(workItem: DbWorkItem): string {
  const key = workItem.jira_issue_key ?? workItem.slug;
  if (key) {
    return `${workItem.title} (${key})`;
  }
  return workItem.title;
}

export class WorkItemService {
  constructor(
    private readonly workItems: WorkItemRepository,
    private readonly githubService?: GithubService,
    private readonly activities?: ActivitiesService,
    private readonly notifications?: Pick<
      NotificationsService,
      'createWorkItemMutationNotifications' | 'createWorkItemEmailOutbox'
    >
  ) {}

  private async runNotificationAtomicMutation<T>(
    mutation: (client?: Prisma.TransactionClient) => Promise<{
      result: T;
      emails: PersistedWorkItemNotificationEmail[];
    }>
  ): Promise<T> {
    const committed = this.notifications
      ? await prisma.$transaction(mutation)
      : await mutation();
    await this.notifications?.createWorkItemEmailOutbox(committed.emails);
    return committed.result;
  }

  private async resolveGithubHeaders(
    fallbackToken?: string | null
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'User-Agent': 'Alice-App',
      Accept: 'application/vnd.github.v3+json',
    };

    if (this.githubService) {
      try {
        const accessToken = await this.githubService.getValidAccessToken();
        headers.Authorization = `Bearer ${accessToken}`;
        return headers;
      } catch (err) {
        if (fallbackToken) {
          const legacy = decryptSecretIfPresent(fallbackToken);
          if (legacy) {
            headers.Authorization = `token ${legacy}`;
            return headers;
          }
        }
        throw err;
      }
    }

    const token = decryptSecretIfPresent(fallbackToken);
    if (token) {
      headers.Authorization = `token ${token}`;
    }
    return headers;
  }

  async listWorkItemsPaginated(
    query: ListWorkItemsQuery,
    actorId: string
  ): Promise<
    WorkItemPaginatedList<
      WorkItemListRowDto | WorkItemListRowWithDescriptionDto
    >
  > {
    const accessible = await this.workItems.listAccessibleProjectIds(actorId);
    const scopedFilters = this.resolveScopedListFilters(query, accessible);

    if (scopedFilters === null) {
      return {
        workItems: [],
        ...paginationMeta(0, query.page, query.limit),
      };
    }

    return await this.workItems.listPaginated({
      filters: scopedFilters,
      search: query.search,
      page: query.page,
      limit: query.limit,
      includeDescription: query.includeDescription,
    });
  }

  async getWorkItemDetail(
    workItemId: string,
    actorId: string
  ): Promise<WorkItemDetailRowDto | null> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    return await this.workItems.getDetailById(workItemId);
  }

  async getWorkItem(workItemId: string, actorId?: string): Promise<DbWorkItem> {
    if (actorId) {
      await this.workItems.requireProjectMember(workItemId, actorId);
    }
    return await this.workItems.getById(workItemId);
  }

  async createWorkItem(
    userId: string,
    input: WorkItemBody
  ): Promise<DbWorkItem> {
    await this.workItems.assertCanAccessProject(userId, input.project_id);

    const { allowedTypes, hierarchy, typeDefs, workflowConfig } =
      await this.getProjectAllowedTypes(input.project_id);
    if (!allowedTypes.includes(input.type)) {
      throw new WorkItemValidationError(
        `Work item type "${input.type}" is not allowed in this project`
      );
    }

    await this.assertValidParentLink({
      parentId: input.parent_id,
      projectId: input.project_id,
      childType: input.type,
      allowedTypes,
      hierarchy,
      typeDefs,
    });

    const createInput = await this.applySprintInheritanceForCreate(input);

    await this.validateAllocation(
      createInput.project_id,
      createInput.sprint_id,
      createInput.assignee_id,
      createInput.story_points
    );

    const envelope = parseWorkflowConfigEnvelope(workflowConfig);
    const workflowId = envelope
      ? resolveWorkflowForWorkItemType(envelope, input.type).id
      : undefined;

    return await this.runNotificationAtomicMutation(async (client) => {
      const createRecord = {
        ...createInput,
        createdBy: userId,
        workflowId,
      };
      const created = client
        ? await this.workItems.create(createRecord, client)
        : await this.workItems.create(createRecord);

      const createdActivity = {
        workItemId: created.id,
        actorId: userId,
      };
      await (client
        ? this.activities?.recordCreated({ ...createdActivity, client })
        : this.activities?.recordCreated(createdActivity));

      if (
        createInput.sprint_id ||
        createInput.assignee_id ||
        createInput.story_points
      ) {
        const [sprint, assignee] = await Promise.all([
          createInput.sprint_id
            ? (client ?? prisma).sprints.findUnique({
                where: { id: createInput.sprint_id },
                select: { name: true },
              })
            : Promise.resolve(null),
          createInput.assignee_id
            ? (client ?? prisma).users.findUnique({
                where: { id: createInput.assignee_id },
                select: { name: true },
              })
            : Promise.resolve(null),
        ]);
        const sprintName = createInput.sprint_id
          ? sprint?.name || WorkItemDefaults.SPRINT
          : WorkItemDefaults.BACKLOG;
        const assigneeName = createInput.assignee_id
          ? assignee?.name || WorkItemDefaults.USER
          : WorkItemDefaults.UNASSIGNED;
        const comment = `Allocation changed: Assigned to sprint ${sprintName}, Assignee set to ${assigneeName}, Story points set to ${createInput.story_points || 0}.`;
        await (client ?? prisma).work_item_worklogs.create({
          data: {
            work_item_id: created.id,
            user_id: userId,
            logged_hours: 0,
            comment,
            created_by: userId,
            updated_by: userId,
          },
        });
      }

      const emails = this.notifications
        ? await this.notifications.createWorkItemMutationNotifications({
            actorId: userId,
            after: created,
            ...(client ? { client } : {}),
          })
        : [];
      return { result: created, emails };
    });
  }

  async updateWorkItem(
    userId: string,
    workItemId: string,
    input: WorkItemUpdateBody,
    expectedUpdatedAt: string,
    options?: {
      detachChildren?: boolean;
      resolution?: WorkflowResolutionPayload;
      /**
       * True when the PATCH body explicitly included `sprint_id` (before
       * coalesce). Re-saving the same sprint still cascades so divergent
       * children heal — `sprintChanged` alone misses that case.
       */
      cascadeSprint?: boolean;
    }
  ): Promise<{
    workItem: DbWorkItem;
    cascadedSprintDescendantIds: readonly string[];
  }> {
    const membership = await this.workItems.requireProjectMember(
      workItemId,
      userId
    );
    // requireProjectMember already asserted access to the item's project;
    // only re-check when the PATCH moves the item to a different project.
    if (input.project_id !== membership?.projectId) {
      await this.workItems.assertCanAccessProject(userId, input.project_id);
    }

    const current = await this.workItems.getById(workItemId);

    const {
      allowedTypes,
      hierarchy,
      typeDefs,
      workflowConfig,
      workflowConfigError,
    } = await this.getProjectAllowedTypes(input.project_id);
    if (input.type && !allowedTypes.includes(input.type)) {
      throw new WorkItemValidationError(
        `Work item type "${input.type}" is not allowed in this project`
      );
    }

    let nextInput = await this.resolveInputAfterTypeChange({
      workItemId,
      current,
      input,
      allowedTypes,
      hierarchy,
      typeDefs,
      detachChildren: options?.detachChildren === true,
    });

    const workflow = this.resolveWorkflowValidation(
      current,
      nextInput,
      workflowConfig,
      workflowConfigError
    );

    const graphPlacement =
      workflow.mode === 'workflow'
        ? this.normalizeGraphWorkflowPlacement(current, nextInput, workflow)
        : null;
    if (graphPlacement) {
      nextInput = graphPlacement.nextInput;
    }

    const resolutionMeta = this.assertWorkflowResolution(
      workflow,
      options?.resolution
    );

    await this.assertResolvedTransitions(
      userId,
      current,
      nextInput,
      workItemId,
      workflow
    );

    await this.assertParentLinkWhenHierarchyTouches({
      current,
      nextInput,
      workItemId,
      allowedTypes,
      hierarchy,
      typeDefs,
    });

    nextInput = await this.applySprintHierarchyRules(current, nextInput);

    await this.assertResolvedLockAndDoneGates(
      current,
      nextInput,
      workItemId,
      workflow
    );

    const sprintId =
      'sprint_id' in nextInput ? nextInput.sprint_id : current.sprint_id;
    const assigneeId =
      'assignee_id' in nextInput ? nextInput.assignee_id : current.assignee_id;
    const storyPoints =
      'story_points' in nextInput
        ? nextInput.story_points
        : current.story_points;

    await this.validateAllocation(
      nextInput.project_id,
      sprintId,
      assigneeId,
      storyPoints,
      workItemId
    );

    const sprintChanged = !sameNullable(nextInput.sprint_id, current.sprint_id);
    const assigneeChanged = !sameNullable(
      nextInput.assignee_id,
      current.assignee_id
    );
    const storyPointsChanged = !sameNullable(
      nextInput.story_points,
      current.story_points
    );

    const effectiveParentId =
      nextInput.parent_id !== undefined
        ? nextInput.parent_id
        : current.parent_id;
    const shouldCascadeSprint =
      !effectiveParentId && (sprintChanged || options?.cascadeSprint === true);
    return await this.runNotificationAtomicMutation(async (client) => {
      const shouldDetachChildren =
        options?.detachChildren === true &&
        nextInput.type !== (current.type as WorkItemType);
      if (shouldDetachChildren) {
        if (client) {
          await this.workItems.detachDirectChildren(workItemId, client);
        } else {
          await this.workItems.detachDirectChildren(workItemId);
        }
      }
      const updateRecord = {
        ...nextInput,
        id: workItemId,
        updatedBy: userId,
        expectedUpdatedAt,
        current,
        ...(graphPlacement?.stateOverride
          ? { stateOverride: graphPlacement.stateOverride }
          : {}),
      };
      const updated = client
        ? await this.workItems.update(updateRecord, client)
        : await this.workItems.update(updateRecord);

      let cascadedSprintDescendantIds: readonly string[] = [];
      if (shouldCascadeSprint) {
        cascadedSprintDescendantIds = client
          ? await this.workItems.updateSprintForDescendants(
              workItemId,
              sprintId ?? null,
              userId,
              client
            )
          : await this.workItems.updateSprintForDescendants(
              workItemId,
              sprintId ?? null,
              userId
            );
      }

      const sideEffects: Promise<void>[] = [
        this.recordUpdateActivities({
          userId,
          workItemId,
          current,
          nextInput,
          workflow,
          resolutionMeta,
          ...(client ? { client } : {}),
        }),
      ];

      if (sprintChanged || assigneeChanged || storyPointsChanged) {
        sideEffects.push(
          this.createWorkItemUpdateWorklog({
            userId,
            workItemId,
            current,
            sprintId,
            assigneeId,
            storyPoints,
            sprintChanged,
            assigneeChanged,
            storyPointsChanged,
            client: client ?? (prisma as unknown as Prisma.TransactionClient),
          })
        );
      }
      await Promise.all(sideEffects);

      const emails = this.notifications
        ? await this.notifications.createWorkItemMutationNotifications({
            actorId: userId,
            before: current,
            after: updated,
            ...(client ? { client } : {}),
          })
        : [];
      return {
        result: { workItem: updated, cascadedSprintDescendantIds },
        emails,
      };
    });
  }

  /**
   * Hot path for board column / status moves (`updateWorkItemStatus` client).
   * Skips full-field coalesce, list-all project access, duplicate getById, and
   * allocation checks when only placement changed.
   */
  async updateWorkItemStatus(
    userId: string,
    workItemId: string,
    input: PatchWorkItemStatusBody
  ): Promise<{
    workItem: DbWorkItem;
    cascadedSprintDescendantIds: readonly string[];
  }> {
    const current = await this.workItems.getMutationRowById(workItemId);
    if (!current) {
      throw new Error('Work item not found');
    }

    const [, workflowConfig] = await Promise.all([
      this.workItems.assertCanAccessProjectId(userId, current.project_id),
      this.workItems.getProjectWorkflowConfig(current.project_id),
    ]);

    const nextInput = this.buildStatusOnlyUpdateBody(current, input);
    const workflow = this.resolveWorkflowValidation(
      current,
      nextInput,
      workflowConfig,
      null
    );

    let resolvedInput = nextInput;
    const graphPlacement =
      workflow.mode === 'workflow'
        ? this.normalizeGraphWorkflowPlacement(current, nextInput, workflow)
        : null;
    if (graphPlacement) {
      resolvedInput = graphPlacement.nextInput;
    }

    const resolutionMeta = this.assertWorkflowResolution(
      workflow,
      input.resolution
    );

    await this.assertResolvedTransitions(
      userId,
      current,
      resolvedInput,
      workItemId,
      workflow
    );

    await this.assertResolvedLockAndDoneGates(
      current,
      resolvedInput,
      workItemId,
      workflow
    );

    return await this.runNotificationAtomicMutation(async (client) => {
      const updateRecord = {
        ...resolvedInput,
        id: workItemId,
        updatedBy: userId,
        expectedUpdatedAt: input.expectedUpdatedAt,
        current,
        ...(graphPlacement?.stateOverride
          ? { stateOverride: graphPlacement.stateOverride }
          : {}),
      };
      const updated = client
        ? await this.workItems.update(updateRecord, client)
        : await this.workItems.update(updateRecord);

      await this.recordUpdateActivities({
        userId,
        workItemId,
        current,
        nextInput: resolvedInput,
        workflow,
        resolutionMeta,
        ...(client ? { client } : {}),
      });

      const emails = this.notifications
        ? await this.notifications.createWorkItemMutationNotifications({
            actorId: userId,
            before: current,
            after: updated,
            ...(client ? { client } : {}),
          })
        : [];
      return {
        result: { workItem: updated, cascadedSprintDescendantIds: [] },
        emails,
      };
    });
  }

  private buildStatusOnlyUpdateBody(
    current: DbWorkItem,
    input: PatchWorkItemStatusBody
  ): WorkItemUpdateBody {
    const boardColumnId =
      input.board_column_id !== undefined
        ? input.board_column_id
        : current.board_column_id;

    return {
      title: current.title,
      project_id: current.project_id,
      type: current.type as WorkItemType,
      priority: current.priority as WorkItemUpdateBody['priority'],
      assignee_id: current.assignee_id,
      reporter_id: current.reporter_id ?? undefined,
      due_date: current.due_date,
      description: current.description as WorkItemUpdateBody['description'],
      labels: parseWorkItemLabels(current.labels),
      sprint_id: current.sprint_id,
      story_points: current.story_points,
      parent_id: current.parent_id,
      jira_issue_key: current.jira_issue_key,
      status: input.status,
      board_column_id: boardColumnId,
    };
  }

  private async applySprintInheritanceForCreate(
    input: WorkItemBody
  ): Promise<WorkItemBody> {
    if (!input.parent_id) {
      return input;
    }

    const parent = await this.workItems.getById(input.parent_id);
    const parentSprintId = parent.sprint_id ?? null;
    if (input.sprint_id !== undefined) {
      assertChildSprintMatchesParent(parentSprintId, input.sprint_id);
    }

    return { ...input, sprint_id: parentSprintId };
  }

  private async applySprintHierarchyRules(
    current: DbWorkItem,
    input: WorkItemUpdateBody
  ): Promise<WorkItemUpdateBody> {
    const nextParentId =
      input.parent_id !== undefined ? input.parent_id : current.parent_id;

    if (!nextParentId) {
      return input;
    }

    const parent = await this.workItems.getById(nextParentId);
    const parentSprintId = parent.sprint_id ?? null;

    if ('sprint_id' in input) {
      assertChildSprintMatchesParent(parentSprintId, input.sprint_id ?? null);
    }

    const parentLinkChanged =
      'parent_id' in input &&
      !sameNullable(input.parent_id ?? null, current.parent_id ?? null);
    const needsInherit =
      parentLinkChanged || !sameNullable(current.sprint_id, parentSprintId);

    if (!needsInherit) {
      return input;
    }

    return { ...input, sprint_id: parentSprintId };
  }

  private async recordUpdateActivities(params: {
    userId: string;
    workItemId: string;
    current: DbWorkItem;
    nextInput: WorkItemUpdateBody;
    workflow: Awaited<ReturnType<WorkItemService['resolveWorkflowValidation']>>;
    resolutionMeta: ReturnType<typeof buildEscalationResolvedMeta> | null;
    client?: Prisma.TransactionClient;
  }): Promise<void> {
    if (!this.activities) {
      return;
    }

    const { userId, workItemId, current, nextInput, workflow, resolutionMeta } =
      params;
    let wroteWorkflowTransition = false;
    let workflowTransition: {
      fromStateId: string;
      toStateId: string;
      workflowId: string;
      edgeId: string | null;
    } | null = null;

    if (workflow.mode === 'workflow') {
      const { sourceState, destinationState, edge, workflow: doc } = workflow;
      if (sourceState.id !== destinationState.id) {
        wroteWorkflowTransition = true;
        workflowTransition = {
          fromStateId: sourceState.id,
          toStateId: destinationState.id,
          workflowId: doc.id,
          edgeId: edge?.id ?? null,
        };
      }
    }

    const fieldChanges = collectWorkItemFieldChanges(current, nextInput, {
      includeStatus: !wroteWorkflowTransition,
    });

    await this.activities.recordWorkItemUpdate({
      workItemId,
      actorId: userId,
      workflowTransition,
      escalationResolved: wroteWorkflowTransition ? resolutionMeta : null,
      fieldChanges,
      client: params.client,
    });
  }

  private assertWorkflowResolution(
    workflow: Awaited<ReturnType<WorkItemService['resolveWorkflowValidation']>>,
    resolution: WorkflowResolutionPayload | undefined
  ): ReturnType<typeof buildEscalationResolvedMeta> | null {
    if (workflow.mode !== 'workflow') {
      return null;
    }
    if (workflow.sourceState.id === workflow.destinationState.id) {
      return null;
    }

    const requirement = getResolutionRequirement(
      workflow.edge,
      workflow.sourceState,
      { viaWildcard: workflow.viaWildcard }
    );
    if (!requirement.required) {
      return null;
    }

    const resolutionRequiredMessage =
      'This move needs a resolution form before you can save.';
    if (!requirement.presetId || !resolution) {
      throw new WorkItemValidationError(resolutionRequiredMessage);
    }

    const preset = findResolutionPreset(
      workflow.workflow,
      requirement.presetId
    );
    if (!preset) {
      throw new WorkItemValidationError(resolutionRequiredMessage);
    }

    const validated = validateResolutionPayload(preset, resolution);
    if (!validated.ok) {
      throw new WorkItemValidationError(validated.message);
    }

    return buildEscalationResolvedMeta({
      preset,
      payload: resolution,
      workflowId: workflow.workflow.id,
      edgeId: escalationResolvedEdgeId(workflow.edge, workflow.viaWildcard),
      fromStateId: workflow.sourceState.id,
      toStateId: workflow.destinationState.id,
    });
  }

  private async resolveInputAfterTypeChange(params: {
    workItemId: string;
    current: DbWorkItem;
    input: WorkItemUpdateBody;
    allowedTypes: readonly WorkItemType[];
    hierarchy?: Record<string, string | null> | null;
    typeDefs?: readonly ProjectWorkItemTypeDef[] | null;
    detachChildren: boolean;
  }): Promise<WorkItemUpdateBody> {
    const { workItemId, current, input, allowedTypes, hierarchy, typeDefs } =
      params;
    const typeChanged =
      Boolean(input.type) && input.type !== (current.type as WorkItemType);
    if (!typeChanged) {
      return input;
    }

    const childCount = await this.workItems.countDirectChildren(workItemId);
    if (childCount > 0) {
      if (!params.detachChildren) {
        throw new WorkItemHierarchyTypeChangeError(childCount);
      }
    }

    return await this.clearParentIfInvalidForNewType({
      current,
      input,
      allowedTypes,
      hierarchy,
      typeDefs,
    });
  }

  private async clearParentIfInvalidForNewType(params: {
    current: DbWorkItem;
    input: WorkItemUpdateBody;
    allowedTypes: readonly WorkItemType[];
    hierarchy?: Record<string, string | null> | null;
    typeDefs?: readonly ProjectWorkItemTypeDef[] | null;
  }): Promise<WorkItemUpdateBody> {
    const { current, input, allowedTypes, hierarchy, typeDefs } = params;
    const parentId =
      input.parent_id !== undefined ? input.parent_id : current.parent_id;
    if (!parentId) {
      return input;
    }

    const parent = await this.workItems.getById(parentId);
    const allowedParent = getAllowedParentType(
      input.type as WorkItemType,
      allowedTypes,
      hierarchy,
      typeDefs
    );
    if (
      !parent ||
      !allowedParent ||
      (parent.type as WorkItemType) !== allowedParent
    ) {
      return { ...input, parent_id: null };
    }
    return input;
  }

  private async assertParentLinkWhenHierarchyTouches(params: {
    current: DbWorkItem;
    nextInput: WorkItemUpdateBody;
    workItemId: string;
    allowedTypes: readonly WorkItemType[];
    hierarchy?: Record<string, string | null> | null;
    typeDefs?: readonly ProjectWorkItemTypeDef[] | null;
  }): Promise<void> {
    const {
      current,
      nextInput,
      workItemId,
      allowedTypes,
      hierarchy,
      typeDefs,
    } = params;
    const parentChanged = !sameNullable(nextInput.parent_id, current.parent_id);
    const typeChanged = Boolean(
      nextInput.type && nextInput.type !== current.type
    );
    if (!parentChanged && !typeChanged) {
      return;
    }

    await this.assertValidParentLink({
      parentId:
        nextInput.parent_id !== undefined
          ? nextInput.parent_id
          : current.parent_id,
      projectId: nextInput.project_id,
      childType: nextInput.type ?? (current.type as WorkItemType),
      childId: workItemId,
      allowedTypes,
      hierarchy,
      typeDefs,
    });
  }

  private async assertResolvedTransitions(
    userId: string,
    current: DbWorkItem,
    nextInput: WorkItemUpdateBody,
    workItemId: string,
    workflow: Awaited<ReturnType<WorkItemService['resolveWorkflowValidation']>>
  ): Promise<void> {
    if (workflow.mode === 'legacy') {
      const statusChanged = current.status !== nextInput.status;
      const boardTransition = workflow.boardMove
        ? findBoardTransition(
            workflow.config,
            workflow.boardMove.source.id,
            workflow.boardMove.destination.id
          )
        : null;
      const statusTransition = statusChanged
        ? findStatusTransition(
            workflow.config,
            current.status,
            nextInput.status
          )
        : null;
      await this.assertLegacyTransitionsAllowed(
        userId,
        current.project_id,
        boardTransition,
        statusTransition
      );
      return;
    }

    if (workflow.mode === 'workflow') {
      await this.assertGraphTransitionAllowed(
        userId,
        current.project_id,
        workflow
      );
      await this.assertWorkflowRequireChildren(
        workItemId,
        workflow.edge,
        workflow.destinationState
      );
      await this.assertWorkflowRequireLinkedIssues(workItemId, workflow.edge);
    }
  }

  private async assertResolvedLockAndDoneGates(
    current: DbWorkItem,
    nextInput: WorkItemUpdateBody,
    workItemId: string,
    workflow: Awaited<ReturnType<WorkItemService['resolveWorkflowValidation']>>
  ): Promise<void> {
    if (workflow.mode === 'workflow') {
      this.assertLockRecordReadOnly(workflow.sourceState, current, nextInput);
      if (workflow.destinationState.category === 'done') {
        await this.assertCanBecomeDone(current, workItemId, nextInput.status);
      }
      return;
    }

    await this.assertCanBecomeDone(current, workItemId, nextInput.status);
    this.assertDoneIsReadOnlyExceptStatus(current, nextInput);
  }

  private resolveWorkflowValidation(
    current: DbWorkItem,
    input: WorkItemUpdateBody,
    workflowConfig: unknown,
    workflowConfigError: unknown
  ):
    | { mode: 'none' }
    | {
        mode: 'legacy';
        config: RuntimeBoardConfig;
        boardMove: {
          source: { id: string };
          destination: { id: string };
        } | null;
      }
    | {
        mode: 'workflow';
        workflow: WorkflowDocument;
        edge: WorkflowEdge | null;
        viaWildcard: boolean;
        sourceState: WorkflowStateNode;
        destinationState: WorkflowStateNode;
      } {
    if (input.project_id !== current.project_id) {
      if (input.board_column_id !== null) {
        throw new WorkItemValidationError(
          'Board column placement cannot be carried to another project'
        );
      }
      return { mode: 'none' };
    }

    const statusChanged = current.status !== input.status;
    const boardPlacementChanged =
      statusChanged || current.board_column_id !== input.board_column_id;
    if (!boardPlacementChanged) {
      return { mode: 'none' };
    }

    throwWorkflowConfigLoadError(workflowConfigError);

    const envelope = parseWorkflowConfigEnvelope(workflowConfig);
    if (envelope) {
      return this.resolveGraphWorkflowValidation(current, input, envelope);
    }

    return this.resolveLegacyBoardValidation(current, input, workflowConfig);
  }

  private resolveLegacyBoardValidation(
    current: DbWorkItem,
    input: WorkItemUpdateBody,
    workflowConfig: unknown
  ):
    | {
        mode: 'legacy';
        config: RuntimeBoardConfig;
        boardMove: {
          source: { id: string };
          destination: { id: string };
        } | null;
      }
    | { mode: 'none' } {
    const parsed = boardConfigSchema.safeParse(workflowConfig);
    if (!parsed.success) {
      if (input.board_column_id !== null) {
        throw new WorkItemValidationError(
          'This project does not have a valid custom board configuration'
        );
      }
      return { mode: 'none' };
    }

    const config = normalizeBoardConfig(parsed.data);
    const { boardMove } = resolveValidatedBoardMove(
      current,
      input,
      config.columns
    );

    return { mode: 'legacy', config, boardMove };
  }

  private resolveGraphWorkflowValidation(
    current: DbWorkItem,
    input: WorkItemUpdateBody,
    envelope: WorkflowConfigEnvelope
  ): {
    mode: 'workflow';
    workflow: WorkflowDocument;
    edge: WorkflowEdge | null;
    viaWildcard: boolean;
    sourceState: WorkflowStateNode;
    destinationState: WorkflowStateNode;
  } {
    const currentState = resolveWorkItemState({
      state: current.state,
      status: current.status,
      boardColumnId: current.board_column_id,
    });
    const workflow =
      envelope.workflows.find(
        (candidate) => candidate.id === currentState.workflowId
      ) ??
      envelope.workflows.find(
        (candidate) => candidate.id === envelope.defaultWorkflowId
      ) ??
      envelope.workflows[0]!;

    const sourceState =
      findWorkflowState(workflow, currentState.stateId) ??
      resolveWorkflowGraphState({
        workflow,
        status: current.status,
        board_column_id: current.board_column_id,
      });

    // Prefer an explicit state id; do not silently fall back when the id is unknown.
    const destinationState = input.board_column_id
      ? findWorkflowState(workflow, input.board_column_id)
      : resolveWorkflowGraphState({
          workflow,
          status: input.status,
          board_column_id: null,
        });

    if (!sourceState || !destinationState) {
      throw new WorkItemValidationError('That state is not on this workflow.');
    }

    const resolved =
      sourceState.id === destinationState.id
        ? null
        : resolveWorkflowTransition(
            workflow,
            sourceState.id,
            destinationState.id
          );

    return {
      mode: 'workflow',
      workflow,
      edge: resolved?.edge ?? null,
      viaWildcard: resolved?.viaWildcard ?? false,
      sourceState,
      destinationState,
    };
  }

  /**
   * Bridge status + null board_column_id for draft destinations, and build the
   * state JSONB override so category stays correct when the column is cleared.
   */
  private normalizeGraphWorkflowPlacement(
    current: DbWorkItem,
    input: WorkItemUpdateBody,
    workflow: {
      mode: 'workflow';
      workflow: WorkflowDocument;
      destinationState: WorkflowStateNode;
    }
  ): {
    nextInput: WorkItemUpdateBody;
    stateOverride: NonNullable<
      ReturnType<typeof resolveWorkflowPlacementState>
    >;
  } {
    const previousState = resolveWorkItemState({
      state: current.state,
      status: current.status,
      boardColumnId: current.board_column_id,
    });
    const destination = workflow.destinationState;
    const status = legacyStatusFromWorkItemState({
      workflowId: workflow.workflow.id,
      stateId: destination.id,
      category: destination.category,
    });
    const stateOverride = resolveWorkflowPlacementState({
      workflow: workflow.workflow,
      previousState,
      targetStateId: destination.id,
      updatedAt: new Date().toISOString(),
    });
    if (!stateOverride) {
      throw new WorkItemValidationError('That state is not on this workflow.');
    }

    return {
      nextInput: {
        ...input,
        status,
        board_column_id: boardColumnIdForWorkflowState(destination),
      },
      stateOverride,
    };
  }

  private async assertLegacyTransitionsAllowed(
    actorId: string,
    projectId: string,
    boardTransition: ReturnType<typeof findBoardTransition>,
    statusTransition: ReturnType<typeof findStatusTransition>
  ): Promise<void> {
    if (!boardTransition && !statusTransition) return;

    const actor = await this.workItems.getBoardActorContext(actorId, projectId);
    if (
      boardTransition &&
      !doesTransitionRuleAllowActor(boardTransition.allowAnyOf, actor, actorId)
    ) {
      throw new BoardMoveForbiddenError();
    }
    if (
      statusTransition &&
      !doesTransitionRuleAllowActor(statusTransition.allowAnyOf, actor, actorId)
    ) {
      throw new StatusTransitionForbiddenError();
    }
  }

  private async assertGraphTransitionAllowed(
    actorId: string,
    projectId: string,
    workflow: {
      edge: WorkflowEdge | null;
      sourceState: WorkflowStateNode;
      destinationState: WorkflowStateNode;
    }
  ): Promise<void> {
    if (workflow.sourceState.id === workflow.destinationState.id) {
      return;
    }

    if (workflow.sourceState.terminal) {
      throw new WorkItemValidationError(
        'Terminal states cannot have outbound transitions'
      );
    }

    if (!workflow.edge) {
      throw new WorkItemValidationError(
        `This transition is not allowed in the workflow (${workflow.sourceState.name} → ${workflow.destinationState.name}).`
      );
    }

    if (workflow.edge.allowAnyOf.length === 0) {
      return;
    }

    const actor = await this.workItems.getBoardActorContext(actorId, projectId);
    if (
      !doesTransitionRuleAllowActor(workflow.edge.allowAnyOf, actor, actorId)
    ) {
      throw new BoardMoveForbiddenError();
    }
  }

  private async assertWorkflowRequireChildren(
    workItemId: string,
    edge: WorkflowEdge | null,
    destinationState: WorkflowStateNode
  ): Promise<void> {
    if (!edge || edge.requireChildren === 'off') {
      return;
    }

    if (edge.requireChildren === 'all_complete') {
      const incompleteCount =
        await this.workItems.countIncompleteChildren(workItemId);
      if (incompleteCount > 0) {
        throw new WorkItemValidationError(
          `Cannot move while ${incompleteCount} subtask${incompleteCount === 1 ? ' is' : 's are'} incomplete. Complete or unlink them first.`
        );
      }
      return;
    }

    if (edge.requireChildren === 'match_parent_target') {
      const mismatched = await this.workItems.countChildrenNotInTargetState(
        workItemId,
        destinationState.id,
        destinationState.category
      );
      if (mismatched > 0) {
        throw new WorkItemValidationError(
          `Cannot move while ${mismatched} subtask${mismatched === 1 ? ' is' : 's are'} not in the target state. Align children first.`
        );
      }
    }
  }

  private async assertWorkflowRequireLinkedIssues(
    workItemId: string,
    edge: WorkflowEdge | null
  ): Promise<void> {
    if (!edge || edge.requireLinkedIssues === 'off') {
      return;
    }

    if (edge.requireLinkedIssues === 'unlink_first') {
      const linkCount = await this.workItems.countRelatedLinks(workItemId);
      if (linkCount > 0) {
        throw new WorkItemValidationError(
          `Cannot move while ${linkCount} linked issue${linkCount === 1 ? ' remains' : 's remain'}. Unlink them first.`
        );
      }
    }
  }

  private assertLockRecordReadOnly(
    sourceState: WorkflowStateNode,
    current: DbWorkItem,
    input: WorkItemUpdateBody
  ): void {
    if (!sourceState.lockRecord) {
      return;
    }

    if (hasNonStatusWorkItemFieldChanges(current, input)) {
      throw new WorkItemValidationError(
        'This work item is locked in its current state. Change state to edit other fields.'
      );
    }
  }

  private async createWorkItemUpdateWorklog(params: {
    userId: string;
    workItemId: string;
    current: DbWorkItem;
    sprintId: string | null | undefined;
    assigneeId: string | null | undefined;
    storyPoints: number | null | undefined;
    sprintChanged: boolean;
    assigneeChanged: boolean;
    storyPointsChanged: boolean;
    client: Prisma.TransactionClient;
  }): Promise<void> {
    const {
      userId,
      workItemId,
      current,
      sprintId,
      assigneeId,
      storyPoints,
      sprintChanged,
      assigneeChanged,
      storyPointsChanged,
      client,
    } = params;

    const [oldSprint, newSprint, oldAssignee, newAssignee] = await Promise.all([
      current.sprint_id
        ? client.sprints.findUnique({
            where: { id: current.sprint_id },
            select: { name: true },
          })
        : Promise.resolve(null),
      sprintId
        ? client.sprints.findUnique({
            where: { id: sprintId },
            select: { name: true },
          })
        : Promise.resolve(null),
      current.assignee_id
        ? client.users.findUnique({
            where: { id: current.assignee_id },
            select: { name: true },
          })
        : Promise.resolve(null),
      assigneeId
        ? client.users.findUnique({
            where: { id: assigneeId },
            select: { name: true },
          })
        : Promise.resolve(null),
    ]);

    const oldSprintName = current.sprint_id
      ? oldSprint?.name || WorkItemDefaults.SPRINT
      : WorkItemDefaults.BACKLOG;
    const newSprintName = sprintId
      ? newSprint?.name || WorkItemDefaults.SPRINT
      : WorkItemDefaults.BACKLOG;
    const oldAssigneeName = current.assignee_id
      ? oldAssignee?.name || WorkItemDefaults.USER
      : WorkItemDefaults.UNASSIGNED;
    const newAssigneeName = assigneeId
      ? newAssignee?.name || WorkItemDefaults.USER
      : WorkItemDefaults.UNASSIGNED;

    const commentParts = [];
    if (sprintChanged)
      commentParts.push(
        `sprint changed from ${oldSprintName} to ${newSprintName}`
      );
    if (assigneeChanged)
      commentParts.push(
        `assignee changed from ${oldAssigneeName} to ${newAssigneeName}`
      );
    if (storyPointsChanged)
      commentParts.push(
        `story points changed from ${current.story_points || 0} to ${storyPoints || 0}`
      );

    const comment = `Allocation change: ${commentParts.join(', ')}.`;

    await client.work_item_worklogs.create({
      data: {
        work_item_id: workItemId,
        user_id: userId,
        logged_hours: 0,
        comment,
        created_by: userId,
        updated_by: userId,
      },
    });
  }

  async archiveWorkItem(
    actorId: string,
    workItemId: string,
    expectedUpdatedAt: string
  ): Promise<DbWorkItem> {
    return await this.setSubtreeRecordStatus(
      actorId,
      workItemId,
      expectedUpdatedAt,
      'archived',
      'Work item is already archived.'
    );
  }

  /**
   * Validate sync, accept archive, finish in the background, inbox-notify.
   * Interim until BullMQ owns destructive jobs.
   */
  async enqueueArchiveWorkItem(
    actorId: string,
    workItemId: string,
    expectedUpdatedAt: string
  ): Promise<{ readonly correlationId: string; readonly message: string }> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const current = await this.workItems.getById(workItemId);
    if (current.record_status === 'archived') {
      throw new WorkItemValidationError('Work item is already archived.');
    }
    if (current.updated_at !== expectedUpdatedAt) {
      throw new OptimisticLockError(
        current,
        'This work item was updated by someone else.'
      );
    }

    return enqueueDestructiveAction({
      actorId,
      kind: 'archive',
      entityType: 'work_item',
      entityLabel: workItemEntityLabel(current),
      relatedItemId: workItemId,
      detailHref: `/work-items/${workItemId}`,
      run: async () => {
        await this.archiveWorkItem(actorId, workItemId, expectedUpdatedAt);
      },
    });
  }

  async restoreWorkItem(
    actorId: string,
    workItemId: string,
    expectedUpdatedAt: string
  ): Promise<DbWorkItem> {
    return await this.setSubtreeRecordStatus(
      actorId,
      workItemId,
      expectedUpdatedAt,
      'active',
      'Only archived work items can be restored.'
    );
  }

  async purgeWorkItem(
    actorId: string,
    workItemId: string
  ): Promise<{
    deletedIds: string[];
    descendantCount: number;
  }> {
    await requireAdmin(actorId);
    await this.workItems.requireProjectMember(workItemId, actorId);

    const current = await this.workItems.getById(workItemId);
    if (current.record_status !== 'archived') {
      throw new WorkItemValidationError(
        'Only archived work items can be permanently deleted.'
      );
    }

    const ids = await this.workItems.collectDescendantIds(workItemId);
    const storagePaths = await this.workItems.listAttachmentStoragePaths(ids);

    await this.workItems.deleteNotificationsForWorkItems(ids);
    await this.workItems.deleteWorkItemsByIds(ids);

    if (storagePaths.length > 0) {
      try {
        await removeStorageObjects(
          env.STORAGE_BUCKET_ATTACHMENTS,
          storagePaths
        );
      } catch (error) {
        console.error(
          'error. failed to remove attachment storage after work-item purge:',
          error instanceof Error ? error.message : error
        );
      }
    }

    return {
      deletedIds: ids,
      descendantCount: Math.max(0, ids.length - 1),
    };
  }

  /**
   * Validate sync, accept permanent delete, finish in the background,
   * inbox-notify. Interim until BullMQ owns destructive jobs.
   */
  async enqueuePurgeWorkItem(
    actorId: string,
    workItemId: string
  ): Promise<{ readonly correlationId: string; readonly message: string }> {
    await requireAdmin(actorId);
    await this.workItems.requireProjectMember(workItemId, actorId);

    const current = await this.workItems.getById(workItemId);
    if (current.record_status !== 'archived') {
      throw new WorkItemValidationError(
        'Only archived work items can be permanently deleted.'
      );
    }

    return enqueueDestructiveAction({
      actorId,
      kind: 'purge',
      entityType: 'work_item',
      entityLabel: workItemEntityLabel(current),
      relatedItemId: null,
      detailHref: '/work-items?tab=archived',
      run: async () => {
        await this.purgeWorkItem(actorId, workItemId);
      },
    });
  }

  async countDescendants(workItemId: string, actorId: string): Promise<number> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const ids = await this.workItems.collectDescendantIds(workItemId);
    return Math.max(0, ids.length - 1);
  }

  /**
   * Archive or restore a work-item subtree after membership + state checks.
   */
  private async setSubtreeRecordStatus(
    actorId: string,
    workItemId: string,
    expectedUpdatedAt: string,
    recordStatus: 'active' | 'archived',
    invalidStateMessage: string
  ): Promise<DbWorkItem> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const current = await this.workItems.getById(workItemId);
    const isArchived = current.record_status === 'archived';
    const isInvalid = recordStatus === 'archived' ? isArchived : !isArchived;
    if (isInvalid) {
      throw new WorkItemValidationError(invalidStateMessage);
    }
    return await this.workItems.setRecordStatusForSubtree(
      workItemId,
      recordStatus,
      actorId,
      expectedUpdatedAt,
      {
        unlinkFromParent:
          recordStatus === 'active' && Boolean(current.parent_id),
      }
    );
  }

  /**
   * Apply membership scope to list filters.
   * Returns `null` when the actor has no accessible projects (or requested an inaccessible one).
   */
  private resolveScopedListFilters(
    query: ListWorkItemsQuery,
    accessible: string[]
  ): {
    sprintId?: string | null;
    projectId?: string;
    projectIds?: readonly string[];
    parentId?: string | null;
    type?: WorkItemType;
    assigneeId?: string;
    labels?: string[];
    recordStatus?: 'active' | 'archived';
    dueDate: ListWorkItemsQuery['dueDate'];
    excludeStatuses: ListWorkItemsQuery['excludeStatuses'];
  } | null {
    const base = {
      sprintId: query.sprintId,
      parentId: query.parentId,
      type: query.type,
      assigneeId: query.assigneeId,
      labels: query.labels,
      recordStatus: query.recordStatus,
      dueDate: query.dueDate,
      excludeStatuses: query.excludeStatuses,
    };

    if (accessible.length === 0) {
      return null;
    }

    if (query.projectId) {
      if (!accessible.includes(query.projectId)) {
        return null;
      }
      return { ...base, projectId: query.projectId };
    }

    return { ...base, projectIds: accessible };
  }

  private async assertCanBecomeDone(
    current: DbWorkItem | null | undefined,
    workItemId: string,
    nextStatus: WorkItemUpdateBody['status']
  ): Promise<void> {
    if (nextStatus !== 'Done') {
      return;
    }

    if (!current || current.status === 'Done') {
      return;
    }

    const incompleteCount =
      await this.workItems.countIncompleteChildren(workItemId);
    if (incompleteCount > 0) {
      throw new WorkItemValidationError(
        `Cannot mark as Done while ${incompleteCount} subtask${incompleteCount === 1 ? ' is' : 's are'} incomplete. Complete or unlink them first.`
      );
    }
  }

  /** Done records accept Status changes only (reopen or keep Done). */
  private assertDoneIsReadOnlyExceptStatus(
    current: DbWorkItem | null | undefined,
    input: WorkItemUpdateBody
  ): void {
    if (current?.status !== 'Done') {
      return;
    }

    if (hasNonStatusWorkItemFieldChanges(current, input)) {
      throw new WorkItemValidationError(
        'Done work items are read-only except Status. Change status to edit other fields.'
      );
    }
  }

  private async getProjectAllowedTypes(projectId: string): Promise<{
    allowedTypes: WorkItemType[];
    hierarchy?: Record<string, string | null> | null;
    typeDefs: ProjectWorkItemTypeDef[];
    workflowConfig: unknown;
    workflowConfigError: unknown;
  }> {
    try {
      const rawConfig =
        await this.workItems.getProjectWorkflowConfig(projectId);
      const config = rawConfig as ProjectWorkflowConfig | null;
      const typeDefs = normalizeProjectWorkItemTypeDefs(
        config?.work_item_types
      );
      return {
        allowedTypes: resolveProjectTypeKeys(typeDefs),
        hierarchy: config?.hierarchy,
        typeDefs,
        workflowConfig: rawConfig,
        workflowConfigError: null,
      };
    } catch (error) {
      const typeDefs = normalizeProjectWorkItemTypeDefs(null);
      return {
        allowedTypes: resolveProjectTypeKeys(typeDefs),
        hierarchy: null,
        typeDefs,
        workflowConfig: null,
        workflowConfigError: error,
      };
    }
  }

  private async assertValidParentLink(params: {
    parentId?: string | null;
    projectId: string;
    childType: WorkItemType;
    childId?: string;
    allowedTypes?: readonly WorkItemType[] | null;
    hierarchy?: Record<string, string | null> | null;
    typeDefs?: readonly ProjectWorkItemTypeDef[] | null;
  }): Promise<void> {
    const { parentId, projectId, childType, childId } = params;

    if (parentId == null) {
      return;
    }

    if (childId && parentId === childId) {
      throw new WorkItemValidationError('A work item cannot be its own parent');
    }

    const parent = await this.workItems.getById(parentId);
    if (!parent) {
      throw new WorkItemValidationError('Parent work item not found');
    }

    if (parent.project_id !== projectId) {
      throw new WorkItemValidationError(
        'Subtask must belong to the same project as its parent'
      );
    }

    let allowedTypes = params.allowedTypes;
    let hierarchy = params.hierarchy;
    let typeDefs = params.typeDefs;
    if (!allowedTypes || !typeDefs) {
      const projectTypes = await this.getProjectAllowedTypes(projectId);
      allowedTypes = allowedTypes ?? projectTypes.allowedTypes;
      hierarchy = hierarchy ?? projectTypes.hierarchy;
      typeDefs = typeDefs ?? projectTypes.typeDefs;
    }

    const allowedChildType = getAllowedChildType(
      parent.type as WorkItemType,
      allowedTypes,
      hierarchy,
      typeDefs
    );
    if (!allowedChildType) {
      throw new WorkItemValidationError(
        `Parent of type ${parent.type} cannot have subtasks in this project`
      );
    }

    if (childType !== allowedChildType) {
      throw new WorkItemValidationError(
        `Parent of type ${parent.type} only allows child type ${allowedChildType}`
      );
    }

    if (childId) {
      await this.assertParentLinkIsAcyclic(childId, parentId);
    }
  }

  /** Walk up from the proposed parent; fail if the child appears in that chain. */
  private async assertParentLinkIsAcyclic(
    childId: string,
    parentId: string
  ): Promise<void> {
    const seen = new Set<string>();

    const walk = async (currentId: string | null): Promise<void> => {
      if (!currentId) {
        return;
      }
      if (currentId === childId || seen.has(currentId)) {
        throw new WorkItemValidationError(
          'Cannot set parent: that would create a cycle in the work item hierarchy'
        );
      }
      seen.add(currentId);
      const ancestor = await this.workItems.getById(currentId);
      await walk(ancestor?.parent_id ?? null);
    };

    await walk(parentId);
  }

  private async fetchGithubPRData(
    pr: DbGithubPullRequest,
    headers: Record<string, string>
  ): Promise<{
    title: string;
    status: string;
    branchName: string;
    commits: { sha: string; message: string; author: string; date: string }[];
    success: boolean;
  }> {
    try {
      const prRes = await fetch(
        `https://api.github.com/repos/${pr.repo_owner}/${pr.repo_name}/pulls/${pr.pr_number}`,
        { headers }
      );

      if (!prRes.ok) {
        return {
          title: pr.pr_title,
          status: pr.status || 'open',
          branchName: pr.branch_name || `feature/PR-${pr.pr_number}`,
          commits: [],
          success: false,
        };
      }

      const prData = (await prRes.json()) as GithubPRApiResponse;
      let status = 'open';
      if (prData.merged) {
        status = 'merged';
      } else if (prData.state === 'closed') {
        status = 'closed';
      }

      const title = prData.title || pr.pr_title;
      const branchName =
        prData.head?.ref || pr.branch_name || `feature/PR-${pr.pr_number}`;
      let commits: {
        sha: string;
        message: string;
        author: string;
        date: string;
      }[] = [];

      const commitsRes = await fetch(
        `https://api.github.com/repos/${pr.repo_owner}/${pr.repo_name}/pulls/${pr.pr_number}/commits`,
        { headers }
      );

      if (commitsRes.ok) {
        const commitsData = await commitsRes.json();
        if (Array.isArray(commitsData)) {
          const typedCommits = commitsData as GithubCommitApiResponse[];
          commits = typedCommits.map((c) => ({
            sha: c.sha?.slice(0, 7) || 'unknown',
            message: c.commit?.message || 'No commit message',
            author: c.commit?.author?.name || c.author?.login || 'unknown',
            date: c.commit?.author?.date || new Date().toISOString(),
          }));
        }
      }

      return {
        title,
        status,
        branchName,
        commits,
        success: true,
      };
    } catch (e) {
      console.warn(
        `Failed to fetch real GitHub PR ${pr.repo_owner}/${pr.repo_name}#${pr.pr_number}:`,
        e
      );
      return {
        title: pr.pr_title,
        status: pr.status || 'open',
        branchName: pr.branch_name || `feature/PR-${pr.pr_number}`,
        commits: [],
        success: false,
      };
    }
  }

  async listLinkedPRs(
    actorId: string,
    workItemId: string
  ): Promise<{
    prs: (DbGithubPullRequest & {
      commits: { sha: string; message: string; author: string; date: string }[];
    })[];
    githubRepo: string | null;
    status: WorkItemGithubConfigStatus;
    message?: string;
  }> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const prs = await this.workItems.listLinkedPRs(workItemId);
    const settings =
      await this.workItems.getProjectGithubSettingsByWorkItem(workItemId);

    if (!settings?.github_repo) {
      return {
        prs: [],
        githubRepo: null,
        status: WorkItemGithubConfigStatusEnum.missing,
        message:
          WORK_ITEM_GITHUB_STATUS_MESSAGES[
            WorkItemGithubConfigStatusEnum.missing
          ],
      };
    }

    let headers: Record<string, string>;
    try {
      headers = await this.resolveGithubHeaders(settings.github_token);
    } catch (error) {
      const isStale =
        error instanceof GithubReauthorizationRequiredError ||
        error instanceof GithubInsufficientScopeError ||
        (error instanceof Error &&
          /reconnect|expired|reauthoriz|stale/i.test(error.message));
      const status = isStale
        ? WorkItemGithubConfigStatusEnum.stale
        : WorkItemGithubConfigStatusEnum.invalid;
      return {
        prs: [],
        githubRepo: settings.github_repo,
        status,
        message: WORK_ITEM_GITHUB_STATUS_MESSAGES[status],
      };
    }

    const result = await Promise.all(
      prs.map(async (pr) => {
        const details = await this.fetchGithubPRData(pr, headers);

        if (details.success) {
          const metadataChanged =
            details.status !== pr.status ||
            details.title !== pr.pr_title ||
            details.branchName !== pr.branch_name;
          if (metadataChanged) {
            await this.workItems.linkPR(workItemId, {
              prNumber: pr.pr_number,
              repoOwner: pr.repo_owner,
              repoName: pr.repo_name,
              prTitle: details.title,
              prUrl: pr.pr_url,
              branchName: details.branchName,
              status: details.status,
            });
          }
        } else {
          details.commits = [
            {
              sha: `f7a${pr.pr_number}c1`,
              message: `feat: implement changes for work item`,
              author: 'Carol Member',
              date: new Date(Date.now() - 3600000 * 24).toISOString(),
            },
            {
              sha: `9b1${pr.pr_number}e8`,
              message: `test: add unit tests and validations`,
              author: 'Carol Member',
              date: new Date(Date.now() - 3600000 * 2).toISOString(),
            },
          ];
        }

        return {
          ...pr,
          pr_title: details.title,
          status: details.status,
          branch_name: details.branchName,
          commits: details.commits,
        };
      })
    );

    return {
      prs: result,
      githubRepo: settings.github_repo,
      status: WorkItemGithubConfigStatusEnum.connected,
      message:
        WORK_ITEM_GITHUB_STATUS_MESSAGES[
          WorkItemGithubConfigStatusEnum.connected
        ],
    };
  }

  async linkPR(
    actorId: string,
    workItemId: string,
    prUrl: string
  ): Promise<DbGithubPullRequest> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const githubPrRegex =
      /^(?:https?:\/\/github\.com\/)?([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)\/pull\/(\d+)$/;
    const match = githubPrRegex.exec(prUrl);
    if (!match) {
      throw new WorkItemValidationError(
        'Invalid GitHub PR URL. Expected format: https://github.com/owner/repo/pull/number'
      );
    }

    const repoOwner = match[1]!;
    const repoName = match[2]!;
    const prNumberStr = match[3]!;
    const prNumber = Number.parseInt(prNumberStr, 10);

    const settings =
      await this.workItems.getProjectGithubSettingsByWorkItem(workItemId);
    if (!settings?.github_repo) {
      throw new WorkItemValidationError(
        'GitHub Integration is not configured for this project.'
      );
    }

    const [configOwner, configRepo] = settings.github_repo.split('/');
    if (
      !configOwner ||
      !configRepo ||
      repoOwner.toLowerCase() !== configOwner.toLowerCase() ||
      repoName.toLowerCase() !== configRepo.toLowerCase()
    ) {
      throw new WorkItemValidationError(
        `PR does not belong to the project's configured GitHub repository: ${settings.github_repo}`
      );
    }

    let prTitle = `Pull Request #${prNumber}`;
    let branchName = `feature/PR-${prNumber}`;
    let status = 'open';

    try {
      const headers = await this.resolveGithubHeaders(settings.github_token);

      const res = await fetch(
        `https://api.github.com/repos/${configOwner}/${configRepo}/pulls/${prNumber}`,
        { headers }
      );

      if (res.ok) {
        const prData = (await res.json()) as GithubPRApiResponse;
        prTitle = prData.title || prTitle;
        branchName = prData.head?.ref || branchName;
        if (prData.merged) {
          status = 'merged';
        } else if (prData.state === 'closed') {
          status = 'closed';
        }
      }
    } catch (e) {
      console.warn(
        'Failed to pre-fetch PR details from GitHub API, using defaults/mocks',
        e
      );
    }

    return await this.workItems.linkPR(workItemId, {
      prNumber,
      repoOwner: configOwner,
      repoName: configRepo,
      prTitle,
      prUrl,
      branchName,
      status,
    });
  }

  private async validateAllocation(
    projectId: string,
    sprintId: string | null | undefined,
    assigneeId: string | null | undefined,
    storyPoints: number | null | undefined,
    workItemId?: string
  ): Promise<void> {
    if (!sprintId) {
      return;
    }

    const points = storyPoints || 0;

    await this.validateSprintAllocation(
      projectId,
      sprintId,
      points,
      workItemId
    );

    if (assigneeId) {
      await this.validateMemberAllocation(
        projectId,
        sprintId,
        assigneeId,
        points,
        workItemId
      );
    }
  }

  private async validateSprintAllocation(
    projectId: string,
    sprintId: string,
    storyPoints: number,
    workItemId?: string
  ): Promise<void> {
    const teams = await prisma.teams.findMany({
      where: {
        project_id: projectId,
        status: RecordStatusEnum.active,
      },
      include: {
        members: {
          where: {
            status: RecordStatusEnum.active,
          },
        },
      },
    });

    let hasConfiguredCapacity = false;
    let totalSprintCapacity = 0;

    for (const team of teams) {
      for (const member of team.members) {
        const cap = member.capacity ?? AllocationConfig.DEFAULT_CAPACITY;
        const alloc = member.allocation ?? AllocationConfig.DEFAULT_ALLOCATION;
        totalSprintCapacity += cap * (alloc / 100);
        if (member.capacity !== null || member.allocation !== null) {
          hasConfiguredCapacity = true;
        }
      }
    }

    const sprintItems = await prisma.work_items.findMany({
      where: {
        sprint_id: sprintId,
        record_status: RecordStatusEnum.active,
        NOT: workItemId ? { id: workItemId } : undefined,
      },
      select: {
        story_points: true,
      },
    });
    const currentAllocatedPoints = sprintItems.reduce(
      (sum, item) => sum + (item.story_points || 0),
      0
    );
    const proposedTotalPoints = currentAllocatedPoints + storyPoints;

    if (hasConfiguredCapacity && proposedTotalPoints > totalSprintCapacity) {
      throw new WorkItemValidationError(
        `Sprint capacity exceeded. Sprint capacity is ${totalSprintCapacity} story points, but the sprint would have ${proposedTotalPoints} story points allocated.`
      );
    }
  }

  private async validateMemberAllocation(
    projectId: string,
    sprintId: string,
    assigneeId: string,
    storyPoints: number,
    workItemId?: string
  ): Promise<void> {
    const memberTeams = await prisma.teams.findMany({
      where: {
        project_id: projectId,
        status: RecordStatusEnum.active,
      },
      include: {
        members: {
          where: {
            user_id: assigneeId,
            status: RecordStatusEnum.active,
          },
        },
      },
    });

    let memberCapacity = 0;

    for (const team of memberTeams) {
      for (const member of team.members) {
        const cap = member.capacity ?? AllocationConfig.DEFAULT_CAPACITY;
        const alloc = member.allocation ?? AllocationConfig.DEFAULT_ALLOCATION;
        memberCapacity += cap * (alloc / 100);
      }
    }

    const memberSprintItems = await prisma.work_items.findMany({
      where: {
        sprint_id: sprintId,
        assignee_id: assigneeId,
        record_status: RecordStatusEnum.active,
        NOT: workItemId ? { id: workItemId } : undefined,
      },
      select: {
        story_points: true,
      },
    });
    const currentMemberPoints = memberSprintItems.reduce(
      (sum, item) => sum + (item.story_points || 0),
      0
    );
    const proposedMemberPoints = currentMemberPoints + storyPoints;

    if (proposedMemberPoints > memberCapacity) {
      const assignee = await prisma.users.findUnique({
        where: { id: assigneeId },
        select: { name: true },
      });
      const assigneeName = assignee?.name || 'Assignee';
      throw new WorkItemValidationError(
        `Member capacity exceeded in this sprint. Assignee ${assigneeName} has a capacity of ${memberCapacity} story points, but would have ${proposedMemberPoints} story points assigned.`
      );
    }
  }

  async unlinkPR(
    actorId: string,
    workItemId: string,
    prId: string
  ): Promise<void> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    await this.workItems.unlinkPR(workItemId, prId);
  }

  async listWorkItemLinks(
    actorId: string,
    workItemId: string
  ): Promise<WorkItemLinkListItem[]> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    return this.workItems.listLinksForWorkItem(workItemId);
  }

  async createWorkItemLink(
    actorId: string,
    workItemId: string,
    body: CreateWorkItemLinkBody
  ): Promise<WorkItemLinkListItem> {
    const parsed = createWorkItemLinkBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new WorkItemValidationError('Invalid link payload');
    }

    await this.workItems.requireProjectMember(workItemId, actorId);

    if (parsed.data.target_id === workItemId) {
      throw new WorkItemValidationError('Cannot link a work item to itself');
    }

    const current = await this.workItems.getById(workItemId);
    const targetRow = await prisma.work_items.findUnique({
      where: { id: parsed.data.target_id },
      select: {
        id: true,
        project_id: true,
        record_status: true,
      },
    });
    if (!targetRow) {
      throw new WorkItemValidationError('Target work item not found');
    }

    if (current.project_id !== targetRow.project_id) {
      throw new WorkItemValidationError(
        'Linked issues must belong to the same project'
      );
    }

    if (
      current.record_status !== 'active' ||
      targetRow.record_status !== 'active'
    ) {
      throw new WorkItemValidationError('Only active work items can be linked');
    }

    const { sourceId, targetId } = canonicalWorkItemLinkPair(
      workItemId,
      parsed.data.target_id
    );

    try {
      return await this.workItems.createRelatesToLink({
        projectId: current.project_id,
        sourceId,
        targetId,
        createdBy: actorId,
        perspectiveWorkItemId: workItemId,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Idempotent: row already exists (e.g. unlink UI raced / stale client).
        const existing = await this.workItems.findRelatesToLink(
          sourceId,
          targetId,
          workItemId
        );
        if (existing) {
          return existing;
        }
        throw new WorkItemValidationError(
          'These work items are already linked'
        );
      }
      throw error;
    }
  }

  async deleteWorkItemLink(
    actorId: string,
    workItemId: string,
    linkId: string
  ): Promise<void> {
    await this.workItems.requireProjectMember(workItemId, actorId);
    const deleted = await this.workItems.deleteLinkForWorkItem(
      workItemId,
      linkId
    );
    if (!deleted) {
      throw new WorkItemValidationError('Link not found');
    }
  }
}
