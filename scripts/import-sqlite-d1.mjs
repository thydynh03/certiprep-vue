import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openEdgeLocal } from './edge-local.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tables = Object.entries({
  users: ['id', 'email', 'display_name', 'password_hash', 'role', 'status', 'created_at'],
  sessions: ['id_hash', 'user_id', 'created_at', 'expires_at'],
  attempts: ['id', 'user_id', 'content_version', 'strict', 'deadline', 'revision', 'status', 'state_json', 'config_json', 'questions_json', 'score_json', 'completed_at'],
  legacy_results: ['user_id', 'id', 'completed_at', 'summary_json'],
  audit_log: ['id', 'at', 'actor_id', 'action', 'target_id', 'outcome', 'trace_id', 'detail_json'],
});
const selects = tables.map(([table, columns]) => `SELECT ${columns.join(', ')} FROM ${table}`);
const d1ParameterLimit = 100;

class ImportError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function takeSnapshot(sourcePath, backupPath) {
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    let file;
    try { file = await open(backupPath, 'wx', 0o600); }
    catch (error) {
      if (error.code === 'EEXIST') throw new ImportError('backup_exists', 'The SQLite backup path already exists. Choose a new path.');
      throw error;
    }
    await file.close();
    await backup(source, backupPath);
  } finally {
    source.close();
  }
  const snapshot = new DatabaseSync(backupPath, { readOnly: true });
  try { return selects.map(sql => snapshot.prepare(sql).all()); }
  finally { snapshot.close(); }
}

function summarize(rowGroups) {
  return rowGroups.map((rows, index) => {
    const columns = tables[index][1];
    const rowDigests = rows.map(row => createHash('sha256')
      .update(JSON.stringify(columns.map(column => row[column]))).digest('hex'));
    return { count: rows.length, digest: createHash('sha256').update(rowDigests.sort().join('')).digest('hex') };
  });
}

function matches(source, target) {
  return source.every((summary, index) => summary.count === target[index].count && summary.digest === target[index].digest);
}

function preparedInserts(db, rowGroups) {
  return tables.flatMap(([table, columns], index) => {
    const rows = rowGroups[index];
    const perInsert = Math.floor(d1ParameterLimit / columns.length);
    const placeholders = `(${columns.map(() => '?').join(', ')})`;
    const statements = [];
    for (let offset = 0; offset < rows.length; offset += perInsert) {
      const batch = rows.slice(offset, offset + perInsert);
      const values = batch.flatMap(row => columns.map(column => row[column]));
      const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${batch.map(() => placeholders).join(', ')}`;
      statements.push(db.prepare(sql).bind(...values));
    }
    return statements;
  });
}

function targetConflict() {
  return new ImportError('target_conflict', 'The local D1 target contains different data. No rows were overwritten.');
}

export async function importSqliteToD1({ db, sourcePath, backupPath }) {
  if (!db || !sourcePath || !backupPath) {
    throw new ImportError('missing_configuration', 'Pass a local D1 binding, SQLite source, and new private backup path.');
  }
  const sourceRows = await takeSnapshot(resolve(sourcePath), resolve(backupPath));
  const source = summarize(sourceRows);
  const counts = Object.fromEntries(tables.map(([table], index) => [table, source[index].count]));
  const reads = () => selects.map(sql => db.prepare(sql));
  const readTarget = async () => summarize((await db.batch(reads())).map(result => result.results));
  const before = await readTarget();
  if (matches(source, before)) return { status: 'already_imported', counts };
  if (before.some(summary => summary.count > 0)) throw targetConflict();

  const occupied = tables.map(([table]) => `EXISTS(SELECT 1 FROM ${table})`).join(' OR ');
  // Writing 0 violates the singleton CHECK even if the target changed after the initial read.
  const guard = db.prepare(`INSERT INTO edge_imports (id) VALUES (CASE WHEN ${occupied} THEN 0 ELSE 1 END)`);
  let readBack;
  try {
    const result = await db.batch([guard, ...preparedInserts(db, sourceRows), ...reads()]);
    readBack = summarize(result.slice(-tables.length).map(query => query.results));
  } catch (error) {
    const current = await readTarget();
    if (matches(source, current)) return { status: 'already_imported', counts };
    if (current.some(summary => summary.count > 0)) throw targetConflict();
    throw error;
  }
  if (!matches(source, readBack)) {
    throw new ImportError('verification_failed', 'The local D1 import could not be verified. Keep the SQLite source and use a fresh target.');
  }
  return { status: 'imported', counts };
}

async function run() {
  if (process.argv.length !== 2) {
    console.error('Usage: node scripts/import-sqlite-d1.mjs');
    process.exitCode = 1;
    return;
  }
  const sourcePath = resolve(root, 'data/certiprep.sqlite');
  const statePath = process.env.CERTIPREP_EDGE_STATE || resolve(root, 'data/edge-private');
  const backupDirectory = resolve(statePath, 'backups');
  let runtime;
  try {
    await mkdir(backupDirectory, { recursive: true, mode: 0o700 });
    runtime = await openEdgeLocal({ statePath, assets: false });
    const result = await importSqliteToD1({
      db: runtime.db, sourcePath, backupPath: resolve(backupDirectory, `${randomUUID()}.sqlite`),
    });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof ImportError ? error.message : 'The local D1 import failed. Check the SQLite source and local state directory.');
    process.exitCode = 1;
  } finally {
    try { await runtime?.close(); }
    catch {
      console.error('The local D1 runtime could not be closed.');
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await run();
