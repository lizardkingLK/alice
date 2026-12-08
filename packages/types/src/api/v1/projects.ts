import { z } from 'zod';
import type { projectsGetPayload } from '../../generated/prisma/models/projects.js';
import type { project_membersGetPayload } from '../../generated/prisma/models/project_members.js';
import { Constants } from '../../generated/supabase/database.types.js';
import {
  ProjectStatus as ProjectStatusEnum,
  type ProjectStatus,
} from '../../generated/prisma/enums.js';
import { UserRoleEnum, type UserRole } from '../../users.js';
import type { WorkItemType } from '../../work-item-types.js';
import { projectWorkflowConfigSchema } from './board-config.js';
import {
  emptyToUndefined,
  paginatedListLimitField,
  paginatedListPageField,
} from './query-preprocess.js';
import { ProjectFieldsConfigSchema } from './dynamic-fields.js';
import { initialSprintSchema } from './sprints.js';
import { initialProjectTeamSchema } from './teams.js';
import { withJiraProjectDtoFields } from './pm-external.js';
import { withGithubProjectDtoFields } from './vc-external.js';
import { projectIntegrationBindingItemSchema } from './integrations.js';

export * from './jira-import-types.js';
export { projectWorkflowConfigSchema };
export type { ProjectWorkflowConfig } from './board-config.js';
export {
  DynamicFieldTypeEnum,
  TemplateFieldCategoryEnum,
  TemplateFieldKeyEnum,
  DynamicFieldConfirmationModeEnum,
  DynamicFieldFormatEnum,
  DynamicFieldInputTypeEnum,
  DynamicFieldDocTypeEnum,
  DynamicFieldConstantsEnum,
  TypeofEnum,
  SchemaValidationStatusEnum,
  DYNAMIC_FIELD_TYPES,
  DynamicFieldPropertySchema,
  ProjectFieldsConfigSchema,
  type DynamicFieldProperty,
  type ProjectFieldsConfig,
} from './dynamic-fields.js';
export { ProjectStatusEnum };

/** Shared Supabase project column list for embeds / selects. */
export const PROJECT_PROJECTION = 'id, name, key' as const;

export type ProjectProjection = typeof PROJECT_PROJECTION;

export const FIGMA_PROJECT_URL_MESSAGE =
  'Enter a valid HTTPS Figma URL, for example https://www.figma.com/design/...';

/** Saved-link validation only. Figma OAuth is handled separately. */
export function isValidFigmaProjectUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const isFigmaHost =
      url.hostname === 'figma.com' || url.hostname === 'www.figma.com';
    return (
      url.protocol === 'https:' &&
      isFigmaHost &&
      url.pathname !== '/' &&
      url.username === '' &&
      url.password === '' &&
      url.port === ''
    );
  } catch {
    return false;
  }
}

export const figmaProjectUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(isValidFigmaProjectUrl, { message: FIGMA_PROJECT_URL_MESSAGE });

/**
 * Build a PostgREST project relation embed, e.g. `project:projects(id, name, key)`.
 * Pass a nested parent select when needed:
 * `work_item:work_items(id, title, type, ${projectRelationSelect()})`.
 */
export function projectRelationSelect(
  alias = 'project',
  projection: ProjectProjection = PROJECT_PROJECTION
): string {
  return `${alias}:projects(${projection})`;
}

/** Catalog type key (free-form). */
const workItemTypeField = z.string().trim().min(1);

const baseCreateProjectSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  key: z
    .string()
    .min(2, { message: 'Key must be at least 2 characters.' })
    .max(10, { message: 'Key must be at most 10 characters.' })
    .regex(/^[A-Z0-9]+$/, {
      message: 'Key must contain only uppercase letters and numbers.',
    }),
  description: z.string().nullable().optional(),
  owner_id: z.uuid({ message: 'Please select a valid owner.' }),
  start_date: z.string().or(z.null()).optional(),
  end_date: z.string().or(z.null()).optional(),
  status: z
    .enum(Constants.public.Enums.ProjectStatus)
    .default(ProjectStatusEnum.active),
  jira_project_key: z.string().nullable().optional(),
  jira_connection_id: z.uuid().nullable().optional(),
  github_repo: z.string().nullable().optional(),
  /** Links `projects.vc_connection_id` to the OAuth connection used for this repo. */
  github_connection_id: z.uuid().nullable().optional(),
  github_token: z.string().nullable().optional(),
  figma_url: figmaProjectUrlSchema.nullable().optional(),
  attributes_config: ProjectFieldsConfigSchema.nullable().optional(),
  workflow_config: projectWorkflowConfigSchema.nullable().optional(),
});

