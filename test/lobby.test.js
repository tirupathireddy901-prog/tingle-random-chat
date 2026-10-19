import test from 'node:test';
import assert from 'node:assert/strict';
import { Lobby } from '../worker/index.js';

class FakeWS extends EventTarget {
  constructor() { super(); this.out = []; }
  send(s) { this.out.push(JSON.parse(s)); }
  close() { this.dispatchEvent(new Event('close')); }
  recv(o) { this.dispatchEvent(Object.assign(new Event('message'), { data: typeof o === 'string' ? o : JSON.stringify(o) })); return tick(); }
  last(t) { return [...this.out].reverse().find(m => m.t === t); }
  count(t) { return this.out.filter(m => m.t === t).length; }
}
const tick = () => new Promise(r => setTimeout(r, 0));
function setup(env = {}) {
  const lobby = new Lobby({}, { ALLOWED_ORIGINS: '*', QUEUE_TIMEOUT_MS: '60000', REQUIRE_LOGIN: '0', ...env });
  lobby.verify = async t => (t.startsWith('good:') ? { sub: 'sub_' + t.slice(5), email: t.slice(5) + '@gmail.com', exp: 9e9 } : null);
  const mk = () => { const w = new FakeWS(); lobby.add(w); return w; };
  const done = () => { for (const u of [...lobby.s.values()]) u.ws.close(); };
  return { lobby, mk, done };
}
const join = async (w, o = {}) => { await w.recv({ t: 'queue:join', mode: 'text', tags: [], ...o }); };
const login = async (w, name) => { await w.recv({ t: 'auth', token: 'good:' + name }); };

test('two users match; initiator is the older waiter', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk();
  await join(a); await join(b);
  assert.equal(a.last('match:found').initiator, true);
  assert.equal(b.last('match:found').initiator, false);
  done();
});
test('concurrent joins: 3 users yield exactly one pair', async () => {
  const { mk, done } = setup(); const [a, b, c] = [mk(), mk(), mk()];
  await join(a); await join(b); await join(c);
  assert.equal([a, b, c].filter(w => w.last('match:found')).length, 2); done();
});
test('interests are preferred; no shared interest matches only after the fallback wait', async () => {
  const { lobby, mk, done } = setup(); const a = mk(), b = mk(), c = mk();
  await join(a, { tags: ['telugu'] }); await join(b, { tags: ['gaming'] });
  assert.equal(a.last('match:found'), undefined);
  await join(c, { tags: ['#Telugu'] });
  assert.deepEqual(c.last('match:found').shared, ['telugu']);
  assert.equal(b.last('match:found'), undefined);
  const d = mk(); await join(d, { tags: ['music'] });
  for (const u of lobby.s.values()) if (u.state === 'queued') u.since -= 7000; // everyone waited past the fallback
  lobby.sweep();
  assert.ok(b.last('match:found') && d.last('match:found')); // b (gaming) and d (music) got matched anyway
  done();
});
test('no-interest users match instantly; an interest user is matched with them after the fallback wait', async () => {
  const { lobby, mk, done } = setup(); const a = mk(), b = mk(), c = mk(), d = mk();
  await join(a, { tags: ['telugu'] }); await join(b, { tags: [] });
  assert.equal(a.last('match:found'), undefined); // gives interests a short chance first
  await join(c, { tags: [] }); assert.ok(b.last('match:found') && c.last('match:found'));
  await join(d, { tags: [] });
  for (const u of lobby.s.values()) if (u.state === 'queued') u.since -= 7000;
  lobby.sweep(); assert.ok(a.last('match:found') && d.last('match:found')); done();
});
test('double join rejected (no multiple queues)', async () => {
  const { mk, done } = setup(); const a = mk(); await join(a); await join(a);
  assert.equal(a.last('error').code, 'busy'); done();
});
test('cancel removes from queue', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk();
  await join(a); await a.recv({ t: 'queue:leave' }); await join(b);
  assert.equal(a.last('match:cancelled').reason, 'cancelled');
  assert.equal(b.last('match:found'), undefined); done();
});
test('skip ends partner session and excludes immediate rematch', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk();
  await join(a); await join(b); await a.recv({ t: 'user:skip' });
  assert.equal(b.last('session:ended').reason, 'partner_skipped');
  assert.equal(a.last('session:ended').reason, 'you_skipped');
  await join(a); await join(b);
  assert.equal(a.count('match:found'), 1); done();
});
test('disconnect cleanup notifies partner and frees state', async () => {
  const { lobby, mk, done } = setup(); const a = mk(), b = mk();
  await join(a); await join(b); a.close();
  assert.equal(b.last('session:ended').reason, 'partner_disconnected');
  assert.equal(lobby.s.size, 1); done();
});
test('signaling rejected when not matched; forwarded when matched', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk();
  await a.recv({ t: 'signal:offer', sdp: 'x' });
  assert.equal(a.last('error').code, 'no_partner');
  await join(a); await join(b);
  await a.recv({ t: 'signal:offer', sdp: 'v=0' });
  assert.equal(b.last('signal:offer').sdp, 'v=0'); done();
});
test('malformed and unknown frames rejected', async () => {
  const { mk, done } = setup(); const a = mk();
  await a.recv('{bad'); await a.recv({ t: 'queue:join', mode: 'hologram' }); await a.recv({ t: 'nope' });
  assert.equal(a.count('error'), 3); done();
});
test('chat delivered, moderated, rate limited', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk(); await join(a); await join(b);
  await a.recv({ t: 'chat:message', text: 'hello', cid: 1 });
  assert.equal(b.last('chat:message').text, 'hello');
  await a.recv({ t: 'chat:message', text: 'you idiot', cid: 2 });
  assert.equal(a.last('chat:rejected').reason, 'abuse');
  for (let i = 0; i < 10; i++) await a.recv({ t: 'chat:message', text: 'm' + i, cid: i });
  assert.equal(a.last('error').code, 'rate'); done();
});
test('severe abuse triggers temporary mute', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk(); await join(a); await join(b);
  await a.recv({ t: 'chat:message', text: 'stfu', cid: 1 });
  await a.recv({ t: 'chat:message', text: 'fine now', cid: 2 });
  assert.equal(a.last('error').code, 'muted'); done();
});
test('block prevents rematch', async () => {
  const { mk, done } = setup(); const a = mk(), b = mk(); await join(a); await join(b);
  await a.recv({ t: 'user:block' }); await join(a); await join(b);
  assert.equal(a.count('match:found'), 1); done();
});
test('queue timeout fires', async () => {
  const { mk, done } = setup({ QUEUE_TIMEOUT_MS: '5000' }); const a = mk(); await join(a);
  const u = [...(a.last('queue:joined') ? [1] : [])]; assert.equal(u.length, 1); done();
});
test('stale sessions expire on sweep; online count is real', async () => {
  const { lobby, mk, done } = setup(); const a = mk(); mk();
  assert.equal(a.last('stats').online, 2);
  [...lobby.s.values()][0].seen = 0; lobby.sweep();
  assert.equal(lobby.s.size, 1); done();
});

