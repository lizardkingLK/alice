/**
 * Destructive, opt-in GI-685 migration and allocation coverage.
 *
 * The suite resets `public` in a separately confirmed local dev/test database,
 * builds the minimal pre-GI-685 schema, applies the real migration SQL, and
 * uses a pg pool so concurrency cases run on separate connections.
 *
 * RUN_GI685_POSTGRES_TESTS=1 \
 * GI685_ALLOW_DATABASE_RESET=I_UNDERSTAND_THIS_DATABASE_WILL_BE_RESET \
 * GI685_TEST_DATABASE_URL=postgresql://...@localhost/alice_test \
 * GI685_TEST_DATABASE_CONFIRM_URL=postgresql://...@localhost/alice_test \
 * pnpm --filter @repo/db test -- --run tests/gi685-postgres.live.test.ts
 */
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import {
  gi685PostgresTestsEnabled,
  requireGi685PostgresTestUrl,
} from './helpers/gi685-postgres-test-target';

const liveEnabled = gi685PostgresTestsEnabled();
const liveUrl = liveEnabled ? requireGi685PostgresTestUrl() : null;
const describeLive = liveEnabled ? describe : describe.skip;
const migrationUrl = new URL(
  '../prisma/migrations/add_incremental_work_item_numbers/migration.sql',
  import.meta.url
);

type ProjectRow = {
  id: string;
  last_work_item_number: number;
  updated_at: Date;
};

type WorkItemRow = {
  id: string;
  project_id: string;
  work_item_number: number;
  type: string;
  record_status: string;
};

async function resetToLegacySchema(pool: Pool): Promise<void> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query(`
    CREATE TABLE public.projects (
      id UUID PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
    );

    CREATE TABLE public.work_items (
      id UUID PRIMARY KEY,
      project_id UUID NOT NULL REFERENCES public.projects(id)
        ON DELETE CASCADE ON UPDATE CASCADE,
      title TEXT NOT NULL,
      slug TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      record_status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
    );
  `);
}

async function createProject(pool: Pool, key: string): Promise<ProjectRow> {
  const result = await pool.query<ProjectRow>(
    `INSERT INTO public.projects (id, key)
     VALUES ($1, $2)
     RETURNING id, last_work_item_number, updated_at`,
    [randomUUID(), key]
  );
  return result.rows[0]!;
}

async function insertItem(
  queryable: Pool | PoolClient,
  projectId: string,
  options: {
    id?: string;
    type?: string;
    suppliedNumber?: number;
    title?: string | null;
  } = {}
): Promise<WorkItemRow> {
  const id = options.id ?? randomUUID();
  const columns = ['id', 'project_id', 'title', 'slug', 'type'];
  const values: unknown[] = [
    id,
    projectId,
    options.title === undefined ? `item-${id}` : options.title,
    `item-${id}`,
    options.type ?? 'Task',
  ];
  if (options.suppliedNumber !== undefined) {
    columns.push('work_item_number');
    values.push(options.suppliedNumber);
  }
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
  const result = await queryable.query<WorkItemRow>(
    `INSERT INTO public.work_items (${columns.join(', ')})
     VALUES (${placeholders})
     RETURNING id, project_id, work_item_number, type, record_status`,
    values
  );
  return result.rows[0]!;
}

async function projectCounter(pool: Pool, projectId: string): Promise<number> {
  const result = await pool.query<{ last_work_item_number: number }>(
    `SELECT last_work_item_number
     FROM public.projects
     WHERE id = $1`,
    [projectId]
  );
  return result.rows[0]!.last_work_item_number;
}

