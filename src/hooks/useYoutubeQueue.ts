import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";

export type VideoStatus = "queued" | "playing" | "played";

export interface YouTubeVideo {
  id: string;
  video_id: string;
  title: string;
  thumbnail_url: string | null;
  queued_by: string;
  is_playing: boolean | null;
  is_favorite: boolean;
  is_deleted: boolean;
  played_at: string | null;
  created_at: string | null;
  queued_at: string | null;
  status: VideoStatus;
  channel_title: string | null;
  current_time_seconds: number | null;
}

// Typed Supabase table accessor that avoids deep type instantiation
// since `status` and `queued_at` are new columns not yet reflected in generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ytQueue = () => (supabase as any).from("youtube_queue");

/** A time just before the first waiting song, so whatever gets it plays next */
async function nextSlot(exceptId?: string): Promise<string> {
  let q = ytQueue().select("queued_at").eq("status", "queued").eq("is_deleted", false);
  if (exceptId) q = q.neq("id", exceptId);
  const { data, error } = await q.order("queued_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  const first = data?.queued_at ? Date.parse(data.queued_at) : Infinity;
  return new Date(Math.min(Date.now(), first - 1000)).toISOString();
}

async function fetchYouTubeMeta(
  videoId: string
): Promise<{ title: string; thumbnail_url: string }> {
  const fallback = {
    title: `Video ${videoId}`,
    thumbnail_url: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
  };
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(url);
    if (!res.ok) return fallback;
    const json = await res.json();
    return {
      title: json?.title ?? fallback.title,
      thumbnail_url: json?.thumbnail_url ?? fallback.thumbnail_url,
    };
  } catch {
    return fallback;
  }
}

/**
 * Given a YouTube playlist/mix `list` id, fetch the public playlist page and
 * scrape video IDs from its HTML.  Mix links use playlists behind the scenes so
 * this works for them as well.  We dedupe before returning.
 */
// returns `null` if the edge-function call itself failed (network/permission),
// otherwise returns an array which may be empty if the playlist had no items.
export async function fetchYouTubePlaylist(
  listId: string,
  seedVideoId?: string,
): Promise<string[] | null> {
  try {
    const payload: Record<string, string> = { list: listId };
    if (seedVideoId) payload.v = seedVideoId;
    const { data, error } = await supabase.functions.invoke("youtube-playlist", {
      body: JSON.stringify(payload),
    });
    if (error) return null;
    return (data?.ids ?? []) as string[];
  } catch {
    return null;
  }
}

export { fetchYouTubeMeta };

/** queued_by on songs that YouTube Mix added (see supabase/functions/youtube-mix) */
export const MIX_BY = "🎵 YouTube Mix";
/** How many songs YouTube Mix keeps waiting in "Up next" */
export const MIX_TARGET = 10;
/** While "Up next" is short, ask again this often (the function itself allows one top-up a minute) */
const MIX_RETRY_MS = 75_000;
// Shared by every screen and component in this tab, so one tab asks once, not once per component
let lastMixAsk: { seed: string; at: number } | null = null;

/**
 * Keeps "Up next" full: whenever a song is playing and fewer than 10 are waiting (one song left,
 * or none), ask youtube-mix to top it up. Any screen showing the music does this (TV, Play), not
 * only the TV, and it keeps asking while the queue is still short, so one failed try doesn't
 * leave the room with a single song.
 */
