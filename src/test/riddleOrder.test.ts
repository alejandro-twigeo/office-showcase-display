import { describe, it, expect } from 'vitest';
import { RIDDLES } from '@/lib/riddles';
import { riddleForRound } from '@/lib/riddleOfTheDay';
describe('riddleForRound', () => {
  it('no repeats within a full cycle for new rounds', () => {
    const seen = new Set<string>();
    for (let n = 500; n < 500 + RIDDLES.length; n++) {
      seen.add(riddleForRound({ id: 'x' + n, round_number: n, created_at: '2026-12-19T07:00:00Z' }).question);
    }
    expect(seen.size).toBe(RIDDLES.length);
  });
  it('old rounds keep their old pick', () => {
    const r = { id: 'abc', round_number: 7, created_at: '2026-12-17T07:00:00Z' };
    expect(riddleForRound(r)).toEqual(riddleForRound(null, 'abc'));
  });
});
