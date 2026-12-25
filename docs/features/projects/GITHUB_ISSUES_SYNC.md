# GitHub Issues Two-Way Sync & Default `Bug` Work-Item Type

**Status:** Living (Phases 1–6 landed)

This specification covers two coordinated changes that cleanly separate internal
project work items from external GitHub Issues:

1. **Default work-item type rename (`Issue` → `Bug`):** New projects seed
   `Epic → Story → Task → Bug` instead of `Epic → Story → Task → Issue`.
2. **Dedicated GitHub Issues domain (`version_control_issues`):** A separate
   schema, two-way sync pipeline, and dashboard tab for GitHub Issues bound to a
   project's preconfigured GitHub App connection.

**Related:** [GITHUB_INTEGRATION.md](./GITHUB_INTEGRATION.md),
[WORK_ITEM_TYPES_AND_HIERARCHY.md](./WORK_ITEM_TYPES_AND_HIERARCHY.md),
[WORKER_STREAMER_AND_READER.md](../../architecture/WORKER_STREAMER_AND_READER.md),
[Projects README](./README.md)

---

## Locked decisions

| Decision                                    | Choice                                                                        | Rationale                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Default seed chain (new projects)**       | `Epic → Story → Task → Bug` (`Feature` remains optional in full seed catalog) | Prevents terminology collision with GitHub Issues                                                                   |
| **Existing projects' `Issue` type**         | **No automated DB backfill** — renamed manually per project as needed         | Catalogs are already dynamic; keep legacy `Issue` badge/icon fallback so existing rows render cleanly until renamed |
| **Reserving the word `"Issue"`**            | **Not reserved** in work-item type catalogs                                   | Product separation comes from the dedicated **Issues** tab, not a name blocklist                                    |
| **GitHub Issues storage**                   | Dedicated `version_control_issues` table (not `work_items`)                   | Preserves distinct lifecycle, fields (`state_reason`, GitHub labels/assignees), and idempotent external identity    |
| **Connection binding**                      | Reuse preconfigured `projects.vc_connection_id` + `projects.vc_external.repo` | One primary GitHub repo per project; no second connection flow                                                      |
| **GitHub App permission & webhook updates** | **Final phase (Phase 6)**                                                     | Allows schema, code, worker, and UI to land and be tested locally before changing live App permissions              |

---

## High-level flow

```mermaid
flowchart LR
  gh[GitHub_Repo_Issues]
  api[apps_api]
  redis[(BullMQ_Redis)]
  worker[apps_worker]
  db[(Postgres_version_control_issues)]
  web[apps_web_Issues_Tab]

  gh -->|issues_webhook_HMAC| api
  api -->|enqueue_github_webhook_ingest| redis
  redis --> worker
  worker -->|idempotent_upsert| db

  web -->|create_edit_close| api
  api -->|installation_token_REST| gh
  api -->|persist_returned_state| db
  db --> web
```

---

## Phased delivery plan

| Phase | Deliverable                                                                                          | Depends on | Status     |
| ----- | ---------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| **1** | Default work-item seed `Issue` → `Bug` for new projects                                              | —          | **Landed** |
| **2** | `version_control_issues` Prisma schema, migration, `@repo/types` DTOs, read API                      | —          | **Landed** |
| **3** | Inbound webhook sync (`github.sync.issue`) + initial repo backfill                                   | Phase 2    | **Landed** |
| **4** | Dedicated **Issues** tab in `apps/web` (list, filter, detail, manual sync)                           | Phases 2–3 | **Landed** |
| **5** | Outbound writes (Alice → GitHub create/edit/open/close) + echo/loop protection + UI actions          | Phases 3–4 | **Landed** |
| **6** | GitHub App configuration (`Issues: Read & write` + `issues` webhook event) & end-to-end verification | Phases 1–5 | **Landed** |

---

### Phase 1 — Default work-item seed (`Issue` → `Bug`) ✅

**Status:** Landed (existing projects keep legacy `Issue` until renamed manually).

**Goal:** New projects default to `Epic → Story → Task → Bug` while existing
projects remain unaffected until manually updated.

- **`packages/types/src/work-item-types.ts`**
  - Update `SEED_WORK_ITEM_TYPE_KEYS`, `WorkItemTypeEnum`,
    `DEFAULT_SYSTEM_HIERARCHY`, `SEED_TYPE_META`, `WORK_ITEM_CHILD_TYPE`, and
    `WORK_ITEM_TYPE_MAPPINGS` so the default leaf seed is `Bug` (icon: `bug` or
    `circle-alert`, description: `Bug or defect work item`).
  - Keep `'issue'` / `'defect'` / `'bug'` aliases in `WORK_ITEM_TYPE_MAPPINGS`
    mapping to `Bug` for imports.
