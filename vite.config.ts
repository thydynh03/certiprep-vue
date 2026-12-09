import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { mobileRelay } from './server/mobile-relay';
import { createApi } from './server/runtime.mjs';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  server: { host: process.env.HTTPS === '1' ? true : '127.0.0.1' },
  plugins: [react(), tailwindcss(), mobileRelay(), VitePWA({
    injectRegister: false,
    registerType: 'autoUpdate',
    includeAssets: ['icon.svg', 'offline.html'],
    manifest: {
      name: 'CertiPrep VUE practice simulator', short_name: 'CertiPrep', description: 'Practice simulator - not affiliated with Pearson VUE',
      start_url: '/', scope: '/', display: 'fullscreen', display_override: ['fullscreen', 'standalone'], background_color: '#ffffff', theme_color: '#164f4a',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
    },
    workbox: {
      // Leave entry HTML out of the precache so returning tabs can fetch the current release.
      cleanupOutdatedCaches: true,
      inlineWorkboxRuntime: true,
      skipWaiting: true,
      clientsClaim: true,
      globPatterns: ['**/*.{js,css,html,svg,woff2}'],
      globIgnores: ['index.html', '**/speedtest*'],
      maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      navigateFallback: null,
      runtimeCaching: [
        {
          urlPattern: ({ request, url, sameOrigin }) => sameOrigin && request.mode === 'navigate'
            && (url.pathname === '/' || url.pathname === '/index.html'),
          handler: 'NetworkFirst',
          options: {
            cacheName: 'certiprep-home-v1',
            fetchOptions: { cache: 'no-cache' },
            cacheableResponse: { statuses: [200] },
            expiration: { maxEntries: 5, maxAgeSeconds: 7 * 24 * 60 * 60 },
            precacheFallback: { fallbackURL: '/offline.html' },
          },
        },
        {
          urlPattern: /^\/logos\/.*/i,
          handler: 'CacheFirst',
          options: {
            cacheName: 'certiprep-logos',
            expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
          },
        },
        {
          urlPattern: /^\/api\/exams$/i,
          handler: 'NetworkFirst',
          options: {
            cacheName: 'certiprep-exam-catalog',
            networkTimeoutSeconds: 3,
            expiration: { maxEntries: 5, maxAgeSeconds: 24 * 60 * 60 },
          },
        },
      ],
    },
  }), ...(process.env.HTTPS === '1' ? [basicSsl()] : []), {
    name: 'certiprep-api',
    async configureServer(server) {
      const api = await createApi();
      const stopRelay = server.httpServer ? api.attachRelay(server.httpServer) : undefined;
      server.httpServer?.once('close', () => { stopRelay?.(); api.close(); });
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0] ?? '/';
        if (!pathname.startsWith('/api/')) { next(); return; }
        void api.handle(req, res, pathname).catch(next);
      });
    },
  }, {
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
