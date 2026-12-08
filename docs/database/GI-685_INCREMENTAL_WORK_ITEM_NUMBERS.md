# GI-685 database foundation

## Scope

GI-685 adds a database-managed integer sequence per project:

- `projects.last_work_item_number INTEGER NOT NULL DEFAULT 0`
- `work_items.work_item_number INTEGER NOT NULL DEFAULT 0`
- `CHECK (projects.last_work_item_number >= 0)`
- `CHECK (work_items.work_item_number > 0)`
- `UNIQUE (work_items.project_id, work_items.work_item_number)`

UUID keys, slugs, Jira metadata, relationships, and routing are unchanged. The
formatted key is not persisted in this phase.

## Allocator

`public.allocate_work_item_number()` is the single allocator. The private,
`SECURITY INVOKER` trigger function runs before insert and before updates of
`project_id` or `work_item_number`.

- Insert: ignores a supplied/default number and atomically increments the target
  project counter.
- Same-project update: preserves the number and rejects a direct number change.
- Project change: allocates from the destination without changing the source
  counter.
- Failure: the counter update rolls back with the work-item statement or outer
  transaction.

The function has an empty `search_path`, qualifies every object, and revokes
execution from PUBLIC plus the repository's `anon`, `authenticated`, and
`service_role` API roles when present. Trigger execution does not require the
row writer to retain function `EXECUTE`, so it is not exposed as an RPC.
Supported Prisma (`postgres`) and seed (`service_role`) writers already have
permission to update projects, so `SECURITY DEFINER` is unnecessary.

PostgreSQL evaluates all row-level `BEFORE` triggers before the existing
rollup `AFTER` triggers. Trigger names determine order between triggers with the
same event and timing. `work_items_allocate_number_biu` and the existing
`work_items_sync_placement_biu` modify independent columns.

## Existing application compatibility

Prisma 7.9.1 sees `work_item_number Int @default(0)`, making it optional in
create inputs. SQL has the same real `DEFAULT 0`; zero is only a placeholder
that the `BEFORE INSERT` trigger replaces before constraints are checked.

The trigger covers current writers:

- Prisma `work_items.create` in the API repository.
- REST, chat, chat batch, and concurrent Jira imports routed through that
  repository.
- Direct Supabase seed inserts.
- Direct test inserts and old application versions that omit the new column.

No current production writer uses `work_items.createMany`, Prisma upsert,
`INSERT ... ON CONFLICT`, or `skipDuplicates`. If introduced later, a trigger
allocation can be consumed by an attempted row that loses an `ON CONFLICT` race;
gaps are allowed, but the behavior must be documented.

Archive, restore, title, type, and status updates do not allocate. Project
changes allocate a destination number at the database layer, but hierarchy,
sprint, board, assignment, slug, and integration movement semantics remain for
a later application phase.

## Permissions and exposure

Existing RLS enables SELECT-only policies for authenticated users on projects
and work items. Although blanket table DML grants exist, the lack of write
policies prevents authenticated PostgREST mutations. `service_role` and the
Prisma database role remain privileged supported writers.

Normal project API update builders do not include `last_work_item_number`.
Same-project work-item number changes are additionally rejected by the trigger.
Privileged operational SQL can still damage counters and remains trusted.

The counter is a physical project column, so a direct permitted PostgREST
`select('*')` can read it. Current project readers use explicit selectors and do
not request it. A later DTO/read phase must continue using explicit selectors;
column-level read revocation was not added because it would require replacing
existing table-level SELECT grants and could break generic readers.

## Timestamp, audit, and Realtime effects

`updated_at` has no database update trigger; Prisma's `@updatedAt` is a client
behavior. The allocator's qualified SQL updates only
`last_work_item_number`, so it does not change the project optimistic-lock
timestamp, create activities, or create notifications.

Because `projects` is in `supabase_realtime`, the counter update can still emit
a project UPDATE event. Existing soft invalidation compares workflow content
and does not treat the unchanged workflow as stale. Suppressing that logical
replication event would require a different counter table or publication
redesign and is outside this phase.

The backfill changes only `work_item_number`. Existing placement `BEFORE`
triggers are column-filtered and do not run. General rollup `AFTER UPDATE`
triggers do run, but their existing unchanged-grain guards return without
changing aggregates. Historical work-item timestamps are not updated.

## Migration and lock order

