---
name: backup-env-files
description: >-
  Explicit-only local dotenv backup. Invoke with /backup-env-files. Runs
  scripts/backup-env-files.sh to copy *.env* files (including sample.env) into
  ./misc/env/<DDmonYYYY-HHMMSS>/ (local system time) while pruning
  node_modules, dist, .next, and misc.
disable-model-invocation: true
---

# Backup env files

Copy local dotenv files into a **versioned** directory under the gitignored
`misc/` tree:

`./misc/env/<DDmonYYYY-HHMMSS>/{apps,packages}/…`

Example: `./misc/env/02Dec2026-134100/apps/api/.env`

Stamp uses **simple local datetime** (`date +%d%b%Y-%H%M%S`), not ISO-8601.
Devcontainers are often UTC — pass `TZ` / `ENV_VARS_TZ` for the user’s zone.

## Team exchange (required)

Sharing env packs is **mutual**. Correct flow:

1. **Sender** runs `/backup-env-files`, zips that stamp, sends out-of-band.
2. **Receiver** runs `/backup-env-files` **first** (mandatory) so their current
   dotenv set is stamped under `misc/env/` before anything is overwritten.
3. Receiver extracts the sender’s pack onto the monorepo root (paths like
   `apps/…`, `packages/…`).
4. If something breaks, restore from the receiver’s own pre-exchange stamp.

Never tell someone to drop in a shared pack without backing up their tree
first. Do not skip the receiver backup.

## Invocation

Run only when the user invokes `/backup-env-files` (or asks to backup env /
dotenv files into `misc/env/`).

Do **not** run automatically at the end of unrelated tasks.

## Workflow

1. From the **monorepo root**, execute (prefer user’s timezone when known):

   ```bash
   chmod +x ./scripts/backup-env-files.sh
   TZ=Asia/Colombo ./scripts/backup-env-files.sh
   ```

   If the user has not named a zone, run without `TZ` (system local) and
   report the timezone line from the script output.

2. Optional overrides:

   ```bash
   STAMP=02Dec2026-134100 ./scripts/backup-env-files.sh
   ENV_VARS_TZ=Asia/Colombo ./scripts/backup-env-files.sh
   ```

3. Report to the user: the stamped backup path, file count, and timezone from
   the script. Remind that `misc/` is gitignored and must not be committed.

## Constraints

- Do not commit, push, or paste secret values from the backup into chat.
- Do not delete or overwrite source `.env` files — this skill only copies.
- Default output root is **`./misc/env/<DDmonYYYY-HHMMSS>/`**.
