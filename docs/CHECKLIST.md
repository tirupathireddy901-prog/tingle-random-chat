# Feature checklist
Status: **T** = covered by automated tests, **I** = implemented but not tested in a real browser/deployment, **-** = not implemented.

| Area | Feature | Status |
|---|---|---|
| Matching | Same-interest first, then anyone after 6 s; tag-less users match at once; self-match, dedupe, one queue, cancel, timeout, skip + block exclusion (by Google account) | T |
| Matching | Server-authoritative pairing, forged signaling rejected, disconnect cleanup, session expiry | T |
| Accounts | Google Sign-In token verification (signature, audience, expiry), login required, one live session per account | T |
| Bans | Ban by Google account, refuse at sign-in, kick when online, pending/confirmed/lift, auto-bans (child safety, repeat abuse, multiple reports) | T |
| Moderation | Abuse + sexual + child-safety rules, Hindi/Telugu transliterations, spaced/leet obfuscation, personal-info and off-site blocking, links, duplicates, rate limits | T |
| Admin | Separate admin site: overview, interests, live sessions, users, reports with evidence, bans; token auth + lockout | T (API) / I (UI) |
| Call UI | Premium glass buttons: mic, camera, flip, flash, more, report, next, end; blurred-until-tap remote video; panic exit | I |
| Video | 1080p30 request, 4.5 Mbps cap, network-adaptive (WebRTC), resolution/fps/network chip | I |
| Privacy | CSP + security headers, no-referrer, screenshot/recording deterrents, no photos, no IP storage, retention purge, optional relay-only mode | I |
| Chat | Send/receive, delivered/failed, typing, timestamps, sounds | I |
| Footer | Contact us with your email, legal pages | I |
| Docs | README, protocol, moderation, admin + Google setup, acceptance, troubleshooting | done |
| - | Live video moderation (AI nudity detection), native-app screen capture blocking (FLAG_SECURE), traceable watermarks, multi-region sharding | - |
