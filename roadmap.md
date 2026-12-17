# Email login setup

- [x] Reapply `docs/sql/01_email_login.sql` character for character, including exactly one `jsonb_agg` in the claimable line, with no other SQL changes.
- [x] Apply `docs/sql/01_email_login.sql` unchanged as a migration.
- [x] Enable email login (already enabled).
- [x] Verify `https://twigeo-tv.lovable.app` is the Site URL and an allowed redirect URL.
- [ ] Update Magic link and Confirm signup emails to show the 6-digit `{{ .Token }}` code — waiting for a sender domain to be configured.

# News freshness

- [x] Ingest only articles whose own published date is under 3 days old, and one item per link.
- [ ] Re-run today's news batch with the new check — it will empty today's news until the feed supplies genuinely new articles.

# Chat scrolling

- [x] Make the chat scrollable and open it at the newest message, on the TV tile and on the Play page.
- [x] Restore the music “Up next” queue area on the TV page, including its empty state when nothing is playing.

# Music continuity

- [ ] Prevent local YouTube errors and stale end events from draining the shared queue.
- [ ] Verify automatic refill and queue visibility across song transitions.
