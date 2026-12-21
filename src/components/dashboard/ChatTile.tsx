import { PlayerAvatar } from '@/components/PlayerAvatar';
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMe, ACTIONABLE } from "@/hooks/useMe";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { chatAgo, CHAT_MAX_LEN, PHOTO_ONLY, useChatImages, useChatTyping, type ChatMessage } from "@/hooks/useChat";
import { ImageLightbox } from "@/components/ImageLightbox";
import { TypingDots } from "@/components/TypingDots";
import { useNewsTopic } from "@/hooks/useNewsTopic";
import { ArrowUpRight, Loader2, Newspaper, X } from "lucide-react";
import { PeaceIcon } from "@/components/HandIcons";
import { MentionText } from "@/components/MentionText";
import { starterAt } from "@/lib/chatStarters";
import { ChatBubble, ChatSpeaker } from "@/components/ChatBubble";
import { botColour } from "@/lib/botColour";
import { byName } from "@/lib/byName";
import { shrinkPhoto, readPastedImage, pastedImageFile, readDroppedImage, droppedImageFile, looksLikeImageDrag, type ChatPhoto } from "@/lib/chatImage";
import { ChatMessageActions, ChatDropHint } from "@/components/ChatMessageActions";
import { ChatReactionChips } from "@/components/ChatReactions";
import { useChatReactions } from "@/hooks/useChatReactions";
import { useIsAdmin } from "@/hooks/usePlayer";
import { EmojiPicker } from "@/components/EmojiPicker";
import { CameraIcon } from "@/components/HandCameraIcon";
import { useChatScroll } from "@/hooks/useChatScroll";

/**
 * The office chat on the TV: like a chat app, newest at the bottom. When there are more
 * messages than fit, the oldest fade out at the top (phones can scroll up for them).
 * Nobody needs to log in to see it. On the office TV (not logged in) every message sits on the
 * left; on a laptop where someone is logged in, their own messages move to the right, like any
 * chat app.
 */
