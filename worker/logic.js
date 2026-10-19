export const LIMITS = { MAX_TAGS: 5, MAX_MSG: 500, MAX_FRAME: 32768, MAX_SDP: 24000, FALLBACK_MS: 6000, SKIP_TTL_MS: 600000 };
export const MODES = ['text', 'audio', 'video'];
const TYPES = new Set(['auth', 'queue:join', 'queue:leave', 'signal:offer', 'signal:answer', 'signal:ice', 'chat:message', 'chat:typing', 'user:skip', 'user:report', 'user:block', 'session:heartbeat']);

export function normalizeTags(input) {
  const out = [];
  for (let t of Array.isArray(input) ? input : []) {
    if (typeof t !== 'string') continue;
    t = t.normalize('NFKC').trim().replace(/^#+/, '').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
    if (t.length < 2 || t.length > 24 || out.includes(t)) continue;
    out.push(t);
    if (out.length >= LIMITS.MAX_TAGS) break;
  }
  return out;
}
export const sharedTags = (a, b) => a.filter(t => b.includes(t));
// Matching priority: shared interests first; after FALLBACK_MS (or with no interests) match with anyone.
export const canBroaden = (u, now) => u.tags.length === 0 || now - u.since >= LIMITS.FALLBACK_MS;
const key = u => u.key || u.id;

export function compatible(a, b, now = Date.now()) {
  if (key(a) === key(b) || a.mode !== b.mode) return false;
  if (a.blocked.has(key(b)) || b.blocked.has(key(a))) return false;
  if ((a.skipped.get(key(b)) || 0) > now || (b.skipped.get(key(a)) || 0) > now) return false;
  return sharedTags(a.tags, b.tags).length > 0 || (canBroaden(a, now) && canBroaden(b, now));
}
// queue must be ordered oldest-first; most shared interests wins, ties go to the longest waiter
export function findMatch(user, queue, now = Date.now()) {
  let best = null, score = -1;
  for (const c of queue) {
    if (!compatible(user, c, now)) continue;
    const s = sharedTags(user.tags, c.tags).length;
    if (s > score) { best = c; score = s; }
  }
  return best;
}

export class TokenBucket {
  constructor(cap, perSec) { this.cap = cap; this.perSec = perSec; this.tokens = cap; this.t = Date.now(); }
  take(now = Date.now()) {
    this.tokens = Math.min(this.cap, this.tokens + ((now - this.t) / 1000) * this.perSec);
    this.t = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1; return true;
  }
}

/* ---------------- moderation ----------------
   severity: 1 = block + warning, 2 = block + escalating mute (+ auto-ban after repeats), 3 = instant ban pending admin review.
   Extend with the ABUSE_WORDS env var ("word:sev,word2:sev"). Child-safety is rule based (minor wording + sexual wording,
   or a self-declared age under 18 + sexual wording), so no coded slang lists are kept here. */
const ABUSE = ['fuck','fuk','fck','fucker','bitch','bastard','asshole','dickhead','cunt','slut','whore','retard','faggot','nigger','nigga','chutiya','chutiye','gandu','gaandu','harami','randi','lund','lauda','bhosdike','bhosdi','madarchod','behenchod','bhenchod','bsdk','lanjakoduku','lanja','denga','dengey','dengu','puku','pooku','modda','erripuka','stfu','kys','rape','rapist'];
const MILD = ['idiot','moron','stupid','dumb','bewakoof','gadha','pichi','donga','kutta','kamina','ass','shit','bullshit','loser','ugly'];
const SEXUAL = ['sex','sexy','sexting','sexchat','porn','porno','pornhub','xxx','nude','nudes','naked','nsfw','boobs','boob','tits','titties','pussy','vagina','penis','dick','cock','cum','cumming','blowjob','handjob','anal','orgasm','horny','masturbate','masturbation','fap','hookup','nipple','nipples','erotic','fetish','bdsm','threesome','onlyfans','escort','naughty','lingerie'];
export const DEFAULT_WORDS = [...ABUSE.map(w => w + ':2'), ...MILD.map(w => w + ':1'), ...SEXUAL.map(w => w + ':2')];
const STEMS = ['fuck','madarchod','behenchod','bhenchod','chutiya','lanjakoduku','motherfuck','cunt','nigger','faggot','bhosd','blowjob','pussy'];
const MINOR_WORDS = /\b(child|children|kid|kids|minor|minors|underage|under age|schoolgirl|schoolboy|school girl|school boy|little girl|little boy|preteen|pre teen|toddler|infant|teen|teens|teenage|teenager|girl under|boy under)\b/;
const SOLICIT = /\b(send|show|share|give)\s+(me\s+)?(your\s+|ur\s+)?(nudes?|nude pics?|naked|pics?|photos?|body|boobs|dick|tits)\b|\b(strip|flash)\s+(for\s+me|me)\b/;
const SELF_AGE = /\b(?:i\s*am|i'?m|im)\s*(\d{1,2})\b(?!\s*(?:min|mins|minute|minutes|hour|hours|hrs|sec|secs|km|kms|meter|meters|metre|metres|away|day|days|week|weeks|month|months|rs|rupees|percent|%|feet|ft|cm|kg))|\b(\d{1,2})\s*(?:yo|y\/o|yrs?\s*old|years?\s*old)\b/g;
const collapse = s => s.replace(/(.)\1+/g, '$1');
export function normalizeText(s) {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(?:[a-z][\s.\-_*]+){2,}[a-z]\b/g, m => m.replace(/[\s.\-_*]+/g, '')) // "f u c k" -> "fuck"
    .replace(/[013457@$!]/g, c => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' }[c]));
}
function buildDict(words) {
  const exact = new Map(), coll = new Map();
  for (const w of words) {
    const [x, sv] = String(w).split(':'), n = normalizeText(x).replace(/[^\p{L}\p{N}]/gu, ''), sev = Number(sv) || 2;
    if (!n) continue;
    exact.set(n, Math.max(exact.get(n) || 0, sev));
    const c = collapse(n);
    if (c.length >= 4) coll.set(c, Math.max(coll.get(c) || 0, sev));
  }
  return { exact, coll };
}
const dictCache = new WeakMap();
const dictFor = words => { let d = dictCache.get(words); if (!d) { d = buildDict(words); dictCache.set(words, d); } return d; };
const SEXUAL_SET = new Set(SEXUAL.map(w => normalizeText(w)));

export function ageUnder18(text) {
  const t = text.toLowerCase();
  for (const m of t.matchAll(SELF_AGE)) { const n = Number(m[1] || m[2]); if (n >= 5 && n < 18) return n; }
  return 0;
}
const PHONE = /(?:\+?\d[\s\-.()]*){8,}/;
const EMAIL = /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+/i;
const MAILHOST = /\b(gmail|yahoo|hotmail|outlook|protonmail|proton\s*mail)\b/i;
const HANDLE = /(?:^|\s)@[a-z0-9_.]{3,}/i;
const OFFSITE = /\b(insta(gram)?|snap(chat)?|whats\s*app|telegram|discord|wechat|kik|skype|facebook|upi|gpay|google\s*pay|phonepe|paytm|bank\s*account|otp|aadhaar|aadhar)\b/i;

export function checkMessage(text, { words = DEFAULT_WORDS, last = '' } = {}) {
  if (typeof text !== 'string') return { ok: false, reason: 'invalid' };
  const t = text.trim();
  if (!t) return { ok: false, reason: 'empty' };
  if (t.length > LIMITS.MAX_MSG) return { ok: false, reason: 'too_long' };
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ly|xyz|info|in|me|co|app|link)\b)/i.test(t)) return { ok: false, reason: 'link' };
  if (t === last) return { ok: false, reason: 'repeat' };
  const norm = normalizeText(t), toks = norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const { exact, coll } = dictFor(words);
  let sev = 0, sexual = SOLICIT.test(norm);
  for (const tok of toks) {
    sev = Math.max(sev, exact.get(tok) || 0, coll.get(collapse(tok)) || 0);
    if (SEXUAL_SET.has(tok) || SEXUAL_SET.has(collapse(tok))) sexual = true;
    for (const s of STEMS) if (tok.includes(s)) { sev = Math.max(sev, 2); if (s === 'blowjob' || s === 'pussy') sexual = true; }
  }
  const age = ageUnder18(text);
  if (sexual && (MINOR_WORDS.test(norm) || age)) return { ok: false, reason: 'child', sev: 3 };
  if (age) return { ok: false, reason: 'minor', sev: 1 };
  if (sexual) sev = Math.max(sev, 2);
  if (sev) return { ok: false, reason: sexual ? 'sexual' : 'abuse', sev };
  if (PHONE.test(t) || EMAIL.test(t) || HANDLE.test(t) || MAILHOST.test(t) || OFFSITE.test(t)) return { ok: false, reason: 'personal', sev: 1 };
  return { ok: true };
}

