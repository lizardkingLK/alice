import path from 'node:path';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import pg from 'pg';

import { dbPackageRoot } from './package-root.js';
import {
  createR2Client,
  listR2ObjectKeys,
  putR2Object,
  r2ObjectSize,
  readR2Env,
  SUPABASE_TO_R2_BUCKETS,
} from './r2-storage.js';
import { rewritePublicUrl } from './rewrite-public-storage-url.js';

dotenv.config({ path: path.join(dbPackageRoot(), '.env'), quiet: true });
dotenv.config({
  path: path.join(dbPackageRoot(), '../../apps/api/.env'),
  quiet: true,
});

const STORAGE_LIST_PAGE = 1000;

type Mode = 'copy' | 'dry-run' | 'verify-only' | 'rewrite-urls-only';

type PublicUrlRewrite = {
  readonly table: 'users' | 'projects';
  readonly column: string;
  readonly oldBucket: string;
  readonly r2Bucket: string;
  readonly publicBaseEnv: string;
};

const PUBLIC_URL_REWRITES: readonly PublicUrlRewrite[] = [
  {
    table: 'users',
    column: 'profile_picture',
    oldBucket: 'alice_storage_profile_pictures',
    r2Bucket: 'alice-storage-profile-pictures',
    publicBaseEnv: 'R2_PUBLIC_BASE_URL_PROFILE_PICTURES',
  },
  {
    table: 'users',
    column: 'cover_picture',
    oldBucket: 'alice_storage_profile_covers',
    r2Bucket: 'alice-storage-profile-covers',
    publicBaseEnv: 'R2_PUBLIC_BASE_URL_PROFILE_COVERS',
  },
  {
    table: 'projects',
    column: 'logo_url',
    oldBucket: 'alice_storage_project_logos',
    r2Bucket: 'alice-storage-project-logos',
    publicBaseEnv: 'R2_PUBLIC_BASE_URL_PROJECT_LOGOS',
  },
  {
    table: 'projects',
    column: 'cover_picture',
    oldBucket: 'alice_storage_project_covers',
    r2Bucket: 'alice-storage-project-covers',
    publicBaseEnv: 'R2_PUBLIC_BASE_URL_PROJECT_COVERS',
  },
];

function parseMode(argv: readonly string[]): Mode {
  if (argv.includes('--dry-run')) {
    return 'dry-run';
  }
  if (argv.includes('--verify-only')) {
    return 'verify-only';
  }
  if (argv.includes('--rewrite-urls-only')) {
    return 'rewrite-urls-only';
  }
  return 'copy';
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

function joinStoragePath(prefix: string, name: string): string {
  return prefix ? `${prefix}/${name}` : name;
}

async function listSupabaseObjectPaths(
  supabase: SupabaseClient,
  bucket: string,
  prefix: string
): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit: STORAGE_LIST_PAGE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });

    if (error) {
      if (/not found|does not exist/i.test(error.message)) {
        return [];
      }
      throw new Error(
        `Failed to list storage bucket "${bucket}": ${error.message}`
      );
    }

    const entries = data ?? [];
    for (const entry of entries) {
      const childPath = joinStoragePath(prefix, entry.name);
      if (entry.id) {
        paths.push(childPath);
      } else {
        const nested = await listSupabaseObjectPaths(
          supabase,
          bucket,
          childPath
        );
        paths.push(...nested);
      }
    }

    if (entries.length < STORAGE_LIST_PAGE) {
      break;
    }
    offset += STORAGE_LIST_PAGE;
  }

  return paths;
}

