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

describe('IssuesWorkspace issue open', () => {
  beforeEach(() => {
    resetNextNavigationMock();
    configureNextNavigationMock({ pathname: '/projects/THIS/issues' });
  });

  it('opens the detail dialog when a row is clicked', () => {
    render(<IssuesWorkspace {...issuesWorkspaceProps(issue)} />);

    fireEvent.click(screen.getByText(issue.title));

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Open on GitHub')).toBeTruthy();
  });

  it('stays responsive after a parent re-render with the same issues', () => {
    const props = issuesWorkspaceProps(issue);
    const { rerender } = render(<IssuesWorkspace {...props} />);
    rerender(<IssuesWorkspace {...props} issues={[issue]} />);
    fireEvent.click(screen.getByText(issue.title));

    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
