import { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { ChatReactPicker } from "@/components/ChatReactions";

/**
 * Edit and delete, next to a chat bubble: show on hover on a laptop, always on a phone.
 * Delete asks once ("Delete?") before it goes. Edit only for your own messages.
 * `onReact`: the react button (any message, for anyone logged in).
 */
export function ChatMessageActions({
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  onReact,
  side = "left",
  className = "",
}: {
  canEdit: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onReact?: (emoji: string) => void;
  side?: "left" | "right";
  className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  // Keep the buttons showing while the reaction pill is open (it sits outside the hover area)
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => setConfirming(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirming]);
  if (!canEdit && !canDelete && !onReact) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <span
      onClick={stop}
      className={`flex shrink-0 items-center gap-[0.1em] self-center transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 ${confirming || picking ? "!opacity-100" : ""} ${className}`}
    >
      {confirming ? (
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            onDelete();
          }}
          className="rounded-md bg-destructive px-[0.55em] py-[0.15em] text-[0.75em] font-semibold text-destructive-foreground"
        >
          Delete?
        </button>
      ) : (
        <>
          {onReact && <ChatReactPicker onReact={onReact} side={side} onOpenChange={setPicking} />}
          {canEdit && (
            <button type="button" onClick={onEdit} className="rounded-md p-[0.3em] text-muted-foreground/70 hover:bg-muted hover:text-foreground" aria-label="Edit message" title="Edit">
              <Pencil className="h-[0.9em] w-[0.9em]" />
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={() => setConfirming(true)} className="rounded-md p-[0.3em] text-muted-foreground/70 hover:bg-muted hover:text-destructive" aria-label="Delete message" title="Delete">
              <Trash2 className="h-[0.9em] w-[0.9em]" />
            </button>
          )}
        </>
      )}
    </span>
  );
}

/** "Drop to share" over the chat while an image is dragged over it */
export function ChatDropHint() {
  return (
    <div className="pointer-events-none absolute inset-[0.4em] z-20 flex items-center justify-center rounded-[inherit] border-2 border-dashed border-primary bg-background/85 text-[clamp(13px,1vw,20px)] font-semibold text-primary animate-in fade-in duration-150">
      Drop to share the image
    </div>
  );
}
