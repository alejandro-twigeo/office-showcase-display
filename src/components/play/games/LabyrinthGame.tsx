import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { ChallengeColleague } from '../ChallengeColleague';
import { buzz } from '@/lib/haptics';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useDeviceId } from '@/hooks/useDeviceId';
import { useMinigameTodayScore, useSubmitMinigameScore, todayDate, dateSeed, seededRandom } from '@/hooks/useMinigameScore';
import { useMinigameSettings } from '@/hooks/useMinigameSettings';
import { useIsMobile } from '@/hooks/use-mobile';
import { CheckCircle, Clock } from 'lucide-react';
import { GameCelebration } from '../GameCelebration';
import { ReadyCover } from '../ReadyCover';
import { useMinigameAttempt } from '@/hooks/useMinigameAttempt';

const GAME_ID = 'labyrinth';

// ---------- Puzzle types ----------
interface ZipPuzzle {
  size: number;
  /** checkpoints[r][c] = number (1-based) or 0 if not a checkpoint */
  checkpoints: number[][];
  /** walls: Set of "r1,c1-r2,c2" (sorted) indicating blocked edges */
  walls: Set<string>;
  /** The solution path as [r,c][] */
  solution: [number, number][];
}

function wallKey(r1: number, c1: number, r2: number, c2: number): string {
  if (r1 < r2 || (r1 === r2 && c1 < c2)) return `${r1},${c1}-${r2},${c2}`;
  return `${r2},${c2}-${r1},${c1}`;
}

// ---------- Puzzle generation ----------
function generateZipPuzzle(rng: () => number): ZipPuzzle {
  const size = 6; // 6x6 grid = 36 cells
  const total = size * size;

  // Generate a Hamiltonian path using randomized Warnsdorf's heuristic + backtracking
  const visited = Array.from({ length: size }, () => Array(size).fill(false));
  const path: [number, number][] = [];

  // Start from a random cell
  const startR = Math.floor(rng() * size);
  const startC = Math.floor(rng() * size);

  function neighbors(r: number, c: number): [number, number][] {
    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const result: [number, number][] = [];
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && !visited[nr][nc]) {
        result.push([nr, nc]);
      }
    }
    return result;
  }

  function degree(r: number, c: number): number {
    return neighbors(r, c).length;
  }

  function solve(r: number, c: number, depth: number): boolean {
    visited[r][c] = true;
    path.push([r, c]);
    if (depth === total) return true;

    // Sort neighbors by Warnsdorf (fewest onward moves), with random tiebreak
    const nbrs = neighbors(r, c);
    nbrs.sort((a, b) => {
      const da = degree(a[0], a[1]);
      const db = degree(b[0], b[1]);
      return da !== db ? da - db : rng() - 0.5;
    });

    for (const [nr, nc] of nbrs) {
      if (solve(nr, nc, depth + 1)) return true;
    }

    visited[r][c] = false;
    path.pop();
    return false;
  }

  // Try a few starting positions if needed
  let found = false;
  const starts: [number, number][] = [[startR, startC]];
  // Add more random starts as fallback
  for (let i = 0; i < 10; i++) {
    starts.push([Math.floor(rng() * size), Math.floor(rng() * size)]);
  }
  for (const [sr, sc] of starts) {
    // Reset
    for (let r = 0; r < size; r++) visited[r].fill(false);
    path.length = 0;
    if (solve(sr, sc, 1)) { found = true; break; }
  }

  if (!found) {
    // Fallback: snake path
    path.length = 0;
    for (let r = 0; r < size; r++) {
      if (r % 2 === 0) {
        for (let c = 0; c < size; c++) path.push([r, c]);
      } else {
        for (let c = size - 1; c >= 0; c--) path.push([r, c]);
      }
    }
  }

  // Place checkpoints along the path
  const checkpoints = Array.from({ length: size }, () => Array(size).fill(0));
  // Always mark first and last
  checkpoints[path[0][0]][path[0][1]] = 1;
  checkpoints[path[total - 1][0]][path[total - 1][1]] = total;

  // Place 5-6 intermediate checkpoints so total visible checkpoints is 7-8 including start/end
  const numCheckpoints = 5 + Math.floor(rng() * 2); // 5-6 intermediate
  const step = total / (numCheckpoints + 2);
  let cpNum = 2;
  for (let i = 1; i < numCheckpoints + 1; i++) {
    const idx = Math.round(step * i);
    if (idx > 0 && idx < total - 1) {
      const [cr, cc] = path[idx];
      if (checkpoints[cr][cc] === 0) {
        checkpoints[cr][cc] = idx + 1; // 1-based position in path
        cpNum++;
      }
    }
  }

  // Renumber checkpoints sequentially
  const cpEntries: { r: number; c: number; pathIdx: number }[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (checkpoints[r][c] > 0) {
        cpEntries.push({ r, c, pathIdx: checkpoints[r][c] - 1 });
      }
    }
  }
  cpEntries.sort((a, b) => a.pathIdx - b.pathIdx);
  // Clear and renumber
  for (let r = 0; r < size; r++) checkpoints[r].fill(0);
  cpEntries.forEach((e, i) => {
    checkpoints[e.r][e.c] = i + 1;
  });

  // Add a few walls (edges that the path does NOT use) to increase difficulty
  const pathEdges = new Set<string>();
  for (let i = 0; i < path.length - 1; i++) {
    pathEdges.add(wallKey(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]));
  }

  const walls = new Set<string>();
  // Collect all grid edges not on the path
  const nonPathEdges: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (r + 1 < size) {
        const k = wallKey(r, c, r + 1, c);
        if (!pathEdges.has(k)) nonPathEdges.push(k);
      }
      if (c + 1 < size) {
        const k = wallKey(r, c, r, c + 1);
        if (!pathEdges.has(k)) nonPathEdges.push(k);
      }
    }
  }
  // Shuffle and pick 6-9 walls
  nonPathEdges.sort(() => rng() - 0.5);
  const numWalls = 6 + Math.floor(rng() * 4);
  for (let i = 0; i < Math.min(numWalls, nonPathEdges.length); i++) {
    walls.add(nonPathEdges[i]);
  }

  return { size, checkpoints, walls, solution: path };
}