describeLive.sequential('GI-685 PostgreSQL migration and allocator', () => {
  let pool: Pool;
  let backfillProjectId: string;
  let emptyProjectId: string;
  const equalTimestamp = '2026-01-02T03:04:05.000Z';
  const lowerUuid = '00000000-0000-4000-8000-000000000001';
  const higherUuid = '00000000-0000-4000-8000-000000000002';
  const laterUuid = '00000000-0000-4000-8000-000000000003';

  beforeAll(async () => {
    pool = new Pool({ connectionString: liveUrl!, max: 30 });
    await resetToLegacySchema(pool);

    backfillProjectId = randomUUID();
    emptyProjectId = randomUUID();
    await pool.query(
      `INSERT INTO public.projects (id, key) VALUES ($1, 'BACKFILL'), ($2, 'EMPTY')`,
      [backfillProjectId, emptyProjectId]
    );
    await pool.query(
      `INSERT INTO public.work_items
        (id, project_id, title, slug, type, record_status, created_at)
       VALUES
        ($1, $4, 'higher uuid', 'higher', 'Task', 'archived', $5),
        ($2, $4, 'lower uuid', 'lower', 'Story', 'active', $5),
        ($3, $4, 'later row', 'later', 'custom-type', 'active', $6)`,
      [
        higherUuid,
        lowerUuid,
        laterUuid,
        backfillProjectId,
        equalTimestamp,
        '2026-01-03T03:04:05.000Z',
      ]
    );

    const migrationSql = await readFile(migrationUrl, 'utf8');
    await pool.query(migrationSql);
  }, 30_000);

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it('backfills active and archived rows deterministically and initializes counters', async () => {
    const rows = await pool.query<WorkItemRow>(
      `SELECT id, project_id, work_item_number, type, record_status
       FROM public.work_items
       WHERE project_id = $1
       ORDER BY work_item_number`,
      [backfillProjectId]
    );
    expect(rows.rows.map((row) => [row.id, row.work_item_number])).toEqual([
      [lowerUuid, 1],
      [higherUuid, 2],
      [laterUuid, 3],
    ]);
    expect(rows.rows.some((row) => row.record_status === 'archived')).toBe(
      true
    );
    expect(await projectCounter(pool, backfillProjectId)).toBe(3);
    expect(await projectCounter(pool, emptyProjectId)).toBe(0);
  });

  it('continues a backfilled sequence and allocates one shared type sequence', async () => {
    const first = await insertItem(pool, backfillProjectId, { type: 'Epic' });
    const second = await insertItem(pool, backfillProjectId, { type: 'Task' });
    const third = await insertItem(pool, backfillProjectId, {
      type: 'customer-request',
    });
    expect([
      first.work_item_number,
      second.work_item_number,
      third.work_item_number,
    ]).toEqual([4, 5, 6]);
  });

  it('supports old-style inserts and allocates a new project sequence 1, 2, 3', async () => {
    const project = await createProject(pool, `BASIC-${randomUUID()}`);
    const first = await insertItem(pool, project.id, { type: 'Task' });
    const second = await insertItem(pool, project.id, { type: 'Bug' });
    const third = await insertItem(pool, project.id, {
      type: 'custom-type',
    });
    expect([
      first.work_item_number,
      second.work_item_number,
      third.work_item_number,
    ]).toEqual([1, 2, 3]);
  });

  it('starts new projects at one and keeps projects independent', async () => {
    const left = await createProject(pool, `LEFT-${randomUUID()}`);
    const right = await createProject(pool, `RIGHT-${randomUUID()}`);
    const [leftOne, rightOne, leftTwo] = await Promise.all([
      insertItem(pool, left.id),
      insertItem(pool, right.id),
      insertItem(pool, left.id),
    ]);
    expect([leftOne.work_item_number, leftTwo.work_item_number].sort()).toEqual(
      [1, 2]
    );
    expect(rightOne.work_item_number).toBe(1);
  });

  it('allocates at least twenty same-project inserts safely across connections', async () => {
    const project = await createProject(pool, `CONCURRENT-${randomUUID()}`);
    const rows = await Promise.all(
      Array.from({ length: 20 }, () => insertItem(pool, project.id))
    );
    expect(
      rows.map((row) => row.work_item_number).sort((a, b) => a - b)
    ).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  });

  it('keeps concurrent projects independent', async () => {
    const left = await createProject(pool, `CP-L-${randomUUID()}`);
    const right = await createProject(pool, `CP-R-${randomUUID()}`);
    const [leftRows, rightRows] = await Promise.all([
      Promise.all(Array.from({ length: 10 }, () => insertItem(pool, left.id))),
      Promise.all(Array.from({ length: 10 }, () => insertItem(pool, right.id))),
    ]);
    for (const rows of [leftRows, rightRows]) {
      expect(
        rows.map((row) => row.work_item_number).sort((a, b) => a - b)
      ).toEqual(Array.from({ length: 10 }, (_, index) => index + 1));
    }
  });

  it('rolls back allocation when the insert or its surrounding transaction fails', async () => {
    const project = await createProject(pool, `ROLLBACK-${randomUUID()}`);
    await expect(
      insertItem(pool, project.id, { title: null })
    ).rejects.toThrow();
    expect(await projectCounter(pool, project.id)).toBe(0);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await insertItem(client, project.id);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    expect(await projectCounter(pool, project.id)).toBe(0);
    const rolledBackRows = await pool.query<{ count: string }>(
      'SELECT count(*) FROM public.work_items WHERE project_id = $1',
      [project.id]
    );
    expect(Number(rolledBackRows.rows[0]!.count)).toBe(0);
    expect((await insertItem(pool, project.id)).work_item_number).toBe(1);
  });

  it('overrides supplied insert numbers and rejects same-project changes', async () => {
    const project = await createProject(pool, `PROTECT-${randomUUID()}`);
    const created = await insertItem(pool, project.id, { suppliedNumber: 999 });
    expect(created.work_item_number).toBe(1);
    await expect(
      pool.query(
        `UPDATE public.work_items SET work_item_number = 42 WHERE id = $1`,
        [created.id]
      )
    ).rejects.toThrow('work item number cannot be changed');
    expect(await projectCounter(pool, project.id)).toBe(1);
  });

  it('enforces positive and project-scoped unique constraints independently of the trigger', async () => {
    const project = await createProject(pool, `CONSTRAINT-${randomUUID()}`);
    await insertItem(pool, project.id);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE public.work_items DISABLE TRIGGER work_items_allocate_number_biu'
      );
      await expect(
        insertItem(client, project.id, { suppliedNumber: 1 })
      ).rejects.toThrow();
      await client.query('ROLLBACK');

      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE public.work_items DISABLE TRIGGER work_items_allocate_number_biu'
      );
      await expect(
        insertItem(client, project.id, { suppliedNumber: 0 })
      ).rejects.toThrow();
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('preserves numbers across lifecycle and ordinary field updates without touching the counter', async () => {
    const project = await createProject(pool, `LIFECYCLE-${randomUUID()}`);
    const created = await insertItem(pool, project.id);
    await pool.query(
      `UPDATE public.work_items
       SET record_status = 'archived', title = 'renamed', status = 'Done', type = 'custom'
       WHERE id = $1`,
      [created.id]
    );
    await pool.query(
      `UPDATE public.work_items SET record_status = 'active' WHERE id = $1`,
      [created.id]
    );
    const row = await pool.query<WorkItemRow>(
      `SELECT id, project_id, work_item_number, type, record_status
       FROM public.work_items WHERE id = $1`,
      [created.id]
    );
    expect(row.rows[0]!.work_item_number).toBe(1);
    expect(await projectCounter(pool, project.id)).toBe(1);
  });

  it('does not reuse a hard-deleted number', async () => {
    const project = await createProject(pool, `DELETE-${randomUUID()}`);
    const first = await insertItem(pool, project.id);
    await pool.query('DELETE FROM public.work_items WHERE id = $1', [first.id]);
    expect((await insertItem(pool, project.id)).work_item_number).toBe(2);
  });

  it('moves the same UUID, allocates at the destination, and leaves the source counter unchanged', async () => {
    const source = await createProject(pool, `MOVE-S-${randomUUID()}`);
    const destination = await createProject(pool, `MOVE-D-${randomUUID()}`);
    const moved = await insertItem(pool, source.id);
    await insertItem(pool, destination.id);
    const result = await pool.query<WorkItemRow>(
      `UPDATE public.work_items SET project_id = $1 WHERE id = $2
       RETURNING id, project_id, work_item_number, type, record_status`,
      [destination.id, moved.id]
    );
    expect(result.rows[0]).toMatchObject({
      id: moved.id,
      project_id: destination.id,
      work_item_number: 2,
    });
    expect(await projectCounter(pool, source.id)).toBe(1);
    expect(await projectCounter(pool, destination.id)).toBe(2);
  });

  it('keeps destination creation and movement unique under concurrency', async () => {
    const source = await createProject(pool, `CM-S-${randomUUID()}`);
    const destination = await createProject(pool, `CM-D-${randomUUID()}`);
    const moved = await insertItem(pool, source.id);
    const numbers = await Promise.all([
      pool
        .query<WorkItemRow>(
          `UPDATE public.work_items SET project_id = $1 WHERE id = $2
           RETURNING id, project_id, work_item_number, type, record_status`,
          [destination.id, moved.id]
        )
        .then((result) => result.rows[0]!.work_item_number),
      ...Array.from({ length: 20 }, () =>
        insertItem(pool, destination.id).then((row) => row.work_item_number)
      ),
    ]);
    expect(numbers.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 21 }, (_, index) => index + 1)
    );
  });

  it('rolls back destination allocation when a move transaction fails', async () => {
    const source = await createProject(pool, `FM-S-${randomUUID()}`);
    const destination = await createProject(pool, `FM-D-${randomUUID()}`);
    const moved = await insertItem(pool, source.id);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE public.work_items SET project_id = $1 WHERE id = $2',
        [destination.id, moved.id]
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    const row = await pool.query<WorkItemRow>(
      `SELECT id, project_id, work_item_number, type, record_status
       FROM public.work_items WHERE id = $1`,
      [moved.id]
    );
    expect(row.rows[0]).toMatchObject({
      project_id: source.id,
      work_item_number: 1,
    });
    expect(await projectCounter(pool, destination.id)).toBe(0);
  });

  it('does not change project optimistic-lock timestamps during allocation', async () => {
    const project = await createProject(pool, `TIMESTAMP-${randomUUID()}`);
    await insertItem(pool, project.id);
    const result = await pool.query<ProjectRow>(
      `SELECT id, last_work_item_number, updated_at
       FROM public.projects WHERE id = $1`,
      [project.id]
    );
    expect(result.rows[0]!.last_work_item_number).toBe(1);
    expect(result.rows[0]!.updated_at.toISOString()).toBe(
      project.updated_at.toISOString()
    );
  });

  it('keeps the trigger function private and leaves trigger ordering independent', async () => {
    const acl = await pool.query<{
      api_role_can_execute: boolean;
      public_can_execute: boolean;
    }>(
      `SELECT COALESCE(
         bool_or(acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'),
         false
       ) AS public_can_execute,
       COALESCE(
         bool_or(
           grantee.rolname IN ('anon', 'authenticated', 'service_role')
           AND acl.privilege_type = 'EXECUTE'
         ),
         false
       ) AS api_role_can_execute
       FROM pg_catalog.pg_proc AS procedure
       CROSS JOIN LATERAL aclexplode(
         COALESCE(
           procedure.proacl,
           acldefault('f', procedure.proowner)
         )
       ) AS acl
       LEFT JOIN pg_catalog.pg_roles AS grantee
         ON grantee.oid = acl.grantee
       WHERE procedure.oid = 'public.allocate_work_item_number()'::regprocedure`
    );
    expect(acl.rows[0]!.public_can_execute).toBe(false);
    expect(acl.rows[0]!.api_role_can_execute).toBe(false);
    const triggers = await pool.query<{ tgname: string }>(
      `SELECT tgname
       FROM pg_catalog.pg_trigger
       WHERE tgrelid = 'public.work_items'::regclass
         AND NOT tgisinternal
       ORDER BY tgname`
    );
    expect(triggers.rows.map((row) => row.tgname)).toContain(
      'work_items_allocate_number_biu'
    );
  });

  it('keeps authenticated-style roles from updating counters or numbers under read-only RLS', async () => {
    const project = await createProject(pool, `RLS-${randomUUID()}`);
    const item = await insertItem(pool, project.id);
    await pool.query(`
      DO $block$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_catalog.pg_roles
          WHERE rolname = 'gi685_unauthorized_test_role'
        ) THEN
          CREATE ROLE gi685_unauthorized_test_role NOLOGIN;
        END IF;
      END;
      $block$;
      GRANT USAGE ON SCHEMA public TO gi685_unauthorized_test_role;
      GRANT SELECT, INSERT, UPDATE ON public.projects, public.work_items
        TO gi685_unauthorized_test_role;
      ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.work_items ENABLE ROW LEVEL SECURITY;
      CREATE POLICY gi685_projects_select ON public.projects
        FOR SELECT TO gi685_unauthorized_test_role USING (true);
      CREATE POLICY gi685_work_items_select ON public.work_items
        FOR SELECT TO gi685_unauthorized_test_role USING (true);
    `);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE gi685_unauthorized_test_role');
      const projectUpdate = await client.query(
        'UPDATE public.projects SET last_work_item_number = 0 WHERE id = $1',
        [project.id]
      );
      const itemUpdate = await client.query(
        'UPDATE public.work_items SET work_item_number = 50 WHERE id = $1',
        [item.id]
      );
      expect(projectUpdate.rowCount).toBe(0);
      expect(itemUpdate.rowCount).toBe(0);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    expect(await projectCounter(pool, project.id)).toBe(1);
    await pool.query(`
      DROP POLICY gi685_projects_select ON public.projects;
      DROP POLICY gi685_work_items_select ON public.work_items;
      REVOKE ALL ON public.projects, public.work_items
        FROM gi685_unauthorized_test_role;
      REVOKE ALL ON SCHEMA public FROM gi685_unauthorized_test_role;
      DROP ROLE gi685_unauthorized_test_role;
    `);
  });
});
