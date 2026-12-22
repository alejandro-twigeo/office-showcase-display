import { describe, expect, it } from "vitest";
import { chartDays, countActivity, doneBy, groupOf, groupsFor, peopleOn, rankFor, without, type RawActivity } from "@/lib/managerActivity";
import { MIX_BY } from "@/hooks/useYoutubeQueue";

const raw = (r: Partial<RawActivity>): RawActivity => ({ visits: [], minigames: [], wordle: [], guesses: [], votes: [], songs: [], kudos: [], ...r });
const MON = "2026-12-21";

describe("manager activity", () => {
  it("counts a game once per person per day, and playing as coming in", () => {
    const g = { player_name: "Ana", created_at: `${MON}T09:00:00Z` };
    const c = countActivity(raw({ guesses: [g, g, g], wordle: [g] }));
    expect(peopleOn(c, "geoguessr", MON).get("Ana")).toBe(1);
    expect([...peopleOn(c, "visit", MON).keys()]).toEqual(["Ana"]);
    expect(doneBy(c, "Ana", [MON]).map((x) => x.row.id)).toEqual(["wordle", "geoguessr"]);
  });

  it("gives challenges to the sender, dedications to who queued them, and skips YouTube Mix", () => {
    const at = `${MON}T09:00:00Z`;
    const c = countActivity(raw({
      minigames: [{ game_id: "challenge", player_name: "Ana>Bo>pairs", date: MON, meta: { from: "Ana" } }],
      songs: [{ queued_by: "Bo → Ana", created_at: at }, { queued_by: "Bo", created_at: at }, { queued_by: MIX_BY, created_at: at }],
    }));
    expect([...peopleOn(c, "challenge", MON)]).toEqual([["Ana", 1]]);
    expect([...peopleOn(c, "music", MON)]).toEqual([["Bo", 2]]);
    expect(peopleOn(c, "visit", MON).size).toBe(2);
  });

  it("shows workdays, and weekends only when someone was there", () => {
    const c = countActivity(raw({ visits: [{ player_name: "Ana", visited_at: "2026-12-19T10:00:00Z" }] }));
    expect(chartDays("2026-12-18", MON, c)).toEqual(["2026-12-18", "2026-12-19", MON]);
  });

  it("ranks by how many times", () => {
    const s = (player_name: string, date: string) => ({ game_id: "pairs", player_name, date });
    const c = countActivity(raw({ minigames: [s("Bo", MON), s("Ana", MON), s("Bo", "2026-12-18")] }));
    expect(rankFor(c, "pairs", ["2026-12-18", MON]).map((p) => [p.name, p.times])).toEqual([["Bo", 2], ["Ana", 1]]);
  });

  it("leaves one person out everywhere, and days only they were in on become empty", () => {
    const s = (player_name: string, date: string) => ({ game_id: "pairs", player_name, date });
    const c = without(countActivity(raw({ minigames: [s("Bo", MON), s("Ana", MON), s("Ana", "2026-12-19")] })), "Ana");
    expect([...peopleOn(c, "pairs", MON).keys()]).toEqual(["Bo"]);
    expect([...peopleOn(c, "visit", MON).keys()]).toEqual(["Bo"]);
    expect(chartDays("2026-12-18", MON, c)).toEqual(["2026-12-18", MON]);
  });

  it("puts people without a known department under Other", () => {
    expect(groupOf("department", "Gone", new Map())).toBe("Other");
  });

  it("gives every department its own colour", () => {
    const colours = groupsFor("department", []).map((g) => g.colour);
    expect(colours.every(Boolean)).toBe(true);
    expect(new Set(colours).size).toBe(colours.length);
  });
});
