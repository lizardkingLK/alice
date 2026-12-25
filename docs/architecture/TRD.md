# Technical Requirements Document (TRD)

## Alice — Project Management Platform

**Project:** Alice  
**Version:** 1.5  
**Last Updated:** July 20, 2026  
**Status:** In development (Living)

## 1. Purpose

This document describes the technical architecture and implementation of Alice based on the current codebase. The API is described in `apps/api/package.json` as a Jira clone.

Versioned HTTP contracts and shared DTOs (Plan): [API_VERSIONING.md](./API_VERSIONING.md). Dual-path reads (SSR vs Express, Plan): [DATA_RETRIEVAL.md](./DATA_RETRIEVAL.md). Centralized api/worker logs (Plan): [CENTRALIZED_LOGGING.md](./CENTRALIZED_LOGGING.md).

## 2. System Overview

Alice is a pnpm + Turborepo monorepo. The browser loads the Next.js web app (`apps/web`). Users authenticate via Supabase Auth (email/password). The web app calls the Express API (`apps/api`) using `NEXT_PUBLIC_API_URL` with a Supabase JWT. Application data is stored in Supabase (PostgreSQL).

Both apps deploy to Vercel. The API runs as Vercel Serverless Functions. Protected API routes validate the Supabase access token via `requireApiAuth`.

## 3. Repository Structure

**Root**

- `package.json` — workspace scripts (`dev`, `build`, `lint`, `test`, `commit`, `ui:add`, `db`, `types`)
- `turbo.json` — Turborepo task configuration
- `pnpm-workspace.yaml` — workspace packages under `apps/*` and `packages/*`
- `tsconfig.json` — root path alias for `@repo/ui/*`
- `.github/workflows/deploy.yml` — CI/CD pipeline
- `.devcontainer/devcontainer.json` — Dev Container for Node.js and TypeScript
- `docs/` — project documentation (see `docs/README.md`)

**apps/api**

- `src/index.ts` — Express app entry, CORS, JSON parsing, route mounting
- `src/config/preload.ts` — loads `.env` and validates env via `src/config/env.ts`
- `src/config/routing.ts` — routes configuration routing endpoints to specific routers
- `src/config/server.ts` — port detection for local development
- `src/lib/pagination.ts` — utility to parse pagination search parameters from Express request
- `src/routes/api/health/health.route.ts` — health check router
- `src/routes/api/users/` — users router, service, and repository with secure endpoints and user registration
- `src/routes/api/projects/` — projects router, service, repository, and schema validation supporting full project CRUD (with soft delete)
- `src/routes/api/sprints/` — sprints router, service, repository, and schema validation supporting sprint lifecycle (planned, active, closed, archived), burndown metrics, and AI-powered sprint estimation
- `src/routes/api/attributes/` — attributes router, service, and repository to retrieve custom fields metadata
- `src/routes/api/attachments/` — attachments upload router (Storage via `lib/file-helpers.ts`)
- `src/lib/file-helpers.ts` — shared R2 upload / public URL / signed URL helpers
- `src/lib/r2.ts` — Cloudflare R2 S3 client
- Internal imports use relative paths under `src/` (no `@/` aliases — Vercel NFT cannot trace them)
- `src/routes/api/notifications/notifications.route.ts` — in-app notifications router (Supabase `notifications` table)
- `src/middlewares/auth/index.ts` — `requireApiAuth` (Supabase JWT verification)
- `src/lib/supabase.ts` — service-role Supabase client for server tasks
- `vercel.json` — Vercel serverless routing (all requests to `src/index.ts`, `includeFiles: src/**`)

**apps/web**

