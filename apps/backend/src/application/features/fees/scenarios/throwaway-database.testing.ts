/**
 * `TEST_DATABASE_URL`, when it names a throwaway Postgres on this machine (BF-03).
 *
 * The scenario harness drops and rebuilds a schema and writes forty households
 * into it, so it must never reach the local dev database (`municipality_db_local`,
 * port 5434, which holds the seeded town and the real map), staging or
 * production. Unset: the suite is skipped, like every database suite. Set to
 * anything else: it throws, naming why, rather than run against it.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DEV_DATABASE = 'municipality_db_local';
const DEV_PORT = '5434';

export function throwawayDatabaseUrl(value: string | undefined = process.env.TEST_DATABASE_URL): string | undefined {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('TEST_DATABASE_URL is not a URL');
  }
  const database = url.pathname.replace(/^\//, '');
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`TEST_DATABASE_URL points at ${url.hostname}: the billing scenarios run on a throwaway Postgres on this machine only`);
  }
  if (database === DEV_DATABASE || url.port === DEV_PORT) {
    throw new Error('TEST_DATABASE_URL points at the local dev database: start a throwaway Postgres 17 (README.md beside this file)');
  }
  return value;
}
