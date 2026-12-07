# Project members

Control who can open a project's workspace and work on its items.

**Audience:** Managers and admins (project owners and admins)

---

## Why membership matters

Alice doesn't use a separate "private project" toggle. **Project membership**
decides who can:

- Open the project workspace (`/projects/[id]`)
- See the project in the **Projects** registry (for managers)
- Use project-scoped data in board, backlog, and forms

**Admins**, **owners**, and listed **members** can access projects they own or
belong to (membership-scoped). Everyone else is denied.

---

## Open the Members tab

1. Go to **Projects** and open a project.
2. Select the **Members** tab.

You'll see a registry-style list (search + table) of **Project members**.
Managers and admins also get **Add Member**.

---

## Add a member

1. On **Members**, select **Add Member**.
2. Search for a user by name or email.
3. Select them and choose **Add to Project**.

You can add someone who already has an Alice account, including people who
were invited and have not finished signup. They appear in the list with
**Invited** until signup is done, and they can open the project after that.

You can also invite an email that is not a user yet. Enter it under **Or
invite by email**. They show in the same members list as **Invited**. When
they finish registration, Alice turns that invitation into a real membership.
This does not create the account by itself — they still need an
[invite](../users-and-access/invite-users.md) or an allowed sign-up path.

After a signed-up member is added, the project appears in their project list
(if they're a manager) and they can work on that project's items.

Adding a member does not create an Alice account. The workspace can have a
**user limit**. When only a couple of seats are left, Members shows how many
users are in use (for example, **8 of 10 users used**). At the limit, inviting
a new person is blocked until that limit is raised. People who already have
accounts can still be added to the project.

---

## Remove a member

1. On **Members**, find the person in the members list (use search if needed).
2. Select the remove action (trash icon).
3. Confirm in the dialog — they lose project access until added again.

You **cannot** remove the **project owner** or the **project creator** (the
admin who created this project) from the list. Change the owner in project
settings first if ownership should move. Creator membership is locked by the
system.

When someone is added, Alice emails them a branded notice (Alice mark + project
logo when set) with a link using the shareable key (`/projects/{KEY}`), not the
internal UUID. The From display name comes from the API
`TRANSACTIONAL_EMAIL_FROM` setting (use `Alice <you@yourdomain.com>`). The Alice
mark loads from the public web `/icon` route (not behind login).

---

## Who can add or remove members

**Managers** and **admins** see allocate/remove controls. Plain **members** on
a project can view the member list but can't change it.

---

## Related

- [Browse projects](./browse-projects.md)
- [Invite users](../users-and-access/invite-users.md)
- [User directory](../users-and-access/user-directory.md)
