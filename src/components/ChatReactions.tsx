import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { quickEmojis, remember } from "@/components/ReactionBar";
import { FullEmojiPicker } from "@/components/FullEmojiPicker";
import type { ReactionSummary } from "@/hooks/useChatReactions";

/**
 * The react button next to a chat bubble (like iMessage's tapback): it opens a little pill of
 * your most used emojis, and "…" opens every emoji (with search). Picking one you already gave takes it back.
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
  const [all, setAll] = useState(false);
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
    if (!o) setAll(false);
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
        className={`w-auto overflow-hidden p-0 shadow-lg ${all ? "rounded-lg" : "rounded-full"}`}
        onClick={(e) => e.stopPropagation()}
      >
        {all ? (
          <FullEmojiPicker onPick={react} />
        ) : (
          <div className="flex items-center gap-0.5 p-1">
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
            <button
              type="button"
              onClick={() => setAll(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="All emojis"
              title="All emojis"
            >
              …
            </button>
          </div>
        )}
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
      className={`relative z-[1] -mt-[0.3em] flex flex-wrap gap-[0.25em] ${side === "right" ? "justify-end" : ""} ${className}`}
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
