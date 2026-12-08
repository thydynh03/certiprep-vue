import { createPasswordSecurity } from '../server/account-domain.mjs';
import { openEdgeLocal } from './edge-local.mjs';

const port = Number(process.argv[2]);
if (![4173, 4174].includes(port)) throw new Error('Use a dedicated Playwright port (4173 or 4174).');
const password = await createPasswordSecurity(work => work()).encodePassword('certiprep-browser-admin-fixture');
const runtime = await openEdgeLocal({ port, synthetic: true });
try {
  await runtime.db.prepare(`INSERT INTO users(id, email, display_name, password_hash, role, created_at)
    VALUES ('browser-admin', 'admin-browser@example.test', 'Browser Administrator', ?, 'admin', ?)`)
    .bind(password, Date.now()).run();
} catch (error) {
  await runtime.close();
  throw error;
}
console.log(`CertiPrep Edge browser fixture ready at ${runtime.origin}`);
const stop = () => { void runtime.close(); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