export function ChatTile({
  messages,
  now,
  onSend,
  onSendImage,
  onEdit,
  onDelete,
}: {
  messages: ChatMessage[];
  now: number;
  onSend?: (body: string, me: string) => void;
  /** Share a pasted photo or GIF (with the text as its caption); rejects with a reason to show */
  onSendImage?: (body: string, image: ChatPhoto) => Promise<unknown>;
  /** Change the text of your own message; rejects with a reason to show */
  onEdit?: (id: string, body: string) => Promise<unknown>;
  /** Delete your own message (the admin can delete any) */
  onDelete?: (id: string) => void;
}) {
  // On a laptop: click the tile to write (or log in first)
  const navigate = useNavigate();
  const me = useMe();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const open = () => (me ? setComposing(true) : navigate("/play?tab=chat"));
  const { data: players = [] } = useQuery({
    queryKey: ["players-avatars"],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("name, avatar");
      return data ?? [];
    },
  });
  const avatars = useMemo(() => new Map(players.map((p) => [p.name, p.avatar as string | null])), [players]);
  const playerNames = useMemo(() => [...avatars.keys()], [avatars]);
  const colourOf = (n: string) => botColour(avatars.get(n), n);
  // @-tagging while writing, like on the Play page: type "@na…" and pick the person
  const inputRef = useRef<HTMLInputElement>(null);
  const query = draft.match(/@([\p{L}\d'-]*)$/u)?.[1];
  const suggestions = useMemo(() => {
    if (query === undefined) return [];
    const q = query.toLowerCase();
    return players.filter((p) => p.name.toLowerCase().startsWith(q) && p.name.trim().toLowerCase() !== me?.trim().toLowerCase()).sort(byName).slice(0, 5);
  }, [players, query, me]);
  // A photo or GIF pasted (or dropped) into the box: shown small above it until it's sent.
  // Like every chat photo, it goes when the chat clears, so nothing is kept for later.
  const [photo, setPhoto] = useState<ChatPhoto | null>(null);
  const [photoNote, setPhotoNote] = useState("");
  const [busy, setBusy] = useState(false);
  const takeImage = (data: DataTransfer | null, e: { preventDefault: () => void }) => {
    if (!onSendImage || editing) return;
    const pasted = readPastedImage(data);
    if (!pasted.file && !pasted.gifUrl) return;
    e.preventDefault();
    setPhotoNote("");
    setBusy(true);
    pastedImageFile(pasted)
      .then((f) => (f ? shrinkPhoto(f) : Promise.reject(new Error("Couldn't read that image"))))
      .then(setPhoto, (err: Error) => setPhotoNote(err.message || "Couldn't read that image"))
      .finally(() => setBusy(false));
  };
  // The camera button: pick (or take) a photo, shrunk first, like on the Play page
  const fileRef = useRef<HTMLInputElement>(null);
  const pickFile = (file?: File) => {
    if (!file || !onSendImage) return;
    setPhotoNote("");
    setBusy(true);
    shrinkPhoto(file)
      .then(setPhoto, (err: Error) => setPhotoNote(err.message || "Couldn't read that photo"))
      .finally(() => {
        setBusy(false);
        if (fileRef.current) fileRef.current.value = "";
      });
  };
  // Drag an image anywhere on the tile (from your computer, a browser, Slack…) to share it
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const dropImage = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragging(false);
    if (!onSendImage) return;
    if (!me) return navigate("/play?tab=chat");
    setComposing(true);
    setEditing(null);
    setPhotoNote("");
    setBusy(true);
    droppedImageFile(readDroppedImage(e.dataTransfer))
      .then(shrinkPhoto)
      .then(setPhoto, (err: Error) => setPhotoNote(err.message || "Couldn't read that image"))
      .finally(() => setBusy(false));
  };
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
    onDrop: dropImage,
  };
  // Editing one of your messages: its text goes in the box, Send saves it, Esc cancels
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const { data: isAdmin = false } = useIsAdmin();
  const startEdit = (m: ChatMessage) => {
    setEditing(m);
    setPhoto(null);
    setPhotoNote("");
    setComposing(true);
    setDraft(m.body === PHOTO_ONLY ? "" : m.body);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  const cancelEdit = () => {
    setEditing(null);
    setDraft("");
    setPhotoNote("");
  };
  // An emoji from the picker goes where the cursor is (or at the end), then the cursor sits after it
  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = (draft.slice(0, start) + emoji + draft.slice(end)).slice(0, CHAT_MAX_LEN);
    if (next === draft) return;
    setDraft(next);
    notify();
    const at = Math.min(start + emoji.length, next.length);
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    }, 0);
  };
  const insertMention = (name: string) => {
    setDraft((d) => d.replace(/@([\p{L}\d'-]*)$/u, `@${name} `).slice(0, CHAT_MAX_LEN));
    inputRef.current?.focus();
  };
  const shown = messages.slice(-60);
  // Newest message in view by default; scrolling up to read the older ones keeps you there
  const { ref: listRef, onScroll } = useChatScroll<HTMLDivElement>();
  // Shared photos; on a laptop, click one to see it full screen
  const images = useChatImages();
  const [viewing, setViewing] = useState<string | null>(null);
  const isMe = (n: string) => !!me && n.trim().toLowerCase() === me.trim().toLowerCase();
  // Someone writing (on a phone or a laptop): small orange dots at the bottom right
  const { typing, notify, stop } = useChatTyping(me);
  // Emoji reactions: everyone sees them on the TV; logged-in laptops can react too
  const { forMessage, toggle: toggleReaction } = useChatReactions(me ?? null);
  const react = (messageId: string) => (emoji: string) => toggleReaction.mutate({ messageId, emoji });
  // Something to talk about: today's news, one headline at a time, with its link
  const topic = useNewsTopic();

  return (
    <Card onClick={open} {...dragProps} className={`relative h-full min-h-0 flex flex-col overflow-hidden p-[clamp(11px,0.95vw,22px)] gap-[clamp(8px,0.7vw,14px)] ${composing ? "" : ACTIONABLE}`}>
      <span className="tile-label flex items-center gap-[0.4em]">
        <PeaceIcon className="h-[1.6em] w-[1.6em] text-primary" />
        Chat
      </span>
      {topic && (
        <a
          key={topic.url}
          href={topic.url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          title="Open the article"
          className="actionable -mt-[clamp(2px,0.2vw,4px)] flex shrink-0 items-center gap-[0.6em] rounded-[clamp(10px,0.8vw,16px)] border border-primary/20 bg-primary/[0.06] px-[0.8em] py-[0.5em] text-[clamp(12px,0.85vw,18px)] leading-snug animate-in fade-in slide-in-from-top-1 duration-500"
        >
          <Newspaper className="h-[1.1em] w-[1.1em] shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.8em] font-medium uppercase tracking-wide text-primary">Topic of the moment</span>
            <span className="line-clamp-2 font-medium text-foreground">{topic.headline}</span>
            {topic.source && <span className="block text-[0.8em] text-muted-foreground">{topic.source}</span>}
          </span>
          <ArrowUpRight className="h-[1em] w-[1em] shrink-0 text-muted-foreground" />
        </a>
      )}
      {/* Anchored to the bottom: the newest message is always in view */}
      <div
        ref={listRef}
        onScroll={onScroll}
        className="flex min-h-0 flex-1 flex-col gap-[clamp(4px,0.35vw,7px)] overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_18%)]"
      >
        {/* Pushes a short chat to the bottom without clipping the oldest messages when it overflows */}
        <div className="min-h-0 flex-1" aria-hidden />
        {/* Nobody has written for a while: invite people in */}
        {shown.length === 0 && (
          <p className="mb-[clamp(2px,0.2vw,4px)] text-muted-foreground text-[clamp(12px,0.9vw,19px)]">
            Quiet right now. Say hi 👋
          </p>
        )}
        {/* A quiet chat gets a nudge: a conversation starter that changes every half minute */}
        {shown.length < 4 && (
          <p key={starterAt(now)} className="mb-[clamp(4px,0.4vw,8px)] self-start rounded-2xl border border-dashed border-primary/40 px-[0.9em] py-[0.45em] text-muted-foreground text-[clamp(12px,0.9vw,19px)] animate-in fade-in duration-700">
            💡 {starterAt(now)}
          </p>
        )}
        {shown.map((m, i) => {
          // Messages in a row from the same person share one name line, under the last one
          const lastOfRun = i === shown.length - 1 || shown[i + 1].created_by !== m.created_by;
          const mine = isMe(m.created_by);
          return (
            <div key={m.id} className={`flex shrink-0 flex-col ${mine ? "items-end" : "items-start"} animate-in fade-in slide-in-from-bottom-1 duration-500 text-[clamp(13px,1vw,21px)] ${lastOfRun ? "mb-[0.35em]" : ""}`}>
              <div className={`group flex max-w-[94%] items-end gap-[0.55em] ${mine ? "flex-row-reverse" : ""}`}>
                {/* The speaker sits under their last bubble of a run; earlier ones keep the space */}
                <span className="flex w-[2.1em] shrink-0 justify-center">
                  {lastOfRun && (
                    <ChatSpeaker speaking={i === shown.length - 1}>
                      <PlayerAvatar avatar={avatars.get(m.created_by)} name={m.created_by} size="2.1em" tv still={i !== shown.length - 1} />
                    </ChatSpeaker>
                  )}
                </span>
                <ChatBubble color={colourOf(m.created_by)} side={mine ? "right" : "left"} tail={lastOfRun} className="px-[0.85em] py-[0.4em] leading-snug">
                  {images.get(m.id) && (
                    <img
                      src={images.get(m.id)!.data}
                      alt=""
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewing(images.get(m.id)!.data);
                      }}
                      className="-mx-[0.45em] mb-[0.3em] mt-[0.1em] block max-h-[9em] w-auto max-w-[calc(100%+0.9em)] cursor-zoom-in rounded-[0.8em] object-cover"
                      style={images.get(m.id)!.width && images.get(m.id)!.height ? { aspectRatio: `${images.get(m.id)!.width} / ${images.get(m.id)!.height}` } : undefined}
                    />
                  )}
                  {!(images.get(m.id) && m.body === PHOTO_ONLY) && <MentionText text={m.body} playerNames={playerNames} avatars={avatars} />}
                </ChatBubble>
                <ChatMessageActions
                  canEdit={mine && !!onEdit}
                  canDelete={(mine || (!!me && isAdmin)) && !!onDelete}
                  onEdit={() => startEdit(m)}
                  onDelete={() => {
                    if (editing?.id === m.id) cancelEdit();
                    onDelete?.(m.id);
                  }}
                  onReact={me ? react(m.id) : undefined}
                  side={mine ? "right" : "left"}
                  className="text-[0.95em]"
                />
              </div>
              <ChatReactionChips
                reactions={forMessage(m.id)}
                onReact={me ? react(m.id) : undefined}
                side={mine ? "right" : "left"}
                className={mine ? "pr-[2.65em]" : "pl-[2.65em]"}
              />
              {lastOfRun && (
                <span className={`mt-[0.3em] text-muted-foreground text-[0.72em] ${mine ? "pr-[2.65em]" : "pl-[2.65em]"}`}>
                  <span className="font-medium text-foreground/75">{mine ? "You" : m.created_by}</span> · {chatAgo(m.created_at, now)}
                  {m.edited_at && " · edited"}
                </span>
              )}
            </div>
          );
        })}
        {typing.length > 0 && (
          <div className="flex shrink-0 justify-end pr-[0.3em] pt-[0.2em] text-[clamp(13px,1vw,21px)] animate-in fade-in duration-300">
            <TypingDots label={`${typing.join(" & ")} ${typing.length > 1 ? "are" : "is"} writing`} />
          </div>
        )}
      </div>
      {/* Who you can tag: shows while you type "@…", click a name (or press Tab for the first) */}
      {composing && me && suggestions.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-[0.4em] text-[clamp(12px,0.85vw,18px)] animate-in fade-in duration-200" onClick={(e) => e.stopPropagation()}>
          {suggestions.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => insertMention(p.name)}
              className="inline-flex items-center gap-[0.35em] rounded-full bg-primary/10 py-[0.25em] pl-[0.3em] pr-[0.8em] font-medium hover:bg-primary/20"
            >
              <PlayerAvatar avatar={p.avatar as string | null} name={p.name} size="1.6em" still />
              {p.name}
            </button>
          ))}
        </div>
      )}
      {/* Editing a message: what you're changing, and a way out */}
      {composing && me && editing && (
        <div className="flex shrink-0 items-center gap-2 text-[clamp(12px,0.85vw,18px)] text-muted-foreground" onClick={(e) => e.stopPropagation()}>
          <span className="font-medium text-primary">Editing your message</span>
          {photoNote && <span className="text-destructive">{photoNote}</span>}
          <button type="button" onClick={cancelEdit} className="ml-auto rounded-full px-2 py-0.5 hover:bg-muted">
            Cancel
          </button>
        </div>
      )}
      {/* The pasted photo or GIF, about to be shared */}
      {composing && me && !editing && (photo || busy || photoNote) && (
        <div className="flex shrink-0 items-center gap-2 text-[clamp(12px,0.85vw,18px)] text-muted-foreground" onClick={(e) => e.stopPropagation()}>
          {photo ? (
            <img src={photo.data} alt="" className="h-[4.5em] w-auto max-w-[9em] rounded-lg object-cover shadow-sm" />
          ) : busy ? (
            <Loader2 className="h-[1.2em] w-[1.2em] animate-spin" />
          ) : null}
          <span className={photoNote ? "text-destructive" : ""}>{photoNote || (photo ? "Add a caption, or just send it" : "Getting it ready…")}</span>
          {(photo || photoNote) && (
            <button
              type="button"
              onClick={() => {
                setPhoto(null);
                setPhotoNote("");
              }}
              aria-label="Remove the image"
              className="ml-auto rounded-full p-1 hover:bg-muted"
            >
              <X className="h-[1.1em] w-[1.1em]" />
            </button>
          )}
        </div>
      )}
      {composing && me && (
        <form
          className="flex shrink-0 gap-2 animate-in fade-in slide-in-from-bottom-1 duration-200"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (editing) {
              const hasPhoto = images.has(editing.id);
              const body = draft.trim() || (hasPhoto ? PHOTO_ONLY : "");
              if (!body) return setPhotoNote("Empty? Delete the message instead");
              if (body === editing.body || !onEdit) return cancelEdit();
              setBusy(true);
              onEdit(editing.id, body)
                .then(cancelEdit)
                .catch((err: { message?: string }) => {
                  const msg = err?.message ?? "";
                  setPhotoNote(/edited_at|permission|policy|column/i.test(msg) ? "Editing needs the chat database update (migration 0013)" : msg || "Couldn't save. Try again.");
                })
                .finally(() => setBusy(false));
              return;
            }
            if (photo && onSendImage) {
              const caption = draft;
              setBusy(true);
              onSendImage(caption, photo)
                .then(() => {
                  setPhoto(null);
                  setDraft("");
                  stop();
                })
                .catch((err: { message?: string }) => setPhotoNote(err?.message || "Couldn't send. Try again."))
                .finally(() => setBusy(false));
              return;
            }
            if (!draft.trim()) return;
            onSend?.(draft, me);
            stop();
            setDraft("");
          }}
        >
          {/* Share a photo (it goes when the chat clears), and the emoji picker, like on the Play page */}
          {onSendImage && (
            <>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy || !!editing}
                aria-label="Share a photo"
                title="Share a photo (it goes when the chat clears)"
                className="flex w-[clamp(38px,2.7vw,52px)] shrink-0 items-center justify-center self-stretch rounded-lg border border-input bg-background text-primary transition-colors hover:bg-accent disabled:opacity-40"
              >
                <CameraIcon weight={3} className="h-[60%] w-[60%]" />
              </button>
            </>
          )}
          <EmojiPicker onPick={insertEmoji} disabled={busy} className="h-auto w-[clamp(38px,2.7vw,52px)] self-stretch rounded-lg" />
          <input
            ref={inputRef}
            autoFocus
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value.slice(0, CHAT_MAX_LEN));
              notify();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (editing) cancelEdit();
                else setComposing(false);
              }
              if (e.key === "Tab" && suggestions.length > 0) {
                e.preventDefault();
                insertMention(suggestions[0].name);
              }
            }}
            onPaste={(e) => takeImage(e.clipboardData, e)}
            placeholder={editing ? "Edit your message…" : photo ? "Add a caption…" : `Message as ${me}… @ to tag, or paste a GIF`}
            className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-[clamp(13px,0.95vw,19px)] outline-none focus:border-primary"
          />
          <button type="submit" disabled={busy || (!draft.trim() && !photo)} className="shrink-0 rounded-lg bg-primary px-3 text-[clamp(13px,0.95vw,19px)] font-semibold text-primary-foreground disabled:opacity-40">
            {editing ? "Save" : "Send"}
          </button>
        </form>
      )}
      {dragging && <ChatDropHint />}
      {viewing && <ImageLightbox src={viewing} onClose={() => setViewing(null)} />}
    </Card>
  );
}
