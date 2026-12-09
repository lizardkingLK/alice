# Workspace user limit

Deployment seat cap for a future subscription model. It is **not** a per-project member quota and there is no in-app override.

## Config

API environment only (`apps/api/sample.env`):

| Variable             | Default | Meaning                                                              |
| -------------------- | ------- | -------------------------------------------------------------------- |
| `USER_LIMIT_ENABLED` | `false` | When `false`, invites are unlimited and the Members tab stays quiet. |
| `USER_LIMIT`         | `10`    | Active-user ceiling used when the toggle is `true`.                  |

Ops raises the ceiling by changing `USER_LIMIT` and redeploying. Empty GitHub secrets are skipped by Vercel env sync, so an unset value keeps the schema default.

## What counts as a seat

A row in `public.users` with `active = true` and `status = active`. Pending invites count. Deactivated users (`active = false`) and archived or deleted records do not.

## Enforcement

When the toggle is on and `used >= limit`:

- `POST /api/users` (admin invite) returns **409**
- Reactivating an inactive user (`PATCH /api/users/:id/toggle-active` with `active: true`) returns **409**

Adding someone who already has an account to a project does not consume a seat.

`GET /api/users/user-limit` returns `{ enabled, limit, used }` for signed-in callers. When the toggle is off, `used` is `0` and the count query is skipped.

## UI

On **Project members**, a short notice appears when the toggle is on and two or fewer seats remain, including at the cap. Other project tabs do not fetch the status.

Self-service sign-up that inserts `public.users` from the web (`ensurePublicUser`) does not pass through this API check yet.
