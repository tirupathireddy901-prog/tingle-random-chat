# Moderation and incident response
**Automated (server side, `worker/logic.js`)**
- Abuse / profanity: exact-token matching with Unicode, leetspeak, repeated-letter and spaced-letter ("f u c k") normalization, plus stem checks for compound words. English plus transliterated Hindi and Telugu. Severity 1 = block + warning, 2 = block + escalating mute.
- Sexual content: explicit words and solicitation phrases ("send nudes") are blocked (severity 2).
- Child safety (severity 3): a sexual message that also uses minor wording, or states an age under 18, **bans the Google account immediately** (pending your review). A self-declared age under 18 on its own is blocked, and a second time bans the account (the service is 18+).
- Privacy: phone numbers, email addresses, @handles and off-site apps (WhatsApp, Instagram, Telegram, UPI, OTP...) are blocked so strangers cannot be pulled off-platform.
- Links and duplicate messages blocked; per-user message and search rate limits; max 6 sockets per IP; sessions expire after 60 s of silence.
- Repeated abuse: 5 severity-2 messages in 24 h = auto-ban (pending review).
- Dictionary: edit `worker/logic.js` or set `ABUSE_WORDS="term:2,term2:3"`. The shipped list is a starting point; add more local-language terms as you see them in reports.

**Reports and review**
`user:report` stores reporter + reported Google accounts, reason, mode and the last 12 messages (evidence). 3 distinct reporters in 24 h creates a *pending* ban. Review everything in the admin panel (Reports and Bans tabs). Resolved reports are deleted after 30 days; inactive users after 90 days.

**Not covered:** live audio and video cannot be moderated automatically. Mitigations built in: the stranger's video starts blurred until tapped, one-tap Report, auto-bans from reports. Consider an AI nudity classifier on frames if you grow (needs paid services).

**Incidents:** (1) Triage: threats to life, child safety, or illegal content are urgent. (2) Contain: ban in the admin panel; tighten limits; disable video mode; or take the Worker offline (`wrangler delete`). (3) Preserve minimal evidence (report records). (4) Notify law enforcement / grievance contacts as required (see `COMPLIANCE_INDIA.md`). (5) Review and publish fixes.
