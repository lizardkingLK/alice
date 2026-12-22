# Worker host runbook (OCI Oracle Linux)

Status: **Living** — bootstrap + deploy for `apps/worker` on the Phase 6 OCI
VM. Product/architecture context:
[WORKER_STREAMER_AND_READER.md](../architecture/WORKER_STREAMER_AND_READER.md),
[GITHUB_INTEGRATION.md](../features/projects/GITHUB_INTEGRATION.md) Phase 6.
Cloud log shipping (Plan):
[CENTRALIZED_LOGGING.md](../architecture/CENTRALIZED_LOGGING.md).

## Locks (deploy)

| Decision | Choice                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OS       | **Oracle Linux** (Console AMD VM in Singapore today; A1 Always Free when pool allows)                                                                        |
| Runtime  | **System Node.js 22** — no nvm, no Docker on this host                                                                                                       |
| Artifact | **rsync** a deploy bundle: `worker` + required workspace packages (prefer `pnpm deploy`)                                                                     |
| Process  | **systemd** unit; `Restart=always`                                                                                                                           |
| Secrets  | `EnvironmentFile=/etc/alice/worker.env` (mode `600`)                                                                                                         |
| Network  | Redis stays **loopback**. Publish **80** (nginx → worker) for authenticated api enqueue. Open **443** for later TLS. Keep `PORT` 5001 and Redis 6379 closed. |

CI SSH deploy after GitHub Actions is a later Phase 6 slice; this runbook is
manual SSH first.

### TODO — Terraform-provisioned bootstrap

Bootstrap is scripted in `scripts/bootstrap-worker-host.sh` (manual/`--remote`
today). Follow-up: extend `infrastructure/create_virtual_machine/` so Terraform
invokes that script on first boot (`cloud-init` / remote-exec) after the VM
exists — same steps, no forked undocumented path.

---

## 0. Prerequisites

- SSH into the VM as the default user (`opc` on Oracle Linux images).
- From a laptop/CI machine with the Alice monorepo, Node 22, and pnpm.
- Values for `apps/worker/sample.env`: `DATABASE_URL`, `FRONTEND_URL`, `PORT`,
  `REDIS_URL` (local Redis on the VM), `WORKER_ENQUEUE_SECRET`.
- Values for `apps/api/sample.env`: `WORKER_ENQUEUE_URL` (HTTPS origin of this
  host) and the same `WORKER_ENQUEUE_SECRET`.

Suggested layout on the VM:

| Path                    | Role                                            |
| ----------------------- | ----------------------------------------------- |
| `/opt/alice/worker`     | Deploy bundle (rsync target)                    |
| `/etc/alice/worker.env` | Secrets for systemd                             |
| `/etc/alice/redis.pass` | Redis `requirepass` (mode `640`)                |
| `alice` user            | Runs the process (optional; can start as `opc`) |

---

## 1. Bootstrap (once per VM)

Prefer the script (idempotent; safe to re-run):

```bash
# from monorepo laptop — SSHs and runs as root on the VM
SSH_HOST_WORKER=YOUR_VM_IP \
SSH_USER_WORKER=opc \
SSH_KEY_FILE_WORKER=/path/to/oracle-vm-alice-worker.key \
./scripts/bootstrap-worker-host.sh --remote
```

Or copy/`scp` `scripts/bootstrap-worker-host.sh` onto the VM and:

```bash
sudo bash bootstrap-worker-host.sh
```

Creates Node 22, `alice` user, `/opt/alice/worker` (owned by `opc` for rsync),
`/etc/alice/worker.env` **stub only if missing**, and the `alice-worker`
systemd unit (`enable`; `start` only if `dist/index.js` already exists).
Edit the env stub before the first successful start. Manual steps below match
what the script does.

### 1.1 Packages

```bash
sudo dnf -y update
sudo dnf -y install curl ca-certificates tar gzip
```

### 1.2 Node.js 22 (system-wide)

