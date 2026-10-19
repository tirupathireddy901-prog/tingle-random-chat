import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGoogleToken } from '../worker/auth.js';
const b64 = b => Buffer.from(b).toString('base64url');
async function mint(payload, { kid = 'k1', tamper = false } = {}) {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid, alg: 'RS256', use: 'sig' };
  const h = b64(JSON.stringify({ alg: 'RS256', kid })), p = b64(JSON.stringify(payload));
  const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))).toString('base64url');
  return { token: h + '.' + (tamper ? b64(JSON.stringify({ ...payload, sub: 'evil' })) : p) + '.' + sig, keys: [jwk] };
}
const good = { iss: 'https://accounts.google.com', aud: 'cid', sub: '123', email: 'A@Gmail.com', email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600 };
test('valid Google token verifies', async () => {
  const { token, keys } = await mint(good);
  assert.deepEqual(await verifyGoogleToken(token, 'cid', { keys }), { sub: '123', email: 'a@gmail.com', exp: good.exp });
});
test('wrong audience, expired, tampered, unknown key and unverified email are rejected', async () => {
  let m = await mint(good); assert.equal(await verifyGoogleToken(m.token, 'other', { keys: m.keys }), null);
  m = await mint({ ...good, exp: 1 }); assert.equal(await verifyGoogleToken(m.token, 'cid', { keys: m.keys }), null);
  m = await mint(good, { tamper: true }); assert.equal(await verifyGoogleToken(m.token, 'cid', { keys: m.keys }), null);
  m = await mint(good); assert.equal(await verifyGoogleToken(m.token, 'cid', { keys: [{ ...m.keys[0], kid: 'zzz' }] }), null);
  m = await mint({ ...good, email_verified: false }); assert.equal(await verifyGoogleToken(m.token, 'cid', { keys: m.keys }), null);
  assert.equal(await verifyGoogleToken('garbage', 'cid', { keys: [] }), null);

  // Missing email_verified must be rejected.
  m = await mint(Object.fromEntries(
    Object.entries(good).filter(([k]) => k !== 'email_verified')
  ));
  assert.equal(await verifyGoogleToken(m.token, 'cid', { keys: m.keys }), null);

  // JWTs must contain exactly three segments.
  m = await mint(good);
  assert.equal(await verifyGoogleToken(m.token + '.extra', 'cid', { keys: m.keys }), null);
});
