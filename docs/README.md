# Documentation

Central docs for **Alice**.

| Status        | Meaning                                                       |
| ------------- | ------------------------------------------------------------- |
| **Living**    | Matches current product / engineering practice — keep updated |
| **Plan**      | Design or rollout intent — may not be fully implemented       |
| **Reference** | Stable domain or schema notes                                 |

---

## Start here

| Doc                                                                        | Audience                                            | Status |
| -------------------------------------------------------------------------- | --------------------------------------------------- | ------ |
| [product/ARD.md](./product/ARD.md)                                         | Product / requirements                              | Living |
| [product/ROADMAP.md](./product/ROADMAP.md)                                 | Product roadmap (AI, integrations)                  | Plan   |
| [architecture/TRD.md](./architecture/TRD.md)                               | Engineering / architecture                          | Living |
| [guides/DATABASE.md](./guides/DATABASE.md)                                 | Anyone touching schema or migrations                | Living |
| [guides/R2_STORAGE.md](./guides/R2_STORAGE.md)                             | Object storage on Cloudflare R2                     | Living |
| [guides/RLS_HYBRID_ROLLOUT.md](./guides/RLS_HYBRID_ROLLOUT.md)             | Hybrid RLS / PostgREST lockdown plan                | Living |
| [guides/SUPABASE_LOG_INGEST.md](./guides/SUPABASE_LOG_INGEST.md)           | Free-plan Logs Ingest diagnosis and quiet defaults  | Living |
| [guides/TESTING_DEVELOPMENT_FLOW.md](./guides/TESTING_DEVELOPMENT_FLOW.md) | Anyone developing features & running unit/e2e tests | Living |

---

## Map

### Product

Requirements and scope for Alice.

- [ARD.md](./product/ARD.md) — Agile requirements, roles, stories, NFRs
- [ROADMAP.md](./product/ROADMAP.md) — planned AI, integrations, and differentiation (**Plan**)

### Architecture

How the monorepo fits together (apps, auth, deployment).

- [TRD.md](./architecture/TRD.md) — technical requirements and system design
- [DI.md](./architecture/DI.md) — Express composition root (`config/composition.ts`) / constructor injection (**Plan**; work-items, sprints, chat, projects, users, teams, profile, savedViews Living)
- [API_VERSIONING.md](./architecture/API_VERSIONING.md) — Prisma GETs (unused), Zod mutation DTOs, `/api/v1` (**Plan**)
- [DATA_RETRIEVAL.md](./architecture/DATA_RETRIEVAL.md) — app toggle: RSC supabase-js vs Express Prisma GETs (**Plan**)
- [WORKER_STREAMER_AND_READER.md](./architecture/WORKER_STREAMER_AND_READER.md) — `apps/worker` + `apps/streamer` + `apps/reader`; BullMQ + host Redis; hosting/scale; charts Tier 2–3 (**Partial**)
- [CENTRALIZED_LOGGING.md](./architecture/CENTRALIZED_LOGGING.md) — cloud logs for `apps/api` + `apps/worker` (Grafana Cloud Loki; Hobby push + Alloy on OCI) (**Plan**)

### Features

One folder per product area. Prefer a local `README.md` as the index.

| Area         | Index                                                                                                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users        | [features/users/](./features/users/)                                                                                                                                                                                                      |
| Access       | [features/access/](./features/access/) ([ACCESS_ALLOWLIST.md](./features/access/ACCESS_ALLOWLIST.md))                                                                                                                                     |
| Work items   | [features/work-items/](./features/work-items/)                                                                                                                                                                                            |
| Board        | [features/board/](./features/board/) — Kanban runtime; column designer **retired** (see Workflow)                                                                                                                                         |
| Workflow     | [features/workflow/](./features/workflow/) — graph designer, parallel boards, activity/resolution (config surface)                                                                                                                        |
| Projects     | [features/projects/](./features/projects/) ([PROJECT_DETAILS_AND_DYNAMIC_FIELDS.md](./features/projects/PROJECT_DETAILS_AND_DYNAMIC_FIELDS.md))                                                                                           |
| Sprints      | [features/sprints/](./features/sprints/)                                                                                                                                                                                                  |
| Chat / AI    | [features/chat/](./features/chat/) ([AI_CHATBOT.md](./features/chat/AI_CHATBOT.md)) — multi-provider Alice assistant (**Implemented**)                                                                                                    |
| Dashboard    | [features/dashboard/](./features/dashboard/)                                                                                                                                                                                              |
| Views        | [features/views/](./features/views/) ([FAVORITES_AND_VIEWS.md](./features/views/FAVORITES_AND_VIEWS.md))                                                                                                                                  |
| Profile      | [features/profile/](./features/profile/) ([EDIT_PROFILE.md](./features/profile/EDIT_PROFILE.md))                                                                                                                                          |
| Integrations | [features/integrations/](./features/integrations/) ([SETTINGS_INTEGRATIONS.md](./features/integrations/SETTINGS_INTEGRATIONS.md)) — workspace AI model pool and encrypted integration settings (**Phase 1 implemented**)                  |
| Docs / Help  | [features/docs/](./features/docs/) — Help at `/help` (prod + dev); engineering Docs at `/docs` (dev only) (**Living**)                                                                                                                    |
| Platform     | [features/platform/](./features/platform/) ([DAY_ONE_SETUP.md](./features/platform/DAY_ONE_SETUP.md)) — local config (**Living**); [KEYBOARD_SHORTCUTS.md](./features/platform/KEYBOARD_SHORTCUTS.md) — global shortcut gate (**Living**) |

