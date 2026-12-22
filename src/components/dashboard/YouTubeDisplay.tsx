import { Card } from "@/components/ui/card";
import { useYoutubeQueue, MIX_BY } from "@/hooks/useYoutubeQueue";
import { ListMusic, Volume2, VolumeX, SkipForward, Loader2, Pause, Play, Square, X } from "lucide-react";
import partitureVideo from "@/assets/partiture.mp4";
import { useEffect, useRef, useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSpotlight, GameDemoOverlay } from "./GameSpotlight";
import { parseQueuedBy } from "@/lib/dedication";
import { useNavigate } from "react-router-dom";
import { ACTIONABLE, useMe } from "@/hooks/useMe";
import { QueueAdder } from "./QueueAdder";
import { DedicateButton } from "./DedicateButton";
import { QueueStrip } from "./QueueStrip";
import { NowPlayingIcon } from "./NowPlayingIcon";
import { setMusicOn } from "@/lib/musicSession";

/** This browser chose "Mute for me" on the dashboard music */
const MUTED_FOR_ME_KEY = "tvigeo-music-muted-for-me";

/* ── YouTube IFrame API bootstrap ───────────────────────────────────────── */

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export type YTPlayer = {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  getPlayerState: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setSize: (width: number, height: number) => void;
  destroy: () => void;
};

// The TV isn't logged in, so it only changes the queue through database functions made for it
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tvRpc = (fn: string, args: Record<string, unknown>) => (supabase as any).rpc(fn, args);

/**
 * The shared music runs on the server's clock: each song has the time it started and its length
 * (see drizzle/migrations/0006_08_music_clock.sql). Every screen plays from "now minus start",
 * so all screens are in sync, and a song is over when its time is up, whether anyone is watching
 * or not. What's missed is missed. Pause is for everyone at once (the ⏸ button), never one screen.
 */
export type ClockSong = {
  id: string;
  started_at?: string | null;
  duration_seconds?: number | null;
  current_time_seconds?: number | null;
  // Paused for everyone (see drizzle/migrations/0007_09_music_pause.sql): the clock stands still
  paused_at?: string | null;
  paused_by?: string | null;
};
export const positionOf = (s: ClockSong | null | undefined) =>
  s?.started_at
    ? Math.max(0, ((s.paused_at ? Date.parse(s.paused_at) : Date.now()) - Date.parse(s.started_at)) / 1000)
    : s?.current_time_seconds ?? 0;
const SYNC_EVERY_MS = 10_000;
const MAX_DRIFT_S = 3;
/** A stored song length this far off the real video's length gets corrected */
const DURATION_SLACK_S = 3;

const ytAPIReadyCallbacks: Array<() => void> = [];
let ytAPILoaded = false;

export function loadYouTubeAPI(onReady: () => void) {
  ytAPIReadyCallbacks.push(onReady);

  if (ytAPILoaded) return;
  ytAPILoaded = true;

  if (window.YT?.Player) {
    // Already available
    ytAPIReadyCallbacks.forEach((cb) => cb());
    ytAPIReadyCallbacks.length = 0;
    return;
  }

  // Another player on the page (the private preview on Play) may be loading the API too: keep its callback
  const previous = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    previous?.();
    ytAPIReadyCallbacks.forEach((cb) => cb());
    ytAPIReadyCallbacks.length = 0;
  };

  if (document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) return;
  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(script);
}

/* ── Component ──────────────────────────────────────────────────────────────────── */

