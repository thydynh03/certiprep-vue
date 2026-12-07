import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { mobileRelay } from './server/mobile-relay';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  server: { host: true },
  plugins: [react(), tailwindcss(), mobileRelay(), VitePWA({
    injectRegister: false,
    registerType: 'autoUpdate',
    includeAssets: ['icon.svg'],
    manifest: {
      name: 'CertiPrep VUE practice simulator', short_name: 'P | Sim', description: 'Practice simulator - not affiliated with Pearson VUE',
      start_url: '/', scope: '/', display: 'fullscreen', display_override: ['fullscreen', 'standalone'], background_color: '#ffffff', theme_color: '#0b4f8a',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
    },
    workbox: {
      // Exam UI and banks work offline; speed test, upload and the mobile relay always need the network.
      globPatterns: ['**/*.{js,css,html,svg,json,woff2}'],
      globIgnores: ['**/speedtest*'],
      maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      navigateFallback: '/index.html',
      navigateFallbackDenylist: [/^\/m\//, /^\/__/, /^\/speedtest/, /^\/relay/],
    },
  }), ...(process.env.HTTPS === '1' ? [basicSsl()] : []), {
    name: 'system-test-upload',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/__upload') return next();
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'POST') {
          res.writeHead(405, { Allow: 'POST' });
          res.end();
          return;
        }
        // Consume without storing uploaded data; cap requests at 10 MiB.
        let bytes = 0;
        req.setTimeout(30000, () => { if (!res.writableEnded) { res.writeHead(408); res.end(); } req.destroy(); });
        req.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 10 * 1024 * 1024 && !res.writableEnded) {
            res.writeHead(413); res.end();
          }
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ bytes }));
        });
        req.on('error', () => { if (!res.writableEnded) { res.writeHead(400); res.end(); } });
      });
    },
  }],
  test: { include: ['tests/**/*.test.ts'] },
});
