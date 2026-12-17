import { describe, expect, it } from "vitest";
import { chatDayStart } from "@/hooks/useChat";

// The chat day starts at midnight in New York: 06:00 in Stockholm most of the year
const at = (iso: string) => Date.parse(iso);

describe("chatDayStart", () => {
  it("a Stockholm afternoon belongs to the day that started at 06:00 Stockholm", () => {
    // 13:49 Stockholm (UTC+1) on 17 Dec = 07:49 in New York (UTC-5)
    expect(chatDayStart(at("2026-12-17T12:49:00Z"))).toBe(at("2026-12-17T05:00:00Z"));
  });

  it("late evening in New York is still the same chat day", () => {
    // 23:30 New York on 17 Dec = 05:30 Stockholm on 18 Dec
    expect(chatDayStart(at("2026-12-18T04:30:00Z"))).toBe(at("2026-12-17T05:00:00Z"));
  });

  it("a new day starts right at midnight New York", () => {
    expect(chatDayStart(at("2026-12-18T05:00:00Z"))).toBe(at("2026-12-18T05:00:00Z"));
    expect(chatDayStart(at("2026-12-18T04:59:59Z"))).toBe(at("2026-12-17T05:00:00Z"));
  });

  it("summer time: midnight New York is 04:00 UTC", () => {
    expect(chatDayStart(at("2026-07-01T12:00:00Z"))).toBe(at("2026-07-01T04:00:00Z"));
  });

  it("the days the clocks change in New York use that midnight's own offset", () => {
    // 8 Mar 2026: clocks go forward at 02:00, midnight was still UTC-5
    expect(chatDayStart(at("2026-03-08T15:00:00Z"))).toBe(at("2026-03-08T05:00:00Z"));
    // 1 Nov 2026: clocks go back at 02:00, midnight was still UTC-4
    expect(chatDayStart(at("2026-11-01T15:00:00Z"))).toBe(at("2026-11-01T04:00:00Z"));
  });
});
