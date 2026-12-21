-- Reactions on chat messages, like iMessage tapbacks or the kudos reactions.
-- Anyone can see them (the TV shows them); logged-in Twigeo people react in their own name,
-- once per emoji per message, and can take their own reaction back.
-- A reaction goes when its message goes (deleted, or cleared at the end of the chat day).
-- Safe to run more than once.

create table if not exists public.chat_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '[[:alnum:][:space:]<>]'),
  player_name text not null,
  created_at timestamptz not null default now(),
  unique (message_id, emoji, player_name)
);
create index if not exists chat_reactions_message_idx on public.chat_reactions (message_id);

alter table public.chat_reactions enable row level security;
drop policy if exists "read: everyone" on public.chat_reactions;
drop policy if exists "react: own name" on public.chat_reactions;
drop policy if exists "unreact: own" on public.chat_reactions;
create policy "read: everyone" on public.chat_reactions for select using (true);
create policy "react: own name" on public.chat_reactions for insert to authenticated
  with check (public.is_twigeo() and player_name = public.my_player_name());
create policy "unreact: own" on public.chat_reactions for delete to authenticated
  using (player_name = public.my_player_name() or public.is_admin());

revoke all on public.chat_reactions from anon, authenticated;
grant select on public.chat_reactions to anon, authenticated;
grant insert (message_id, emoji, player_name) on public.chat_reactions to authenticated;
grant delete on public.chat_reactions to authenticated;

-- Live updates for the TV and phones
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_reactions') then
    alter publication supabase_realtime add table public.chat_reactions;
  end if;
end $$;
