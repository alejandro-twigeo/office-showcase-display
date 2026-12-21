import { PlayerAvatar } from '@/components/PlayerAvatar';
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useChatScroll } from "@/hooks/useChatScroll";
import { supabase } from "@/integrations/supabase/client";
import { useChat, useChatTyping, chatAgo, CHAT_MAX_LEN, PHOTO_ONLY, type ChatMessage } from "@/hooks/useChat";
import { shrinkPhoto, readPastedImage, pastedImageFile, readDroppedImage, droppedImageFile, looksLikeImageDrag, type ChatPhoto } from "@/lib/chatImage";
import { ChatMessageActions, ChatDropHint } from "@/components/ChatMessageActions";
import { ChatReactionChips } from "@/components/ChatReactions";
import { useChatReactions } from "@/hooks/useChatReactions";
import { byName } from "@/lib/byName";
import { CameraIcon } from "@/components/HandCameraIcon";
import { ImageLightbox } from "@/components/ImageLightbox";
import { TypingDots } from "@/components/TypingDots";
import { EmojiPicker } from "@/components/EmojiPicker";
import { useIsAdmin } from "@/hooks/usePlayer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Send, Trash2, Loader2, Newspaper, ArrowUpRight, X } from "lucide-react";
import { PeaceIcon } from "@/components/HandIcons";
import { useNewsTopic } from "@/hooks/useNewsTopic";
import { MentionText } from "@/components/MentionText";
import { CHAT_STARTERS } from "@/lib/chatStarters";
import { ChatBubble, ChatSpeaker } from "@/components/ChatBubble";
import { botColour } from "@/lib/botColour";

