#!/usr/bin/env bash
# Bootstrap an Oracle Linux OCI VM for apps/worker (runbook §1 + §4).
#
# Run ON the VM (as a sudo-capable user such as opc):
#   curl -fsSL … | sudo bash   # or
#   sudo bash scripts/bootstrap-worker-host.sh
#
# From your laptop (pipes this file over SSH):
#   SSH_HOST_WORKER=… SSH_USER_WORKER=opc \
#   SSH_KEY_FILE_WORKER=/path/to/key \
#   ./scripts/bootstrap-worker-host.sh --remote
#
# Idempotent where practical. Does NOT overwrite an existing
# /etc/alice/worker.env (fill secrets by hand). Installs Redis bound to
# loopback. Does NOT open Redis (6379) or worker PORT (5001) publicly.
# nginx reverse-proxies HTTP 80 → 127.0.0.1:5001 for authenticated enqueue.
# After bootstrap, deploy with ./scripts/deploy-worker.sh.
#
# Optional env:
#   NODE_MAJOR=22
#   REMOTE_PATH_WORKER=/opt/alice/worker
#   SERVICE_USER_WORKER=alice
#   SYSTEMD_UNIT_WORKER=alice-worker
#   DEPLOY_SSH_USER=opc          # owns tree for rsync (usually opc)
#   ENV_FILE=/etc/alice/worker.env
#   SKIP_DNF_UPDATE=1
#   SKIP_NODE=1
#   WRITE_ENV_STUB=1             # create placeholder env only if missing
#
# See docs/guides/WORKER_HOST_RUNBOOK.md.

set -euo pipefail

NODE_MAJOR="${NODE_MAJOR:-22}"
REMOTE_PATH="${REMOTE_PATH_WORKER:-/opt/alice/worker}"
SERVICE_USER="${SERVICE_USER_WORKER:-alice}"
SYSTEMD_UNIT="${SYSTEMD_UNIT_WORKER:-alice-worker}"
DEPLOY_SSH_USER="${DEPLOY_SSH_USER:-opc}"
ENV_FILE="${ENV_FILE:-/etc/alice/worker.env}"
SKIP_DNF_UPDATE="${SKIP_DNF_UPDATE:-0}"
SKIP_NODE="${SKIP_NODE:-0}"
WRITE_ENV_STUB="${WRITE_ENV_STUB:-1}"

usage() {
  cat <<'EOF'
Usage:
  sudo bash scripts/bootstrap-worker-host.sh
  ./scripts/bootstrap-worker-host.sh --remote   # needs SSH_*_WORKER (+ key)
EOF
}

repo_script_path() {
  local source="${BASH_SOURCE[0]}"
  if [[ -n "${source}" && -f "${source}" ]]; then
    local dir
    dir="$(cd "$(dirname "${source}")" && pwd)"
    echo "${dir}/bootstrap-worker-host.sh"
    return
  fi
  echo "error. cannot resolve script path (needed for --remote)" >&2
  exit 1
}

run_remote() {
  local host="${SSH_HOST_WORKER:-}"
  local user="${SSH_USER_WORKER:-}"
  local key_file="${SSH_KEY_FILE_WORKER:-}"
  local port="${SSH_PORT_WORKER:-22}"
  local local_script
  local_script="$(repo_script_path)"

  if [[ -z "${host}" || -z "${user}" ]]; then
    echo "error. --remote needs SSH_HOST_WORKER and SSH_USER_WORKER" >&2
    exit 1
  fi

  if [[ -z "${key_file}" && -n "${SSH_KEY_WORKER:-}" ]]; then
    key_file="$(mktemp)"
    printf '%s\n' "${SSH_KEY_WORKER}" >"${key_file}"
    chmod 600 "${key_file}"
    trap 'rm -f "'"${key_file}"'"' EXIT
  fi

  if [[ -z "${key_file}" || ! -f "${key_file}" ]]; then
    echo "error. set SSH_KEY_FILE_WORKER or SSH_KEY_WORKER for --remote" >&2
    exit 1
  fi

  echo "info. bootstrapping ${user}@${host} via SSH..."
  # shellcheck disable=SC2029
  ssh -i "${key_file}" -p "${port}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new \
    "${user}@${host}" \
    "sudo env NODE_MAJOR='${NODE_MAJOR}' REMOTE_PATH_WORKER='${REMOTE_PATH}' SERVICE_USER_WORKER='${SERVICE_USER}' SYSTEMD_UNIT_WORKER='${SYSTEMD_UNIT}' DEPLOY_SSH_USER='${DEPLOY_SSH_USER}' ENV_FILE='${ENV_FILE}' SKIP_DNF_UPDATE='${SKIP_DNF_UPDATE}' SKIP_NODE='${SKIP_NODE}' WRITE_ENV_STUB='${WRITE_ENV_STUB}' bash -s" \
    <"${local_script}"
}
need_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "error. run as root (sudo) on the VM, or use --remote from your laptop" >&2
    exit 1
  fi
}

