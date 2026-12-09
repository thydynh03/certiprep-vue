import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

// Keep the local bindings and persistence paths compatible with existing fixtures.
export function createLocalMiniflare(options, resourcePersistencePath) {
  return new Miniflare({ ...convertV4MiniflareOptions(options), resourcePersistencePath });
}
