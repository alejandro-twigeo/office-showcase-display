import { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FullEmojiPicker } from "@/components/FullEmojiPicker";

/**
 * Emoji button for the chat box: every emoji, with search and your most used at the top.
 * It stays open so you can add a few in a row; `onPick` puts each one in the message.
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
        className="w-auto overflow-hidden p-0"
        // Keep the cursor in the message box, not on the popover
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <FullEmojiPicker onPick={onPick} />
      </PopoverContent>
    </Popover>
  );
}
