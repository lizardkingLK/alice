import { Router } from 'express';
import {
  accessAllowlist,
  accessRequests,
  attachments,
  charts,
  chat,
  chatAgents,
  comments,
  health,
  integrations,
  jira,
  github,
  issues,
  figma,
  notifications,
  profile,
  projects,
  pusher,
  reports,
  root,
  savedViews,
  sprints,
  teams,
  users,
  workItems,
  workItemAiProposals,
  worklogs,
} from './composition';

const routesConfig: Router = Router();

// Version path map lives here (not composition, not per-route middleware).
// See docs/architecture/API_VERSIONING.md
// default routes are here
routesConfig.use('/', root.router);
routesConfig.use('/api/access-allowlist', accessAllowlist.router);
routesConfig.use('/api/access-requests', accessRequests.router);
routesConfig.use('/api/attachments', attachments.router);
routesConfig.use('/api/charts', charts.router);
routesConfig.use('/api/chat', chat.router);
routesConfig.use('/api/chat-agents', chatAgents.router);
routesConfig.use('/api/comments', comments.router);
routesConfig.use('/api/integrations', integrations.router);
routesConfig.use('/api/health', health.v1Router);
routesConfig.use('/api/github', github.router);
routesConfig.use('/api/issues', issues.router);
routesConfig.use('/api/figma', figma.router);
routesConfig.use('/api/jira', jira.router);
routesConfig.use('/api/notifications', notifications.router);
routesConfig.use('/api/profile', profile.router);
routesConfig.use('/api/projects', projects.router);
routesConfig.use('/api/pusher', pusher.router);
routesConfig.use('/api/reports', reports.router);
routesConfig.use('/api/saved-views', savedViews.router);
routesConfig.use('/api/sprints', sprints.router);
routesConfig.use('/api/teams', teams.router);
routesConfig.use('/api/users', users.router);
routesConfig.use('/api/work-items', workItemAiProposals.router);
routesConfig.use('/api/work-items', workItems.router);
routesConfig.use('/api/worklogs', worklogs.router);

// explicitly defined v1 routes are here
routesConfig.use('/api/v1/access-allowlist', accessAllowlist.router);
routesConfig.use('/api/v1/attachments', attachments.router);
routesConfig.use('/api/v1/charts', charts.router);
routesConfig.use('/api/v1/chat', chat.router);
routesConfig.use('/api/v1/chat-agents', chatAgents.router);
routesConfig.use('/api/v1/comments', comments.router);
routesConfig.use('/api/v1/github', github.router);
routesConfig.use('/api/v1/issues', issues.router);
routesConfig.use('/api/v1/figma', figma.router);
routesConfig.use('/api/v1/health', health.v1Router);
routesConfig.use('/api/v1/integrations', integrations.router);
routesConfig.use('/api/v1/profile', profile.router);
routesConfig.use('/api/v1/projects', projects.router);
routesConfig.use('/api/v1/reports', reports.router);
routesConfig.use('/api/v1/saved-views', savedViews.router);
routesConfig.use('/api/v1/sprints', sprints.router);
routesConfig.use('/api/v1/teams', teams.router);
routesConfig.use('/api/v1/users', users.router);
routesConfig.use('/api/v1/work-items', workItemAiProposals.router);
routesConfig.use('/api/v1/work-items', workItems.router);
routesConfig.use('/api/v1/worklogs', worklogs.router);

// explicitly defined v2 routes are here
routesConfig.use('/api/v2/health', health.v2Router);

export default routesConfig;