- **`apps/web` & `packages/ui`**
  - Add `Bug` entries to `WORK_ITEM_TYPE_BADGE_STYLES`, `WORK_ITEM_TYPE_TINT`,
    `WORK_ITEM_TYPE_BORDER`, `WORK_ITEM_TYPE_TEXT`, and `WORK_ITEM_TYPE_ICONS`
    in `apps/web/app/work-items/_helpers/work-item-type.ts` and CSS tokens in
    `packages/ui/globals.css`.
  - Retain a fallback mapping for legacy `'Issue'` keys so existing projects
    that have not been manually renamed keep their styling/icons.
- **No DB migration:** Existing `projects.workflow_config.work_item_types` and
  `work_items.type` rows are left untouched.
- **Verification:** Update unit tests referencing `DEFAULT_SYSTEM_HIERARCHY` /
  `WorkItemTypeEnum.Issue` and verify creating a new project produces
  `Epic → Story → Task → Bug`.

---

### Phase 2 — `version_control_issues` schema, types & read API ✅

**Status:** Landed (migration SQL ready; apply with `pnpm db migrate:deploy` when
the database is reachable). Prisma Client regenerated; Supabase Data API types
can regenerate on the next successful `pnpm db generate`.

**Goal:** Establish the persistence layer and read contract for GitHub-synced
issues, mirroring `version_control_branches` and `version_control_commits`.

#### Database model (`packages/db/prisma/schema.prisma`)

Add `version_control_issues`:

| Column                      | Type                                 | Notes                                                 |
| --------------------------- | ------------------------------------ | ----------------------------------------------------- |
| `id`                        | `Uuid` (PK)                          | `gen_random_uuid()`                                   |
| `project_id`                | `Uuid` (FK → `projects`, Cascade)    | Scopes issue to bound Alice project                   |
| `work_item_id`              | `Uuid?` (FK → `work_items`, SetNull) | Nullable; reserved for optional future link/promotion |
| `vendor`                    | `VersionControlVendor`               | Default `github`                                      |
| `repo_owner`                | `String`                             | GitHub owner / org                                    |
| `repo_name`                 | `String`                             | GitHub repository name                                |
| `issue_number`              | `Int`                                | Repo-scoped issue number (`#42`)                      |
| `external_id`               | `String?`                            | GitHub numeric/node ID                                |
| `title`                     | `String`                             | Issue title                                           |
| `body`                      | `String?`                            | Markdown body                                         |
| `state`                     | `String`                             | `open` \| `closed`                                    |
| `state_reason`              | `String?`                            | `completed` \| `not_planned` \| `reopened` \| `null`  |
| `labels`                    | `Json` (default `[]`)                | Array of `{ name, color, description? }`              |
| `assignees`                 | `Json` (default `[]`)                | Array of `{ login, avatarUrl? }`                      |
| `author_login`              | `String?`                            | GitHub author username                                |
| `html_url`                  | `String`                             | Canonical GitHub issue URL                            |
| `github_created_at`         | `Timestamptz(6)?`                    | Source creation timestamp                             |
| `github_updated_at`         | `Timestamptz(6)?`                    | Source update timestamp (ordering guard)              |
| `last_synced_at`            | `Timestamptz(6)`                     | Last successful inbound/outbound sync                 |
| `sync_status`               | `String` (default `synced`)          | `synced` \| `pending` \| `error`                      |
| `sync_error`                | `String?`                            | Last outbound sync error message, if any              |
| `created_at` / `updated_at` | `Timestamptz(6)`                     | Standard audit timestamps                             |

Constraints & indexes:

- `@@unique([project_id, vendor, repo_owner, repo_name, issue_number])` —
  guarantees idempotent upserts per project/repo/issue.
- `@@index([project_id, state])`
- `@@index([project_id, github_updated_at])`
- `@@index([work_item_id])`

#### Types & API

- Run migration and regenerate Supabase types (`pnpm db generate`) into
  `@repo/types`.
- Add shared DTOs and Zod schemas in `packages/types/src/api/v1/issues.ts`.
- Add `apps/api/src/routes/api/issues/` (`issues.route.ts`,
  `issues.service.ts`, `issues.repository.ts`) mounted at `/api/issues`:
  - `GET /api/issues` — paginated list filtered by `projectId`, `state`,
    `search`, `label`, `assignee`, scoped to the caller's accessible projects.
  - `GET /api/issues/:id` — single issue detail (membership-checked).

---

### Phase 3 — Inbound webhook sync & initial backfill (GitHub → Alice) ✅

