import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { todayDate } from "@/hooks/useMinigameScore";
import { byName } from "@/lib/byName";
import { addDays, chartDays, countActivity, type Person, type RawActivity } from "@/lib/managerActivity";

export type Period = 30 | 90 | "all";
/** The first day anything was saved */
const FIRST_DAY = "2026-02-01";
const PAGE = 1000;

/** Every row since a day. The database hands out 1,000 at most per request, so ask until there are no more. */
async function everything(table: string, columns: string, dateColumn: string, since: string) {
  const out: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from(table)
      .select(columns)
      .gte(dateColumn, since)
      .order(dateColumn, { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

const SOURCES: Record<keyof RawActivity, [label: string, table: string, columns: string, date: string]> = {
  visits: ["Page openings", "visit_logs", "player_name, visited_at", "visited_at"],
  minigames: ["Games", "minigame_scores", "game_id, player_name, date, meta", "date"],
  wordle: ["Wordle", "wordle_scores", "player_name, created_at", "created_at"],
  guesses: ["GeoGuessr", "guesses", "player_name, created_at", "created_at"],
  votes: ["Polls", "votes", "player_name, created_at", "created_at"],
  songs: ["Music", "youtube_queue", "queued_by, created_at", "created_at"],
  kudos: ["Kudos", "positive_messages", "created_by, created_at", "created_at"],
};

/** Who did what on which day, for Manager → Activity and People */
export function useManagerActivity(period: Period) {
  const today = todayDate();
  const from = period === "all" ? FIRST_DAY : addDays(today, -(period - 1));

  const activity = useQuery({
    queryKey: ["manager-activity", from],
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const raw = { visits: [], minigames: [], wordle: [], guesses: [], votes: [], songs: [], kudos: [] } as RawActivity;
      // One part failing shouldn't empty the whole chart: say which part is missing instead
      const missing: string[] = [];
      await Promise.all(
        (Object.keys(SOURCES) as (keyof RawActivity)[]).map(async (key) => {
          const [label, table, columns, date] = SOURCES[key];
          try {
            (raw[key] as unknown[]) = await everything(table, columns, date, from);
          } catch (e) {
            console.error(`Couldn't load ${table}`, e);
            missing.push(label);
          }
        })
      );
      return { raw, missing, from };
    },
  });

  const people = useQuery({
    queryKey: ["manager-people"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("players").select("name, avatar, office, department");
      if (error) throw error;
      return ((data ?? []) as Person[]).sort(byName);
    },
  });

  return useMemo(() => {
    const counts = countActivity(activity.data?.raw ?? { visits: [], minigames: [], wordle: [], guesses: [], votes: [], songs: [], kudos: [] });
    let start = activity.data?.from ?? from;
    // "All": start at the first day with something on it
    if (period === "all") start = [...(counts.get("visit")?.keys() ?? [])].sort()[0] ?? start;
    return {
      loading: activity.isPending || people.isPending,
      updating: activity.isPlaceholderData,
      missing: [...(activity.data?.missing ?? []), ...(people.isError ? ["Offices and departments"] : [])],
      counts,
      today,
      days: chartDays(start, today, counts),
      players: people.data ?? [],
      people: new Map((people.data ?? []).map((p) => [p.name, p])),
    };
  }, [activity.data, activity.isPending, activity.isPlaceholderData, people.data, people.isPending, people.isError, from, period, today]);
}

export type ManagerActivity = ReturnType<typeof useManagerActivity>;

/** People on the team list who haven't made a profile (admin only). Null when the list can't be read. */
export function useNeverJoined() {
  return useQuery({
    queryKey: ["manager-never-joined"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Person[] | null> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_roster");
      if (error) return null;
      return ((data ?? []) as { full_name: string; department: string; office: string | null; player_name: string | null }[])
        .filter((r) => !r.player_name)
        .map((r) => ({ name: r.full_name, avatar: null, office: r.office, department: r.department }))
        .sort(byName);
    },
  });
}
