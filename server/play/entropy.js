// Hidden entropy for server runs: value `index` is the first four bytes of
// HMAC-SHA256(secret, index). The secret never leaves the server until the run has
// ended, so the future of a run cannot be computed from its rules and seeds.

import { createHmac, randomBytes } from 'node:crypto';

export const newSecret = () => randomBytes(32).toString('hex');

// { secret, at(index) } as Game expects. Values are made in blocks: one HMAC per index.
export function entropyFor(secret) {
  const key = Buffer.from(secret, 'hex');
  const buf = Buffer.alloc(4);
  return {
    secret,
    at(index) {
      buf.writeUInt32BE(index >>> 0);
      return createHmac('sha256', key).update(buf).digest().readUInt32BE(0);
    },
  };
}
