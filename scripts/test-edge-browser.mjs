import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cli = require.resolve('@playwright/test/cli');
const child = spawn(process.execPath, [
  cli, 'test', '--workers=2', '--output=test-results/edge-browser', ...process.argv.slice(2),
], {
  env: { ...process.env, CERTIPREP_BROWSER_RUNTIME: 'edge' },
  stdio: 'inherit',
});
process.exitCode = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', code => resolve(code ?? 1));
});
