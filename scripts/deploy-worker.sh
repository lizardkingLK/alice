#!/usr/bin/env bash
# Build apps/worker, pnpm deploy --prod, rsync to OCI, chown + systemctl restart.
#
# Deploy/CI env uses a *_WORKER postfix so names stay distinct from app runtime
# secrets (reserved for a future WORKER_* / unprefixed app env pattern).
#
# Usage (CI — key PEM in SSH_KEY_WORKER, or key file):
#   SSH_HOST_WORKER=… SSH_USER_WORKER=opc \
#   SSH_KEY_FILE_WORKER=/path/to/key \
#   ./scripts/deploy-worker.sh
#
# Usage (local):
#   SSH_HOST_WORKER=158.… SSH_USER_WORKER=opc \
#   SSH_KEY_FILE_WORKER=~/.ssh/oracle-vm-alice-worker.key \
#   ./scripts/deploy-worker.sh
#
# Optional env:
#   SSH_PORT_WORKER         default 22
#   REMOTE_PATH_WORKER      default /opt/alice/worker
#   SERVICE_USER_WORKER     default alice
#   SYSTEMD_UNIT_WORKER     default alice-worker
#   DEPLOY_DIR_WORKER       default /tmp/alice-worker-deploy
#   SKIP_BUILD=1            skip turbo build + pnpm deploy (rsync existing bundle)
#
# Runtime app secrets stay on the VM (/etc/alice/worker.env).
# See docs/guides/WORKER_HOST_RUNBOOK.md.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SSH_HOST="${SSH_HOST_WORKER:-}"
SSH_USER="${SSH_USER_WORKER:-}"
SSH_KEY_FILE="${SSH_KEY_FILE_WORKER:-}"
SSH_PORT="${SSH_PORT_WORKER:-22}"
REMOTE_PATH="${REMOTE_PATH_WORKER:-/opt/alice/worker}"
SERVICE_USER="${SERVICE_USER_WORKER:-alice}"
SYSTEMD_UNIT="${SYSTEMD_UNIT_WORKER:-alice-worker}"
DEPLOY_DIR="${DEPLOY_DIR_WORKER:-/tmp/alice-worker-deploy}"
SKIP_BUILD="${SKIP_BUILD:-0}"

cleanup_key=""
cleanup() {
  if [[ -n "${cleanup_key}" && -f "${cleanup_key}" ]]; then
    rm -f "${cleanup_key}"
  fi
}
trap cleanup EXIT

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

SSH_BASE=(ssh -i "${SSH_KEY_FILE}" -p "${SSH_PORT}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new)
RSYNC_SSH="ssh -i ${SSH_KEY_FILE} -p ${SSH_PORT} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

remote() {
  "${SSH_BASE[@]}" "${SSH_USER}@${SSH_HOST}" "$@"
}

if [[ "${SKIP_BUILD}" != "1" ]]; then
  echo "info. building worker and workspace dependencies..."
  pnpm turbo run build --filter=worker...

  echo "info. creating production deploy bundle at ${DEPLOY_DIR}..."
  rm -rf "${DEPLOY_DIR}"
  pnpm --filter=worker deploy --prod "${DEPLOY_DIR}"
fi

if [[ ! -f "${DEPLOY_DIR}/dist/index.js" ]]; then
  echo "error. missing ${DEPLOY_DIR}/dist/index.js — build/deploy bundle first" >&2
  exit 1
fi

echo "info. ensuring remote path is writable by ${SSH_USER}..."
remote "sudo mkdir -p '${REMOTE_PATH}' && sudo chown -R '${SSH_USER}:${SSH_USER}' '${REMOTE_PATH}'"

echo "info. rsync ${DEPLOY_DIR}/ → ${SSH_USER}@${SSH_HOST}:${REMOTE_PATH}/"
rsync -avz --delete \
  -e "${RSYNC_SSH}" \
  "${DEPLOY_DIR}/" \
  "${SSH_USER}@${SSH_HOST}:${REMOTE_PATH}/"

echo "info. chown ${SERVICE_USER} and restart ${SYSTEMD_UNIT}..."
remote "sudo chown -R '${SERVICE_USER}:${SERVICE_USER}' '${REMOTE_PATH}' && sudo systemctl restart '${SYSTEMD_UNIT}' && systemctl is-active '${SYSTEMD_UNIT}'"

echo "info. worker deploy finished"
