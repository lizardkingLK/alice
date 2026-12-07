import { describe, expect, it } from 'vitest';
import {
  gi685PostgresTestsEnabled,
  requireGi685PostgresTestUrl,
} from './helpers/gi685-postgres-test-target';

const RESET_CONFIRMATION = 'I_UNDERSTAND_THIS_DATABASE_WILL_BE_RESET';

describe('GI-685 PostgreSQL live-test safety gate', () => {
  it('is disabled by default and ignores application database URLs', () => {
    const env = {
      DATABASE_URL: 'postgresql://app:secret@prod.example/alice',
      DIRECT_URL: 'postgresql://app:secret@prod.example/alice',
    } as NodeJS.ProcessEnv;
    expect(gi685PostgresTestsEnabled(env)).toBe(false);
    expect(() => requireGi685PostgresTestUrl(env)).toThrow(
      'RUN_GI685_POSTGRES_TESTS=1 is required.'
    );
  });

  it('requires an explicit destructive reset confirmation', () => {
    expect(() =>
      requireGi685PostgresTestUrl({
        RUN_GI685_POSTGRES_TESTS: '1',
        GI685_TEST_DATABASE_URL: 'postgresql://localhost/alice_test',
        GI685_TEST_DATABASE_CONFIRM_URL: 'postgresql://localhost/alice_test',
      })
    ).toThrow('GI685_ALLOW_DATABASE_RESET');
  });

  it('rejects hosted, mismatched, and non-test databases', () => {
    const base = {
      RUN_GI685_POSTGRES_TESTS: '1',
      GI685_ALLOW_DATABASE_RESET: RESET_CONFIRMATION,
    };
    expect(() =>
      requireGi685PostgresTestUrl({
        ...base,
        GI685_TEST_DATABASE_URL:
          'postgresql://postgres@hosted.example/alice_test',
        GI685_TEST_DATABASE_CONFIRM_URL:
          'postgresql://postgres@hosted.example/alice_test',
      })
    ).toThrow('local PostgreSQL');
    expect(() =>
      requireGi685PostgresTestUrl({
        ...base,
        GI685_TEST_DATABASE_URL: 'postgresql://localhost/alice_test',
        GI685_TEST_DATABASE_CONFIRM_URL: 'postgresql://localhost/other_test',
      })
    ).toThrow('does not match');
    expect(() =>
      requireGi685PostgresTestUrl({
        ...base,
        GI685_TEST_DATABASE_URL: 'postgresql://localhost/alice',
        GI685_TEST_DATABASE_CONFIRM_URL: 'postgresql://localhost/alice',
      })
    ).toThrow('explicit dev/test database');
  });

  it('accepts a separately confirmed disposable local test database', () => {
    expect(
      requireGi685PostgresTestUrl({
        RUN_GI685_POSTGRES_TESTS: '1',
        GI685_ALLOW_DATABASE_RESET: RESET_CONFIRMATION,
        GI685_TEST_DATABASE_URL:
          'postgresql://runner:first@localhost:5432/alice_test',
        GI685_TEST_DATABASE_CONFIRM_URL:
          'postgresql://reviewer:second@LOCALHOST/alice_test',
      })
    ).toContain('runner:first');
  });
});
