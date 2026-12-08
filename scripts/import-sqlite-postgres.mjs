import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { createPostgresPool, withPostgresTransaction } from '../server/postgres-db.mjs';

const columnsByTable = {
  users: ['id', 'email', 'display_name', 'password_hash', 'role', 'status', 'created_at'],
  sessions: ['id_hash', 'user_id', 'created_at', 'expires_at'],
  attempts: ['id', 'user_id', 'content_version', 'strict', 'deadline', 'revision', 'status', 'state_json', 'config_json', 'questions_json', 'score_json', 'completed_at'],
  legacy_results: ['user_id', 'id', 'completed_at', 'summary_json'],
  audit_log: ['id', 'at', 'actor_id', 'action', 'target_id', 'outcome', 'trace_id', 'detail_json'],
};
const tables = Object.entries(columnsByTable);
const jsonColumn = column => column.endsWith('_json');

class ImportError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function canonicalNumber(source) {
  const [coefficient, exponent = '0'] = source.split(/e/i);
  const [whole, fraction = ''] = coefficient.replace(/^-/, '').split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return '0';
  const significant = digits.replace(/0+$/, '');
  const power = BigInt(exponent) + BigInt(digits.length - significant.length - fraction.length);
  return `${coefficient.startsWith('-') ? '-' : ''}${significant}e${power}`;
}

function sortJsonKeys(value) {
  if (Array.isArray(value)) return value.map(sortJsonKeys);
  if (value && typeof value === 'object' && !JSON.isRawJSON(value)) {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortJsonKeys(value[key])]));
  }
  return value;
}

function summarize(rows, columns) {
  const rowDigests = rows.map(row => {
    const fields = columns.map(column => {
      const value = row[column];
      // Tag JSON so a JSON null remains distinguishable from a SQL NULL.
      if (!jsonColumn(column) || value === null) return value;
      const parsed = JSON.parse(value, (_key, item, context) => (
        typeof item === 'number' ? JSON.rawJSON(canonicalNumber(context.source)) : item
      ));
      return ['json', sortJsonKeys(parsed)];
    });
    return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
  });
  return { count: rows.length, digest: createHash('sha256').update(rowDigests.sort().join('')).digest('hex') };
}

async function summarizeTarget(client) {
  const summaries = {};
  for (const [table, columns] of tables) {
    const projection = columns.map(column => jsonColumn(column) ? `${column}::text AS ${column}` : column);
    const { rows } = await client.query(`SELECT ${projection.join(', ')} FROM certiprep.${table}`);
    summaries[table] = summarize(rows, columns);
  }
  return summaries;
}

function matches(source, target) {
  return tables.every(([table]) => source[table].count === target[table].count && source[table].digest === target[table].digest);
}

async function insertRows(client, table, columns, rows) {
  const batchSize = 100;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const values = [];
    const placeholders = rows.slice(offset, offset + batchSize).map(row => {
      const parameters = columns.map(column => `$${values.push(row[column])}`);
      return `(${parameters.join(', ')})`;
    });
    await client.query(`INSERT INTO certiprep.${table} (${columns.join(', ')}) VALUES ${placeholders.join(', ')}`, values);
  }
}

async function snapshot(sourcePath, backupPath) {
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    // Use the caller's private directory. On Windows the backup inherits its ACL.
    let file;
    try { file = await open(backupPath, 'wx', 0o600); }
    catch (error) {
      if (error.code === 'EEXIST') throw new ImportError('backup_exists', 'The SQLite backup path already exists. Choose a new path.');
      throw error;
    }
    await file.close();
    await backup(source, backupPath);
  } finally { source.close(); }

  const saved = new DatabaseSync(backupPath, { readOnly: true });
  try {
    return Object.fromEntries(tables.map(([table, columns]) => [table, saved.prepare(`SELECT ${columns.join(', ')} FROM ${table}`).all()]));
  } finally { saved.close(); }
}

export async function importSqliteToPostgres({ sourcePath, backupPath, postgresUrl }) {
  if (!sourcePath || !backupPath || !postgresUrl) {
    throw new ImportError('missing_configuration', 'Pass a SQLite source and a new backup file path. Set CERTIPREP_POSTGRES_URL for the migration owner.');
  }
  const pool = createPostgresPool(postgresUrl);
  try {
    const rows = await snapshot(resolve(sourcePath), resolve(backupPath));
    const source = Object.fromEntries(tables.map(([table, columns]) => [table, summarize(rows[table], columns)]));
    const counts = Object.fromEntries(tables.map(([table]) => [table, source[table].count]));

    return await withPostgresTransaction(pool, async client => {
      const targets = tables.map(([table]) => `certiprep.${table}`);
      await client.query(`LOCK TABLE ${targets.join(', ')} IN SHARE ROW EXCLUSIVE MODE`);
      const target = await summarizeTarget(client);
      if (matches(source, target)) return { status: 'already_imported', counts };
      if (Object.values(target).some(({ count }) => count > 0)) {
        throw new ImportError('target_conflict', 'The PostgreSQL target contains different data. No rows were imported.');
      }

      for (const [table, columns] of tables) await insertRows(client, table, columns, rows[table]);
      if (!matches(source, await summarizeTarget(client))) {
        throw new ImportError('verification_failed', 'The PostgreSQL verification failed. The import was rolled back.');
      }
      if (rows.audit_log.length) {
        const nextId = rows.audit_log.reduce((max, row) => Math.max(max, row.id), 0) + 1;
        if (!Number.isSafeInteger(nextId)) throw new ImportError('invalid_audit_sequence', 'The next PostgreSQL audit ID exceeds the supported range.');
        await client.query(`ALTER TABLE certiprep.audit_log ALTER COLUMN id RESTART WITH ${nextId}`);
      }
      return { status: 'imported', counts };
    });
  } finally { await pool.end(); }
}

async function run() {
  const [, , sourcePath, backupPath, ...unexpected] = process.argv;
  if (unexpected.length) {
    console.error('Usage: node scripts/import-sqlite-postgres.mjs <sqlite-source> <new-sqlite-backup>');
    process.exitCode = 1;
    return;
  }
  try {
    const result = await importSqliteToPostgres({ sourcePath, backupPath, postgresUrl: process.env.CERTIPREP_POSTGRES_URL });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof ImportError ? error.message : 'The import failed. Check source and backup file access and target database connectivity, schema, and permissions.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await run();
