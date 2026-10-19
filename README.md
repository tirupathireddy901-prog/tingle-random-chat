# Tingle
Random stranger chat: text, audio and video (WebRTC), interest matching, Google Sign-In, account bans and a separate admin panel. Netlify frontend (`web/`), separate Netlify admin site (`admin/`), Cloudflare Worker + Durable Object (`worker/`). Free-tier friendly.

## What is new in this version
- **Matching**: same-interest partners first; after ~6 s anyone (a different interest) is matched. No interests = matched immediately.
- **Moderation**: abusive words (English, Hindi, Telugu transliterations), sexual words, child-safety rules (instant ban pending your review), phone/email/social-handle blocking.
- **Google Sign-In** (free). Bans apply to the Google account and are reviewed in the admin panel.
- **Admin panel** (`admin/`): users, live sessions, interests, reports with chat evidence, bans (confirm / lift).
- **Premium call buttons**: mic, camera, flip, flash, speaker, report, Next, End; 1080p video that adapts to the network.
- Removed: Diagnostics page, Gmail/name fields, video layout/preview toggles. There is no photo or image sending (the server accepts text only).
- Contact us footer + legal page show your email (`CONTACT_EMAIL` in `.env`).

## Quick start (Android Termux or Linux)
```
pkg update && pkg install -y nodejs git python unzip
unzip tingle-random-chat.zip && cd tingle
chmod +x setup.sh
./setup.sh            # installs deps, runs the tests, creates .env
nano .env             # WS_URL, ALLOWED_ORIGINS, GOOGLE_CLIENT_ID, CONTACT_EMAIL
./setup.sh configure  # writes web/config.js, web/_headers, wrangler.toml vars
```
Commands: `./setup.sh test | dev | deploy-worker | admin-token | deploy-web | deploy-admin`.

## Deploy order
1. Create the Google client ID: `docs/ADMIN_AND_GOOGLE_SETUP.md` (free).
2. `./setup.sh deploy-worker` → copy the `*.workers.dev` URL into `.env` as `WS_URL=wss://…` → `./setup.sh configure`.
3. `./setup.sh admin-token` (choose a long random password).
4. `./setup.sh deploy-web` → put the site URL in `ALLOWED_ORIGINS` and add it to Google's *Authorized JavaScript origins* → `./setup.sh configure` → `./setup.sh deploy-worker` again.
5. `./setup.sh deploy-admin` (a separate Netlify site) → put its URL in `ADMIN_ORIGINS` → configure + deploy-worker.
6. Open `https://<worker>/health` (prints `ok`), then run `docs/ACCEPTANCE.md` with two Google accounts.

## Env vars (`.env`)
`WS_URL` · `ALLOWED_ORIGINS` · `GOOGLE_CLIENT_ID` · `REQUIRE_LOGIN` (keep 1) · `CONTACT_EMAIL` · `ADMIN_ORIGINS` · `REPORT_BAN_THRESHOLD` · `QUEUE_TIMEOUT_MS` · `STUN_URL`/`TURN_*` · `ABUSE_WORDS`. Secret (not in `.env`): `ADMIN_TOKEN`.

## Screenshots and screen recording: the honest answer
A website **cannot** block OS screenshots or screen recorders; no browser API allows it. What this build does (best effort): hides the chat behind a privacy shield when the tab loses focus, reacts to PrintScreen / Ctrl+P / Ctrl+S, disables right-click, text selection, copy, drag and printing in chats, blocks picture-in-picture and download controls, forbids display-capture and framing via headers, and blurs the stranger's video until you tap. The terms prohibit capture and offenders can be banned.
To truly block it, ship Tingle as an Android app (a WebView wrapper such as Capacitor with `FLAG_SECURE`), which makes screenshots and recordings black. Same idea for your Telugu app.

## More privacy suggestions (not all built yet)
1. Android wrapper with `FLAG_SECURE` (above), the only real screenshot/recording block.
2. Cloudflare Realtime TURN (free tier) in `TURN_*`: enables the "Hide my IP" relay-only setting and fixes strict networks.
3. Traceable watermark on the remote video (a per-viewer code mapped on the server for 7 days) to deter leaks.
4. Free AI nudity checks on video frames (an on-device model such as NSFWJS) to auto-blur or end calls.
5. Verified-age step (self-declared today) before enabling video.
6. Cloudflare Turnstile (free CAPTCHA) at sign-in against bot accounts; ban also by hashed IP range for repeat offenders.
7. Auto-delete policy and a data-export/deletion form tied to your contact email.

## Limits
- Free Durable Object plans have request/duration limits; one global Durable Object does all matching (sized for small/medium communities).
- Without a TURN server some networks cannot connect audio/video.
- Not live-tested by the author: real two-device WebRTC, Google sign-in on your domain, deployments, mobile browsers, the admin UI in a browser. Use `docs/ACCEPTANCE.md`.
- Legal pages and India compliance need a lawyer's review before launch.

## Docs
`docs/ADMIN_AND_GOOGLE_SETUP.md`, `docs/MODERATION.md`, `docs/PROTOCOL.md`, `docs/ACCEPTANCE.md`, `docs/CHECKLIST.md`, `docs/COMPLIANCE_INDIA.md`, `docs/TROUBLESHOOTING.md`, `docs/NOTICES.md`, `docs/TEST_RESULTS.md`.

## Push to GitHub
```
pkg install -y git gh
git config --global user.name "Your Name" && git config --global user.email "you@example.com"
cd tingle && git init -b main && git add . && git commit -m "Tingle v0.2"
gh auth login && gh repo create tingle --private --source=. --push
```
`.gitignore` keeps `.env`, `node_modules` and zips out. Later: `git add -A && git commit -m "msg" && git push`. Netlify auto-deploy: import the repo, build command empty, publish directory `web` (create a second site with publish directory `admin` for the admin panel).