NodeSource RPM for Enterprise Linux / Oracle Linux:

```bash
curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
sudo dnf -y install nodejs
node -v   # expect v22.x
```

If NodeSource is unavailable for your OL version, install the official
linux-x64 tarball under `/usr/local` so `node` is on `PATH` for systemd.

### 1.3 App user and directories

```bash
sudo useradd --system --home /opt/alice --shell /sbin/nologin alice || true
sudo mkdir -p /opt/alice/worker /etc/alice
sudo chown root:alice /etc/alice
sudo chmod 750 /etc/alice
```

**Deploy ownership:** rsync runs as `opc`, so the tree must be writable by
`opc` during sync. After sync, hand it to `alice` for systemd (see §3). Do
**not** leave `/opt/alice/worker` owned only by `alice` before the first rsync
— that causes `Permission denied` / `chgrp` failures.

### 1.4 Environment file

Prefer the **manual** laptop script (not used by CI). It probes SSH, writes
only keys listed in `apps/worker/sample.env`, and installs
`/etc/alice/worker.env` as `root:alice` mode `640`. It does **not** restart
the unit — run deploy (or `systemctl restart`) afterward.

```bash
cp apps/worker/sample.env apps/worker/.env.production   # once, then fill
SSH_HOST_WORKER=YOUR_VM_IP \
SSH_USER_WORKER=opc \
SSH_KEY_FILE_WORKER=/path/to/oracle-vm-alice-worker.key \
./scripts/worker-env-push.sh
# optional: ./scripts/worker-env-push.sh --dry-run
```

Hand-edit on the VM if you prefer:

```bash
sudo tee /etc/alice/worker.env >/dev/null <<'EOF'
PORT=5001
DATABASE_URL="postgresql://..."
FRONTEND_URL="https://your-web-host"
REDIS_URL="redis://:REDIS_PASSWORD@127.0.0.1:6379"
WORKER_ENQUEUE_SECRET="long-random-shared-with-api"
EOF
sudo chown root:alice /etc/alice/worker.env
sudo chmod 640 /etc/alice/worker.env
```

Use the same secrets shape as `apps/worker/sample.env`. Prefer systemd
`EnvironmentFile` over a `.env` in the deploy tree (dotenv won’t override
vars already set by systemd).

### 1.5 Local Redis

Bootstrap installs Redis, binds `127.0.0.1`, sets `requirepass` from
`/etc/alice/redis.pass`, and enables AOF. Worker `REDIS_URL`:

```bash
# password is in /etc/alice/redis.pass — do not commit it
REDIS_URL="redis://:$(sudo cat /etc/alice/redis.pass)@127.0.0.1:6379"
```

Confirm: `redis-cli -a "$(sudo cat /etc/alice/redis.pass)" ping` → `PONG`.
Do **not** add a security-list rule for 6379.

### 1.6 HTTP reverse proxy (api enqueue)

Vercel `apps/api` cannot reach `127.0.0.1` on this VM. Bootstrap installs
nginx on **port 80** and proxies to the worker on loopback:

```nginx
server {
  listen 80 default_server;
  location / {
    proxy_pass http://127.0.0.1:5001;
  }
}
```

Point a hostname (or use the VM public IP) at this host, then set API
`WORKER_ENQUEUE_URL` to that origin only (`http://<host-or-ip>`). The API
appends `/internal/jobs/github-webhook`. Share `WORKER_ENQUEUE_SECRET`
between API and worker.

HTTPS on **443** can terminate TLS later (Caddy / Let’s Encrypt) once a
real DNS name exists. Let’s Encrypt will not issue for `example.com`.

### 1.7 Firewall / security list

- **OCI security list / NSG:** SSH (22) from your IP. **HTTP (80)** and
  **HTTPS (443)** from the internet so Vercel can enqueue. Console-created
  VMs are not updated by Terraform — add 80/443 on that security list by
  hand. No inbound rule for Redis or 5001.
