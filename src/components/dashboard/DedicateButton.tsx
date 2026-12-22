import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DedicateSong } from "@/components/play/DedicateSong";
import type { useYoutubeQueue } from "@/hooks/useYoutubeQueue";

/**
 * "Dedicate" at the end of the Now playing title row (big screens). It opens a popup to pick someone
 * and a song, the same picker as on the Play page. Not logged in, it sends you to Music on Play.
 */
export function DedicateButton({
  me,
  live,
  onLogin,
}: {
  me: string | null;
  live: ReturnType<typeof useYoutubeQueue>;
  onLogin: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!me) return onLogin();
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    setOpen((o) => !o);
  };

  // Click outside or Esc closes it
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={me ? "Dedicate a song to a colleague" : "Dedicate a song on the Play page"}
        className={`hidden shrink-0 items-center gap-[0.35em] rounded-full border border-primary/35 px-[0.8em] py-[0.25em] font-semibold text-primary text-[clamp(11px,0.85vw,18px)] transition-colors lg:flex [@media(hover:hover)]:hover:bg-primary/[0.08] ${open ? "bg-primary/[0.08]" : ""}`}
      >
        <span aria-hidden>🎵</span> Dedicate
      </button>
      {open &&
        me &&
        createPortal(
          <div
            ref={box}
            role="dialog"
            aria-label="Dedicate a song"
            style={{ ...pos, maxHeight: `calc(100vh - ${pos.top + 12}px)` }}
            className="tv-2027 fixed z-[80] w-[min(520px,94vw)] overflow-y-auto rounded-2xl border bg-[hsl(var(--card))] p-4 text-sm shadow-[0_20px_60px_-20px_hsl(var(--foreground)/0.35)] animate-in fade-in zoom-in-95 duration-150"
          >
            <DedicateSong playerName={me} live={live} onClose={() => setOpen(false)} />
          </div>,
          document.body
        )}
    </>
  );
}
