# Work items

Create, track, and discuss tasks, stories, bugs, and epics across projects.

**Audience:** All users

---

## In this topic

| Page                                                     | What you'll learn                     |
| -------------------------------------------------------- | ------------------------------------- |
| [Create a work item](./create-work-item.md)              | Add new items                         |
| [Edit a work item](./edit-work-item.md)                  | Update title, description, and fields |
| [Assign and status](./assign-and-status.md)              | Ownership and workflow                |
| [Labels and priority](./labels-and-priority.md)          | Tags and urgency                      |
| [Comments and activity](./comments-and-activity.md)      | Discussion and history                |
| [Upload worklogs from Excel](./work-log-excel-upload.md) | Preview and import time entries       |
| [Attachments](./attachments.md)                          | Files on an item                      |

---

## Open the registry

1. In the sidebar under **Platform**, select **Work Items**.

You'll see the work-item list at `/projects/{KEY}/work-items` (or
`/projects/all/work-items` for **All Projects**), with sprint and table filters
in query parameters (e.g. `?sprint={slug}`). **My Work**
(`/projects/{KEY}/member` or `/projects/all/member`) shows the same table
filtered to items assigned to you. Legacy `/work-items`, `/member`, and
`/work-items/projects/{KEY}` links remain supported.

---

## List toolbar

Left side (filters and columns):

| Control               | Purpose                                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search (**Ctrl/⌘+K**) | Filter by text                                                                                                                                                                                                                              |
| Filters (**Shift+F**) | Filter icon → project, sprint, type, assignee, and more. Sprint options are grouped by project (expanded); search hides non-matches. On Project / Sprint, **Set as default** saves workspace defaults on Okay.                              |
| Columns               | Columns icon → show or hide table columns                                                                                                                                                                                                   |
| Applied filters       | Badges inline with toolbar controls (dismiss one or clear all). Overflowing chips scroll horizontally; scrollbar is hidden. Rapid chip dismissals are batched into one update after a short pause — use the filter dialog for bulk changes. |

In the table, **Status** is the legacy board category; **State** (on by
default, next to Status) shows the project workflow state name when the
project has a workflow, or the same label as Status on legacy projects. Use
**Columns** to hide either. **Project** cells are badges that open project
details in a new tab. **Sprint** cells are the same style of badge; for
managers and admins they link to the sprint summary report in a new tab.
Members see the sprint name as a plain badge (sprint reports require manager
access).

Right side (views and actions):

| Control                   | Purpose                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Flat** / **Hierarchy**  | Flat list vs parent/child tree (icon segment switcher)                                                |
| **Active** / **Archived** | Same icon segment style as Flat/Hierarchy (managers/admins on `/work-items`; members use **My Work**) |
| **Add Work-Item**         | Open the create form                                                                                  |

In hierarchy mode (Work Items, My Work, and a project’s **Work items** tab),
the registry pages a **forest** of up to **100** rows (parents and children
count together). Children for that page are loaded with the parents, so
expanding a row is instant. If a large parent is split across pages, the next
page shows that parent again with the remaining children so you can still
expand locally.

### Hierarchy + search

When **Hierarchy** is on and you search:

1. **Search results** (above the table) shows a **tree** of matches plus their
   parents. Click any row to open that work item’s detail page (same as a normal
   link — no extra list reload).
2. The **table** below stays a **flat** list of matches, using your normal page
   size (5 / 10 / 20 / …).

Select a row in the table to open the item detail page as well.

---

## Types and hierarchy

| Type      | Typical use                                   |
| --------- | --------------------------------------------- |
| **Epic**  | Large initiative                              |
| **Story** | User-facing slice under an epic               |
| **Task**  | Concrete work under a story                   |
| **Issue** | Bug or small fix (leaf — no Subtasks section) |

Epics contain stories; stories contain tasks; tasks contain issues. Use
**Create subtask** or **Link Subtask** on the detail page to build the tree.

---

## Related

- [Kanban board](../board-and-planning/kanban-board.md)
- [Backlog](../board-and-planning/backlog.md)
