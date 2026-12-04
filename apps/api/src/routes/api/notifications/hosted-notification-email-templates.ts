import {
  WORK_ITEM_STATUSES,
  WorkItemStatusEnum,
  type WorkItemStatus,
} from '@repo/types';
import { EmailTemplate } from '@repo/types/prisma';
import type { ResendHostedTemplateMessage } from '../../../lib/email/email-transport';
import {
  buildValidatedFrontendUrl,
  normalizeEmailAddress,
  normalizeEmailDisplayText,
} from '../../../lib/email/email-content';
import { buildEmailIdempotencyKey } from '../../../lib/email/email-delivery-policy';
import {
  parseNotificationEmailEvent,
  type NotificationEmailEvent,
} from './notification-email-events';

const TEMPLATE_TEXT_MAX_LENGTH = 160;
const TEMPLATE_VARIABLE_MAX_LENGTH = 2_000;
const UNSAFE_HTML_MARKUP = /[<>]/;

export const HOSTED_NOTIFICATION_TEMPLATE_ALIASES = {
  [EmailTemplate.work_item_assignment]: 'work-item-assignment',
  [EmailTemplate.work_item_reassignment]: 'work-item-reassignment',
  [EmailTemplate.work_item_status_change]: 'work-item-status-change',
  [EmailTemplate.weekly_project_report]: 'weekly-project-report',
} as const satisfies Record<EmailTemplate, string>;

export type HostedNotificationTemplateAlias =
  (typeof HOSTED_NOTIFICATION_TEMPLATE_ALIASES)[EmailTemplate];

const WORK_ITEM_STATUS_LABELS = {
  [WorkItemStatusEnum.Draft]: 'Draft',
  [WorkItemStatusEnum.New]: 'New',
  [WorkItemStatusEnum.ToDo]: 'To Do',
  [WorkItemStatusEnum.InProgress]: 'In Progress',
  [WorkItemStatusEnum.Testing]: 'Testing',
  [WorkItemStatusEnum.Done]: 'Done',
} as const satisfies Record<WorkItemStatus, string>;

export type HostedNotificationEmailContext = {
  readonly recipientEmail: string;
  readonly recipientName: string;
  readonly frontendUrl: string;
  readonly notificationId: string;
};

export type HostedNotificationEmailInput = HostedNotificationEmailContext & {
  readonly event: NotificationEmailEvent;
};

function normalizeRequiredTemplateText(name: string, value: string): string {
  const normalized = normalizeEmailDisplayText(
    value,
    '',
    TEMPLATE_TEXT_MAX_LENGTH
  );
  if (!normalized) {
    throw new Error(`Hosted template variable ${name} is required.`);
  }
  // Resend documents triple-brace variables but not contextual escaping. Do
  // not pre-encode safe text (which can double-escape); reject raw markup and
  // confirm provider behavior with controlled sends before activating delivery.
  if (UNSAFE_HTML_MARKUP.test(normalized)) {
    throw new Error(`Hosted template variable ${name} contains unsafe markup.`);
  }
  return normalized;
}

function validateTemplateStringLength(name: string, value: string): string {
  if (value.length > TEMPLATE_VARIABLE_MAX_LENGTH) {
    throw new Error(`Hosted template variable ${name} is too long.`);
  }
  return value;
}

function formatWorkItemStatus(value: string): string {
  if (!(WORK_ITEM_STATUSES as readonly string[]).includes(value)) {
    throw new Error(`Unsupported work item status: ${value}`);
  }
  return WORK_ITEM_STATUS_LABELS[value as WorkItemStatus];
}

export function formatHostedStatusSummary(
  summary: Readonly<Record<string, number>>
): string {
  const entries = Object.entries(summary);
  if (entries.length === 0) return 'No work items';

  const counts = new Map<WorkItemStatus, number>();
  for (const [status, count] of entries) {
    const label = formatWorkItemStatus(status);
    if (!Number.isFinite(count) || !Number.isInteger(count) || count < 0) {
      throw new Error(`Invalid status count for ${label}.`);
    }
    counts.set(status as WorkItemStatus, count);
  }

  return WORK_ITEM_STATUSES.filter((status) => counts.has(status))
    .map(
      (status) => `${WORK_ITEM_STATUS_LABELS[status]}: ${counts.get(status)}`
    )
    .join(' · ');
}

