import type { Plugin } from 'vite';
import { networkInterfaces } from 'node:os';
import { pickLan } from './lan';

export function mobileRelay(): Plugin {
  return {
    name: 'mobile-checkin-lan',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/__lan') return next();
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(pickLan(networkInterfaces())));
      });
    },
  };
}