- `app/page.tsx` — home page with auth controls
- `app/about/page.tsx`, `app/contact/page.tsx` — public marketing pages
- `app/login/page.tsx` — email/password sign-in form
- `app/signup/page.tsx` — registration form
- `app/auth/actions.ts` — Server Actions: `login`, `signUp`, `signOut`
- `app/dashboard/page.tsx` — authenticated dashboard hub
- `app/dashboard/layout.tsx` — dashboard segment layout with `robots: noindex`
- `app/dashboard/_components/` — dashboard view components (auth controls, notifications inbox, dashboard header/sidebar shell)
- `app/projects/page.tsx`, `app/projects/layout.tsx` — projects administration page and layout (`robots: noindex`)
- `app/projects/_components/` — project list, registration form, and project mutation UI actions
- `app/projects/_services/projects.service.ts` — client-side projects data services (API bindings)
- `app/sprints/page.tsx` — sprints planner dashboard page
- `app/sprints/_components/` — sprint list, sprint creation form, and interactive sprints workspace component
- `app/sprints/_services/` — client-side and server-side sprints pagination services
- `app/attributes/page.tsx`, `app/attributes/layout.tsx` — attributes table dashboard and layout (`robots: noindex`)
- `app/attributes/_components/attributes-table.tsx` — table to display configuration attributes
- `app/attributes/_services/attribute.service.ts` — API bindings for attributes retrieval
- `app/manager/layout.tsx`, `app/member/layout.tsx` — role dashboard layouts with `robots: noindex`
- `app/instruments/layout.tsx`, `app/files/layout.tsx` — internal route layouts with `robots: noindex`
- `app/robots.ts` — `/robots.txt` (crawler allow/disallow rules, disallowing internal paths including `/projects` and `/attributes`)
- `app/sitemap.ts` — `/sitemap.xml` (public routes only)
- `app/shared/values.ts` — `baseUrl`, `appTitle`, `appDescription` for metadata
- `app/config/fonts.ts` — font configuration for root layout
- `app/favicon.ico`, `app/icon.svg`, `app/apple-icon.png`, `app/opengraph-image.png` — file-based metadata assets
- `app/manager/page.tsx`, `app/member/page.tsx` — role dashboards (RBAC guards planned)
- `app/instruments/page.tsx` — typed Supabase data example
- `app/users/page.tsx` — user registry and management UI
- `app/users/_components/` — user registry list table and add-user dialog components
- `app/users/_services/users.service.ts` — users services calling Express API
- `app/users/actions.ts` — server actions for admin triggers (e.g. `createUser`, `toggleUserActive`)
- `app/auth/callback/route.ts` — OAuth/invite code exchange
- `app/reset-password/page.tsx` — set password after invite or recovery
- `hooks/use-pagination-navigation.ts` — Next.js client hook to manage paginated query params changes
- `components/pagination.tsx` — UI component rendering page selector and rows-per-page dropdown
- `lib/auth.ts` — `getUser()` via `supabase.auth.getUser()`
- `lib/supabase/server.ts` — SSR Supabase client (`createServerClient` + `@repo/types`)
- `lib/supabase/client.ts` — browser Supabase client
- `lib/supabase/middleware.ts` — session refresh in middleware
- `lib/env.ts` — Zod env validation (loaded from `next.config.js` at build)
- `proxy.ts` — Next.js middleware entry (`updateSession`); replaces traditional `middleware.ts`
- `sample.env` — environment variable template

**packages/ui**

- Shared React components under `src/components/ui/`: Button, Card, Field, Input, Label, Separator
- Utility: `src/lib/utils.ts` (`cn` helper)
- Styles: `src/globals.css` (exported as `@repo/ui/globals.css`)

**packages/db** (`@repo/db`)

- `prisma/schema.prisma` — schema source of truth (introspected from Supabase; e.g. `instruments`, `users`, `projects`, `attributes`, `sprints`, `work_items`, `comments`, `attachments`, `notifications`)
- `prisma/migrations/` — versioned SQL migrations (baseline: `0_init_supabase`, followed by `add_archived_to_sprint_status` migration)
- `prisma.config.ts` — Prisma 7 config (`DIRECT_URL`, migration path, seed command)
- `src/seed.ts` — idempotent seed scripts (Supabase service role)
- `src/env.ts` — Zod validation for db package env vars
- `script_create_migrate.sh` — create migration from schema diff, deploy, regenerate types, seed
- `script_generate_types.sh` — `supabase gen types` into `@repo/types`
- `sample.env` — `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`

**packages/types** (`@repo/types`)

