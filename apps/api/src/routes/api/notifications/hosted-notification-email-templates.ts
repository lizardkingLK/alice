import {
  WORK_ITEM_STATUSES,
  WorkItemStatusEnum,
  type WorkItemStatus,
} from '@repo/types';
import { EmailTemplate } from '@repo/types/prisma';
import type { ResendHostedTemplateMessage } from '../../../lib/email/email-transport';
import {
  buildValidatedFrontendUrl,
  escapeEmailHtml,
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

export const HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2 = {
  [EmailTemplate.work_item_assignment]: 'work-item-assignment-v2',
  [EmailTemplate.work_item_reassignment]: 'work-item-reassignment-v2',
  [EmailTemplate.work_item_status_change]: 'work-item-status-change-v2',
  [EmailTemplate.weekly_project_report]: 'weekly-project-report-v2',
} as const satisfies Record<EmailTemplate, string>;

export type HostedNotificationTemplateAliasV2 =
  (typeof HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2)[EmailTemplate];

export type HostedNotificationTemplateContract = {
  readonly templateAlias: HostedNotificationTemplateAliasV2;
  readonly templateVariables: ResendHostedTemplateMessage['templateVariables'];
};

const V2_BASE_WORK_ITEM_KEYS = [
  'RECIPIENT_NAME',
  'RECIPIENT_NAME_HTML',
  'WORK_ITEM_TITLE',
  'WORK_ITEM_TITLE_HTML',
  'ACTOR_NAME',
  'ACTOR_NAME_HTML',
  'ACTION_URL',
  'ACTION_URL_HTML',
] as const;

const V2_TEMPLATE_VARIABLE_KEYS = {
  [EmailTemplate.work_item_assignment]: V2_BASE_WORK_ITEM_KEYS,
  [EmailTemplate.work_item_reassignment]: [
    ...V2_BASE_WORK_ITEM_KEYS,
    'NEW_ASSIGNEE_NAME',
    'NEW_ASSIGNEE_NAME_HTML',
  ],
  [EmailTemplate.work_item_status_change]: [
    ...V2_BASE_WORK_ITEM_KEYS,
    'PREVIOUS_STATUS',
    'PREVIOUS_STATUS_HTML',
    'NEXT_STATUS',
    'NEXT_STATUS_HTML',
  ],
  [EmailTemplate.weekly_project_report]: [
    'RECIPIENT_NAME',
    'RECIPIENT_NAME_HTML',
    'PROJECT_NAME',
    'PROJECT_NAME_HTML',
    'WEEK_LABEL',
    'WEEK_LABEL_HTML',
    'COMPLETED_THIS_WEEK_COUNT',
    'CREATED_COUNT',
    'OVERDUE_COUNT',
    'PROGRESS_PERCENT',
    'COMPLETED_COUNT',
    'PENDING_COUNT',
    'TOTAL_COUNT',
    'STATUS_SUMMARY',
    'STATUS_SUMMARY_HTML',
    'ACTION_URL',
    'ACTION_URL_HTML',
  ],
} as const satisfies Record<EmailTemplate, readonly string[]>;

const V2_WEEKLY_NUMBER_KEYS = new Set([
  'COMPLETED_THIS_WEEK_COUNT',
  'CREATED_COUNT',
  'OVERDUE_COUNT',
  'PROGRESS_PERCENT',
  'COMPLETED_COUNT',
  'PENDING_COUNT',
  'TOTAL_COUNT',
]);

const V2_BASE_WORK_ITEM_TEXT_PAIRS = [
  ['RECIPIENT_NAME', 'RECIPIENT_NAME_HTML', TEMPLATE_TEXT_MAX_LENGTH],
  ['WORK_ITEM_TITLE', 'WORK_ITEM_TITLE_HTML', TEMPLATE_TEXT_MAX_LENGTH],
  ['ACTOR_NAME', 'ACTOR_NAME_HTML', TEMPLATE_TEXT_MAX_LENGTH],
] as const;

const V2_TEMPLATE_TEXT_PAIRS = {
  [EmailTemplate.work_item_assignment]: V2_BASE_WORK_ITEM_TEXT_PAIRS,
  [EmailTemplate.work_item_reassignment]: [
    ...V2_BASE_WORK_ITEM_TEXT_PAIRS,
    ['NEW_ASSIGNEE_NAME', 'NEW_ASSIGNEE_NAME_HTML', TEMPLATE_TEXT_MAX_LENGTH],
  ],
  [EmailTemplate.work_item_status_change]: [
    ...V2_BASE_WORK_ITEM_TEXT_PAIRS,
    ['PREVIOUS_STATUS', 'PREVIOUS_STATUS_HTML', TEMPLATE_TEXT_MAX_LENGTH],
    ['NEXT_STATUS', 'NEXT_STATUS_HTML', TEMPLATE_TEXT_MAX_LENGTH],
  ],
  [EmailTemplate.weekly_project_report]: [
    ['RECIPIENT_NAME', 'RECIPIENT_NAME_HTML', TEMPLATE_TEXT_MAX_LENGTH],
    ['PROJECT_NAME', 'PROJECT_NAME_HTML', TEMPLATE_TEXT_MAX_LENGTH],
    ['WEEK_LABEL', 'WEEK_LABEL_HTML', TEMPLATE_TEXT_MAX_LENGTH],
    ['STATUS_SUMMARY', 'STATUS_SUMMARY_HTML', TEMPLATE_VARIABLE_MAX_LENGTH],
  ],
} as const satisfies Record<
  EmailTemplate,
  readonly (readonly [string, string, number])[]
>;

function validateV2TextPair(
  variables: Readonly<Record<string, string | number>>,
  rawKey: string,
  htmlKey: string,
  maxLength: number
): void {
  const raw = variables[rawKey];
  const html = variables[htmlKey];
  if (
    typeof raw !== 'string' ||
    normalizeEmailDisplayText(raw, '', maxLength) !== raw
  ) {
    throw new Error(`Hosted V2 template variable ${rawKey} is not normalized.`);
  }
  if (html !== escapeEmailHtml(raw)) {
    throw new Error(
      `Hosted V2 template variable ${htmlKey} does not match ${rawKey}.`
    );
  }
}

function validateV2ActionUrlPair(
  variables: Readonly<Record<string, string | number>>
): void {
  const raw = variables.ACTION_URL;
  const html = variables.ACTION_URL_HTML;
  if (
    typeof raw !== 'string' ||
    raw.length > TEMPLATE_VARIABLE_MAX_LENGTH ||
    raw.trim() !== raw
  ) {
    throw new Error('Hosted V2 template variable ACTION_URL is invalid.');
  }
  try {
    buildValidatedFrontendUrl(raw, []);
    if (new URL(raw).toString() !== raw) {
      throw new Error('Action URL is not canonical.');
    }
  } catch {
    throw new Error('Hosted V2 template variable ACTION_URL is unsafe.');
  }
  if (html !== escapeEmailHtml(raw)) {
    throw new Error(
      'Hosted V2 template variable ACTION_URL_HTML does not match ACTION_URL.'
    );
  }
}

export function validateHostedNotificationTemplateContractV2(
  template: EmailTemplate,
  contract: {
    readonly templateAlias: string;
    readonly templateVariables: Readonly<Record<string, string | number>>;
  }
): void {
  if (
    contract.templateAlias !== HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2[template]
  ) {
    throw new Error(
      'Hosted V2 template alias does not match the notification template.'
    );
  }
  const expectedKeys = V2_TEMPLATE_VARIABLE_KEYS[template];
  const actualKeys = Object.keys(contract.templateVariables);
  if (
    actualKeys.length !== expectedKeys.length ||
    expectedKeys.some((key) => !Object.hasOwn(contract.templateVariables, key))
  ) {
    throw new Error(
      'Hosted V2 template variables do not match the template contract.'
    );
  }
  for (const key of expectedKeys) {
    const value = contract.templateVariables[key];
    if (V2_WEEKLY_NUMBER_KEYS.has(key)) {
      if (!Number.isInteger(value) || (value as number) < 0) {
        throw new Error(`Hosted V2 template variable ${key} is invalid.`);
      }
      if (key === 'PROGRESS_PERCENT' && (value as number) > 100) {
        throw new Error(`Hosted V2 template variable ${key} is invalid.`);
      }
    } else if (
      typeof value !== 'string' ||
      value.length === 0 ||
      value.length > TEMPLATE_VARIABLE_MAX_LENGTH
    ) {
      throw new Error(`Hosted V2 template variable ${key} is invalid.`);
    }
  }
  for (const [rawKey, htmlKey, maxLength] of V2_TEMPLATE_TEXT_PAIRS[template]) {
    validateV2TextPair(contract.templateVariables, rawKey, htmlKey, maxLength);
  }
  validateV2ActionUrlPair(contract.templateVariables);
}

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

function buildV2TextVariables(name: string, value: string) {
  const raw = normalizeEmailDisplayText(value, '', TEMPLATE_TEXT_MAX_LENGTH);
  if (!raw) {
    throw new Error(`Hosted template variable ${name} is required.`);
  }
  return {
    raw,
    html: validateTemplateStringLength(`${name}_HTML`, escapeEmailHtml(raw)),
  } as const;
}

function buildV2ActionUrl(
  frontendUrl: string,
  pathSegments: readonly string[]
) {
  const raw = buildActionUrl(frontendUrl, pathSegments);
  return {
    raw,
    html: validateTemplateStringLength('ACTION_URL_HTML', escapeEmailHtml(raw)),
  } as const;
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

/**
 * Resolves the immutable V2 provider request at enqueue time. Raw values are
 * used only by the provider subject/plain-text fields; *_HTML values are used
 * only in HTML text or quoted attribute contexts.
 */
export function buildHostedNotificationTemplateContractV2(input: {
  readonly recipientName: string;
  readonly frontendUrl: string;
  readonly event: NotificationEmailEvent;
}): HostedNotificationTemplateContract {
  const event = parseNotificationEmailEvent(input.event);
  const recipient = buildV2TextVariables('RECIPIENT_NAME', input.recipientName);

  if (event.template === EmailTemplate.weekly_project_report) {
    const project = buildV2TextVariables(
      'PROJECT_NAME',
      event.payload.projectName
    );
    const week = buildV2TextVariables('WEEK_LABEL', event.payload.weekLabel);
    const summary = validateTemplateStringLength(
      'STATUS_SUMMARY',
      formatHostedStatusSummary(event.payload.statusSummary)
    );
    const action = buildV2ActionUrl(input.frontendUrl, [
      'projects',
      event.payload.projectId,
    ]);
    return {
      templateAlias: HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2[event.template],
      templateVariables: {
        RECIPIENT_NAME: recipient.raw,
        RECIPIENT_NAME_HTML: recipient.html,
        PROJECT_NAME: project.raw,
        PROJECT_NAME_HTML: project.html,
        WEEK_LABEL: week.raw,
        WEEK_LABEL_HTML: week.html,
        COMPLETED_THIS_WEEK_COUNT: event.payload.completedThisWeekCount,
        CREATED_COUNT: event.payload.createdCount,
        OVERDUE_COUNT: event.payload.overdueCount,
        PROGRESS_PERCENT: event.payload.progressPercent,
        COMPLETED_COUNT: event.payload.completedCount,
        PENDING_COUNT: event.payload.pendingCount,
        TOTAL_COUNT: event.payload.totalCount,
        STATUS_SUMMARY: summary,
        STATUS_SUMMARY_HTML: escapeEmailHtml(summary),
        ACTION_URL: action.raw,
        ACTION_URL_HTML: action.html,
      },
    };
  }

  const title = buildV2TextVariables(
    'WORK_ITEM_TITLE',
    event.payload.workItemTitle
  );
  const actor = buildV2TextVariables('ACTOR_NAME', event.payload.actorName);
  const action = buildV2ActionUrl(input.frontendUrl, [
    'work-items',
    event.payload.workItemId,
  ]);
  const baseVariables = {
    RECIPIENT_NAME: recipient.raw,
    RECIPIENT_NAME_HTML: recipient.html,
    WORK_ITEM_TITLE: title.raw,
    WORK_ITEM_TITLE_HTML: title.html,
    ACTOR_NAME: actor.raw,
    ACTOR_NAME_HTML: actor.html,
    ACTION_URL: action.raw,
    ACTION_URL_HTML: action.html,
  } as const;

  switch (event.template) {
    case EmailTemplate.work_item_assignment:
      return {
        templateAlias: HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2[event.template],
        templateVariables: baseVariables,
      };
    case EmailTemplate.work_item_reassignment: {
      const assignee = buildV2TextVariables(
        'NEW_ASSIGNEE_NAME',
        event.payload.newAssigneeName ?? 'Unassigned'
      );
      return {
        templateAlias: HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2[event.template],
        templateVariables: {
          ...baseVariables,
          NEW_ASSIGNEE_NAME: assignee.raw,
          NEW_ASSIGNEE_NAME_HTML: assignee.html,
        },
      };
    }
    case EmailTemplate.work_item_status_change: {
      const previousStatus = formatWorkItemStatus(event.payload.previousStatus);
      const nextStatus = formatWorkItemStatus(event.payload.nextStatus);
      return {
        templateAlias: HOSTED_NOTIFICATION_TEMPLATE_ALIASES_V2[event.template],
        templateVariables: {
          ...baseVariables,
          PREVIOUS_STATUS: previousStatus,
          PREVIOUS_STATUS_HTML: escapeEmailHtml(previousStatus),
          NEXT_STATUS: nextStatus,
          NEXT_STATUS_HTML: escapeEmailHtml(nextStatus),
        },
      };
    }
  }
}
