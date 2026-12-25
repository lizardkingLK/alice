import {
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export type R2Env = {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly endpoint?: string;
};

export const DEFAULT_R2_BUCKETS = [
  'alice-storage-attachments',
  'alice-storage-chat-attachments',
  'alice-storage-chat-history',
  'alice-storage-profile-covers',
  'alice-storage-profile-pictures',
  'alice-storage-project-covers',
  'alice-storage-project-logos',
] as const;

export const SUPABASE_TO_R2_BUCKETS = [
  {
    supabase: 'alice_storage_attachments',
    r2: 'alice-storage-attachments',
  },
  {
    supabase: 'alice_storage_chat_attachments',
    r2: 'alice-storage-chat-attachments',
  },
  {
    supabase: 'alice_storage_chat_history',
    r2: 'alice-storage-chat-history',
  },
  {
    supabase: 'alice_storage_profile_covers',
    r2: 'alice-storage-profile-covers',
  },
  {
    supabase: 'alice_storage_profile_pictures',
    r2: 'alice-storage-profile-pictures',
  },
  {
    supabase: 'alice_storage_project_covers',
    r2: 'alice-storage-project-covers',
  },
  {
    supabase: 'alice_storage_project_logos',
    r2: 'alice-storage-project-logos',
  },
] as const;

export function readR2Env(env: NodeJS.ProcessEnv = process.env): R2Env | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    endpoint: env.R2_ENDPOINT?.trim() || undefined,
  };
}

export function createR2Client(config: R2Env): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint:
      config.endpoint || `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

export function isR2NotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === 'NotFound' ||
    candidate.name === 'NoSuchKey' ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

export function r2BucketsFromEnv(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  return [
    env.STORAGE_BUCKET_ATTACHMENTS ?? DEFAULT_R2_BUCKETS[0],
    env.STORAGE_BUCKET_CHAT_ATTACHMENTS ?? DEFAULT_R2_BUCKETS[1],
    env.STORAGE_BUCKET_CHAT_HISTORY ?? DEFAULT_R2_BUCKETS[2],
    env.STORAGE_BUCKET_PROFILE_COVERS ?? DEFAULT_R2_BUCKETS[3],
    env.STORAGE_BUCKET_PROFILE_PICTURES ?? DEFAULT_R2_BUCKETS[4],
    env.STORAGE_BUCKET_PROJECT_COVERS ?? DEFAULT_R2_BUCKETS[5],
    env.STORAGE_BUCKET_PROJECT_LOGOS ?? DEFAULT_R2_BUCKETS[6],
  ];
}

export async function listR2ObjectKeys(
  client: S3Client,
  bucket: string
): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;

  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        ContinuationToken: continuationToken,
      })
    );
    for (const object of page.Contents ?? []) {
      if (object.Key) {
        keys.push(object.Key);
      }
    }
    continuationToken = page.IsTruncated
      ? page.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return keys;
}

export async function r2ObjectSize(
  client: S3Client,
  bucket: string,
  key: string
): Promise<number | null> {
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
    return head.ContentLength ?? 0;
  } catch (error: unknown) {
    if (isR2NotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

export async function putR2Object(
  client: S3Client,
  bucket: string,
  key: string,
  body: Buffer,
  contentType: string | undefined
): Promise<void> {
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
}

const DELETE_CHUNK = 1000;

export async function emptyR2Bucket(
  client: S3Client,
  bucket: string
): Promise<number> {
  const keys = await listR2ObjectKeys(client, bucket);
  for (let index = 0; index < keys.length; index += DELETE_CHUNK) {
    const chunk = keys.slice(index, index + DELETE_CHUNK);
    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: chunk.map((key) => ({ Key: key })),
          Quiet: true,
        },
      })
    );
  }
  return keys.length;
}