export function YouTubeDisplay({ onPlayingChange }: { onPlayingChange?: (playing: boolean) => void } = {}) {
  const live = useYoutubeQueue();
  const { currentVideo, queue, addToQueue, reorderQueue } = live;
  const queryClient = useQueryClient();
  // Read the queue again from the database (the live updates can drop on a TV that slept)
  const refreshQueue = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["current-video"] });
    queryClient.invalidateQueries({ queryKey: ["video-queue"] });
  }, [queryClient]);
  const me = useMe();
  // Lets the layout give Now playing more room while something is actually playing
  useEffect(() => {
    onPlayingChange?.(!!currentVideo);
  }, [currentVideo, onPlayingChange]);
  const gameSpotlight = useSpotlight();
  const navigate = useNavigate();
  const openMusic = () => navigate("/play?tab=music");
  const addSong = (videoId: string) => me && addToQueue.mutate({ video_id: videoId, queued_by: me });

  // ⏭ Next: skip the song for everyone. Two clicks (the first asks "Skip?"), so nobody skips by accident.
  // Same database step the TV uses when a song ends. Not logged in on this laptop: it opens the Play page.
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [skipping, setSkipping] = useState(false);
  useEffect(() => {
    if (!confirmSkip) return;
    const t = setTimeout(() => setConfirmSkip(false), 3000);
    return () => clearTimeout(t);
  }, [confirmSkip]);
  useEffect(() => setConfirmSkip(false), [currentVideo?.id]);
  const skip = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!me) return openMusic();
    if (!currentVideo || skipping) return;
    if (!confirmSkip) return setConfirmSkip(true);
    setConfirmSkip(false);
    setSkipping(true);
    await tvRpc("tv_advance_queue", { p_current: currentVideo.id });
    setSkipping(false);
  };
  // ⏸ Pause / ▶ Resume for everyone, and ⏹ Stop, which first asks whether to clear the queue.
  // Logged in only (on the TV it opens the Play page). Pause stops the clock, so every screen holds.
  const serverPaused = !!(currentVideo as ClockSong | null)?.paused_at;
  // The click shows at once on this screen; the database then tells every other screen
  const [pending, setPending] = useState<boolean | null>(null);
  const paused = pending ?? serverPaused;
  useEffect(() => {
    if (pending !== null && pending === serverPaused) setPending(null);
  }, [pending, serverPaused]);
  const [stopAsk, setStopAsk] = useState(false);
  useEffect(() => setStopAsk(false), [currentVideo?.id]);
  const music = async (fn: "music_pause" | "music_resume" | "music_stop", e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!me) return openMusic();
    if (fn !== "music_stop") setPending(fn === "music_pause");
    const { error } = await tvRpc(fn, {});
    if (error) {
      // Say why, instead of quietly doing nothing
      setPending(null);
      const missing = /could not find|does not exist|PGRST202|42883/i.test(`${error.code ?? ""} ${error.message ?? ""}`);
      showNote(missing ? "Pause needs the music database update (migrations 0006 and 0007)" : `Couldn’t ${fn === "music_stop" ? "stop" : fn === "music_pause" ? "pause" : "resume"}: ${error.message}`);
    }
    refreshQueue();
  };
  const togglePause = (e: React.MouseEvent) => music(paused ? "music_resume" : "music_pause", e);
  const askStop = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!me) return openMusic();
    setStopAsk(true);
    if (!paused) music("music_pause"); // the music holds while you decide
  };

  // A short note over the video: why a drag didn't work, or that a new order couldn't be saved
  // ("login", "failed", or any other text to show as it is)
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>();
  function showNote(n: string) {
    setQueueNote(n);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setQueueNote(null), n === "login" || n === "failed" ? 4000 : 8000);
  }
  useEffect(() => () => clearTimeout(noteTimer.current), []);
  // The round-cornered square buttons under the video (⏸ ⏭ ⏹)
  const ctrlBase =
    "flex h-[clamp(26px,1.9vw,40px)] shrink-0 items-center justify-center gap-[0.3em] rounded-[clamp(4px,0.4vw,8px)] font-semibold text-[clamp(11px,0.8vw,17px)] transition-colors";
  const ctrl = `${ctrlBase} w-[clamp(26px,1.9vw,40px)] border border-primary/35 text-primary [@media(hover:hover)]:hover:bg-primary/[0.08]`;
  const skipIcon = skipping ? <Loader2 className="h-[55%] w-auto animate-spin" /> : <SkipForward className="h-[50%] w-auto shrink-0 fill-current" />;
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef(false);
  const hasAdvancedRef = useRef(false);
  const currentVideoIdRef = useRef<string | undefined>(undefined);
  // The song playing, with its start time and length, for the player's callbacks
  const clockRef = useRef<ClockSong | null>(null);
  clockRef.current = (currentVideo as ClockSong | null) ?? null;
  // Paused or not, for the player's callbacks
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // Tell the server how long the song really is, once per song, as soon as the player knows.
  // Songs from YouTube's Mix come with a length read off YouTube's page, which can be wrong: if the
  // real video is shorter, the clock would leave every screen on YouTube's end screen until the
  // wrong length ran out. So the player's own length corrects it (migration 20261221110000).
  const durationSentFor = useRef<string | null>(null);
  const reportDuration = useCallback(() => {
    const p = playerRef.current;
    const song = clockRef.current;
    if (!p || !song || durationSentFor.current === song.id) return;
    const d = Math.round(p.getDuration?.() ?? 0);
    if (d <= 0) return;
    durationSentFor.current = song.id;
    if (song.duration_seconds && Math.abs(song.duration_seconds - d) <= DURATION_SLACK_S) return;
    tvRpc("tv_set_duration", { p_id: song.id, p_seconds: d })
      .then(() => tvRpc("music_catch_up", {}))
      .then(refreshQueue, refreshQueue);
  }, [refreshQueue]);
  const pendingVideoIdRef = useRef<string | undefined>(undefined);
  // True when the TV browser refused to autoplay with sound and we fell back to muted
  const [soundBlocked, setSoundBlocked] = useState(false);
  // Muted by the fallback below: then this screen isn't playing the music out loud
  const mutedRef = useRef(false);

  // TV browsers often block autoplay with sound when nobody has clicked the page.
  // If playback hasn't started shortly after we ask, retry muted so the video at least runs.
  const ensurePlaying = useCallback(() => {
    setTimeout(() => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current) return;
      const state = p.getPlayerState(); // 1 = playing, 3 = buffering
      if (state !== 1 && state !== 3) {
        p.mute();
        mutedRef.current = true;
        p.playVideo();
        setSoundBlocked(true);
      }
    }, 2500);
  }, []);

  const enableSound = useCallback(() => {
    playerRef.current?.unMute();
    mutedRef.current = false;
    playerRef.current?.playVideo();
    setSoundBlocked(false);
    setMusicOn(true);
  }, []);

  // "Mute for me": the music is shared, so anyone with the dashboard open hears it. This silences it on
  // this screen only (the song keeps going for everyone else) and is remembered on this browser.
  const [mutedForMe, setMutedForMe] = useState(() => {
    try {
      return localStorage.getItem(MUTED_FOR_ME_KEY) === "1";
    } catch {
      return false;
    }
  });
  const mutedForMeRef = useRef(mutedForMe);
  mutedForMeRef.current = mutedForMe;
  const toggleMuteForMe = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      const next = !mutedForMeRef.current;
      setMutedForMe(next);
      try {
        localStorage.setItem(MUTED_FOR_ME_KEY, next ? "1" : "0");
      } catch {
        /* private mode: it just won't be remembered */
      }
      if (next) {
        playerRef.current?.mute();
        mutedRef.current = true;
        setSoundBlocked(false);
        setMusicOn(false);
        showNote("Muted here only. Anyone with the dashboard open still hears it.");
      } else {
        enableSound();
        showNote("Sound back on. Shared music: everyone on the dashboard hears it.");
      }
    },
    [enableSound]
  );

  // "Live for everyone": the first time the music sounds on this screen, a bubble under the Mute button
  // says so and offers both ways out (pause for all, or mute just here). Once per page load.
  const [liveHint, setLiveHint] = useState(false);
  const liveHintShownRef = useRef(false);
  const liveHintTimer = useRef<ReturnType<typeof setTimeout>>();
  const showLiveHint = useCallback(() => {
    if (liveHintShownRef.current || mutedForMeRef.current) return;
    liveHintShownRef.current = true;
    setLiveHint(true);
    clearTimeout(liveHintTimer.current);
    liveHintTimer.current = setTimeout(() => setLiveHint(false), 15_000);
  }, []);
  useEffect(() => () => clearTimeout(liveHintTimer.current), []);

  // Briefly spotlight a video when someone adds it to the queue
  const [spotlight, setSpotlight] = useState<(typeof queue)[number] | null>(null);
  const seenQueueIdsRef = useRef(new Set<string>());
  const mountedAtRef = useRef(Date.now());
  const spotlightTimerRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    const seen = seenQueueIdsRef.current;
    // Songs YouTube Mix adds on its own don't get the "Just added" spotlight, only songs people add
    const added = [...queue].reverse().find((q) => !seen.has(q.id) && q.queued_by !== MIX_BY);
    queue.forEach((q) => seen.add(q.id)); // only ever grows, so refetch blips don't count as new
    // Whatever is in the queue when the TV loads isn't "just added"
    if (!added || Date.now() - mountedAtRef.current < 8000) return;
    setSpotlight(added);
    clearTimeout(spotlightTimerRef.current);
    spotlightTimerRef.current = setTimeout(() => setSpotlight(null), 10_000);
  }, [queue]);
  useEffect(() => () => clearTimeout(spotlightTimerRef.current), []);

  // "Up next" is kept at 10 songs with YouTube's own Mix by useYoutubeQueue (see useMixTopUp)

  // Automatic transitions use only the server clock. A local iframe error or stale
  // "ended" event must never skip the shared song for every other screen.
  const handleVideoEnd = useCallback(async (playerEnded = false) => {
    if (hasAdvancedRef.current) return;
    hasAdvancedRef.current = true;
    // The video ended here: make sure the server knows its real length, so the clock can move on
    reportDuration();
    try {
      await tvRpc("music_catch_up", {});
      // Fallback that needs no new SQL: if the video really is over by the shared clock (measured
      // against the player's own length, not the stored one, which can be wrong for Mix songs),
      // move the queue on. A stale or early "ended" fails this check, so it can't skip a song early.
      // tv_advance_queue only acts if this song is still the one playing, so many screens are fine.
      const p = playerRef.current;
      const song = clockRef.current;
      const realLength = p?.getDuration?.() ?? 0;
      if (
        playerEnded &&
        song?.id &&
        song.started_at &&
        !pausedRef.current &&
        realLength > 0 &&
        positionOf(song) >= realLength - 2
      ) {
        await tvRpc("tv_advance_queue", { p_current: song.id });
      }
    } catch {
      /* the watchdog below tries again */
    } finally {
      hasAdvancedRef.current = false;
      refreshQueue();
    }
  }, [refreshQueue, reportDuration]);

  // Keep currentVideoIdRef in sync so the stale-closure-safe callback always has the latest id
  useEffect(() => {
    currentVideoIdRef.current = currentVideo?.id;
    hasAdvancedRef.current = false;
  }, [currentVideo?.id]);

  // Track the video id that is actually loaded in the player to avoid
  // re-initialising when a realtime refetch briefly nulls and restores the
  // same currentVideo object.
  const activeVideoIdRef = useRef<string | undefined>(undefined);

  // Bootstrap / manage the YT.Player instance
  useEffect(() => {
    const videoId = currentVideo?.video_id;

    // Nothing to play — tear down only if we had something before
    if (!videoId) {
      if (activeVideoIdRef.current) {
        playerRef.current?.destroy();
        playerRef.current = null;
        playerReadyRef.current = false;
        activeVideoIdRef.current = undefined;
      }
      return;
    }

    // Same video already loaded — skip (prevents restart on refetch)
    if (videoId === activeVideoIdRef.current && playerRef.current) return;

    activeVideoIdRef.current = videoId;
    // Start where the song is for everyone, by the clock
    const resumeAt = Math.floor(positionOf(currentVideo as ClockSong));

    const initPlayer = () => {
      if (!containerRef.current) return;

      // Reuse existing player only if it's fully ready
      if (playerRef.current && playerReadyRef.current) {
        playerRef.current.loadVideoById(videoId, resumeAt);
        // Explicitly call playVideo in case autoplay is blocked
        setTimeout(() => playerRef.current?.playVideo(), 300);
        ensurePlaying();
        return;
      }

      // If player exists but not ready yet, just store pending video id
      if (playerRef.current && !playerReadyRef.current) {
        pendingVideoIdRef.current = videoId;
        return;
      }

      // Create a fresh div for YT to replace with iframe
      const div = document.createElement("div");
      containerRef.current.innerHTML = "";
      containerRef.current.appendChild(div);

      pendingVideoIdRef.current = undefined;
      playerReadyRef.current = false;

      const w = containerRef.current.offsetWidth || 1280;
      const h = containerRef.current.offsetHeight || 720;

      playerRef.current = new window.YT.Player(div, {
        width: w,
        height: h,
        videoId,
        playerVars: {
          autoplay: 1,
          // No controls and no keyboard: the shared music can't be paused or scrubbed from one screen
          controls: 0,
          disablekb: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          start: resumeAt,
        },
        events: {
          onReady: () => {
            playerReadyRef.current = true;
            reportDuration();
            // Muted for me on this browser: stay quiet, the song still runs on the shared clock
            if (mutedForMeRef.current) {
              playerRef.current?.mute();
              mutedRef.current = true;
            }
            // Jump to the exact spot on the clock (the start parameter is whole seconds), then play.
            // Autoplay is often blocked by the browser, so ask explicitly.
            playerRef.current?.seekTo(positionOf(clockRef.current), true);
            if (pausedRef.current) {
              playerRef.current?.pauseVideo();
            } else {
              playerRef.current?.playVideo();
              ensurePlaying();
            }
            // If a new video was requested while player was initializing, load it now
            if (pendingVideoIdRef.current && pendingVideoIdRef.current !== videoId) {
              playerRef.current?.loadVideoById(pendingVideoIdRef.current);
              setTimeout(() => playerRef.current?.playVideo(), 300);
              pendingVideoIdRef.current = undefined;
            }
          },
          // A browser/embed failure is local; leave the shared queue on its clock.
          onError: () => {
            showNote("YouTube couldn’t play on this screen. The shared queue has not been skipped.");
            handleVideoEnd();
          },
          onStateChange: (event: { data: number }) => {
            // YT.PlayerState: 0 ended, 1 playing, 2 paused
            if (event.data === 0) {
              handleVideoEnd(true);
            } else if (event.data === 1) {
              reportDuration();
              // Playing out loud on this screen: the Play page keeps it going in its top bar
              if (!mutedRef.current) {
                setMusicOn(true);
                showLiveHint();
              }
            } else if (event.data === 2 && !pausedRef.current) {
              // Only the shared Pause button pauses the music, not a single screen
              playerRef.current?.playVideo();
            }
          },
        },
      });
    };

    loadYouTubeAPI(initPlayer);

    // If YT is already ready, init immediately
    if (window.YT?.Player) {
      initPlayer();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVideo?.video_id]);

  // Keep the player the size of its box. The box only exists while a video plays (and the tile
  // grows when one starts), so this is set up whenever a video appears, not just on first load.
  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const fit = () => {
      const { offsetWidth: w, offsetHeight: h } = box;
      if (w && h && playerRef.current && playerReadyRef.current) playerRef.current.setSize(w, h);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    // the tile's grow animation takes ~0.7 s; fit once more when it has settled
    const t = setTimeout(fit, 900);
    return () => {
      observer.disconnect();
      clearTimeout(t);
    };
  }, [currentVideo?.id]);

  // Catch up with the clock: when this screen opens, and every half minute, songs whose time is over
  // count as played and the right song is playing (also when nobody had the page open). Then read the
  // queue again, in case a live update was missed.
  useEffect(() => {
    const catchUp = () => tvRpc("music_catch_up", {}).then(refreshQueue, refreshQueue);
    catchUp();
    const id = setInterval(catchUp, 30_000);
    return () => clearInterval(id);
  }, [refreshQueue]);

  // Watchdog, every few seconds:
  //  - the song has ended (or its time on the clock is up) but nothing moved on: move on again
  //  - this screen drifted from the clock, or got paused: jump back to where the song is for everyone
  useEffect(() => {
    if (!currentVideo?.id) return;
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current) return;
      const state = p.getPlayerState(); // 0 ended, 1 playing, 2 paused, 3 buffering
      if (state === 0) {
        handleVideoEnd(true);
        return;
      }
      const song = clockRef.current;
      if (pausedRef.current) {
        if (state === 1 || state === 3) p.pauseVideo();
        return;
      }
      if (!song?.started_at) return;
      const at = positionOf(song);
      const length = song.duration_seconds ?? p.getDuration();
      if (length > 0 && at > length + 2) {
        handleVideoEnd();
        return;
      }
      if (state === 2) p.playVideo();
      if (state !== 3 && Math.abs(p.getCurrentTime() - at) > MAX_DRIFT_S) p.seekTo(at, true);
    }, SYNC_EVERY_MS);
    return () => clearInterval(id);
  }, [currentVideo?.id, handleVideoEnd]);

  // Pause / resume from any screen: every screen follows at once (this one even before the database answers)
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !playerReadyRef.current) return;
    if (paused) {
      p.pauseVideo();
    } else {
      p.seekTo(positionOf(clockRef.current), true);
      p.playVideo();
    }
  }, [paused]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
      playerReadyRef.current = false;
    };
  }, []);

  return (
    <Card className="relative h-full min-h-0 flex flex-col p-[clamp(11px,0.95vw,22px)] gap-[clamp(10px,0.9vw,18px)]">
      {/* The song goes on the same line as "Now playing", so the video gets the room below */}
      <div className="flex min-w-0 items-center gap-[clamp(6px,0.5vw,10px)]">
        <NowPlayingIcon songId={currentVideo?.id} />
        {currentVideo && (
          <span className="min-w-0 truncate text-[clamp(13px,1vw,21px)]">
            <span className="font-semibold">{currentVideo.title}</span>
            {currentVideo.channel_title && <span className="text-muted-foreground"> · {currentVideo.channel_title}</span>}
          </span>
        )}
        {currentVideo &&
          (() => {
            const d = parseQueuedBy(currentVideo.queued_by);
            return d.to ? (
              <span className="shrink-0 rounded-full bg-primary/10 px-[clamp(8px,0.6vw,12px)] py-[clamp(1px,0.15vw,3px)] font-medium text-[clamp(11px,0.85vw,18px)]">
                🎵 For <strong>{d.to}</strong> <span className="text-muted-foreground">from {d.from}</span>
              </span>
            ) : null;
          })()}
        {/* (⏭ and) ＋ up here on small screens, and on big ones while nothing plays; with a video they sit under it */}
        <span className="ml-auto" />
        <DedicateButton me={me} live={live} onLogin={openMusic} />
        <span className={`flex items-center gap-1.5 ${currentVideo ? "lg:hidden" : ""}`}>
          {currentVideo && (
            <button
              type="button"
              onClick={togglePause}
              aria-label={paused ? "Resume the music" : "Pause the music"}
              className="flex h-[clamp(24px,1.7vw,36px)] w-[clamp(24px,1.7vw,36px)] shrink-0 items-center justify-center rounded-full border border-primary/40 text-primary"
            >
              {paused ? <Play className="ml-[6%] h-[50%] w-[50%] fill-current" /> : <Pause className="h-[50%] w-[50%] fill-current" />}
            </button>
          )}
          {currentVideo && (
            <button
              type="button"
              onClick={skip}
              aria-label={confirmSkip ? "Click again to skip" : "Skip to the next song"}
              title={me ? "Skip to the next song" : "Skip on the Play page"}
              className={`flex h-[clamp(24px,1.7vw,36px)] shrink-0 items-center justify-center gap-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold transition-all ${confirmSkip ? "px-2.5" : "w-[clamp(24px,1.7vw,36px)]"}`}
            >
              {skipIcon}
              {confirmSkip && "Skip?"}
            </button>
          )}
          <QueueAdder me={me} onLogin={openMusic} onAdd={addSong} />
        </span>
      </div>

      <div className="flex-1 min-h-0 flex flex-col gap-2 lg:gap-[clamp(8px,0.7vw,14px)]">
        {!currentVideo ? (
          // Nothing playing: musicians and text side by side, so the tile stays short
          <div
            onClick={() => navigate("/play?tab=music")}
            className={`flex-1 min-h-0 flex flex-col lg:flex-row items-center justify-center gap-1 lg:gap-[clamp(16px,1.6vw,36px)] rounded-xl text-center lg:text-left ${ACTIONABLE}`}
          >
            {/* Multiply blends the video's white into the tile colour */}
            <video
              src={partitureVideo}
              autoPlay
              loop
              muted
              playsInline
              className="h-28 lg:h-[clamp(96px,8vw,180px)] aspect-square w-auto object-contain mix-blend-multiply scale-[1.3] [mask-image:radial-gradient(closest-side,black_62%,transparent)]"
            />
            <div>
              <p className="font-medium text-xs lg:text-[clamp(16px,1.2vw,25px)]">No video playing</p>
              <p className="text-muted-foreground text-[10px] lg:text-[clamp(13px,0.9vw,19px)] mt-0.5 lg:mt-1">
                Queue one from the Play page
              </p>
            </div>
          </div>
        ) : (
          // YouTube is 16:9, so the box is too: the video fills it with no bars. The tile is as tall as
          // this box plus the queue row, and Kudos gets the rest of the column.
          <div className="relative w-full shrink-0 aspect-video max-h-[58vh]">
            <div
              ref={containerRef}
              className="absolute inset-0 bg-secondary rounded-[clamp(10px,0.9vw,18px)] overflow-hidden [&_iframe]:!h-full [&_iframe]:!w-full [&_iframe]:pointer-events-none"
            />
            {soundBlocked && !mutedForMe && (
              <button
                onClick={enableSound}
                className="absolute bottom-[clamp(8px,0.8vw,16px)] left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 rounded-full bg-primary px-[clamp(14px,1.2vw,24px)] py-[clamp(8px,0.6vw,12px)] text-primary-foreground font-semibold text-sm lg:text-[clamp(14px,1vw,20px)] shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Volume2 className="h-4 w-4 lg:h-[clamp(16px,1.2vw,24px)] lg:w-[clamp(16px,1.2vw,24px)]" />
                Turn sound on
              </button>
            )}
            {/* Mute for me: top right over the video, this screen only */}
            <div className="absolute right-[clamp(8px,0.7vw,14px)] top-[clamp(8px,0.7vw,14px)] z-20 flex flex-col items-end">
              <button
                type="button"
                onClick={(e) => {
                  setLiveHint(false);
                  toggleMuteForMe(e);
                }}
                aria-pressed={mutedForMe}
                title={
                  mutedForMe
                    ? "Muted on this screen only. Click to hear the shared music again."
                    : "The music is shared: anyone with the dashboard open hears it. This mutes it on this screen only."
                }
                className={`flex items-center gap-[0.4em] rounded-full py-[0.35em] pl-[0.7em] pr-[0.9em] text-[clamp(12px,0.85vw,18px)] font-semibold shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)] transition-colors ${
                  mutedForMe ? "bg-primary text-primary-foreground" : "bg-[hsl(var(--card))] text-primary [@media(hover:hover)]:hover:bg-[hsl(var(--card))]/90"
                } ${liveHint ? "ring-2 ring-primary ring-offset-2 ring-offset-transparent" : ""}`}
              >
                {mutedForMe ? <Volume2 className="h-[1.1em] w-[1.1em] shrink-0" /> : <VolumeX className="h-[1.1em] w-[1.1em] shrink-0" />}
                {mutedForMe ? "Unmute" : "Mute for me"}
              </button>
              {/* Live for everyone: points up at the button, with both ways out */}
              {liveHint && !mutedForMe && (
                <div
                  role="status"
                  className="relative mt-[0.7em] w-[min(19em,calc(100vw-2rem))] rounded-[clamp(10px,0.8vw,16px)] bg-[hsl(var(--card))] p-[0.8em] text-left text-[clamp(12px,0.85vw,18px)] shadow-[0_14px_36px_-12px_rgba(0,0,0,0.5)] animate-in fade-in slide-in-from-top-2 duration-300"
                >
                  {/* the little arrow up to the button */}
                  <span className="absolute -top-[0.4em] right-[1.6em] h-[0.8em] w-[0.8em] rotate-45 bg-[hsl(var(--card))]" />
                  <div className="flex items-start gap-[0.5em]">
                    <p className="min-w-0 flex-1 leading-snug">
                      <span className="font-semibold">This music is live for everyone.</span>{" "}
                      <span className="text-muted-foreground">Anyone with the dashboard open hears it. Pause it for all, or mute it just for you.</span>
                    </p>
                    <button type="button" onClick={() => setLiveHint(false)} aria-label="Close" className="-mr-[0.2em] -mt-[0.2em] shrink-0 rounded-full p-[0.2em] text-muted-foreground hover:bg-foreground/[0.06]">
                      <X className="h-[1em] w-[1em]" />
                    </button>
                  </div>
                  <div className="mt-[0.7em] flex gap-[0.5em]">
                    <button
                      type="button"
                      onClick={(e) => {
                        setLiveHint(false);
                        toggleMuteForMe(e);
                      }}
                      className="flex flex-1 items-center justify-center gap-[0.35em] rounded-full bg-primary py-[0.4em] font-semibold text-primary-foreground"
                    >
                      <VolumeX className="h-[1em] w-[1em]" /> Mute for me
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        setLiveHint(false);
                        if (!paused) togglePause(e);
                      }}
                      className="flex flex-1 items-center justify-center gap-[0.35em] rounded-full border border-primary/35 py-[0.4em] font-semibold text-primary"
                    >
                      <Pause className="h-[0.9em] w-[0.9em] fill-current" /> Pause for all
                    </button>
                  </div>
                </div>
              )}
            </div>
            {/* Paused for everyone: say so, and by whom */}
            {paused && (
              <div className="absolute inset-0 z-[5] flex items-center justify-center rounded-[clamp(10px,0.9vw,18px)] bg-black/25 animate-in fade-in duration-300">
                <span className="flex items-center gap-[0.5em] rounded-full bg-[hsl(var(--card))] px-[1em] py-[0.45em] font-semibold text-[clamp(13px,1vw,20px)] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)]">
                  <Pause className="h-[1em] w-[1em] fill-current text-primary" />
                  Paused{(currentVideo as ClockSong | null)?.paused_by ? ` by ${(currentVideo as ClockSong).paused_by!.split(" ")[0]}` : ""}
                </span>
              </div>
            )}
            {/* Dragging the queue: you need to be logged in on this screen, or the save failed */}
            {queueNote && (
              <div
                key={queueNote}
                className="absolute bottom-[clamp(8px,0.7vw,14px)] left-1/2 z-10 flex -translate-x-1/2 items-center gap-[0.8em] whitespace-nowrap rounded-full bg-[hsl(var(--card))] py-[0.4em] pl-[1em] pr-[0.4em] text-[clamp(12px,0.85vw,18px)] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)] animate-in fade-in slide-in-from-bottom-2 duration-300"
              >
                {queueNote === "login" ? (
                  <>
                    <span>Log in on this screen to reorder songs</span>
                    <button type="button" onClick={openMusic} className="rounded-full bg-primary px-[0.9em] py-[0.25em] font-semibold text-primary-foreground">
                      Log in
                    </button>
                  </>
                ) : queueNote === "failed" ? (
                  <span className="pr-[0.6em]">Couldn&rsquo;t save the new order. Try again.</span>
                ) : (
                  <span className="pr-[0.6em]">{queueNote}</span>
                )}
              </div>
            )}
            {/* Someone just added a song: a pill over the video for a few seconds */}
            {spotlight && (
              <div
                key={spotlight.id}
                className="absolute left-[clamp(8px,0.7vw,14px)] top-[clamp(8px,0.7vw,14px)] z-10 flex max-w-[62%] items-center gap-[0.6em] rounded-full bg-[hsl(var(--card))] py-[0.35em] pl-[0.35em] pr-[1em] text-[clamp(12px,0.85vw,18px)] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)] animate-in fade-in slide-in-from-top-2 duration-500"
              >
                {spotlight.thumbnail_url && <img src={spotlight.thumbnail_url} alt="" className="h-[2.2em] aspect-video shrink-0 rounded-full object-cover" />}
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-primary">Just added</span> <span className="font-semibold">{spotlight.title}</span>
                  {(() => {
                    const d = parseQueuedBy(spotlight.queued_by);
                    return <span className="text-muted-foreground"> · {d.to ? `for ${d.to}, from ${d.from}` : `by ${d.from}`}</span>;
                  })()}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Small screens: one line about the queue */}
        {queue.length > 0 && (
          <div className="flex lg:hidden items-center gap-2 text-xs text-muted-foreground border-t border-border pt-1.5">
            <ListMusic className="h-3.5 w-3.5" />
            <span>{queue.length} in queue</span>
            <span className="truncate">— Next: {queue[0]?.title}</span>
          </div>
        )}

        {/* Big screens: up next as a row of thumbnails, with ⏸ ⏭ ⏹ ＋ at the end */}
          <div className="hidden lg:flex shrink-0 items-center gap-[clamp(6px,0.5vw,10px)]" role="region" aria-label="Up next music queue">
            <span className="shrink-0 text-muted-foreground text-[clamp(11px,0.8vw,16px)]">Up next</span>
            {queue.length === 0 ? (
              <span className="min-w-0 flex-1 truncate text-muted-foreground text-[clamp(11px,0.8vw,16px)]">Nothing queued yet</span>
            ) : (
              // Scrolls sideways when there are more than fit; on a laptop, drag to reorder
              <QueueStrip
                direction="horizontal"
                items={queue}
                canReorder={!!me}
                onLocked={() => showNote("login")}
                onReorder={(ids, onFail) =>
                  reorderQueue.mutate(ids, {
                    onError: () => {
                      onFail();
                      showNote("failed");
                    },
                  })
                }
              />
            )}
            {currentVideo && (stopAsk ? (
              // Stop: the music is already paused; clear the queue, or just keep it paused
              <div className="flex shrink-0 items-center gap-[clamp(4px,0.4vw,8px)] text-[clamp(11px,0.8vw,17px)] animate-in fade-in duration-150">
                <span className="font-medium">Clear the queue too?</span>
                <button
                  type="button"
                  onClick={(e) => {
                    setStopAsk(false);
                    music("music_stop", e);
                  }}
                  className="h-[clamp(26px,1.9vw,40px)] rounded-[clamp(4px,0.4vw,8px)] bg-primary px-[0.9em] font-semibold text-primary-foreground"
                >
                  Stop &amp; clear
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStopAsk(false);
                  }}
                  className="h-[clamp(26px,1.9vw,40px)] rounded-[clamp(4px,0.4vw,8px)] border border-primary/35 px-[0.9em] font-semibold text-primary"
                >
                  Keep paused
                </button>
                <button
                  type="button"
                  aria-label="Cancel and play on"
                  title="Cancel and play on"
                  onClick={(e) => {
                    setStopAsk(false);
                    music("music_resume", e);
                  }}
                  className="flex h-[clamp(26px,1.9vw,40px)] w-[clamp(26px,1.9vw,40px)] items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06]"
                >
                  <X className="h-[55%] w-[55%]" />
                </button>
              </div>
            ) : (
              <div className="flex shrink-0 gap-[clamp(4px,0.4vw,8px)]">
                {/* ⏸ / ▶ for everyone */}
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={paused ? "Resume the music" : "Pause the music"}
                  title={me ? (paused ? "Resume for everyone" : "Pause for everyone") : "Pause on the Play page"}
                  className={ctrl}
                >
                  {paused ? <Play className="ml-[6%] h-[48%] w-[48%] fill-current" /> : <Pause className="h-[48%] w-[48%] fill-current" />}
                </button>
                <button
                  type="button"
                  onClick={skip}
                  aria-label={confirmSkip ? "Click again to skip" : "Skip to the next song"}
                  title={me ? "Skip to the next song" : "Skip on the Play page"}
                  className={`${ctrlBase} bg-primary text-primary-foreground [@media(hover:hover)]:hover:bg-primary/90 ${confirmSkip ? "px-[0.7em] animate-in fade-in duration-150" : "w-[clamp(26px,1.9vw,40px)]"}`}
                >
                  {skipIcon}
                  {confirmSkip && "Skip?"}
                </button>
                {/* ⏹ Stop: pauses, then asks whether to clear the queue */}
                <button type="button" onClick={askStop} aria-label="Stop the music" title={me ? "Stop the music" : "Stop on the Play page"} className={ctrl}>
                  <Square className="h-[42%] w-[42%] fill-current" />
                </button>
                <div className="w-[clamp(26px,1.9vw,40px)]">
                  <QueueAdder variant="slot" me={me} onLogin={openMusic} onAdd={addSong} />
                </div>
              </div>
            ))}
          </div>
      </div>
      {/* Game how-to demos play here: the video keeps running (and sounding) underneath */}
      {gameSpotlight?.phase === "demo" && <GameDemoOverlay key={gameSpotlight.gameKey} gameKey={gameSpotlight.gameKey} />}
    </Card>
  );
}
