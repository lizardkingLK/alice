# Cloudflare R2 object storage

Status: **Living**

Alice stores files in Cloudflare R2. Supabase remains Auth + Postgres.
`apps/api` is the only runtime that holds R2 credentials.

## Buckets

| Bucket                           | Access  |
| -------------------------------- | ------- |
| `alice-storage-attachments`      | Private |
| `alice-storage-chat-attachments` | Private |
| `alice-storage-chat-history`     | Private |
| `alice-storage-profile-pictures` | Public  |
| `alice-storage-profile-covers`   | Public  |
| `alice-storage-project-logos`    | Public  |
| `alice-storage-project-covers`   | Public  |

R2 rejects underscores in bucket names. Object keys (`storage_path`) are
unchanged from the previous Supabase layout.

## Runtime

- Helpers: `apps/api/src/lib/file-helpers.ts`
- Client: `apps/api/src/lib/r2.ts`
- Browser uploads: API mints a presigned PUT; the web app `fetch`es that URL
- Private reads: API mints a presigned GET
- Public images: forever URL from `R2_PUBLIC_BASE_URL_*`

Public base URLs must be the bucket **Public Development URL** (`https://pub-….r2.dev`)
or a custom domain. Do **not** use the S3 API host
(`https://<ACCOUNT_ID>.r2.cloudflarestorage.com/<bucket>`). That host requires
signed requests and is not a public image URL. Each public bucket has its own
`r2.dev` URL; do not append the bucket name to it.

```dotenv
R2_PUBLIC_BASE_URL_PROFILE_PICTURES="https://pub-xxxxxxxx.r2.dev"
```

## Copy existing objects

Do not use `rclone sync`. Run the repo copy, which also rewrites stored public
image URLs:

```bash
pnpm db migrate:r2 -- --dry-run
pnpm db migrate:r2
pnpm db migrate:r2 -- --verify-only
pnpm db migrate:r2 -- --rewrite-urls-only
```

Equivalent wrapper: `./scripts/migrate-supabase-storage-to-r2.sh`.

Needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DIRECT_URL`, and `R2_*`.
The copy is idempotent (skips a key when R2 already has the same size).
`--rewrite-urls-only` updates stored public image URLs without recopying
objects, including rows previously rewritten onto the S3 API host.

Cutover: dry-run, full copy while production still writes to Supabase, short
upload freeze, rerun, rewrite public URLs, deploy the R2-only API, smoke
upload/download. Leave the old Supabase buckets until soak.

## `seed:reset`

`pnpm db seed:reset` empties the seven R2 buckets when R2 credentials are
present, then wipes public tables and Auth users.
