import { supabase } from '../lib/supabase';
import { NotificationsService } from '../routes/api/notifications/notifications.service';
import { WorkItemRepository } from '../routes/api/work-items/work-items.repository';
import { WorkItemService } from '../routes/api/work-items/work-items.service';
import { createWorkItemsRouter } from '../routes/api/work-items/work-items.route';
import { WorkItemAiProposalService } from '../routes/api/work-items/work-item-ai-proposals.service';
import { createWorkItemAiProposalsRouter } from '../routes/api/work-items/work-item-ai-proposals.route';
import {
  SprintsRepository,
  SprintBurndownRepository,
} from '../routes/api/sprints/sprints.repository';
import {
  SprintsService,
  SprintBurndownService,
} from '../routes/api/sprints/sprints.service';
import { createSprintsRouter } from '../routes/api/sprints/sprints.route';
import { SprintEstimationRepository } from '../routes/api/sprints/sprint-estimation.repository';
import { SprintEstimationAiService } from '../routes/api/sprints/sprint-estimation.ai.service';
import { SprintEstimationService } from '../routes/api/sprints/sprint-estimation.service';
import { ChatRepository } from '../routes/api/chat/chat.repository';
import { ChatAttachmentsRepository } from '../routes/api/chat/chat-attachments.repository';
import { WorkItemDeduplicationAgent } from '../routes/api/chat/work-item-deduplication.agent';
import { ChatService } from '../routes/api/chat/chat.service';
import { createChatRouter } from '../routes/api/chat/chat.route';
import { AttachmentsRepository } from '../routes/api/attachments/attachments.repository';
import { AttachmentsService } from '../routes/api/attachments/attachments.service';
import { createAttachmentsRouter } from '../routes/api/attachments/attachments.route';
import { ActivitiesRepository } from '../routes/api/activities/activities.repository';
import { ActivitiesService } from '../routes/api/activities/activities.service';
import { WorklogsRepository } from '../routes/api/worklogs/worklogs.repository';
import { WorklogsService } from '../routes/api/worklogs/worklogs.service';
import { createWorklogsRouter } from '../routes/api/worklogs/worklogs.route';
import { AccessAllowlistRepository } from '../routes/api/access-allowlist/access-allowlist.repository';
import { AccessAllowlistService } from '../routes/api/access-allowlist/access-allowlist.service';
import { createAccessAllowlistRouter } from '../routes/api/access-allowlist/access-allowlist.route';
import { AccessRequestsRepository } from '../routes/api/access-requests/access-requests.repository';
import { AccessRequestsService } from '../routes/api/access-requests/access-requests.service';
import { createAccessRequestsRouter } from '../routes/api/access-requests/access-requests.route';
import { CommentsRepository } from '../routes/api/comments/comments.repository';
import { CommentsService } from '../routes/api/comments/comments.service';
import { createCommentsRouter } from '../routes/api/comments/comments.route';
import { createNotificationsRouter } from '../routes/api/notifications/notifications.route';
import { NotificationsRepository } from '../routes/api/notifications/notifications.repository';
import { PrismaEmailOutboxRepository } from '../routes/api/notifications/email-outbox.repository';
import { NotificationEmailReconciler } from '../routes/api/notifications/notification-email-reconciler';
import { EmailOutboxProcessor } from '../routes/api/notifications/email-outbox-processor';
import { StoredEventOutboxEmailFactory } from '../routes/api/notifications/outbox-email-factory';
import {
  PrismaWeeklyProjectReportStore,
  WeeklyProjectReportGenerator,
} from '../routes/api/notifications/weekly-project-report-generator';
import { HealthRepository } from '../routes/api/health/health.repository';
import {
  HealthService,
  HealthServiceV2,
} from '../routes/api/health/health.service';
import {
  createHealthRouter,
  createHealthV2Router,
} from '../routes/api/health/health.route';
import { createRootRouter } from '../routes';
import { ProjectsRepository } from '../routes/api/projects/projects.repository';
import { ProjectsService } from '../routes/api/projects/projects.service';
import {
  createResendProjectMemberEmailSender,
  createResendEmailTransport,
  type ProjectMemberEmailSender,
} from '../routes/api/projects/project-member-email';
import { createProjectsRouter } from '../routes/api/projects/projects.route';
import { JiraRepository } from '../routes/api/jira/jira.repository';
import { JiraService } from '../routes/api/jira/jira.service';
import { createJiraRouter } from '../routes/api/jira/jira.route';
import { GithubRepository } from '../routes/api/github/github.repository';
import { GithubService } from '../routes/api/github/github.service';
import { createGithubRouter } from '../routes/api/github/github.route';
import { IssuesRepository } from '../routes/api/issues/issues.repository';
import { IssuesService } from '../routes/api/issues/issues.service';
import { createIssuesRouter } from '../routes/api/issues/issues.route';
import { FigmaRepository } from '../routes/api/figma/figma.repository';
import { FigmaService } from '../routes/api/figma/figma.service';
import { createFigmaRouter } from '../routes/api/figma/figma.route';
import { UsersRepository } from '../routes/api/users/users.repository';
import { UsersService } from '../routes/api/users/users.service';
import { createUsersRouter } from '../routes/api/users/users.route';
import { TeamsRepository } from '../routes/api/teams/teams.repository';
import { TeamsService } from '../routes/api/teams/teams.service';
import { createTeamsRouter } from '../routes/api/teams/teams.route';
import { ProfileService } from '../routes/api/profile/profile.service';
import { ProfileRepository } from '../routes/api/profile/profile.repository';
import { createProfileRouter } from '../routes/api/profile/profile.route';
import { SavedViewsRepository } from '../routes/api/saved-views/saved-views.repository';
import { SavedViewsService } from '../routes/api/saved-views/saved-views.service';
import { createSavedViewsRouter } from '../routes/api/saved-views/saved-views.route';
import { ChartsRepository } from '../routes/api/charts/charts.repository';
import { ChartsService } from '../routes/api/charts/charts.service';
import { createChartsRouter } from '../routes/api/charts/charts.route';
import { IntegrationsRepository } from '../routes/api/integrations/integrations.repository';
import { IntegrationsService } from '../routes/api/integrations/integrations.service';
import { createIntegrationsRouter } from '../routes/api/integrations/integrations.route';
import { ChatAgentsRepository } from '../routes/api/chat-agents/chat-agents.repository';
import { ChatAgentsService } from '../routes/api/chat-agents/chat-agents.service';
import { createChatAgentsRouter } from '../routes/api/chat-agents/chat-agents.route';
import { pusher as pusherClient } from '../lib/pusher';
import { PusherService } from '../routes/api/pusher/pusher.service';
import { createPusherRouter } from '../routes/api/pusher/pusher.route';
import { ReportsRepository } from '../routes/api/reports/reports.repository';
import { ReportsAiInsightsService } from '../routes/api/reports/reports.ai-insights.service';
import { ReportsService } from '../routes/api/reports/reports.service';
import { createReportsRouter } from '../routes/api/reports/reports.route';
import { env } from './env';