export function parseFrame(raw) {
  if (typeof raw !== 'string' || raw.length > LIMITS.MAX_FRAME) return { ok: false, error: 'frame too large or not text' };
  let m; try { m = JSON.parse(raw); } catch { return { ok: false, error: 'invalid JSON' }; }
  if (!m || typeof m !== 'object' || !TYPES.has(m.t)) return { ok: false, error: 'unknown event' };
  if ((m.t === 'signal:offer' || m.t === 'signal:answer') && (typeof m.sdp !== 'string' || m.sdp.length > LIMITS.MAX_SDP)) return { ok: false, error: 'bad sdp' };
  if (m.t === 'signal:ice' && (typeof m.candidate !== 'object' || m.candidate === null)) return { ok: false, error: 'bad candidate' };
  if (m.t === 'auth' && (typeof m.token !== 'string' || m.token.length > 4096)) return { ok: false, error: 'bad token' };
  return { ok: true, msg: m };
}

export function validateConfig(env = {}) {
  const errors = [];
  const q = Number(env.QUEUE_TIMEOUT_MS ?? 60000);
  if (!Number.isFinite(q) || q < 5000 || q > 600000) errors.push('QUEUE_TIMEOUT_MS must be 5000..600000');
  if (!String(env.ALLOWED_ORIGINS || '').trim()) errors.push('ALLOWED_ORIGINS is required');
  const requireLogin = String(env.REQUIRE_LOGIN ?? '1') !== '0';
  if (requireLogin && !String(env.GOOGLE_CLIENT_ID || '').trim()) errors.push('GOOGLE_CLIENT_ID is required (or set REQUIRE_LOGIN=0 for testing)');
  const rt = Number(env.REPORT_BAN_THRESHOLD ?? 3);
  if (!Number.isInteger(rt) || rt < 1 || rt > 50) errors.push('REPORT_BAN_THRESHOLD must be 1..50');
  return { ok: errors.length === 0, errors, queueTimeoutMs: q, requireLogin, reportThreshold: rt };
}
