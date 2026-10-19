# Google Sign-In, admin panel and bans: setup (all free)

## 1. Google Sign-In (free, no billing)
1. Go to https://console.cloud.google.com → create a project (any name).
2. **APIs & Services → OAuth consent screen**: User type *External*, app name *Tingle*, your email, then Save. Publish it (*In production*) so anyone can sign in.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origins: your site URL (e.g. `https://randomchat.netlify.app`) and `http://localhost:8080` for local tests. No redirect URI is needed.
4. Copy the **Client ID** (`xxxx.apps.googleusercontent.com`) into `.env` as `GOOGLE_CLIENT_ID`, then `./setup.sh configure` and `./setup.sh deploy-worker`, `./setup.sh deploy-web`.
The Worker checks every Google token itself (signature, audience, expiry), so a forged login is rejected. Nothing here costs money.

## 2. Admin panel (separate site)
1. Set a secret password: `./setup.sh admin-token` (runs `wrangler secret put ADMIN_TOKEN`; use 24+ random characters).
2. Deploy: `./setup.sh deploy-admin` and choose **a new, separate Netlify site**. Keep its URL private.
3. Put that URL in `ADMIN_ORIGINS` (`.env`), `./setup.sh configure`, `./setup.sh deploy-worker`.
4. Open the admin site, enter your Worker URL (`https://…workers.dev`) and the token. The token stays in that browser tab only.
Five wrong tokens from one IP lock it out for 10 minutes. The token is compared in constant time.

### What you see
- **Overview**: online now, signed in, searching, in chat (text/audio/video), total users, open reports, pending bans, chats started, messages sent/blocked, live interests and top interests.
- **Reports**: each report with the reason, reporter, reported account and the last chat messages as evidence. Buttons: *Ban account* or *Dismiss*.
- **Bans**: every ban with source (auto / reports / admin) and status. *Pending* bans are already active; you *Confirm* them or *Lift* them. You can also ban any Google email that has signed in once.
- **Users**: search by email, see visits, last seen, reports, online status; ban or lift.
- **Live**: every connected session (account, mode, state, interests, time connected).

## 3. How bans work
- Bans are tied to the **Google account ID**, not the device or IP. A banned account is refused at sign-in and kicked immediately if online.
- Automatic bans (status *pending* until you review): sexual content involving minors / minor wording (instant); self-declared minor twice; 5 abusive or sexual messages in 24 hours; reports from 3 different accounts in 24 hours (2 for sexual/underage reports; change with `REPORT_BAN_THRESHOLD`).
- Lifting a ban also dismisses the open reports against that account so it is not re-banned at once.
- Appeals: the ban screen shows your `CONTACT_EMAIL`.

## 4. Honest limits
- A person can make a new Google account. Pending/confirmed bans slow abuse; they cannot stop a determined user. See the suggestions list in the README.
- Durable Object memory resets on redeploy: live counters and per-session blocks reset; users, bans, reports and interest totals are stored.