Migration: `packages/db/prisma/migrations/add_incremental_work_item_numbers/migration.sql`.

The migration is one explicit transaction and takes locks in this order:

1. `projects` — `SHARE ROW EXCLUSIVE`.
2. `work_items` — `ACCESS EXCLUSIVE`.

It uses a five-second `lock_timeout`, so inability to obtain the write fence
rolls the migration back instead of waiting indefinitely. `statement_timeout`
is disabled because deterministic backfill duration depends on table size.

Required production sequence:

1. Approve a maintenance/write-fence window after rehearsal and row-count
   assessment.
2. Stop new work-item writes, moves, and project writes.
3. Drain in-flight transactions.
4. Apply the migration with `pnpm db migrate:deploy` using the approved direct
   production URL.
5. Run the post-migration audits below.
6. Deploy compatible API/web versions.
7. Remove the write fence and smoke-test create/update/move paths.

The repository CI only checks `migrate:status`; it does not apply migrations.
Database application is therefore a separately approved operator action.

An application rollback is compatible because old versions omit the new fields
and the trigger allocates them. Do not drop the trigger or columns after numbers
have been exposed. Migration failure before commit rolls back the schema,
backfill, constraints, function, trigger, and counters together.

### Deadlock note for the movement phase

Current work-item updates lock the work-item row before the allocation trigger
updates the destination project. Project deletion or future movement code may
lock in the opposite order. The movement redesign should explicitly lock source
and destination projects in sorted UUID order before locking work-item rows.
This phase does not change application movement behavior.

## Read-only preflight

```sql
SELECT count(*) AS project_count FROM public.projects;
SELECT count(*) AS work_item_count FROM public.work_items;

SELECT project_id, count(*) AS work_item_count
FROM public.work_items
GROUP BY project_id
ORDER BY work_item_count DESC
LIMIT 25;

SELECT count(*) AS equal_created_at_groups
FROM (
  SELECT project_id, created_at
  FROM public.work_items
  GROUP BY project_id, created_at
  HAVING count(*) > 1
) AS ties;

SELECT pid, usename, state, wait_event_type, wait_event, query_start
FROM pg_catalog.pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_backend_pid()
  AND state <> 'idle';
```

## Read-only post-migration audit

```sql
SELECT id, project_id, work_item_number
FROM public.work_items
WHERE work_item_number IS NULL OR work_item_number <= 0;

SELECT project_id, work_item_number, count(*)
FROM public.work_items
GROUP BY project_id, work_item_number
HAVING count(*) > 1;

SELECT
  project.id,
  project.key,
  project.last_work_item_number,
  COALESCE(MAX(work_item.work_item_number), 0) AS maximum_allocated
FROM public.projects AS project
LEFT JOIN public.work_items AS work_item
  ON work_item.project_id = project.id
GROUP BY project.id, project.key, project.last_work_item_number
HAVING project.last_work_item_number <
  COALESCE(MAX(work_item.work_item_number), 0);

SELECT
  trigger.tgname,
  pg_get_triggerdef(trigger.oid)
FROM pg_catalog.pg_trigger AS trigger
WHERE trigger.tgrelid = 'public.work_items'::regclass
  AND NOT trigger.tgisinternal
ORDER BY trigger.tgname;

SELECT
  procedure.oid::regprocedure,
  procedure.prosecdef,
  procedure.proconfig,
  procedure.proacl
FROM pg_catalog.pg_proc AS procedure
WHERE procedure.oid =
  'public.allocate_work_item_number()'::regprocedure;
```

## Local rehearsal

Never point the GI-685 live suite at application `DATABASE_URL` or `DIRECT_URL`.
It resets `public` and accepts only a separately confirmed localhost database
whose name contains `dev` or `test`:

```text
RUN_GI685_POSTGRES_TESTS=1
GI685_ALLOW_DATABASE_RESET=I_UNDERSTAND_THIS_DATABASE_WILL_BE_RESET
GI685_TEST_DATABASE_URL=postgresql://...@localhost/alice_test
GI685_TEST_DATABASE_CONFIRM_URL=postgresql://...@localhost/alice_test
pnpm --filter @repo/db test -- --run tests/gi685-postgres.live.test.ts
```

Production approval requires successful rehearsal, measured lock/backfill time,
preflight review, backup/restore confirmation, a write-fence owner, an
application rollback plan, and explicit authorization to run `migrate:deploy`.
