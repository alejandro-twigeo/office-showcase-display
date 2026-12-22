import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ActivityDetail, type Picked } from "@/components/manager/ActivityDetail";
import type { ManagerActivity, Period } from "@/hooks/useManagerActivity";
import { usePlayer } from "@/hooks/usePlayer";
import { compareNames } from "@/lib/byName";
import {
  GREY, MAX_PEOPLE, ROWS, VISIT, formatDay, groupOf, groupsFor, peopleOn, weekday, without,
  type ColourBy, type Group,
} from "@/lib/managerActivity";

/* Sizes in px */
const COL = 40;
const ROW = 38;
const GAP = 14; // between Came in, the games, and the rest
const AXIS = 46;
const R_MAX = 17;
const R_MIN = 3.5;

const PERIODS: [Period, string][] = [[30, "30 days"], [90, "3 months"], ["all", "All"]];
const COLOUR_BY: [ColourBy, string][] = [["office", "Office"], ["department", "Department"], ["person", "Person"]];

/** A slice of a ball, from share a to share b (0 to 1), clockwise from the top */
function slice(cx: number, cy: number, r: number, a: number, b: number) {
  const at = (t: number) => `${cx + r * Math.sin(t * 2 * Math.PI)} ${cy - r * Math.cos(t * 2 * Math.PI)}`;
  return `M${cx} ${cy}L${at(a)}A${r} ${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${at(b)}Z`;
}

function Segmented<T extends string | number>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-secondary p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            v === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

interface Ball { row: string; day: string; x: number; y: number; total: number; parts: { group: Group; n: number }[]; names: string[] }

/**
 * One ball per game (or poll, song…) and day. Its size is how many people, its colours are who:
 * by office, department or person. Tap a ball, a day or a name on the left to see the people behind it.
 */
