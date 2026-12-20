import { z } from 'zod';

const workerServerSchema = z
  .object({
    PORT: z.coerce.number(),
    DATABASE_URL: z.string().min(1),
    FRONTEND_URL: z.string().min(1),
    /** Local Redis for BullMQ — optional until workers are enabled. */
    REDIS_URL: z.string().min(1).optional(),
    /** Shared Bearer secret for api → worker enqueue. Required with REDIS_URL. */
    WORKER_ENQUEUE_SECRET: z.string().min(1).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.REDIS_URL && !value.WORKER_ENQUEUE_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['WORKER_ENQUEUE_SECRET'],
        message: 'WORKER_ENQUEUE_SECRET is required when REDIS_URL is set',
      });
    }
  });

type EnvSchemaType = z.infer<typeof workerServerSchema>;

const mock: EnvSchemaType = {
  PORT: 5001,
  DATABASE_URL: 'postgresql://localhost:5432/postgres',
  FRONTEND_URL: 'http://localhost:3000',
  REDIS_URL: undefined,
  WORKER_ENQUEUE_SECRET: undefined,
};

const processEnv = {
  PORT: process.env.PORT,
  DATABASE_URL: process.env.DATABASE_URL,
  FRONTEND_URL: process.env.FRONTEND_URL,
  REDIS_URL: process.env.REDIS_URL,
  WORKER_ENQUEUE_SECRET: process.env.WORKER_ENQUEUE_SECRET,
};

let data: EnvSchemaType;

if (process.env.GITHUB_ACTIONS === 'true') {
  console.log(
    'info. ci environment detected. skipping environment variable validation'
  );
  data = mock;
} else {
  const parsed = workerServerSchema.safeParse(processEnv);

  if (parsed.success === false) {
    console.log(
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
