import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { ACTIVATION_TTL_MS, makeActivationRecord, verifyActivation } from '../netlify/lib/staff-activation.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const code = 'a1b2c3d4e5f6071829';
const salt = 'test-salt';
const create = (now = 1_000_000) => makeActivationRecord({ code, salt, now, hash });

test('creates a salted hash and a 24-hour expiry without storing the raw code', () => {
  const { record, expiresAt } = create();
  assert.equal(record.activationHash, hash(salt + ':' + code));
  assert.equal(record.activationExp, 1_000_000 + ACTIVATION_TTL_MS);
  assert.equal(record.activationAttempts, 0);
  assert.equal('activationCode' in record, false);
});

test('accepts the correct activation code before expiry', () => {
  const { record } = create();
  assert.deepEqual(verifyActivation(record, code, { now: 1_000_001, hash }), { ok: true });
});

test('rejects expired activation credentials', () => {
  const { record } = create();
  assert.equal(verifyActivation(record, code, { now: record.activationExp, hash }).reason, 'expired');
});

test('rejects malformed and incorrect codes while counting attempts', () => {
  const { record } = create();
  assert.deepEqual(verifyActivation(record, 'not-a-code', { now: 1_000_001, hash }), { ok: false, reason: 'invalid', attempts: 1 });
  assert.deepEqual(verifyActivation(record, '000000000000000000', { now: 1_000_001, hash }), { ok: false, reason: 'invalid', attempts: 1 });
});

test('locks after five invalid attempts and does not allow another verification', () => {
  const { record } = create();
  const fifth = verifyActivation({ ...record, activationAttempts: 4 }, '000000000000000000', { now: 1_000_001, hash });
  assert.deepEqual(fifth, { ok: false, reason: 'locked', attempts: 5 });
  assert.deepEqual(verifyActivation({ ...record, activationAttempts: 5 }, code, { now: 1_000_001, hash }), { ok: false, reason: 'locked', attempts: 5 });
});

test('rejects a credential record that has already been removed', () => {
  assert.deepEqual(verifyActivation(null, code, { now: 1_000_001, hash }), { ok: false, reason: 'missing' });
});
