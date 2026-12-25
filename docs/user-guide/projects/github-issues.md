# GitHub Issues

Browse GitHub issues synced from a project-bound repository. Issues are separate
from work items (including **Bug** types).

**Audience:** Everyone with project access (sync: managers and admins)

---

## Open Issues

1. Select **Issues** in the sidebar, or open `/projects/{KEY}/issues` for a
   specific project.
2. Use the project switcher (or the project-rooted URL) so the list scopes to
   the repo you care about.

---

## List and filters

The table shows issue number, open/closed state, title, labels, assignees,
updated time, sync status, and a link to GitHub.

- Filter by **All** / **Open** / **Closed**.
- Search by title.
- Select a row to open the detail dialog (Markdown body and metadata).
- While the Issues page is open, new GitHub issue creates, edits, closes, and
  deletes appear automatically after Alice stores the webhook update. You do
  not need to reload the page.

---

## Empty states

- If the selected project has **no GitHub App connection or repository**,
  Issues shows a prompt with a link to **Project → Integrations**.
- If GitHub is bound but nothing has synced yet, the list stays empty until a
  sync runs or webhooks deliver events. After the first sync, later GitHub
  changes show up on the open Issues page without a manual refresh.

---

## Sync from GitHub

Managers and admins can select **Sync from GitHub** to fetch issues from the
bound repo (pull requests returned by GitHub's issues API are skipped).

---

## Create and edit from Alice

Managers and admins can:

- Select **New Issue** to create an issue on the bound GitHub repo (title
  required; optional Markdown body and comma-separated labels).
- Search and select **Assignees** from GitHub users who can be assigned on the
  bound repository. Each option shows the GitHub avatar and username.
- Open an issue and use **Edit** to change title, body, labels, and assignees.
- If GitHub rejects a write, Alice shows a short error. Invalid assignees
  (for example a placeholder like `Not assigned`) are called out so you can
  pick real GitHub users instead.
- Use **Close** / **Reopen** to change state.

Writes use the GitHub App installation token, so GitHub shows the App bot as
the author (for example `alice[bot]`). Alice stores the returned GitHub
`updated_at` so the echoed webhook does not loop.

---

## Related

- [Project integrations](./project-integrations.md) — bind the GitHub App and
  repository
- [Work items](../work-items/README.md) — Alice-native work (including Bug)
