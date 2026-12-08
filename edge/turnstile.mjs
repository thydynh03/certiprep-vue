const verificationUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function challengeError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function unavailable() {
  return challengeError(503, 'turnstile_unavailable', 'Verification is temporarily unavailable. Try again shortly.');
}

export function turnstileSiteKey(env) {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (Boolean(siteKey) !== Boolean(secret)) throw unavailable();
  return siteKey;
}

export async function verifyTurnstile(env, { token, action, hostname, ip }, send = (url, options) => fetch(url, options)) {
  if (!turnstileSiteKey(env)) return;
  if (typeof token !== 'string' || !token.length || token.length > 2048) {
    throw challengeError(403, 'turnstile_required', 'Complete the verification before submitting.');
  }
  const body = { secret: env.TURNSTILE_SECRET_KEY.trim(), response: token, ...(ip && { remoteip: ip }) };
  let result;
  try {
    const response = await send(verificationUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      redirect: 'manual', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.warn('Turnstile verification HTTP error', { status: response.status });
      throw unavailable();
    }
    result = await response.json();
  } catch (error) {
    if (error?.code !== 'turnstile_unavailable') {
      console.warn('Turnstile verification request failed', { type: error?.name });
    }
    throw unavailable();
  }
  if (!result || typeof result.success !== 'boolean') throw unavailable();
  if (result.success && result.action === action && result.hostname === hostname) return;
  const errors = result['error-codes'];
  if (Array.isArray(errors) && errors.some(code => ['internal-error', 'invalid-input-secret', 'missing-input-secret'].includes(code))) {
    throw unavailable();
  }
  throw challengeError(403, 'turnstile_invalid', 'Verification expired or failed. Complete a new check and try again.');
}