export function useMixTopUp(seed: string | undefined, waiting: number, ready: boolean) {
  const queryClient = useQueryClient();
  const [tick, setTick] = useState(0);
  const short = ready && !!seed && waiting < MIX_TARGET;
  useEffect(() => {
    if (!short) return;
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [short]);
  useEffect(() => {
    if (!short || !seed) return;
    const now = Date.now();
    if (lastMixAsk && lastMixAsk.seed === seed && now - lastMixAsk.at < MIX_RETRY_MS) return;
    lastMixAsk = { seed, at: now };
    supabase.functions.invoke("youtube-mix", { body: { seed } }).then(({ error }) => {
      if (error) return;
      // Display newly added songs even if their realtime event is missed.
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
    }).catch(() => {});
  }, [short, seed, waiting, tick, queryClient]);
}

export function useYoutubeQueue() {
  const queryClient = useQueryClient();

  // Current playing video
  const { data: currentVideo, isLoading: loadingCurrent } = useQuery<YouTubeVideo | null>({
    queryKey: ["current-video"],
    refetchInterval: 15_000,
    queryFn: async (): Promise<YouTubeVideo | null> => {
      const { data, error } = await ytQueue()
        .select("*")
        .eq("status", "playing")
        .eq("is_deleted", false)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as YouTubeVideo | null;
    },
  });

  // Queued videos ordered by queued_at
  const { data: queue = [], isLoading: loadingQueue } = useQuery<YouTubeVideo[]>({
    queryKey: ["video-queue"],
    refetchInterval: 15_000,
    queryFn: async (): Promise<YouTubeVideo[]> => {
      const { data, error } = await ytQueue()
        .select("*")
        .eq("status", "queued")
        .eq("is_deleted", false)
        .order("queued_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as YouTubeVideo[];
    },
  });

  useMixTopUp(currentVideo?.video_id ?? queue[0]?.video_id, queue.length, !loadingCurrent && !loadingQueue);

  // Recent videos list used for both history and playlist suggestions.
  // Previously this only fetched "played" videos which meant newly-added
  // items wouldn't show up until they finished playing.  Instead we query
  // all non-deleted tiles and sort them by the most recent activity time
  // (played_at if available, otherwise queued_at).  Deduplication then
  // ensures only one entry per video_id survives.  The mutations also push
  // new inserts to the front of the cache for instant feedback.
  const { data: recentVideos = [], isLoading: loadingRecent } = useQuery<YouTubeVideo[]>({
    queryKey: ["recent-videos"],
    queryFn: async (): Promise<YouTubeVideo[]> => {
      const { data, error } = await ytQueue()
        .select("*")
        .eq("is_deleted", false)
        // The newest ones: a request returns 1,000 at most (searching the history looks further back)
        .order("queued_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      const list = (data ?? []) as YouTubeVideo[];
      // sort by most recent timestamp (played_at takes priority)
      list.sort((a, b) => {
        const atA = a.played_at ?? a.queued_at ?? "";
        const atB = b.played_at ?? b.queued_at ?? "";
        if (atA === atB) return 0;
        return atA > atB ? -1 : 1;
      });
      const seen = new Set<string>();
      return list.filter((v) => {
        if (seen.has(v.video_id)) return false;
        seen.add(v.video_id);
        return true;
      });
    },
  });

  // Auto-start: if nothing is playing but queue has videos, promote the first one
  useEffect(() => {
    if (loadingCurrent || loadingQueue) return;
    if (currentVideo) return;
    if (queue.length === 0) return;

    let cancelled = false;
    const first = queue[0];

    (async () => {
      await ytQueue()
        .update({ status: "playing", is_playing: true })
        .eq("id", first.id);

      if (cancelled) return;
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
    })();

    return () => { cancelled = true; };
  }, [loadingCurrent, loadingQueue, currentVideo, queue, queryClient]);

  // Real-time subscription
  useEffect(() => {
    const channelName = `youtube-queue-changes-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "youtube_queue" }, () => {
        queryClient.invalidateQueries({ queryKey: ["current-video"] });
        queryClient.invalidateQueries({ queryKey: ["video-queue"] });
        queryClient.invalidateQueries({ queryKey: ["recent-videos"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  // Play Now: stop everything, insert new video as 'playing'
  const playNow = useMutation({
    mutationFn: async (data: { video_id: string; queued_by: string }) => {
      // Mark all playing/queued as played
      await ytQueue()
        .update({ status: "played", is_playing: false, played_at: new Date().toISOString() })
        .in("status", ["playing", "queued"]);

      const meta = await fetchYouTubeMeta(data.video_id);

      const { data: inserted, error } = await ytQueue()
        .insert({
          video_id: data.video_id,
          title: meta.title,
          thumbnail_url: meta.thumbnail_url,
          queued_by: data.queued_by,
          is_playing: true,
          is_favorite: false,
          is_deleted: false,
          status: "playing",
          queued_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      return inserted as YouTubeVideo;
    },
    onSuccess: (inserted) => {
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      // push into recent-videos cache for immediate visibility
      queryClient.setQueryData<YouTubeVideo[]>(["recent-videos"], (old = []) => {
        // remove any existing with same video_id then prepend
        const filtered = old.filter((v) => v.video_id !== inserted.video_id);
        return [inserted, ...filtered];
      });
    },
  });

  // Add to Queue: insert with status 'queued', at the end or (next) right after the current song
  const addToQueue = useMutation({
    mutationFn: async (data: { video_id: string; queued_by: string; next?: boolean }) => {
      const meta = await fetchYouTubeMeta(data.video_id);
      const queued_at = data.next ? await nextSlot() : new Date().toISOString();
      const { data: inserted, error } = await ytQueue()
        .insert({
          video_id: data.video_id,
          title: meta.title,
          thumbnail_url: meta.thumbnail_url,
          queued_by: data.queued_by,
          is_playing: false,
          is_favorite: false,
          is_deleted: false,
          status: "queued",
          queued_at,
        })
        .select()
        .single();
      if (error) throw error;
      return inserted as YouTubeVideo;
    },
    onSuccess: (inserted) => {
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.setQueryData<YouTubeVideo[]>(["recent-videos"], (old = []) => {
        const filtered = old.filter((v) => v.video_id !== inserted.video_id);
        return [inserted, ...filtered];
      });
    },
  });

  // Dedicate a song that's already playing or waiting, and move it to the front if asked.
  // `was` is who it was from when you picked it: if someone else dedicated it meanwhile, theirs stays.
  const dedicateSong = useMutation({
    mutationFn: async (data: { id: string; was: string; queued_by: string; next: boolean }) => {
      const change: Record<string, string> = { queued_by: data.queued_by };
      if (data.next) change.queued_at = await nextSlot(data.id);
      const { data: saved, error } = await ytQueue()
        .update(change)
        .eq("id", data.id)
        .eq("queued_by", data.was)
        .eq("is_deleted", false)
        .in("status", ["playing", "queued"])
        .select("id");
      if (error) throw error;
      if (!saved?.length) {
        const gone = new Error("That song just finished or changed. Pick another one.");
        gone.name = "SongChanged";
        throw gone;
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.invalidateQueries({ queryKey: ["recent-videos"] });
    },
  });

  // Advance to next in queue (called when video ends)
  const advanceQueue = useMutation({
    mutationFn: async (currentId?: string) => {
      // Mark current as played
      if (currentId) {
        await ytQueue()
          .update({ status: "played", is_playing: false, played_at: new Date().toISOString() })
          .eq("id", currentId);
      } else {
        await ytQueue()
          .update({ status: "played", is_playing: false, played_at: new Date().toISOString() })
          .eq("status", "playing");
      }

      // Find next queued video
      const { data: next } = await ytQueue()
        .select("*")
        .eq("status", "queued")
        .eq("is_deleted", false)
        .order("queued_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (next) {
        await ytQueue()
          .update({ status: "playing", is_playing: true })
          .eq("id", next.id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.invalidateQueries({ queryKey: ["recent-videos"] });
    },
  });

  // Reorder queue by updating queued_at timestamps
  const reorderQueue = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      // Assign evenly spaced timestamps to preserve order
      const base = Date.now();
      const results = await Promise.all(
        orderedIds.map((id, idx) =>
          ytQueue()
            .update({ queued_at: new Date(base + idx * 1000).toISOString() })
            .eq("id", id)
            .select("id")
        )
      );
      // A refused write comes back as an error, or (when not allowed) as zero rows changed:
      // throw either way so the caller can undo the move and say so
      const failed = results.find((r: { error: unknown; data: unknown[] | null }) => r.error || !r.data?.length);
      if (failed) throw failed.error ?? new Error("The new order wasn't saved");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
    },
  });

  // Remove from queue (soft delete)
  const removeFromQueue = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await ytQueue().update({ is_deleted: true }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.invalidateQueries({ queryKey: ["recent-videos"] });
    },
  });

  // Toggle favorite
  const toggleFavorite = useMutation({
    mutationFn: async (data: { id: string; is_favorite: boolean }) => {
      const { error } = await ytQueue()
        .update({ is_favorite: data.is_favorite })
        .eq("id", data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recent-videos"] });
      queryClient.invalidateQueries({ queryKey: ["video-queue"] });
      queryClient.invalidateQueries({ queryKey: ["current-video"] });
    },
  });

  return {
    currentVideo,
    queue,
    recentVideos,
    isLoading: loadingCurrent || loadingQueue || loadingRecent,
    playNow,
    addToQueue,
    dedicateSong,
    advanceQueue,
    removeFromQueue,
    reorderQueue,
    toggleFavorite,
  };
}
