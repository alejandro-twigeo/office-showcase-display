import { UserCheck, UserMinus, UserX } from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { OFFICES } from "@/hooks/useOfficeActivity";
import type { ManagerActivity } from "@/hooks/useManagerActivity";
import { DEPARTMENTS, VISIT, doneBy, formatDay, isGame, peopleOn, type Person } from "@/lib/managerActivity";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Who came in during the period, who didn't, and who never signed up. All A to Z. */
export function PeopleOverview({ data, neverJoined }: { data: ManagerActivity; neverJoined: Person[] | null | undefined }) {
  const rows = data.players.map((p) => {
    const came = data.days.filter((d) => peopleOn(data.counts, VISIT, d).has(p.name));
    const games = doneBy(data.counts, p.name, data.days).filter((x) => isGame(x.row.id)).reduce((s, x) => s + x.times, 0);
    return { ...p, came, games };
  });
  const active = rows.filter((r) => r.came.length);
  const away = rows.filter((r) => !r.came.length);
  return (
    <div className="space-y-5">
      <Group
        icon={<UserMinus className="h-4 w-4 text-amber-600" />}
        title="Signed up, not in during this period"
        rows={away}
      />
      {neverJoined === null ? (
        <p className="text-xs text-muted-foreground">
          To see who never signed up, run <code>docs/sql/05_admin_roster.sql</code> in Lovable.
        </p>
      ) : (
        <Group icon={<UserX className="h-4 w-4 text-muted-foreground" />} title="On the team list, never signed up" rows={neverJoined ?? []} signedUp={false} />
      )}
      <Group
        icon={<UserCheck className="h-4 w-4 text-green-700" />}
        title="Came in"
        rows={active}
        note={(p) => {
          const r = p as (typeof rows)[number];
          return `${plural(r.came.length, "day")}, ${plural(r.games, "game")}, last ${formatDay(r.came.at(-1)!, { day: "numeric", month: "short" })}`;
        }}
      />
      <p className="text-xs text-muted-foreground">{Object.entries(DEPARTMENTS).map(([d, i]) => `${i} ${d}`).join("   ")}</p>
    </div>
  );
}

function Group({ icon, title, rows, note, signedUp = true }: { icon: React.ReactNode; title: string; rows: Person[]; note?: (p: Person) => string; signedUp?: boolean }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        {icon} {title} <span className="font-normal text-muted-foreground">{rows.length}</span>
      </h3>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${note ? 250 : 170}px, 1fr))` }}>
        {rows.map((p) => (
          <div key={p.name} className="flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-sm">
            {signedUp && <PlayerAvatar avatar={p.avatar} name={p.name} size="1.7em" still />}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.name}</span>
              {note && <span className="block truncate text-xs tabular-nums text-muted-foreground">{note(p)}</span>}
            </span>
            <span className="shrink-0 text-xs" title={[p.department, p.office && OFFICES[p.office]?.city].filter(Boolean).join(", ")}>
              {p.department ? DEPARTMENTS[p.department] : ""} {p.office ? OFFICES[p.office]?.flag : ""}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
