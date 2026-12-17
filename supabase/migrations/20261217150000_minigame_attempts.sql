-- One row per player, game and round: when they pressed Start, how long they've played
-- (the clock stops while they're away) and where they got to, so leaving and coming back
-- resumes the same game instead of starting a fresh one.
-- New table only: minigame_scores, leaderboards and the Slack trigger are untouched.

CREATE TABLE IF NOT EXISTS public.minigame_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id text NOT NULL,
  round_key text NOT NULL,
  player_name text NOT NULL,
  device_id text,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'paused', 'finished')),
  elapsed_ms integer NOT NULL DEFAULT 0,
  progress jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT minigame_attempts_game_round_player_key UNIQUE (game_id, round_key, player_name)
);

ALTER TABLE public.minigame_attempts ENABLE ROW LEVEL SECURITY;

-- Same access as minigame_scores. No delete policy, so an attempt can't be removed from the app.
DROP POLICY IF EXISTS "Anyone can read minigame_attempts" ON public.minigame_attempts;
CREATE POLICY "Anyone can read minigame_attempts" ON public.minigame_attempts FOR SELECT USING (true);
DROP POLICY IF EXISTS "Anyone can insert minigame_attempts" ON public.minigame_attempts;
CREATE POLICY "Anyone can insert minigame_attempts" ON public.minigame_attempts FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Anyone can update minigame_attempts" ON public.minigame_attempts;
CREATE POLICY "Anyone can update minigame_attempts" ON public.minigame_attempts FOR UPDATE USING (true) WITH CHECK (true);
