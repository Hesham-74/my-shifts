import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createActivationStore } from '../netlify/lib/staff-activation-store.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const code = 'a1b2c3d4e5f6071829';

function fakeNeon() {
  const rows = new Map();
  const key = (company, staff) => company + ':' + staff;
  const sql = async (parts, ...values) => {
    const query = parts.join('?').replace(/\s+/g, ' ').trim().toUpperCase();
    if (query.startsWith('INSERT INTO PUBLIC.STAFF_ACTIVATION_CODES')) {
      const [company, staff, codeHash, salt, expirySeconds] = values;
      rows.set(key(company, staff), { company_id: company, staff_key: staff, code_hash: codeHash, salt, expires_at: new Date(Number(expirySeconds) * 1000), attempts: 0 });
      return [];
    }
    const [company, staff] = values;
    const id = key(company, staff);
    if (query.startsWith('SELECT CODE_HASH')) {
      const row = rows.get(id);
      return row ? [{ ...row }] : [];
    }
    if (query.startsWith('DELETE FROM PUBLIC.STAFF_ACTIVATION_CODES')) {
      const row = rows.get(id);
      if (!row) return [];
      if (query.includes('EXPIRES_AT <= NOW()')) {
        if (row.expires_at.getTime() <= Date.now()) rows.delete(id);
        return [];
      }
      const codeHash = values[2];
      if (row.code_hash === codeHash && row.expires_at.getTime() > Date.now() && row.attempts < 5) {
        rows.delete(id);
        return [{ staff_key: staff }];
      }
      return [];
    }
    if (query.startsWith('UPDATE PUBLIC.STAFF_ACTIVATION_CODES')) {
      const row = rows.get(id);
      if (!row || row.expires_at.getTime() <= Date.now() || row.attempts >= 5) return [];
      row.attempts += 1;
      return [{ attempts: row.attempts }];
    }
    throw new Error('Unexpected SQL in test: ' + query);
  };
  return { sql, rows };
}

test('only one of two concurrent requests can consume the same activation code', async () => {
  const { sql, rows } = fakeNeon();
  const store = createActivationStore(sql);
  const record = { activationHash: hash('salt:' + code), activationSalt: 'salt', activationExp: Date.now() + 60_000 };
  await store.issue('company-a', 'staff-1', record);
  const results = await Promise.all([
    store.consume('company-a', 'staff-1', code, hash),
    store.consume('company-a', 'staff-1', code, hash)
  ]);
  assert.equal(results.filter((x) => x.ok).length, 1);
  assert.equal(rows.size, 0);
});

test('wrong codes increment attempts atomically and lock at five', async () => {
  const { sql } = fakeNeon();
  const store = createActivationStore(sql);
  await store.issue('company-a', 'staff-1', {
    activationHash: hash('salt:' + code), activationSalt: 'salt', activationExp: Date.now() + 60_000
  });
  for (let i = 1; i <= 5; i++) {
    const result = await store.consume('company-a', 'staff-1', '000000000000000000', hash);
    assert.equal(result.reason, i === 5 ? 'locked' : 'invalid');
    assert.equal(result.attempts, i);
  }
  assert.equal((await store.consume('company-a', 'staff-1', code, hash)).reason, 'locked');
});

test('activation credentials are isolated by company and staff key', async () => {
  const { sql } = fakeNeon();
  const store = createActivationStore(sql);
  await store.issue('company-a', 'staff-1', {
    activationHash: hash('salt:' + code), activationSalt: 'salt', activationExp: Date.now() + 60_000
  });
  assert.equal((await store.consume('company-b', 'staff-1', code, hash)).reason, 'missing');
  assert.equal((await store.consume('company-a', 'staff-2', code, hash)).reason, 'missing');
  assert.deepEqual(await store.consume('company-a', 'staff-1', code, hash), { ok: true });
});