/** "@sa" at the end of the text → "sa", so we can suggest people to tag */
const mentionQuery = (text: string) => text.match(/@([\p{L}\d'\-]*)$/u)?.[1];

/**
 * Office chat: one shared conversation, also on the TV. Newest at the bottom, scroll up for
 * the rest. It lasts the whole office day (Stockholm morning to the end of the day in New York).
 * `fill`: the chat column on desktop, where the messages take all the height and the box to
 * write in stays at the bottom.
 */
export function ChatSection({ playerName, fill = false }: { playerName: string; fill?: boolean }) {
  const { messages, images, isLoading, post, postImage, remove, edit, now } = useChat();
  const { typing, notify, stop } = useChatTyping(playerName);
  // Emoji reactions on messages, like iMessage tapbacks
  const { forMessage, toggle: toggleReaction } = useChatReactions(playerName || null);
  const react = (messageId: string) => (emoji: string) => toggleReaction.mutate({ messageId, emoji });
  // Something to talk about: today's news, one headline at a time, with its link
  const topic = useNewsTopic();
  const { data: isAdmin = false } = useIsAdmin();
  const { data: players = [] } = useQuery({
    queryKey: ["players-avatars"],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("name, avatar");
      return data ?? [];
    },
  });
  const avatars = useMemo(() => new Map(players.map((p) => [p.name, p.avatar as string | null])), [players]);
  const colourOf = (n: string) => botColour(avatars.get(n), n);
  const playerNames = useMemo(() => [...avatars.keys()], [avatars]);
  const isMe = (n: string) => n.trim().toLowerCase() === playerName.trim().toLowerCase();

  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  // A photo to share: picked (or taken) with the camera button, shrunk on the phone first
  const [photo, setPhoto] = useState<ChatPhoto | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickPhoto = async (file?: File) => {
    if (!file) return;
    setError("");
    setShrinking(true);
    try {
      setPhoto(await shrinkPhoto(file));
    } catch (e) {
      setError((e as Error).message || "Couldn't read that photo");
    } finally {
      setShrinking(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  // A photo opened full screen
  const [viewing, setViewing] = useState<string | null>(null);
  // Editing one of your messages: its text goes in the box, Send saves it
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const startEdit = (m: ChatMessage) => {
    setEditing(m);
    setPhoto(null);
    setError("");
    setDraft(m.body === PHOTO_ONLY ? "" : m.body);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  // An emoji from the picker goes where the cursor is (or at the end), then the cursor sits after it
  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = (draft.slice(0, start) + emoji + draft.slice(end)).slice(0, CHAT_MAX_LEN);
    if (next === draft) return;
    setDraft(next);
    setError("");
    notify();
    const at = Math.min(start + emoji.length, next.length);
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    }, 0);
  };
  const cancelEdit = () => {
    setEditing(null);
    setDraft("");
    setError("");
  };
  // Drag an image anywhere on the chat (from your computer, a browser, Slack…) to share it
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const dragProps = {
    onDragEnter: (e: React.DragEvent) => {
      if (!looksLikeImageDrag(e)) return;
      e.preventDefault();
      dragDepth.current++;
      setDragging(true);
    },
    onDragOver: (e: React.DragEvent) => {
      if (looksLikeImageDrag(e)) e.preventDefault();
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      if (editing) cancelEdit();
      setError("");
      setShrinking(true);
      droppedImageFile(readDroppedImage(e.dataTransfer))
        .then((f) => pickPhoto(f))
        .catch((err: Error) => {
          setShrinking(false);
          setError(err.message || "Couldn't read that image");
        });
    },
  };

  // @-tagging: suggest people while typing "@na…"
  const query = mentionQuery(draft);
  const suggestions = useMemo(() => {
    if (query === undefined) return [];
    const q = query.toLowerCase();
    return players.filter((p) => p.name.toLowerCase().startsWith(q) && !isMe(p.name)).sort(byName).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, query]);
  const insertMention = (name: string) => setDraft((d) => d.replace(/@([\p{L}\d'\-]*)$/u, `@${name} `).slice(0, CHAT_MAX_LEN));

  // A quiet chat: three starters to tap, a different set each few minutes
  const starters = useMemo(() => {
    const k = Math.floor(now / (5 * 60_000));
    return [0, 1, 2].map((i) => CHAT_STARTERS[(k * 3 + i) % CHAT_STARTERS.length]);
  }, [now]);
  // Newest message in view by default; once someone scrolls up to read the older ones, we leave them there
  const { ref: listRef, onScroll } = useChatScroll<HTMLDivElement>();

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      const body = draft.trim() || (images.has(editing.id) ? PHOTO_ONLY : "");
      if (!body) return setError("Empty? Delete the message instead");
      if (body === editing.body) return cancelEdit();
      edit.mutate(
        { id: editing.id, body },
        {
          onSuccess: cancelEdit,
          onError: (err) => {
            const msg = (err as { message?: string })?.message ?? "";
            setError(/edited_at|permission|policy|column/i.test(msg) ? "Editing needs the chat database update (migration 0013)" : msg || "Couldn't save. Try again.");
          },
        }
      );
      return;
    }
    if (!draft.trim() && !photo) return;
    setError("");
    stop();
    if (photo) {
      postImage.mutate(
        { body: draft, image: photo },
        {
          onSuccess: () => {
            setDraft("");
            setPhoto(null);
          },
          onError: (err) => {
            const msg = (err as { message?: string })?.message ?? "";
            setError(/could not find|does not exist|PGRST202/i.test(msg) ? "Photos need the chat database update (migration 0010)" : msg || "Couldn't send. Try again.");
          },
        }
      );
      return;
    }
    post.mutate({ body: draft, created_by: playerName }, { onSuccess: () => setDraft(""), onError: () => setError("Couldn't send. Try again.") });
  };
  const sending = post.isPending || postImage.isPending || edit.isPending;

  return (
    <Card {...dragProps} className={`relative flex flex-col ${fill ? "h-full min-h-0" : ""}`}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <PeaceIcon className="h-5 w-5 text-primary" />
          Chat
        </CardTitle>
        <p className="text-xs text-muted-foreground">Everyone at the office, and on the TV. It lasts the whole day and starts fresh each morning.</p>
      </CardHeader>
      <CardContent className={`space-y-3 ${fill ? "flex min-h-0 flex-1 flex-col [&>*]:shrink-0" : ""}`}>
        {topic && (
          <div key={topic.url} className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/[0.06] p-2.5 animate-in fade-in slide-in-from-top-1 duration-500">
            <Newspaper className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Topic of the moment</p>
              <a href={topic.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium leading-snug hover:underline">
                {topic.headline}
                <ArrowUpRight className="ml-0.5 inline h-3.5 w-3.5 text-muted-foreground" />
              </a>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                {topic.source && <span className="truncate">{topic.source}</span>}
                <button
                  type="button"
                  onClick={() => {
                    // Start a message about it: the headline (shortened if long), then a nudge
                    const h = topic.headline.length > 100 ? `${topic.headline.slice(0, 100).trimEnd()}…` : topic.headline;
                    setDraft(`📰 ${h} Thoughts? `);
                  }}
                  className="ml-auto shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary hover:bg-primary/20"
                >
                  Talk about it
                </button>
              </div>
            </div>
          </div>
        )}
        <div ref={listRef} onScroll={onScroll} className={`${fill ? "!shrink min-h-0 flex-1" : "max-h-[55vh] min-h-[160px]"} space-y-2 overflow-y-auto overscroll-contain rounded-lg border bg-muted/20 p-3`}>
          {isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : messages.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Quiet right now. Say hi 👋</p>
          ) : (
            messages.map((m, i) => {
              const mine = isMe(m.created_by);
              // Messages in a row from the same person share one name line, under the last one
              const lastOfRun = i === messages.length - 1 || messages[i + 1].created_by !== m.created_by;
              return (
                <div key={m.id} className={`flex flex-col animate-in fade-in duration-300 ${mine ? "items-end" : "items-start"} ${lastOfRun ? "mb-1" : ""}`}>
                  <div className={`group flex max-w-[90%] items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
                    {/* The speaker sits under their last bubble of a run; earlier ones keep the space */}
                    <span className="flex w-8 shrink-0 justify-center">
                      {lastOfRun && (
                        <ChatSpeaker speaking={i === messages.length - 1}>
                          <PlayerAvatar avatar={avatars.get(m.created_by)} name={m.created_by} size="2em" still={i !== messages.length - 1} />
                        </ChatSpeaker>
                      )}
                    </span>
                    <ChatBubble
                      color={colourOf(m.created_by)}
                      side={mine ? "right" : "left"}
                      tail={lastOfRun}
                      className="px-3 py-1.5 text-left text-sm leading-snug"
                    >
                      {/* A shared photo: tap for full screen */}
                      {images.get(m.id) && (
                        <button type="button" onClick={() => setViewing(images.get(m.id)!.data)} className="-mx-1.5 mb-1 mt-0.5 block overflow-hidden rounded-xl" aria-label="Open the photo">
                          <img
                            src={images.get(m.id)!.data}
                            alt=""
                            loading="lazy"
                            className="max-h-60 w-auto max-w-full object-cover"
                            style={images.get(m.id)!.width && images.get(m.id)!.height ? { aspectRatio: `${images.get(m.id)!.width} / ${images.get(m.id)!.height}` } : undefined}
                          />
                        </button>
                      )}
                      {!(images.get(m.id) && m.body === PHOTO_ONLY) && <MentionText text={m.body} playerNames={playerNames} avatars={avatars} />}
                    </ChatBubble>
                    <ChatMessageActions
                      canEdit={mine}
                      canDelete={mine || isAdmin}
                      onEdit={() => startEdit(m)}
                      onDelete={() => {
                        if (editing?.id === m.id) cancelEdit();
                        remove.mutate(m.id);
                      }}
                      onReact={playerName ? react(m.id) : undefined}
                      side={mine ? "right" : "left"}
                      className="text-sm"
                    />
                  </div>
                  <ChatReactionChips
                    reactions={forMessage(m.id)}
                    onReact={playerName ? react(m.id) : undefined}
                    side={mine ? "right" : "left"}
                    className={`text-sm ${mine ? "pr-10" : "pl-10"}`}
                  />
                  {lastOfRun && (
                    <span className={`mt-1 text-[11px] text-muted-foreground ${mine ? "pr-10" : "pl-10"}`}>
                      <span className="font-medium text-foreground/75">{mine ? "You" : m.created_by}</span> · {chatAgo(m.created_at, now)}
                      {m.edited_at && " · edited"}
                    </span>
                  )}
                </div>
              );
            })
          )}
          {typing.length > 0 && (
            <div className="flex justify-end pr-1 pt-1 text-sm animate-in fade-in duration-300">
              <TypingDots label={`${typing.join(" & ")} ${typing.length > 1 ? "are" : "is"} writing`} />
            </div>
          )}
        </div>

        {messages.length < 4 && !draft && !photo && (
          <div className="flex flex-wrap gap-1.5">
            {starters.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDraft(t)}
                className="rounded-full border border-dashed border-primary/40 px-2.5 py-1 text-left text-xs text-muted-foreground hover:bg-primary/10"
              >
                💡 {t}
              </button>
            ))}
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => insertMention(p.name)}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium hover:bg-primary/20"
              >
                <PlayerAvatar avatar={p.avatar} name={p.name} size="1.7em" still />
                {p.name}
              </button>
            ))}
          </div>
        )}
        {editing && (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-primary">Editing your message</span>
            <button type="button" onClick={cancelEdit} className="ml-auto rounded-full px-2 py-0.5 text-muted-foreground hover:bg-muted">
              Cancel
            </button>
          </div>
        )}
        {/* The photo about to be shared, with a way to drop it */}
        {(photo || shrinking) && (
          <div className="flex items-center gap-2">
            {photo ? (
              <img src={photo.data} alt="" className="h-16 w-auto max-w-[8rem] rounded-lg object-cover shadow-sm" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-lg bg-muted">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </span>
            )}
            <span className="text-xs text-muted-foreground">{photo ? "Add a caption, or just send it" : "Getting the photo ready…"}</span>
            {photo && (
              <button type="button" onClick={() => setPhoto(null)} aria-label="Remove the photo" className="ml-auto rounded-full p-1 text-muted-foreground hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <form
          onSubmit={send}
          className="flex gap-2"
        >
          {/* Share a photo: it's shrunk on the phone, and it goes when the chat clears */}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          <Button
            type="button"
            variant="outline"
            className="h-10 w-10 shrink-0 p-0 text-primary"
            onClick={() => fileRef.current?.click()}
            disabled={shrinking || sending}
            aria-label="Share a photo"
            title="Share a photo (it goes when the chat clears)"
          >
            <CameraIcon weight={3} className="h-6 w-6" />
          </Button>
          <EmojiPicker onPick={insertEmoji} disabled={sending} />
          <Input
            ref={inputRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value.slice(0, CHAT_MAX_LEN));
              setError("");
              notify();
            }}
            // Paste a photo or GIF (⌘V / Ctrl+V) to share it, like the camera button
            onKeyDown={(e) => {
              if (e.key === "Escape" && editing) cancelEdit();
            }}
            onPaste={(e) => {
              if (editing) return;
              const pasted = readPastedImage(e.clipboardData);
              if (!pasted.file && !pasted.gifUrl) return;
              e.preventDefault();
              pastedImageFile(pasted).then((f) => (f ? pickPhoto(f) : setError("Couldn't read that image")));
            }}
            placeholder={editing ? "Edit your message…" : photo ? "Add a caption…" : "Say something… @ to tag, or paste a GIF"}
            className="h-10 text-sm"
            enterKeyHint="send"
          />
          <Button type="submit" className="h-10 shrink-0 gap-1" disabled={(!draft.trim() && !photo) || sending || shrinking} aria-label="Send">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
        {error && <p className="text-xs text-destructive">{error}</p>}
        {dragging && <ChatDropHint />}
        {viewing && <ImageLightbox src={viewing} onClose={() => setViewing(null)} />}
      </CardContent>
    </Card>
  );
}
