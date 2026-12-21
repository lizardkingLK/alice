# Navigation

Find your way around Alice — sidebar, dashboard, shortcuts, and saved views.

**Audience:** All users

---

## In this topic

| Page                                            | What you'll learn                  |
| ----------------------------------------------- | ---------------------------------- |
| [Dashboard overview](./dashboard-overview.md)   | Overview widgets and layout        |
| [Notes](./notes.md)                             | Personal rich-text drafts          |
| [Charts](./charts.md)                           | Custom chart boards and widgets    |
| [Keyboard shortcuts](./keyboard-shortcuts.md)   | Speed up common actions            |
| [Favorites and views](./favorites-and-views.md) | Star pages and save filtered views |

---

## Sidebar groups

After sign-in, the left sidebar organizes the app:

| Group         | Examples                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Favorites** | Pages you starred (appears at the top when you have at least one)                                                    |
| **Platform**  | Overview, Backlog, Board, Work Items, Issues, My Work, Alice, Notes, Views, Charts; **Projects**; **Users** (admins) |
| **Account**   | Profile, Settings                                                                                                    |
| **Help**      | Help, Docs, Roadmap                                                                                                  |

Select any item to open that area. Collapse or expand the sidebar with the
trigger at the top or **Ctrl/⌘+B**. When the sidebar is collapsed to icons,
hover an icon to see its name; scroll if the list is long. Alice remembers your
preference (cookie) and applies it on load for every dashboard page — Docs,
Settings, and Profile no longer force the sidebar closed.

Workspace views (Board, Backlog, Work Items, Issues, My Work, and Sprints) use
project-rooted URLs: `/projects/{KEY}/{area}` for a selected project, or
`/projects/all/{area}` for **All Projects** (shown as `Projects > * > {Area}`
in the breadcrumb, where clicking `*` opens `/projects`). Filters such as
`?sprint=` stay in query parameters. Project Details tabs live under
`/projects/{KEY}/details/{tab}`. Legacy `/board`, `/backlog`, `/work-items`,
`/issues`, `/member`, `/sprints`, and `?tab=` links remain supported.

---

## Header tools

The top bar on dashboard pages includes:

- **Breadcrumb** — where you are in the app
- **Star** — add/remove the current page as a favorite
- **Layers** — save the current page and filters as a view
- **Bell** — notification inbox
- **Alice** — open the AI chat assistant
- **Account menu** — profile and sign out

---

## Related

- [Work items](../work-items/README.md)
- [Board & planning](../board-and-planning/README.md)
