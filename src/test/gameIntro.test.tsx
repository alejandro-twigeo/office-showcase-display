import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny stand-in for the game_intro_views table
const db: { views: number | null; fail: boolean; saved: number[] } = { views: null, fail: false, saved: [] };

vi.mock('@/integrations/supabase/client', () => {
  const from = () => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () =>
        db.fail ? { data: null, error: { message: 'no table' } } : { data: db.views == null ? null : { views: db.views }, error: null },
      upsert: async (row: { views: number }) => {
        db.saved.push(row.views);
        db.views = row.views;
        return { error: null };
      },
    };
    return q;
  };
  return { supabase: { from } };
});

import { useGameIntro } from '@/hooks/useGameIntro';

describe('useGameIntro', () => {
  beforeEach(() => {
    db.views = null;
    db.fail = false;
    db.saved = [];
    localStorage.clear();
  });

  it('opens by itself the first time and counts it', async () => {
    const { result } = renderHook(() => useGameIntro('labyrinth', 'Ana'));
    await waitFor(() => expect(result.current.state).toBe('auto'));
    expect(result.current.showing).toBe(1);
    await waitFor(() => expect(db.saved).toEqual([1]));
  });

  it('opens by itself a second time', async () => {
    db.views = 1;
    const { result } = renderHook(() => useGameIntro('labyrinth', 'Ana'));
    await waitFor(() => expect(result.current.state).toBe('auto'));
    expect(result.current.showing).toBe(2);
  });

  it('stays closed from the third time on', async () => {
    db.views = 2;
    const { result } = renderHook(() => useGameIntro('labyrinth', 'Ana'));
    await waitFor(() => expect(result.current.state).toBe('done'));
    expect(db.saved).toEqual([]);
  });

  it('counts in this browser when the table is missing', async () => {
    db.fail = true;
    localStorage.setItem('tvigeo:intro-views:Ana:labyrinth', '2');
    const { result } = renderHook(() => useGameIntro('labyrinth', 'Ana'));
    await waitFor(() => expect(result.current.state).toBe('done'));
  });
});