- `src/generated/supabase/database.types.ts` — generated Supabase client types (committed, overwritten on `pnpm db generate`)
- `src/generated/prisma/` — generated Prisma Client (committed; import as `@repo/types/prisma`)
- `src/index.ts` — re-exports `Database`, `Tables`, `TablesInsert`, `TablesUpdate`, `Enums`
- Consumed by `apps/web` and `apps/api` for typed Supabase SDK clients. `apps/api` also imports Prisma Client types from `@repo/types/prisma` and the runtime factory from `@repo/db`. `apps/web` must not import `@repo/db`.

**packages/eslint-config** — shared ESLint configs  
**packages/typescript-config** — shared TypeScript configs

See also: `docs/guides/DATABASE.md` (operational runbook), `docs/guides/DEBUGGING.md` (IDE debug configs), `docs/guides/SEO.md` (search metadata and crawler policy), `docs/features/` (feature indexes), `docs/auth/` (auth and RBAC plans). Index: `docs/README.md`.

## 4. Technology Stack

**Monorepo and tooling**

- Turborepo ^2.9
- pnpm 9.0.0
- TypeScript 5.9.x
- Prettier, ESLint 9, Husky, lint-staged, Commitizen, Commitlint

**Frontend (`apps/web`)**

- Next.js 16.2 (App Router)
- React 19.2
- Tailwind CSS 4.3
- `@supabase/ssr` + `@supabase/supabase-js`
- `@repo/types` for typed Supabase clients
- shadcn/ui components via `@repo/ui`
- Vitest for tests

**Backend (`apps/api`)**

- Express.js 4.22
- `@supabase/supabase-js` (JWT verification in `requireApiAuth`; joined PostgREST reads after mutations)
- `@aws-sdk/client-s3` + presigner (Cloudflare R2 object storage)
- Prisma Client via `@repo/db` for table mutations (pooled `DATABASE_URL`)
- cors, express.json middleware
- Vitest for tests

**Database**

- Supabase (PostgreSQL) for application data and auth
- Prisma 7 for schema management and SQL migrations (`@repo/db`)
- Supabase CLI for client type generation (`@repo/types`)
- Runtime reads: `@supabase/ssr` (web) and `@supabase/supabase-js` (api list/detail)
- Runtime mutations in `apps/api`: Prisma Client (`getPrismaClient`) over pooled `DATABASE_URL`
- Object storage: Cloudflare R2 via `apps/api/src/lib/file-helpers.ts`
- Auth and `deactivate_user_guarded` RPC stay on supabase-js

**Hosting and CI**

- Vercel (web and api as separate projects)
- GitHub Actions (lint, test, deploy on `main`)

## 5. Authentication — Supabase Auth

Identity is handled by Supabase Auth. Authorization (roles, permissions) lives in application database tables — not in Supabase Auth user metadata. See `docs/auth/RBAC_AUTHORIZATION_SKELETON.md`.

### Web app

- `@supabase/ssr` provides browser, server, and middleware clients.
- `proxy.ts` calls `updateSession()` on each request to refresh the session cookie.
- Server-side checks use `supabase.auth.getUser()` (never trust `getSession()` alone).
- `app/auth/actions.ts` Server Actions handle `signInWithPassword`, `signUp`, and `signOut`.
- Typed clients: `createServerClient<Database>()` / `createBrowserClient<Database>()` from `@repo/types`.

