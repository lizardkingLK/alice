import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { ProjectIntegrationsSummary } from '@repo/types/api/v1';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import { ProjectSummaryBanner } from '@/app/projects/_components/project-details/project-summary-banner';
import { projectFactory } from '../factories/project.factory';

const { getProjectIntegrationsSummaryMock, routerRefreshMock } = vi.hoisted(
  () => ({
    getProjectIntegrationsSummaryMock: vi.fn(),
    routerRefreshMock: vi.fn(),
  })
);

vi.mock(
  '@/app/projects/_services/projects.integrations-summary.client',
  () => ({
    getProjectIntegrationsSummary: getProjectIntegrationsSummaryMock,
  })
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: routerRefreshMock,
  }),
}));

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: () => false }),
}));

type SummaryDestinations = {
  readonly githubRepository?: string | null;
  readonly jiraSiteUrl?: string | null;
  readonly jiraProjectKey?: string | null;
  readonly figmaUrl?: string | null;
  readonly figmaConnected?: boolean;
};

function integrationSummary(
  projectId: string,
  destinations: SummaryDestinations = {}
): ProjectIntegrationsSummary {
  const githubRepository = destinations.githubRepository ?? null;
  const jiraSiteUrl = destinations.jiraSiteUrl ?? null;
  const jiraProjectKey = destinations.jiraProjectKey ?? null;
  const figmaUrl = destinations.figmaUrl ?? null;

  return {
    project_id: projectId,
    source_control: {
      provider: githubRepository ? 'github' : null,
      connected: Boolean(githubRepository),
      repo: githubRepository,
      connection_id: null,
    },
    project_management: {
      provider: jiraProjectKey ? 'jira' : null,
      connected: Boolean(jiraProjectKey || jiraSiteUrl),
      project_key: jiraProjectKey,
      connection_id: null,
      site_url: jiraSiteUrl,
    },
    design: {
      figma: {
        connected: destinations.figmaConnected ?? Boolean(figmaUrl),
        url: figmaUrl,
      },
    },
    ai_agents: {
      binding_count: 0,
      default_integration_id: null,
    },
  };
}

