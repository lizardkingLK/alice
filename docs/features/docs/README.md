# In-app Docs and Help

Status: **Living**

Alice exposes two documentation surfaces:

| Surface  | Route   | Environments                     | Content                                                                                                                                                                           |
| -------- | ------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Help** | `/help` | Dev and production               | Published pages from [`docs-publish.json`](../../docs-publish.json) (sources under `docs/user-guide/`). Role-gated via `minimumRole`. Labeled **Help** only — never “User-Guide”. |
| **Docs** | `/docs` | **Development / localhost only** | Full repo `docs/` tree for engineers. **404 for every role in production**; omitted from the prod sidebar.                                                                        |

Related:

- Source markdown: repo-root [`docs/`](../../README.md)
- Publish manifest: [`docs/docs-publish.json`](../../docs-publish.json)
- Sync script: `apps/web/scripts/docs-sync.mjs`
- Shared helpers: `apps/web/lib/docs/docs-shared.ts`
- Help routes: `apps/web/app/help/`
- Docs routes: `apps/web/app/docs/`
- Dashboard sticky chrome: `DashboardShell` `stickyHeader` prop

---

## Goals

- Keep a single source of truth at repo-root `docs/` (not duplicated under `src/`).
- **Help** is minimal product guidance for PM / agile / kanban users (Jira-like).
- **Docs** is engineering-only and never reachable in production.
- Help pages remain **role-based** (`minimumRole` on the publish manifest).
- Searchable (Ctrl/Cmd+K) with sidebar + previous/next paging.
- Render GFM markdown and Mermaid fenced blocks in-app.

## Non-goals

- Public (unauthenticated) docs hosting or SEO indexing (`robots: noindex`)
- Editing docs from the UI
- In-app Roadmap page (removed; engineering roadmap stays in `docs/product/ROADMAP.md` under Docs locally)

---

## Architecture

```mermaid
flowchart LR
  RepoDocs["docs/ + docs-publish.json"]
  Sync["pnpm docs:sync"]
  Content["apps/web/content/docs + docs-index.json"]
  HelpRoutes["/help role filter"]
  DocsRoutes["/docs dev-only gate"]

  RepoDocs --> Sync
  Sync --> Content
  Content --> HelpRoutes
  Content --> DocsRoutes
```

### Sync behavior

| Build                              | Copied into `content/docs`                   |
| ---------------------------------- | -------------------------------------------- |
| Development                        | Full `docs/` tree                            |
| Production (`NODE_ENV=production`) | **Only** paths listed in `docs-publish.json` |

Manifest paths **must** live under `user-guide/`. Tech specs under `features/` cannot be published.

### Visibility

| Environment | Sidebar     | `/help`                       | `/docs`             |
| ----------- | ----------- | ----------------------------- | ------------------- |
| Local dev   | Help + Docs | Published Help, role-filtered | Full tree           |
| Production  | Help only   | Published Help, role-filtered | **404** (all roles) |

- `isDocsDevMode()` → `NODE_ENV !== 'production'`
- Help loaders: `includeDevDocs: false` + `filterDocsForViewer` role gate
- Docs loaders: empty / `notFound()` when not in docs-dev mode

### Role-based Help visibility

| `minimumRole`      | Visible to             |
| ------------------ | ---------------------- |
| `member` (default) | member, manager, admin |
| `manager`          | manager, admin         |
| `admin`            | admin only             |

Over-role Help URLs return **404**. Routes use `dynamic = 'force-dynamic'`.

To add a Help page:

1. Author markdown under `docs/user-guide/…` (short, non-technical).
2. Append the path to a topic in `docs/docs-publish.json`.
3. Run `pnpm --filter web docs:sync` (or restart `pnpm dev`).

---

## Key routes & code

| Area         | Path                                                        |
| ------------ | ----------------------------------------------------------- |
| Help home    | `/help` → `apps/web/app/help/page.tsx`                      |
| Help page    | `/help/[...slug]`                                           |
| Docs home    | `/docs` → `apps/web/app/docs/page.tsx` (dev only)           |
| Docs page    | `/docs/[...slug]` (dev only)                                |
| Sync + index | `apps/web/scripts/docs-sync.mjs`, `lib/docs/docs-shared.ts` |
| Publish      | `docs/docs-publish.json`, `lib/docs/docs-publish.ts`        |
| Visibility   | `lib/docs/docs-visibility.server.ts`                        |

---

## Tests

- Unit: `apps/web/tests/docs/` (shared helpers, publish manifest, search dialog, role filter).
