import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createPostgresPool } from '../server/postgres-db.mjs';

const schemaFiles = ['20261208065852_certiprep_private_schema.sql', '20261210080000_saved_exams.sql', '20261210090000_reviewed_mistakes.sql', '20261210100000_account_study_state.sql'];

export async function createPostgresFixture(baseUrl, purpose) {
  const base = new URL(baseUrl);
  if (base.hostname !== '127.0.0.1' || base.pathname !== '/certiprep_fixture') throw new Error('Tests require the dedicated loopback certiprep_fixture PostgreSQL database.');
  if (!['attempts', 'http', 'browser_prod', 'browser_dev', 'browser_trace', 'import', 'load'].includes(purpose)) throw new Error('Unknown fixture purpose.');
  const database = `certiprep_${purpose}_${randomBytes(5).toString('hex')}`;
  const control = createPostgresPool(base.href);
  const destination = new URL(base);
  destination.pathname = `/${database}`;
  let created = false;

  async function close() {
    try { if (created) await control.query(`DROP DATABASE "${database}"`); }
    finally { await control.end(); }
  }

  try {
    await control.query(`CREATE DATABASE "${database}"`);
    created = true;
    const setup = createPostgresPool(destination.href);
    try {
      for (const name of schemaFiles) await setup.query(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    finally { await setup.end(); }
    return { url: destination.href, close };
  } catch (error) {
    await close();
    throw error;
  }
}
