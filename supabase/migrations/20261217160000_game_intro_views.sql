-- How many times the How to play intro has opened by itself, per person and game.
-- It opens by itself the first two times; after that only from the "How to play" button.
-- New table only: nothing existing changes.

CREATE TABLE IF NOT EXISTS public.game_intro_views (
  player_name text NOT NULL,
  game_id text NOT NULL,
  views integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_name, game_id)
);

ALTER TABLE public.game_intro_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read game_intro_views" ON public.game_intro_views;
CREATE POLICY "Anyone can read game_intro_views" ON public.game_intro_views FOR SELECT USING (true);
DROP POLICY IF EXISTS "Anyone can insert game_intro_views" ON public.game_intro_views;
CREATE POLICY "Anyone can insert game_intro_views" ON public.game_intro_views FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Anyone can update game_intro_views" ON public.game_intro_views;
CREATE POLICY "Anyone can update game_intro_views" ON public.game_intro_views FOR UPDATE USING (true) WITH CHECK (true);
