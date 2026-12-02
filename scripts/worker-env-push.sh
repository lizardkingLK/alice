#!/usr/bin/env bash
# Push apps/worker production env to the OCI VM EnvironmentFile.
#
# Manual only — not wired into CI deploy. Probe SSH, then install
# /etc/alice/worker.env (root:alice, mode 640). Does not restart the unit;
# run deploy-worker.sh (or systemctl restart) after changing secrets.
#
# Usage:
#   SSH_HOST_WORKER=… SSH_USER_WORKER=opc \
#   SSH_KEY_FILE_WORKER=/path/to/key \
#   ./scripts/worker-env-push.sh
#
#   ./scripts/worker-env-push.sh --env-file /path/to/prod.env --dry-run
#
# Defaults to apps/worker/.env.production (gitignored). Only keys listed in
# apps/worker/sample.env are written (skips empty values and YOUR_*/your-*
# placeholders). Uses scp + remote sudo install (rsync not required for this
# path; deploy-worker.sh still needs rsync for the bundle).
#
# See docs/guides/WORKER_HOST_RUNBOOK.md.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib/env-keys.sh
source "${ROOT_DIR}/scripts/lib/env-keys.sh"

ENV_FILE=""
SAMPLE_ENV_FILE="${ROOT_DIR}/apps/worker/sample.env"
DEFAULT_ENV_FILE="${ROOT_DIR}/apps/worker/.env.production"
REMOTE_ENV_FILE="${REMOTE_ENV_FILE_WORKER:-/etc/alice/worker.env}"
SERVICE_USER="${SERVICE_USER_WORKER:-alice}"
DRY_RUN=0
CONNECT_TIMEOUT="${SSH_CONNECT_TIMEOUT_WORKER:-10}"

usage() {
  cat <<'EOF'
Usage: scripts/worker-env-push.sh [--env-file PATH] [--dry-run]

Reads KEY=VALUE from apps/worker/.env.production (or --env-file), keeps only
basenames listed in apps/worker/sample.env, and installs /etc/alice/worker.env
on the VM via SSH. Requires SSH_HOST_WORKER, SSH_USER_WORKER, and
SSH_KEY_FILE_WORKER (or SSH_KEY_WORKER PEM). Manual — not used by CI deploy.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:-}"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "error. unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -z "$ENV_FILE" ]]; then
  ENV_FILE="$DEFAULT_ENV_FILE"
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "error. production env file not found: $ENV_FILE" >&2
  echo "info. create it from the template, then fill real production values:" >&2
  echo "info.   cp ${SAMPLE_ENV_FILE} ${DEFAULT_ENV_FILE}" >&2
  exit 1
fi

if [[ ! -f "$SAMPLE_ENV_FILE" ]]; then
  echo "error. sample env not found: $SAMPLE_ENV_FILE" >&2
  exit 1
fi

SSH_HOST="${SSH_HOST_WORKER:-}"
SSH_USER="${SSH_USER_WORKER:-}"
SSH_KEY_FILE="${SSH_KEY_FILE_WORKER:-}"
SSH_PORT="${SSH_PORT_WORKER:-22}"

cleanup_key=""
cleanup_payload=""
cleanup() {
  if [[ -n "${cleanup_key}" && -f "${cleanup_key}" ]]; then
    rm -f "${cleanup_key}"
  fi
  if [[ -n "${cleanup_payload}" && -f "${cleanup_payload}" ]]; then
    rm -f "${cleanup_payload}"
  fi
}
trap cleanup EXIT

if [[ "$DRY_RUN" -eq 0 ]]; then
  if [[ -z "${SSH_HOST}" || -z "${SSH_USER}" ]]; then
    echo "error. set SSH_HOST_WORKER and SSH_USER_WORKER" >&2
    exit 1
  fi

  if [[ -z "${SSH_KEY_FILE}" && -n "${SSH_KEY_WORKER:-}" ]]; then
    cleanup_key="$(mktemp)"
    printf '%s\n' "${SSH_KEY_WORKER}" >"${cleanup_key}"
    SSH_KEY_FILE="${cleanup_key}"
  fi

  if [[ -z "${SSH_KEY_FILE}" || ! -f "${SSH_KEY_FILE}" ]]; then
    echo "error. set SSH_KEY_FILE_WORKER to an existing key, or SSH_KEY_WORKER with PEM contents" >&2
    exit 1
  fi

  chmod 600 "${SSH_KEY_FILE}"
