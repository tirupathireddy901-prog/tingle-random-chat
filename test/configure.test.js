import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv, build, applyVars, headersFor } from '../scripts/configure.mjs';
const G = 'g1.apps.googleusercontent.com';
test('parseEnv ignores comments and quotes', () => assert.deepEqual(parseEnv('# x\nA=1\nB="two"\n'), { A: '1', B: 'two' }));
test('configure rejects insecure production ws, missing origins and missing Google client id', () => {
  assert.equal(build({ WS_URL: 'ws://example.com', ALLOWED_ORIGINS: 'https://a.app', GOOGLE_CLIENT_ID: G }).errors.length, 1);
  assert.equal(build({ WS_URL: 'wss://x.workers.dev', GOOGLE_CLIENT_ID: G }).errors.length, 1);
  assert.equal(build({ WS_URL: 'wss://x.workers.dev', ALLOWED_ORIGINS: 'https://a.app' }).errors.length, 1);
  assert.equal(build({ WS_URL: 'ws://localhost:8787', ALLOWED_ORIGINS: 'http://localhost:8080', REQUIRE_LOGIN: '0' }).errors.length, 0);
});
test('contact email and client id are validated and published to the browser config', () => {
  assert.equal(build({ WS_URL: 'wss://x', ALLOWED_ORIGINS: 'a', GOOGLE_CLIENT_ID: G, CONTACT_EMAIL: 'nope' }).errors.length, 1);
  const r = build({ WS_URL: 'wss://x', ALLOWED_ORIGINS: 'a', GOOGLE_CLIENT_ID: G, CONTACT_EMAIL: 'me@gmail.com' });
  assert.equal(r.errors.length, 0); assert.ok(r.configJs.includes('"CONTACT_EMAIL": "me@gmail.com"')); assert.ok(r.vars.includes('GOOGLE_CLIENT_ID'));
  assert.ok(!r.configJs.includes('ADMIN'));
});
test('TURN needs credentials; ICE list built', () => {
  const base = { WS_URL: 'wss://x', ALLOWED_ORIGINS: 'a', REQUIRE_LOGIN: '0' };
  assert.equal(build({ ...base, TURN_URL: 'turn:t:3478' }).errors.length, 1);
  assert.equal(build({ ...base, TURN_URL: 'turn:t', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'c' }).configJs.includes('"credential": "c"'), true);
});
test('security headers pin the websocket host and forbid framing', () => {
  const h = headersFor('wss://tingle.me.workers.dev');
  assert.ok(h.includes('connect-src \'self\' wss://tingle.me.workers.dev')); assert.ok(h.includes("frame-ancestors 'none'")); assert.ok(h.includes('display-capture=()'));
});
test('applyVars replaces only the marked block', () => {
  const out = applyVars('a\n# BEGIN VARS x\nold\n# END VARS\nz', 'NEW = 1');
  assert.equal(out, 'a\n# BEGIN VARS x\nNEW = 1\n# END VARS\nz');
});