### Database

Schema and domain notes (not the migration runbook — that lives under Guides).

- [ER_DIAGRAM.md](./database/ER_DIAGRAM.md) — entity model
- [AUDIT_COLUMNS.md](./database/AUDIT_COLUMNS.md) — audit metadata conventions
- [WORK_ITEM_DESCRIPTION.md](./database/WORK_ITEM_DESCRIPTION.md) — TipTap JSON for descriptions

### Auth

Authentication and authorization. Index: [auth/README.md](./auth/README.md).

- [AUTHENTICATION.md](./auth/AUTHENTICATION.md) — sign up, sign in, Google, linking, admin invite, password reset + sequence diagrams (**Living**)
- [RBAC_AUTHORIZATION_SKELETON.md](./auth/RBAC_AUTHORIZATION_SKELETON.md) — Phase-1 role route matrix (**Implemented**)
- [FORGOT_PASSWORD_AUTH_PLAN.md](./auth/FORGOT_PASSWORD_AUTH_PLAN.md) — original recovery plan (**Plan**; see AUTHENTICATION.md §7 for as-built)
- Admission allowlist: [features/access/ACCESS_ALLOWLIST.md](./features/access/ACCESS_ALLOWLIST.md) (**Living**)
- Day One local developer setup: [features/platform/DAY_ONE_SETUP.md](./features/platform/DAY_ONE_SETUP.md) (**Living**)
- Account deactivation / offboarding: [features/users/ACCOUNT_DEACTIVATION.md](./features/users/ACCOUNT_DEACTIVATION.md) (phase 1 implemented)
- User membership pending → active: [features/users/USER_MEMBERSHIP_STATUS.md](./features/users/USER_MEMBERSHIP_STATUS.md) (**Plan**)

### Help (in-app, role-based)

Product-facing **Help** at `/help` (dev and production). Sources live under
`user-guide/`; curated via [`docs-publish.json`](./docs-publish.json). Engineering
**Docs** (`/docs`) are local/dev only. Help pages stay role-gated via `minimumRole`.

- Index: [user-guide/README.md](./user-guide/README.md)
- Topics: sign-in, navigation, work items, board, projects, users & access

### Guides

How we work day to day.

- [TESTING_DEVELOPMENT_FLOW.md](./guides/TESTING_DEVELOPMENT_FLOW.md) — Project development & testing flow for all features
- [DATABASE.md](./guides/DATABASE.md) — Prisma / Supabase workflow
- [SUPABASE_LOG_INGEST.md](./guides/SUPABASE_LOG_INGEST.md) — Logs Ingest quota, Postgres quieting, diagnosis
- [DAY_ONE_SETUP.md](./features/platform/DAY_ONE_SETUP.md) — clone, configure, initialize, and run Alice locally
- [PERFORMANCE.md](./guides/PERFORMANCE.md) — RSC data loading, caching, parallel fetches + roadmap
- [DEBUGGING.md](./guides/DEBUGGING.md) — IDE debug configs
- [SEO.md](./guides/SEO.md) — metadata, sitemap, robots
- [SONAR.md](./guides/SONAR.md) — SonarQube / SonarCloud
- [INFRASTRUCTURE.md](./guides/INFRASTRUCTURE.md) — infra notes (legacy AWS sketch)
- [WORKER_HOST_RUNBOOK.md](./guides/WORKER_HOST_RUNBOOK.md) — OCI Oracle Linux worker: Node 22, rsync, systemd (**Living**)

---

## Conventions

1. Put **feature** docs under `features/<area>/` with a short README index.
2. Put **how-to** runbooks under `guides/`.
3. Put **schema / domain** notes under `database/`.
4. Label docs as Living, Plan, or Reference near the top when useful.
5. Link to code paths (`apps/web/...`, `packages/db/...`) instead of duplicating large file trees.
6. When a Plan ships, either mark it Living or add a short as-built note under the matching feature folder.
