import { Profiler } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssuesWorkspace } from '@/app/issues/_components/issues-workspace';
import { issueFactory } from '../factories/issue.factory';
import { issuesWorkspaceProps } from '../helpers/issues-ui';
import {
  configureNextNavigationMock,
  resetNextNavigationMock,
} from '../mocks/next-navigation';

vi.mock('next/navigation', () => import('../mocks/next-navigation'));

vi.mock(
  '@/lib/supabase/client',
  () => import('../mocks/supabase-realtime-channel')
);

const issue = issueFactory.build();

describe('IssuesWorkspace click commits', () => {
  beforeEach(() => {
    resetNextNavigationMock();
    configureNextNavigationMock({ pathname: '/projects/THIS/issues' });
  });

  it('does not keep committing after opening an issue', async () => {
    let commits = 0;
    render(
      <Profiler
        id="issues-workspace"
        onRender={() => {
          commits += 1;
        }}
      >
        <IssuesWorkspace {...issuesWorkspaceProps(issue)} />
      </Profiler>
    );

    fireEvent.click(screen.getByText(issue.title));
    const afterClick = commits;
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(commits).toBe(afterClick);
    expect(commits).toBeLessThan(20);
  });
});