// ---------- Component ----------
interface LabyrinthGameProps {
  playerName: string;
  roundId?: string;
}

interface GridMetrics {
  left: number;
  top: number;
  cellW: number;
  cellH: number;
}

/** Board units: each cell is S×S in the SVG, whatever its size on screen */
const S = 100;
const ctr = (v: number) => v * S + S / 2;

type Blocked = { msg: string; wall?: string } | null;

export function LabyrinthGame({ playerName, roundId }: LabyrinthGameProps) {
  const isMobile = useIsMobile();
  const deviceId = useDeviceId();
  const settings = useMinigameSettings();
  const { data: todayScore } = useMinigameTodayScore(GAME_ID, playerName, roundId);
  const submitScore = useSubmitMinigameScore();

  const puzzle = useMemo(() => {
    const seed = dateSeed(roundId ?? todayDate());
    return generateZipPuzzle(seededRandom(seed + 4));
  }, [roundId]);
  const maxCheckpoint = useMemo(() => Math.max(...puzzle.checkpoints.flat()), [puzzle]);

  const [path, setPath] = useState<[number, number][]>([]);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [blocked, setBlocked] = useState<Blocked>(null);
  // Start, pause when you leave, resume where you were. The clock only counts time with the board open.
  const attempt = useMinigameAttempt<{ path?: [number, number][] }>(GAME_ID, playerName, roundId, deviceId);
  const elapsed = attempt.elapsedSec;
  const covered = !done && attempt.status !== 'running';
  const gridRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const lineFrameRef = useRef<number | null>(null);
  const isDragging = useRef(false);
  const pathRef = useRef<[number, number][]>([]);
  const pendingPathRef = useRef<[number, number][]>([]);
  const gridMetricsRef = useRef<GridMetrics | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastPointerCellRef = useRef<[number, number] | null>(null);
  /** Where the finger is, in board units, so the line's end can follow it between cells */
  const pointerRef = useRef<[number, number] | null>(null);
  const lineRef = useRef<SVGPolylineElement>(null);
  const headRef = useRef<SVGCircleElement>(null);
  const doneRef = useRef(false);
  const blockedTimer = useRef<number>();
  const [pulseCp, setPulseCp] = useState(0);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const prevLenRef = useRef(0);

  useEffect(() => {
    pathRef.current = path;
  }, [path]);
  useEffect(() => {
    doneRef.current = done;
  }, [done]);

  // Coming back to a game you started: put your line back where you left it
  useEffect(() => {
    const saved = attempt.savedProgress?.path;
    if (Array.isArray(saved) && saved.length) {
      pathRef.current = saved;
      prevLenRef.current = saved.length; // no buzz for the restored cells
      setPath(saved);
      setStarted(true);
    }
  }, [attempt.savedProgress]);

  // Save the line as you draw it
  const saveProgress = attempt.saveProgress;
  useEffect(() => {
    if (attempt.status === 'running') saveProgress({ path });
  }, [path, attempt.status, saveProgress]);

  // Feel: a tick for every new cell, a stronger beat (and a pulse) when you reach the next number
  useEffect(() => {
    const grew = path.length > prevLenRef.current;
    prevLenRef.current = path.length;
    if (!grew || path.length === 0) return;
    const [hr, hc] = path[path.length - 1];
    const cp = puzzle.checkpoints[hr][hc];
    if (cp > 0) {
      setPulseCp(cp);
      buzz([10, 30, 10]);
      window.setTimeout(() => setPulseCp(0), 500);
    } else {
      buzz(4);
    }
  }, [path, puzzle]);

  useEffect(() => {
    return () => {
      if (frameRef.current != null) window.cancelAnimationFrame(frameRef.current);
      if (lineFrameRef.current != null) window.cancelAnimationFrame(lineFrameRef.current);
      window.clearTimeout(blockedTimer.current);
    };
  }, []);

  /** A blocked move says why (and a wall flashes red) instead of shaking the board */
  const block = useCallback((msg: string, wall?: string) => {
    buzz(40);
    setBlocked({ msg, wall });
    window.clearTimeout(blockedTimer.current);
    blockedTimer.current = window.setTimeout(() => setBlocked(null), 1200);
  }, []);

  const getNextRequiredCheckpoint = useCallback((currentPath: [number, number][]) => {
    // Find checkpoints already visited in order
    let nextCpValue = 1;
    for (const [pr, pc] of currentPath) {
      if (puzzle.checkpoints[pr][pc] === nextCpValue) {
        nextCpValue++;
      }
    }
    return nextCpValue;
  }, [puzzle]);

  /** Why a step from one cell to its neighbour isn't allowed ('' when it is) */
  const stepProblem = useCallback((r: number, c: number, nr: number, nc: number, currentPath: [number, number][]) => {
    if (nr < 0 || nr >= puzzle.size || nc < 0 || nc >= puzzle.size) return 'edge';
    if (puzzle.walls.has(wallKey(r, c, nr, nc))) return 'wall';
    if (currentPath.some(([pr, pc]) => pr === nr && pc === nc)) return 'used';
    const cp = puzzle.checkpoints[nr][nc];
    if (cp > 0 && cp !== getNextRequiredCheckpoint(currentPath)) return 'order';
    return '';
  }, [puzzle, getNextRequiredCheckpoint]);

  /**
   * Draws the line straight on the SVG, without a React render, so it keeps up with the finger.
   * The line runs through the centres of the cells you've drawn, and its end follows the pointer
   * towards the next cell (or back), stopping short at walls, edges and used cells.
   */
  const drawLine = useCallback(() => {
    lineFrameRef.current = null;
    const line = lineRef.current;
    const head = headRef.current;
    if (!line || !head) return;
    const p = pathRef.current;
    const n = p.length;
    if (!n) {
      line.setAttribute('points', '');
      head.setAttribute('visibility', 'hidden');
      return;
    }
    const pts = p.map(([r, c]) => [ctr(c), ctr(r)] as [number, number]);
    const [lr, lc] = p[n - 1];
    const [lx, ly] = pts[n - 1];
    let end: [number, number] = [lx, ly];
    let goingBack = false;
    const ptr = pointerRef.current;
    if (ptr && isDragging.current && !doneRef.current) {
      const dx = ptr[0] - lx;
      const dy = ptr[1] - ly;
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const d = horizontal ? dx : dy;
      const dir = Math.sign(d) || 1;
      let reach = Math.min(Math.abs(d), S / 2);
      const prev = n > 1 ? p[n - 2] : null;
      goingBack = !!prev && (horizontal ? prev[0] === lr && prev[1] === lc + dir : prev[1] === lc && prev[0] === lr + dir);
      if (!goingBack) {
        const problem = stepProblem(lr, lc, horizontal ? lr : lr + dir, horizontal ? lc + dir : lc, p);
        if (problem === 'edge' || problem === 'wall') reach = Math.min(reach, S / 2 - 10);
        else if (problem) reach = Math.min(reach, S * 0.2);
      }
      end = horizontal ? [lx + dir * reach, ly] : [lx, ly + dir * reach];
    }
    const shown = goingBack ? [...pts.slice(0, n - 1), end] : [...pts, end];
    line.setAttribute('points', shown.map(([x, y]) => `${x},${y}`).join(' '));
    head.setAttribute('cx', String(end[0]));
    head.setAttribute('cy', String(end[1]));
    // No dot on top of a number when the line rests on one
    const restingOnNumber = end[0] === lx && end[1] === ly && puzzle.checkpoints[lr][lc] > 0;
    head.setAttribute('visibility', doneRef.current || restingOnNumber ? 'hidden' : 'visible');
  }, [stepProblem, puzzle]);

  const scheduleLine = useCallback(() => {
    if (lineFrameRef.current == null) lineFrameRef.current = window.requestAnimationFrame(drawLine);
  }, [drawLine]);

  // Redraw after every committed change (new cell, undo, restore, finish)
  useLayoutEffect(() => {
    drawLine();
  }, [path, done, covered, drawLine]);

  const tryAddCell = useCallback((r: number, c: number, currentPath: [number, number][]) => {
    if (done) return currentPath;
    const { size, checkpoints } = puzzle;
    if (r < 0 || r >= size || c < 0 || c >= size) return currentPath;

    // If path is empty, must start at checkpoint 1
    if (currentPath.length === 0) {
      if (checkpoints[r][c] === 1) {
        if (!started) setStarted(true);
        return [[r, c] as [number, number]];
      }
      block('Start on 1');
      return currentPath;
    }

    // Already in path?
    if (currentPath.some(([pr, pc]) => pr === r && pc === c)) return currentPath;

    const last = currentPath[currentPath.length - 1];
    if (Math.abs(last[0] - r) + Math.abs(last[1] - c) !== 1) return currentPath;
    if (puzzle.walls.has(wallKey(last[0], last[1], r, c))) {
      block('Wall: go around', wallKey(last[0], last[1], r, c));
      return currentPath;
    }

    // A number can only be reached in order
    const nextCp = getNextRequiredCheckpoint(currentPath);
    const cellCp = checkpoints[r][c];
    if (cellCp > 0 && cellCp !== nextCp) {
      block(`Hit ${nextCp} first`);
      return currentPath;
    }

    return [...currentPath, [r, c] as [number, number]];
  }, [done, puzzle, started, block, getNextRequiredCheckpoint]);

  const checkWin = useCallback(async (currentPath: [number, number][]) => {
    if (currentPath.length === puzzle.size * puzzle.size) {
      setDone(true);
      doneRef.current = true;
      const time = attempt.finish();
      const score = Math.max(1, Math.round(settings.labyrinth_max_points / (1 + time / (settings.labyrinth_time_param * 2))));
      buzz([15, 50, 15, 50, 30]);
      window.setTimeout(() => setFinalScore(score), 600);
      await submitScore.mutateAsync({
        game_id: GAME_ID,
        player_name: playerName,
        device_id: deviceId,
        score,
        round_id: roundId,
        meta: { time_seconds: time },
      });
    }
  }, [puzzle, attempt, settings, playerName, deviceId, submitScore, roundId]);

  const schedulePathRender = useCallback((nextPath: [number, number][]) => {
    pathRef.current = nextPath;
    pendingPathRef.current = nextPath;

    if (frameRef.current != null) return;

    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setPath(pendingPathRef.current);
    });
  }, []);

  const trimPathToCell = useCallback((r: number, c: number, currentPath: [number, number][]) => {
    const existingIndex = currentPath.findIndex(([pr, pc]) => pr === r && pc === c);
    if (existingIndex === -1) return null;
    return currentPath.slice(0, existingIndex + 1);
  }, []);

  const updateGridMetrics = useCallback(() => {
    if (!gridRef.current) return null;
    const rect = gridRef.current.getBoundingClientRect();
    const metrics = {
      left: rect.left,
      top: rect.top,
      cellW: rect.width / puzzle.size,
      cellH: rect.height / puzzle.size,
    };
    gridMetricsRef.current = metrics;
    return metrics;
  }, [puzzle.size]);

  /** Pointer position in board units, plus the cell it's in (null when off the board) */
  const readPointer = useCallback((clientX: number, clientY: number) => {
    const m = gridMetricsRef.current ?? updateGridMetrics();
    if (!m) return null;
    const x = ((clientX - m.left) / m.cellW) * S;
    const y = ((clientY - m.top) / m.cellH) * S;
    const c = Math.floor(x / S);
    const r = Math.floor(y / S);
    const cell: [number, number] | null = r >= 0 && r < puzzle.size && c >= 0 && c < puzzle.size ? [r, c] : null;
    return { pos: [x, y] as [number, number], cell };
  }, [puzzle.size, updateGridMetrics]);

  const applyCellToPath = useCallback((r: number, c: number) => {
    const currentPath = pathRef.current;
    const trimmedPath = trimPathToCell(r, c, currentPath);
    if (trimmedPath && trimmedPath.length !== currentPath.length) {
      schedulePathRender(trimmedPath);
      return;
    }
    const last = currentPath[currentPath.length - 1];
    if (last && last[0] === r && last[1] === c) return;

    const nextPath = tryAddCell(r, c, currentPath);
    if (nextPath !== currentPath) {
      schedulePathRender(nextPath);
      checkWin(nextPath);
    }
  }, [trimPathToCell, schedulePathRender, tryAddCell, checkWin]);

  /** Fast drags can skip cells: fill in the cells between, one step at a time */
  const processPointerCell = useCallback((cell: [number, number]) => {
    const previousCell = lastPointerCellRef.current;
    if (!previousCell) {
      applyCellToPath(cell[0], cell[1]);
      lastPointerCellRef.current = cell;
      return;
    }
    if (previousCell[0] === cell[0] && previousCell[1] === cell[1]) return;
    let [r, c] = previousCell;
    while (r !== cell[0] || c !== cell[1]) {
      const rowDelta = cell[0] - r;
      const colDelta = cell[1] - c;
      if (Math.abs(colDelta) > Math.abs(rowDelta)) c += Math.sign(colDelta);
      else if (rowDelta !== 0) r += Math.sign(rowDelta);
      else c += Math.sign(colDelta);
      applyCellToPath(r, c);
    }
    lastPointerCellRef.current = cell;
  }, [applyCellToPath]);

  const stopDragging = useCallback((pointerId?: number) => {
    if (pointerId != null && activePointerIdRef.current != null && activePointerIdRef.current !== pointerId) {
      return;
    }
    isDragging.current = false;
    activePointerIdRef.current = null;
    lastPointerCellRef.current = null;
    gridMetricsRef.current = null;
    pointerRef.current = null;
    scheduleLine(); // the loose end snaps back to the last cell
  }, [scheduleLine]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (done || covered) return;
    e.preventDefault();
    updateGridMetrics();
    isDragging.current = true;
    activePointerIdRef.current = e.pointerId;
    lastPointerCellRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = readPointer(e.clientX, e.clientY);
    if (!p) return;
    pointerRef.current = p.pos;
    if (p.cell) processPointerCell(p.cell);
    scheduleLine();
  }, [done, covered, updateGridMetrics, readPointer, processPointerCell, scheduleLine]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current || activePointerIdRef.current !== e.pointerId) return;
    const p = readPointer(e.clientX, e.clientY);
    if (!p) return;
    pointerRef.current = p.pos;
    if (p.cell) processPointerCell(p.cell);
    scheduleLine();
  }, [readPointer, processPointerCell, scheduleLine]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    stopDragging(e.pointerId);
  }, [stopDragging]);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  if (todayScore && !done) {
    return (
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-lg">🌀 Zip</CardTitle></CardHeader>
        <CardContent className="text-center py-6 space-y-2">
          <CheckCircle className="h-10 w-10 text-green-500 mx-auto" />
          <p className="font-medium">{todayScore.score} pts</p>
          <p className="text-xs text-muted-foreground">
            {formatTime((todayScore.meta as any)?.time_seconds ?? 0)}
          </p>
          <div className="pt-3"><ChallengeColleague playerName={playerName} roundId={roundId} game="labyrinth" /></div>
        </CardContent>
      </Card>
    );
  }

  // The board fits inside the card on phones and stays a comfortable size on laptops
  const cellSize = isMobile
    ? `min(calc((100vw - 1.75rem) / ${puzzle.size}), calc((100vh - 15rem) / ${puzzle.size}), 5rem)`
    : `min(calc((100vw - 3rem) / ${puzzle.size}), calc((100vh - 15rem) / ${puzzle.size}), 4rem)`;
  const W = S * puzzle.size;
  const nextCp = getNextRequiredCheckpoint(path);
  const total = puzzle.size * puzzle.size;
  const lineColor = done ? '#16a34a' : 'hsl(var(--primary))';

  const walls = [...puzzle.walls].map((key) => {
    const [[r1, c1], [r2, c2]] = key.split('-').map((s) => s.split(',').map(Number));
    const sameRow = r1 === r2;
    return sameRow
      ? { key, x1: c2 * S, y1: r1 * S + 10, x2: c2 * S, y2: r1 * S + S - 10 }
      : { key, x1: c1 * S + 10, y1: r2 * S, x2: c1 * S + S - 10, y2: r2 * S };
  });

  const checkpoints: { r: number; c: number; n: number }[] = [];
  puzzle.checkpoints.forEach((row, r) => row.forEach((n, c) => n > 0 && checkpoints.push({ r, c, n })));
  const nextAt = checkpoints.find((cp) => cp.n === nextCp);

  return (
    <Card className="transition-all">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">🌀 Zip</CardTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {formatTime(elapsed)}</span>
          <span className="ml-auto">{path.length}/{total} cells</span>
        </div>
        {/* What to do next, or why a move didn't work */}
        <div className="flex h-7 items-center text-sm" aria-live="polite">
          {done ? (
            <span className="font-semibold text-green-600">Every cell!</span>
          ) : blocked ? (
            <span className="font-semibold text-destructive">{blocked.msg}</span>
          ) : nextCp <= maxCheckpoint ? (
            <span className="flex items-center gap-2">
              Next
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-foreground px-1.5 text-xs font-bold text-background">{nextCp}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Fill the rest of the cells</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Draw one line from 1 through every cell, passing the numbers in order. Drag back over your line to undo.
        </p>
      </CardHeader>
      <CardContent className={isMobile ? 'px-0' : 'px-4'}>
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <div
              ref={gridRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`cursor-pointer select-none ${covered ? 'invisible' : ''}`}
              style={{ width: `calc(${cellSize} * ${puzzle.size})`, height: `calc(${cellSize} * ${puzzle.size})`, touchAction: 'none' }}
            >
              <svg viewBox={`0 0 ${W} ${W}`} className="block h-full w-full" aria-label="Zip board">
                {/* Cells */}
                {Array.from({ length: puzzle.size * puzzle.size }, (_, i) => {
                  const r = Math.floor(i / puzzle.size);
                  const c = i % puzzle.size;
                  return <rect key={i} x={c * S + 3} y={r * S + 3} width={S - 6} height={S - 6} rx={16} style={{ fill: 'hsl(var(--muted))' }} />;
                })}
                {/* Your line: drawn straight on the SVG while you drag (see drawLine) */}
                <polyline
                  ref={lineRef}
                  fill="none"
                  style={{ stroke: lineColor }}
                  strokeWidth={S * 0.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Walls sit on the line between two cells */}
                {walls.map((w) => (
                  <line
                    key={w.key}
                    x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2}
                    style={{ stroke: blocked?.wall === w.key ? 'hsl(var(--destructive))' : 'hsl(var(--foreground))' }}
                    strokeWidth={blocked?.wall === w.key ? 12 : 9}
                    strokeLinecap="round"
                  />
                ))}
                {/* A ring on the number to reach next */}
                {nextAt && !done && (
                  <circle cx={ctr(nextAt.c)} cy={ctr(nextAt.r)} r={S * 0.37} fill="none" style={{ stroke: 'hsl(var(--primary))' }} strokeWidth={5} className="animate-pulse" />
                )}
                {/* Numbers */}
                {checkpoints.map(({ r, c, n }) => (
                  <g
                    key={n}
                    className={pulseCp === n ? 'pairs-pop' : ''}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  >
                    <circle cx={ctr(c)} cy={ctr(r)} r={S * 0.28} style={{ fill: 'hsl(var(--foreground))' }} />
                    <text
                      x={ctr(c)}
                      y={ctr(r)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={S * 0.32}
                      fontWeight={700}
                      style={{ fill: 'hsl(var(--background))' }}
                    >
                      {n}
                    </text>
                  </g>
                ))}
                {/* The end of your line */}
                <circle ref={headRef} r={S * 0.13} fill="white" visibility="hidden" />
              </svg>
            </div>
            {covered && (
              <ReadyCover
                status={attempt.status}
                rules="Draw one line from 1 through every cell, passing the numbers in order. Drag back over your line to undo."
                elapsedSec={elapsed}
                onStart={attempt.start}
                onResume={attempt.resume}
              />
            )}
          </div>
        </div>

        <GameCelebration open={done && finalScore !== null} emoji="🌀" title="Every cell!" points={finalScore} details={[`in ${formatTime(elapsed)}`]} />

        {done && (
          <div className="text-center mt-3 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <p className="font-semibold">🎉 Every cell, in {formatTime(elapsed)}!</p>
            {finalScore !== null && (
              <p className="mt-1 text-3xl font-bold text-primary tabular-nums animate-in zoom-in-50 duration-500">{finalScore} pts</p>
            )}
          </div>
        )}

        {done && <div className="mt-4"><ChallengeColleague playerName={playerName} roundId={roundId} game="labyrinth" /></div>}
      </CardContent>
    </Card>
  );
}
