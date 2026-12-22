import { AlertCircle, ArrowRight } from "lucide-react";
import type { ManagerActivity } from "@/hooks/useManagerActivity";
import { ROWS, VISIT, doneBy, isGame, peopleOn, weekday } from "@/lib/managerActivity";

export interface Todo { text: string; action?: string; onClick?: () => void }

/** Today against a usual workday, and anything that needs a look */
export function TodaySummary({ data, todos }: { data: ManagerActivity; todos: Todo[] }) {
  const { counts, days, today } = data;
  const stats = (day: string) => {
    const came = [...peopleOn(counts, VISIT, day).keys()];
    const total = (rows: string[]) => rows.reduce((s, r) => s + [...peopleOn(counts, r, day).values()].reduce((a, b) => a + b, 0), 0);
    return {
      came: came.length,
      played: came.filter((n) => doneBy(counts, n, [day]).some((x) => isGame(x.row.id))).length,
      games: total(ROWS.filter((r) => r.group === "games").map((r) => r.id)),
      votes: total(["poll"]),
      songs: total(["music"]),
    };
  };
  const now = stats(today);
  // Usual: the average of the last 10 workdays with someone in
  const past = days.filter((d) => d < today && weekday(d) < 5 && peopleOn(counts, VISIT, d).size).slice(-10).map(stats);
  const usual = (k: keyof typeof now) => (past.length ? Math.round(past.reduce((s, x) => s + x[k], 0) / past.length) : null);
  const tiles: [keyof typeof now, string][] = [["came", "came in"], ["played", "played"], ["games", "games played"], ["votes", "poll votes"], ["songs", "songs added"]];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <section aria-label="Today" className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
        {tiles.map(([k, label]) => (
          <div key={k}>
            <p className="text-3xl font-semibold leading-none">{now[k]}</p>
            <p className="mt-1.5 text-sm font-medium leading-tight">{label}</p>
            {usual(k) != null && <p className="text-xs text-muted-foreground">usually {usual(k)} a day</p>}
          </div>
        ))}
      </section>
      <section aria-label="Needs a look" className="text-sm">
        {todos.length === 0 ? (
          <p className="text-muted-foreground">Nothing needs you right now.</p>
        ) : (
          <ul className="space-y-1">
            {todos.map((t) => (
              <li key={t.text} className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span className="flex-1">{t.text}</span>
                {t.action && (
                  <button type="button" onClick={t.onClick} className="inline-flex shrink-0 items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
                    {t.action} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