function deferred<T>() {
  // eslint-disable-next-line no-unused-vars -- deferred resolver signature
  let resolve!: (value: T) => void;
  // eslint-disable-next-line no-unused-vars -- deferred rejecter signature
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function renderBanner(element: ReactElement) {
  const view = render(<TooltipProvider>{element}</TooltipProvider>);
  return {
    ...view,
    rerender: (nextElement: ReactElement) =>
      view.rerender(<TooltipProvider>{nextElement}</TooltipProvider>),
  };
}

describe('ProjectSummaryBanner integration shortcuts', () => {
  beforeEach(() => {
    getProjectIntegrationsSummaryMock.mockReset();
  });

  it('renders GitHub, Jira, and saved Figma shortcuts for a regular project viewer', async () => {
    const project = projectFactory.build({ id: 'project-a' });
    getProjectIntegrationsSummaryMock.mockResolvedValue(
      integrationSummary(project.id, {
        githubRepository: 'alice/example-repository',
        jiraSiteUrl: 'https://example.atlassian.net',
        jiraProjectKey: 'ALICE',
        figmaUrl: 'https://www.figma.com/design/file-1/Alice?node-id=1-2',
        figmaConnected: false,
      })
    );

    renderBanner(<ProjectSummaryBanner project={project} />);

    expect(
      await screen.findByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/example-repository');
    expect(
      screen.getByRole('link', { name: 'Open Jira project' })
    ).toHaveAttribute('href', 'https://example.atlassian.net/browse/ALICE');
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute(
      'href',
      'https://www.figma.com/design/file-1/Alice?node-id=1-2'
    );
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('renders only valid destinations and omits the row when none are valid', async () => {
    const project = projectFactory.build({ id: 'project-a' });
    getProjectIntegrationsSummaryMock.mockResolvedValueOnce(
      integrationSummary(project.id, {
        githubRepository: 'https://evil.example/alice/repository',
        jiraSiteUrl: 'https://example.atlassian.net',
        jiraProjectKey: 'ALICE/../../admin',
        figmaUrl: 'https://www.figma.com/board/file-1/Alice',
      })
    );

    const view = renderBanner(<ProjectSummaryBanner project={project} />);

    expect(
      await screen.findByRole('link', { name: 'Open Figma project design' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GitHub/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();

    getProjectIntegrationsSummaryMock.mockResolvedValueOnce(
      integrationSummary(project.id, {
        githubRepository: '../repository',
        jiraSiteUrl: 'javascript:alert(1)',
        jiraProjectKey: 'ALICE',
        figmaUrl: 'https://example.com/not-figma',
      })
    );
    view.unmount();
    renderBanner(<ProjectSummaryBanner project={project} />);

    await waitFor(() => {
      expect(getProjectIntegrationsSummaryMock).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.queryByRole('navigation', { name: 'Integration shortcuts' })
    ).toBeNull();
  });

  it('keeps project details usable while the supplementary summary loads or fails', async () => {
    const project = projectFactory.build({ id: 'project-a' });
    const pendingSummary = deferred<ProjectIntegrationsSummary>();
    getProjectIntegrationsSummaryMock.mockReturnValueOnce(
      pendingSummary.promise
    );

    const view = renderBanner(<ProjectSummaryBanner project={project} />);

    expect(
      screen.getByRole('heading', { name: project.name })
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open GitHub/i })).toBeNull();

    view.unmount();
    getProjectIntegrationsSummaryMock.mockRejectedValueOnce(
      new Error('Summary unavailable')
    );
    renderBanner(<ProjectSummaryBanner project={project} />);

    expect(
      screen.getByRole('heading', { name: project.name })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getProjectIntegrationsSummaryMock).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.queryByRole('navigation', { name: 'Integration shortcuts' })
    ).toBeNull();
  });

  it('does not display a stale response after switching projects', async () => {
    const projectA = projectFactory.build({
      id: 'project-a',
      name: 'Project A',
    });
    const projectB = projectFactory.build({
      id: 'project-b',
      name: 'Project B',
    });
    const requestA = deferred<ProjectIntegrationsSummary>();
    const requestB = deferred<ProjectIntegrationsSummary>();
    getProjectIntegrationsSummaryMock
      .mockReturnValueOnce(requestA.promise)
      .mockReturnValueOnce(requestB.promise);

    const view = renderBanner(<ProjectSummaryBanner project={projectA} />);
    view.rerender(<ProjectSummaryBanner project={projectB} />);

    requestA.resolve(
      integrationSummary(projectA.id, {
        githubRepository: 'alice/project-a',
      })
    );
    await waitFor(() => {
      expect(getProjectIntegrationsSummaryMock).toHaveBeenCalledWith(
        projectB.id
      );
    });
    expect(screen.queryByRole('link', { name: /GitHub/i })).toBeNull();

    requestB.resolve(
      integrationSummary(projectB.id, {
        githubRepository: 'alice/project-b',
      })
    );
    expect(
      await screen.findByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/project-b');
  });

  it('refreshes destinations when a project mutation supplies a new update token', async () => {
    const project = projectFactory.build({
      id: 'project-a',
      updated_at: '2026-07-09T10:00:00Z',
    });
    getProjectIntegrationsSummaryMock
      .mockResolvedValueOnce(
        integrationSummary(project.id, {
          githubRepository: 'alice/old-repository',
        })
      )
      .mockResolvedValueOnce(
        integrationSummary(project.id, {
          githubRepository: 'alice/new-repository',
        })
      );

    const view = renderBanner(<ProjectSummaryBanner project={project} />);
    expect(
      await screen.findByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/old-repository');

    view.rerender(
      <ProjectSummaryBanner
        project={{ ...project, updated_at: '2026-07-09T10:05:00Z' }}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: 'Open GitHub repository' })
      ).toHaveAttribute('href', 'https://github.com/alice/new-repository');
    });
    expect(getProjectIntegrationsSummaryMock).toHaveBeenCalledTimes(2);
  });

  it('preserves existing manager banner actions', () => {
    getProjectIntegrationsSummaryMock.mockResolvedValue(
      integrationSummary('project-a')
    );

    renderBanner(
      <ProjectSummaryBanner
        project={projectFactory.build({ id: 'project-a' })}
        canEditBranding
        canEditDetails
      />
    );

    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add cover' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add logo' })
    ).toBeInTheDocument();
  });
});