install_packages() {
  if [[ "${SKIP_DNF_UPDATE}" == "1" ]]; then
    echo "info. SKIP_DNF_UPDATE=1 — skipping dnf update"
  else
    echo "info. dnf update..."
    dnf -y update
  fi
  echo "info. installing curl ca-certificates tar gzip openssl redis nginx..."
  dnf -y install curl ca-certificates tar gzip openssl redis nginx
}

redis_conf_path() {
  if [[ -f /etc/redis/redis.conf ]]; then
    echo /etc/redis/redis.conf
    return
  fi
  if [[ -f /etc/redis.conf ]]; then
    echo /etc/redis.conf
    return
  fi
  echo "error. redis config not found after install" >&2
  exit 1
}

set_redis_directive() {
  local conf="$1"
  local key="$2"
  local value="$3"
  if grep -qE "^[# ]*${key} " "${conf}"; then
    sed -i -E "s|^[# ]*${key} .*|${key} ${value}|" "${conf}"
  else
    printf '\n%s %s\n' "${key}" "${value}" >>"${conf}"
  fi
}

install_local_redis() {
  local conf pass_file pass
  conf="$(redis_conf_path)"
  pass_file=/etc/alice/redis.pass

  mkdir -p /etc/alice
  chmod 750 /etc/alice

  if [[ ! -f "${pass_file}" ]]; then
    echo "info. generating Redis password at ${pass_file}..."
    openssl rand -hex 24 >"${pass_file}"
  fi
  chmod 640 "${pass_file}"
  chown root:root "${pass_file}"
  pass="$(tr -d '\n' <"${pass_file}")"

  echo "info. binding Redis to loopback with requirepass..."
  set_redis_directive "${conf}" bind "127.0.0.1"
  set_redis_directive "${conf}" protected-mode yes
  set_redis_directive "${conf}" requirepass "${pass}"
  set_redis_directive "${conf}" appendonly yes

  systemctl enable redis
  systemctl restart redis
  echo "info. Redis listening on 127.0.0.1:6379 — set REDIS_URL from ${pass_file}"
}

