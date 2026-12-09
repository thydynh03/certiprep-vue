import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { openAccounts } from './accounts.mjs';
import { openAdministration } from './admin.mjs';
import { createPostgresPool } from './postgres-db.mjs';

async function promptPassword() {
  if (!process.stdin.isTTY) throw new Error('Run in a terminal or supply CERTIPREP_ADMIN_PASSWORD through your secret manager.');
  const silentOutput = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const prompt = createInterface({ input: process.stdin, output: silentOutput, terminal: true });
  try {
    process.stderr.write('Administrator password: ');
    const password = await prompt.question('');
    process.stderr.write('\nConfirm password: ');
    if (password !== await prompt.question('')) throw new Error('Passwords do not match.');
    return password;
  } finally {
    prompt.close();
    process.stderr.write('\n');
  }
}

async function main() {
  const [, , argument, ...rest] = process.argv;
  const promote = argument === '--promote-existing';
  const [email, ...nameParts] = promote ? rest : [argument, ...rest];
  if (promote && (!email || nameParts.length)) throw new Error('Usage: node server/bootstrap-admin.mjs --promote-existing <email>');
  if (!promote && (!email || !nameParts.length || email.startsWith('-'))) throw new Error('Usage: node server/bootstrap-admin.mjs <email> <name>');
  const password = promote ? undefined : process.env.CERTIPREP_ADMIN_PASSWORD ?? await promptPassword();
  const defaultPath = fileURLToPath(new URL('../data/certiprep.sqlite', import.meta.url));
  let administration;
  let accounts;
  let pool;
  const options = { onAuth: ({ action, userId }, client) => administration.record({ action, actorId: userId, targetId: userId, outcome: 'success' }, client) };
  try {
    if (process.env.CERTIPREP_POSTGRES_URL) {
      const [{ openPostgresAccounts }, { openPostgresAdministration }] = await Promise.all([import('./postgres-accounts.mjs'), import('./postgres-admin.mjs')]);
      pool = createPostgresPool(process.env.CERTIPREP_POSTGRES_URL);
      administration = openPostgresAdministration(pool);
      accounts = openPostgresAccounts(pool, options);
    } else {
      accounts = openAccounts(process.env.CERTIPREP_DB || defaultPath, options);
      administration = openAdministration(accounts.db);
    }
    const user = promote ? await administration.promoteLocal(email) : await accounts.bootstrapAdmin({ email, displayName: nameParts.join(' '), password });
    console.log(`Administrator ready for ${user.email}.`);
  } finally {
    accounts?.close();
    await pool?.end();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
