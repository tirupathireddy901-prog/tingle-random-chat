import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTags, compatible, findMatch, checkMessage, TokenBucket, parseFrame, validateConfig, LIMITS } from '../worker/logic.js';
const U = (id, o = {}) => ({ id, mode: 'text', tags: [], since: 0, blocked: new Set(), skipped: new Map(), ...o });

test('hashtag normalization', () => {
  assert.deepEqual(normalizeTags([' #Telugu ', 'telugu', '##Music!', 'a', 5, 'x'.repeat(30)]), ['telugu', 'music']);
  assert.equal(normalizeTags(Array.from({ length: 20 }, (_, i) => 'tag' + i)).length, LIMITS.MAX_TAGS);
});
test('self match prevented', () => { const a = U('a'); assert.equal(compatible(a, a), false); });
test('shared tag matches, different tags wait for the fallback', () => {
  const now = 100000;
  assert.equal(compatible(U('a', { tags: ['telugu'], since: now }), U('b', { tags: ['telugu', 'music'], since: now }), now), true);
  assert.equal(compatible(U('a', { tags: ['telugu'], since: now }), U('b', { tags: ['gaming'], since: now }), now), false);
});
test('mode mismatch rejected', () => assert.equal(compatible(U('a', { mode: 'video' }), U('b')), false));
test('no-tag users match each other (random)', () => assert.equal(compatible(U('a'), U('b')), true));
test('fallback to anyone after the wait, even with different interests', () => {
  const now = 100000;
  const a = U('a', { tags: ['x'], since: now - 1000 }), b = U('b', { tags: ['y'], since: now - 1000 });
  assert.equal(compatible(a, b, now), false);
  a.since = b.since = now - LIMITS.FALLBACK_MS - 1;
  assert.equal(compatible(a, b, now), true);
  assert.equal(compatible(U('c', { tags: ['x'], since: now - LIMITS.FALLBACK_MS - 1 }), U('d', { since: now }), now), true); // waiter + tag-less newcomer
});
test('blocked and recently skipped excluded', () => {
  const a = U('a'), b = U('b'); a.blocked.add('b');
  assert.equal(compatible(a, b), false);
  const c = U('c'), d = U('d'); c.skipped.set('d', Date.now() + 1000);
  assert.equal(compatible(c, d), false);
  c.skipped.set('d', Date.now() - 1);
  assert.equal(compatible(c, d), true);
});
test('findMatch prefers most shared tags', () => {
  const u = U('u', { tags: ['a', 'b'], since: Date.now() });
  assert.equal(findMatch(u, [U('x', { tags: ['a'], since: Date.now() }), U('y', { tags: ['a', 'b'], since: Date.now() })]).id, 'y');
});

test('abuse: exact-token, obfuscation, spaced letters, no substring false positive', () => {
  assert.equal(checkMessage('you are an idiot').reason, 'abuse');
  assert.equal(checkMessage('1d1ooot').reason, 'abuse');
  assert.equal(checkMessage('f u c k you').sev, 2);
  assert.equal(checkMessage('motherfucker').sev, 2);
  assert.equal(checkMessage('idiomatic phrase').ok, true);
  assert.equal(checkMessage('I will pass the class').ok, true);   // "ass" inside words is fine
  assert.equal(checkMessage('as soon as possible').ok, true);
});
test('Hindi / Telugu transliterated abuse', () => {
  assert.equal(checkMessage('nuvvu lanjakoduku').sev, 2);
  assert.equal(checkMessage('chutiyaaa').sev, 2);
});
test('sexual content blocked', () => {
  assert.equal(checkMessage('send nudes').reason, 'sexual');
  assert.equal(checkMessage('wanna have s e x').reason, 'sexual');
  assert.equal(checkMessage('porn?').sev, 2);
  assert.equal(checkMessage('what music do you like').ok, true);
});
test('child safety: minor wording or under-18 age + sexual wording = severity 3', () => {
  assert.equal(checkMessage('teen porn').sev, 3);
  assert.equal(checkMessage('i am 15 want sex').reason, 'child');
  assert.equal(checkMessage('im 14yo send nudes').sev, 3);
  assert.equal(checkMessage('I love my kids').ok, true);
  assert.equal(checkMessage('i am 15 minutes away').ok, true);
  assert.equal(checkMessage('i am 25 and a student').ok, true);
});
test('self-declared minor is flagged (18+ service)', () => {
  assert.deepEqual([checkMessage('i am 15').reason, checkMessage('i am 15').sev], ['minor', 1]);
  assert.equal(checkMessage('16 yo here').reason, 'minor');
});
test('privacy: phone numbers, emails, handles and off-site apps are blocked', () => {
  for (const m of ['call me 98765 43210', 'mail me at bob at gmail', 'add me @cool_user', 'my insta is x', 'whatsapp me', 'send otp'])
    assert.equal(checkMessage(m).reason, 'personal', m);
  assert.equal(checkMessage('I am from Hyderabad').ok, true);
});
test('message limits, links, repeats', () => {
  assert.equal(checkMessage('x'.repeat(LIMITS.MAX_MSG + 1)).reason, 'too_long');
  assert.equal(checkMessage('visit example.com').reason, 'link');
  assert.equal(checkMessage('hi', { last: 'hi' }).reason, 'repeat');
  assert.equal(checkMessage('   ').reason, 'empty');
});
test('rate limiter', () => {
  const b = new TokenBucket(2, 1), t = Date.now();
  assert.ok(b.take(t)); assert.ok(b.take(t)); assert.equal(b.take(t), false); assert.ok(b.take(t + 1500));
});
test('invalid frames rejected', () => {
  assert.equal(parseFrame('nope').ok, false);
  assert.equal(parseFrame('{"t":"hax"}').ok, false);
  assert.equal(parseFrame('{"t":"signal:offer","sdp":5}').ok, false);
  assert.equal(parseFrame('{"t":"auth"}').ok, false);
  assert.equal(parseFrame('x'.repeat(LIMITS.MAX_FRAME + 1)).ok, false);
  assert.equal(parseFrame('{"t":"user:skip"}').ok, true);
});
test('config validation', () => {
  assert.equal(validateConfig({ ALLOWED_ORIGINS: 'https://a.app', QUEUE_TIMEOUT_MS: '60000', GOOGLE_CLIENT_ID: 'x' }).ok, true);
  assert.equal(validateConfig({ ALLOWED_ORIGINS: 'https://a.app' }).ok, false);               // login on by default needs a client id
  assert.equal(validateConfig({ ALLOWED_ORIGINS: 'https://a.app', REQUIRE_LOGIN: '0' }).ok, true);
  assert.equal(validateConfig({ QUEUE_TIMEOUT_MS: '5', REQUIRE_LOGIN: '0' }).errors.length, 2);
});
