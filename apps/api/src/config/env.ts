import { z } from 'zod';

const rolloutFlagSchema = z.enum(['true', 'false']).default('false');

function validateNotificationEmailRollout(
  config: {
    RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: 'true' | 'false';
    NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: 'true' | 'false';
  },
  context: z.RefinementCtx
) {
  if (
    config.RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED === 'true' &&
    config.NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED !== 'true'
  ) {
    context.addIssue({
      code: 'custom',
      path: ['RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED'],
      message:
        'Hosted notification templates require delivery metadata writes.',
    });
  }
}

export const notificationEmailRolloutSchema = z
  .object({
    RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: rolloutFlagSchema,
    NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: rolloutFlagSchema,
  })
  .superRefine(validateNotificationEmailRollout);

export const serverSchema = z
  .object({
    PORT: z.coerce.number(),
    FRONTEND_URL: z.string().min(1),
    // Blank values are treated as unconfigured by the Resend adapter so an
    // optional email integration cannot prevent the API from starting.
    RESEND_API_KEY: z.string().optional(),
    TRANSACTIONAL_EMAIL_FROM: z.string().optional(),
    RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: rolloutFlagSchema,
    NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: rolloutFlagSchema,
    SUPABASE_URL: z.url(),
    SUPABASE_ANON_KEY: z.string().min(1),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    PUSHER_APP_ID: z.string().min(1),
    PUSHER_KEY: z.string().min(1),
    PUSHER_SECRET: z.string().min(1),
    PUSHER_CLUSTER: z.string().min(1),
    STORAGE_BUCKET_ATTACHMENTS: z.string().min(1),
    STORAGE_BUCKET_PROFILE_PICTURES: z.string().min(1),
    STORAGE_BUCKET_PROFILE_COVERS: z.string().min(1),
    STORAGE_BUCKET_PROJECT_LOGOS: z.string().min(1),
    STORAGE_BUCKET_PROJECT_COVERS: z.string().min(1),
    STORAGE_BUCKET_CHAT_HISTORY: z.string().min(1),
    STORAGE_BUCKET_CHAT_ATTACHMENTS: z.string().min(1),
    /**
     * Base64-encoded 32-byte key for AES-256-GCM encryption of integration
     * secrets (GitHub PATs, Jira OAuth tokens). Server-only.
     */
    INTEGRATION_TOKEN_ENCRYPTION_KEY: z.string().min(1).optional(),
    /** Atlassian OAuth (3LO) app credentials — optional until Jira Connect is used. */
    ATLASSIAN_CLIENT_ID: z.string().min(1).optional(),
    ATLASSIAN_CLIENT_SECRET: z.string().min(1).optional(),
    ATLASSIAN_REDIRECT_URI: z.string().min(1).optional(),
    /** Figma OAuth app credentials — optional until Connect Figma is used. */
    FIGMA_CLIENT_ID: z.string().min(1).optional(),
    FIGMA_CLIENT_SECRET: z.string().min(1).optional(),
    FIGMA_REDIRECT_URI: z.string().min(1).optional(),
    /** Shared credential/token coordinator rollout switches. Both default off. */
    FIGMA_SHARED_OAUTH_ENABLED: z.enum(['true', 'false']).default('false'),
    FIGMA_SHARED_OAUTH_401_RECOVERY_ENABLED: z
      .enum(['true', 'false'])
      .default('false'),
    /**
     * GitHub App credentials (install identity + webhooks) — optional until
     * App install / webhook handlers consume them.
     */
    GITHUB_APP_ID: z.string().min(1).optional(),
    GITHUB_APP_PRIVATE_KEY: z.string().min(1).optional(),
    GITHUB_APP_WEBHOOK_SECRET: z.string().min(1).optional(),
    /**
     * Upstash (or local) Redis URL for BullMQ producers — optional until
     * webhook enqueue / other 202 job paths are enabled.
     */
    REDIS_URL: z.string().min(1).optional(),
    /** All cron routes require `Authorization: Bearer <CRON_SECRET>`. */
    CRON_SECRET: z.string().min(1),
    EMAIL_RECONCILIATION_ENABLED: z.enum(['true', 'false']).default('false'),
    EMAIL_OUTBOX_PROCESSING_ENABLED: z.enum(['true', 'false']).default('false'),
    WEEKLY_REPORT_GENERATION_ENABLED: z
      .enum(['true', 'false'])
      .default('false'),
    /**
     * Workspace seat cap for subscription planning. Off until ops turns it on.
     * `USER_LIMIT` is the active-user ceiling when the toggle is true.
     */
    USER_LIMIT_ENABLED: z.enum(['true', 'false']).default('false'),
    USER_LIMIT: z.coerce.number().int().positive().default(10),
    /** Pooled Postgres URL for Prisma Client (Supavisor session mode, port 5432). */
    DATABASE_URL: z.string().min(1),
  })
  .superRefine(validateNotificationEmailRollout);

