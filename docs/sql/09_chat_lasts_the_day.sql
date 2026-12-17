-- Step 9: the chat lasts the whole office day, not 2 hours.
-- A chat day runs from the start of the day in Stockholm until the day ends in New York,
-- so it starts fresh at midnight New York time (06:00 in Stockholm, 05:00 when the clocks
-- are out of step in March and October/November).
-- Replaces step 6's rule ("clear everything after 2 quiet hours"). Run it once in Lovable's SQL editor.

-- 1. Before changing anything: what's still in the database from today?
--    If today's earlier messages show up here, they were only hidden by the app and will come back
--    as soon as the new app version is published. If they're missing, the old rule already deleted them.
select created_by, body, created_at at time zone 'Europe/Stockholm' as stockholm_time
  from public.chat_messages
 order by created_at;

-- 2. The new rule: when someone posts, clear only messages from before today's chat day
create or replace function public.chat_after_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- Midnight in New York today, as a moment in time
  day_start timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  delete from public.chat_messages where created_at < day_start and id <> new.id;
  return null;
end $$;

-- The trigger itself stays the same; this just makes sure it's there
drop trigger if exists chat_after_post on public.chat_messages;
create trigger chat_after_post after insert on public.chat_messages
  for each row execute function public.chat_after_post();
