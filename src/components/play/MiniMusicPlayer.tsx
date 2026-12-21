import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pause, X } from "lucide-react";
import { useYoutubeQueue, type YouTubeVideo } from "@/hooks/useYoutubeQueue";
import { setMusicOn, useMusicOn } from "@/lib/musicSession";
import { loadYouTubeAPI, positionOf, tvRpc, type ClockSong, type YTPlayer } from "@/components/dashboard/YouTubeDisplay";

const SYNC_EVERY_MS = 10_000;
const MAX_DRIFT_S = 3;

/**
 * The office music, small, in the Play page's top bar (laptops).
 * Only shows when this tab was playing the music on the TV page, so opening Play at your desk never
 * starts music by itself. It plays on the same shared clock as every TV, so the song carries on from the
 * same second, and it stays put while you move between Games, Polls, Music and Kudos. ✕ stops it on this screen.
 */
export function MiniMusicPlayer({ onOpen }: { onOpen?: () => void }) {
  const on = useMusicOn();
  const { currentVideo } = useYoutubeQueue();
  if (!on || !currentVideo) return null;
  return <Mini song={currentVideo} onOpen={onOpen} />;
}

function Mini({ song, onOpen }: { song: YouTubeVideo; onOpen?: () => void }) {
  const queryClient = useQueryClient();
  const boxRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const clockRef = useRef<ClockSong>(song as ClockSong);
  clockRef.current = song as ClockSong;
  const paused = !!(song as ClockSong).paused_at;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const loadedRef = useRef<string | null>(null);

  // A song ended here: let the server move the queue on by the clock, then read it again
  const songOver = useCallback(async () => {
    try {
      // The video really ended here: if the stored length is off (Mix songs), correct it first,
      // or the clock waits for the wrong length on YouTube's end screen
      const s = clockRef.current;
      const real = Math.round(playerRef.current?.getDuration?.() ?? 0);
      if (s?.id && real > 0 && (!s.duration_seconds || Math.abs(s.duration_seconds - real) > 3)) {
        await tvRpc("tv_set_duration", { p_id: s.id, p_seconds: real });
      }
      await tvRpc("music_catch_up", {});
    } catch {
      /* the watchdog tries again */
    }
    queryClient.invalidateQueries({ queryKey: ["current-video"] });
    queryClient.invalidateQueries({ queryKey: ["video-queue"] });
  }, [queryClient]);

  // Start the player, or load the next song into it, at the song's spot on the shared clock
  useEffect(() => {
    const videoId = song.video_id;
    if (loadedRef.current === videoId && playerRef.current) return;
    loadedRef.current = videoId;
    const start = () => {
      if (!boxRef.current) return;
      if (playerRef.current && readyRef.current) {
        playerRef.current.loadVideoById(videoId, positionOf(clockRef.current));
        if (pausedRef.current) setTimeout(() => playerRef.current?.pauseVideo(), 300);
        return;
      }
      if (playerRef.current) return; // still starting: onReady picks up the latest song
      const div = document.createElement("div");
      boxRef.current.innerHTML = "";
      boxRef.current.appendChild(div);
      playerRef.current = new window.YT.Player(div, {
        width: 160,
        height: 90,
        videoId,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, start: Math.floor(positionOf(clockRef.current)) },
        events: {
          onReady: () => {
            readyRef.current = true;
            const p = playerRef.current;
            if (!p) return;
            if (loadedRef.current !== videoId && loadedRef.current) {
              p.loadVideoById(loadedRef.current, positionOf(clockRef.current));
            } else {
              p.seekTo(positionOf(clockRef.current), true);
            }
            if (pausedRef.current) p.pauseVideo();
            else p.playVideo();
          },
          onError: () => songOver(),
          onStateChange: (e: { data: number }) => {
            if (e.data === 0) songOver();
            // Only the shared Pause pauses the music, not this screen
            else if (e.data === 2 && !pausedRef.current) playerRef.current?.playVideo();
          },
        },
      });
    };
    loadYouTubeAPI(start);
    if (window.YT?.Player) start();
  }, [song.video_id, songOver]);

  // Paused or resumed for everyone: follow at once
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    if (paused) p.pauseVideo();
    else {
      p.seekTo(positionOf(clockRef.current), true);
      p.playVideo();
    }
  }, [paused]);

  // Stay on the clock: jump back if this screen drifted, move on if the song's time is up
  useEffect(() => {
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current) return;
      const state = p.getPlayerState();
      if (state === 0) return void songOver();
      if (pausedRef.current) {
        if (state === 1 || state === 3) p.pauseVideo();
        return;
      }
      const s = clockRef.current;
      if (!s.started_at) return;
      const at = positionOf(s);
      const length = s.duration_seconds ?? p.getDuration();
      if (length > 0 && at > length + 2) return void songOver();
      if (state === 2) p.playVideo();
      if (state !== 3 && Math.abs(p.getCurrentTime() - at) > MAX_DRIFT_S) p.seekTo(at, true);
    }, SYNC_EVERY_MS);
    return () => clearInterval(id);
  }, [songOver]);

  useEffect(
    () => () => {
      playerRef.current?.destroy();
      playerRef.current = null;
      readyRef.current = false;
    },
    []
  );

  return (
    <div className="flex min-w-0 items-center gap-2 rounded-full bg-white/60 py-1 pl-1 pr-1.5 shadow-sm animate-in fade-in slide-in-from-left-2 duration-500">
      <button
        type="button"
        onClick={onOpen}
        aria-label="Open the music"
        className="relative h-9 aspect-video shrink-0 overflow-hidden rounded-full bg-secondary"
      >
        <div ref={boxRef} className="absolute inset-0 [&_iframe]:pointer-events-none [&_iframe]:!h-full [&_iframe]:!w-full" />
        {paused && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/35">
            <Pause className="h-3.5 w-3.5 fill-white text-white" />
          </span>
        )}
      </button>
      <button type="button" onClick={onOpen} className="min-w-0 max-w-[14rem] text-left leading-tight">
        <p className="truncate text-xs font-semibold">{song.title}</p>
        <p className="truncate text-[11px] text-muted-foreground">{paused ? "Paused for everyone" : song.channel_title ?? "Now playing"}</p>
      </button>
      <button
        type="button"
        onClick={() => setMusicOn(false)}
        aria-label="Stop the music on this screen"
        title="Stop the music on this screen"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
