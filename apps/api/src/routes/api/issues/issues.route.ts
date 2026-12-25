import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  createIssueBodySchema,
  listIssueAssigneesQuerySchema,
  listIssuesQuerySchema,
  syncProjectIssuesBodySchema,
  updateIssueBodySchema,
} from '@repo/types';
import {
  requireApiAuth,
  type AuthenticatedRequest,
} from '../../../middlewares/auth';
import { UserRoleDeniedError } from '../../../lib/auth-helpers';
import {
  IssueAccessError,
  IssueGithubNotConfiguredError,
  IssueGithubUpstreamError,
  IssueNotFoundError,
} from './issues.errors';
import type { IssuesService } from './issues.service';

function firstQueryValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
}

function listIssuesQueryFromRequest(query: Record<string, unknown>) {
  return listIssuesQuerySchema.safeParse({
    page: firstQueryValue(query.page),
    limit: firstQueryValue(query.limit),
    projectId: firstQueryValue(query.projectId),
    state: firstQueryValue(query.state),
    search: firstQueryValue(query.search),
    label: firstQueryValue(query.label),
    assignee: firstQueryValue(query.assignee),
  });
}

function sendIssueError(res: Response, error: unknown, fallback: string): void {
  if (
    error instanceof IssueAccessError ||
    error instanceof UserRoleDeniedError
  ) {
    res.status(403).json({ data: null, error: error.message });
    return;
  }
  if (error instanceof IssueNotFoundError) {
    res.status(404).json({ data: null, error: error.message });
    return;
  }
  if (error instanceof IssueGithubNotConfiguredError) {
    res.status(400).json({ data: null, error: error.message });
    return;
  }
  if (error instanceof IssueGithubUpstreamError) {
    const status =
      error.status >= 400 && error.status < 500 ? error.status : 502;
    res.status(status).json({ data: null, error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ data: null, error: message });
}

export type IssuesRouterDeps = {
  issuesService: IssuesService;
};

export function createIssuesRouter(deps: IssuesRouterDeps) {
  const { issuesService } = deps;
  const issuesRouter: Router = Router();

  issuesRouter.get(
    '/',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = listIssuesQueryFromRequest(
        req.query as Record<string, unknown>
      );
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const result = await issuesService.listIssuesPaginated(
          req.userId!,
          parsed.data
        );
        res.json(result);
      } catch (error) {
        sendIssueError(res, error, 'Failed to list issues');
      }
    }
  );

  issuesRouter.post(
    '/',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = createIssueBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const issue = await issuesService.createIssue(req.userId!, parsed.data);
        res.status(201).json({ data: issue });
      } catch (error) {
        sendIssueError(res, error, 'Failed to create GitHub issue');
      }
    }
  );

  issuesRouter.get(
    '/assignees',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = listIssueAssigneesQuerySchema.safeParse({
        projectId: firstQueryValue(req.query.projectId),
      });
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const assignees = await issuesService.listAssignableUsers(
          req.userId!,
          parsed.data.projectId
        );
        res.json({ data: assignees });
      } catch (error) {
        sendIssueError(res, error, 'Failed to list GitHub assignees');
      }
    }
  );

  issuesRouter.post(
    '/sync',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = syncProjectIssuesBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const result = await issuesService.syncProjectIssuesFromGithub(
          req.userId!,
          parsed.data.projectId
        );
        res.json({ data: result });
      } catch (error) {
        sendIssueError(res, error, 'Failed to sync GitHub issues');
      }
    }
  );

  issuesRouter.get(
    '/:id',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ data: null, error: 'Invalid issue id' });
      }

      try {
        const issue = await issuesService.getIssueById(
          req.userId!,
          parsedId.data
        );
        res.json({ data: issue });
      } catch (error) {
        sendIssueError(res, error, 'Failed to get issue');
      }
    }
  );

  issuesRouter.patch(
    '/:id',
    requireApiAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedId = z.uuid().safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ data: null, error: 'Invalid issue id' });
      }

      const parsed = updateIssueBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: z.treeifyError(parsed.error) });
      }

      try {
        const issue = await issuesService.updateIssue(
          req.userId!,
          parsedId.data,
          parsed.data
        );
        res.json({ data: issue });
      } catch (error) {
        sendIssueError(res, error, 'Failed to update GitHub issue');
      }
    }
  );

  return issuesRouter;
}
