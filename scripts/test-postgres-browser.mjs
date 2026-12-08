import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createPostgresFixture } from './postgres-fixture.mjs';

const resolve = createRequire(import.meta.url).resolve;
const baseUrl = process.env.CERTIPREP_TEST_DATABASE_URL;
if (!baseUrl) throw new Error('Set CERTIPREP_TEST_DATABASE_URL to the dedicated loopback fixture.');

const fixtures = [];
const env = { ...process.env };
try {
  const purposes = { PROD: 'browser_prod', DEV: 'browser_dev', TRACE: 'browser_trace' };
  for (const [server, purpose] of Object.entries(purposes)) {
    const fixture = await createPostgresFixture(baseUrl, purpose);
    fixtures.push(fixture);
    env[`CERTIPREP_BROWSER_POSTGRES_${server}_URL`] = fixture.url;
  }
  const child = spawn(process.execPath, [
    resolve('@playwright/test/cli'), 'test', '--workers=4', '--output=test-results/postgres-browser', ...process.argv.slice(2),
  ], { env, stdio: 'inherit' });
  process.exitCode = await new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('exit', code => resolveExit(code ?? 1));
  });
} finally {
  for (const result of await Promise.allSettled(fixtures.map(fixture => fixture.close()))) {
    if (result.status === 'rejected') {
      console.error('Could not remove a PostgreSQL browser fixture.');
      process.exitCode = 1;
    }
  }
}
