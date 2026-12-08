#!/usr/bin/env bash
# Dev Container post-create bootstrap: permissions, pnpm, workspace deps.

set -euo pipefail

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
echo "info. setup complete."
