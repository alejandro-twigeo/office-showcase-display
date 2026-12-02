-- Step 10: photos in the chat, gone when the chat clears.
-- A photo belongs to one chat message. It's stored with it (small, already shrunk on the phone),
-- so when the chat clears after 2 quiet hours, or someone deletes the message, the photo goes too.
-- Anyone can see photos (the TV shows them); only logged-in Twigeo people can share one.

create table if not exists public.chat_images (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  data text not null check (data like 'data:image/%;base64,%' and char_length(data) <= 700000),
  width integer,
  height integer,
  created_at timestamptz not null default now()
);

alter table public.chat_images enable row level security;
drop policy if exists "read: everyone" on public.chat_images;
create policy "read: everyone" on public.chat_images for select using (true);

-- Nobody writes the table directly: photos come in through chat_post_image below
revoke all on public.chat_images from anon, authenticated;
grant select on public.chat_images to anon, authenticated;

-- Share a photo: the message (with an optional caption, or 📷) and its photo, together
create or replace function public.chat_post_image(p_body text, p_data text, p_width integer, p_height integer)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me text := public.my_player_name();
  mid uuid;
begin
  if me is null or not public.is_twigeo() then
    raise exception 'Log in to share a photo';
  end if;
  if p_data is null or p_data not like 'data:image/%;base64,%' then
    raise exception 'That isn''t a photo';
  end if;
  if char_length(p_data) > 700000 then
    raise exception 'That photo is too big';
  end if;
  insert into public.chat_messages (body, created_by)
  values (coalesce(nullif(btrim(left(coalesce(p_body, ''), 140)), ''), '📷'), me)
  returning id into mid;
  insert into public.chat_images (message_id, data, width, height) values (mid, p_data, p_width, p_height);
  return mid;
end $$;

revoke all on function public.chat_post_image(text, text, integer, integer) from public, anon;
grant execute on function public.chat_post_image(text, text, integer, integer) to authenticated;

-- Live updates for the TV and phones
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_images') then
    alter publication supabase_realtime add table public.chat_images;
  end if;
end $$;