function buildActionUrl(
  frontendUrl: string,
  pathSegments: readonly string[]
): string {
  return validateTemplateStringLength(
    'ACTION_URL',
    buildValidatedFrontendUrl(frontendUrl, pathSegments)
  );
}

function buildHostedMessage(
  context: HostedNotificationEmailContext,
  alias: HostedNotificationTemplateAlias,
  templateVariables: ResendHostedTemplateMessage['templateVariables']
): ResendHostedTemplateMessage {
  return {
    kind: 'resend-template',
    to: normalizeEmailAddress(context.recipientEmail),
    templateAlias: alias,
    templateVariables,
    idempotencyKey: buildEmailIdempotencyKey(alias, context.notificationId),
  };
}

function buildWorkItemVariables(
  context: HostedNotificationEmailContext,
  payload: {
    readonly actorName: string;
    readonly workItemId: string;
    readonly workItemTitle: string;
  }
) {
  return {
    RECIPIENT_NAME: normalizeRequiredTemplateText(
      'RECIPIENT_NAME',
      context.recipientName
    ),
    WORK_ITEM_TITLE: normalizeRequiredTemplateText(
      'WORK_ITEM_TITLE',
      payload.workItemTitle
    ),
    ACTOR_NAME: normalizeRequiredTemplateText('ACTOR_NAME', payload.actorName),
    ACTION_URL: buildActionUrl(context.frontendUrl, [
      'work-items',
      payload.workItemId,
    ]),
  } as const;
}

export function buildHostedNotificationEmail(
  input: HostedNotificationEmailInput
): ResendHostedTemplateMessage {
  const event = parseNotificationEmailEvent(input.event);
  const context: HostedNotificationEmailContext = {
    recipientEmail: input.recipientEmail,
    recipientName: input.recipientName,
    frontendUrl: input.frontendUrl,
    notificationId: input.notificationId,
  };

  switch (event.template) {
    case EmailTemplate.work_item_assignment:
      return buildHostedMessage(
        context,
        HOSTED_NOTIFICATION_TEMPLATE_ALIASES[event.template],
        buildWorkItemVariables(context, event.payload)
      );
    case EmailTemplate.work_item_reassignment:
      return buildHostedMessage(
        context,
        HOSTED_NOTIFICATION_TEMPLATE_ALIASES[event.template],
        {
          ...buildWorkItemVariables(context, event.payload),
          NEW_ASSIGNEE_NAME:
            event.payload.newAssigneeName === null ||
            event.payload.newAssigneeName === undefined
              ? 'Unassigned'
              : normalizeRequiredTemplateText(
                  'NEW_ASSIGNEE_NAME',
                  event.payload.newAssigneeName
                ),
        }
      );
    case EmailTemplate.work_item_status_change:
      return buildHostedMessage(
        context,
        HOSTED_NOTIFICATION_TEMPLATE_ALIASES[event.template],
        {
          ...buildWorkItemVariables(context, event.payload),
          PREVIOUS_STATUS: formatWorkItemStatus(event.payload.previousStatus),
          NEXT_STATUS: formatWorkItemStatus(event.payload.nextStatus),
        }
      );
    case EmailTemplate.weekly_project_report:
      return buildHostedMessage(
        context,
        HOSTED_NOTIFICATION_TEMPLATE_ALIASES[event.template],
        {
          RECIPIENT_NAME: normalizeRequiredTemplateText(
            'RECIPIENT_NAME',
            context.recipientName
          ),
          PROJECT_NAME: normalizeRequiredTemplateText(
            'PROJECT_NAME',
            event.payload.projectName
          ),
          WEEK_LABEL: normalizeRequiredTemplateText(
            'WEEK_LABEL',
            event.payload.weekLabel
          ),
          COMPLETED_THIS_WEEK_COUNT: event.payload.completedThisWeekCount,
          CREATED_COUNT: event.payload.createdCount,
          OVERDUE_COUNT: event.payload.overdueCount,
          PROGRESS_PERCENT: event.payload.progressPercent,
          COMPLETED_COUNT: event.payload.completedCount,
          PENDING_COUNT: event.payload.pendingCount,
          TOTAL_COUNT: event.payload.totalCount,
          STATUS_SUMMARY: validateTemplateStringLength(
            'STATUS_SUMMARY',
            formatHostedStatusSummary(event.payload.statusSummary)
          ),
          ACTION_URL: buildActionUrl(context.frontendUrl, [
            'projects',
            event.payload.projectId,
          ]),
        }
      );
  }
}
