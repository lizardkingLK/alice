import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssueAssigneePicker } from '@/app/issues/_components/issue-assignee-picker';
import { listIssueAssignees } from '@/app/issues/_services/issues.reads.client';

vi.mock('@/app/issues/_services/issues.reads.client', () => ({
  listIssueAssignees: vi.fn(),
}));

const listIssueAssigneesMock = vi.mocked(listIssueAssignees);

describe('IssueAssigneePicker', () => {
  beforeEach(() => {
    listIssueAssigneesMock.mockReset();
    listIssueAssigneesMock.mockResolvedValue([
      {
        login: 'octocat',
        avatarUrl: 'https://avatars.githubusercontent.com/u/1',
      },
      {
        login: 'hubot',
        avatarUrl: 'https://avatars.githubusercontent.com/u/2',
      },
    ]);
  });

  it('loads assignable users and reports the selected login', async () => {
    const onChange = vi.fn();
    render(
      <IssueAssigneePicker
        id="issue-assignees"
        projectId="proj-this"
        value={[]}
        onChange={onChange}
      />
    );

    await waitFor(() => {
      expect(listIssueAssigneesMock).toHaveBeenCalledWith('proj-this');
    });

    const input = screen.getByPlaceholderText('Search assignees…');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });

    fireEvent.click(await screen.findByRole('option', { name: /octocat/i }));

    expect(onChange).toHaveBeenCalledWith(['octocat']);
  });
});