**Status:** Landed (code path ready; live GitHub App still needs **Issues**
permission + `issues` webhook subscription in Phase 6).

**Goal:** Automatically and idempotently ingest GitHub `issues` events for any
project whose GitHub connection and repo are preconfigured, plus backfill
pre-existing issues.

#### Worker & jobs (`packages/jobs` + `apps/worker`)

- **`packages/jobs`**
  - Add `githubSyncIssue: 'github.sync.issue'` to `JOB_KINDS`.
  - Add `githubSyncIssuePayloadSchema` and `enqueueGithubSyncIssue`.
  - Optionally add normalized SC domain event types (`IssueOpened`,
    `IssueUpdated`, `IssueClosed`, `IssueReopened`) if workflows will react to
    issues later.
- **`apps/worker/src/jobs/github-webhook.ingest.ts`**
  - Handle `payload.event === 'issues'` → parse with
    `apps/worker/src/jobs/github/parse-issue-event.ts` → enqueue
    `github.sync.issue`.
  - Supported actions: `opened`, `edited`, `closed`, `reopened`, `labeled`,
    `unlabeled`, `assigned`, `unassigned`, `deleted`, `transferred`.
- **`apps/worker/src/jobs/github-sync-issue.ts` + `upsert-issue.ts`**
  - Resolve bound projects via `findProjectsBoundToGithubRepo({ installationId,
repoOwner, repoName })`. If no project is bound, skip cleanly.
  - Idempotent upsert on `(project_id, vendor, repo_owner, repo_name,
issue_number)`.
  - **Out-of-order guard:** Before overwriting an existing row, compare
    `incoming.github_updated_at` against `existing.github_updated_at`. If the
    incoming timestamp is older, skip the overwrite so delayed webhook retries
    never clobber newer state.
  - Handle `deleted` / `transferred` by removing or marking the row accordingly.

#### Initial backfill & manual resync

Webhooks only deliver events after subscription. To populate existing issues for
a preconfigured repo:

- Add `POST /api/issues/sync` with `{ projectId }` (manager+) that fetches
  paginated `GET /repos/{owner}/{repo}/issues?state=all&per_page=100` using
  the project's GitHub App installation token.
