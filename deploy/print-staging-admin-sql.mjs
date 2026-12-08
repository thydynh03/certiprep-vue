import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { 'user-id': { type: 'string' } } });
const userId = values['user-id'];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
if (!uuid.test(userId ?? '')) throw new Error('Pass the UUID returned by the authenticated staging session.');

// The validated identifier cannot alter the SQL. Restrict bootstrap to the staged
// fixture address and only use it on a database without an active administrator.
console.log(`
UPDATE users SET role = 'admin'
WHERE id = '${userId}' AND status = 'active' AND role = 'candidate'
  AND email GLOB 'admin-staging-*@example.test'
  AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND status = 'active');

INSERT INTO audit_log (at, actor_id, action, target_id, outcome, detail_json)
SELECT CAST(strftime('%s','now') AS INTEGER) * 1000, id, 'admin.bootstrapped', id, 'success',
  '{"previousRole":"candidate","role":"admin"}'
FROM users WHERE id = '${userId}' AND changes() = 1;

DELETE FROM sessions WHERE user_id = '${userId}' AND changes() = 1;

SELECT COUNT(*) AS active_staging_admins FROM users
WHERE id = '${userId}' AND role = 'admin' AND status = 'active';
`.trim());
