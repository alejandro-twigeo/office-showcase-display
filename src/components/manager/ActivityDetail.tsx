import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { ManagerActivity } from "@/hooks/useManagerActivity";
import { OFFICES } from "@/hooks/useOfficeActivity";
import { compareNames } from "@/lib/byName";
import { DEPARTMENTS, ROW_BY_ID, VISIT, doneBy, formatDay, isGame, peopleOn, rankFor } from "@/lib/managerActivity";

/** A ball (row + day), a whole day, a whole row, or one person */
export interface Picked { row?: string; day?: string; person?: string }

const times = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`;

/** The people behind what's picked in the chart */
export function ActivityDetail({
  data, picked, onPick, onPerson, only,
}: {
  data: ManagerActivity;
  picked: Picked;
  onPick: (p: Picked) => void;
  onPerson: (name: string) => void;
  /** The offices or departments chosen in the chart, if any */
  only: { label: string; has: (name: string) => boolean } | null;
}) {
  const { counts, days, people } = data;
  const keep = (name: string) => !only || only.has(name);
  const row = picked.row ? ROW_BY_ID.get(picked.row) : undefined;
  const period = days.length ? `${formatDay(days[0], { day: "numeric", month: "short" })} to ${formatDay(days.at(-1)!, { day: "numeric", month: "short" })}` : "";

  const Who = ({ name, note, bar }: { name: string; note?: React.ReactNode; bar?: number }) => {
    const p = people.get(name);
    return (
      <li>
        <button
          type="button"
          onClick={() => onPerson(name)}
          title={[name, p?.department, p?.office && OFFICES[p.office]?.city].filter(Boolean).join(", ")}
          className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlayerAvatar avatar={p?.avatar} name={name} size="1.6em" still />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5">
              <span className="truncate font-medium">{name}</span>
              <span className="shrink-0 text-[11px]" aria-hidden>
                {p?.office ? OFFICES[p.office]?.flag : ""} {p?.department ? DEPARTMENTS[p.department] : ""}
              </span>
            </span>
            {bar != null && (
              <span className="mt-1 block h-1 rounded-full bg-secondary">
                <span className="block h-full rounded-full bg-foreground/40" style={{ width: `${bar * 100}%` }} />
              </span>
            )}
          </span>
          {note && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{note}</span>}
        </button>
      </li>
    );
  };

  let title = "";
  let sub = "";
  let body: React.ReactNode = null;

  if (picked.person) {
    const name = picked.person;
    const came = days.filter((d) => peopleOn(counts, VISIT, d).has(name));
    const done = doneBy(counts, name, days).sort((a, b) => b.times - a.times);
    title = name;
    sub = came.length ? `In on ${times(came.length, ["day", "days"])}, last ${formatDay(came.at(-1)!)}` : "Not in during this period";
    body = (
      <ul className="space-y-0.5">
        {done.map(({ row: r, times: n }) => (
          <li key={r.id}>
            <button type="button" onClick={() => onPick({ row: r.id })} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-sm hover:bg-secondary">
              <span aria-hidden>{r.emoji}</span>
              <span className="flex-1 font-medium">{r.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{isGame(r.id) ? `${n}×` : times(n, r.unit)}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (row && picked.day) {
    const list = [...peopleOn(counts, row.id, picked.day)].filter(([n]) => keep(n)).sort((a, b) => compareNames(a[0], b[0]));
    title = row.name;
    sub = `${formatDay(picked.day)}, ${times(list.length, ["person", "people"])}`;
    body = (
      <ul className="space-y-0.5">
        {list.map(([n, c]) => (
          <Who
            key={n}
            name={n}
            note={row.id === VISIT ? doneBy(counts, n, [picked.day!]).map((x) => x.row.emoji).join(" ") : row.group === "together" ? times(c, row.unit) : undefined}
          />
        ))}
      </ul>
    );
  } else if (row) {
    const list = rankFor(counts, row.id, days).filter((p) => keep(p.name));
    title = row.name;
    sub = `${period}, ${times(list.length, ["person", "people"])}`;
    body = (
      <ul className="space-y-0.5">
        {list.map((p) => (
          <Who key={p.name} name={p.name} bar={p.times / list[0].times} note={isGame(row.id) ? `${p.times}×` : times(p.times, row.unit)} />
        ))}
      </ul>
    );
  } else if (picked.day) {
    const day = picked.day;
    const all = [...peopleOn(counts, VISIT, day).keys()].filter(keep).sort(compareNames);
    const played = all.filter((n) => doneBy(counts, n, [day]).some((x) => isGame(x.row.id)));
    const rest = all.filter((n) => !played.includes(n));
    title = day === data.today ? "Today" : formatDay(day, { weekday: "long", day: "numeric", month: "long" });
    sub = `${all.length} came in, ${played.length} played`;
    const part = (label: string, names: string[]) =>
      names.length > 0 && (
        <div>
          <p className="px-1.5 pb-0.5 text-xs font-medium text-muted-foreground">{label}</p>
          <ul className="space-y-0.5">
            {names.map((n) => (
              <Who key={n} name={n} note={<span title={doneBy(counts, n, [day]).map((x) => x.row.name).join(", ")}>{doneBy(counts, n, [day]).map((x) => x.row.emoji).join(" ")}</span>} />
            ))}
          </ul>
        </div>
      );
    body = (
      <div className="space-y-3">
        {part("Played", played)}
        {part("Came in, didn't play", rest)}
      </div>
    );
  }

  return (
    <aside aria-live="polite" className="rounded-xl border p-3 lg:relative">
      <div className="flex max-h-[26rem] flex-col lg:absolute lg:inset-3 lg:max-h-none">
        <div className="px-1.5 pb-2">
          <p className="text-base font-semibold">{row && !picked.person ? `${row.emoji} ` : ""}{title}</p>
          <p className="text-xs text-muted-foreground">{sub}{only && !picked.person ? `, ${only.label} only` : ""}</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {body}
          {/(^|, )0 (came|people)/.test(sub) && <p className="px-1.5 py-6 text-sm text-muted-foreground">Nobody here.</p>}
        </div>
      </div>
    </aside>
  );
}