function createRootConfig() {
  const router = createRootRouter();

  return {
    router,
  };
}

function createAccessAllowlistConfig(
  accessRequestsService: AccessRequestsService,
  accessAllowlistRepository: AccessAllowlistRepository
) {
  const accessAllowlistService = new AccessAllowlistService(
    accessAllowlistRepository,
    accessRequestsService
  );
  const router = createAccessAllowlistRouter({
    accessAllowlistService,
  });

  return {
    accessAllowlistRepository,
    accessAllowlistService,
    router,
  };
}

function createAccessRequestsConfig(grantDeps: {
  accessAllowlistRepository: AccessAllowlistRepository;
  projectsRepository: ProjectsRepository;
  usersRepository: UsersRepository;
  projectMemberEmailSender: ProjectMemberEmailSender;
  frontendUrl: string;
}) {
  const notificationsRepository = new NotificationsRepository(supabase);
  const accessRequestsRepository = new AccessRequestsRepository();
  const accessRequestsService = new AccessRequestsService(
    accessRequestsRepository,
    notificationsRepository,
    grantDeps
  );
  const router = createAccessRequestsRouter({ accessRequestsService });

  return {
    accessRequestsRepository,
    accessRequestsService,
    router,
  };
}

function createActivitiesConfig() {
  const activitiesRepository = new ActivitiesRepository();
  const activitiesService = new ActivitiesService(activitiesRepository);

  return {
    activitiesRepository,
    activitiesService,
  };
}

function createAttachmentsConfig(
  workItemRepository: Pick<WorkItemRepository, 'requireProjectMember'>,
  activitiesService: ActivitiesService
) {
  const attachmentsRepository = new AttachmentsRepository(supabase);
  const attachmentsService = new AttachmentsService(
    attachmentsRepository,
    workItemRepository,
    activitiesService
  );
  const router = createAttachmentsRouter({
    attachmentsService,
  });

  return {
    attachmentsRepository,
    attachmentsService,
    router,
  };
}

