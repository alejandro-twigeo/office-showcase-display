import { OFFICES } from "@/hooks/useOfficeActivity";
import { parseQueuedBy } from "@/lib/dedication";
import { compareNames } from "@/lib/byName";

/**
 * The numbers behind Manager → Activity: who did what, on which day.
 * Plain functions, no database calls (those are in hooks/useManagerActivity.ts).
 */

/* ── Rows of the chart ──────────────────────────────────────────────────────── */

export type RowGroup = "people" | "games" | "together";
export interface ActivityRow {
  id: string;
  name: string;
  emoji: string;
  group: RowGroup;
  /** What one of these is called: "3 songs" */
  unit: [one: string, many: string];
  /** Left out when nobody did it in the period (games that no longer run) */
  hideEmpty?: boolean;
}

const game = (id: string, name: string, emoji: string, hideEmpty = false): ActivityRow => ({
  id, name, emoji, group: "games", unit: ["game", "games"], hideEmpty,
});

export const VISIT = "visit";
export const ROWS: ActivityRow[] = [
  { id: VISIT, name: "Came in", emoji: "👋", group: "people", unit: ["day", "days"] },
  game("wordle", "Wordle", "🟩"),
  game("city_guess", "City Guess", "🏙️"),
  game("color_memory", "Color Memory", "🎨"),
  game("this_or_that", "This or That", "⚖️"),
  game("sudoku", "Sudoku", "🔢"),
  game("pairs", "Pairs", "🃏"),
  game("labyrinth", "Zip", "🌀"),
  game("riddle", "Riddle", "🧩"),
  game("team_riddle", "Team riddle", "🧠"),
  game("geoguessr", "GeoGuessr", "📍", true),
  { id: "poll", name: "Polls", emoji: "🗳️", group: "together", unit: ["vote", "votes"] },
  { id: "music", name: "Music", emoji: "🎵", group: "together", unit: ["song", "songs"] },
  { id: "kudos", name: "Kudos", emoji: "💛", group: "together", unit: ["kudos", "kudos"] },
  { id: "challenge", name: "Challenges", emoji: "🥊", group: "together", unit: ["challenge", "challenges"] },
];
export const ROW_BY_ID = new Map(ROWS.map((r) => [r.id, r]));
export const isGame = (row: string) => ROW_BY_ID.get(row)?.group === "games";

/* ── From database rows to "who did what, when" ─────────────────────────────── */

export interface RawActivity {
  visits: { player_name: string | null; visited_at: string }[];
  minigames: { game_id: string; player_name: string; date: string; meta?: { from?: string } | null }[];
  wordle: { player_name: string; created_at: string }[];
  guesses: { player_name: string; created_at: string | null }[];
  votes: { player_name: string; created_at: string | null }[];
  songs: { queued_by: string; created_at: string | null }[];
  kudos: { created_by: string; created_at: string }[];
}

export interface Person {
  name: string;
  avatar: string | null;
  office: string | null;
  department: string | null;
}

/** row → day → person → how many times */
export type Counts = Map<string, Map<string, Map<string, number>>>;

/** Songs YouTube Mix adds by itself (MIX_BY in hooks/useYoutubeQueue) aren't a person's */
const MIX = "🎵 YouTube Mix";
const dayOf = (iso: string | null | undefined) => String(iso ?? "").slice(0, 10);

export function countActivity(raw: RawActivity): Counts {
  const counts: Counts = new Map();
  /** `once`: a game counts once per person per day, however many tries it took */
  const add = (row: string, day: string, who: string | null | undefined, once = false) => {
    const name = who?.trim();
    if (!name || !day || !ROW_BY_ID.has(row)) return;
    const days = counts.get(row) ?? counts.set(row, new Map()).get(row)!;
    const people = days.get(day) ?? days.set(day, new Map()).get(day)!;
    people.set(name, once ? 1 : (people.get(name) ?? 0) + 1);
    // Anything you do means you were there, also from before page openings were logged
    if (row !== VISIT) add(VISIT, day, name, true);
  };
  for (const v of raw.visits) add(VISIT, dayOf(v.visited_at), v.player_name, true);
  for (const s of raw.minigames) {
    // A challenge is saved under "from>to>game", with who sent it in meta
    if (s.game_id === "challenge") add("challenge", s.date, s.meta?.from);
    else add(s.game_id, s.date, s.player_name, true);
  }
  for (const w of raw.wordle) add("wordle", dayOf(w.created_at), w.player_name, true);
  for (const g of raw.guesses) add("geoguessr", dayOf(g.created_at), g.player_name, true);
  for (const v of raw.votes) add("poll", dayOf(v.created_at), v.player_name);
  for (const s of raw.songs) if (s.queued_by !== MIX) add("music", dayOf(s.created_at), parseQueuedBy(s.queued_by).from);
  for (const k of raw.kudos) add("kudos", dayOf(k.created_at), k.created_by);
  return counts;
}

