#!/usr/bin/env bash
# Copy Supabase Storage objects to Cloudflare R2 and rewrite stored public URLs.
# Usage:
#   ./scripts/migrate-supabase-storage-to-r2.sh --dry-run
#   ./scripts/migrate-supabase-storage-to-r2.sh
#   ./scripts/migrate-supabase-storage-to-r2.sh --verify-only
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
pnpm db migrate:r2 -- "$@"
