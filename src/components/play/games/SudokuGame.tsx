import { useState, useMemo, useEffect, useRef } from 'react';
import { ChallengeColleague } from '../ChallengeColleague';
import { buzz } from '@/lib/haptics';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useDeviceId } from '@/hooks/useDeviceId';
import { useMinigameTodayScore, useSubmitMinigameScore, todayDate, dateSeed, seededRandom } from '@/hooks/useMinigameScore';
import { useMinigameSettings } from '@/hooks/useMinigameSettings';
import { useIsMobile } from '@/hooks/use-mobile';
import { CheckCircle, Clock } from 'lucide-react';
import { GameCelebration } from '../GameCelebration';
import { ReadyCover } from '../ReadyCover';
import { useMinigameAttempt } from '@/hooks/useMinigameAttempt';

const GAME_ID = 'sudoku';

type Grid = (number | null)[][];

/** Generate a valid solved 6x6 sudoku grid */
function generateSolved(rng: () => number): number[][] {
  const grid: number[][] = Array.from({ length: 6 }, () => Array(6).fill(0));

  function isValid(row: number, col: number, num: number): boolean {
    for (let i = 0; i < 6; i++) {
      if (grid[row][i] === num || grid[i][col] === num) return false;
    }
    const br = Math.floor(row / 2) * 2;
    const bc = Math.floor(col / 3) * 3;
    for (let r = br; r < br + 2; r++) {
      for (let c = bc; c < bc + 3; c++) {
        if (grid[r][c] === num) return false;
      }
    }
    return true;
  }

  function fill(pos: number): boolean {
    if (pos === 36) return true;
    const row = Math.floor(pos / 6);
    const col = pos % 6;
    const nums = [1, 2, 3, 4, 5, 6].sort(() => rng() - 0.5);
    for (const n of nums) {
      if (isValid(row, col, n)) {
        grid[row][col] = n;
        if (fill(pos + 1)) return true;
        grid[row][col] = 0;
      }
    }
    return false;
  }

  fill(0);
  return grid;
}

/** Create puzzle by removing cells */
function createPuzzle(solved: number[][], rng: () => number, removals: number): Grid {
  const puzzle: Grid = solved.map(r => [...r]);
  const positions = Array.from({ length: 36 }, (_, i) => i).sort(() => rng() - 0.5);
  for (let i = 0; i < Math.min(removals, 36); i++) {
    const r = Math.floor(positions[i] / 6);
    const c = positions[i] % 6;
    puzzle[r][c] = null;
  }
  return puzzle;
}

interface SudokuGameProps {
  playerName: string;
  roundId?: string;
}

