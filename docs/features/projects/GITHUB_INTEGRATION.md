# GitHub Integration — OAuth today, GitHub App + orchestrator planned

**Status (shipped):** GitHub **OAuth App** (Authorization Code) with AES-256-GCM
encryption-at-rest and JIT refresh — enough to connect an account, bind one
`owner/repo` per project, and **manually** link PRs to work items.

**Status (planned):** Migrate source control to a **GitHub App** (install +
webhooks + installation tokens), sync PRs/commits/branches automatically, then
feed an in-app **workflow orchestrator** that can enqueue **agent tools**
(e.g. Cursor) on `apps/worker`. See [Phased delivery (planned)](#phased-delivery-planned).

**Related:** [Projects README](./README.md),
[JIRA_INTEGRATION.md](./JIRA_INTEGRATION.md) (shared crypto and popup UX),
[WORKER_STREAMER_AND_READER.md](../../architecture/WORKER_STREAMER_AND_READER.md),
[INTEGRATION_SCOPES.md](../integrations/INTEGRATION_SCOPES.md),
user guide [project-integrations.md](../../user-guide/projects/project-integrations.md)

---

## North-star topology (planned)

GitHub App is the **event and install identity** plane. It must not call agent
tools directly. Alice normalizes domain state and events; the orchestrator
decides; workers execute.

```mermaid
flowchart TB
  gh[GitHub_App_webhooks]
  api[apps_api_verify_enqueue]
  redis[(OCI_loopback_Redis)]
  worker[apps_worker]
  db[(Postgres_domain_state)]
  orch[Workflow_orchestrator]
  cursor[Cursor_or_agent_tools]
  streamer[apps_streamer]

  gh -->|PR_push_comment| api
  api -->|normalize_and_persist| db
  api -->|HTTP_Bearer_enqueue| worker
  worker -->|BullMQ| redis
  worker --> db
  orch -->|decide_next_steps| redis
  worker -->|invoke| cursor
  worker -->|progress| streamer
```

| Layer                     | Owns                                                                    | Does not own                                       |
| ------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------- |
| **GitHub App**            | Install identity, permissions, webhooks, installation tokens, repo list | Agent prompts, workflow graphs, Cursor credentials |
| **SC sync**               | Upsert PRs / commits / branches / comment refs; link to work items      | “Resolve this issue” product decisions             |
| **Workflow orchestrator** | Triggers, conditions, approvals, multi-step runs                        | Raw GitHub HMAC / token minting                    |
| **Agent integrations**    | Cursor (and peers) as tools on the worker                               | GitHub App private keys                            |

---

## Phased delivery (planned)

| Phase | Deliverable                                                                                                                            | Depends on          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **0** | App registration checklist + env shape in docs (this section)                                                                          | —                   |
| **1** | Install UX + `installation_id` on `version_control_connections`; project bind via `vc_*`                                               | 0                   |
| **2** | Signed webhooks → enqueue → worker sync for **PRs, commits, branches**                                                                 | 1 + worker skeleton |
| **3** | Normalized SC domain events + job kinds aligned with [WORKER_STREAMER_AND_READER.md](../../architecture/WORKER_STREAMER_AND_READER.md) | 2                   |
| **4** | Workflow orchestrator MVP; agent tools (e.g. Cursor) with human-in-the-loop                                                            | 3                   |
| **5** | Migrate off user OAuth; optional write-back (checks/comments); Issues policy TBD                                                       | 4                   |
| **6** | OCI worker host (A1 Always Free when available; AMD fallback OK); systemd + CI SSH                                                     | 2+ (ops last)       |

### Phase 0 — Foundations

**Goal:** Register the GitHub App and store credentials locally. No install UX
or webhook handler required yet. Also covered in
[DAY_ONE_SETUP.md](../platform/DAY_ONE_SETUP.md) (optional GitHub section).

#### Register the App

1. GitHub → **Settings** → **Developer settings** → **GitHub Apps** → **New
   GitHub App** (use a dedicated **dev** App for localhost, e.g. `Alice_Dev`).
2. **Homepage URL:** web app, e.g. `http://localhost:3000`.
3. **Callback URL:** API App callback (separate from OAuth), e.g.
   `http://localhost:5000/api/github/app/callback`.
4. **Setup URL (optional):** e.g. `http://localhost:3000/integrations/github/setup`.
5. **Webhook:** Active; URL must be **public HTTPS** (GitHub cannot reach
   localhost), e.g. `https://<api-host>/api/github/webhooks`. Generate a
   **Webhook secret** and save it.
6. Checkboxes: **Expire user authorization tokens** = on; **Request user
   authorization during installation** = off; **Enable Device Flow** = off;
   **SSL verification** = enable.
7. **Repository permissions (minimum for planned sync):**
   - **Metadata** — Read-only (mandatory)
   - **Contents** — Read-only
   - **Pull requests** — Read-only for sync; Read and write if you will post
     replies later
   - **Commit statuses** — optional Read / Read and write for later checks
   - **Issues** — Read and write (Issues sync)
8. **Subscribe to events:** `Pull request`, `Push`, `Create`, `Delete`,
   `Issues`, `Pull request review comment` (keep); add `Pull request review`
   and installation-related events when available. Do **not** ship with only
   review-comment selected.
9. **Where can this GitHub App be installed?** Any account (typical for Alice).
10. Create the App → note **App ID** (and **Client ID** only if you later
    enable user OAuth).
11. Banner **generate a private key** → download the `.pem` once. Alice signs
    JWTs with this key + App ID to mint **installation tokens**.

#### Env shape (`apps/api/.env`)

```dotenv
# GitHub App (install identity + webhooks)
GITHUB_APP_ID="<numeric App ID>"
GITHUB_APP_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
GITHUB_APP_WEBHOOK_SECRET="<webhook secret from the App form>"

# Worker enqueue (api does not open Redis)
WORKER_ENQUEUE_URL="http://worker.example.com"
WORKER_ENQUEUE_SECRET="<shared Bearer secret>"
```

Keys are listed in `apps/api/sample.env`. Worker `REDIS_URL` is loopback Redis
on the OCI host — see [WORKER_HOST_RUNBOOK.md](../../guides/WORKER_HOST_RUNBOOK.md).
User OAuth App
(`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` / `GITHUB_REDIRECT_URI`) is
retired — omit from new env files; remove from deploy secrets if still present.

#### Phase 0 done when

- [ ] GitHub App exists with permissions/events above
- [ ] Private key downloaded and stored outside Git
- [ ] `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET` set
      in local (and/or deployed) API env
- [ ] Team knows the App public link (`https://github.com/apps/<slug>`) for
      installs in Phase 1

### Phase 1 — Install + project bind

- Install UX: trust App on org/user → select repos (same product rhyme as Jira
  “connect then pick resource”; **auth model is App install**, not user 3LO).
- Persist `installation_id` (and account metadata) in
  `version_control_connections.provider_config`.
- Mint short-lived **installation tokens** for API calls.
- Keep project binding on `projects.vc_connection_id` /
  `projects.vc_external` (wire aliases `github_connection_id` / `github_repo`).
- New connects prefer App; legacy user OAuth remains until Phase 5.

**API (landed):** `GET /api/github/app/install/start` (auth) returns the GitHub
install URL with HMAC `state`; `GET /api/github/app/callback` verifies `state`,
loads the installation, mints an installation token, upserts
`version_control_connections` with `auth_mode: app`. Set the GitHub App
**Setup URL** to the API callback (`…/api/github/app/callback`) so install
returns through Alice. Repo list uses `/installation/repositories` for App
connections; OAuth path unchanged until Phase 5.

**Web (landed):** **Connect GitHub** calls App install start (popup → GitHub →
`/integrations/github/setup` → API callback → done page). Project bind uses
`vc_*` / repo picker. Linked card shows **GitHub App** vs **OAuth** and
**Reinstall App** / **Reconnect** as appropriate.

### Phase 2 — Webhook ingest + domain sync

**Ingest + PR / push / branch sync (landed):**

- `POST /api/github/webhooks` — verify `X-Hub-Signature-256` against raw body,
  POST the ingest payload to the worker (`WORKER_ENQUEUE_URL` + Bearer
  `WORKER_ENQUEUE_SECRET`). Worker enqueues BullMQ
  (`jobId = github-delivery-<X-GitHub-Delivery>`). API responds **202**
  `{ accepted, jobId, duplicate }`. Missing webhook secret / enqueue env →
  **503** (GitHub retries).
- Shared `@repo/jobs`: `github.webhook.ingest`, `github.sync.pull_request`,
  `github.sync.push`, `github.sync.branch`.
- Worker fan-out:
  - `pull_request` → refresh/auto-link `version_control_pull_requests`
    (`work_item_id` still required; unresolved PRs skipped — manual link OK).
  - `push` → upsert `version_control_branches` tip + `version_control_commits`
    for bound projects (`project_id` required; optional `work_item_id`).
  - `create` / `delete` (branch refs) → upsert/soft-delete
    `version_control_branches`.
- Set App **Webhook URL** to `https://<api-host>/api/github/webhooks` and the
  same webhook secret as `GITHUB_APP_WEBHOOK_SECRET`. Set `REDIS_URL` on
  `worker` only. Set `WORKER_ENQUEUE_URL` / `WORKER_ENQUEUE_SECRET` on `api`
  and the matching secret on `worker`.

**Auto-link conventions (case-insensitive):**

| Pattern                  | Example                   |
| ------------------------ | ------------------------- |
| `{projectKey}-{slug}`    | `feature/ALICE-fix-login` |
| `{projectKey}/{slug}`    | `ALICE/fix-login`         |
| Work-item UUID in branch | `chore/<uuid>-tweaks`     |

Scans PR title, branch name, and commit messages for the same forms.

**Still open in Phase 2 (optional):**

- Nullable `work_item_id` on PRs (synced-but-unlinked inventory).
- Explicit commit-trailer parser beyond message substring match.
- **Out of scope:** GitHub Issues → Alice work items.

### Phase 3 — Normalized SC events + worker bridge

**Landed:**

- After successful sync, worker emits typed Alice SC domain events via
  `@repo/jobs` (`emitScDomainEvent` + Zod discriminated union) — not raw
  GitHub payloads. Types: `PullRequestOpened` / `Updated` / `Closed` /
  `Merged`, `PushReceived`, `BranchCreated` / `Updated` / `Deleted`.
- Emit enqueues `workflow.run` when `REDIS_URL` is passed; `job_runs` table
  tracks product status (BullMQ remains operational only).
- Later optional: `ReviewCommentReceived` when review-comment sync exists.

### Phase 4 — Workflow orchestrator + agent tools

**MVP landed:**

- Worker handles `workflow.run`: upserts `job_runs`, then parks at
  `awaiting_human` (HITL stub — no agent tools yet).
- Structured log `workflow.run.hitl_required`.

**Still open in Phase 4:**

- In-app workflow designer / approval UI; enqueue agent steps (e.g. Cursor) on
  `apps/worker`.
- Cursor (and peers) as **org agent integrations/tools** (Settings vault), not
  columns on `version_control_connections`.
- Optional post-back to GitHub when write permissions exist.

### Phase 5 — Migration + write-back

**Landed (App-only new connects):**

- `GET /api/github/oauth/start` returns **410** (`github_oauth_retired`); prefer
  `/api/github/app/install/start`.
- Web connect path already uses App install; `startGithubOAuth` redirects to
  App install.
- Legacy OAuth **callback** + existing `auth_mode: oauth` connections still work
  until operators reinstall with the App.

**Phase 5 env / rows:** oauth connection rows gone; `GITHUB_CLIENT_*` removed
from `apps/api/sample.env` and `apps/api` `env.ts`. OAuth start/callback return
**410**; token path is App install only.

**Still open in Phase 5:**

- Expand App permissions for checks / PR comments as workflows need.
- Two-way GitHub Issues sync & dedicated Issues tab: see [GITHUB_ISSUES_SYNC.md](./GITHUB_ISSUES_SYNC.md).

### Phase 6 — Worker host (ops last)

**Live host:** Oracle **Singapore** **AMD** VM (Console). Always Free Ampere
(`VM.Standard.A1.Flex`) was **out of pool** in-region, so the VM is **not**
Always Free–badged. **SSH works** — ready for runtime install.

**IaC (landed sketch, A1-oriented):** Terraform HCL under
`infrastructure/create_virtual_machine/` (provider `oracle/oci` `~> 9.0`),
invoked by `main.sh` (`apply` / `destroy`). Prefer A1 2 OCPU / 12 GB when the
home-region pool has capacity; otherwise keep a Console AMD (or other) VM.
Install Terraform with `infrastructure/install.sh`. See
`infrastructure/README.md`.

**Runtime runbook (locked):**
[WORKER_HOST_RUNBOOK.md](../../guides/WORKER_HOST_RUNBOOK.md) — Oracle Linux,
system Node 22 (no nvm/Docker), rsync `pnpm deploy` bundle, systemd,
`/etc/alice/worker.env`. Redis stays loopback on the VM; Vercel api enqueues
over authenticated HTTP (port 80 reverse proxy). Worker `PORT` 5001 stays private.

**Landed (manual):** Singapore Oracle Linux VM bootstrap + rsync + systemd
`alice-worker` **active** (per [WORKER_HOST_RUNBOOK.md](../../guides/WORKER_HOST_RUNBOOK.md)).

**CI deploy (landed):** `deploy_worker` job on `main` push uses
`.github/actions/deploy-worker` (secrets `SSH_HOST_WORKER` /
`SSH_USER_WORKER` / `SSH_KEY_WORKER`). See
[WORKER_HOST_RUNBOOK.md](../../guides/WORKER_HOST_RUNBOOK.md) §6.

**Still open in Phase 6:**

- **TODO:** Terraform (or a script it runs) provisions worker bootstrap — Node
  22, dirs, systemd — same runbook (today IaC only creates the VM).
- Product sync does not require this host in every environment — local/dev can
  run the worker beside `api`.

### Locks

- Auth: **GitHub App install**, not “more user OAuth scopes.”
- v1 sync: **PRs + commits + branches**; Issues later.
- Binding: **one** primary repo per Alice project (`vc_*`).
- Storage: extend `version_control_connections`; do **not** fold SC into
  Settings `integrations` rows (Phase F facade stays valid).
- Execution: sync and agents on **worker**; orchestrator reacts to Alice events.

---

## Architecture & Model (current — OAuth App)

GitHub integration today enables Alice workspaces to link pull requests, commits, and branches to work items, following the same OAuth UX pattern established by the Jira integration.

| Concern                 | Approach                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authentication Flow** | **GitHub OAuth 2.0 Authorization Code Flow** with signed HMAC `state` for CSRF protection and Alice `userId` binding (no DB session row for the in-flight OAuth)                                                        |
| **Client Credentials**  | Configured via environment variables: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`                                                                                                                 |
| **Requested Scopes**    | Least privilege: `repo read:user`                                                                                                                                                                                       |
| **Token Storage**       | `version_control_connections` (`vendor: github`). Tokens in `access_token_enc` / `refresh_token_enc` (AES-256-GCM `v1:...`). Non-secret fields in `provider_config` JSONB. Strategy A RLS (service-role / Prisma only). |
| **Project Binding**     | `projects.vc_connection_id` (FK) + `projects.vc_external` e.g. `{ "vendor": "github", "repo": "owner/repo" }`. HTTP/UI still use `github_repo` / `has_github_token` wire aliases.                                       |
| **PR links**            | `version_control_pull_requests` (was `github_pull_requests`) with `vendor` column                                                                                                                                       |
| **Token Refresh**       | **Just-In-Time (JIT) refresh**: `getValidAccessToken()` validates expiration with clock skew buffer (60s) and refreshes via GitHub OAuth before upstream requests                                                       |
| **Client DTO**          | Decrypted tokens are **never** returned to the browser. Frontend receives `GithubConnectionDto` metadata only                                                                                                           |

### Mental model

| Layer                         | Role                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Alice login                   | Who is connecting (`requireApiAuth` on `/oauth/start` + `userId` inside signed `state`) |
| GitHub OAuth                  | Grants Alice’s OAuth app access to that GitHub account                                  |
| `version_control_connections` | Encrypted tokens + `provider_config` (created/updated **after** callback)               |
| `projects.vc_external`        | Which `owner/repo` to use (binding), not the credential itself                          |

---

## Environment Configuration

Store client credentials securely in `.env` (never commit secrets or client secrets):

```bash
# GitHub OAuth App Credentials
GITHUB_CLIENT_ID=gh_client_id_xxxxxx
GITHUB_CLIENT_SECRET=gh_client_secret_xxxxxx
# Must be the API callback (GitHub redirects the browser here), e.g.:
GITHUB_REDIRECT_URI=http://localhost:5000/api/github/oauth/callback

# Master Key for Encrypting Tokens at Rest + HMAC OAuth state (32-byte Base64)
INTEGRATION_TOKEN_ENCRYPTION_KEY=3q2+7vF9...
```

To generate a new 32-byte base64 encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### What is a 32-byte Base64 key?

`INTEGRATION_TOKEN_ENCRYPTION_KEY` must decode from Base64 to **exactly 32 raw bytes**. That buffer is used for:

1. AES-256-GCM encryption of access/refresh tokens (`token-crypto.ts`)
2. HMAC-SHA256 signing of the OAuth `state` parameter (`oauth-state.ts`)

See also [JIRA_INTEGRATION.md](./JIRA_INTEGRATION.md) (same key).

---

## How OAuth `state` binds the Alice user (no DB flag)

**Short answer:** There is **no database flag or server-side OAuth session table**. The “shared memory” between start and callback is the `state` query string itself: a **self-contained, HMAC-signed payload** that Alice issues and later verifies cryptographically.

### What is inside `state`?

`createOAuthState` / `signOAuthState` in `apps/api/src/lib/secrets/oauth-state.ts` build:

```text
base64url(JSON({ userId, nonce, exp })) . base64url(HMAC-SHA256(body))
```

| Field     | Purpose                                                                  |
| --------- | ------------------------------------------------------------------------ |
| `userId`  | Alice user who clicked Connect (from `requireApiAuth` on `/oauth/start`) |
| `nonce`   | Random 16 bytes — uniqueness / CSRF hardness                             |
| `exp`     | Expiry (default **10 minutes**)                                          |
| signature | HMAC over the body with `INTEGRATION_TOKEN_ENCRYPTION_KEY`               |

GitHub does **not** interpret this payload. It only **echoes** the same `state` string back on the redirect to `/api/github/oauth/callback?code=…&state=…`.

### What happens on callback?

1. `verifyOAuthState(state)` recomputes the HMAC and compares with `timingSafeEqual`.
2. If the signature is wrong (tampered `userId`, forged state, wrong key) → reject.
3. If `exp` is past → reject (“try connecting again”).
4. On success, Alice **trusts `userId` from the signed payload** and upserts `integrations` for that id.

The callback route is **intentionally unauthenticated** (`requireApiAuth` is **not** used): the browser arriving from GitHub may not carry Alice’s session cookie the same way, and identity for “who started this connect” comes from verified `state`, not from re-looking-up “is this user in the system?” as a separate OAuth check.

There is **no** step that:

- Stores `state` / nonce in Postgres for later comparison, or
- Sets a “pending OAuth” flag on `users`, or
- Matches callback solely by “user exists in DB”

Existence of the user is only implied because `/oauth/start` required a live Alice session (`req.userId`). If that user were deleted before callback, upsert could fail on FK / constraints — that is incidental, not how binding works.

### Why this is enough

| Threat                                                     | Mitigation                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| CSRF / attacker finishes OAuth into victim’s Alice account | Attacker cannot forge a valid HMAC for the victim’s `userId` without the encryption key |
| Replay of an old `state`                                   | `exp` TTL (10 minutes)                                                                  |
| Callback without Alice cookie                              | Designed that way — `state` carries identity                                            |

Implementation: `GithubService.buildAuthorizeUrl` → `createOAuthState`; `handleOAuthCallback` → `verifyOAuthState` then `upsertConnection`.

---

## End-to-end sequence

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Alice Web<br/>(picker / project form)
  participant API as Alice API<br/>/api/github/*
  participant GH as GitHub<br/>OAuth + API
  participant DB as integrations

  User->>UI: Connect GitHub
  UI->>UI: window.open(about:blank)
  UI->>API: GET /oauth/start (Alice session)
  Note over API: requireApiAuth → userId
  API->>API: createOAuthState(userId) HMAC
  API-->>UI: { url: authorize?…&state=… }
  UI->>GH: popup navigates to authorize URL

  User->>GH: Consent (repo read:user)
  GH->>API: GET /oauth/callback?code&state
  Note over API: No requireApiAuth — userId from verified state
  API->>API: verifyOAuthState(state)
  API->>GH: POST /login/oauth/access_token
  GH-->>API: access_token (+ refresh_token?)
  API->>GH: GET /user
  GH-->>API: login, avatar, …
  API->>API: encryptSecret(tokens)
  API->>DB: upsertConnection(userId, config)
  API-->>UI: 302 → /integrations/github/done?github=connected

  UI->>UI: notifyOAuthCompletion + refreshConnections
  UI->>API: GET /connections
  API-->>UI: GithubConnectionDto[] (metadata only)
```

---

## OAuth UX Flow (Jira Parity)

1. **Connection Status**:
   - The project form (Step 3: Source Control) and Project Details Integrations card inspect active GitHub connections using `useGithubConnectionPicker()`.
   - If not connected, an amber "Status: Not connected" badge and a **"Connect GitHub"** button are displayed.
2. **Popup Authorization**:
   - Clicking "Connect GitHub" opens a new window/tab synchronously (`about:blank`) to prevent browser popup blockers (`useOAuthPopupManager`).
   - The client calls `GET /api/github/oauth/start` (authenticated) to obtain the signed GitHub authorization URL.
   - The popup navigates to GitHub for user consent (`prompt=select_account`).
3. **Callback & Completion**:
   - GitHub redirects to `GET /api/github/oauth/callback?code=...&state=...` on the **API**.
   - The backend validates HMAC `state`, exchanges the code for tokens, loads `/user`, encrypts tokens, upserts `integrations`.
   - The backend redirects the popup to `{FRONTEND_URL}/integrations/github/done?github=connected|denied|error`.
   - The done page (`OAuthCompletionView`) notifies the opener via `postMessage` / `BroadcastChannel` / `localStorage`, then the user can close the window.
4. **Auto-Detection**:
   - The parent listens for OAuth completion messages plus `focus` / `visibilitychange`, and refreshes connections without a full page reload.
5. **Connected State & Repository Selection**:
   - UI shows `@account_login`, avatar, green Connected badge.
   - Disconnect: `DELETE /api/github/connections/:id`.
   - Repos: `GET /api/github/repositories` (Bearer token via JIT `getValidAccessToken`), or manual `owner/repo` entry.
   - **No Personal Access Token (PAT) is entered in the UI** for the OAuth path.

---

## Source map

| Step                    | Location                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| Popup open + navigate   | `apps/web/app/projects/_hooks/use-oauth-popup-manager.ts`                                       |
| Picker / refresh        | `apps/web/app/projects/_hooks/use-github-connection-picker.ts` (App install)                    |
| Client API helpers      | `apps/web/app/projects/_services/projects.github.mutations.client.ts` (`startGithubAppInstall`) |
| Setup URL landing       | `apps/web/app/integrations/github/setup/page.tsx`                                               |
| Done page               | `apps/web/app/integrations/github/done/page.tsx`                                                |
| Routes                  | `apps/api/src/routes/api/github/github.route.ts` (`/api/github`)                                |
| OAuth + App install     | `apps/api/src/routes/api/github/github.service.ts`                                              |
| App JWT + install token | `apps/api/src/routes/api/github/github-app-auth.ts`                                             |
| Persistence             | `apps/api/src/routes/api/github/github.repository.ts`                                           |
| Signed `state`          | `apps/api/src/lib/secrets/oauth-state.ts`                                                       |
| Encrypt / decrypt       | `apps/api/src/lib/secrets/token-crypto.ts`                                                      |

---

## Security & Token Encryption

1. **Encryption at Rest**:
   - Tokens are encrypted using AES-256-GCM with a random 12-byte IV and 16-byte authentication tag: `v1:<iv>:<tag>:<ciphertext>`.
   - Implemented in `apps/api/src/lib/secrets/token-crypto.ts`.
2. **Backend-Only Decryption**:
   - Decryption and scope validation take place strictly in `GithubService` (and consumers such as work-item PR flows) on the API.
   - Decrypted tokens are never serialized to the client and must not be logged.
3. **JIT refresh**:
   - If `expires_at` is within 60s of now and a refresh token exists, Alice calls GitHub’s refresh grant, re-encrypts, and updates `integrations`.
   - Missing/failed refresh → connection marked disabled + `GithubReauthorizationRequiredError`.
4. **Error Handling**:
   - `GithubReauthorizationRequiredError`: refresh expired or user revoked consent.
   - `GithubInsufficientScopeError`: granted scopes lack repository access (`repo` / `public_repo`).