- **Egress:** allow HTTPS (443) and whatever port your `DATABASE_URL` needs.
- **Do not** publish `PORT` (5001) or Redis 6379 to `0.0.0.0/0`.

Bootstrap opens firewalld `http` + `https` when firewalld is active. Keep
SSH; leave 5001 and 6379 closed from the public internet.

---

## 2. Build deploy bundle (laptop / CI)

From the **monorepo root** (Node 22 + pnpm):

```bash
pnpm install
pnpm turbo run build --filter=worker...
```

Create a portable production tree (preferred):

```bash
rm -rf /tmp/alice-worker-deploy
pnpm --filter=worker deploy --prod /tmp/alice-worker-deploy
```

`pnpm deploy` packs `apps/worker` with resolved workspace deps into one folder
so the VM does **not** need pnpm or a full monorepo clone.

If `deploy` is awkward in your pnpm version, fallback: rsync `apps/worker/dist`,
needed `packages/*/dist` + `package.json`, and a production `node_modules`
produced on the build machine — still avoid `pnpm install` on the small VM when
possible.

---

## 3. Rsync to the VM

**On the VM first** (so `opc` can write):

```bash
sudo mkdir -p /opt/alice/worker
sudo chown -R opc:opc /opt/alice/worker
```

From the machine that built the bundle (`-e` is **only** the ssh command —
do **not** put `opc@host` inside `-e`):

```bash
rsync -avz --delete \
  -e "ssh -i /path/to/key" \
  /tmp/alice-worker-deploy/ \
  opc@YOUR_VM_IP:/opt/alice/worker/
```

Then on the VM, hand the tree to the service user and confirm the entrypoint
(`pnpm deploy` flattens to `dist/index.js` at the bundle root):

```bash
sudo chown -R alice:alice /opt/alice/worker
ls -la /opt/alice/worker/dist/index.js
which node   # should be /usr/bin/node (system Node 22)
```

---

## 4. systemd unit

```bash
sudo tee /etc/systemd/system/alice-worker.service >/dev/null <<'EOF'
[Unit]
Description=Alice BullMQ worker
Documentation=https://github.com/lizardkingLK/alice
After=network-online.target redis.service
Wants=network-online.target
Requires=redis.service

[Service]
Type=simple
User=alice
Group=alice
WorkingDirectory=/opt/alice/worker
EnvironmentFile=/etc/alice/worker.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5
# Soften surprise OOM on small VMs
MemoryMax=1G

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now alice-worker
sudo systemctl status alice-worker --no-pager
systemctl is-active alice-worker   # expect: active
```

Rsync alone does **not** start the process — this unit file + `enable --now`
is required. If you only copied files, `is-active` stays `inactive`.

### Logs

```bash
sudo journalctl -u alice-worker -f
```

Expect BullMQ start logs when `REDIS_URL` is set; without it the process still
boots HTTP but skips consumers (`REDIS_URL unset — BullMQ workers not started`).
On start you should see `bullmq.worker.started` with lean worker opts
(`stalledIntervalMs`, `drainDelaySec`, `concurrency`) from
`@repo/jobs` `DEFAULT_WORKER_OPTIONS`.

### Idle polling and job retention

BullMQ **polls Redis even when the queue is idle**, so a long-lived worker
keeps touching host Redis. Alice already slows idle polling via
`DEFAULT_WORKER_OPTIONS` (longer `stalledInterval` / `drainDelay`, smaller job
retention).

1. **Stop the worker when you do not need GitHub sync**:

   ```bash
   sudo systemctl stop alice-worker
   # later:
   sudo systemctl start alice-worker
   ```

2. Optional one-time cleanup of old completed/failed job keys in Redis if
   storage is high (BullMQ queue keys under the `default` queue name).

### Troubleshoot `inactive` / crash loop