export const peopleOn = (c: Counts, row: string, day: string): Map<string, number> => c.get(row)?.get(day) ?? new Map();

/** The same counts with one person left out (to see the chart without yourself) */
export function without(c: Counts, name: string): Counts {
  const out: Counts = new Map();
  for (const [row, days] of c) {
    const kept = new Map<string, Map<string, number>>();
    for (const [day, people] of days) {
      const rest = new Map(people);
      rest.delete(name);
      if (rest.size) kept.set(day, rest);
    }
    out.set(row, kept);
  }
  return out;
}

/* ── Days (UTC calendar, like the games) ────────────────────────────────────── */

export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Mon = 0 … Sun = 6 */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
export const formatDay = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });

/** Every workday from `from` to `to`, plus the weekend days when someone was there */
export function chartDays(from: string, to: string, c: Counts): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) < 5 || peopleOn(c, VISIT, d).size) out.push(d);
  }
  return out;
}

/* ── Totals for the detail panel ────────────────────────────────────────────── */

export interface PersonTotal { name: string; days: number; times: number }

/** Who did this in the period: most days first, then A to Z */
export function rankFor(c: Counts, row: string, days: string[]): PersonTotal[] {
  const out = new Map<string, PersonTotal>();
  for (const day of days) {
    for (const [name, n] of peopleOn(c, row, day)) {
      const t = out.get(name) ?? out.set(name, { name, days: 0, times: 0 }).get(name)!;
      t.days += 1;
      t.times += n;
    }
  }
  return [...out.values()].sort((a, b) => b.times - a.times || compareNames(a.name, b.name));
}

/** The rows a person shows up in on these days, with how many times (not counting "Came in") */
export function doneBy(c: Counts, name: string, days: string[]): { row: ActivityRow; times: number }[] {
  return ROWS.filter((r) => r.id !== VISIT)
    .map((row) => ({ row, times: days.reduce((s, d) => s + (peopleOn(c, row.id, d).get(name) ?? 0), 0) }))
    .filter((x) => x.times > 0);
}

/* ── Colour by office, department or person ─────────────────────────────────── */

export type ColourBy = "office" | "department" | "person";
export const OTHER = "Other";
/** Checked for colour blindness, every pair (a ball can hold any mix of them) */
export const COLOURS = ["#EB6834", "#2A78D6", "#1BAF7A", "#4A3AA7", "#E2B100"];
export const GREY = "#98A1AE";
export const MAX_PEOPLE = 4;

export const DEPARTMENTS: Record<string, string> = { Analytics: "📊", Business: "💼", Creative: "🎨", "People & Culture": "🤝", Marketing: "📣" };

export interface Group { id: string; label: string; icon: string; colour: string }

/** The fixed groups, always in the same colour. People get theirs when picked. */
export function groupsFor(by: ColourBy, picked: string[]): Group[] {
  if (by === "person") return picked.map((n, i) => ({ id: n, label: n, icon: "", colour: COLOURS[i % COLOURS.length] }));
  const list =
    by === "office"
      ? Object.entries(OFFICES).map(([id, o]) => ({ id, label: o.city, icon: o.flag }))
      : Object.entries(DEPARTMENTS).map(([id, icon]) => ({ id, label: id, icon }));
  return [...list.map((g, i) => ({ ...g, colour: COLOURS[i] })), { id: OTHER, label: OTHER, icon: "", colour: GREY }];
}

export function groupOf(by: ColourBy, name: string, people: Map<string, Person>): string {
  if (by === "person") return name;
  const v = by === "office" ? people.get(name)?.office : people.get(name)?.department;
  const known = by === "office" ? OFFICES : DEPARTMENTS;
  return v && v in known ? v : OTHER;
}
