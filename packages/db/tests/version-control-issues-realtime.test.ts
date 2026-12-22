import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dbPackageRoot } from '../src/package-root.js';

const migrationSql = readFileSync(
  join(
    dbPackageRoot(),
    'prisma/migrations/add_version_control_issues_realtime/migration.sql'
  ),
  'utf8'
);

describe('version_control_issues realtime migration', () => {
  it('publishes the table and grants membership-scoped SELECT', () => {
    expect(migrationSql).toContain(
      'ALTER PUBLICATION supabase_realtime ADD TABLE public.version_control_issues'
    );
    expect(migrationSql).toContain(
      'ALTER TABLE public.version_control_issues REPLICA IDENTITY FULL'
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "vc_issues_select_accessible"'
    );
    expect(migrationSql).toContain('public.can_access_project(project_id)');
    expect(migrationSql).toContain(
      'GRANT SELECT ON TABLE public.version_control_issues TO authenticated'
    );
  });
});
