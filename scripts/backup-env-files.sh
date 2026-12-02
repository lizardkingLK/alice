#!/usr/bin/env bash
# Copy local dotenv files into a versioned tree under ./misc/env/.
#
# Includes sample.env (templates) plus local *.env*. Prunes node_modules, dist,
# .next, and misc itself. Intended for local/devcontainer use — not for CI.
#
# Team exchange: BOTH parties must run this before applying someone else's
# stamp. Receiver backup is mandatory so they can roll back after restore.
#
# Usage:
#   ./scripts/backup-env-files.sh
#   TZ=Asia/Colombo ./scripts/backup-env-files.sh   # force local zone in UTC containers
#   STAMP=02Dec2026-134100 ./scripts/backup-env-files.sh
#
# Default output: ./misc/env/<DDmonYYYY-HHMMSS>/  (system local time, not ISO)
# Example:        ./misc/env/02Dec2026-134100/apps/api/.env

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Optional: ENV_VARS_TZ or TZ — useful when the devcontainer clock is UTC
if [[ -n "${ENV_VARS_TZ:-}" ]]; then
  export TZ="${ENV_VARS_TZ}"
fi

ENV_VARS_ROOT="${ENV_VARS_ROOT:-./misc/env}"
# Simple local stamp: 02Dec2026-134100 (not ISO-8601)
STAMP="${STAMP:-$(date +%d%b%Y-%H%M%S)}"
BACKUP_DIR="${BACKUP_DIR:-${ENV_VARS_ROOT}/${STAMP}}"

mkdir -p "${BACKUP_DIR}"

echo "info. backing up *.env* (including sample.env) → ${BACKUP_DIR}"
echo "info. stamp timezone: $(date +%Z) ($(date +%z))"

find . \
  \( -path './misc' -o -path './misc/*' -o -path './env-vars' -o -path './env-vars/*' -o -path './backup' -o -path './backup/*' \) -prune -o \
  -type d \( -name 'node_modules' -o -name 'dist' -o -name '.next' \) -prune -o \
  -type f -name '*.env*' -print0 |
  while IFS= read -r -d '' file; do
    rel="${file#./}"
    dest="${BACKUP_DIR}/${rel}"
    mkdir -p "$(dirname "${dest}")"
    cp -f "${file}" "${dest}"
    echo "info. copied ${rel}"
  done

count="$(find "${BACKUP_DIR}" -type f | wc -l | tr -d ' ')"
echo "info. backup complete — ${count} file(s) under ${BACKUP_DIR}"
