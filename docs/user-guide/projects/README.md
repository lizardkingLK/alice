# Projects

Create and manage projects, and control who can see each project's workspace.

**Audience:** Managers and admins

---

## Who can open Projects

The **Projects** area in the sidebar is available to **managers** and **admins**
only. Members work on the board and work items for projects they're assigned to,
but they don't open the project registry.

---

## In this topic

| Page                                                              | What you'll learn                                        |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| [Browse projects](./browse-projects.md)                           | Find projects you can access                             |
| [Create a project](./create-project.md)                           | Add a new project (admins)                               |
| [Project types](./project-settings.md)                            | Allowed work-item types per project                      |
| [Project members](./project-members.md)                           | Add or remove people on a project                        |
| [Project integrations](./project-integrations.md)                 | GitHub and Jira connections                              |
| [GitHub Issues](./github-issues.md)                               | Synced GitHub issues list, live updates, and manual sync |
| [Dynamic fields & sidebar](./dynamic-fields.md)                   | Configure custom fields and navigate workspaces          |
| [Dynamic fields testing](./dynamic-fields-testing.md)             | End-to-end user testing instructions on the system       |
| [Work-item types & hierarchy](./work-item-types-and-hierarchy.md) | Configure project types and Jira hierarchy mapping       |
| [Work-item types testing](./work-item-types-testing.md)           | Step-by-step testing for types and Jira mapping          |

---

## Two layers of access

1. **Platform role** — You need **manager** or **admin** to open `/projects`.
2. **Project membership** — You only see projects you **own** or are a
   **member** of (same rule for admins and managers).

If you open a project you're not a member of, you'll see a no-access message
with a link back to the list.

---

## Getting access to a project

| Situation                      | What happens                                                         |
| ------------------------------ | -------------------------------------------------------------------- |
| An **admin creates** a project | They are added as a **member**; the chosen manager becomes **owner** |
| Someone **adds you** as member | The project appears in your list                                     |
| You are the **owner**          | The project appears in your list                                     |

Ask a project owner or admin to add you under **Members** if you need access.
