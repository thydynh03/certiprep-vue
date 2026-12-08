import assert from 'node:assert/strict';
import { test } from 'node:test';
import { turnstileSiteKey, verifyTurnstile } from '../edge/turnstile.mjs';
import { openEdgeLocal } from '../scripts/edge-local.mjs';

const config = { TURNSTILE_SITE_KEY: 'fixture-visible-site', TURNSTILE_SECRET_KEY: 'fixture-private-validation' };
const proof = { token: 'synthetic-proof', action: 'register', hostname: 'certiprep.pages.dev', ip: '198.51.100.1' };

test('Turnstile checks successful proof, action, hostname and failure responses', async () => {
  assert.equal(turnstileSiteKey(config), config.TURNSTILE_SITE_KEY);
  assert.throws(() => turnstileSiteKey({ TURNSTILE_SITE_KEY: config.TURNSTILE_SITE_KEY }), { status: 503 });
  const send = (result, status) => async (url, options) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.equal(options.redirect, 'manual');
    assert.deepEqual(JSON.parse(options.body), {
      response: proof.token, secret: config.TURNSTILE_SECRET_KEY, remoteip: proof.ip,
    });
    return Response.json(result, { status });
  };

  await verifyTurnstile(config, proof, send({ success: true, action: proof.action, hostname: proof.hostname }));
  await assert.rejects(verifyTurnstile(config, proof, send({ success: true, action: 'login', hostname: proof.hostname })), { status: 403 });
  await assert.rejects(verifyTurnstile(config, proof, send({ success: true, action: proof.action, hostname: 'example.test' })), { status: 403 });
  await assert.rejects(verifyTurnstile(config, proof, send({ success: false, 'error-codes': ['timeout-or-duplicate'] })), { code: 'turnstile_invalid' });
  await assert.rejects(verifyTurnstile(config, proof, send({}, 302)), { code: 'turnstile_unavailable' });
  await assert.rejects(verifyTurnstile(config, proof, send({}, 502)), { code: 'turnstile_unavailable' });
  await assert.rejects(verifyTurnstile(config, { ...proof, token: 'x'.repeat(2049) }, () => assert.fail('Vendor called for oversized token')), { code: 'turnstile_required' });
  await verifyTurnstile({}, proof, () => assert.fail('Vendor called without widget configuration'));
});

test('configured Edge worker blocks signup and login without proof and exposes only the site key', { timeout: 15000 }, async t => {
  const runtime = await openEdgeLocal({ synthetic: true, assets: false, turnstile: {
    siteKey: config.TURNSTILE_SITE_KEY, secretKey: config.TURNSTILE_SECRET_KEY,
  } });
  t.after(() => runtime.close());
  const session = await fetch(runtime.origin + '/api/auth/session');
  assert.deepEqual(await session.json(), { user: null, turnstileSiteKey: config.TURNSTILE_SITE_KEY });
  for (const action of ['register', 'login']) {
    const result = await fetch(runtime.origin + '/api/auth/' + action, {
      method: 'POST', headers: { Origin: runtime.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bot@example.test', password: 'private-test-fixture', displayName: 'Fixture Bot' }),
    });
    assert.equal(result.status, 403);
    assert.equal((await result.json()).code, 'turnstile_required');
  }
  assert.equal(await runtime.db.prepare('SELECT COUNT(*) FROM users').first('COUNT(*)'), 0);
});
