// Pure activation-credential helpers. Persistence and atomic consumption belong to the caller.
export const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000;
export const ACTIVATION_MAX_ATTEMPTS = 5;

export function makeActivationRecord({ code, salt, now = Date.now(), hash }) {
  if (typeof code !== 'string' || !/^[a-f0-9]{18}$/.test(code)) throw new TypeError('Invalid activation code');
  if (typeof salt !== 'string' || !salt) throw new TypeError('Invalid activation salt');
  if (typeof hash !== 'function') throw new TypeError('A hash function is required');
  return {
    record: {
      activationSalt: salt,
      activationHash: hash(salt + ':' + code),
      activationExp: now + ACTIVATION_TTL_MS,
      activationAttempts: 0
    },
    expiresAt: now + ACTIVATION_TTL_MS
  };
}

function equalHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function verifyActivation(record, code, { now = Date.now(), hash } = {}) {
  if (!record || !record.activationHash || !record.activationSalt || !record.activationExp) {
    return { ok: false, reason: 'missing' };
  }
  if (record.activationExp <= now) return { ok: false, reason: 'expired' };
  const attempts = Number.isInteger(record.activationAttempts) ? record.activationAttempts : 0;
  if (attempts >= ACTIVATION_MAX_ATTEMPTS) return { ok: false, reason: 'locked', attempts };
  const validFormat = typeof code === 'string' && /^[a-f0-9]{18}$/.test(code);
  const candidate = validFormat && typeof hash === 'function' ? hash(record.activationSalt + ':' + code) : '';
  if (validFormat && equalHash(candidate, record.activationHash)) return { ok: true };
  const nextAttempts = attempts + 1;
  return { ok: false, reason: nextAttempts >= ACTIVATION_MAX_ATTEMPTS ? 'locked' : 'invalid', attempts: nextAttempts };
}
