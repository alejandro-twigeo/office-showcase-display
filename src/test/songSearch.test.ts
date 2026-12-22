import { describe, expect, it } from "vitest";
import { extractVideoId, matchesSong, searchWords, videoIdFromLink } from "@/lib/songSearch";

const song = { title: "Beyoncé - Halo", channel_title: "BeyoncéVEVO", queued_by: "Ana → Lisa Sandahl" };

describe("song search", () => {
  it("finds words in any order, without accents, also by person", () => {
    expect(matchesSong(song, "halo beyonce")).toBe(true);
    expect(matchesSong(song, "lisa halo")).toBe(true);
    expect(matchesSong(song, "halo queen")).toBe(false);
  });
  it("drops characters the database would read as commands", () => {
    expect(searchWords('a,b (c)% "d"')).toEqual(["a", "b", "c", "d"]);
  });
  it("reads the video from links, and doesn't take an 11-letter word for one", () => {
    expect(extractVideoId("https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ&t=3")).toBe("dQw4w9WgXcQ");
    expect(videoIdFromLink("https://youtu.be/dQw4w9WgXcQ?si=1")).toBe("dQw4w9WgXcQ");
    expect(videoIdFromLink("summertimes")).toBeNull();
  });
});
