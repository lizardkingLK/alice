import type { SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';

import {
  createR2Client,
  emptyR2Bucket,
  r2BucketsFromEnv,
  readR2Env,
} from './r2-storage.js';

export const PRISMA_MIGRATIONS_TABLE = '_prisma_migrations';

export function isSeedResetRequested(
  env: NodeJS.ProcessEnv = process.env,
  argv: readonly string[] = process.argv
): boolean {
  return env.SEED_RESET === '1' || argv.includes('--reset');
}

export function buildWipePublicAndAuthSql(): string {
  return `
DO $wipe$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '${PRISMA_MIGRATIONS_TABLE}'
  LOOP
    EXECUTE format(
      'TRUNCATE TABLE public.%I RESTART IDENTITY CASCADE',
      r.tablename
    );
  END LOOP;
END
$wipe$;

TRUNCATE TABLE auth.users CASCADE;
`;
}

export function isMissingStorageBucketError(message: string): boolean {
  return /not found|does not exist/i.test(message);
}

async function emptySeedStorageBuckets(): Promise<void> {
  const r2Env = readR2Env();
  if (!r2Env) {
    console.warn(
      'warn. R2 credentials missing; skipped object-storage wipe during seed reset.'
    );
    return;
  }

  const client = createR2Client(r2Env);
  for (const bucket of r2BucketsFromEnv()) {
    try {
      const removed = await emptyR2Bucket(client, bucket);
      console.log(
        `info. emptied storage bucket "${bucket}" (${removed} objects).`
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (isMissingStorageBucketError(message)) {
        console.warn(`warn. storage bucket "${bucket}" was not found.`);
        continue;
      }
      throw new Error(`Failed to empty storage bucket "${bucket}": ${message}`);
    }
  }
}

async function wipePublicAuthAndStorageRows(
  connectionString: string
): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(buildWipePublicAndAuthSql());
  } finally {
    await client.end();
  }
}

/**
 * Destructive: truncates public app tables (keeps `_prisma_migrations`),
 * deletes Auth users, and empties Alice R2 buckets when credentials exist.
 */
export async function resetDevData(
  _supabase: SupabaseClient,
  directUrl: string
): Promise<void> {
  await emptySeedStorageBuckets();
  await wipePublicAuthAndStorageRows(directUrl);
  console.log(
    'info. wiped public tables and auth.users. Storage buckets emptied via R2 when configured.'
  );
}
