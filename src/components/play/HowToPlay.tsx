import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle, DrawerDescription } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import { GAME_DEMOS } from '@/components/dashboard/GameSpotlight';
import { AUTO_SHOW_TIMES } from '@/hooks/useGameIntro';
import { MINI_GAMES } from './miniGamesList';

/** Games without an animated demo on the TV get a few lines instead */
const TEXT_INTROS: Record<string, { title: string; body: string; points: string[] }> = {
  riddle: {
    title: 'Riddle of the day',
    body: 'Read the riddle and type your answer. Small typos and plurals are fine.',
    points: ['3 tries: 30, 20 or 10 pts', 'Stuck? Show the hint for −10 pts'],
  },
  team_riddle: {
    title: 'Team riddle of the week',
    body: 'Who or what am I? One riddle for the whole week. Every game anyone in the office plays unlocks the next clue.',
    points: ['Fewer clues open, more points. A few guesses a day', 'Keep the answer to yourself so others can crack it too'],
  },
};

/** The TV demos play once; replay them so the example keeps going while the intro is open */
function LoopingDemo({ gameId }: { gameId: string }) {
  const entry = GAME_DEMOS[gameId];
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!entry) return;
    const t = window.setInterval(() => setRound((r) => r + 1), entry.durationMs + 1500);
    return () => window.clearInterval(t);
  }, [entry]);
  if (!entry) return null;
  const { Demo } = entry;
  return <Demo key={round} />;
}

function IntroBody({ gameId, autoShowing, onClose }: { gameId: string; autoShowing: number; onClose: () => void }) {
  const isMobile = useIsMobile();
  const text = TEXT_INTROS[gameId];
  const hasDemo = !!GAME_DEMOS[gameId];
  const note =
    autoShowing === 0
      ? null
      : autoShowing < AUTO_SHOW_TIMES
        ? "We'll show this once more, then it's under How to play."
        : "Next time you'll find it under How to play.";

  return (
    <div className="flex flex-col gap-4">
      {hasDemo ? (
        // Same animated example the TV plays, at a fixed size so its board can fit itself
        // The TV version ends with a "Your turn" QR code to join from the TV; not needed here
        <div className={`${isMobile ? 'h-[15rem]' : 'h-[17rem]'} [&_div:has(>.bg-white.ring-primary)]:hidden`}>
          <LoopingDemo gameId={gameId} />
        </div>
      ) : text ? (
        <div className="space-y-2 pt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">How to play</p>
          <p className="text-2xl font-semibold tracking-tight">{text.title}</p>
          <p className="text-muted-foreground">{text.body}</p>
          <ul className="space-y-1 text-sm">
            {text.points.map((p) => (
              <li key={p}>• {p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Button size="lg" className="w-full rounded-full text-base" onClick={onClose} autoFocus>
        Got it, let's play
      </Button>
      {note && <p className="-mt-1 text-center text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/**
 * How to play for one game: a centred dialog on laptops, a sheet from the bottom on phones.
 * autoShowing is 1 or 2 when it opened by itself (to say whether it'll show again), 0 when opened from the button.
 */
export function HowToPlay({
  gameId,
  open,
  autoShowing,
  onClose,
}: {
  gameId: string;
  open: boolean;
  autoShowing: number;
  onClose: () => void;
}) {
  const isMobile = useIsMobile();
  const name = MINI_GAMES.find((g) => g.id === gameId)?.name ?? 'this game';
  const onOpenChange = (o: boolean) => {
    if (!o) onClose();
  };

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="px-4 pb-6">
          <DrawerTitle className="sr-only">How to play {name}</DrawerTitle>
          <DrawerDescription className="sr-only">The rules and a quick example</DrawerDescription>
          <div className="pt-3">
            <IntroBody gameId={gameId} autoShowing={autoShowing} onClose={onClose} />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-3xl p-7">
        <DialogTitle className="sr-only">How to play {name}</DialogTitle>
        <DialogDescription className="sr-only">The rules and a quick example</DialogDescription>
        <IntroBody gameId={gameId} autoShowing={autoShowing} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

/** Whether a game has any intro to show */
export const hasIntro = (gameId: string) => !!GAME_DEMOS[gameId] || !!TEXT_INTROS[gameId];
