import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMixTopUp } from "@/hooks/useYoutubeQueue";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
afterEach(cleanup);

function setup(seed: string, count: number) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  renderHook(() => useMixTopUp(seed, count, true), { wrapper });
  return invalidate;
}

describe("automatic music refill", () => {
  it("refills a short queue and refreshes it without needing realtime delivery", async () => {
    invoke.mockReset().mockResolvedValue({ data: { added: 7 }, error: null });
    const invalidate = setup("refill-seed", 3);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["video-queue"] }));
    expect(invoke).toHaveBeenCalledWith("youtube-mix", { body: { seed: "refill-seed" } });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["current-video"] });
  });

  it("does not request more music when ten songs are already waiting", () => {
    invoke.mockClear();
    setup("full-seed", 10);
    expect(invoke).not.toHaveBeenCalled();
  });
});