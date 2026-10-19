# Test results
Run on 2026-10-19 with Node v22.22.2 (`npm test`): **47 passed, 0 failed.**

- ✔ valid Google token verifies
- ✔ wrong audience, expired, tampered, unknown key and unverified email are rejected
- ✔ parseEnv ignores comments and quotes
- ✔ configure rejects insecure production ws, missing origins and missing Google client id
- ✔ contact email and client id are validated and published to the browser config
- ✔ TURN needs credentials; ICE list built
- ✔ security headers pin the websocket host and forbid framing
- ✔ applyVars replaces only the marked block
- ✔ two users match; initiator is the older waiter
- ✔ concurrent joins: 3 users yield exactly one pair
- ✔ interests are preferred; no shared interest matches only after the fallback wait
- ✔ no-interest users match instantly; an interest user is matched with them after the fallback wait
- ✔ double join rejected (no multiple queues)
- ✔ cancel removes from queue
- ✔ skip ends partner session and excludes immediate rematch
- ✔ disconnect cleanup notifies partner and frees state
- ✔ signaling rejected when not matched; forwarded when matched
- ✔ malformed and unknown frames rejected
- ✔ chat delivered, moderated, rate limited
- ✔ severe abuse triggers temporary mute
- ✔ block prevents rematch
- ✔ queue timeout fires
- ✔ stale sessions expire on sweep; online count is real
- ✔ login required: joining without Google sign-in is refused
- ✔ child-safety message bans the Google account instantly (pending admin review) and blocks re-login
- ✔ 3 distinct reporters auto-ban (pending); admin can unban
- ✔ admin overview counts users, searching and interests
- ✔ admin API rejects bad/missing token and rate-limits guessing
- ✔ admin disabled without ADMIN_TOKEN
- ✔ hashtag normalization
- ✔ self match prevented
- ✔ shared tag matches, different tags wait for the fallback
- ✔ mode mismatch rejected
- ✔ no-tag users match each other (random)
- ✔ fallback to anyone after the wait, even with different interests
- ✔ blocked and recently skipped excluded
- ✔ findMatch prefers most shared tags
- ✔ abuse: exact-token, obfuscation, spaced letters, no substring false positive
- ✔ Hindi / Telugu transliterated abuse
- ✔ sexual content blocked
- ✔ child safety: minor wording or under-18 age + sexual wording = severity 3
- ✔ self-declared minor is flagged (18+ service)
- ✔ privacy: phone numbers, emails, handles and off-site apps are blocked
- ✔ message limits, links, repeats
- ✔ rate limiter
- ✔ invalid frames rejected
- ✔ config validation

## Not run (no network, browser or second device in the build environment)
- `npm install` of wrangler/netlify-cli, `wrangler dev/deploy`, `netlify deploy`
- Real Google sign-in against your client ID (token verification is tested with generated RSA keys instead)
- Two-browser matching through a deployed Worker, WebRTC audio/video, 1080p negotiation, flash/flip on a phone, TURN relay, PWA install
- Browser UI: only JavaScript syntax checks and DOM-id cross-checks were run on the web app and admin panel
Use `docs/ACCEPTANCE.md` to verify these.
