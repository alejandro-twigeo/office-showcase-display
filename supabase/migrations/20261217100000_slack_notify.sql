-- Slack: one post a day in the channel, a thread under it, and pings only for
-- people who get challenged or tagged. Everything here is server-only:
-- RLS is on with no policies, so the browser can't read or write these tables.

-- Today's post in Slack (one row per Stockholm day)
CREATE TABLE IF NOT EXISTS public.slack_daily_threads (
  day date PRIMARY KEY,
  channel text,
  ts text,
  opener text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Player name → Slack user ID, looked up by their @twigeo.com email
CREATE TABLE IF NOT EXISTS public.slack_users (
  player_name text PRIMARY KEY,
  slack_id text,
  looked_up_at timestamptz NOT NULL DEFAULT now()
);

-- Every event the bot handled, so a retried webhook never posts twice
CREATE TABLE IF NOT EXISTS public.slack_events (
  key text PRIMARY KEY,
  kind text NOT NULL,
  actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS slack_events_actor_idx ON public.slack_events (actor, kind, created_at);

-- On/off switch (single row)
CREATE TABLE IF NOT EXISTS public.slack_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.slack_settings (id, enabled) VALUES (true, true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.slack_daily_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slack_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slack_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slack_settings ENABLE ROW LEVEL SECURITY;

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Tell the slack-notify function a row was added. Only the table name and row
-- ID are sent; the function reads the row itself with the service key, so a
-- fake call can't make the bot say anything. Never blocks the insert.
CREATE OR REPLACE FUNCTION public.notify_slack()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  BEGIN
    PERFORM net.http_post(
      url := 'https://jrpwlvdwhuxpbqykomzw.supabase.co/functions/v1/slack-notify',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object('table', TG_TABLE_NAME, 'id', NEW.id)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Slack is a nice-to-have: never fail a chat message or a score because of it
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS slack_notify_chat ON public.chat_messages;
CREATE TRIGGER slack_notify_chat AFTER INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.notify_slack();

DROP TRIGGER IF EXISTS slack_notify_minigame ON public.minigame_scores;
CREATE TRIGGER slack_notify_minigame AFTER INSERT ON public.minigame_scores
  FOR EACH ROW EXECUTE FUNCTION public.notify_slack();

DROP TRIGGER IF EXISTS slack_notify_wordle ON public.wordle_scores;
CREATE TRIGGER slack_notify_wordle AFTER INSERT ON public.wordle_scores
  FOR EACH ROW EXECUTE FUNCTION public.notify_slack();