export function SudokuGame({ playerName, roundId }: SudokuGameProps) {
  const isMobile = useIsMobile();
  const deviceId = useDeviceId();
  const settings = useMinigameSettings();
  const { data: todayScore } = useMinigameTodayScore(GAME_ID, playerName, roundId);
  const submitScore = useSubmitMinigameScore();

  const { solved, puzzle } = useMemo(() => {
    const seed = dateSeed(roundId ?? todayDate());
    const rng = seededRandom(seed + 2);
    const s = generateSolved(rng);
    // Medium: remove 18 of 36 cells
    const p = createPuzzle(s, rng, 18);
    return { solved: s, puzzle: p };
  }, [roundId]);

  const [grid, setGrid] = useState<Grid>(() => puzzle.map(r => [...r]));
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number } | null>(null);
  const [done, setDone] = useState(false);
  const [hintMessage, setHintMessage] = useState('');
  const [hintCell, setHintCell] = useState<string | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [flashCells, setFlashCells] = useState<Set<string>>(new Set());
  const [finalScore, setFinalScore] = useState<number | null>(null);

  // Start, pause when you leave, resume where you were. The clock only counts time with the grid open.
  const attempt = useMinigameAttempt<{ grid?: Grid; hintUsed?: boolean }>(GAME_ID, playerName, roundId, deviceId);
  const elapsed = attempt.elapsedSec;
  const covered = !done && attempt.status !== 'running';

  // Coming back to a grid you started: put your numbers back
  useEffect(() => {
    const saved = attempt.savedProgress;
    if (!saved) return;
    if (Array.isArray(saved.grid) && saved.grid.length === 6) setGrid(saved.grid);
    if (saved.hintUsed) setHintUsed(true);
  }, [attempt.savedProgress]);

  // Save the grid as you fill it
  const saveProgress = attempt.saveProgress;
  useEffect(() => {
    if (attempt.status === 'running') saveProgress({ grid, hintUsed });
  }, [grid, hintUsed, attempt.status, saveProgress]);

  // Leaving clears the selection, so coming back starts clean
  useEffect(() => {
    if (covered) setSelectedCell(null);
  }, [covered]);

  const handleCellClick = (r: number, c: number) => {
    if (covered || puzzle[r][c] !== null) return; // Fixed cell
    setSelectedCell({ r, c });
    buzz(4);
  };

  const handleNumberInput = async (num: number) => {
    if (!selectedCell || covered) return;
    const { r, c } = selectedCell;
    const newGrid = grid.map(row => [...row]);
    newGrid[r][c] = num === 0 ? null : num;
    setGrid(newGrid);
    setHintMessage('');
    setHintCell(null);
    buzz(6);

    // A row, column or box that is now full and follows the rules gets a quick flash.
    // (Rule check only, never compared with the answer, so it gives nothing away.)
    if (num !== 0) {
      const groups: [number, number][][] = [
        Array.from({ length: 6 }, (_, i) => [r, i] as [number, number]),
        Array.from({ length: 6 }, (_, i) => [i, c] as [number, number]),
        (() => {
          const br = Math.floor(r / 2) * 2;
          const bc = Math.floor(c / 3) * 3;
          const cells: [number, number][] = [];
          for (let i = br; i < br + 2; i++) for (let j = bc; j < bc + 3; j++) cells.push([i, j]);
          return cells;
        })(),
      ];
      const lit = new Set<string>();
      for (const g of groups) {
        const vals = g.map(([i, j]) => newGrid[i][j]);
        if (vals.every((v) => v !== null) && new Set(vals).size === 6) g.forEach(([i, j]) => lit.add(`${i}-${j}`));
      }
      if (lit.size) {
        setFlashCells(lit);
        buzz([10, 30, 10]);
        window.setTimeout(() => setFlashCells(new Set()), 650);
      }
    }

    // Check completion
    const isComplete = newGrid.every((row, ri) => row.every((cell, ci) => cell === solved[ri][ci]));
    if (isComplete) {
      setDone(true);
      const time = attempt.finish();
      const baseScore = Math.round(settings.sudoku_max_points / (1 + time / settings.sudoku_time_param));
      const score = Math.max(1, baseScore - (hintUsed ? settings.sudoku_hint_penalty : 0));
      setSelectedCell(null);
      buzz([15, 50, 15, 50, 30]);
      window.setTimeout(() => setFinalScore(score), 700);
      await submitScore.mutateAsync({
        game_id: GAME_ID,
        player_name: playerName,
        device_id: deviceId,
        score,
        round_id: roundId,
        meta: { time_seconds: time },
      });
    }
  };

  const handleHint = () => {
    if (hintUsed) return;

    let wrongCell: string | null = null;
    for (let ri = 0; ri < 6 && !wrongCell; ri++) {
      for (let ci = 0; ci < 6; ci++) {
        if (puzzle[ri][ci] === null && grid[ri][ci] !== null && grid[ri][ci] !== solved[ri][ci]) {
          wrongCell = `${ri}-${ci}`;
          break;
        }
      }
    }

    setHintUsed(true);
    if (wrongCell) {
      setHintCell(wrongCell);
      setHintMessage('One incorrect number has been highlighted.');
    } else {
      setHintCell(null);
      setHintMessage('Everything seems correct so far.');
    }
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  // Numbers that break a rule right now (same number twice in a row, column or 2×3 box).
  // Only your own entries are marked; it never compares with the answer.
  const clashes = useMemo(() => {
    const out = new Set<string>();
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const v = grid[r][c];
        if (v === null || puzzle[r][c] !== null) continue;
        const br = Math.floor(r / 2) * 2;
        const bc = Math.floor(c / 3) * 3;
        let clash = false;
        for (let i = 0; i < 6 && !clash; i++) {
          if ((i !== c && grid[r][i] === v) || (i !== r && grid[i][c] === v)) clash = true;
        }
        for (let i = br; i < br + 2 && !clash; i++) {
          for (let j = bc; j < bc + 3; j++) if ((i !== r || j !== c) && grid[i][j] === v) clash = true;
        }
        if (clash) out.add(`${r}-${c}`);
      }
    }
    return out;
  }, [grid, puzzle]);

  // How many of each number are still to place
  const left = useMemo(() => {
    const counts = [0, 6, 6, 6, 6, 6, 6];
    grid.forEach((row) => row.forEach((v) => v !== null && counts[v]--));
    return counts;
  }, [grid]);

  // Laptops: 1–6 to fill, arrows to move, Backspace to clear
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (covered || done || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-6]$/.test(e.key) && selectedCell) {
      e.preventDefault();
      handleNumberInput(Number(e.key));
    } else if ((e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') && selectedCell) {
      e.preventDefault();
      handleNumberInput(0);
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const [dr, dc] = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : [0, 1];
      let r = selectedCell?.r ?? 0;
      let c = selectedCell?.c ?? -1;
      // Step in that direction to the next cell you can fill
      for (let i = 0; i < 36; i++) {
        r = (r + dr + 6) % 6;
        c = (c + dc + 6) % 6;
        if (puzzle[r][c] === null) {
          setSelectedCell({ r, c });
          return;
        }
      }
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (todayScore && !done) {
    return (
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-lg">🔢 Sudoku 6×6</CardTitle></CardHeader>
        <CardContent className="text-center py-6 space-y-2">
          <CheckCircle className="h-10 w-10 text-green-500 mx-auto" />
          <p className="font-medium">{todayScore.score} pts</p>
          <p className="text-xs text-muted-foreground">Completed in {formatTime((todayScore.meta as any)?.time_seconds ?? 0)}</p>
          <div className="pt-3"><ChallengeColleague playerName={playerName} roundId={roundId} game="sudoku" /></div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-base flex items-center gap-2">🔢 Sudoku 6×6</CardTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" /> {formatTime(elapsed)}
          <span className="ml-auto">Medium · 2×3 blocks</span>
        </div>
      </CardHeader>
      <CardContent className={isMobile ? 'space-y-3 px-0 pb-3' : 'space-y-3 px-1 lg:px-3 pb-3'}>
        <div className={`relative flex flex-col items-center gap-3 ${covered ? 'invisible' : ''}`}>
          <div className={`inline-grid grid-cols-6 gap-0 border-2 border-foreground rounded w-full ${isMobile ? '' : 'max-w-md lg:max-w-[22rem] mx-auto'}`}>
            {grid.map((row, ri) => row.map((cell, ci) => {
              const isFixed = puzzle[ri][ci] !== null;
              const isSelected = selectedCell?.r === ri && selectedCell?.c === ci;
              const isHintCell = hintCell === `${ri}-${ci}`;
              const sel = selectedCell;
              const selVal = sel ? grid[sel.r][sel.c] : null;
              const isPeer =
                !!sel && !isSelected &&
                (sel.r === ri || sel.c === ci || (Math.floor(sel.r / 2) === Math.floor(ri / 2) && Math.floor(sel.c / 3) === Math.floor(ci / 3)));
              const isSameNumber = selVal !== null && cell === selVal && !isSelected;
              const isFlash = flashCells.has(`${ri}-${ci}`);
              const isClash = clashes.has(`${ri}-${ci}`);
              const borderR = ci === 2 ? 'border-r-2 border-r-foreground' : 'border-r border-r-border';
              const borderB = ri === 1 || ri === 3 ? 'border-b-2 border-b-foreground' : 'border-b border-b-border';
              return (
                <button
                  key={`${ri}-${ci}`}
                  onClick={() => handleCellClick(ri, ci)}
                  className={`relative aspect-square flex items-center justify-center text-[clamp(1.1rem,3vw,2.3rem)] lg:text-[clamp(1rem,1.4vw,1.35rem)] font-bold transition-colors duration-200
                    ${borderR} ${borderB}
                    ${isFixed ? 'text-foreground' : isClash ? 'text-destructive cursor-pointer' : 'text-primary cursor-pointer'}
                    ${isHintCell ? 'bg-red-500 text-white'
                      : isClash && !isSelected ? 'bg-destructive/10'
                      : isSelected ? 'bg-primary/25 shadow-[inset_0_0_0_2px_hsl(var(--primary))]'
                      : isFlash ? 'bg-green-500/25'
                      : isSameNumber ? 'bg-primary/15'
                      : isPeer ? 'bg-primary/[0.06]'
                      : isFixed ? 'bg-muted/50' : ''}`}
                >
                  {cell !== null && <span key={`${cell}`} className={isFixed ? '' : 'tile-pop'}>{cell}</span>}
                </button>
              );
            }))}
          </div>

          {/* Number pad */}
          <div className={`flex gap-1.5 w-full justify-center ${isMobile ? '' : 'max-w-md lg:max-w-[22rem]'}`}>
            {[1, 2, 3, 4, 5, 6].map(n => (
              <Button key={n} variant="outline" size="sm" className={`flex-1 h-14 lg:h-12 flex-col gap-0 text-xl lg:text-lg font-bold p-0 rounded-xl transition-transform active:scale-90 ${left[n] <= 0 ? 'opacity-40' : ''}`}
                onClick={() => handleNumberInput(n)} disabled={!selectedCell}>
                <span className="leading-none">{n}</span>
                <span className="text-[0.6rem] font-medium leading-tight text-muted-foreground">{Math.max(0, left[n])} left</span>
              </Button>
            ))}
            <Button variant="ghost" size="sm" className="flex-1 h-14 lg:h-12 text-lg lg:text-base p-0 rounded-xl"
              onClick={() => handleNumberInput(0)} disabled={!selectedCell}>
              ✕
            </Button>
          </div>

          <div className={`w-full space-y-2 ${isMobile ? '' : 'max-w-md lg:max-w-[22rem]'}`}>
            {!hintUsed ? (
              <Button variant="outline" className="w-full" onClick={handleHint}>
                Hint (-{settings.sudoku_hint_penalty} pts)
              </Button>
            ) : (
              <p className="text-center text-sm text-muted-foreground">Daily hint used</p>
            )}
            {hintMessage && (
              <p className="text-center text-sm text-muted-foreground">{hintMessage}</p>
            )}
          </div>
          {covered && (
            <ReadyCover
              status={attempt.status}
              rules="Fill the grid so every row, column and 2×3 box has 1 to 6. The clock starts when you press Start."
              elapsedSec={elapsed}
              onStart={attempt.start}
              onResume={attempt.resume}
            />
          )}
        </div>

        <GameCelebration
          open={done && finalScore !== null}
          emoji="🧩"
          title="Solved!"
          points={finalScore}
          details={[`in ${formatTime(elapsed)}`, ...(hintUsed ? [`hint used (−${settings.sudoku_hint_penalty} pts)`] : [])]}
        />

        {done && (
          <div className="text-center py-2 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <p className="text-3xl">🎉</p>
            <p className="font-semibold">Solved in {formatTime(elapsed)}!</p>
            {finalScore !== null && (
              <p className="mt-1 text-3xl font-bold text-primary tabular-nums animate-in zoom-in-50 duration-500">{finalScore} pts</p>
            )}
          </div>
        )}

        {done && <div className="mt-4"><ChallengeColleague playerName={playerName} roundId={roundId} game="sudoku" /></div>}
      </CardContent>
    </Card>
  );
}
