// Google Sign-In (free): verifies a Google ID token (JWT, RS256) with WebCrypto. No libraries, no cost.
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const parse = s => JSON.parse(new TextDecoder().decode(b64u(s)));
let cache = { keys: null, at: 0 };

export async function googleKeys(fetcher = fetch, now = Date.now()) {
  if (cache.keys && now - cache.at < 3600000) return cache.keys;
  const r = await fetcher(JWKS_URL);
  if (!r.ok) throw new Error('jwks unavailable');
  cache = { keys: (await r.json()).keys, at: now };
  return cache.keys;
}

// Returns { sub, email, exp } or null. `keys` can be injected for tests.
export async function verifyGoogleToken(token, clientId, { keys, now = Date.now() } = {}) {
  try {
    if (typeof token !== 'string' || token.length > 4096 || !clientId) return null;
    const [h, p, s] = token.split('.');
    if (!h || !p || !s || token.split('.').length !== 3) return null;
    const head = parse(h), pay = parse(p);
    if (head.alg !== 'RS256') return null;
    const jwk = (keys || await googleKeys()).find(k => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(s), new TextEncoder().encode(h + '.' + p));
    if (!ok) return null;
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(pay.iss)) return null;
    if (pay.aud !== clientId) return null;
    if (!(pay.exp * 1000 > now)) return null;
    if (!pay.sub || !pay.email || pay.email_verified !== true) return null;
    return { sub: String(pay.sub), email: String(pay.email).toLowerCase(), exp: pay.exp };
  } catch { return null; }
}
