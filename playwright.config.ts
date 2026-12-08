import { defineConfig } from '@playwright/test';

const channel = process.env.CERTIPREP_BROWSER_CHANNEL || undefined;
const edge = process.env.CERTIPREP_BROWSER_RUNTIME === 'edge';

function browserServerEnv(postgresUrl?: string) {
  return {
    CERTIPREP_DB: ':memory:',
    CERTIPREP_POSTGRES_URL: postgresUrl ?? '',
    CERTIPREP_BROWSER_TEST: '1',
  };
}

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173', channel, headless: true, viewport: { width: 1366, height: 900 },
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: edge ? [4173, 4174].map(port => ({
    command: `node scripts/edge-browser-server.mjs ${port}`,
    wait: { stdout: /CertiPrep Edge browser fixture ready/ },
    reuseExistingServer: false, timeout: 60_000,
  })) : [
    { command: 'npm run build && npm start', url: 'http://127.0.0.1:4173/healthz', reuseExistingServer: false, env: { PORT: '4173', ...browserServerEnv(process.env.CERTIPREP_BROWSER_POSTGRES_PROD_URL) }, timeout: 120_000 },
    { command: 'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort', url: 'http://127.0.0.1:4174', reuseExistingServer: false, env: browserServerEnv(process.env.CERTIPREP_BROWSER_POSTGRES_DEV_URL) },
  ],
});
