import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Swords, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { byName } from "@/lib/byName";
import { useOfficeActivity, GAME_NAMES } from "@/hooks/useOfficeActivity";
import { useSubmitMinigameScore } from "@/hooks/useMinigameScore";
import { useDeviceId } from "@/hooks/useDeviceId";
import { buzz } from "@/lib/haptics";

interface ChallengeColleagueProps {
  playerName: string;
  roundId?: string;
  /** The game just finished ("wordle", "sudoku", …) */
  game: string;
}

/**
 * Sits on a game's end screen: once today's score is saved, one tap to dare a colleague to beat it,
 * without going back to the Games tab. Same challenge as the one in PlayHub.
 */
export function ChallengeColleague({ playerName, roundId, game }: ChallengeColleagueProps) {
  const a = useOfficeActivity();
  const queryClient = useQueryClient();
  const deviceId = useDeviceId();
  const submit = useSubmitMinigameScore();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  // Today's saved score in this game, the same number the challenge is judged on
  const mine = a.events.find((e) => e.player === playerName && e.game === game && e.day === a.today);

  // The shared activity only refreshes every 20 s: ask again a few times right after the game ends
  useEffect(() => {
    if (mine) return;
    let tries = 0;
    queryClient.invalidateQueries({ queryKey: ["office-activity"] });
    const t = setInterval(() => {
      tries++;
      queryClient.invalidateQueries({ queryKey: ["office-activity"] });
      if (tries >= 6) clearInterval(t);
    }, 2500);
    return () => clearInterval(t);
  }, [mine, queryClient]);

  // Nothing to beat yet (not saved, or a 0)
  if (!mine || mine.score <= 0) return null;

  const gameName = GAME_NAMES[game] ?? game;
  const alreadySent = new Set(a.challenges.filter((c) => c.from === playerName && c.game === game).map((c) => c.to));
  // Already played this game today: their score is in, so there's nothing left for them to beat
  const alreadyPlayed = new Set(a.events.filter((e) => e.game === game && e.day === a.today).map((e) => e.player));
  const others = [...a.players.values()].filter((p) => p.name !== playerName).sort(byName);

  const send = async () => {
    if (!to) return;
    await submit.mutateAsync({
      game_id: "challenge",
      player_name: `${playerName}>${to}>${game}`,
      device_id: deviceId,
      score: 0,
      round_id: roundId,
      meta: { from: playerName, to, game, target: mine.score },
    });
    queryClient.invalidateQueries({ queryKey: ["office-activity"] });
    buzz([10, 40, 14]);
    setSent(`Sent! ${to} has today to beat your ${mine.score} in ${gameName}.`);
    setOpen(false);
    setTo(null);
  };

  if (!open) {
    return (
      <div className="space-y-1.5 text-center animate-in fade-in slide-in-from-bottom-2 duration-500">
        <button
          type="button"
          onClick={() => { setOpen(true); setSent(null); }}
          className="glass-chip mx-auto flex h-11 w-full max-w-sm items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-transform active:scale-[0.98]"
        >
          <Swords className="h-4 w-4 text-primary" />
          {sent ? "Challenge someone else" : "Challenge a colleague"}
        </button>
        {sent && <p className="text-xs text-green-700 animate-in fade-in">{sent}</p>}
      </div>
    );
  }

  return (
    <div className="glass-chip mx-auto w-full max-w-sm space-y-3 rounded-2xl p-3 text-left animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Who should beat your {mine.score}?</p>
        <button className="text-muted-foreground" onClick={() => setOpen(false)} aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {others.map((p) => {
          const done = alreadySent.has(p.name);
          const played = alreadyPlayed.has(p.name);
          return (
            <button
              key={p.name}
              disabled={done || played}
              onClick={() => setTo(p.name)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40 ${to === p.name ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
              title={done ? "Already challenged today" : played ? `Already played ${gameName} today` : undefined}
            >
              <PlayerAvatar avatar={p.avatar} name={p.name} size="1.7em" still /> {p.name}
              {done && <Check className="h-3 w-3" />}
            </button>
          );
        })}
      </div>
      <Button className="w-full gap-2" disabled={!to || submit.isPending} onClick={send}>
        <Swords className="h-4 w-4" /> Send challenge
      </Button>
      <p className="text-center text-[0.7rem] text-muted-foreground">It shows on the TV and on their phone. They have until the end of today. Greyed out: already played {gameName} today.</p>
    </div>
  );
}
