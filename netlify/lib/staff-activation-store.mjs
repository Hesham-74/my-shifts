import { timingSafeEqual } from 'node:crypto';

// Neon-backed activation credentials. Conditional DELETE is the single-use gate:
// concurrent requests may read the same row, but only one can delete and receive it.
export function createActivationStore(sql) {
  if (typeof sql !== 'function') throw new TypeError('A Neon SQL client is required');

  return {
    async issue(companyId, staffKey, record) {
      await sql`INSERT INTO public.staff_activation_codes
        (company_id, staff_key, code_hash, salt, expires_at, attempts)
        VALUES (${companyId}, ${staffKey}, ${record.activationHash},
          ${record.activationSalt}, to_timestamp(${record.activationExp} / 1000.0), 0)
        ON CONFLICT (company_id, staff_key) DO UPDATE SET
          code_hash = EXCLUDED.code_hash,
          salt = EXCLUDED.salt,
          expires_at = EXCLUDED.expires_at,
          attempts = 0,
          created_at = now()`;
    },

    async consume(companyId, staffKey, code, hash) {
      const rows = await sql`SELECT code_hash, salt, expires_at, attempts
        FROM public.staff_activation_codes
        WHERE company_id = ${companyId} AND staff_key = ${staffKey}
        LIMIT 1`;
      const row = rows[0];
      if (!row) return { ok: false, reason: 'missing' };

      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await sql`DELETE FROM public.staff_activation_codes
          WHERE company_id = ${companyId} AND staff_key = ${staffKey}
            AND expires_at <= now()`;
        return { ok: false, reason: 'expired' };
      }
      if (Number(row.attempts) >= 5) return { ok: false, reason: 'locked' };

      const validFormat = typeof code === 'string' && /^[a-f0-9]{18}$/.test(code);
      const candidate = validFormat ? hash(row.salt + ':' + code) : '';
      const stored = String(row.code_hash || '');
      const a = /^[a-f0-9]{64}$/i.test(candidate) ? Buffer.from(candidate, 'hex') : Buffer.alloc(0);
      const b = /^[a-f0-9]{64}$/i.test(stored) ? Buffer.from(stored, 'hex') : Buffer.alloc(0);
      if (a.length === 32 && b.length === 32 && timingSafeEqual(a, b)) {
        const consumed = await sql`DELETE FROM public.staff_activation_codes
          WHERE company_id = ${companyId} AND staff_key = ${staffKey}
            AND code_hash = ${stored}
            AND expires_at > now() AND attempts < 5
          RETURNING staff_key`;
        return consumed.length === 1 ? { ok: true } : { ok: false, reason: 'missing' };
      }

      const updated = await sql`UPDATE public.staff_activation_codes
        SET attempts = attempts + 1
        WHERE company_id = ${companyId} AND staff_key = ${staffKey}
          AND expires_at > now() AND attempts < 5
        RETURNING attempts`;
      if (!updated.length) return { ok: false, reason: 'locked' };
      const attempts = Number(updated[0].attempts);
      return { ok: false, reason: attempts >= 5 ? 'locked' : 'invalid', attempts };
    }
  };
}
