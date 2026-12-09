import { cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const compatibilityDate = '2026-07-30';
const accountPattern = /^[a-f0-9]{32}$/i;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fakeAccount = '0'.repeat(32);
const fakeDatabase = '00000000-0000-0000-0000-000000000000';
const { values } = parseArgs({
  options: {
    project: { type: 'string', default: 'certiprep-staging' },
    'pages-project': { type: 'string' },
    'turnstile-site-key': { type: 'string' },
    'account-id': { type: 'string' },
    'database-id': { type: 'string' },
    check: { type: 'boolean' },
  },
});

const project = values.project;
if (!/^certiprep(?:-[a-z0-9]+)*-staging$/.test(project) || project.length > 40) {
  throw new Error('Choose a staging project named certiprep-staging or certiprep-<suffix>-staging.');
}
const pagesProject = values['pages-project'] ?? project;
if (pagesProject !== project && pagesProject !== 'certiprep') {
  throw new Error('Use the staging project name or certiprep for the Pages frontend.');
}
const turnstileSiteKey = values['turnstile-site-key'];
if (turnstileSiteKey && (!/^[a-zA-Z0-9_-]{10,100}$/.test(turnstileSiteKey) || /^[123]x0{10}/.test(turnstileSiteKey))) {
  throw new Error('Pass a real Turnstile sitekey for the hosted deployment.');
}

if (values.check && (values['account-id'] || values['database-id'])) {
  throw new Error('The offline check only uses placeholder identifiers.');
}

const accountId = values.check ? fakeAccount : values['account-id'];
const databaseId = values.check ? fakeDatabase : values['database-id'];
if (!accountPattern.test(accountId ?? '') || !uuidPattern.test(databaseId ?? '')
  || (!values.check && (accountId === fakeAccount || databaseId === fakeDatabase))) {
  throw new Error('Supply the confirmed Cloudflare account ID and staging D1 UUID, or use --check.');
}

const workerName = `${project}-api`;
const databaseName = `${project}-db`;
const bucketName = `${project}-reports`;
const output = resolve(root, 'test-results');
const dist = resolve(root, 'dist');
const migrations = resolve(root, 'edge/migrations');

const routes = JSON.parse(await readFile(resolve(dist, '_routes.json'), 'utf8'));
if (routes.version !== 1 || JSON.stringify(routes.include) !== JSON.stringify(['/api/*', '/__relay', '/__upload', '/healthz'])) {
  throw new Error('Run the current production build before preparing Pages.');
}
await readFile(resolve(dist, 'index.html'));
if ((await readdir(dist)).some(name => /^(?:_worker\.js|\.env|\.dev\.vars)/.test(name))) {
  throw new Error('The Pages asset directory contains an unexpected runtime or environment file.');
}
const sqlFiles = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort();
if (!sqlFiles.length || sqlFiles.some(name => !/^\d+_[a-z0-9_-]+\.sql$/i.test(name))) {
  throw new Error('D1 migration files must use numeric prefixes.');
}

await mkdir(output, { recursive: true });
const release = await mkdtemp(join(output, values.check ? 'cloudflare-offline-' : 'cloudflare-staging-'));
const workerDir = join(release, 'worker');
const pagesDir = join(release, 'pages');
const workerConfig = join(workerDir, 'wrangler.json');
const pagesConfig = join(pagesDir, 'wrangler.json');
await Promise.all([
  mkdir(join(workerDir, 'bundle'), { recursive: true }),
  mkdir(join(workerDir, 'migrations'), { recursive: true }),
  mkdir(pagesDir),
]);

const api = {
  name: workerName,
  main: './bundle/worker.mjs',
  account_id: accountId,
  compatibility_date: compatibilityDate,
  compatibility_flags: ['nodejs_compat', 'enable_request_signal'],
  workers_dev: false,
  preview_urls: false,
  ...(turnstileSiteKey && { vars: { TURNSTILE_SITE_KEY: turnstileSiteKey } }),
  no_bundle: true,
  observability: {
    enabled: true,
    logs: { enabled: true, head_sampling_rate: 1 },
    traces: { enabled: true, head_sampling_rate: 0.05 },
  },
  d1_databases: [{ binding: 'DB', database_name: databaseName, database_id: databaseId, migrations_dir: './migrations' }],
  r2_buckets: [{ binding: 'REPORTS', bucket_name: bucketName }],
  durable_objects: {
    bindings: [
      { name: 'CHECK_IN', class_name: 'CheckIn' },
      { name: 'OPERATIONS', class_name: 'Operations' },
    ],
  },
  migrations: [{ tag: 'v1', new_sqlite_classes: ['CheckIn', 'Operations'] }],
};

const website = {
  name: pagesProject,
  compatibility_date: compatibilityDate,
  pages_build_output_dir: './dist',
  services: [{ binding: 'CERTIPREP_API', service: workerName }],
};

await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ['edge/worker.mjs'],
    outfile: join(workerDir, 'bundle', 'worker.mjs'),
    bundle: true,
    format: 'esm',
    target: 'es2024',
    platform: 'neutral',
    external: ['node:*', 'cloudflare:*'],
  }),
  cp(dist, join(pagesDir, 'dist'), { recursive: true }),
  cp(resolve(root, 'functions'), join(pagesDir, 'functions'), { recursive: true }),
  ...sqlFiles.map(file => cp(resolve(migrations, file), join(workerDir, 'migrations', file))),
  writeFile(workerConfig, JSON.stringify(api, null, 2) + '\n'),
  writeFile(pagesConfig, JSON.stringify(website, null, 2) + '\n'),
]);

console.log(JSON.stringify({
  mode: values.check ? 'offline-only' : 'staging',
  project,
  pagesProject,
  workerName,
  databaseName,
  bucketName,
  release,
  workerConfig,
  pagesConfig,
  pagesDir,
  migrations: sqlFiles,
}));
