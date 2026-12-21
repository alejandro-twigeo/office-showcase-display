import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { quickEmojis, remember, firstEmoji } from "@/components/ReactionBar";
import type { ReactionSummary } from "@/hooks/useChatReactions";

/**
 * The react button next to a chat bubble (like iMessage's tapback): it opens a little pill of
 * your most used emojis, and "…" lets you type any other. Picking one you already gave takes it back.
 */
export function ChatReactPicker({
  onReact,
  side = "left",
  onOpenChange,
}: {
  onReact: (emoji: string) => void;
  /** Which side the bubble is on, so the pill opens over it */
  side?: "left" | "right";
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
    if (!o) {
      setTyping(false);
      setTyped("");
    }
  };
  const react = (e: string) => {
    remember(e);
    onReact(e);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="rounded-md p-[0.3em] text-muted-foreground/70 hover:bg-muted hover:text-foreground"
          aria-label="React to this message"
          title="React"
        >
          <SmilePlus className="h-[0.9em] w-[0.9em]" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align={side === "right" ? "end" : "start"}
        sideOffset={6}
        className="w-auto rounded-full p-1 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-0.5">
          {quickEmojis().map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => react(e)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 hover:bg-primary/10"
              aria-label={`React ${e}`}
            >
              {e}
            </button>
          ))}
          {typing ? (
            <input
              autoFocus
              value={typed}
              onChange={(ev) => {
                const e = firstEmoji(ev.target.value);
                if (e) react(e);
                else setTyped(ev.target.value.slice(-4));
              }}
              onKeyDown={(ev) => ev.key === "Escape" && setOpen(false)}
              placeholder="any 😀"
              aria-label="Type any emoji"
              className="mx-1 h-8 w-[5em] rounded-full border border-border bg-background px-2 text-sm outline-none focus:border-primary"
            />
          ) : (
            <button
              type="button"
              onClick={() => setTyping(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Another emoji"
              title="Another emoji"
            >
              …
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The reactions on a message, tucked under the bubble's edge: each emoji with its count.
 * Tap one to add yours or take it back. Without `onReact` (the TV with nobody logged in) they're just shown.
 */
export function ChatReactionChips({
  reactions,
  onReact,
  side = "left",
  className = "",
}: {
  reactions: ReactionSummary[];
  onReact?: (emoji: string) => void;
  side?: "left" | "right";
  className?: string;
}) {
  if (reactions.length === 0) return null;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`relative z-[1] -mt-[0.45em] flex flex-wrap gap-[0.25em] ${side === "right" ? "justify-end" : ""} ${className}`}
    >
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          title={r.names.join(", ")}
          disabled={!onReact}
          onClick={() => {
            if (!onReact) return;
            remember(r.emoji);
            onReact(r.emoji);
          }}
          className={`inline-flex items-center gap-[0.25em] rounded-full border px-[0.45em] py-[0.1em] text-[0.8em] leading-none tabular-nums shadow-sm transition-transform animate-in zoom-in-75 duration-200 ${
            r.mine ? "border-primary/50 bg-primary/15" : "border-border bg-background"
          } ${onReact ? "hover:scale-105 hover:border-primary/50" : "cursor-default"}`}
        >
          <span>{r.emoji}</span>
          {r.count > 1 && <span className="font-medium text-foreground/80">{r.count}</span>}
        </button>
      ))}
    </div>
  );
}
