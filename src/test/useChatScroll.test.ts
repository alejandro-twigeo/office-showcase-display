import { describe, expect, it } from "vitest";
import { isPinnedToBottom } from "@/hooks/useChatScroll";

const list = (scrollTop: number, scrollHeight: number, clientHeight: number) => ({ scrollTop, scrollHeight, clientHeight });

describe("isPinnedToBottom", () => {
  it("is true when there is nothing to scroll yet", () => {
    expect(isPinnedToBottom(list(0, 100, 100))).toBe(true);
  });

  it("is true while the newest message is in view", () => {
    expect(isPinnedToBottom(list(900, 1000, 100))).toBe(true);
  });

  it("is true just above the bottom, so a small bounce still counts", () => {
    expect(isPinnedToBottom(list(860, 1000, 100))).toBe(true);
  });

  it("is false once the person has scrolled up to read older messages", () => {
    expect(isPinnedToBottom(list(400, 1000, 100))).toBe(false);
  });
});