```bash
sudo systemctl status alice-worker --no-pager -l
sudo journalctl -u alice-worker -n 80 --no-pager
ls -la /opt/alice/worker/dist/index.js
test -f /etc/alice/worker.env && echo "env ok"
node -v
```

| Symptom                             | Likely cause                                                          |
| ----------------------------------- | --------------------------------------------------------------------- |
| `inactive (dead)` and never started | Unit missing or `enable --now` not run — do §4                        |
| `activating` / `failed`             | Bad `ExecStart` path, missing `dist/index.js`, or env validation exit |
| `Permission denied` in journal      | Tree still owned by `opc`/`root` — `chown -R alice:alice`             |
| `EnvironmentFile` errors            | Missing `/etc/alice/worker.env` or wrong mode/path                    |

---

## 5. Verify

1. `systemctl is-active alice-worker` → `active`
2. `journalctl -u alice-worker -n 50` — no env validation crash
3. From the VM: outbound check (optional)
   `curl -sS -o /dev/null -w '%{http_code}\n' https://example.com`
4. Enqueue a GitHub webhook against prod/staging API (`WORKER_ENQUEUE_URL` +
   Bearer secret) and confirm the worker consumes it from local Redis
5. Confirm Redis and 5001 are not publicly reachable; port 80 serves the proxy

---

## 6. Deploy loop (each release)

Prefer the shared script (same path CI uses):

```bash
# from monorepo root — builds, pnpm deploy, rsync, chown, systemctl restart
SSH_HOST_WORKER=YOUR_VM_IP \
SSH_USER_WORKER=opc \
SSH_KEY_FILE_WORKER=/path/to/oracle-vm-alice-worker.key \
./scripts/deploy-worker.sh
```

Manual equivalent (if you need to step through):

```bash
pnpm turbo run build --filter=worker...
rm -rf /tmp/alice-worker-deploy
pnpm --filter=worker deploy --prod /tmp/alice-worker-deploy
# VM: sudo chown -R opc:opc /opt/alice/worker
rsync -avz --delete -e "ssh -i /path/to/key" \
  /tmp/alice-worker-deploy/ opc@YOUR_VM_IP:/opt/alice/worker/
# VM: sudo chown -R alice:alice /opt/alice/worker && sudo systemctl restart alice-worker
```

**CI (main push):** `deploy_worker` job → `.github/actions/deploy-worker` →
`scripts/deploy-worker.sh`.

GitHub Actions secrets use a **`_WORKER` postfix** (deploy plumbing), so they
stay distinct from future app runtime `WORKER_*` / unprefixed keys:

| Secret            | Purpose                    |
| ----------------- | -------------------------- |
| `SSH_HOST_WORKER` | VM IP / hostname           |
| `SSH_USER_WORKER` | SSH user (`opc`)           |
| `SSH_KEY_WORKER`  | Private key (PEM contents) |

Optional script env: `SSH_PORT_WORKER`, `REMOTE_PATH_WORKER`,
`SERVICE_USER_WORKER`, `SYSTEMD_UNIT_WORKER`, `DEPLOY_DIR_WORKER`.

Keep `/etc/alice/worker.env` on the VM only — CI does not upload app secrets.
Update that file from your laptop with `./scripts/worker-env-push.sh` (§1.4)
when the VM is powered on and SSH-reachable; do not wire that into deploy.

---

## 7. Node upgrades

Bump Node in Dockerfiles / local engines when the **team** adopts a new major.
On the VM, upgrade the **system** package (or reinstall the tarball) and
`systemctl restart alice-worker`. Source bumps do not update the host by
themselves.

---

## Related

- IaC sketch (A1): [infrastructure/README.md](../../infrastructure/README.md)
- Worker env template: `apps/worker/sample.env`
- Manual env push: `scripts/worker-env-push.sh`
- Architecture: [WORKER_STREAMER_AND_READER.md](../architecture/WORKER_STREAMER_AND_READER.md)