**Environment variables (`apps/web/sample.env`):**

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_URL` (server-only)
- `SUPABASE_ANON_KEY` (server-only)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never import in client components)
- `NEXT_PUBLIC_API_URL`

Password recovery: `/forgot-password` and `/reset-password` — see `docs/auth/FORGOT_PASSWORD_AUTH_PLAN.md` (as-built may extend the plan).

### API

- `requireApiAuth` reads `Authorization: Bearer <access_token>`.
- Validates the token with `supabase.auth.getUser(token)` using the anon key.
- Attaches `userId` (`auth.users.id`) to the request for downstream handlers.
- No global auth middleware; protection is per-route via `requireApiAuth`.

### Session and API access

- Web stores session in HTTP-only cookies managed by `@supabase/ssr`.
- API calls from the browser must send the Supabase access token in the `Authorization` header when calling protected endpoints.

## 6. Role-Based Access (planned)

Custom RBAC will be stored in Supabase application tables, not in Supabase Auth metadata.

**Intended roles:**

- `admin` — full control (can access projects mutations, toggle user activation, create invitations)
- `manager` — access to projects & team view/edit
- `member` — access to personal workspace tasks

**Current state:**

- `getUser()` returns the Supabase user or `null`.
- `/users` page loads database roles to enforce UI layout rendering adjustments (e.g. hiding invite modal actions if not admin).
- Page-level role redirects are planned; Server Actions (like `createUser` and `toggleUserActive`) enforce strict admin constraints (`dbUser.role === 'admin'`).

## 7. Database — Supabase and `@repo/db`

Supabase (PostgreSQL) stores application data. Identity uses Supabase Auth. Structural changes are owned by `@repo/db`; compile-time contracts live in `@repo/types`; RSC reads use the Supabase SDK; Express table mutations use Prisma Client.

### Package responsibilities

| Package       | Role                                                                             |
| ------------- | -------------------------------------------------------------------------------- |
| `@repo/db`    | Prisma schema, SQL migrations, seeds, type-generation scripts, `getPrismaClient` |
| `@repo/types` | Generated Supabase `Database` types and generated Prisma Client                  |
| `apps/web`    | supabase-js for reads / Auth / Storage; import `@repo/types` for DTO typing      |
| `apps/api`    | Prisma for mutations; supabase-js for Auth, Storage, RPC, and joined reads       |

`apps/web` must not import `@repo/db`. `apps/api` imports the Prisma factory from `@repo/db` and client types from `@repo/types/prisma`. Do not ship `prisma/migrations` into Vercel functions — generate the client at build (`prisma generate`) and run `migrate deploy` in CI/release.

### Schema and migrations

- **Schema:** `packages/db/prisma/schema.prisma`
- **Migrations:** `packages/db/prisma/migrations/` (forward-only SQL)
- **Baseline:** `0_init_supabase` captures the existing tables. Subsequent migrations add structural alterations (such as `add_archived_to_sprint_status`).
- **Connection:** `DIRECT_URL` (non-pooled, port 5432) for `migrate` and `generate`; configured in `prisma.config.ts`
- **Create flow:** edit `schema.prisma` → `pnpm db create:migrate <name>` → review SQL → commits include migration + regenerated types

`script_create_migrate.sh` diffs `--from-migrations` to `schema.prisma`, runs `migrate deploy`, regenerates types, and runs seed.

### Type generation

- Command: `pnpm db generate` (root shorthand for `@repo/db`)
- Output: `packages/types/src/generated/supabase/database.types.ts` (fully overwritten each run)
- Tool: `supabase gen types typescript --db-url "$DIRECT_URL"`
- Apps use `createClient<Database>()` and `Tables<'table_name'>` from `@repo/types`

### Seeding

- Script: `packages/db/src/seed.ts` (registered in `prisma.config.ts`)
- Command: `pnpm db seed` (idempotent). `pnpm db seed:reset` wipes public rows, Auth, and R2 objects then seeds.
- Auth: `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` from `packages/db/.env`

### Validation and status checks

| Command                  | Purpose                                           | DB connection       |
| ------------------------ | ------------------------------------------------- | ------------------- |
| `pnpm db validate`       | `prisma validate` — schema syntax and consistency | No                  |
| `pnpm db checktypes`     | Zod env check + TypeScript on db package          | No (env mock in CI) |
| `pnpm db migrate:status` | Pending vs applied migrations                     | Yes (`DIRECT_URL`)  |
| `pnpm db migrate:deploy` | Apply pending migrations                          | Yes (`DIRECT_URL`)  |

Env vars for `@repo/db` are validated in `packages/db/src/env.ts` (Zod). CI skips strict env validation when `GITHUB_ACTIONS=true`.

### Environment variables (`packages/db/sample.env`)

- `DIRECT_URL` — direct Postgres URL for migrations and type generation
- `SUPABASE_URL` — Supabase project URL (seeding)
- `SUPABASE_SERVICE_ROLE_KEY` — service role key (seeding only; never exposed to web client)

Pooled `DATABASE_URL` (Supavisor session) is configured on **`apps/api`**, not `@repo/db`.

Application-level Supabase vars remain in `apps/web/sample.env` and `apps/api/sample.env`.

### Single-database constraint

One Supabase project serves both development and production. Migrations must be additive. Default seeds remain idempotent. `pnpm db seed:reset` is the explicit truncate-and-reload path — do not run it against data you need to keep.

## 8. API

**Conventions**

- Base path: `/api`
- JSON request and response bodies
- CORS enabled globally
- Supabase JWT validation on protected routes via `requireApiAuth`

**Implemented Endpoints**

- **Health check**
  - `GET /api/v1/health` — public versioned probe (alias `GET /api/health`). Returns `{ "status": "ok", "runtime": "express", "name": "alice-api", "version": "v1" }` (`apiVersionDetailsSchema`). No database.
  - `GET /api/v2/health` — v2 probe with required `checkedAt` (`apiVersionDetailsV2Schema`). Same shared `HealthRepository`; mapped by `HealthServiceV2`.
  - `GET /` — public root status. Plain text `api server is listening on port {PORT}...` (not the version-details JSON).

- **Users**
  - `POST /api/users` — protected. Invites / creates a user via Supabase.
  - `PUT /api/users/:id` — protected. Updates a user.
  - `PATCH /api/users/:id/toggle-active` — protected. Admin (or self) active/inactive status toggle.
  - User **list reads** are not Express GETs — `/users` uses direct Supabase RSC readers (`users.service.server.ts`).

- **Projects**
  - `POST /api/projects` — protected. Creates a new project (validates request body via `createProjectSchema` Zod validator).
  - `PUT /api/projects/:id` — protected. Updates a project (validates body via `updateProjectSchema`).
  - `PATCH /api/projects/:id/soft-delete` — protected. Soft deletes a project by marking it `archived`.
  - `PATCH /api/projects/:id/restore` — protected. Restores an archived project back to `active`.
  - `DELETE /api/projects/:id` — protected. Hard deletes a project from database.
  - `POST /api/projects/:id/members` / `DELETE /api/projects/:id/members/:userId` — protected. Membership mutations.
  - Project **list/detail/member reads** are not Express GETs — dashboard pages and the work-item form use direct Supabase RSC readers / server actions (`projects.service.server.ts`, `form-read-actions.ts`).

- **Sprints**
  - `POST /api/sprints` — protected. Creates a sprint (validates request body via `createSprintBodySchema`).
  - `PATCH /api/sprints/:id` — protected. Updates sprint details (validates request body via `updateSprintBodySchema`).
  - `PATCH /api/sprints/:id/status` — protected. Updates sprint status (validates body via `updateSprintStatusSchema`).
  - `GET /api/sprints/:id/burndown` — protected. Returns burndown series for a sprint (web dashboard prefers the RSC reader in `sprint-burndown.server.ts`).
  - `POST /api/sprints/:id/estimates` (and `/api/v1/sprints/:id/estimates`) — protected, Manager or Admin required, project member. Generates read-only sprint planning effort estimates (suggested hours, min/max uncertainty ranges, confidence, and rationales) combining historical work logs, deterministic median calculations, and LLM evaluation (Gemini/SpaceXAI). Strictly read-only; no database updates. Batches up to 20 items with max concurrency of 3, isolated 10s timeouts, and full cancellation propagation. See [AI_SPRINT_ESTIMATION.md](../features/sprints/AI_SPRINT_ESTIMATION.md).
  - Sprint **list/detail reads** are not Express GETs — dashboard pages use direct Supabase RSC readers (`sprints.service.server.ts`).

- **Attributes**
  - `GET /api/attributes` — protected. Returns all custom attributes schemas configured in the database.

- **Notifications**
  - Exposes routers in `/api/notifications/`.

- **Attachments**
  - Exposes upload utility in `/api/attachments/` (private bucket; signed URL in response).
  - Shared R2 helpers live in `src/lib/file-helpers.ts` (also used by profile picture upload).

**Route mounting (`src/index.ts` / `src/config/routing.ts`)**

- Routing is centralized inside [routing.ts](file:///c:/Users/Aux-219/Documents/Jira_Repo_Recent/alice/apps/api/src/config/routing.ts) and mounted under Express app in `index.ts`.

## 9. Frontend

**Routes**

- `/` — home page ("Alice"): marketing landing when signed out; greeting + Dashboard CTA when signed in
- `/about`, `/contact` — public marketing pages
- `/login` — email/password sign-in (Server Action)
- `/signup` — registration (Server Action)
- `/dashboard` — authenticated dashboard hub
- `/projects` — project registry listing and project mutations (auth required, replaces `/admin`)
- `/sprints` — sprints workspace and planner (auth required)
- `/attributes` — attribute settings configuration listing (auth required)
- `/manager`, `/member` — role dashboards (auth required)
- `/instruments` — example typed Supabase query page
- `/users` — user registry (auth required; admin-only RBAC for mutations — see `docs/features/users/USER_MANAGEMENT.md`)
- `/files` — file upload utility (authenticated)
- `/reset-password` — set password after invite or recovery link

### 9.1 SEO and crawler policy

Public pages are discoverable via `sitemap.ts` and default root metadata. Authenticated, role-restricted, and internal routes are excluded from indexing using a two-layer policy:

1. **`robots.ts`** — `allow: '/'`; `disallow` for `/dashboard`, `/projects`, `/manager`, `/member`, `/instruments`, `/files`, `/forgot-password`, `/reset-password`, and query-string URLs (`/*?*`).
2. **Route metadata** — forbidden segments export `robots: { index: false, follow: false }` in their `layout.tsx` (or parent layouts).

**Central config:** `apps/web/app/shared/values.ts` (`baseUrl`, `appTitle`, `appTitleTemplate`, `appDescription`).

**Metadata routes:**

- `GET /robots.txt` — from `app/robots.ts`
- `GET /sitemap.xml` — from `app/sitemap.ts` (currently `/`, `/about`, `/contact`, `/login`, `/signup`)

**File-based assets:** `favicon.ico`, `icon.svg`, `apple-icon.png`, `opengraph-image.png` under `app/`.

### 9.2 Shared UI & Pagination

Components are imported from `@repo/ui`.

Cross-cutting pagination support is built via:

- Client-side pagination hooks `usePaginationNavigation` to push paginated state changes to Next.js routing parameters.
- Reusable `Pagination` component under `@/components/pagination` rendering navigation buttons, counts, and rows selector.

## 10. Deployment

**Vercel projects**

- Web frontend: `apps/web`
- API backend: `apps/api` (Node.js Serverless, configured in `vercel.json`)

**Planned long-lived apps (not deployed yet)**

- `apps/worker` / `apps/streamer` / later `apps/reader` (BullMQ + Redis on the worker host; api enqueues over authenticated HTTP; separate processes; self-host worker first) — see [WORKER_STREAMER_AND_READER.md](./WORKER_STREAMER_AND_READER.md)

**Serverless constraints**

- No WebSockets
- No in-memory storage that must persist between requests
- All durable state must live in Supabase

**CI/CD (`.github/workflows/deploy.yml`)**

On push and pull request to `main` and `dev`:

- `pnpm checktypes`
- `pnpm turbo lint`
- `pnpm turbo test`
- `pnpm db validate` (Prisma schema — no database secret required)

On push to `main` only (after validation passes):

- `validate_database` job — `pnpm db migrate:status` (requires `DIRECT_URL` secret)
- Deploy `apps/api` to Vercel
- Deploy `apps/web` to Vercel
- Deploy `apps/worker` to OCI (rsync + systemd via `.github/actions/deploy-worker`)

SonarCloud quality gate runs on `dev` branch after validation.

**Required GitHub secrets**

Infra (unprefixed — CI / deploy plumbing only):

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID_API`
- `VERCEL_PROJECT_ID_WEB`
- `DIRECT_URL` (migration status check on `main` deploy)
- `SONAR_TOKEN` (SonarCloud on pull requests)
- `SSH_HOST_WORKER` / `SSH_USER_WORKER` / `SSH_KEY_WORKER` (OCI worker rsync)

App runtime (prefixed — source of truth for Vercel project env):

- `API_*` — one secret per key in `apps/api/sample.env` (e.g. `API_DATABASE_URL` → Vercel `DATABASE_URL`)
- `WEB_*` — one secret per production key in `apps/web/sample.env` (skips `CYPRESS_*`)

On each `main` deploy, Actions strips the prefix and upserts into the matching Vercel project before `vercel pull`. Bootstrap from **production** env files (not local `.env` / `.env.local` — those use localhost URLs):

```bash
cp apps/api/sample.env apps/api/.env.production   # then fill real prod values
cp apps/web/sample.env apps/web/.env.production
./scripts/gh-secrets-push.sh --app api
./scripts/gh-secrets-push.sh --app web
```

`.env.production` is gitignored. Requires GitHub CLI (`gh`) in the devcontainer (`github-cli` feature) and `gh auth login` with secrets write access. See `scripts/gh-secrets-push.sh` and `scripts/vercel-env-sync.sh`.

## 11. Development Workflow

**Prerequisites**

- Node.js ≥ 18
- pnpm 9.x
- Supabase project (URL, anon key, service role key for server tasks)
- Optional: Dev Container (`.devcontainer/devcontainer.json`)

**Commands (run from repository root)**

```bash
pnpm install              # install dependencies
pnpm dev                  # start web and api concurrently
pnpm api dev              # api only
pnpm web dev              # web only
pnpm turbo lint           # lint all packages
pnpm turbo test           # run all tests
pnpm turbo checktypes
pnpm turbo build
pnpm ui:add <component>   # add shadcn component to @repo/ui
pnpm db validate          # validate Prisma schema (no DB)
pnpm db migrate:deploy    # apply pending migrations
pnpm db migrate:status    # check migration sync with database
pnpm db generate          # regenerate Supabase types into @repo/types
pnpm db seed              # run idempotent seeds
pnpm db seed:reset        # wipe public + Auth + storage, then seed
pnpm db create:migrate <name>  # create + deploy migration, generate types, seed
pnpm commit               # conventional commit (interactive)
```

## 12. Testing

- Vitest is configured in `apps/web`, `apps/api`, and `packages/ui`.
- CI runs `pnpm turbo test` on every push and pull request to `main`.
- The Turborepo `test` task depends on `build`.

## 13. Current Implementation Status

**Implemented**

- Turborepo monorepo with pnpm workspaces
- Supabase Auth on web (login, signup, sign-out, session middleware)
- Supabase JWT verification on API (`requireApiAuth`)
- Dashboard shell and widgets scaffolding
- Express API with modular routes, database queries, and Zod validators
- Next.js frontend with home page and role dashboards
- Shared UI package (`@repo/ui`)
- Database engineering packages (`@repo/db`, `@repo/types`)
- Prisma schema, migrations (including sprint archive status migrations)
- Supabase client type generation and typed SDK usage in web (`@repo/types`)
- User management with Supabase invite emails and `public.users` registry (`docs/features/users/`)
- Projects CRUD API & frontend UI registry `/projects` supporting soft-delete/restoration/pagination
- Sprints workspace planner API & frontend UI registry `/sprints` supporting state changes and pagination
- Custom configuration Attributes retrieval API & UI table `/attributes`
- Global paginated routing UI components and navigation hooks
- Idempotent database seeding (`pnpm db seed`)
- Prisma schema validation in CI (`pnpm db validate`)
- Migration status gate on `main` deploy (`pnpm db migrate:status`)
- Dev Container configuration
- ESLint, Prettier, Husky, Commitlint, Commitizen
- GitHub Actions CI and Vercel deployment
- SEO metadata (root layout, file-based icons/OG image, `robots.ts`, `sitemap.ts`)
- Crawler exclusion for protected routes (`robots.ts` disallow + layout `noindex` on `/dashboard`, `/projects`, `/manager`, `/member`, `/instruments`, `/files`, `/forgot-password`, `/reset-password`)

**Not yet implemented**

- Work item (issue) CRUD (backlog, creating work items, boards, assigning items, updating status, comments, attachments)
- Zod request validation on all other API routes
- Full custom RBAC in database tables — page-level guards (see `docs/auth/RBAC_AUTHORIZATION_SKELETON.md`)
