import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Play, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useDeviceId } from "@/hooks/useDeviceId";
import { useSongHistory } from "@/hooks/useSongHistory";
import { MIX_BY, type YouTubeVideo, type useYoutubeQueue } from "@/hooks/useYoutubeQueue";
import { useYouTubeSearch } from "@/hooks/useYouTubeSearch";
import { byName } from "@/lib/byName";
import { dedicatedQueuedBy, parseQueuedBy } from "@/lib/dedication";
import { matchesSong, videoIdFromLink } from "@/lib/songSearch";

/**
 * Dedicate a song on the office music: pick someone, then the song playing now, one that's waiting,
 * or a new one (from history, YouTube or a link). "Play it next" puts it right after the current song.
 * The TV shows "For Sara, from you".
 * With `onClose` it sits in a popup (the dashboard's Dedicate button): the people show right away.
 */
export function DedicateSong({
  playerName,
  live,
  onClose,
}: {
  playerName: string;
  live: ReturnType<typeof useYoutubeQueue>;
  onClose?: () => void;
}) {
  const popup = !!onClose;
  const { currentVideo, queue, recentVideos, addToQueue, dedicateSong } = live;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [playNext, setPlayNext] = useState(true);
  const [text, setText] = useState("");
  // The song being saved, so only its own button spins
  const [saving, setSaving] = useState<string | null>(null);
  const deviceId = useDeviceId();
  const youtube = useYouTubeSearch();
  const { data: people = [] } = useQuery({
    queryKey: ["players-avatars"],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("name, avatar");
      return data ?? [];
    },
  });

  const term = text.trim();
  const linkId = videoIdFromLink(term);
  const history = useSongHistory(linkId ? "" : term, recentVideos, true);

  const close = () => {
    setOpen(false);
    setTo(null);
    setPlayNext(true);
    setText("");
    youtube.reset();
    onClose?.();
  };

  const run = async (key: string, title: string, when: string, save: () => Promise<unknown>) => {
    if (saving || !to) return;
    setSaving(key);
    try {
      await save();
      toast.success(`For ${to}: ${title}`, { description: when });
      close();
    } catch (e) {
      toast.error("That didn't save", { description: e instanceof Error && e.name === "SongChanged" ? e.message : "Try again in a moment." });
    } finally {
      setSaving(null);
    }
  };

  /** A song that's already playing or waiting */
  const pickListed = (v: YouTubeVideo) => {
    const playing = v.id === currentVideo?.id;
    const next = playNext && !playing;
    return run(v.id, v.title, playing ? "It's playing now." : next ? "It plays next." : "It keeps its place in the list.", () =>
      dedicateSong.mutateAsync({ id: v.id, was: v.queued_by, queued_by: dedicatedQueuedBy(playerName, to), next })
    );
  };
  /** A song that isn't on the list yet */
  const pickNew = (videoId: string, title: string) =>
    run(videoId, title, playNext ? "It plays next." : "It's on the list.", () =>
      addToQueue.mutateAsync({ video_id: videoId, queued_by: dedicatedQueuedBy(playerName, to), next: playNext })
    );

  const searchYouTube = () => {
    if (term.length >= 3 && deviceId && !linkId) youtube.mutate({ query: term, deviceId });
  };

  if (!to) {
    return (
      <div className={popup ? "space-y-3" : "space-y-2 rounded-lg border border-border p-3"}>
        {popup ? (
          <p className="font-medium">Who is the song for?</p>
        ) : (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 text-left text-sm">
            <span className="text-lg" aria-hidden>🎵</span>
            <span className="flex-1 font-medium">Dedicate a song</span>
            <span className="text-xs text-muted-foreground">{open ? "Close" : "Pick someone"}</span>
          </button>
        )}
        {(open || popup) && (
          <div className={`flex ${popup ? "max-h-72" : "max-h-32"} flex-wrap gap-1.5 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-200`}>
            {people
              .filter((p) => p.name !== playerName)
              .sort(byName)
              .map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setTo(p.name)}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-primary/15"
                >
                  <PlayerAvatar avatar={p.avatar} name={p.name} size="1.7em" still /> {p.name}
                </button>
              ))}
          </div>
        )}
      </div>
    );
  }

  const listed = [...(currentVideo ? [currentVideo] : []), ...queue];
  const onList = new Set(listed.map((v) => v.video_id));
  const waiting = term ? queue.filter((v) => matchesSong(v, term)) : queue;
  const showCurrent = currentVideo && (!term || matchesSong(currentVideo, term));
  const before = term && !linkId ? history.songs.filter((v) => !onList.has(v.video_id)).slice(0, 8) : [];
  const found = term && !linkId ? (youtube.data?.results ?? []) : [];

  const listedRow = (v: YouTubeVideo, playing = false) => {
    const by = parseQueuedBy(v.queued_by);
    // Someone else's dedication stays theirs
    const taken = !!by.to && by.from !== playerName;
    return (
      <SongRow
        key={v.id}
        title={v.title}
        thumbnail={v.thumbnail_url ?? thumb(v.video_id)}
        note={by.to ? `For ${by.to}, from ${by.from === playerName ? "you" : by.from}` : v.queued_by === MIX_BY ? "Added by YouTube Mix" : `Added by ${by.from}`}
        playing={playing}
        taken={taken}
        busy={saving === v.id}
        disabled={!!saving}
        onUse={() => pickListed(v)}
      />
    );
  };

  return (
    <div className={popup ? "" : "rounded-lg border border-border p-3"}>
      <div className="flex items-center gap-2.5">
        <PlayerAvatar avatar={people.find((p) => p.name === to)?.avatar} name={to} size={32} still />
        <p className="min-w-0 flex-1 text-sm">
          A song for <strong>{to}</strong>
          <span className="block text-xs text-muted-foreground">Pick one from the list or add a new one. The TV shows who it&rsquo;s for.</span>
        </p>
        {popup ? (
          <Button size="sm" variant="ghost" onClick={() => setTo(null)}>Change</Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={close}>Cancel</Button>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            searchYouTube();
          }}
        >
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (youtube.data || youtube.error) youtube.reset(); // those were for the old words
            }}
            placeholder="Search a song or paste a YouTube link"
            aria-label="Search a song or paste a YouTube link"
            className="pl-9"
          />
        </form>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-medium">
          <Switch checked={playNext} onCheckedChange={setPlayNext} /> Play it next
        </label>
      </div>

      <div className="mt-3 max-h-80 space-y-3 overflow-y-auto">
        {linkId ? (
          <SongRow
            title="The song from your link"
            thumbnail={thumb(linkId)}
            note="YouTube link"
            busy={saving === linkId}
            disabled={!!saving}
            onUse={() => pickNew(linkId, "your song")}
          />
        ) : (
          <>
            {showCurrent && <Songs label="Playing now">{listedRow(currentVideo, true)}</Songs>}
            {waiting.length > 0 && <Songs label="Up next">{waiting.map((v) => listedRow(v))}</Songs>}
            {before.length > 0 && (
              <Songs label="Played before">
                {before.map((v) => (
                  <SongRow
                    key={v.id}
                    title={v.title}
                    thumbnail={v.thumbnail_url ?? thumb(v.video_id)}
                    note={v.channel_title ?? undefined}
                    busy={saving === v.video_id}
                    disabled={!!saving}
                    onUse={() => pickNew(v.video_id, v.title)}
                  />
                ))}
              </Songs>
            )}
            {found.length > 0 && (
              <Songs label="On YouTube">
                {found.map((r) => (
                  <SongRow
                    key={r.videoId}
                    title={r.title}
                    thumbnail={r.thumbnailUrl ?? thumb(r.videoId)}
                    note={r.channelTitle ?? undefined}
                    busy={saving === r.videoId}
                    disabled={!!saving}
                    onUse={() => pickNew(r.videoId, r.title)}
                  />
                ))}
              </Songs>
            )}
            {!term && !listed.length && <p className="py-3 text-center text-sm text-muted-foreground">Nothing on the list yet. Search for a song.</p>}
            {youtube.error && <p className="text-xs text-destructive">{youtube.error.message}</p>}
            {youtube.data && !found.length && <p className="text-sm text-muted-foreground">YouTube found nothing for that.</p>}
            {term.length >= 3 && !youtube.data && (
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={searchYouTube} disabled={youtube.isPending || !deviceId}>
                {youtube.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
                <span className="truncate">Search YouTube for &ldquo;{term}&rdquo;</span>
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const thumb = (videoId: string) => `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

function Songs({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-1 text-xs font-medium text-muted-foreground">{label}</h4>
      <ul className="space-y-0.5">{children}</ul>
    </section>
  );
}

function SongRow({
  title, thumbnail, note, playing, taken, busy, disabled, onUse,
}: {
  title: string;
  thumbnail: string;
  note?: string;
  playing?: boolean;
  taken?: boolean;
  busy: boolean;
  disabled: boolean;
  onUse: () => void;
}) {
  return (
    <li className="flex list-none items-center gap-2.5 rounded-md py-1 pr-1">
      <span className="relative shrink-0">
        <img src={thumbnail} alt="" loading="lazy" className="h-9 w-14 rounded bg-secondary object-cover" />
        {playing && (
          <span className="absolute inset-0 flex items-center justify-center rounded bg-black/35">
            <Play className="h-4 w-4 fill-white text-white" />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
      </span>
      {!taken && (
        <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" disabled={disabled} onClick={onUse} aria-label={`Dedicate ${title}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Dedicate"}
        </Button>
      )}
    </li>
  );
}
