#!/usr/bin/env bash
# Dev Container bootstrap: permissions, pnpm, workspace deps, local Redis.

set -euo pipefail

install_redis() {
  if command -v redis-server >/dev/null 2>&1 && command -v redis-cli >/dev/null 2>&1; then
    echo "info. Redis already installed"
    return
  fi

  echo "info. installing redis-server..."
  sudo apt-get update
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y redis-server
}

start_redis() {
  if redis-cli -h 127.0.0.1 -p 6379 ping >/dev/null 2>&1; then
    echo "info. Redis already listening on 127.0.0.1:6379"
    return
  fi

  echo "info. starting Redis on 127.0.0.1:6379..."
  sudo redis-server --daemonize yes --bind 127.0.0.1 --port 6379 --protected-mode yes
  redis-cli -h 127.0.0.1 -p 6379 ping
}

if [[ "${1:-}" == "--start-redis" ]]; then
  install_redis
  start_redis
  exit 0
fi

echo "info. fixing directory permissions..."
mkdir -p /home/node/.local
sudo chown -R node:node /home/node/.local

echo "info. configuring PNPM paths..."
export PNPM_HOME="${HOME}/.local/share/pnpm"

if ! grep -q 'export PNPM_HOME' "${HOME}/.bashrc"; then
  echo "export PNPM_HOME=\"${PNPM_HOME}\"" >>"${HOME}/.bashrc"
  echo 'export PATH="$PNPM_HOME:$PNPM_HOME/bin:$PATH"' >>"${HOME}/.bashrc"
fi

# Export to current script execution context
export PATH="${PNPM_HOME}:${PNPM_HOME}/bin:${PATH}"

echo "info. installing native pnpm 12 binary..."
export PNPM_VERSION="12.15.0"
curl -fsSL --proto '=https' https://get.pnpm.io | sh -

echo "info. installing workspace dependencies..."
pnpm install --ignore-scripts

if ! command -v gh >/dev/null 2>&1; then
  echo "error. GitHub CLI (gh) is missing. Rebuild the devcontainer so the github-cli feature installs (see .devcontainer/devcontainer.json)." >&2
  exit 1
fi

echo "info. GitHub CLI available: $(gh --version | head -n 1)"

install_redis
start_redis

echo "info. setup complete."