export const createProjectSchema = baseCreateProjectSchema
  .extend({
    sprint: initialSprintSchema.optional(),
    team: initialProjectTeamSchema.optional(),
    /** Extra project members on create (owner and actor are always included). */
    member_ids: z.array(z.uuid()).optional(),
    /** Org AI models to bind on create (bind-by-reference). */
    integration_bindings: z
      .array(projectIntegrationBindingItemSchema)
      .optional(),
  })
  .superRefine((data, context) => {
    if (!data.integration_bindings) {
      return;
    }
    const seen = new Set<string>();
    for (const [index, binding] of data.integration_bindings.entries()) {
      if (seen.has(binding.integration_id)) {
        context.addIssue({
          code: 'custom',
          message: 'Duplicate integration_id in bindings.',
          path: ['integration_bindings', index, 'integration_id'],
        });
        return;
      }
      seen.add(binding.integration_id);
    }
    const defaults = data.integration_bindings.filter(
      (row) => row.is_default_for_project
    );
    if (defaults.length > 1) {
      context.addIssue({
        code: 'custom',
        message: 'At most one binding may be the project default.',
        path: ['integration_bindings'],
      });
    }
  })
  .refine(
    (data) => {
      if (data.start_date && data.end_date) {
        const start = data.start_date.split('T')[0] ?? '';
        const end = data.end_date.split('T')[0] ?? '';
        return end >= start;
      }
      return true;
    },
    {
      message: 'End date must be on or after the start date.',
      path: ['end_date'],
    }
  )
  .refine(
    (data) => {
      if (data.start_date) {
        const today = new Date().toISOString().split('T')[0] ?? '';
        const start = data.start_date.split('T')[0] ?? '';
        return start >= today;
      }
      return true;
    },
    {
      message: 'Start date cannot be a past date.',
      path: ['start_date'],
    }
  )
  .refine(
    (data) => {
      if (data.end_date) {
        const today = new Date().toISOString().split('T')[0] ?? '';
        const end = data.end_date.split('T')[0] ?? '';
        return end >= today;
      }
      return true;
    },
    {
      message: 'End date cannot be a past date.',
      path: ['end_date'],
    }
  );

/** Team details supplied when creating a project. */
export type InitialProjectTeamInput = z.infer<typeof initialProjectTeamSchema>;

/** Per removed type: permanently delete rows, or convert to a kept type. */
export const workItemTypeRemovalStrategySchema = z
  .object({
    type: workItemTypeField,
    action: z.enum(['delete', 'migrate']),
    migrateTo: workItemTypeField.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.action === 'migrate') {
      if (!value.migrateTo) {
        ctx.addIssue({
          code: 'custom',
          message: 'migrateTo is required when action is migrate',
          path: ['migrateTo'],
        });
      } else if (value.migrateTo === value.type) {
        ctx.addIssue({
          code: 'custom',
          message: 'migrateTo must differ from the removed type',
          path: ['migrateTo'],
        });
      }
    }
  });

export const workItemTypeRemovalStrategiesSchema = z
  .array(workItemTypeRemovalStrategySchema)
  .max(50);

export type WorkItemTypeRemovalStrategy = z.infer<
  typeof workItemTypeRemovalStrategySchema
>;

