import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/**
 * How to play: opens by itself the first two times a person opens a game, then only from
 * the "How to play" button. Counted per person (not per device) in game_intro_views, so
 * switching between laptop and phone doesn't show it again. If that table isn't there,
 * it falls back to counting in this browser.
 */
const TABLE = 'game_intro_views';
// game_intro_views isn't in the generated Supabase types yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const intros = () => supabase.from(TABLE as any);
export const AUTO_SHOW_TIMES = 2;
const GIVE_UP_MS = 2500; // never hold a game back for long if the count is slow to load

const localKey = (player: string, game: string) => `tvigeo:intro-views:${player}:${game}`;
const readLocal = (player: string, game: string) => {
  try {
    return Number(localStorage.getItem(localKey(player, game))) || 0;
  } catch {
    return 0;
  }
};
const writeLocal = (player: string, game: string, n: number) => {
  try {
    localStorage.setItem(localKey(player, game), String(n));
  } catch {
    /* private mode */
  }
};

export type IntroState = 'loading' | 'auto' | 'done';

/** For the open game: 'auto' when the intro should open by itself this time, and which time it is (1 or 2). */
export function useGameIntro(gameId: string | null, playerName: string) {
  const [state, setState] = useState<IntroState>('loading');
  const [showing, setShowing] = useState(0);

  useEffect(() => {
    if (!gameId || !playerName) {
      setState('done');
      return;
    }
    let settled = false;
    setState('loading');
    const giveUp = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setState('done');
      }
    }, GIVE_UP_MS);

    (async () => {
      const { data, error } = await intros()
        .select('views')
        .eq('player_name', playerName)
        .eq('game_id', gameId)
        .maybeSingle();
      const fromDb = !error;
      const views = fromDb ? Number((data as { views?: number } | null)?.views ?? 0) : readLocal(playerName, gameId);
      if (settled) return;
      settled = true;
      window.clearTimeout(giveUp);
      if (views >= AUTO_SHOW_TIMES) {
        setState('done');
        return;
      }
      const next = views + 1;
      setShowing(next);
      setState('auto');
      writeLocal(playerName, gameId, next);
      if (fromDb) {
        await intros().upsert(
          { player_name: playerName, game_id: gameId, views: next, updated_at: new Date().toISOString() },
          { onConflict: 'player_name,game_id' },
        );
      }
    })();

    return () => {
      settled = true;
      window.clearTimeout(giveUp);
    };
  }, [gameId, playerName]);

  return { state, showing };
}
