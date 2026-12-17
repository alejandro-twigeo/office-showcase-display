import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny stand-in for the minigame_attempts table
type Row = { id: string; status: string; elapsed_ms: number; progress: Record<string, unknown> };
const db: { row: Row | null; updates: Partial<Row>[] } = { row: null, updates: [] };

vi.mock('@/integrations/supabase/client', () => {
  const from = () => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: db.row, error: null }),
      upsert: (v: Omit<Row, 'id'>) => {
        if (!db.row) db.row = { id: 'a1', ...v } as Row;
        else return { select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) };
        return { select: () => ({ maybeSingle: async () => ({ data: db.row, error: null }) }) };
      },
      update: (patch: Partial<Row>) => {
        db.updates.push(patch);
        if (db.row) Object.assign(db.row, patch);
        return { eq: () => ({ then: (f: () => void) => f() }) };
      },
    };
    return q;
  };
  return { supabase: { from } };
});

import { useMinigameAttempt } from '@/hooks/useMinigameAttempt';

const setVisibility = (v: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('useMinigameAttempt', () => {
  beforeEach(() => {
    db.row = null;
    db.updates = [];
    vi.useRealTimers();
  });

  it('starts, pauses when the tab is hidden, resumes, and only counts open time', async () => {
    const now = vi.spyOn(Date, 'now');
    let t = 1_000_000;
    now.mockImplementation(() => t);

    const { result } = renderHook(() => useMinigameAttempt('labyrinth', 'Ana', 'r1', 'dev'));
    await waitFor(() => expect(result.current.status).toBe('none'));

    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe('running');
    expect(db.row?.status).toBe('running');

    t += 20_000; // 20 s playing
    act(() => setVisibility('hidden'));
    expect(result.current.status).toBe('paused');
    expect(db.row?.elapsed_ms).toBe(20_000);

    t += 600_000; // 10 min away: must not count
    act(() => setVisibility('visible'));
    expect(result.current.status).toBe('paused'); // coming back shows Resume, doesn't run on its own

    act(() => result.current.resume());
    t += 15_000;
    let secs = 0;
    act(() => { secs = result.current.finish(); });
    expect(secs).toBe(35);
    expect(db.row?.status).toBe('finished');
    now.mockRestore();
  });

  it('comes back paused with the saved progress after leaving', async () => {
    db.row = { id: 'a1', status: 'running', elapsed_ms: 42_000, progress: { path: [[0, 0], [0, 1]] } };
    const { result } = renderHook(() => useMinigameAttempt('labyrinth', 'Ana', 'r1', 'dev'));
    await waitFor(() => expect(result.current.status).toBe('paused'));
    expect(result.current.elapsedSec).toBe(42);
    expect(result.current.savedProgress).toEqual({ path: [[0, 0], [0, 1]] });
  });

  it('saves progress and pauses when the game is closed in the app', async () => {
    const { result, unmount } = renderHook(() => useMinigameAttempt('pairs', 'Ana', 'r1', 'dev'));
    await waitFor(() => expect(result.current.status).toBe('none'));
    await act(async () => { await result.current.start(); });
    act(() => result.current.saveProgress({ matched: [1, 4], moves: 3 }));
    unmount();
    expect(db.row?.status).toBe('paused');
    expect(db.row?.progress).toEqual({ matched: [1, 4], moves: 3 });
  });
});
