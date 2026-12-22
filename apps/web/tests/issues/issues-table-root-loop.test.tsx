import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IssuesTable } from '@/app/issues/_components/issues-table';
import { issueFactory } from '../factories/issue.factory';
import { issuesTableProps } from '../helpers/issues-ui';

const issue = issueFactory.build({
  body: '- item',
  labels: [{ name: 'enhancement' }],
});

describe('IssuesTable root render', () => {
  it('settles after mount and a forced parent update', async () => {
    const props = issuesTableProps(issue);

    const view = render(<IssuesTable {...props} />);
    view.rerender(<IssuesTable {...props} />);

    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });

    expect(view.container.textContent).toContain('#711');
  });
});
