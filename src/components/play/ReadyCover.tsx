import { Button } from '@/components/ui/button';
import type { AttemptStatus } from '@/hooks/useMinigameAttempt';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Covers a timed game's board until the player presses Start, and again after they leave
 * mid-game (Resume). The board underneath stays hidden, so it can't be studied off the clock.
 */
export function ReadyCover({
  status,
  rules,
  elapsedSec,
  onStart,
  onResume,
}: {
  status: AttemptStatus;
  /** One line on how to play */
  rules: string;
  elapsedSec: number;
  onStart: () => void;
  onResume: () => void;
}) {
  const paused = status === 'paused';
  return (
    <div className="visible absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 rounded-2xl bg-card px-6 text-center animate-in fade-in duration-200">
      <p className="text-xl font-semibold tracking-tight">{paused ? 'Paused' : 'Ready?'}</p>
      <p className="max-w-[18rem] text-sm text-muted-foreground">{paused ? `Your time so far: ${fmt(elapsedSec)}` : rules}</p>
      <Button
        size="lg"
        className="min-w-[10rem] rounded-full text-base"
        disabled={status === 'loading'}
        onClick={paused ? onResume : onStart}
      >
        {paused ? 'Resume' : 'Start'}
      </Button>
      <p className="max-w-[18rem] text-xs text-muted-foreground">
        {paused
          ? 'The clock starts again when you resume.'
          : "Starting counts as today's go. The clock stops if you leave."}
      </p>
    </div>
  );
}
