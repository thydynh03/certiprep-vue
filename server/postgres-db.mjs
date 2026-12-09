import pg from 'pg';

function safeInteger(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('PostgreSQL integer exceeds the supported range');
  return number;
}

export function parsePostgresUrl(connectionString) {
  let url;
  try { url = new URL(connectionString); }
  catch { throw new Error('Invalid PostgreSQL connection URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Expected a PostgreSQL connection URL.');
  return url;
}

export function createPostgresPool(connectionString) {
  const url = parsePostgresUrl(connectionString);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const sslmode = url.searchParams.get('sslmode');
  if (sslmode === 'disable' && !local) throw new Error('TLS is required for remote PostgreSQL.');
  const pool = new pg.Pool({
    host, port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: local && (!sslmode || sslmode === 'disable') ? false : { rejectUnauthorized: true },
    max: 12, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000,
    onConnect: client => client.query('SET search_path = certiprep, pg_catalog; SET statement_timeout = 10000; SET lock_timeout = 4000; SET idle_in_transaction_session_timeout = 10000'),
    types: { getTypeParser: (oid, format) => oid === 20 && format !== 'binary' ? safeInteger : pg.types.getTypeParser(oid, format) },
  });
  pool.on('error', error => console.error('CertiPrep PostgreSQL pool idle connection failed', { code: error?.code }));
  return pool;
}

export async function withPostgresTransaction(pool, action) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); }
    catch (rollback) { broken = rollback; }
    throw error;
  } finally { client.release(broken); }
}
