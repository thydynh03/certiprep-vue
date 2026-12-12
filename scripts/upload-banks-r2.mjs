import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const examsDir = join(repoRoot, 'src', 'data', 'exams');
const manifestPath = join(examsDir, 'imported-manifest.json');

const args = process.argv.slice(2);
const readArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const bucket = readArg('--bucket', process.env.CERTIPREP_R2_BUCKET || 'certiprep-reports');
const remote = args.includes('--remote');
const dryRun = args.includes('--dry-run');
const prefix = readArg('--prefix', 'banks');
const only = readArg('--only', '');
const targetIds = only ? new Set(only.split(',').map(s => s.trim()).filter(Boolean)) : null;

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const entries = targetIds ? manifest.filter(m => targetIds.has(m.id)) : manifest;

console.log(`Uploading ${entries.length} exam bank(s) to R2 bucket "${bucket}" (${remote ? 'remote' : 'local'}) under "${prefix}/"`);

const wranglerCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
let ok = 0;
let failed = 0;

for (const entry of entries) {
  const file = join(examsDir, `${entry.id}.json`);
  const key = `${prefix}/${entry.id}.json`;
  const cmdArgs = ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, `--file=${file}`, '--content-type=application/json', remote ? '--remote' : '--local'];
  if (dryRun) {
    console.log('[dry-run]', wranglerCmd, cmdArgs.join(' '));
    ok++;
    continue;
  }
  const result = spawnSync(wranglerCmd, cmdArgs, { cwd: repoRoot, stdio: 'inherit' });
  if (result.status === 0) {
    ok++;
  } else {
    failed++;
    console.error(`Failed to upload ${key} (exit ${result.status})`);
  }
}

console.log(`Done: ${ok} succeeded, ${failed} failed.`);
if (failed > 0) process.exit(1);
