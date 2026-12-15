import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFreshNews } from "@/lib/newsFreshness";

const NOW = new Date("2026-12-15T12:00:00.000Z");

describe("isFreshNews", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a readable date up to exactly three days old", () => {
    expect(isFreshNews("2026-12-12T12:00:00.000Z")).toBe(true);
    expect(isFreshNews("2026-12-12T11:59:59.999Z")).toBe(false);
  });

  it("allows a readable date up to exactly one day in the future", () => {
    expect(isFreshNews("2026-12-16T12:00:00.000Z")).toBe(true);
    expect(isFreshNews("2026-12-16T12:00:00.001Z")).toBe(false);
  });

  it("rejects missing, empty, and unreadable dates", () => {
    expect(isFreshNews(undefined)).toBe(false);
    expect(isFreshNews(null)).toBe(false);
    expect(isFreshNews("")).toBe(false);
    expect(isFreshNews("not-a-date")).toBe(false);
    expect(isFreshNews(new Date("invalid"))).toBe(false);
  });
});