export const updateProjectSchema = baseCreateProjectSchema
  .partial()
  .extend({
    workflow_config: projectWorkflowConfigSchema.nullable().optional(),
    /** Required when removing types that still have work items. */
    typeRemovalStrategies: workItemTypeRemovalStrategiesSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.start_date && data.end_date) {
        const start = data.start_date.split('T')[0] ?? '';
        const end = data.end_date.split('T')[0] ?? '';
        return end >= start;
      }
      return true;
    },
    {
      message: 'End date must be on or after the start date.',
      path: ['end_date'],
    }
  );

export type WorkItemTypeRemovalPreviewItem = {
  id: string;
  title: string;
  type: WorkItemType;
  status: string;
  record_status: string;
  parent_id: string | null;
  parent_title: string | null;
  jira_issue_key: string | null;
};

export type WorkItemTypeRemovalPreviewGroup = {
  type: WorkItemType;
  count: number;
  /** Kept parent types that currently allow this type as their child. */
  childSlotParents: WorkItemType[];
  items: WorkItemTypeRemovalPreviewItem[];
};

export type WorkItemTypeRemovalPreviewResponse = {
  groups: WorkItemTypeRemovalPreviewGroup[];
  totalAffected: number;
};

export type WorkItemTypeRemovalApplyResult = {
  detachedCount: number;
  deletedCount: number;
  migratedCount: number;
};

/**
 * Strip integration secrets before project rows reach clients.
 * Prefer `withGithubProjectDtoFields` when the row has `vc_*` columns.
 * Legacy: deletes `github_token` and adds `has_github_token`.
 */
export function withoutIntegrationSecrets<
  T extends {
    github_token?: string | null;
    vc_connection_id?: string | null;
    has_github_token?: boolean;
  },
>(project: T): Omit<T, 'github_token'> & { has_github_token: boolean } {
  const { github_token: githubToken, ...rest } = project;
  const hasToken =
    typeof rest.has_github_token === 'boolean'
      ? rest.has_github_token
      : Boolean(rest.vc_connection_id) || Boolean(githubToken);
  return {
    ...(rest as Omit<T, 'github_token'>),
    has_github_token: hasToken,
  };
}

/** @deprecated Prefer `withoutIntegrationSecrets` — same mapping. */
export const withoutGithubToken = withoutIntegrationSecrets;

type ProjectWireSource = {
  pm_connection_id?: string | null;
  pm_external?: unknown;
  vc_connection_id?: string | null;
  vc_external?: unknown;
  github_token?: string | null;
  has_github_token?: boolean;
};

const PROJECT_DB_ONLY_KEYS = [
  'pm_connection_id',
  'pm_external',
  'vc_connection_id',
  'vc_external',
] as const;

/**
 * DB/project row → client wire: `jira_*` + `github_*` aliases, no secrets,
 * no raw `pm_*` / `vc_*` columns.
 */
export function mapProjectRowForWire<T extends ProjectWireSource>(
  row: T
): Omit<T, 'github_token'> & {
  jira_connection_id: string | null;
  jira_project_key: string | null;
  github_repo: string | null;
  github_connection_id: string | null;
  has_github_token: boolean;
} {
  const aliased = withGithubProjectDtoFields(withJiraProjectDtoFields(row));
  const stripped = { ...aliased } as Record<string, unknown>;
  for (const key of PROJECT_DB_ONLY_KEYS) {
    delete stripped[key];
  }
  return withoutIntegrationSecrets(stripped as typeof aliased) as Omit<
    T,
    'github_token'
  > & {
    jira_connection_id: string | null;
    jira_project_key: string | null;
    github_repo: string | null;
    github_connection_id: string | null;
    has_github_token: boolean;
  };
}

export const projectOwnerSelect = {
  id: true,
  name: true,
  email: true,
} as const;

/**
 * Explicit project columns for PostgREST session/API readers.
 * Prefer this over `select('*')` so future secret columns are not pulled by default.
 */
export const PROJECT_SESSION_COLUMNS = [
  'id',
  'name',
  'key',
  'description',
  'status',
  'owner_id',
  'start_date',
  'end_date',
  'pm_connection_id',
  'pm_external',
  'vc_connection_id',
  'vc_external',
  'figma_url',
  'logo_url',
  'cover_picture',
  'attributes_config',
  'workflow_config',
  'created_by',
  'created_at',
  'updated_by',
  'updated_at',
  'deleted_at',
] as const;

