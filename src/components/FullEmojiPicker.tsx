import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";

// Every emoji, with search, categories and skin tones. Loaded only when someone opens it,
// so the TV and the first page load stay light. Native emojis: no images from a CDN.
const Picker = lazy(async () => {
  const m = await import("emoji-picker-react");
  const Lazy = (props: { onPick: (emoji: string) => void; width: number; height: number }) => (
    <m.default
      onEmojiClick={(e) => props.onPick(e.emoji)}
      emojiStyle={m.EmojiStyle.NATIVE}
      theme={m.Theme.LIGHT}
      lazyLoadEmojis
      autoFocusSearch={false}
      previewConfig={{ showPreview: false }}
      searchPlaceHolder="Search emojis"
      width={props.width}
      height={props.height}
    />
  );
  return { default: Lazy };
});

/** The full emoji picker (every emoji, searchable). `onPick` gets the emoji itself, e.g. "🫶". */
export function FullEmojiPicker({
  onPick,
  width = 320,
  height = 380,
}: {
  onPick: (emoji: string) => void;
  width?: number;
  height?: number;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center text-muted-foreground" style={{ width, height }}>
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      }
    >
      <Picker onPick={onPick} width={width} height={height} />
    </Suspense>
  );
}
