import { Router } from 'express';
import multer, { type Multer } from 'multer';
import { z } from 'zod';
import {
  requireApiAuth,
  type AuthenticatedRequest,
} from '../../../middlewares/auth';
import {
  handleMultipartImageUpload,
  MAX_PUBLIC_IMAGE_BYTES,
} from '../../../lib/image-upload-route';
import {
  sendRouteMutationError,
  registerLockedStatusPatch,
} from '../../../lib/optimistic-lock';
import { jsonErrorFromCaught } from '../../../lib/http-error-status';
import {
  ProjectsService,
  ProjectTeamValidationError,
} from './projects.service';
import {
  createProjectSchema,
  projectLockActionSchema,
  updateProjectSchema,
  putWorkflowConfigSchema,
  forkWorkflowConfigSchema,
  importWorkflowConfigSchema,
  workflowIdParamActionSchema,
} from './projects.schemas';
import { withoutIntegrationSecrets } from './projects.repository';
import { WorkflowConfigError } from './workflow-config.errors';
import { type WorkItemBody } from '../work-items/work-items.schemas';
import type { WorkItemService } from '../work-items/work-items.service';
import { supabase } from '../../../lib/supabase';
import type { JiraService } from '../jira/jira.service';
import type { ParsedJiraIssue } from '../jira/jira.types';
import {
  listProjectsQuerySchema,
  ProjectStatusEnum,
  jiraImportConfigSchema,
  JiraImportActionEnum,
  type JiraImportConfig,
  type WorkItemType,
  WorkItemTypeEnum,
  buildDefaultProjectTypeDefs,
  mapToProjectWorkItemTypeKey,
  normalizeProjectWorkItemTypeDefs,
  type ProjectWorkItemTypeDef,
  jiraIssueKeyFromPmExternal,
} from '@repo/types';

const TYPE_STRING = 'string';

function firstQueryValue(value: unknown): string | undefined {
  if (typeof value === TYPE_STRING) {
    return value as string;
  }
  if (Array.isArray(value) && typeof value[0] === TYPE_STRING) {
    return value[0] as string;
  }
  return undefined;
}

function listProjectsQueryFromRequest(query: Record<string, unknown>) {
  return listProjectsQuerySchema.safeParse({
    page: firstQueryValue(query.page),
    limit: firstQueryValue(query.limit),
    status: firstQueryValue(query.status),
    search: firstQueryValue(query.search),
  });
}

async function loadExistingJiraKeys(projectId: string): Promise<Set<string>> {
  const { data: existingWorkItems } = await supabase
    .from('work_items')
    .select('pm_external')
    .eq('project_id', projectId)
    .not('pm_external', 'is', null);

  return new Set(
    (existingWorkItems || [])
      .map((item: { pm_external: unknown }) =>
        jiraIssueKeyFromPmExternal(item.pm_external)
      )
      .filter((key: string | null): key is string => Boolean(key))
  );
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return (
    /duplicate|unique|already exists/i.test(message) ||
    message.includes('23505')
  );
}

function sendWorkflowMutationError(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  error: unknown,
  fallbackMessage: string
): void {
  if (error instanceof WorkflowConfigError) {
    res.status(error.status).json({
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
      ...(error.details !== undefined ? { details: error.details } : {}),
    });
    return;
  }
  sendRouteMutationError(res, error, fallbackMessage);
}

export type ProjectsRouterDeps = {
  projectsService: ProjectsService;
  workItemService: Pick<WorkItemService, 'createWorkItem'>;
  jiraService: Pick<JiraService, 'fetchIssuesForProjectLink'>;
};