function createWorklogsConfig(
  workItemRepository: Pick<
    WorkItemRepository,
    'requireProjectMember' | 'getById'
  >
) {
  const worklogsRepository = new WorklogsRepository(supabase);
  const worklogsService = new WorklogsService(
    worklogsRepository,
    workItemRepository
  );
  const router = createWorklogsRouter({ worklogsService });

  return {
    worklogsRepository,
    worklogsService,
    router,
  };
}

function createCommentsConfig(notificationsService: NotificationsService) {
  const commentsRepository = new CommentsRepository(supabase);
  const commentsService = new CommentsService(
    commentsRepository,
    notificationsService
  );
  const router = createCommentsRouter({
    commentsService,
  });

  return {
    commentsRepository,
    commentsService,
    router,
  };
}

function createNotificationsConfig(
  accessRequestsService: AccessRequestsService
) {
  const notificationsRepository = new NotificationsRepository(supabase);
  const emailOutboxRepository = new PrismaEmailOutboxRepository();
  const notificationsService = new NotificationsService(
    notificationsRepository,
    emailOutboxRepository
  );
  const emailReconciler = new NotificationEmailReconciler(
    emailOutboxRepository
  );
  const emailOutboxProcessor = new EmailOutboxProcessor(
    emailOutboxRepository,
    createResendEmailTransport({
      apiKey: env.RESEND_API_KEY,
      from: env.TRANSACTIONAL_EMAIL_FROM,
      missingConfiguration: 'throw',
    }),
    new StoredEventOutboxEmailFactory(env.FRONTEND_URL),
    { workerId: `api-${process.pid}` }
  );
  const weeklyProjectReportGenerator = new WeeklyProjectReportGenerator(
    new PrismaWeeklyProjectReportStore(),
    emailOutboxRepository
  );
  const router = createNotificationsRouter({
    notificationsService,
    accessRequestsService,
    emailReconciler,
    emailOutboxProcessor,
    emailReconciliationEnabled: env.EMAIL_RECONCILIATION_ENABLED === 'true',
    emailOutboxProcessingEnabled:
      env.EMAIL_OUTBOX_PROCESSING_ENABLED === 'true',
    weeklyProjectReportGenerator,
    weeklyReportGenerationEnabled:
      env.WEEKLY_REPORT_GENERATION_ENABLED === 'true',
  });

  return {
    notificationsRepository,
    emailOutboxRepository,
    notificationsService,
    emailReconciler,
    emailOutboxProcessor,
    weeklyProjectReportGenerator,
    router,
  };
}

function createWorkItemsConfig(
  notificationsService: NotificationsService,
  activitiesService: ActivitiesService,
  githubService?: GithubService
) {
  const workItemRepository = new WorkItemRepository(supabase);
  const workItemService = new WorkItemService(
    workItemRepository,
    githubService,
    activitiesService,
    notificationsService
  );
  const router = createWorkItemsRouter({
    workItemService,
  });

  return {
    workItemRepository,
    workItemService,
    router,
  };
}

function createSprintsConfig(integrationsService: IntegrationsService) {
  const sprintsRepository = new SprintsRepository(supabase);
  const sprintBurndownRepository = new SprintBurndownRepository(supabase);
  const sprintEstimationRepository = new SprintEstimationRepository();
  const sprintEstimationAiService = new SprintEstimationAiService(
    integrationsService
  );
  const sprintEstimationService = new SprintEstimationService(
    sprintsRepository,
    sprintEstimationRepository,
    sprintEstimationAiService
  );
  const sprintsService = new SprintsService(sprintsRepository);
  const sprintBurndownService = new SprintBurndownService(
    sprintBurndownRepository
  );
  const router = createSprintsRouter({
    sprintsService,
    sprintBurndownService,
    sprintEstimationService,
  });

  return {
    sprintsRepository,
    sprintBurndownRepository,
    sprintsService,
    sprintBurndownService,
    sprintEstimationRepository,
    sprintEstimationAiService,
    sprintEstimationService,
    router,
  };
}

function createJiraConfig() {
  const jiraRepository = new JiraRepository();
  const jiraService = new JiraService(jiraRepository);
  const router = createJiraRouter({ jiraService });

  return {
    jiraRepository,
    jiraService,
    router,
  };
}

function createGithubConfig() {
  const githubRepository = new GithubRepository();
  const githubService = new GithubService(githubRepository);
  const router = createGithubRouter({ githubService });

  return {
    githubRepository,
    githubService,
    router,
  };
}

