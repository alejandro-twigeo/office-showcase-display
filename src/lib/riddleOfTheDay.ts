import { dateSeed, seededRandom, todayDate } from '@/hooks/useMinigameScore';
import { RIDDLES, type Riddle } from './riddles';

/** Rounds created from this moment (midnight Stockholm, 19 Dec 2026) use the no-repeat order. */
const NO_REPEAT_FROM = '2026-12-18T23:00:00Z';

/** Fixed shuffled order of the list, the same on every device. */
const RIDDLE_ORDER: number[] = (() => {
  const order = RIDDLES.map((_, i) => i);
  const rng = seededRandom(20261219);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
})();

export interface RiddleRound {
  id: string;
  round_number: number;
  created_at: string;
}

/**
 * The riddle for a round. New rounds walk through the shuffled list by round number,
 * so no riddle comes back until every one has been used.
 * Older rounds keep their old pick, so a riddle never changes under someone mid-round.
 */
export function riddleForRound(round?: RiddleRound | null, roundId?: string): Riddle {
  if (round && round.created_at >= NO_REPEAT_FROM && Number.isFinite(round.round_number)) {
    const n = RIDDLE_ORDER.length;
    return RIDDLES[RIDDLE_ORDER[((round.round_number % n) + n) % n]];
  }
  const id = round?.id ?? roundId;
  return RIDDLES[dateSeed(`${id ?? todayDate()}-riddle`) % RIDDLES.length];
}