- **Important GitHub API quirk:** Exclude items that contain a `pull_request`
  property (GitHub's `/issues` endpoint returns both issues and PRs).
- Upsert each issue through the same idempotent upsert helper and respect
  `github_updated_at`.

---

### Phase 4 — Dedicated Issues tab in `apps/web` ✅

**Status:** Landed (read-only list/detail + manager Sync; live GitHub App Issues
permission still Phase 6).

**Goal:** Expose GitHub-synced issues in their own dashboard/workspace surface,
visually and structurally distinct from Work Items.

- **Navigation & routing**
  - Register **Issues** in `apps/web/lib/dashboard/nav-registry.ts` and
    `PROJECT_ROOTED_AREA_NAV_MAP` in
    `apps/web/app/dashboard/_components/dashboard-sidebar.tsx` (`/issues` and
    `/projects/{KEY}/issues`).
  - Add `/issues` to `robots.ts` disallow list and export
    `robots: { index: false, follow: false }` in route metadata.
- **UI views (read-only first)**
  - Project-scoped list table/cards using `@repo/ui` primitives: issue `#number`,
    open/closed badge, title, labels, assignees, author, updated timestamp,
    sync status badge, and external GitHub link.
  - Empty state when the selected project does not have a GitHub repo bound yet
    (with a link to Project Integrations settings).
  - Issue detail dialog showing Markdown body and metadata.
  - Manual **Sync from GitHub** button (manager+) calling the Phase 3 backfill
    endpoint.

---

### Phase 5 — Outbound writes & two-way sync (Alice → GitHub) ✅

**Status:** Landed (code path ready; live GitHub App still needs **Issues:
Read & write** in Phase 6).

**Goal:** Let users create, edit, open, and close issues from Alice and keep
GitHub and Alice converged without feedback loops.

#### API write endpoints (`apps/api/src/routes/api/issues/`)

- `POST /api/issues` — requires `projectId`, `title`, optional `body`,
  `labels`, `assignees`. Assignees must be GitHub usernames.
  1. Verify project membership and preconfigured GitHub App connection +
     `owner/repo`.
  2. Mint installation token via `createInstallationAccessToken`.
  3. Call `POST /repos/{owner}/{repo}/issues`.
  4. Upsert the returned GitHub payload (`issue_number`, `external_id`,
     `html_url`, `github_updated_at`, `sync_status = 'synced'`) into
     `version_control_issues`.
- `GET /api/issues/assignees?projectId=` — manager+ list of GitHub users who
  can be assigned on the bound repository (`login`, `avatarUrl`). Used by the
  create/edit searchable assignee picker.
- `PATCH /api/issues/:id` — supports updating `title`, `body`, `state`
  (`open`/`closed`), `state_reason`, `labels`, `assignees`.
  1. Call `PATCH /repos/{owner}/{repo}/issues/{issue_number}`.
  2. Persist the returned `github_updated_at` and normalized fields locally.
  3. On upstream failure (e.g. missing permission, rate limit, revoked install,
     invalid assignees), return a short user-facing error and record
     `sync_status = 'error'` / `sync_error` without corrupting local state.
     Raw GitHub JSON is not forwarded to the UI.

#### Echo & loop prevention

Every outbound write from Alice triggers an inbound `issues` webhook from
GitHub. Prevent loops and redundant writes by:

1. Writing GitHub's returned `updated_at` into `github_updated_at` immediately
   on the outbound API response.
2. In the inbound webhook worker (`upsert-issue.ts`), treating
   `incoming.github_updated_at <= existing.github_updated_at` (when content
   matches) as an idempotent no-op.
3. Never triggering outbound GitHub calls from inbound webhook handlers.

#### Author attribution note

Because writes use a **GitHub App installation token**, issues created or edited
from Alice appear on GitHub as authored by the App bot (e.g. `alice[bot]`).
Alice can optionally append a footer or store `created_by_user_id` locally if
in-app attribution is needed; true GitHub user attribution would require
user-to-server OAuth later.

#### UI updates

- Add **New Issue** dialog and detail-dialog edit for title/body/labels, a
  searchable assignee picker with GitHub avatars, and **Close / Reopen**
  actions to the Phase 4 Issues tab.

---

### Phase 6 — GitHub App configuration & end-to-end rollout (last step) ✅

**Status:** Landed. Production App webhook, Issues permission, and inbound
issue sync were verified. The Issues page also live-refreshes from
`version_control_issues` Supabase Realtime.

**Goal:** Enable the new GitHub App permissions and webhook subscriptions once
Phases 1–5 are deployed and verified locally.

1. In GitHub → **Settings** → **Developer settings** → **GitHub Apps** → select
   the Alice App (dev first, then prod):
   - **Repository permissions → Issues:** change from `No access` to
     **Read and write**.
   - **Subscribe to events:** enable **Issues** (and **Issue comment** if
     comment sync is added later).
2. Save the App changes, then **accept the new permission request** on each
   installed GitHub org/account (GitHub pauses new permissions per installation
   until an org/repo owner approves them).
3. Smoke-test end-to-end:
   - Create an issue on GitHub → confirm `POST /api/github/webhooks` returns
     `202`, worker upserts `version_control_issues`, and the issue appears in
     Alice's **Issues** tab.
   - Edit & close on GitHub → confirm idempotent update in Alice.
   - Trigger manual backfill on a repo with pre-existing issues → confirm PRs
     are excluded and existing issues are populated without duplicates.
   - Create, edit, and close an issue from Alice → confirm GitHub updates and
     the echoed webhook is absorbed cleanly with no loop.
4. Update `docs/features/projects/GITHUB_INTEGRATION.md` (Phase 0 permission
   checklist & Phase 5 status) and add user-facing pages under
   `docs/user-guide/` + `docs/docs-publish.json`.

#### Issues page realtime

While `/issues` or `/projects/{KEY}/issues` is open, the browser subscribes to
Supabase `postgres_changes` on `version_control_issues` (INSERT / UPDATE /
DELETE). GitHub often emits several `issues` events for one create, so the UI
debounces `router.refresh()` (~250ms) and reloads the SSR list, pagination, and
open detail dialog from the API.

Required database pieces
(`packages/db/prisma/migrations/add_version_control_issues_realtime/`):

- `authenticated` **SELECT** with `can_access_project(project_id)`; writes stay
  Prisma / API
- `REPLICA IDENTITY FULL` so filtered DELETE payloads include `project_id`
- table added to the `supabase_realtime` publication

Apply that migration before expecting live updates in an environment.

---

## Out of scope (v1 / follow-ups)

- **GitHub Issue comments (`issue_comment`):** Can be added as a follow-up
  `version_control_issue_comments` table reusing the same webhook and outbound
  token plumbing.
- **Linking / promoting a GitHub Issue to a Work Item:** Schema includes a
  nullable `work_item_id` FK so this can be enabled later without a breaking
  migration.
- **Per-user GitHub OAuth attribution** on outbound issue writes (v1 uses the
  App installation token).
