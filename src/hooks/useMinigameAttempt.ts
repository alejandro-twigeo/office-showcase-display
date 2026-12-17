import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { todayDate } from './useMinigameScore';

/**
 * One go per player, game and round, saved as you play.
 *
 * - Start saves the attempt, so leaving and coming back resumes the same game instead of a fresh one.
 * - The clock only runs while the game is open: leaving the game, switching tabs or closing the
 *   window pauses it. Coming back shows "Paused" and the clock runs again from Resume.
 * - Progress (whatever the game passes to saveProgress) is saved as you go and handed back on return.
 *
 * Scores are still saved in minigame_scores exactly as before; this only lives in minigame_attempts.
 * If that table isn't there yet, the game still works, it just can't resume.
 */
export type AttemptStatus = 'loading' | 'none' | 'paused' | 'running' | 'finished';

type DbStatus = 'running' | 'paused' | 'finished';
interface AttemptRow {
  id: string;
  status: DbStatus;
  elapsed_ms: number;
  progress: Record<string, unknown> | null;
}

const TABLE = 'minigame_attempts';
// minigame_attempts isn't in the generated Supabase types yet (same as minigame_scores)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const attempts = () => supabase.from(TABLE as any);
type Json = Record<string, unknown>;
const COLUMNS = 'id,status,elapsed_ms,progress';
const TICK_MS = 500;
const HEARTBEAT_MS = 5000; // a closed tab loses at most this much time
const SAVE_DEBOUNCE_MS = 600;

export function useMinigameAttempt<P extends Record<string, unknown>>(
  gameId: string,
  playerName: string,
  roundId: string | undefined,
  deviceId: string,
) {
  const roundKey = roundId ?? todayDate();
  const [status, setStatus] = useState<AttemptStatus>('loading');
  /** Progress saved earlier (to restore the board). Changes when an attempt is loaded. */
  const [savedProgress, setSavedProgress] = useState<P | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const rowId = useRef<string | null>(null);
  const baseMs = useRef(0);
  const runningSince = useRef<number | null>(null);
  const latest = useRef<P | null>(null);
  const statusRef = useRef<AttemptStatus>('loading');
  const saveTimer = useRef<number>();

  const setBoth = (s: AttemptStatus) => {
    statusRef.current = s;
    setStatus(s);
  };
  const totalMs = () => baseMs.current + (runningSince.current != null ? Date.now() - runningSince.current : 0);

  const write = useCallback((patch: Partial<Omit<AttemptRow, 'id'>>) => {
    if (!rowId.current) return;
    void attempts()
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', rowId.current)
      .then(() => undefined);
  }, []);

  const adopt = useCallback((row: AttemptRow) => {
    rowId.current = row.id;
    baseMs.current = row.elapsed_ms ?? 0;
    latest.current = (row.progress ?? {}) as P;
    setSavedProgress(latest.current);
    setElapsedSec(Math.floor(baseMs.current / 1000));
  }, []);

  // Load any attempt already made for this round
  useEffect(() => {
    let cancelled = false;
    rowId.current = null;
    baseMs.current = 0;
    runningSince.current = null;
    latest.current = null;
    setSavedProgress(null);
    setElapsedSec(0);
    setBoth('loading');
    if (!playerName) {
      setBoth('none');
      return;
    }
    attempts()
      .select(COLUMNS)
      .eq('game_id', gameId)
      .eq('round_key', roundKey)
      .eq('player_name', playerName)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          setBoth('none');
          return;
        }
        adopt(data as unknown as AttemptRow);
        // "running" in the database means the tab closed mid-game: that's a pause too
        setBoth('paused');
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, roundKey, playerName, adopt]);

  const start = useCallback(async () => {
    if (statusRef.current !== 'none') return;
    baseMs.current = 0;
    runningSince.current = Date.now();
    setBoth('running');
    const { data, error } = await attempts()
      .upsert(
        {
          game_id: gameId,
          round_key: roundKey,
          player_name: playerName,
          device_id: deviceId,
          status: 'running',
          elapsed_ms: 0,
          progress: {},
        },
        { onConflict: 'game_id,round_key,player_name', ignoreDuplicates: true },
      )
      .select(COLUMNS)
      .maybeSingle();
    if (error) return; // table not there yet: play on without resume
    if (data) {
      rowId.current = (data as unknown as AttemptRow).id;
      return;
    }
    // Already started on another device: continue that attempt instead
    const { data: existing } = await attempts()
      .select(COLUMNS)
      .eq('game_id', gameId)
      .eq('round_key', roundKey)
      .eq('player_name', playerName)
      .maybeSingle();
    if (existing) {
      adopt(existing as unknown as AttemptRow);
      runningSince.current = Date.now();
      write({ status: 'running' });
    }
  }, [gameId, roundKey, playerName, deviceId, adopt, write]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'running') return;
    baseMs.current = totalMs();
    runningSince.current = null;
    window.clearTimeout(saveTimer.current);
    setElapsedSec(Math.floor(baseMs.current / 1000));
    setBoth('paused');
    write({ status: 'paused', elapsed_ms: Math.round(baseMs.current), progress: (latest.current ?? {}) as Json });
  }, [write]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    runningSince.current = Date.now();
    setBoth('running');
    write({ status: 'running' });
  }, [write]);

  /** Save where the player got to (debounced). */
  const saveProgress = useCallback((p: P) => {
    latest.current = p;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      write({ progress: p as Json, elapsed_ms: Math.round(totalMs()) });
    }, SAVE_DEBOUNCE_MS);
  }, [write]);

  /** Stop the clock for good. Returns the seconds actually played. */
  const finish = useCallback(() => {
    const ms = totalMs();
    baseMs.current = ms;
    runningSince.current = null;
    window.clearTimeout(saveTimer.current);
    setElapsedSec(Math.floor(ms / 1000));
    setBoth('finished');
    write({ status: 'finished', elapsed_ms: Math.round(ms), progress: (latest.current ?? {}) as Json });
    return Math.floor(ms / 1000);
  }, [write]);

  // Clock on screen, plus a regular save so a closed tab loses only a few seconds
  useEffect(() => {
    if (status !== 'running') return;
    const tick = window.setInterval(() => setElapsedSec(Math.floor(totalMs() / 1000)), TICK_MS);
    const beat = window.setInterval(() => {
      write({ status: 'running', elapsed_ms: Math.round(totalMs()), progress: (latest.current ?? {}) as Json });
    }, HEARTBEAT_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(beat);
    };
  }, [status, write]);

  // Leaving pauses the clock: another tab, a closed window, or leaving the game in the app
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') pauseRef.current();
    };
    const onPageHide = () => pauseRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      pauseRef.current();
    };
  }, []);

  return { status, savedProgress, elapsedSec, start, resume, saveProgress, finish };
}
