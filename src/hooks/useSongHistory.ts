import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { YouTubeVideo } from "@/hooks/useYoutubeQueue";
import { matchesSong, searchWords } from "@/lib/songSearch";

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Songs that match what you type. The ones already on this screen (`recent`) show at once; for the
 * office music (`all`), the database then adds older ones that aren't loaded here.
 */
export function useSongHistory(term: string, recent: YouTubeVideo[], all: boolean) {
  const clean = searchWords(term).join(" ");
  const asked = useDebounced(clean, 250);
  const { data: older, isFetching } = useQuery({
    queryKey: ["song-history", asked],
    enabled: all && asked.length >= 2,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q = (supabase as any).from("youtube_queue").select("*").eq("is_deleted", false);
      // Every word has to be somewhere: in the title, the channel or who queued it
      for (const w of asked.split(" ")) q = q.or(`title.ilike.*${w}*,channel_title.ilike.*${w}*,queued_by.ilike.*${w}*`);
      const { data, error } = await q.order("queued_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as YouTubeVideo[];
    },
  });

  const songs = useMemo(() => {
    if (!clean) return recent;
    const seen = new Set<string>();
    return [...recent, ...(all ? older ?? [] : [])].filter((v) => {
      if (seen.has(v.video_id) || !matchesSong(v, clean)) return false;
      seen.add(v.video_id);
      return true;
    });
  }, [clean, recent, older, all]);

  return { songs, searching: all && clean.length >= 2 && (isFetching || asked !== clean) };
}