install_enqueue_proxy() {
  echo "info. configuring nginx reverse proxy 80 → 127.0.0.1:5001..."
  cat >/etc/nginx/conf.d/alice-worker.conf <<'EOF'
server {
  listen 80 default_server;
  listen [::]:80 default_server;
  server_name _;

  location / {
    proxy_pass http://127.0.0.1:5001;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
EOF

  # Oracle Linux SELinux blocks nginx → localhost upstream unless this is on.
  if command -v setsebool >/dev/null 2>&1; then
    setsebool -P httpd_can_network_connect 1 || true
  fi

  # Stock nginx.conf also binds :80; comment those listens so this vhost owns it.
  if [[ -f /etc/nginx/nginx.conf ]]; then
    sed -i -E 's/^([[:space:]]*)listen[[:space:]]+(\[::\]:)?80/\1# listen \2 80/' /etc/nginx/nginx.conf
  fi

  nginx -t
  systemctl enable nginx
  systemctl restart nginx
}

open_enqueue_firewall() {
  if ! systemctl is-active firewalld >/dev/null 2>&1; then
    echo "info. firewalld inactive — skip OS firewall HTTP/HTTPS"
    return
  fi

  echo "info. opening firewalld http/https (not 5001 or 6379)..."
  firewall-cmd --permanent --add-service=http
  firewall-cmd --permanent --add-service=https
  firewall-cmd --reload
}

install_node() {
  if [[ "${SKIP_NODE}" == "1" ]]; then
    echo "info. SKIP_NODE=1 — leaving Node as-is"
    return
  fi

  if command -v node >/dev/null 2>&1; then
    local current
    current="$(node -v || true)"
    if [[ "${current}" == v"${NODE_MAJOR}".* ]]; then
      echo "info. Node ${current} already installed"
      return
    fi
    echo "info. found ${current}; installing Node ${NODE_MAJOR}.x"
  fi

  echo "info. installing Node.js ${NODE_MAJOR}.x (NodeSource)..."
  # --proto '=https' blocks redirects to cleartext (Sonar shell:S6506)
  curl --proto '=https' --tlsv1.2 -fsSL \
    "https://rpm.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  dnf -y install nodejs
  node -v
  command -v node | grep -q . || {
    echo "error. node not on PATH after install" >&2
    exit 1
  }
}

ensure_users_and_dirs() {
  echo "info. ensuring service user ${SERVICE_USER}..."
  if ! id "${SERVICE_USER}" >/dev/null 2>&1; then
    useradd --system --home /opt/alice --shell /sbin/nologin "${SERVICE_USER}"
  fi

  mkdir -p "${REMOTE_PATH}" /etc/alice
  # Prefer deploy SSH user for first rsync; fall back to service user if missing
  if id "${DEPLOY_SSH_USER}" >/dev/null 2>&1; then
    chown -R "${DEPLOY_SSH_USER}:${DEPLOY_SSH_USER}" "${REMOTE_PATH}"
  else
    echo "info. ${DEPLOY_SSH_USER} not found — owning ${REMOTE_PATH} as ${SERVICE_USER}"
    chown -R "${SERVICE_USER}:${SERVICE_USER}" "${REMOTE_PATH}"
  fi

  chown root:"${SERVICE_USER}" /etc/alice
  chmod 750 /etc/alice
}

ensure_env_file() {
  if [[ -f "${ENV_FILE}" ]]; then
    echo "info. ${ENV_FILE} exists — not overwriting"
    chown root:"${SERVICE_USER}" "${ENV_FILE}"
    chmod 640 "${ENV_FILE}"
    return
  fi

  if [[ "${WRITE_ENV_STUB}" != "1" ]]; then
    echo "info. ${ENV_FILE} missing and WRITE_ENV_STUB!=1 — skip"
    return
  fi

  echo "info. writing stub ${ENV_FILE} (replace placeholders before start)..."
  cat >"${ENV_FILE}" <<'EOF'
PORT=5001
DATABASE_URL="YOUR_DATABASE_URL"
FRONTEND_URL="YOUR_FRONTEND_URL"
REDIS_URL="YOUR_LOCAL_REDIS_URL"
WORKER_ENQUEUE_SECRET="YOUR_WORKER_ENQUEUE_SECRET"
EOF
  chown root:"${SERVICE_USER}" "${ENV_FILE}"
  chmod 640 "${ENV_FILE}"
}

install_systemd_unit() {
  local unit_path="/etc/systemd/system/${SYSTEMD_UNIT}.service"
  echo "info. writing ${unit_path}..."
  cat >"${unit_path}" <<EOF
[Unit]
Description=Alice BullMQ worker
Documentation=https://github.com/lizardkingLK/alice
After=network-online.target redis.service
Wants=network-online.target
Requires=redis.service

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${REMOTE_PATH}
EnvironmentFile=${ENV_FILE}
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5
MemoryMax=1G

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable "${SYSTEMD_UNIT}"

  if [[ -f "${REMOTE_PATH}/dist/index.js" ]]; then
    echo "info. deploy bundle present — restarting ${SYSTEMD_UNIT}..."
    systemctl restart "${SYSTEMD_UNIT}"
    systemctl --no-pager --full status "${SYSTEMD_UNIT}" || true
    systemctl is-active "${SYSTEMD_UNIT}"
  else
    echo "info. no ${REMOTE_PATH}/dist/index.js yet — unit enabled but not started"
    echo "info. fill ${ENV_FILE}, then run scripts/deploy-worker.sh from your laptop/CI"
  fi
}

main_local() {
  need_root
  echo "info. bootstrap-worker-host starting on $(hostname)..."
  install_packages
  install_node
  ensure_users_and_dirs
  install_local_redis
  install_enqueue_proxy
  open_enqueue_firewall
  ensure_env_file
  install_systemd_unit
  echo "info. bootstrap-worker-host finished"
  echo "info. next: edit ${ENV_FILE} if stubbed, then ./scripts/deploy-worker.sh"
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "${1:-}" == "--remote" ]]; then
  run_remote
  exit 0
fi

# When piped over SSH, BASH_SOURCE may not be a real file path — still run local.
main_local
