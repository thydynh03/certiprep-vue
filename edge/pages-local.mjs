import { onRequest } from '../functions/[[path]].js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/') || ['/__relay', '/__upload', '/healthz'].includes(pathname)) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