type EnvSchemaType = z.infer<typeof serverSchema>;

const mock: EnvSchemaType = {
  PORT: 5000,
  FRONTEND_URL: 'http://localhost:3000',
  RESEND_API_KEY: undefined,
  TRANSACTIONAL_EMAIL_FROM: undefined,
  RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: 'false',
  NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: 'false',
  SUPABASE_URL: 'https://supabase.co',
  SUPABASE_ANON_KEY: 'mock',
  SUPABASE_SERVICE_ROLE_KEY: 'mock',
  PUSHER_APP_ID: 'mock-pusher-app-id',
  PUSHER_KEY: 'mock-pusher-key',
  PUSHER_SECRET: 'mock-pusher-secret',
  PUSHER_CLUSTER: 'mt1',
  STORAGE_BUCKET_ATTACHMENTS: 'alice_storage_attachments',
  STORAGE_BUCKET_PROFILE_PICTURES: 'alice_storage_profile_pictures',
  STORAGE_BUCKET_PROFILE_COVERS: 'alice_storage_profile_covers',
  STORAGE_BUCKET_PROJECT_LOGOS: 'alice_storage_project_logos',
  STORAGE_BUCKET_PROJECT_COVERS: 'alice_storage_project_covers',
  STORAGE_BUCKET_CHAT_HISTORY: 'alice_storage_chat_history',
  STORAGE_BUCKET_CHAT_ATTACHMENTS: 'alice_storage_chat_attachments',
  INTEGRATION_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  ATLASSIAN_CLIENT_ID: 'mock-atlassian-client-id',
  ATLASSIAN_CLIENT_SECRET: 'mock-atlassian-client-secret',
  ATLASSIAN_REDIRECT_URI: 'http://localhost:5000/api/jira/oauth/callback',
  FIGMA_CLIENT_ID: 'mock-figma-client-id',
  FIGMA_CLIENT_SECRET: 'mock-figma-client-secret',
  FIGMA_REDIRECT_URI: 'http://localhost:5000/api/figma/oauth/callback',
  FIGMA_SHARED_OAUTH_ENABLED: 'false',
  FIGMA_SHARED_OAUTH_401_RECOVERY_ENABLED: 'false',
  GITHUB_APP_ID: '123456',
  // Unset in CI mock — App JWT tests generate keys locally / stub auth helpers.
  GITHUB_APP_PRIVATE_KEY: undefined,
  GITHUB_APP_WEBHOOK_SECRET: 'ci-github-app-webhook-secret',
  REDIS_URL: undefined,
  CRON_SECRET: 'mock-cron-secret',
  EMAIL_RECONCILIATION_ENABLED: 'false',
  EMAIL_OUTBOX_PROCESSING_ENABLED: 'false',
  WEEKLY_REPORT_GENERATION_ENABLED: 'false',
  USER_LIMIT_ENABLED: 'false',
  USER_LIMIT: 10,
  DATABASE_URL: 'postgresql://localhost:5432/postgres',
};

