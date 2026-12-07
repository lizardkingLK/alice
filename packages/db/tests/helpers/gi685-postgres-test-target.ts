const ENABLE_FLAG = 'RUN_GI685_POSTGRES_TESTS';
const RESET_FLAG = 'GI685_ALLOW_DATABASE_RESET';
const RESET_CONFIRMATION = 'I_UNDERSTAND_THIS_DATABASE_WILL_BE_RESET';
const TEST_URL = 'GI685_TEST_DATABASE_URL';
const CONFIRM_URL = 'GI685_TEST_DATABASE_CONFIRM_URL';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function normalizedTarget(value: string, variable: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${variable} must be a valid PostgreSQL URL.`);
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(`${variable} must use postgres:// or postgresql://.`);
  }
  const host = url.hostname.toLowerCase();
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`${variable} must target local PostgreSQL.`);
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database || !/(^|[_-])(dev|test)([_-]|$)/i.test(database)) {
    throw new Error(`${variable} must name an explicit dev/test database.`);
  }
  return `${host}:${url.port || '5432'}/${database}`;
}

export function gi685PostgresTestsEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return env[ENABLE_FLAG] === '1';
}

/**
 * The live suite resets `public`; require an opt-in, a destructive confirmation,
 * two independently supplied matching URLs, localhost, and a dev/test DB name.
 */
export function requireGi685PostgresTestUrl(
  env: NodeJS.ProcessEnv = process.env
): string {
  if (!gi685PostgresTestsEnabled(env)) {
    throw new Error(`${ENABLE_FLAG}=1 is required.`);
  }
  if (env[RESET_FLAG] !== RESET_CONFIRMATION) {
    throw new Error(`${RESET_FLAG}=${RESET_CONFIRMATION} is required.`);
  }
  const testUrl = env[TEST_URL]?.trim();
  const confirmUrl = env[CONFIRM_URL]?.trim();
  if (!testUrl || !confirmUrl) {
    throw new Error(`${TEST_URL} and ${CONFIRM_URL} are both required.`);
  }
  if (
    normalizedTarget(testUrl, TEST_URL) !==
    normalizedTarget(confirmUrl, CONFIRM_URL)
  ) {
    throw new Error(
      'GI-685 test target does not match its confirmation target.'
    );
  }
  return testUrl;
}
