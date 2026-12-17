import { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The office's go-to emojis: a small grid, no library needed */
const CHAT_EMOJIS = [
  "😂", "😅", "😍", "🥳", "😎", "🤔", "😬", "🙈",
  "👍", "👏", "🙌", "💪", "🔥", "🎉", "❤️", "💯",
  "☕", "🍕", "🍻", "🎵", "⚽", "🏆", "👀", "🫡",
];

/**
 * Emoji button for the chat box. It stays open so you can add a few in a row;
 * `onPick` puts each one in the message.
 */
export function EmojiPicker({
  onPick,
  disabled,
  className,
}: {
  onPick: (emoji: string) => void;
  disabled?: boolean;
  /** Overrides for the button (size, corners), e.g. to match the dashboard chat box */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn("h-10 w-10 shrink-0 p-0 text-primary", className)}
          disabled={disabled}
          aria-label="Add an emoji"
          title="Add an emoji"
        >
          <Smile className="h-[55%] w-[55%]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-auto p-2"
        // Keep the cursor in the message box, not on the popover
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="grid grid-cols-8 gap-0.5">
          {CHAT_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              // Don't steal focus from the message box, so the cursor stays where it was
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(emoji)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-xl transition-transform hover:scale-110 hover:bg-primary/10"
              aria-label={`Add ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