export function ActivityChart({ data: all, period, onPeriod }: { data: ManagerActivity; period: Period; onPeriod: (p: Period) => void }) {
  // "Exclude <you>": the chart and the people next to it, as if you hadn't been there
  const me = usePlayer().player?.name;
  const [excludeMe, setExcludeMe] = useState(false);
  const data = useMemo(() => {
    if (!excludeMe || !me) return all;
    const counts = without(all.counts, me);
    return {
      ...all,
      counts,
      // A weekend day only you came in on goes too
      days: all.days.filter((d) => weekday(d) < 5 || peopleOn(counts, VISIT, d).size),
      players: all.players.filter((p) => p.name !== me),
    };
  }, [all, excludeMe, me]);
  const { counts, days, people, players, today } = data;
  const [by, setBy] = useState<ColourBy>("office");
  // Which offices, departments or people stand out. Empty: all of them.
  const [chosen, setChosen] = useState<string[]>([]);
  const [picked, setPicked] = useState<Picked>({ day: today });
  const [tip, setTip] = useState<{ ball: Ball; left: number; top: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => groupsFor(by, chosen), [by, chosen]);

  // Rows with their place on the page
  const rows = useMemo(() => {
    let y = 4;
    let last: string | null = null;
    return ROWS.filter((r) => !r.hideEmpty || days.some((d) => peopleOn(counts, r.id, d).size)).map((r) => {
      if (last && last !== r.group) y += GAP;
      last = r.group;
      const row = { ...r, y: y + ROW / 2 };
      y += ROW;
      return row;
    });
  }, [counts, days]);
  const plotH = (rows.at(-1)?.y ?? 0) + ROW / 2 + 4;
  const width = days.length * COL;

  const { balls, max } = useMemo(() => {
    const list: Ball[] = [];
    let most = 1;
    for (const r of rows) {
      days.forEach((day, i) => {
        const names = [...peopleOn(counts, r.id, day).keys()].sort(compareNames);
        if (!names.length) return;
        most = Math.max(most, names.length);
        const perGroup = new Map<string, number>();
        for (const n of names) {
          const g = groupOf(by, n, people);
          perGroup.set(g, (perGroup.get(g) ?? 0) + 1);
        }
        const parts = groups
          .filter((g) => !chosen.length || chosen.includes(g.id))
          .map((group) => ({ group, n: perGroup.get(group.id) ?? 0 }))
          .filter((p) => p.n > 0);
        list.push({ row: r.id, day, x: i * COL + COL / 2, y: r.y, total: names.length, parts, names });
      });
    }
    return { balls: list, max: most };
  }, [rows, days, counts, by, groups, chosen, people]);
  // The area, not the width, follows the number of people
  const radius = (n: number) => Math.max(R_MIN, R_MAX * Math.sqrt(n / max));

  // Open at today, and again when the period changes
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [period, width]);

  const pick = (p: Picked) => {
    setPicked(p);
    setTip(null);
    // On a phone the people are below the chart: bring them into view
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => detail.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    }
  };

  /** Arrow keys walk over the chart, one ball at a time */
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const day = days[Math.min(days.length - 1, Math.max(0, (picked.day ? days.indexOf(picked.day) : days.length - 1) + step[0]))];
    const at = picked.row ? rows.findIndex((r) => r.id === picked.row) + step[1] : 0;
    pick({ row: rows[Math.min(rows.length - 1, Math.max(0, at))].id, day });
    const el = scroller.current;
    const x = days.indexOf(day) * COL;
    if (el && (x < el.scrollLeft || x + COL > el.scrollLeft + el.clientWidth)) el.scrollLeft = x - el.clientWidth / 2;
  };

  const hover = (ball: Ball, e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !frame.current || !scroller.current) return;
    const box = frame.current.getBoundingClientRect();
    const plot = scroller.current.getBoundingClientRect();
    const x = plot.left - box.left + ball.x - scroller.current.scrollLeft;
    setTip({ ball, left: Math.min(Math.max(x, 100), box.width - 100), top: ball.y - radius(ball.total) - 8 });
  };

  const changeBy = (v: ColourBy) => {
    setBy(v);
    setChosen([]);
  };
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const showPerson = (name: string) => {
    pick({ person: name });
    setBy("person");
    setChosen([name]);
  };

  const selectedCol = picked.day ? days.indexOf(picked.day) : -1;
  const sizes = [...new Set([1, Math.max(2, Math.round(max / 3)), max])].filter((n) => n <= max);
  const hasOther = by !== "person" && balls.some((b) => b.names.some((n) => groupOf(by, n, people) === "Other"));

  // Someone picked in person view stays the person in the panel only while they're picked
  useEffect(() => {
    if (picked.person && by === "person" && !chosen.includes(picked.person)) setPicked({ day: today });
  }, [picked.person, by, chosen, today]);

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Colour by</span>
          <Segmented label="Colour by" options={COLOUR_BY} value={by} onChange={changeBy} />
        </div>
        {me && (
          <button
            type="button"
            aria-pressed={excludeMe}
            onClick={() => {
              setExcludeMe((v) => !v);
              setChosen((c) => (by === "person" ? c.filter((n) => n !== me) : c));
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              excludeMe ? "border-foreground/40 bg-secondary text-foreground" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            }`}
          >
            {excludeMe && <Check className="h-3.5 w-3.5" aria-hidden />}
            Exclude {me}
          </button>
        )}
        <div className="sm:ml-auto">
          <Segmented label="Period" options={PERIODS} value={period} onChange={onPeriod} />
        </div>
      </div>

      {/* Legend, which is also the filter */}
      <div className="flex min-h-8 flex-wrap items-center gap-1.5">
        {groups
          .filter((g) => g.id !== "Other" || hasOther)
          .map((g) => {
            const on = chosen.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(g.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  on ? "border-foreground/40 bg-card" : chosen.length ? "text-muted-foreground" : ""
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: chosen.length && !on ? "#D5D9DF" : g.colour }} />
                {g.label}
                {by === "person" && <X className="h-3 w-3 text-muted-foreground" aria-label="Remove" />}
              </button>
            );
          })}
        {by === "person" && chosen.length < MAX_PEOPLE && (
          <Select value="" onValueChange={(n) => setChosen((c) => [...c, n])}>
            <SelectTrigger className="h-8 w-44 text-xs" aria-label="Pick a person">
              <SelectValue placeholder={chosen.length ? "Compare with…" : "Pick a person"} />
            </SelectTrigger>
            <SelectContent>
              {players.filter((p) => !chosen.includes(p.name)).map((p) => (
                <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {by !== "person" && chosen.length > 0 && (
          <button type="button" onClick={() => setChosen([])} className="px-1.5 text-xs font-medium text-primary hover:underline">
            Show all
          </button>
        )}
        {/* What the sizes mean */}
        <span className="ml-auto hidden items-center gap-2 text-xs text-muted-foreground sm:inline-flex">
          {sizes.map((n) => (
            <span key={n} className="inline-flex items-center gap-1">
              <svg width={radius(n) * 2} height={radius(n) * 2} aria-hidden>
                <circle cx={radius(n)} cy={radius(n)} r={radius(n)} fill={GREY} />
              </svg>
              {n}
            </span>
          ))}
          people
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        {/* The chart */}
        <div ref={frame} className={`relative flex self-start transition-opacity ${data.updating ? "opacity-50" : ""}`}>
          <div className="relative w-28 shrink-0 sm:w-36" style={{ height: plotH + AXIS }}>
            {rows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => pick({ row: r.id })}
                aria-pressed={picked.row === r.id && !picked.day}
                title="Who, over the whole period"
                className={`absolute left-0 right-1 flex items-center gap-1.5 truncate rounded-md px-1.5 text-left text-xs font-semibold transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm ${
                  picked.row === r.id ? "bg-secondary" : ""
                }`}
                style={{ top: r.y - ROW / 2 + 3, height: ROW - 6 }}
              >
                <span aria-hidden>{r.emoji}</span>
                <span className="truncate">{r.name}</span>
              </button>
            ))}
          </div>

          <div
            ref={scroller}
            onScroll={() => setTip(null)}
            className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain"
          >
            <div className="relative" style={{ width, minWidth: "100%" }}>
              <svg
                width={width}
                height={plotH}
                role="application"
                aria-label="Activity per day. Use the arrow keys to move between days and games; the people are listed next to the chart."
                tabIndex={0}
                onKeyDown={onKey}
                onPointerLeave={() => setTip(null)}
                className="block rounded outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {selectedCol >= 0 && <rect x={selectedCol * COL} y={0} width={COL} height={plotH} rx={8} fill="hsl(var(--secondary))" />}
                {/* A line where each week starts */}
                {days.map((d, i) =>
                  i > 0 && weekday(d) < weekday(days[i - 1]) ? (
                    <line key={d} x1={i * COL} x2={i * COL} y1={0} y2={plotH} stroke="hsl(var(--border))" />
                  ) : null
                )}
                {rows.map((r) => (
                  <line key={r.id} x1={0} x2={width} y1={r.y} y2={r.y} stroke="hsl(var(--foreground) / 0.18)" strokeDasharray="2 5" />
                ))}
                {balls.map((b) => {
                  const shown = b.parts.reduce((s, p) => s + p.n, 0);
                  const plain = by === "person" && !chosen.length;
                  const r = radius(plain ? b.total : shown);
                  const isPicked = picked.row === b.row && picked.day === b.day;
                  let start = 0;
                  return (
                    <g key={`${b.row}|${b.day}`}>
                      {/* Everyone, faded, behind the ones you chose */}
                      {(plain || chosen.length > 0) && (
                        <circle cx={b.x} cy={b.y} r={radius(b.total)} fill={GREY} fillOpacity={plain ? 0.75 : 0.22} />
                      )}
                      {!plain && b.parts.length === 1 && <circle cx={b.x} cy={b.y} r={r} fill={b.parts[0].group.colour} />}
                      {!plain && b.parts.length > 1 &&
                        b.parts.map((p) => {
                          const from = start / shown;
                          start += p.n;
                          return (
                            <path key={p.group.id} d={slice(b.x, b.y, r, from, start / shown)} fill={p.group.colour} stroke="hsl(var(--card))" strokeWidth={1} />
                          );
                        })}
                      {isPicked && <circle cx={b.x} cy={b.y} r={radius(b.total) + 2.5} fill="none" stroke="hsl(var(--foreground))" strokeWidth={1.5} />}
                      {/* The whole square is the button, so small balls are easy to hit */}
                      <rect
                        x={b.x - COL / 2}
                        y={b.y - ROW / 2}
                        width={COL}
                        height={ROW}
                        fill="transparent"
                        className="cursor-pointer"
                        data-ball={`${b.row}|${b.day}`}
                        onClick={() => pick({ row: b.row, day: b.day })}
                        onPointerEnter={(e) => hover(b, e)}
                        onPointerLeave={() => setTip(null)}
                      />
                    </g>
                  );
                })}
              </svg>
              {/* Days */}
              <div className="flex" style={{ height: AXIS }}>
                {days.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    tabIndex={-1}
                    onClick={() => pick({ day: d })}
                    aria-label={formatDay(d)}
                    className={`flex shrink-0 flex-col items-center rounded-b-lg pt-1 text-[11px] leading-tight tabular-nums hover:bg-secondary ${
                      picked.day === d ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground"
                    }`}
                    style={{ width: COL }}
                  >
                    <span>{d === today ? "Today" : formatDay(d, { weekday: "short" })}</span>
                    <span>{Number(d.slice(8))}</span>
                    {(i === 0 || d.slice(0, 7) !== days[i - 1].slice(0, 7)) && (
                      <span className="font-semibold text-foreground">{formatDay(d, { month: "short" })}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {tip && (
            <div
              className="pointer-events-none absolute z-20 w-48 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg"
              style={{ left: tip.left, top: tip.top }}
            >
              <p className="font-semibold">
                {tip.ball.total} {tip.ball.total === 1 ? "person" : "people"}
              </p>
              <p className="text-muted-foreground">
                {rows.find((r) => r.id === tip.ball.row)?.name}, {formatDay(tip.ball.day)}
              </p>
              {by !== "person" || chosen.length ? (
                tip.ball.parts.map((p) => (
                  <p key={p.group.id} className="mt-0.5 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: p.group.colour }} />
                    <span className="flex-1 truncate">{p.group.label}</span>
                    {by !== "person" && <span className="tabular-nums">{p.n}</span>}
                  </p>
                ))
              ) : (
                <p className="mt-0.5">
                  {tip.ball.names.slice(0, 6).join(", ")}
                  {tip.ball.names.length > 6 ? ` and ${tip.ball.names.length - 6} more` : ""}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Who's behind it */}
        <div ref={detail} className="grid min-w-0">
        <ActivityDetail
          data={data}
          picked={picked}
          onPick={pick}
          onPerson={showPerson}
          only={by !== "person" && chosen.length ? { label: groups.filter((g) => chosen.includes(g.id)).map((g) => g.label).join(", "), has: (n) => chosen.includes(groupOf(by, n, people)) } : null}
        />
        </div>
      </div>
      {!peopleOn(counts, VISIT, today).size && <p className="text-xs text-muted-foreground">Nobody has been in yet today.</p>}
    </div>
  );
}
