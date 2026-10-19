# Manual two-browser acceptance checklist (mark only what you actually tested)
Use two different browser profiles or two devices; HTTPS for non-localhost.
- [ ] Both open the site; "N online now" shows 2.
- [ ] Both choose Text, no interests, Start: they match; initial system message appears.
- [ ] Both sign in with different Google accounts (Start is hidden until signed in).
- [ ] A selects #telugu, B selects #gaming: no match for about 6 seconds, then they match anyway. With both on #telugu they match instantly and the shared interest is shown.
- [ ] Messages travel both ways; delivered tick appears; Enter sends, Shift+Enter newline; typing indicator shows.
- [ ] A message with a blocked word is rejected with a neutral warning; a link, a phone number and "send nudes" are rejected. Typing a minor-age sexual message bans that account (check Bans in the admin panel).
- [ ] Next on A: B sees "skipped"; A returns to searching; the same two do not instantly rematch.
- [ ] Report and Block: chat ends; the pair is not rematched.
- [ ] Cancel search works. Closing a tab ends the partner's chat.
- [ ] Video mode: both see remote video; mic/camera toggles mute/hide for the partner; remote video starts blurred until tapped; Flip, Flash (rear camera on a phone), Next, End and Report buttons all work; stats chip shows 1080p/720p; fullscreen.
- [ ] Audio mode: sound both ways. Deny permission: denied screen appears; "Use text only" works.
- [ ] Kill the network briefly: reconnect screen / ICE restart behaves.
- [ ] Mobile layout (360px wide), keyboard Tab focus visible, Alt shortcuts work.
- [ ] Admin panel: sign in, see online/searching counts and interests; report a user from a third account three times and see the pending ban; lift it.
- [ ] Switching tabs hides the chat behind the privacy shield; PWA installs; offline page appears offline.
