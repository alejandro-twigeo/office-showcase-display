import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { YouTubeDisplay } from "@/components/dashboard/YouTubeDisplay";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), song: null as any, events: null as any }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/hooks/useYoutubeQueue", () => ({
  MIX_BY: "🎵 YouTube Mix",
  useYoutubeQueue: () => ({ currentVideo: mocks.song, queue: [], addToQueue: {}, reorderQueue: {} }),
}));
vi.mock("@/hooks/useMe", () => ({ useMe: () => null, ACTIONABLE: "" }));
vi.mock("@/components/dashboard/GameSpotlight", () => ({ useSpotlight: () => null, GameDemoOverlay: () => null }));
vi.mock("@/components/dashboard/QueueAdder", () => ({ QueueAdder: () => null }));
vi.mock("@/components/dashboard/QueueStrip", () => ({ QueueStrip: () => null }));
vi.mock("@/components/dashboard/NowPlayingIcon", () => ({ NowPlayingIcon: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.rpc.mockReset().mockResolvedValue({ error: null });
  mocks.song = { id: "song-1", video_id: "video-1", title: "First song", queued_by: "Alejandro", duration_seconds: 240, started_at: new Date().toISOString() };
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  window.YT = { Player: class {
    constructor(_element: unknown, options: any) { mocks.events = options.events; }
    loadVideoById() {} playVideo() {} pauseVideo() {} destroy() {} seekTo() {} setSize() {}
    getDuration() { return 240; } getPlayerState() { return 1; } getCurrentTime() { return 0; }
  } };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><YouTubeDisplay /></MemoryRouter></QueryClientProvider>);
}

describe("shared music continuity", () => {
  it("does not force-skip the shared song when this screen gets a YouTube error", async () => {
    mount();
    mocks.rpc.mockClear();
    await act(async () => { mocks.events.onError({ data: 153 }); });
    expect(mocks.rpc).toHaveBeenCalledWith("music_catch_up", {});
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "tv_advance_queue")).toBe(false);
    expect(screen.getByText("YouTube couldn’t play on this screen. The shared queue has not been skipped.")).toBeInTheDocument();
  });

  it("uses the server clock instead of forcing a skip for stale ended events", async () => {
    mount();
    mocks.rpc.mockClear();
    await act(async () => { mocks.events.onStateChange({ data: 0 }); });
    expect(mocks.rpc).toHaveBeenCalledWith("music_catch_up", {});
    expect(mocks.rpc.mock.calls.some(([fn]) => fn === "tv_advance_queue")).toBe(false);
    expect(screen.getByRole("region", { name: "Up next music queue" })).toBeInTheDocument();
  });
  it("moves on when the real video is over by the clock, even if the stored length is too long", async () => {
    // Mix song stored as 6 minutes, real video is 4 minutes, and 4 minutes have passed
    mocks.song = { ...mocks.song, duration_seconds: 360, started_at: new Date(Date.now() - 241_000).toISOString() };
    mount();
    mocks.rpc.mockClear();
    await act(async () => { mocks.events.onStateChange({ data: 0 }); });
    expect(mocks.rpc).toHaveBeenCalledWith("tv_advance_queue", { p_current: "song-1" });
  });
});
