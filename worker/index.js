import { LIMITS, MODES, normalizeTags, sharedTags, findMatch, checkMessage, TokenBucket, parseFrame, validateConfig, DEFAULT_WORDS } from './logic.js';
import { verifyGoogleToken } from './auth.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok');
    const cfg = validateConfig(env);
    if (!cfg.ok) return new Response('Misconfigured: ' + cfg.errors.join('; '), { status: 500 });
    const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
    if (url.pathname.startsWith('/admin/api/')) return stub.fetch(req); // token-checked inside the Lobby
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const allowed = env.ALLOWED_ORIGINS.split(',').map(s => s.trim());
    if (!allowed.includes('*') && !allowed.includes(req.headers.get('Origin') || '')) return new Response('Forbidden origin', { status: 403 });
    return stub.fetch(req);
  },
};

const STALE_MS = 60000, DAY = 86400000, MAX_IP_SOCKETS = 6;
const clip = (s, n) => String(s ?? '').slice(0, n);
async function safeEqual(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const json = (o, init = {}, extra = {}) => new Response(JSON.stringify(o), { status: init.status || 200, headers: { 'Content-Type': 'application/json', ...extra } });

// One global Durable Object = single authority for queue, pairing, bans, reports and admin data.
export class Lobby {
  constructor(state, env) {
    this.state = state; this.env = env; this.s = new Map(); this.iv = null;
    const cfg = validateConfig(env);
    this.cfg = cfg; this.timeout = cfg.queueTimeoutMs;
    this.words = env.ABUSE_WORDS ? env.ABUSE_WORDS.split(',').map(w => w.trim()).filter(Boolean) : DEFAULT_WORDS;
    this.users = new Map(); this.bans = new Map(); this.reports = new Map();
    this.interests = {}; this.meta = { chats: 0, msgs: 0, blockedMsgs: 0, since: Date.now() };
    this.memo = new Map(); this.strikes = new Map(); this.ipConns = new Map(); this.adminFails = new Map();
    this.dirty = false; this.lastFlush = 0; this.lastPurge = 0;
    this.verify = t => verifyGoogleToken(t, env.GOOGLE_CLIENT_ID); // overridable in tests
    this.ready = state.blockConcurrencyWhile ? state.blockConcurrencyWhile(() => this.load()) : Promise.resolve();
  }
  async load() {
    const all = await this.state.storage?.list?.() || new Map();
    for (const [k, v] of all) {
      if (k.startsWith('usr:')) this.users.set(k.slice(4), v);
      else if (k.startsWith('ban:')) this.bans.set(k.slice(4), v);
      else if (k.startsWith('rep:')) this.reports.set(k.slice(4), v);
      else if (k === 'interests') this.interests = v;
      else if (k === 'meta') this.meta = { ...this.meta, ...v };
    }
  }
  put(k, v) { try { Promise.resolve(this.state.storage?.put?.(k, v)).catch(() => {}); } catch {} }
  del(k) { try { Promise.resolve(this.state.storage?.delete?.(k)).catch(() => {}); } catch {} }

  /* ---------- websocket entry ---------- */
  async fetch(req) {
    await this.ready;
    const url = new URL(req.url);
    if (url.pathname.startsWith('/admin/api/')) return this.admin(req, url);
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (ip && (this.ipConns.get(ip) || 0) >= MAX_IP_SOCKETS) return new Response('Too many connections', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    server.accept(); this.add(server, ip);
    return new Response(null, { status: 101, webSocket: client });
  }
  add(ws, ip = '') {
    const u = { id: crypto.randomUUID(), ws, ip, state: 'idle', mode: 'text', tags: [], since: 0, partner: null, authed: false, sub: null, email: null,
      key: null, blocked: new Set(), skipped: new Map(), strikes: 0, minorHits: 0, mutedUntil: 0, last: '', timer: null, log: [], connectedAt: Date.now(),
      chat: new TokenBucket(5, 1), joins: new TokenBucket(3, 0.2), q: Promise.resolve() };
    u.key = u.id;
    this.s.set(u.id, u);
    if (ip) this.ipConns.set(ip, (this.ipConns.get(ip) || 0) + 1);
    u.seen = Date.now();
    this.send(u, { t: 'hello', online: this.s.size, login: this.cfg.requireLogin });
    this.stats();
    ws.addEventListener('message', e => { u.q = u.q.then(() => this.onMsg(u, e.data)).catch(() => {}); });
    ws.addEventListener('close', () => this.drop(u));
    ws.addEventListener('error', () => this.drop(u));
    if (!this.iv) this.iv = setInterval(() => this.sweep(), 2000);
  }
  send(u, o) { try { u.ws.send(JSON.stringify(o)); } catch {} }
  err(u, code, msg) { this.send(u, { t: 'error', code, msg }); }
  queue() { return [...this.s.values()].filter(x => x.state === 'queued').sort((a, b) => a.since - b.since); }
  sweep(now = Date.now()) {
    for (const u of [...this.s.values()]) if (now - u.seen > STALE_MS) { try { u.ws.close(); } catch {} this.drop(u); }
    for (const u of this.queue()) if (u.state === 'queued') this.tryMatch(u);
    if (now - this.lastFlush > 30000) { this.lastFlush = now; if (this.dirty) { this.dirty = false; this.put('meta', this.meta); this.put('interests', this.interests); } }
    if (now - this.lastPurge > 3600000) { this.lastPurge = now; this.purge(now); }
  }
  purge(now) { // retention: inactive users 90 days, resolved reports 30 days
    for (const [sub, r] of this.users) if (now - r.last > 90 * DAY && !this.bans.has(sub)) { this.users.delete(sub); this.del('usr:' + sub); }
    for (const [id, r] of this.reports) if (r.status !== 'open' && now - r.ts > 30 * DAY) { this.reports.delete(id); this.del('rep:' + id); }
  }
  stats() { const n = this.s.size; for (const u of this.s.values()) this.send(u, { t: 'stats', online: n }); }

  /* ---------- matching ---------- */
  tryMatch(u) {
    const c = findMatch(u, this.queue().filter(x => x !== u));
    if (!c) return;
    const [a, b] = c.since <= u.since ? [c, u] : [u, c]; // older waiter creates the offer
    for (const x of [a, b]) { clearTimeout(x.timer); x.state = 'matched'; x.log = []; x.chatStart = Date.now(); }
    a.partner = b.id; b.partner = a.id; this.meta.chats++; this.dirty = true;
    const shared = sharedTags(a.tags, b.tags);
    this.send(a, { t: 'match:found', mode: a.mode, initiator: true, shared });
    this.send(b, { t: 'match:found', mode: b.mode, initiator: false, shared });
  }
  end(u, reason) {
    const p = u.partner && this.s.get(u.partner);
    if (p && p.partner === u.id) { p.partner = null; p.state = 'idle'; this.send(p, { t: 'session:ended', reason }); }
    u.partner = null; u.state = 'idle'; clearTimeout(u.timer);
  }
  drop(u) {
    if (!this.s.has(u.id)) return;
    this.end(u, 'partner_disconnected'); this.s.delete(u.id); this.stats();
    if (u.ip) { const n = (this.ipConns.get(u.ip) || 1) - 1; n > 0 ? this.ipConns.set(u.ip, n) : this.ipConns.delete(u.ip); }
    if (!this.s.size) { clearInterval(this.iv); this.iv = null; }
  }
  partnerOf(u) { const p = u.state === 'matched' && this.s.get(u.partner); return p && p.partner === u.id ? p : null; }

  /* ---------- accounts, bans, reports ---------- */
  async doAuth(u, token) {
    const id = await this.verify(token);
    if (!id) return this.send(u, { t: 'auth:fail' });
    const now = Date.now(), rec = this.users.get(id.sub) || { sub: id.sub, first: now, visits: 0, chats: 0 };
    Object.assign(rec, { email: id.email, last: now, visits: rec.visits + 1 });
    this.users.set(id.sub, rec); this.put('usr:' + id.sub, rec);
    const ban = this.bans.get(id.sub);
    if (ban) { this.send(u, { t: 'banned', status: ban.status }); setTimeout(() => { try { u.ws.close(); } catch {} }, 200); return; }
    for (const o of [...this.s.values()]) if (o !== u && o.sub === id.sub) { this.send(o, { t: 'auth:replaced' }); try { o.ws.close(); } catch {} this.drop(o); }
    let m = this.memo.get(id.sub); if (!m) this.memo.set(id.sub, m = { blocked: new Set(), skipped: new Map() });
    Object.assign(u, { sub: id.sub, email: id.email, authed: true, key: id.sub, blocked: m.blocked, skipped: m.skipped });
    this.send(u, { t: 'auth:ok' });
  }
  ban(sub, { reason, source, status = 'pending', evidence = [] }) {
    if (!sub || this.bans.get(sub)?.status === 'confirmed') return;
    const b = { sub, email: this.users.get(sub)?.email || '', reason: clip(reason, 120), source, status, ts: Date.now(), evidence: evidence.slice(-12) };
    this.bans.set(sub, b); this.put('ban:' + sub, b);
    for (const o of [...this.s.values()]) if (o.sub === sub) { this.send(o, { t: 'banned', status }); try { o.ws.close(); } catch {} this.drop(o); }
  }
  kickBan(u, reason, evidence) { // child-safety etc.: ban the account (or just disconnect a guest)
    if (u.sub) return this.ban(u.sub, { reason, source: 'auto', evidence });
    this.send(u, { t: 'banned', status: 'pending' }); try { u.ws.close(); } catch {} this.drop(u);
  }
  openReportsAgainst(sub, now = Date.now()) { return [...this.reports.values()].filter(r => r.status === 'open' && r.reported === sub && now - r.ts < DAY); }
  report(u, p, reason) {
    const now = Date.now(), r = { id: crypto.randomUUID(), ts: now, reporter: u.sub || 'guest:' + u.id.slice(0, 8), reporterEmail: u.email || '', reported: p.sub || '', reportedEmail: p.email || '',
      reason: clip(reason, 40), mode: u.mode, tags: p.tags, status: 'open', evidence: u.log.slice(-12) };
    this.reports.set(r.id, r); this.put('rep:' + r.id, r);
    if (p.sub) {
      const mine = this.openReportsAgainst(p.sub), who = new Set(mine.map(x => x.reporter));
      const urgent = ['sexual', 'underage'].includes(r.reason) ? 1 : 0;
      if (who.size >= Math.max(1, this.cfg.reportThreshold - urgent)) this.ban(p.sub, { reason: 'Multiple reports (' + who.size + ')', source: 'reports', evidence: r.evidence });
    }
  }
  log(u, from, text, extra = {}) { u.log.push({ from, text: clip(text, 500), ts: Date.now(), ...extra }); if (u.log.length > 30) u.log.shift(); }

  /* ---------- socket messages ---------- */
  async onMsg(u, raw) {
    u.seen = Date.now();
    const r = parseFrame(raw);
    if (!r.ok) return this.err(u, 'bad_frame', r.error);
    const m = r.msg, p = this.partnerOf(u);
    switch (m.t) {
      case 'auth': return this.doAuth(u, m.token);
      case 'queue:join': {
        if (this.cfg.requireLogin && !u.authed) return this.err(u, 'auth_required', 'Please sign in with Google first');
        if (u.state !== 'idle') return this.err(u, 'busy', 'Already searching or in a chat');
        if (!u.joins.take()) return this.err(u, 'rate', 'Too many search attempts, wait a moment');
        if (!MODES.includes(m.mode)) return this.err(u, 'bad_mode', 'Invalid mode');
        Object.assign(u, { mode: m.mode, tags: normalizeTags(m.tags), since: Date.now(), state: 'queued' });
        for (const t of u.tags) this.interests[t] = (this.interests[t] || 0) + 1;
        if (u.tags.length) this.dirty = true;
        u.timer = setTimeout(() => { if (u.state === 'queued') { u.state = 'idle'; this.send(u, { t: 'match:cancelled', reason: 'timeout' }); } }, this.timeout);
        this.send(u, { t: 'queue:joined', tags: u.tags });
        return this.tryMatch(u);
      }
      case 'queue:leave':
        if (u.state === 'queued') { u.state = 'idle'; clearTimeout(u.timer); this.send(u, { t: 'match:cancelled', reason: 'cancelled' }); }
        return;
      case 'signal:offer': case 'signal:answer':
        return p ? this.send(p, { t: m.t, sdp: m.sdp }) : this.err(u, 'no_partner', 'Not matched');
      case 'signal:ice':
        return p ? this.send(p, { t: 'signal:ice', candidate: m.candidate }) : undefined;
      case 'chat:typing':
        return p && this.send(p, { t: 'chat:typing' });
      case 'chat:message': {
        if (!p) return this.err(u, 'no_partner', 'Not matched');
        const now = Date.now();
        if (now < u.mutedUntil) return this.err(u, 'muted', 'Messaging paused for a short time');
        if (!u.chat.take()) return this.err(u, 'rate', 'You are sending messages too fast');
        const c = checkMessage(m.text, { words: this.words, last: u.last });
        if (!c.ok) {
          if (c.sev) { this.meta.blockedMsgs++; this.dirty = true; this.log(u, 'reporter', m.text, { blocked: c.reason }); }
          this.send(u, { t: 'chat:rejected', cid: m.cid, reason: c.reason });
          if (c.sev >= 3) return this.kickBan(u, 'Child-safety filter: ' + c.reason, u.log);
          if (c.reason === 'minor' && ++u.minorHits >= 2) return this.kickBan(u, 'Self-declared minor', u.log);
          if (c.sev >= 2) {
            u.strikes++; u.mutedUntil = now + 15000 * 2 ** Math.min(u.strikes, 6);
            const k = u.key, arr = (this.strikes.get(k) || []).filter(t => now - t < DAY); arr.push(now); this.strikes.set(k, arr);
            if (arr.length >= 5) this.kickBan(u, 'Repeated abusive / sexual messages', u.log);
          }
          return;
        }
        u.last = m.text.trim(); this.meta.msgs++; this.dirty = true;
        this.log(u, 'reporter', u.last); this.log(p, 'reported', u.last);
        this.send(p, { t: 'chat:message', text: u.last, ts: now });
        return this.send(u, { t: 'chat:sent', cid: m.cid });
      }
      case 'user:skip':
        if (u.state === 'queued') { u.state = 'idle'; clearTimeout(u.timer); return; }
        if (p) { const exp = Date.now() + LIMITS.SKIP_TTL_MS; u.skipped.set(p.key, exp); p.skipped.set(u.key, exp); }
        this.end(u, 'partner_skipped'); return this.send(u, { t: 'session:ended', reason: 'you_skipped' });
      case 'user:report': case 'user:block':
        if (!p) return;
        if (m.t === 'user:report') this.report(u, p, m.reason);
        u.blocked.add(p.key); p.blocked.add(u.key);
        this.end(u, 'partner_left'); return this.send(u, { t: 'session:ended', reason: 'blocked' });
      case 'session:heartbeat': return this.send(u, { t: 'session:heartbeat' });
    }
  }

  /* ---------- admin API (Bearer ADMIN_TOKEN) ---------- */
  cors(req) {
    const o = req.headers.get('Origin') || '', list = String(this.env.ADMIN_ORIGINS || '*').split(',').map(s => s.trim());
    const ok = list.includes('*') || list.includes(o);
    return { 'Access-Control-Allow-Origin': ok ? (o || '*') : 'null', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  }
  async admin(req, url) {
    const h = this.cors(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (!this.env.ADMIN_TOKEN) return json({ error: 'Admin disabled: set the ADMIN_TOKEN secret' }, { status: 503 }, h);
    const ip = req.headers.get('CF-Connecting-IP') || 'x', now = Date.now(), f = (this.adminFails.get(ip) || []).filter(t => now - t < 600000);
    if (f.length >= 5) return json({ error: 'Too many attempts. Try again in 10 minutes.' }, { status: 429 }, h);
    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!tok || !(await safeEqual(tok, String(this.env.ADMIN_TOKEN)))) { f.push(now); this.adminFails.set(ip, f); return json({ error: 'Unauthorized' }, { status: 401 }, h); }
    const path = url.pathname.slice('/admin/api/'.length);
    let b = {}; if (req.method === 'POST') { try { b = await req.json(); } catch { return json({ error: 'Bad JSON' }, { status: 400 }, h); } }
    try { return json(this.adminRoute(path, url, b), {}, h); } catch (e) { return json({ error: String(e.message || e) }, { status: 400 }, h); }
  }
  adminRoute(path, url, b) {
    const live = [...this.s.values()], now = Date.now();
    const pub = x => ({ sub: x.sub, email: x.email, first: x.first, last: x.last, visits: x.visits, banned: this.bans.get(x.sub)?.status || null, online: live.some(o => o.sub === x.sub), reports: [...this.reports.values()].filter(r => r.reported === x.sub).length });
    switch (path) {
      case 'overview': {
        const live_i = {}; for (const u of live) for (const t of u.tags) if (u.state !== 'idle') live_i[t] = (live_i[t] || 0) + 1;
        const top = o => Object.entries(o).sort((a, c) => c[1] - a[1]).slice(0, 25).map(([tag, n]) => ({ tag, n }));
        const byMode = { text: 0, audio: 0, video: 0 }; for (const u of live) if (u.state === 'matched') byMode[u.mode]++;
        const reps = [...this.reports.values()];
        return { online: live.length, signedIn: live.filter(u => u.authed).length, searching: live.filter(u => u.state === 'queued').length, inChat: live.filter(u => u.state === 'matched').length, inChatByMode: byMode,
          totals: { users: this.users.size, bans: this.bans.size, pendingBans: [...this.bans.values()].filter(x => x.status === 'pending').length, openReports: reps.filter(r => r.status === 'open').length, reports: reps.length, chats: this.meta.chats, messages: this.meta.msgs, blockedMessages: this.meta.blockedMsgs, since: this.meta.since },
          liveInterests: top(live_i), topInterests: top(this.interests) };
      }
      case 'live': return { sessions: live.map(u => ({ id: u.id.slice(0, 8), email: u.email || '(guest)', sub: u.sub, mode: u.mode, state: u.state, tags: u.tags, secs: Math.floor((now - u.connectedAt) / 1000) })) };
      case 'users': { const q = String(url.searchParams.get('q') || '').toLowerCase(); return { total: this.users.size, users: [...this.users.values()].filter(x => !q || x.email.includes(q) || x.sub === q).sort((a, c) => c.last - a.last).slice(0, 300).map(pub) }; }
      case 'bans': return { bans: [...this.bans.values()].sort((a, c) => c.ts - a.ts) };
      case 'reports': { const st = url.searchParams.get('status') || 'open'; return { reports: [...this.reports.values()].filter(r => st === 'all' || r.status === st).sort((a, c) => c.ts - a.ts).slice(0, 300) }; }
      case 'ban': { // manual ban by Google account id or email
        const sub = b.sub || [...this.users.values()].find(x => x.email === String(b.email || '').toLowerCase())?.sub;
        if (!sub) throw new Error('User not found (they must have signed in once)');
        this.ban(sub, { reason: b.reason || 'Banned by admin', source: 'admin', status: 'confirmed' });
        this.bans.get(sub).status = 'confirmed'; this.put('ban:' + sub, this.bans.get(sub)); return { ok: true };
      }
      case 'ban/confirm': { const x = this.bans.get(b.sub); if (!x) throw new Error('No such ban'); x.status = 'confirmed'; this.put('ban:' + b.sub, x); return { ok: true }; }
      case 'unban': {
        if (!this.bans.delete(b.sub)) throw new Error('No such ban');
        this.del('ban:' + b.sub);
        for (const r of this.reports.values()) if (r.reported === b.sub && r.status === 'open') { r.status = 'dismissed'; this.put('rep:' + r.id, r); }
        this.strikes.delete(b.sub); return { ok: true };
      }
      case 'report/resolve': {
        const r = this.reports.get(b.id); if (!r) throw new Error('No such report');
        if (b.action === 'ban' && r.reported) {
          this.ban(r.reported, { reason: 'Report: ' + r.reason, source: 'admin', status: 'confirmed', evidence: r.evidence });
          const x = this.bans.get(r.reported); x.status = 'confirmed'; this.put('ban:' + r.reported, x);
          for (const o of this.reports.values()) if (o.reported === r.reported && o.status === 'open') { o.status = 'actioned'; this.put('rep:' + o.id, o); }
        } else { r.status = 'dismissed'; this.put('rep:' + r.id, r); }
        return { ok: true };
      }
      default: throw new Error('Unknown endpoint');
    }
  }
}
