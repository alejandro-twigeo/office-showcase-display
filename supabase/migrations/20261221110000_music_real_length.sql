-- Music: the player's own length for a song wins.
-- Songs from YouTube's Mix get a length read off YouTube's page, and it can be wrong. When the real
-- video was shorter, every screen sat on YouTube's end screen ("More videos") until the wrong length
-- ran out, instead of moving on to the next song. Now the screen playing the song can correct the
-- length of the song playing right now (only that one, and only if it's more than 3 seconds off).
-- Safe to run more than once.

create or replace function public.tv_set_duration(p_id uuid, p_seconds integer) returns void
language sql security definer set search_path = public as $$
  update public.youtube_queue set duration_seconds = p_seconds
   where id = p_id
     and p_seconds between 1 and 6 * 3600
     and (
       duration_seconds is null
       or (status = 'playing' and abs(duration_seconds - p_seconds) > 3)
     )
$$;

grant execute on function public.tv_set_duration(uuid, integer) to anon, authenticated;