async function copyBucket(options: {
  supabase: SupabaseClient;
  r2: ReturnType<typeof createR2Client>;
  supabaseBucket: string;
  r2Bucket: string;
  mode: Mode;
}): Promise<{ sourceCount: number; copied: number; skipped: number }> {
  const paths = await listSupabaseObjectPaths(
    options.supabase,
    options.supabaseBucket,
    ''
  );
  let copied = 0;
  let skipped = 0;

  console.log(
    `info. ${options.supabaseBucket} -> ${options.r2Bucket}: ${paths.length} objects.`
  );

  if (options.mode === 'dry-run' || options.mode === 'verify-only') {
    return { sourceCount: paths.length, copied, skipped };
  }

  for (const objectPath of paths) {
    const { data, error } = await options.supabase.storage
      .from(options.supabaseBucket)
      .download(objectPath);
    if (error || !data) {
      throw new Error(
        `Failed to download ${options.supabaseBucket}/${objectPath}: ${error?.message ?? 'missing body'}`
      );
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    const existingSize = await r2ObjectSize(
      options.r2,
      options.r2Bucket,
      objectPath
    );
    if (existingSize !== null && existingSize === buffer.length) {
      skipped += 1;
      continue;
    }

    await putR2Object(
      options.r2,
      options.r2Bucket,
      objectPath,
      buffer,
      data.type || 'application/octet-stream'
    );
    copied += 1;
  }

  return { sourceCount: paths.length, copied, skipped };
}

async function verifyCounts(options: {
  supabase: SupabaseClient;
  r2: ReturnType<typeof createR2Client>;
}): Promise<void> {
  for (const mapping of SUPABASE_TO_R2_BUCKETS) {
    const source = await listSupabaseObjectPaths(
      options.supabase,
      mapping.supabase,
      ''
    );
    const dest = await listR2ObjectKeys(options.r2, mapping.r2);
    if (source.length !== dest.length) {
      throw new Error(
        `Count mismatch for ${mapping.supabase}: supabase=${source.length} r2=${dest.length}`
      );
    }
    console.log(`info. verified ${mapping.r2}: ${dest.length} objects.`);
  }
}

async function rewriteStoredPublicUrls(
  client: pg.Client,
  mode: Mode
): Promise<void> {
  for (const rewrite of PUBLIC_URL_REWRITES) {
    const publicBaseUrl = requiredEnv(rewrite.publicBaseEnv);
    const result = await client.query<{ id: string; url: string | null }>(
      `SELECT id, ${rewrite.column} AS url FROM public.${rewrite.table} WHERE ${rewrite.column} IS NOT NULL`
    );

    let changes = 0;
    for (const row of result.rows) {
      if (!row.url) {
        continue;
      }
      const next = rewritePublicUrl(
        row.url,
        rewrite.oldBucket,
        rewrite.r2Bucket,
        publicBaseUrl
      );
      if (!next || next === row.url) {
        continue;
      }
      changes += 1;
      if (mode === 'copy' || mode === 'rewrite-urls-only') {
        await client.query(
          `UPDATE public.${rewrite.table} SET ${rewrite.column} = $1 WHERE id = $2`,
          [next, row.id]
        );
      }
    }

    console.log(
      `info. ${rewrite.table}.${rewrite.column}: ${changes} public URL(s) ${mode === 'copy' || mode === 'rewrite-urls-only' ? 'rewritten' : 'would change'}.`
    );
  }
}

async function main(): Promise<void> {
  const mode = parseMode(process.argv);
  console.log(`info. storage copy mode=${mode}`);

  if (mode !== 'rewrite-urls-only') {
    const r2Env = readR2Env();
    if (!r2Env) {
      throw new Error(
        'R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required.'
      );
    }

    const supabase = createClient(
      requiredEnv('SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
    );
    const r2 = createR2Client(r2Env);

    for (const mapping of SUPABASE_TO_R2_BUCKETS) {
      const result = await copyBucket({
        supabase,
        r2,
        supabaseBucket: mapping.supabase,
        r2Bucket: mapping.r2,
        mode,
      });
      if (mode === 'copy') {
        console.log(
          `info. copied ${result.copied}, skipped ${result.skipped} in ${mapping.r2}.`
        );
      }
    }

    if (mode !== 'dry-run') {
      await verifyCounts({ supabase, r2 });
    }
  }

  const db = new pg.Client({ connectionString: requiredEnv('DIRECT_URL') });
  await db.connect();
  try {
    await rewriteStoredPublicUrls(
      db,
      mode === 'verify-only' || mode === 'dry-run' ? 'dry-run' : mode
    );
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`error. ${message}`);
  process.exitCode = 1;
});