const processEnv = {
  PORT: process.env.PORT,
  FRONTEND_URL: process.env.FRONTEND_URL,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  TRANSACTIONAL_EMAIL_FROM: process.env.TRANSACTIONAL_EMAIL_FROM,
  RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED:
    process.env.RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED,
  NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED:
    process.env.NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED,
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  PUSHER_APP_ID: process.env.PUSHER_APP_ID,
  PUSHER_KEY: process.env.PUSHER_KEY,
  PUSHER_SECRET: process.env.PUSHER_SECRET,
  PUSHER_CLUSTER: process.env.PUSHER_CLUSTER,
  STORAGE_BUCKET_ATTACHMENTS: process.env.STORAGE_BUCKET_ATTACHMENTS,
  STORAGE_BUCKET_PROFILE_PICTURES: process.env.STORAGE_BUCKET_PROFILE_PICTURES,
  STORAGE_BUCKET_PROFILE_COVERS: process.env.STORAGE_BUCKET_PROFILE_COVERS,
  STORAGE_BUCKET_PROJECT_LOGOS: process.env.STORAGE_BUCKET_PROJECT_LOGOS,
  STORAGE_BUCKET_PROJECT_COVERS: process.env.STORAGE_BUCKET_PROJECT_COVERS,
  STORAGE_BUCKET_CHAT_HISTORY: process.env.STORAGE_BUCKET_CHAT_HISTORY,
  STORAGE_BUCKET_CHAT_ATTACHMENTS: process.env.STORAGE_BUCKET_CHAT_ATTACHMENTS,
  INTEGRATION_TOKEN_ENCRYPTION_KEY:
    process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY,
  ATLASSIAN_CLIENT_ID: process.env.ATLASSIAN_CLIENT_ID,
  ATLASSIAN_CLIENT_SECRET: process.env.ATLASSIAN_CLIENT_SECRET,
  ATLASSIAN_REDIRECT_URI: process.env.ATLASSIAN_REDIRECT_URI,
  FIGMA_CLIENT_ID: process.env.FIGMA_CLIENT_ID,
  FIGMA_CLIENT_SECRET: process.env.FIGMA_CLIENT_SECRET,
  FIGMA_REDIRECT_URI: process.env.FIGMA_REDIRECT_URI,
  FIGMA_SHARED_OAUTH_ENABLED: process.env.FIGMA_SHARED_OAUTH_ENABLED,
  FIGMA_SHARED_OAUTH_401_RECOVERY_ENABLED:
    process.env.FIGMA_SHARED_OAUTH_401_RECOVERY_ENABLED,
  GITHUB_APP_ID: process.env.GITHUB_APP_ID,
  GITHUB_APP_PRIVATE_KEY: process.env.GITHUB_APP_PRIVATE_KEY,
  GITHUB_APP_WEBHOOK_SECRET: process.env.GITHUB_APP_WEBHOOK_SECRET,
  REDIS_URL: process.env.REDIS_URL,
  CRON_SECRET: process.env.CRON_SECRET,
  EMAIL_RECONCILIATION_ENABLED: process.env.EMAIL_RECONCILIATION_ENABLED,
  EMAIL_OUTBOX_PROCESSING_ENABLED: process.env.EMAIL_OUTBOX_PROCESSING_ENABLED,
  WEEKLY_REPORT_GENERATION_ENABLED:
    process.env.WEEKLY_REPORT_GENERATION_ENABLED,
  USER_LIMIT_ENABLED: process.env.USER_LIMIT_ENABLED,
  USER_LIMIT: process.env.USER_LIMIT,
  DATABASE_URL: process.env.DATABASE_URL,
};

let data: EnvSchemaType;

if (process.env.GITHUB_ACTIONS === 'true') {
  console.log(
    'info. ci environment detected. skipping environment variable validation.'
  );
  data = mock;
} else {
  const parsed = serverSchema.safeParse(processEnv);

  if (parsed.success === false) {
    console.error(
      '\x1b[31m%s\x1b[0m',
      'error. invalid or missing environment variables:\n',
      z.treeifyError(parsed.error)
    );

    throw new Error(
      'error. build terminated due to invalid environment variables.'
    );
  }

  data = parsed.data;
}

export const env = data;
