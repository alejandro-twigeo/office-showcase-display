-- Step 13: edit your own chat messages.
-- People can change the text of their own messages (not who sent them, nor when). The database
-- notes when a message was edited, so the chat can show "edited". Deleting stays as it was:
-- your own messages, or any message for the admin.
-- Safe to run more than once.

alter table public.chat_messages
  add column if not exists edited_at timestamptz;

drop policy if exists "edit: own" on public.chat_messages;
create policy "edit: own" on public.chat_messages for update to authenticated
  using (public.is_twigeo() and created_by = public.my_player_name())
  with check (public.is_twigeo() and created_by = public.my_player_name());

-- Only the text can be changed
grant update (body) on public.chat_messages to authenticated;

create or replace function public.chat_mark_edited()
returns trigger
language plpgsql
as $$
begin
  if new.body is distinct from old.body then
    new.body := left(btrim(new.body), 140);
    if new.body = '' then
      raise exception 'A message can''t be empty: delete it instead';
    end if;
    new.edited_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists chat_mark_edited on public.chat_messages;
create trigger chat_mark_edited
  before update on public.chat_messages
  for each row execute function public.chat_mark_edited();