export const projectSessionPostgrestSelect = PROJECT_SESSION_COLUMNS.join(', ');

export const projectListSelect = {
  id: true,
  name: true,
  key: true,
  description: true,
  owner_id: true,
  start_date: true,
  end_date: true,
  status: true,
  created_at: true,
  updated_at: true,
  logo_url: true,
  cover_picture: true,
  deleted_at: true,
  owner: { select: projectOwnerSelect },
} as const;

export const projectDetailSelect = {
  ...projectListSelect,
  attributes_config: true,
  workflow_config: true,
  pm_connection_id: true,
  pm_external: true,
  vc_connection_id: true,
  vc_external: true,
  figma_url: true,
} as const;

export type ProjectListRow = projectsGetPayload<{
  select: typeof projectListSelect;
}>;

export type ProjectDetailRow = projectsGetPayload<{
  select: typeof projectDetailSelect;
}>;

export const projectMemberUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  profile_picture: true,
} as const;

export const projectMemberSelect = {
  project_id: true,
  user_id: true,
  status: true,
  created_at: true,
  user: { select: projectMemberUserSelect },
} as const;

export type ProjectMemberRow = project_membersGetPayload<{
  select: typeof projectMemberSelect;
}>;

type ProjectStatusType =
  (typeof ProjectStatusEnum)[keyof typeof ProjectStatusEnum];

export const listProjectsQuerySchema = z.object({
  page: paginatedListPageField,
  limit: paginatedListLimitField(),
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(
        Object.values(ProjectStatusEnum) as [
          ProjectStatusType,
          ...ProjectStatusType[],
        ]
      )
      .optional()
  ),
  search: z.preprocess(emptyToUndefined, z.string().optional()),
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

export type ProjectRegistryPermissions = {
  role: UserRole;
  canCreate: boolean;
  canManage: boolean;
  canPurge: boolean;
};

export function getProjectRegistryPermissions(
  role: UserRole
): ProjectRegistryPermissions {
  const isAdmin = role === UserRoleEnum.admin;
  const isManager = role === UserRoleEnum.manager;
  return {
    role,
    canCreate: isAdmin,
    canManage: isAdmin || isManager,
    canPurge: isAdmin,
  };
}

export type ActorProjectsSummary = {
  id: string;
  name: string;
  key: string;
  description: string | null;
  status: ProjectStatus;
};

export type ListProjectsForActorResponse = {
  projects: ActorProjectsSummary[];
  totalCount: number;
  userRole: UserRole;
  permissions: ProjectRegistryPermissions;
};

/**
 * Unified project integrations read model (Phase F facade).
 * Source control / PM stay on `*_connections` + `pm_*`/`vc_*`; AI on bindings.
 */
export const projectIntegrationsSummarySchema = z.object({
  project_id: z.uuid(),
  source_control: z.object({
    provider: z.literal('github').nullable(),
    connected: z.boolean(),
    repo: z.string().nullable(),
    connection_id: z.uuid().nullable(),
  }),
  project_management: z.object({
    provider: z.literal('jira').nullable(),
    connected: z.boolean(),
    project_key: z.string().nullable(),
    connection_id: z.uuid().nullable(),
    site_url: z.url().nullable().default(null),
  }),
  design: z.object({
    figma: z.object({
      connected: z.boolean(),
      url: figmaProjectUrlSchema.nullable(),
    }),
  }),
  ai_agents: z.object({
    binding_count: z.number().int().nonnegative(),
    default_integration_id: z.uuid().nullable(),
  }),
});

export type ProjectIntegrationsSummary = z.infer<
  typeof projectIntegrationsSummarySchema
>;

export const projectIntegrationsSummaryResponseSchema = z.object({
  summary: projectIntegrationsSummarySchema,
});

export type ProjectIntegrationsSummaryResponse = z.infer<
  typeof projectIntegrationsSummaryResponseSchema
>;