fi

SSH_BASE=(
  ssh
  -i "${SSH_KEY_FILE:-/dev/null}"
  -p "${SSH_PORT}"
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout="${CONNECT_TIMEOUT}"
  -o BatchMode=yes
)

# Build KEY=value payload from sample allowlist ∩ production file.
declare -A PROD_VALUES=()
while IFS=$'\t' read -r key value; do
  [[ -z "$key" ]] && continue
  PROD_VALUES["$key"]="$value"
done < <(env_list_pairs worker "$ENV_FILE")

payload_lines=()
written=0
skipped=0

while IFS= read -r key || [[ -n "$key" ]]; do
  [[ -z "$key" ]] && continue

  if [[ ! -v PROD_VALUES["$key"] ]]; then
    echo "info. skip missing $key (in sample.env, not in ${ENV_FILE})"
    skipped=$((skipped + 1))
    continue
  fi

  value="${PROD_VALUES[$key]}"

  if [[ -z "$value" ]]; then
    echo "info. skip empty $key"
    skipped=$((skipped + 1))
    continue
  fi

  if env_value_is_placeholder "$value"; then
    echo "info. skip placeholder $key"
    skipped=$((skipped + 1))
    continue
  fi

  escaped="${value//\\/\\\\}"
  escaped="${escaped//\"/\\\"}"
  payload_lines+=("${key}=\"${escaped}\"")
  written=$((written + 1))
done < <(env_list_keys worker "$SAMPLE_ENV_FILE")

if [[ "$written" -eq 0 ]]; then
  echo "error. no keys to push (fill ${ENV_FILE} from ${SAMPLE_ENV_FILE})" >&2
  exit 1
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "info. dry-run would write ${written} keys to ${REMOTE_ENV_FILE} (skip=${skipped})"
  for line in "${payload_lines[@]}"; do
    echo "info. dry-run line ${line%%=*}=***"
  done
  echo "info. done. dry-run file=${ENV_FILE}"
  exit 0
fi

echo "info. probing SSH ${SSH_USER}@${SSH_HOST}:${SSH_PORT}..."
if ! "${SSH_BASE[@]}" "${SSH_USER}@${SSH_HOST}" "true"; then
  echo "error. SSH unreachable — is the VM powered on and security list allowing your IP?" >&2
  exit 1
fi

cleanup_payload="$(mktemp)"
{
  printf '%s\n' "${payload_lines[@]}"
} >"${cleanup_payload}"
chmod 600 "${cleanup_payload}"

remote_tmp="/tmp/alice-worker.env.$$"
echo "info. uploading ${written} keys → ${SSH_USER}@${SSH_HOST}:${remote_tmp}"
scp -i "${SSH_KEY_FILE}" -P "${SSH_PORT}" \
  -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=accept-new \
  -o ConnectTimeout="${CONNECT_TIMEOUT}" \
  -o BatchMode=yes \
  "${cleanup_payload}" \
  "${SSH_USER}@${SSH_HOST}:${remote_tmp}"

echo "info. installing ${REMOTE_ENV_FILE} (root:${SERVICE_USER} 640)"
# shellcheck disable=SC2029
"${SSH_BASE[@]}" "${SSH_USER}@${SSH_HOST}" \
  "sudo install -m 640 -o root -g '${SERVICE_USER}' '${remote_tmp}' '${REMOTE_ENV_FILE}' && rm -f '${remote_tmp}' && sudo test -f '${REMOTE_ENV_FILE}'"

echo "info. done. wrote=${written} skipped=${skipped} remote=${REMOTE_ENV_FILE}"
echo "info. restart not run — deploy-worker.sh or: ssh … sudo systemctl restart alice-worker"
