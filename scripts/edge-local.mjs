import { mkdir, readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

const workerName = 'certiprep-api';
const root = fileURLToPath(new URL('../', import.meta.url));
const databaseId = '9406a682-c5d8-475d-964c-9241a744d374';
const compatibility = { compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat', 'enable_request_signal'] };
const migrationsDirectory = resolve(root, 'edge/migrations');

export async function applyEdgeMigrations(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS certiprep_local_migrations (name TEXT PRIMARY KEY) STRICT').run();
  const { results } = await db.prepare('SELECT name FROM certiprep_local_migrations').all();
  const applied = new Set(results.map(({ name }) => name));
  const migrations = (await readdir(migrationsDirectory)).filter(name => /^\d+_[a-z_]+\.sql$/.test(name)).sort();
  for (const name of migrations) {
    if (applied.has(name)) continue;
    const sql = (await readFile(resolve(migrationsDirectory, name), 'utf8')).trim();
    // Deployment SQL uses CREATE statements and top-level INSERT backfills.
    // The migration triggers each have one statement followed by END.
    const statements = sql.split(/;\s*(?=(?:CREATE|INSERT)\b|$)/i).filter(Boolean);
    await db.batch([
      ...statements.map(statement => db.prepare(statement)),
      db.prepare('INSERT INTO certiprep_local_migrations (name) VALUES (?)').bind(name),
    ]);
  }
}

async function bundle(path) {
  const { outputFiles: [file] } = await build({
    absWorkingDir: root, entryPoints: [path], bundle: true, format: 'esm', target: 'es2024',
    platform: 'neutral', external: ['node:*', 'cloudflare:*'], write: false,
  });
  return file.text;
}

export async function openEdgeLocal({ port = 0, statePath, synthetic = false, assets = true, assetDirectory = resolve(root, 'dist'), turnstile } = {}) {
  if (synthetic && statePath) throw new Error('Synthetic tests require an isolated temporary store.');
  if (statePath) await mkdir(statePath, { recursive: true, mode: 0o700 });
  const [worker, pages] = await Promise.all([bundle('edge/worker.mjs'), assets && bundle('edge/pages-local.mjs')]);
  const front = pages && {
    name: 'certiprep-pages', modules: true, script: pages, ...compatibility,
    assets: { directory: assetDirectory, binding: 'ASSETS',
      routerConfig: { invoke_user_worker_ahead_of_assets: true, has_user_worker: true },
      assetConfig: { not_found_handling: 'single-page-application' } },
    serviceBindings: { CERTIPREP_API: workerName },
  };
  const api = {
    name: workerName, modules: true, script: worker, ...compatibility,
    d1Databases: { DB: databaseId },
    r2Buckets: { REPORTS: 'certiprep-reports' },
    durableObjects: {
      CHECK_IN: { className: 'CheckIn', useSQLite: true },
      OPERATIONS: { className: 'Operations', useSQLite: true },
    },
    bindings: {
      SYNTHETIC_FIXTURE: synthetic ? '1' : '0',
      ...(turnstile?.siteKey && { TURNSTILE_SITE_KEY: turnstile.siteKey }),
      ...(turnstile?.secretKey && { TURNSTILE_SECRET_KEY: turnstile.secretKey }),
    },
  };
  const runtime = new Miniflare({
    host: '127.0.0.1', port, workers: front ? [front, api] : [api],
    d1Persist: statePath && resolve(statePath, 'd1'),
    r2Persist: statePath && resolve(statePath, 'r2'),
    durableObjectsPersist: statePath && resolve(statePath, 'objects'),
  });
  try {
    const db = await runtime.getD1Database('DB', workerName);
    await applyEdgeMigrations(db);
    const operations = synthetic && (await runtime.getDurableObjectNamespace('OPERATIONS', workerName)).getByName('runtime');
    return { db, origin: (await runtime.ready).origin, close: () => runtime.dispose(), ...(synthetic && { operations }) };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.CERTIPREP_EDGE_PORT || 8790);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set a valid local Edge port.');
  const statePath = process.env.CERTIPREP_EDGE_STATE || resolve(root, 'data/edge-private');
  const runtime = await openEdgeLocal({ port, statePath,
    turnstile: { siteKey: process.env.TURNSTILE_SITE_KEY, secretKey: process.env.TURNSTILE_SECRET_KEY },
  });
  console.log(`CertiPrep Edge is listening on ${runtime.origin}`);
  const close = () => { void runtime.close(); };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
