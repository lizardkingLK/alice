'use client';

import { Button } from '@repo/ui/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import { ExternalLink } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import {
  FigmaLogo,
  GitHubLogo,
  JiraLogo,
} from '@/app/projects/_components/project-details/integration-brand-logos';
import {
  buildGithubRepositoryUrl,
  buildJiraProjectUrl,
  getValidFigmaProjectUrl,
} from '@/app/projects/_helpers/project-integration-links';

export type ProjectIntegrationShortcutsProps = {
  readonly githubRepository?: string | null;
  readonly jiraSiteUrl?: string | null;
  readonly jiraProjectKey?: string | null;
  readonly figmaUrl?: string | null;
  readonly className?: string;
};

type IntegrationShortcut = {
  readonly provider: 'github' | 'jira' | 'figma';
  readonly href: string;
  readonly label: string;
  readonly shortLabel: string;
};

function ShortcutLogo({
  provider,
}: Readonly<Pick<IntegrationShortcut, 'provider'>>) {
  switch (provider) {
    case 'github':
      return <GitHubLogo className="size-4" />;
    case 'jira':
      return <JiraLogo className="size-4" />;
    case 'figma':
      return <FigmaLogo className="size-4" />;
  }
}

/** Fetch-free external-resource shortcuts shared by project and work-item views. */
export function ProjectIntegrationShortcuts({
  githubRepository,
  jiraSiteUrl,
  jiraProjectKey,
  figmaUrl,
  className,
}: Readonly<ProjectIntegrationShortcutsProps>) {
  const githubUrl = buildGithubRepositoryUrl(githubRepository);
  const jiraUrl = buildJiraProjectUrl(jiraSiteUrl, jiraProjectKey);
  const validFigmaUrl = getValidFigmaProjectUrl(figmaUrl);
  const shortcuts: IntegrationShortcut[] = [];

  if (githubUrl) {
    shortcuts.push({
      provider: 'github',
      href: githubUrl,
      label: 'Open GitHub repository',
      shortLabel: 'GitHub',
    });
  }
  if (jiraUrl) {
    shortcuts.push({
      provider: 'jira',
      href: jiraUrl,
      label: 'Open Jira project',
      shortLabel: 'Jira',
    });
  }
  if (validFigmaUrl) {
    shortcuts.push({
      provider: 'figma',
      href: validFigmaUrl,
      label: 'Open Figma project design',
      shortLabel: 'Figma',
    });
  }

  if (shortcuts.length === 0) {
    return null;
  }

  return (
    <TooltipProvider>
      <div
        role="group"
        aria-label="Integration shortcuts"
        className={cn('flex flex-wrap items-center gap-2', className)}
      >
        {shortcuts.map((shortcut) => (
          <Tooltip key={shortcut.provider}>
            <TooltipTrigger asChild>
              <Button asChild variant="outline" size="sm">
                <a
                  href={shortcut.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={shortcut.label}
                >
                  <ShortcutLogo provider={shortcut.provider} />
                  <span>{shortcut.shortLabel}</span>
                  <ExternalLink
                    data-icon="inline-end"
                    className="size-3.5 opacity-60"
                    aria-hidden="true"
                  />
                </a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{shortcut.label}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  );
}
