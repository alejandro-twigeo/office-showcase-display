-- Step 11: tidy the player list.
-- Removes every profile nobody has ever logged in to (no account linked), except Giacomo.
-- Old scores, kudos and chat stay as they are (they're saved by name). Anyone removed here can still
-- log in later with their @twigeo.com email: they get a fresh profile then.
--
-- To see who would go first, run only this line:
--   select name, office, created_at from public.players where user_id is null and lower(btrim(name)) <> 'giacomo' order by name;

delete from public.players
where user_id is null
  and lower(btrim(name)) <> 'giacomo'
returning name, office;
