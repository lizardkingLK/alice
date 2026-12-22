import { Profiler } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IssuesTable } from '@/app/issues/_components/issues-table';
import { issueFactory } from '../factories/issue.factory';
import { issuesTableProps } from '../helpers/issues-ui';

const issue = issueFactory.build({
  body: '- item',
  labels: [{ name: 'enhancement' }],
});

describe('IssuesTable re-render', () => {
  it('does not keep committing after the parent re-renders with the same issues', async () => {
    const props = issuesTableProps(issue);

    let commits = 0;
    const view = render(
      <Profiler
        id="issues-table"
        onRender={() => {
          commits += 1;
        }}
      >
        <IssuesTable {...props} />
      </Profiler>
    );

    view.rerender(
      <Profiler
        id="issues-table"
        onRender={() => {
          commits += 1;
        }}
      >
        <IssuesTable {...props} />
      </Profiler>
    );

    const afterRerender = commits;
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });

    expect(commits).toBe(afterRerender);
    expect(commits).toBeLessThan(12);
    expect(view.container.textContent).toContain('#711');
  });
});