function createIssuesConfig(
  githubService: Pick<GithubService, 'getValidAccessToken'>
) {
  const issuesRepository = new IssuesRepository(supabase);
  const issuesService = new IssuesService(issuesRepository, githubService);
  const router = createIssuesRouter({ issuesService });

  return {
    issuesRepository,
    issuesService,
    router,
  };
}

function createFigmaConfig(
  projectsRepository: Pick<ProjectsRepository, 'listAccessibleProjectIds'>
) {
  const figmaRepository = new FigmaRepository();
  const figmaService = new FigmaService(figmaRepository, projectsRepository);
  const router = createFigmaRouter({ figmaService });

  return { figmaRepository, figmaService, router };
}

function createProjectsConfig(
  workItemService: WorkItemService,
  jiraService: JiraService,
  projectsRepository: ProjectsRepository,
  usersRepository: UsersRepository,
  projectMemberEmailSender: ProjectMemberEmailSender
) {
  const projectsService = new ProjectsService(
    projectsRepository,
    usersRepository,
    projectMemberEmailSender
  );
  const router = createProjectsRouter({
    projectsService,
    workItemService,
    jiraService,
  });

  return {
    projectsRepository,
    projectsService,
    router,
  };
}

function createUsersConfig(usersRepository: UsersRepository) {
  const usersService = new UsersService(usersRepository, supabase);
  const router = createUsersRouter({ usersService });

  return {
    usersRepository,
    usersService,
    router,
  };
}

function createTeamsConfig() {
  const teamsRepository = new TeamsRepository(supabase);
  const teamsService = new TeamsService(teamsRepository);
  const router = createTeamsRouter({ teamsService });

  return {
    teamsRepository,
    teamsService,
    router,
  };
}

function createProfileConfig() {
  const profileRepository = new ProfileRepository(supabase);
  const profileService = new ProfileService(profileRepository);
  const router = createProfileRouter({ profileService });

  return {
    profileRepository,
    profileService,
    router,
  };
}

function createSavedViewsConfig(
  notificationsRepository: NotificationsRepository,
  chartsRepository: ChartsRepository
) {
  const savedViewsRepository = new SavedViewsRepository(supabase);
  const savedViewsService = new SavedViewsService(
    savedViewsRepository,
    notificationsRepository,
    chartsRepository
  );
  const router = createSavedViewsRouter({ savedViewsService });

  return {
    savedViewsRepository,
    savedViewsService,
    router,
  };
}

function createChatConfig(
  workItemService: WorkItemService,
  sprintsService: SprintsService,
  projectsService: ProjectsService,
  projectsRepository: ProjectsRepository,
  integrationsService: IntegrationsService,
  chatAgentsRepository: ChatAgentsRepository
) {
  const chatRepository = new ChatRepository(supabase);
  const chatAttachmentsRepository = new ChatAttachmentsRepository(supabase);
  const deduplicationAgent = new WorkItemDeduplicationAgent();
  const chatService = new ChatService({
    chat: chatRepository,
    chatAttachments: chatAttachmentsRepository,
    deduplicationAgent,
    workItemService,
    sprintsService,
    projectsService,
    projectsRepository,
    integrationsService,
    chatAgents: chatAgentsRepository,
  });
  const router = createChatRouter({ chatService });

  return {
    chatRepository,
    chatAttachmentsRepository,
    chatService,
    router,
  };
}

function createHealthConfig() {
  const healthRepository = new HealthRepository();
  const healthService = new HealthService(healthRepository);
  const healthServiceV2 = new HealthServiceV2(healthRepository);
  const v1Router = createHealthRouter({ healthService });
  const v2Router = createHealthV2Router({ healthService: healthServiceV2 });

  return {
    healthRepository,
    healthService,
    healthServiceV2,
    v1Router,
    v2Router,
  };
}

function createIntegrationsConfig() {
  const integrationsRepository = new IntegrationsRepository(supabase);
  const integrationsService = new IntegrationsService(integrationsRepository);
  const router = createIntegrationsRouter({ integrationsService });

  return {
    integrationsRepository,
    integrationsService,
    router,
  };
}

function createChatAgentsConfig() {
  const chatAgentsRepository = new ChatAgentsRepository();
  const chatAgentsService = new ChatAgentsService(chatAgentsRepository);
  const router = createChatAgentsRouter({ chatAgentsService });

  return {
    chatAgentsRepository,
    chatAgentsService,
    router,
  };
}

