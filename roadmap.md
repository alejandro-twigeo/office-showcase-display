# Email login setup

- [x] Reapply `docs/sql/01_email_login.sql` character for character, including exactly one `jsonb_agg` in the claimable line, with no other SQL changes.
- [x] Apply `docs/sql/01_email_login.sql` unchanged as a migration.
- [x] Enable email login (already enabled).
- [x] Verify `https://twigeo-tv.lovable.app` is the Site URL and an allowed redirect URL.
- [ ] Update Magic link and Confirm signup emails to show the 6-digit `{{ .Token }}` code — waiting for a sender domain to be configured.

# News freshness

- [x] Ingest only articles whose own published date is under 3 days old, and one item per link.
- [ ] Re-run today's news batch with the new check — it will empty today's news until the feed supplies genuinely new articles.
