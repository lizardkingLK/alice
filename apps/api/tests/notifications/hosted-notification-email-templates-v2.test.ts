import { WorkItemStatusEnum } from '@repo/types';
import { EmailTemplate } from '@repo/types/prisma';
import { describe, expect, it } from 'vitest';
import {
  buildHostedNotificationTemplateContractV2,
  HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2,
  validateHostedNotificationTemplateContractV2,
} from '../../src/routes/api/notifications/hosted-notification-email-templates';

const frontendUrl = 'https://alice.example/config?secret=value';

function build(
  template: EmailTemplate,
  payload: Record<string, unknown>,
  recipientName = 'Taylor'
) {
  return buildHostedNotificationTemplateContractV2({
    recipientName,
    frontendUrl,
    event: { version: 1, template, payload } as never,
  });
}

function mutableContract(contract: ReturnType<typeof build>) {
  return structuredClone(contract) as {
    templateAlias: string;
    templateVariables: Record<string, string | number>;
  };
}

const workItemPayload = {
  actorName: 'Alex',
  workItemId: 'work/item id',
  workItemTitle: 'Prepare launch',
} as const;

describe('hosted notification email V2 contracts', () => {
  it('defines four immutable versioned aliases', () => {
    expect(HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2).toEqual({
      [EmailTemplate.work_item_assignment]: 'work-item-assignment-v2',
      [EmailTemplate.work_item_reassignment]: 'work-item-reassignment-v2',
      [EmailTemplate.work_item_status_change]: 'work-item-status-change-v2',
      [EmailTemplate.weekly_project_report]: 'weekly-project-report-v2',
    });
  });

  it('builds the exact assignment contract', () => {
    expect(build(EmailTemplate.work_item_assignment, workItemPayload)).toEqual({
      templateAlias: 'work-item-assignment-v2',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        RECIPIENT_NAME_HTML: 'Taylor',
        WORK_ITEM_TITLE: 'Prepare launch',
        WORK_ITEM_TITLE_HTML: 'Prepare launch',
        ACTOR_NAME: 'Alex',
        ACTOR_NAME_HTML: 'Alex',
        ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
        ACTION_URL_HTML: 'https://alice.example/work-items/work%2Fitem%20id',
      },
    });
  });

  it('builds the exact reassignment contract', () => {
    expect(
      build(EmailTemplate.work_item_reassignment, {
        ...workItemPayload,
        newAssigneeName: 'Morgan',
      })
    ).toEqual({
      templateAlias: 'work-item-reassignment-v2',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        RECIPIENT_NAME_HTML: 'Taylor',
        WORK_ITEM_TITLE: 'Prepare launch',
        WORK_ITEM_TITLE_HTML: 'Prepare launch',
        ACTOR_NAME: 'Alex',
        ACTOR_NAME_HTML: 'Alex',
        ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
        ACTION_URL_HTML: 'https://alice.example/work-items/work%2Fitem%20id',
        NEW_ASSIGNEE_NAME: 'Morgan',
        NEW_ASSIGNEE_NAME_HTML: 'Morgan',
      },
    });
  });

  it('builds the exact status-change contract', () => {
    expect(
      build(EmailTemplate.work_item_status_change, {
        ...workItemPayload,
        previousStatus: WorkItemStatusEnum.ToDo,
        nextStatus: WorkItemStatusEnum.InProgress,
      })
    ).toEqual({
      templateAlias: 'work-item-status-change-v2',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        RECIPIENT_NAME_HTML: 'Taylor',
        WORK_ITEM_TITLE: 'Prepare launch',
        WORK_ITEM_TITLE_HTML: 'Prepare launch',
        ACTOR_NAME: 'Alex',
        ACTOR_NAME_HTML: 'Alex',
        ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
        ACTION_URL_HTML: 'https://alice.example/work-items/work%2Fitem%20id',
        PREVIOUS_STATUS: 'To Do',
        PREVIOUS_STATUS_HTML: 'To Do',
        NEXT_STATUS: 'In Progress',
        NEXT_STATUS_HTML: 'In Progress',
      },
    });
  });

  it.each([0, 75, 100])(
    'builds the exact weekly contract at %s percent',
    (progressPercent) => {
      expect(
        build(EmailTemplate.weekly_project_report, {
          projectId: 'project/1',
          projectName: 'Apollo',
          weekLabel: '25 Nov - 1 Dec 2026',
          periodStart: '2026-11-25T00:00:00.000Z',
          periodEnd: '2026-12-01T23:59:59.999Z',
          totalCount: 40,
          completedCount: 30,
          completedThisWeekCount: 3,
          pendingCount: 10,
          createdCount: 5,
          overdueCount: 2,
          progressPercent,
          statusSummary: { ToDo: 4, InProgress: 4, Testing: 2, Done: 30 },
        })
      ).toEqual({
        templateAlias: 'weekly-project-report-v2',
        templateVariables: {
          RECIPIENT_NAME: 'Taylor',
          RECIPIENT_NAME_HTML: 'Taylor',
          PROJECT_NAME: 'Apollo',
          PROJECT_NAME_HTML: 'Apollo',
          WEEK_LABEL: '25 Nov - 1 Dec 2026',
          WEEK_LABEL_HTML: '25 Nov - 1 Dec 2026',
          COMPLETED_THIS_WEEK_COUNT: 3,
          CREATED_COUNT: 5,
          OVERDUE_COUNT: 2,
          PROGRESS_PERCENT: progressPercent,
          COMPLETED_COUNT: 30,
          PENDING_COUNT: 10,
          TOTAL_COUNT: 40,
          STATUS_SUMMARY: 'To Do: 4 · In Progress: 4 · Testing: 2 · Done: 30',
          STATUS_SUMMARY_HTML:
            'To Do: 4 · In Progress: 4 · Testing: 2 · Done: 30',
          ACTION_URL: 'https://alice.example/projects/project%2F1',
          ACTION_URL_HTML: 'https://alice.example/projects/project%2F1',
        },
      });
    }
  );

  it('normalizes raw subject values and escapes only HTML contexts', () => {
    const title = `  Use List<T> & <x data-note="quoted">inert</x> 'single' — 東京 🚀\r\n  `;
    const email = build(
      EmailTemplate.work_item_reassignment,
      {
        actorName: 'René & José',
        workItemId: `List<T>&"safe"`,
        workItemTitle: title,
        newAssigneeName: 'Morgan & “QA”',
      },
      'Taylor & José'
    );

    expect(email.templateVariables).toMatchObject({
      RECIPIENT_NAME: 'Taylor & José',
      RECIPIENT_NAME_HTML: 'Taylor &amp; José',
      WORK_ITEM_TITLE: `Use List<T> & <x data-note="quoted">inert</x> 'single' — 東京 🚀`,
      WORK_ITEM_TITLE_HTML:
        'Use List&lt;T&gt; &amp; &lt;x data-note=&quot;quoted&quot;&gt;inert&lt;/x&gt; &#39;single&#39; — 東京 🚀',
      ACTOR_NAME: 'René & José',
      ACTOR_NAME_HTML: 'René &amp; José',
      NEW_ASSIGNEE_NAME: 'Morgan & “QA”',
      NEW_ASSIGNEE_NAME_HTML: 'Morgan &amp; “QA”',
      ACTION_URL: 'https://alice.example/work-items/List%3CT%3E%26%22safe%22',
      ACTION_URL_HTML:
        'https://alice.example/work-items/List%3CT%3E%26%22safe%22',
    });
  });

  it('rejects invalid URLs and missing raw values before persistence', () => {
    expect(() =>
      buildHostedNotificationTemplateContractV2({
        recipientName: 'Taylor',
        frontendUrl: 'javascript:alert(1)',
        event: {
          version: 1,
          template: EmailTemplate.work_item_assignment,
          payload: workItemPayload,
        },
      })
    ).toThrow('Alice frontend URL must use HTTP or HTTPS.');
    expect(() =>
      build(EmailTemplate.work_item_assignment, {
        ...workItemPayload,
        workItemTitle: ' \r\n ',
      })
    ).toThrow('Hosted template variable WORK_ITEM_TITLE is required.');
  });

  it('accepts a valid persisted contract with special characters and Unicode', () => {
    const contract = build(EmailTemplate.work_item_reassignment, {
      actorName: 'René & José',
      workItemId: `List<T>&"safe"`,
      workItemTitle: 'Use List<T> & <x>inert</x> — 東京 🚀',
      newAssigneeName: 'Morgan “QA”',
    });

    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_reassignment,
        contract
      )
    ).not.toThrow();
  });

  it.each([
    ['unescaped HTML', 'Use List<T>', 'Use List<T>'],
    ['double-escaped HTML', 'Use List<T>', 'Use List&amp;lt;T&amp;gt;'],
    ['mismatched HTML', 'Use List<T>', 'Different'],
  ])('rejects %s in persisted metadata', (_case, raw, html) => {
    const contract = mutableContract(
      build(EmailTemplate.work_item_assignment, workItemPayload)
    );
    contract.templateVariables.WORK_ITEM_TITLE = raw;
    contract.templateVariables.WORK_ITEM_TITLE_HTML = html;

    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_assignment,
        contract
      )
    ).toThrow('does not match WORK_ITEM_TITLE');
  });

  it('rejects non-normalized raw persisted metadata', () => {
    const contract = mutableContract(
      build(EmailTemplate.work_item_assignment, workItemPayload)
    );
    contract.templateVariables.WORK_ITEM_TITLE = '  Prepare\r\nlaunch  ';
    contract.templateVariables.WORK_ITEM_TITLE_HTML = '  Prepare\r\nlaunch  ';

    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_assignment,
        contract
      )
    ).toThrow('WORK_ITEM_TITLE is not normalized');
  });

  it('rejects unsafe and mismatched persisted action URLs', () => {
    const unsafe = mutableContract(
      build(EmailTemplate.work_item_assignment, workItemPayload)
    );
    unsafe.templateVariables.ACTION_URL = 'javascript:alert(1)';
    unsafe.templateVariables.ACTION_URL_HTML = 'javascript:alert(1)';
    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_assignment,
        unsafe
      )
    ).toThrow('ACTION_URL is unsafe');

    const mismatched = mutableContract(
      build(EmailTemplate.work_item_assignment, workItemPayload)
    );
    mismatched.templateVariables.ACTION_URL_HTML =
      'https://evil.example/work-items/work-item-1';
    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_assignment,
        mismatched
      )
    ).toThrow('ACTION_URL_HTML does not match ACTION_URL');
  });

  it('accepts an exactly escaped canonical persisted action URL', () => {
    const contract = mutableContract(
      build(EmailTemplate.work_item_assignment, workItemPayload)
    );
    contract.templateVariables.ACTION_URL =
      'https://alice.example/work-items/1?a=R%26D&generic=List%3CT%3E';
    contract.templateVariables.ACTION_URL_HTML =
      'https://alice.example/work-items/1?a=R%26D&amp;generic=List%3CT%3E';

    expect(() =>
      validateHostedNotificationTemplateContractV2(
        EmailTemplate.work_item_assignment,
        contract
      )
    ).not.toThrow();
  });
});
