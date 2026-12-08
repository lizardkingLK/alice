import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProjectIntegrationShortcuts } from '@/components/project-integration-shortcuts';

const githubRepository = 'alice/example-repository';
const jiraSiteUrl = 'https://example.atlassian.net';
const jiraProjectKey = 'ALICE';
const figmaUrl =
  'https://www.figma.com/design/file-1/Alice?node-id=1-2&t=abc123';

describe('ProjectIntegrationShortcuts', () => {
  it('renders all three valid shortcuts with the expected destinations', () => {
    render(
      <ProjectIntegrationShortcuts
        githubRepository={githubRepository}
        jiraSiteUrl={jiraSiteUrl}
        jiraProjectKey={jiraProjectKey}
        figmaUrl={figmaUrl}
      />
    );

    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toHaveAttribute('href', 'https://github.com/alice/example-repository');
    expect(
      screen.getByRole('link', { name: 'Open Jira project' })
    ).toHaveAttribute('href', 'https://example.atlassian.net/browse/ALICE');
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toHaveAttribute('href', figmaUrl);
  });

  it('renders only shortcuts with complete, valid destinations', () => {
    render(
      <ProjectIntegrationShortcuts
        githubRepository={githubRepository}
        jiraSiteUrl={jiraSiteUrl}
        jiraProjectKey={null}
        figmaUrl="https://example.com/not-figma"
      />
    );

    const navigation = screen.getByRole('navigation', {
      name: 'Integration shortcuts',
    });
    expect(within(navigation).getAllByRole('link')).toHaveLength(1);
    expect(
      within(navigation).getByRole('link', { name: 'Open GitHub repository' })
    ).toBeInTheDocument();
  });

  it('suppresses only Jira when its project key contains an underscore', () => {
    render(
      <ProjectIntegrationShortcuts
        githubRepository={githubRepository}
        jiraSiteUrl={jiraSiteUrl}
        jiraProjectKey="JIRA_ALPHA"
        figmaUrl={figmaUrl}
      />
    );

    expect(
      screen.getByRole('link', { name: 'Open GitHub repository' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open Figma project design' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();
  });

  it('supports Figma-only rendering without an OAuth connection prop', () => {
    render(<ProjectIntegrationShortcuts figmaUrl={figmaUrl} />);

    const link = screen.getByRole('link', {
      name: 'Open Figma project design',
    });
    expect(link).toHaveAttribute('href', figmaUrl);
    expect(screen.queryByRole('link', { name: /GitHub/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Jira/i })).toBeNull();
  });

  it('does not render an empty shortcut container', () => {
    const { container } = render(<ProjectIntegrationShortcuts />);

    expect(
      screen.queryByRole('navigation', { name: 'Integration shortcuts' })
    ).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('adds accessible names and external-link security attributes', () => {
    render(
      <ProjectIntegrationShortcuts
        githubRepository={githubRepository}
        jiraSiteUrl={jiraSiteUrl}
        jiraProjectKey={jiraProjectKey}
        figmaUrl={figmaUrl}
      />
    );

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
    links.forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAccessibleName(/^Open (GitHub|Jira|Figma)/);
    });
  });

  it('never emits an anchor for unsafe input', () => {
    render(
      <ProjectIntegrationShortcuts
        githubRepository="https://evil.example/alice/repository"
        jiraSiteUrl="javascript:alert(1)"
        jiraProjectKey="ALICE/../../admin"
        figmaUrl="data:text/html,unsafe"
      />
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(
      screen.queryByRole('navigation', { name: 'Integration shortcuts' })
    ).toBeNull();
  });
});