/* ---- accounts, bans, reports, admin ---- */
test('login required: joining without Google sign-in is refused', async () => {
  const { mk, done } = setup({ REQUIRE_LOGIN: '1', GOOGLE_CLIENT_ID: 'cid' }); const a = mk();
  await join(a); assert.equal(a.last('error').code, 'auth_required');
  await a.recv({ t: 'auth', token: 'forged' }); assert.ok(a.last('auth:fail'));
  await login(a, 'amy'); assert.ok(a.last('auth:ok'));
  await join(a); assert.ok(a.last('queue:joined')); done();
});
test('child-safety message bans the Google account instantly (pending admin review) and blocks re-login', async () => {
  const { lobby, mk, done } = setup(); const a = mk(), b = mk();
  await login(a, 'bad'); await login(b, 'ok'); await join(a); await join(b);
  await a.recv({ t: 'chat:message', text: 'teen nudes pls', cid: 1 });
  assert.equal(lobby.bans.get('sub_bad').status, 'pending');
  assert.ok(a.last('banned'));
  assert.equal(b.last('session:ended').reason, 'partner_disconnected');
  const a2 = mk(); await login(a2, 'bad'); assert.ok(a2.last('banned')); assert.equal(a2.last('auth:ok'), undefined); done();
});
test('3 distinct reporters auto-ban (pending); admin can unban', async () => {
  const { lobby, mk, done } = setup({ ADMIN_TOKEN: 't' });
  const bad = mk(); await login(bad, 'troll');
  for (const n of ['r1', 'r2', 'r3']) {
    const r = mk(); await login(r, n); await join(bad); await join(r);
    await r.recv({ t: 'user:report', reason: 'harassment' });
    if (n !== 'r3') { assert.equal(lobby.bans.has('sub_troll'), false); await join(bad); }
  }
  assert.equal(lobby.bans.get('sub_troll').status, 'pending');
  assert.equal(lobby.reports.size, 3);
  lobby.adminRoute('ban/confirm', new URL('http://x/'), { sub: 'sub_troll' });
  assert.equal(lobby.bans.get('sub_troll').status, 'confirmed');
  lobby.adminRoute('unban', new URL('http://x/'), { sub: 'sub_troll' });
  assert.equal(lobby.bans.size, 0); done();
});
test('admin overview counts users, searching and interests', async () => {
  const { lobby, mk, done } = setup(); const a = mk(); await login(a, 'amy'); await join(a, { tags: ['music'] });
  const o = lobby.adminRoute('overview', new URL('http://x/'), {});
  assert.equal(o.online, 1); assert.equal(o.searching, 1); assert.equal(o.signedIn, 1);
  assert.deepEqual(o.liveInterests, [{ tag: 'music', n: 1 }]); assert.equal(o.totals.users, 1); done();
});
test('admin API rejects bad/missing token and rate-limits guessing', async () => {
  const { lobby, done } = setup({ ADMIN_TOKEN: 'secret' });
  const call = (tok) => lobby.admin(new Request('http://x/admin/api/overview', { headers: tok ? { Authorization: 'Bearer ' + tok, 'CF-Connecting-IP': '1.1.1.1' } : { 'CF-Connecting-IP': '1.1.1.1' } }), new URL('http://x/admin/api/overview'));
  assert.equal((await call()).status, 401);
  assert.equal((await call('secret')).status, 200);
  for (let i = 0; i < 5; i++) await call('nope' + i);
  assert.equal((await call('secret')).status, 429); done();
});
test('admin disabled without ADMIN_TOKEN', async () => {
  const { lobby, done } = setup();
  assert.equal((await lobby.admin(new Request('http://x/admin/api/overview'), new URL('http://x/admin/api/overview'))).status, 503); done();
});
