# WebSocket protocol (JSON text frames, max 32 KB; `t` = event type)
Server assigns an anonymous session internally; clients never see partner IDs. Origin is checked on upgrade.

## Client to server
| t | fields | rules |
|---|---|---|
| auth | token (Google ID token) | verified by the Worker; required before queue:join when REQUIRE_LOGIN=1; one live session per account |
| queue:join | mode `text\|audio\|video`, tags `string[]` (max 5, normalized server-side) | only when idle (and signed in); 3 joins burst then 1 per 5s. Same-interest partners first; anyone after 6 s |
| queue:leave | - | cancels search |
| signal:offer / signal:answer | sdp `string` (max 24000) | only while matched; forwarded to partner only |
| signal:ice | candidate `object` | only while matched |
| chat:message | text (max 500), cid | matched only; 5 burst then 1/s; moderated |
| chat:typing | - | matched only |
| user:skip | - | ends session (or cancels search); pair excluded 10 min |
| user:report | reason (max 40 chars) | stores a report with the last messages as evidence, blocks and ends; may trigger a pending ban |
| user:block | - | blocks for the session lifetime and ends |
| session:heartbeat | - | send every ~15s; silent sessions expire at 60s |

## Server to client
`hello{online,login}` · `auth:ok` · `auth:fail` · `auth:replaced` · `banned{status}` · `stats{online}` · `queue:joined{tags}` · `match:found{mode,initiator,shared[]}` · `match:cancelled{reason: cancelled|timeout}` · `session:ended{reason: partner_skipped|partner_disconnected|partner_left|you_skipped|blocked}` · `chat:message{text,ts}` · `chat:sent{cid}` · `chat:rejected{cid,reason: abuse|sexual|child|personal|minor|link|repeat|too_long|empty}` · `chat:typing` · `signal:offer|answer{sdp}` · `signal:ice{candidate}` · `session:heartbeat` · `error{code,msg}` (codes: auth_required, bad_frame, busy, rate, bad_mode, no_partner, muted).

## State machine (per session)
`idle` → (queue:join) → `queued` → (match / timeout / leave) → `matched` | `idle`; `matched` → (skip / block / report / disconnect / partner ends) → `idle`. Pairing, exclusion and cleanup happen only in the Durable Object `Lobby`.

## Admin HTTP API (`/admin/api/*`, `Authorization: Bearer <ADMIN_TOKEN>`)
GET `overview`, `live`, `users?q=`, `bans`, `reports?status=open|all` · POST `ban {sub|email,reason}`, `ban/confirm {sub}`, `unban {sub}`, `report/resolve {id,action: ban|dismiss}`. 5 failed tokens per IP in 10 minutes = 429.