export function createProjectsRouter(deps: ProjectsRouterDeps) {
  const { projectsService, workItemService, jiraService } = deps;
  const projectsRouter: Router = Router();

  projectsRouter.get(
    '/',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = listProjectsQueryFromRequest(
        req.query as Record<string, unknown>
      );
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const result = await projectsService.listProjectsPaginated(
          parsed.data,
          req.userId!
        );
        res.json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to list projects';
        res.status(500).json({ error: message });
      }
    }
  );

  projectsRouter.get(
    '/:id',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res
          .status(400)
          .json({ data: null, error: 'Invalid project id' });
      }

      try {
        const project = await projectsService.getProjectDetail(
          parsedId.data,
          req.userId!
        );
        if (!project) {
          return res
            .status(404)
            .json({ data: null, error: 'Project not found' });
        }
        const sanitized = withoutIntegrationSecrets(project);
        res.json({ data: sanitized, error: null });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to get project';
        res.status(500).json({ data: null, error: message });
      }
    }
  );

  projectsRouter.get(
    '/:id/integrations-summary',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Invalid project id' });
      }

      try {
        const summary = await projectsService.getProjectIntegrationsSummary(
          parsedId.data,
          req.userId!
        );
        res.json({ summary });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Failed to load project integrations summary'
        );
        res.status(status).json({ error: message });
      }
    }
  );

  projectsRouter.get(
    '/:id/workflow-config',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      try {
        const result = await projectsService.getWorkflowConfig(id, req.userId!);
        res.json(result);
      } catch (error) {
        sendWorkflowMutationError(res, error, 'Failed to load workflow config');
      }
    }
  );

  projectsRouter.put(
    '/:id/workflow-config',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      const parsed = putWorkflowConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }
      try {
        const result = await projectsService.putWorkflowConfig(
          req.userId!,
          id,
          parsed.data.config,
          parsed.data.expectedUpdatedAt,
          parsed.data.stateRemaps
        );
        res.json(result);
      } catch (error) {
        sendWorkflowMutationError(res, error, 'Failed to save workflow config');
      }
    }
  );

  projectsRouter.post(
    '/:id/workflow-config/fork',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      const parsed = forkWorkflowConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }
      try {
        const { expectedUpdatedAt, ...input } = parsed.data;
        const result = await projectsService.forkWorkflow(
          req.userId!,
          id,
          input,
          expectedUpdatedAt
        );
        res.status(201).json(result);
      } catch (error) {
        sendWorkflowMutationError(res, error, 'Failed to fork workflow');
      }
    }
  );

  projectsRouter.post(
    '/:id/workflow-config/import',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      const parsed = importWorkflowConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }
      try {
        const { expectedUpdatedAt, ...input } = parsed.data;
        const result = await projectsService.importWorkflow(
          req.userId!,
          id,
          input,
          expectedUpdatedAt
        );
        res.status(201).json(result);
      } catch (error) {
        sendWorkflowMutationError(res, error, 'Failed to import workflow');
      }
    }
  );

  projectsRouter.post(
    '/:id/workflow-config/:workflowId/default',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id, workflowId } = req.params;
      if (!id || !workflowId) {
        return res
          .status(400)
          .json({ error: 'Project ID and workflow ID are required' });
      }
      const parsed = workflowIdParamActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }
      try {
        const result = await projectsService.setDefaultWorkflow(
          req.userId!,
          id,
          workflowId,
          parsed.data.expectedUpdatedAt
        );
        res.json(result);
      } catch (error) {
        sendWorkflowMutationError(
          res,
          error,
          'Failed to mark workflow as default'
        );
      }
    }
  );

  projectsRouter.delete(
    '/:id/workflow-config/:workflowId',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id, workflowId } = req.params;
      if (!id || !workflowId) {
        return res
          .status(400)
          .json({ error: 'Project ID and workflow ID are required' });
      }
      const parsed = workflowIdParamActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }
      try {
        const result = await projectsService.deleteWorkflow(
          req.userId!,
          id,
          workflowId,
          parsed.data.expectedUpdatedAt
        );
        res.json(result);
      } catch (error) {
        sendWorkflowMutationError(res, error, 'Failed to delete workflow');
      }
    }
  );

  projectsRouter.get(
    '/:id/work-item-type-removal-preview',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Invalid project id' });
      }

      const removeRaw = firstQueryValue(req.query.removeTypes);
      const keepRaw = firstQueryValue(req.query.keepTypes);
      const parseTypes = (raw: string | undefined): WorkItemType[] => {
        if (!raw) {
          return [];
        }
        return raw
          .split(',')
          .map((part) => part.trim())
          .filter((part) => part.length > 0);
      };

      const removedTypes = parseTypes(removeRaw);
      const keptTypes = parseTypes(keepRaw);

      if (removedTypes.length === 0) {
        return res.status(400).json({
          error: 'Query removeTypes must list at least one work-item type',
        });
      }
      if (keptTypes.length === 0) {
        return res.status(400).json({
          error:
            'Query keepTypes must list at least one remaining work-item type',
        });
      }

      try {
        const preview = await projectsService.previewWorkItemTypeRemoval(
          req.userId!,
          parsedId.data,
          removedTypes,
          keptTypes
        );
        res.json(preview);
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Failed to preview work-item type removal'
        );
        return res.status(status).json({ error: message });
      }
    }
  );

  projectsRouter.get(
    '/:id/members',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Invalid project id' });
      }

      try {
        const [members, invitations] = await Promise.all([
          projectsService.listProjectMembersPrisma(parsedId.data, req.userId!),
          projectsService.listPendingMemberInvitations(
            parsedId.data,
            req.userId!
          ),
        ]);
        res.json({ members, invitations });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to list project members';
        res.status(500).json({ error: message });
      }
    }
  );

  const projectImageUpload: Multer = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_PUBLIC_IMAGE_BYTES,
    },
  });

  function registerProjectImageRoute(
    path: '/:id/logo' | '/:id/cover',
    failureLabel: string,
    update: (
      actorId: string,
      file: Express.Multer.File,
      expectedUpdatedAt: string,
      projectId: string
    ) => Promise<unknown>
  ) {
    projectsRouter.post(
      path,
      requireApiAuth,
      projectImageUpload.single('file'),
      async (req: AuthenticatedRequest, res) => {
        await handleMultipartImageUpload(req, res, {
          failureLabel,
          requireParam: 'id',
          missingParamMessage: 'Project ID is required',
          update: (actorId, file, expectedUpdatedAt, params) =>
            update(actorId, file, expectedUpdatedAt, params.id!),
        });
      }
    );
  }

  async function importParsedJiraIssues(params: {
    actorId: string;
    projectId: string;
    issues: ParsedJiraIssue[];
    existingKeys: Set<string>;
    config?: JiraImportConfig;
    typeDefs: readonly ProjectWorkItemTypeDef[];
  }): Promise<number> {
    const typeMappings = params.config?.typeMappings || {};
    const fallbackKey = mapToProjectWorkItemTypeKey(
      WorkItemTypeEnum.Issue,
      params.typeDefs
    );

    const toImport: { key: string; input: WorkItemBody }[] = [];
    for (const issue of params.issues) {
      if (params.existingKeys.has(issue.key)) {
        continue;
      }

      const rawType = issue.rawType || issue.type;
      const mapping = typeMappings[rawType];

      if (mapping?.action === JiraImportActionEnum.Ignore) {
        continue;
      }

      let resolvedType: WorkItemType = mapToProjectWorkItemTypeKey(
        issue.type,
        params.typeDefs,
        fallbackKey
      );
      if (mapping?.action === JiraImportActionEnum.Drop) {
        resolvedType = mapToProjectWorkItemTypeKey(
          mapping.targetType ?? WorkItemTypeEnum.Issue,
          params.typeDefs,
          fallbackKey
        );
      } else if (
        mapping?.action === JiraImportActionEnum.Map &&
        mapping.targetType
      ) {
        resolvedType = mapToProjectWorkItemTypeKey(
          mapping.targetType,
          params.typeDefs,
          fallbackKey
        );
      }

      toImport.push({
        key: issue.key,
        input: {
          title: issue.title,
          project_id: params.projectId,
          type: resolvedType,
          assignee_id: null,
          due_date: null,
          description: issue.description || null,
          jira_issue_key: issue.key,
        },
      });
    }

    const results = await Promise.all(
      toImport.map(async ({ key, input }) => {
        try {
          await workItemService.createWorkItem(params.actorId, input);
          params.existingKeys.add(key);
          return true;
        } catch (createError) {
          if (isUniqueViolation(createError)) {
            params.existingKeys.add(key);
            return false;
          }
          throw createError;
        }
      })
    );

    return results.filter(Boolean).length;
  }

  async function resolveProjectJiraLink(projectId: string): Promise<
    | {
        ok: true;
        connectionId: string;
        projectKey: string;
      }
    | { ok: false; status: 400 | 404; error: string }
  > {
    let project;
    try {
      project = await projectsService.getProjectById(projectId);
    } catch {
      return { ok: false, status: 404, error: 'Project not found' };
    }

    if (!project.jira_connection_id || !project.jira_project_key) {
      return {
        ok: false,
        status: 400,
        error:
          'Jira is not linked on this project. Set jira_connection_id and jira_project_key first.',
      };
    }

    return {
      ok: true,
      connectionId: project.jira_connection_id,
      projectKey: project.jira_project_key,
    };
  }

  projectsRouter.post(
    '/',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const accepted = await projectsService.enqueueCreateProject(
          req.userId!,
          {
            name: parsed.data.name,
            key: parsed.data.key,
            description: parsed.data.description ?? null,
            owner_id: parsed.data.owner_id,
            start_date: parsed.data.start_date ?? null,
            end_date: parsed.data.end_date ?? null,
            status: parsed.data.status ?? ProjectStatusEnum.active,
            jira_project_key: parsed.data.jira_project_key ?? null,
            jira_connection_id: parsed.data.jira_connection_id ?? null,
            github_repo: parsed.data.github_repo ?? null,
            github_token: parsed.data.github_token ?? null,
            attributes_config: parsed.data.attributes_config ?? null,
            workflow_config: parsed.data.workflow_config ?? null,
            ...(parsed.data.sprint ? { sprint: parsed.data.sprint } : {}),
            ...(parsed.data.team ? { team: parsed.data.team } : {}),
          }
        );
        // 202 — create finishes in the background; inbox notifies on success/failure.
        res.status(202).json({
          accepted: true,
          message: accepted.message,
          correlationId: accepted.correlationId,
        });
      } catch (error) {
        if (error instanceof ProjectTeamValidationError) {
          return res.status(400).json({ error: error.message });
        }
        const {
          status,
          error: message,
          code,
        } = jsonErrorFromCaught(error, 'Failed to create project');
        res.status(status).json({
          error: message,
          ...(code ? { code } : {}),
        });
      }
    }
  );

  projectsRouter.post(
    '/:id/jira/preview',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      try {
        const link = await resolveProjectJiraLink(id);
        if (!link.ok) {
          return res.status(link.status).json({ error: link.error });
        }

        const issues = await jiraService.fetchIssuesForProjectLink(
          req.userId!,
          link.connectionId,
          link.projectKey
        );
        const issueTypes = [...new Set(issues.map((i) => i.rawType || i.type))];
        res.json({ issues, issueTypes });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Jira connection preview failed'
        );
        res.status(status).json({ error: message });
      }
    }
  );

  projectsRouter.post(
    '/:id/jira/import',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      let importedCount = 0;
      try {
        const link = await resolveProjectJiraLink(id);
        if (!link.ok) {
          return res.status(link.status).json({ error: link.error });
        }

        const importConfig = jiraImportConfigSchema
          .optional()
          .safeParse(req.body);
        const config = importConfig.success ? importConfig.data : undefined;

        const existingKeys = await loadExistingJiraKeys(id);
        const projectBeforeImport = await projectsService.getProjectById(id);
        const existingConfig = projectBeforeImport.workflow_config as Record<
          string,
          unknown
        > | null;
        let typeDefs = normalizeProjectWorkItemTypeDefs(
          existingConfig?.work_item_types
        );
        if (config?.hierarchy && config.hierarchy.length > 0) {
          typeDefs = buildDefaultProjectTypeDefs(config.hierarchy);
        }

        const issues = await jiraService.fetchIssuesForProjectLink(
          req.userId!,
          link.connectionId,
          link.projectKey
        );

        importedCount = await importParsedJiraIssues({
          actorId: req.userId!,
          projectId: id,
          issues,
          existingKeys,
          config,
          typeDefs,
        });

        let customHierarchyMap: Record<string, string> | undefined;
        const activeTypes: WorkItemType[] | undefined = config?.hierarchy;

        if (config?.hierarchy && config.hierarchy.length > 0) {
          customHierarchyMap = {};
          for (let i = 0; i < config.hierarchy.length - 1; i++) {
            customHierarchyMap[config.hierarchy[i]!] = config.hierarchy[i + 1]!;
          }
          await projectsService.updateProject(
            req.userId!,
            id,
            {
              workflow_config: {
                ...existingConfig,
                work_item_types: typeDefs,
                hierarchy: customHierarchyMap,
              },
            },
            projectBeforeImport.updated_at
          );
        }

        try {
          await projectsService.linkImportedJiraParents(
            req.userId!,
            id,
            issues,
            customHierarchyMap,
            activeTypes,
            typeDefs
          );
        } catch (linkError) {
          console.error(
            'error. failed to link parents during Jira import:',
            linkError
          );
        }

        res.json({ success: true, importedCount });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Jira import failed'
        );
        res.status(status).json({
          error: message,
          importedCount,
          partial: importedCount > 0,
        });
      }
    }
  );

  projectsRouter.put(
    '/:id',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      const parsed = updateProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const { expectedUpdatedAt, ...input } = parsed.data;
        const { project, typeRemoval } = await projectsService.updateProject(
          req.userId!,
          id,
          input,
          expectedUpdatedAt
        );
        res.json({
          project: withoutIntegrationSecrets(project),
          ...(typeRemoval ? { typeRemoval } : {}),
        });
      } catch (error) {
        const mapped = jsonErrorFromCaught(error, 'Failed to update project');
        if (mapped.status === 403) {
          res.status(mapped.status).json({ error: mapped.error });
          return;
        }
        sendRouteMutationError(res, error, 'Failed to update project');
      }
    }
  );

  projectsRouter.patch(
    '/:id/soft-delete',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      const parsed = projectLockActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const accepted = await projectsService.enqueueSoftDeleteProject(
          req.userId!,
          id,
          parsed.data.expectedUpdatedAt
        );
        // 202 — archive finishes in the background; inbox notifies on result.
        res.status(202).json({
          accepted: true,
          message: accepted.message,
          correlationId: accepted.correlationId,
        });
      } catch (error) {
        sendRouteMutationError(res, error, 'Failed to soft delete project');
      }
    }
  );

  registerLockedStatusPatch({
    router: projectsRouter,
    path: '/:id/restore',
    auth: requireApiAuth,
    missingIdMessage: 'Project ID is required',
    parseBody: (req) => projectLockActionSchema.safeParse(req.body),
    treeifyError: (error) => z.treeifyError(error as z.ZodError),
    action: (actorId, projectId, expectedUpdatedAt) =>
      projectsService.restoreProject(actorId, projectId, expectedUpdatedAt),
    toResponseBody: (project) => ({
      project: withoutIntegrationSecrets(project),
    }),
    failureMessage: 'Failed to restore project',
  });

  projectsRouter.delete(
    '/:id',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      try {
        const accepted = await projectsService.enqueueHardDeleteProject(
          req.userId!,
          id
        );
        // 202 — purge finishes in the background; inbox notifies on result.
        res.status(202).json({
          accepted: true,
          message: accepted.message,
          correlationId: accepted.correlationId,
        });
      } catch (error) {
        sendRouteMutationError(res, error, 'Failed to hard delete project');
      }
    }
  );

  registerProjectImageRoute(
    '/:id/logo',
    'project logo',
    (actorId, file, expectedUpdatedAt, projectId) =>
      projectsService.updateProjectLogo(
        actorId,
        projectId,
        file,
        expectedUpdatedAt
      )
  );

  registerProjectImageRoute(
    '/:id/cover',
    'project cover',
    (actorId, file, expectedUpdatedAt, projectId) =>
      projectsService.updateProjectCover(
        actorId,
        projectId,
        file,
        expectedUpdatedAt
      )
  );

  projectsRouter.post(
    '/:id/members',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      const body = req.body as { userId?: unknown; email?: unknown };
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      if (!userId && !email) {
        return res.status(400).json({ error: 'User ID or email is required' });
      }
      try {
        if (email) {
          const outcome = await projectsService.inviteMemberByEmail(
            req.userId!,
            id,
            email
          );
          res.json({ success: true, outcome });
          return;
        }
        await projectsService.addMember(req.userId!, id, userId);
        res.json({ success: true });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Failed to add project member'
        );
        return res.status(status).json({ error: message });
      }
    }
  );

  projectsRouter.delete(
    '/:id/member-invitations/:invitationId',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedProjectId = z.uuid().safeParse(req.params.id);
      const parsedInvitationId = z.uuid().safeParse(req.params.invitationId);
      if (!parsedProjectId.success || !parsedInvitationId.success) {
        return res
          .status(400)
          .json({ error: 'Project ID and invitation ID are required' });
      }
      try {
        await projectsService.revokeMemberInvitation(
          req.userId!,
          parsedProjectId.data,
          parsedInvitationId.data
        );
        res.json({ success: true });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Failed to remove project member invitation'
        );
        return res.status(status).json({ error: message });
      }
    }
  );

  projectsRouter.delete(
    '/:id/members/:userId',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id, userId } = req.params;
      if (!id || !userId) {
        return res
          .status(400)
          .json({ error: 'Project ID and User ID are required' });
      }
      try {
        await projectsService.removeMember(req.userId!, id, userId);
        res.json({ success: true });
      } catch (error) {
        const { status, error: message } = jsonErrorFromCaught(
          error,
          'Failed to remove project member'
        );
        return res.status(status).json({ error: message });
      }
    }
  );

  return projectsRouter;
}