function createWorkItemAiProposalsConfig(
  workItemRepository: WorkItemRepository,
  commentsRepository: CommentsRepository,
  chatAgentsRepository: ChatAgentsRepository,
  integrationsService: IntegrationsService,
  workItemService: WorkItemService
) {
  const proposalService = new WorkItemAiProposalService(
    workItemRepository,
    commentsRepository,
    chatAgentsRepository,
    integrationsService,
    workItemService
  );
  const router = createWorkItemAiProposalsRouter({ proposalService });
  return { proposalService, router };
}

function createPusherConfig(
  usersRepository: Pick<UsersRepository, 'findById'>
) {
  const pusherService = new PusherService(usersRepository, pusherClient);
  const router = createPusherRouter({ pusherService });

  return {
    pusherService,
    router,
  };
}

/** Shared repos needed before access-requests (grant deps). */
const sharedAccessAllowlistRepository = new AccessAllowlistRepository(supabase);
const sharedProjectsRepository = new ProjectsRepository(supabase);
const sharedUsersRepository = new UsersRepository(supabase);
const projectMemberEmailSender = createResendProjectMemberEmailSender({
  apiKey: env.RESEND_API_KEY,
  from: env.TRANSACTIONAL_EMAIL_FROM,
});

/** Production configs graph (repo → service → router). */
export const root = createRootConfig();
export const health = createHealthConfig();
export const accessRequests = createAccessRequestsConfig({
  accessAllowlistRepository: sharedAccessAllowlistRepository,
  projectsRepository: sharedProjectsRepository,
  usersRepository: sharedUsersRepository,
  projectMemberEmailSender,
  frontendUrl: env.FRONTEND_URL,
});
export const accessAllowlist = createAccessAllowlistConfig(
  accessRequests.accessRequestsService,
  sharedAccessAllowlistRepository
);
export const notifications = createNotificationsConfig(
  accessRequests.accessRequestsService
);
export const activities = createActivitiesConfig();
export const github = createGithubConfig();
export const issues = createIssuesConfig(github.githubService);
export const figma = createFigmaConfig(sharedProjectsRepository);
export const workItems = createWorkItemsConfig(
  notifications.notificationsService,
  activities.activitiesService,
  github.githubService
);
export const attachments = createAttachmentsConfig(
  workItems.workItemRepository,
  activities.activitiesService
);
export const comments = createCommentsConfig(
  notifications.notificationsService
);
export const worklogs = createWorklogsConfig(workItems.workItemRepository);
export const integrations = createIntegrationsConfig();
export const chatAgents = createChatAgentsConfig();
export const workItemAiProposals = createWorkItemAiProposalsConfig(
  workItems.workItemRepository,
  comments.commentsRepository,
  chatAgents.chatAgentsRepository,
  integrations.integrationsService,
  workItems.workItemService
);
export const sprints = createSprintsConfig(integrations.integrationsService);
export const jira = createJiraConfig();
export const projects = createProjectsConfig(
  workItems.workItemService,
  jira.jiraService,
  sharedProjectsRepository,
  sharedUsersRepository,
  projectMemberEmailSender
);
export const users = createUsersConfig(sharedUsersRepository);
export const teams = createTeamsConfig();
export const profile = createProfileConfig();

function createChartsConfig(notificationsRepository: NotificationsRepository) {
  const chartsRepository = new ChartsRepository(supabase);
  const chartsService = new ChartsService(
    chartsRepository,
    notificationsRepository
  );
  const router = createChartsRouter({ chartsService });
  return { chartsRepository, chartsService, router };
}

export const charts = createChartsConfig(notifications.notificationsRepository);

export const savedViews = createSavedViewsConfig(
  notifications.notificationsRepository,
  charts.chartsRepository
);

export const pusher = createPusherConfig(users.usersRepository);
function createReportsConfig(integrationsService: IntegrationsService) {
  const reportsRepository = new ReportsRepository(supabase);
  const reportsAiInsightsService = new ReportsAiInsightsService(
    integrationsService
  );
  const reportsService = new ReportsService(
    reportsRepository,
    undefined,
    reportsAiInsightsService
  );
  const router = createReportsRouter({ reportsService });
  return {
    reportsRepository,
    reportsAiInsightsService,
    reportsService,
    router,
  };
}

export const reports = createReportsConfig(integrations.integrationsService);
export const chat = createChatConfig(
  workItems.workItemService,
  sprints.sprintsService,
  projects.projectsService,
  projects.projectsRepository,
  integrations.integrationsService,
  chatAgents.chatAgentsRepository
);
