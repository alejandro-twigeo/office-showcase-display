import { useLayoutEffect, useRef } from "react";

/** How close to the bottom (in px) still counts as "reading the newest messages" */
const BOTTOM_SLOP = 48;

/** True while the list is showing its newest message (or has nothing to scroll yet). */
export function isPinnedToBottom(el: { scrollTop: number; scrollHeight: number; clientHeight: number }) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLOP;
}

/**
 * Keeps a chat list stuck to its newest message, and leaves it alone once someone has
 * scrolled up to read the older ones.
 *
 * Spread over the scrollable element: `ref` to attach it, `onScroll` to notice when the
 * person has moved away from the bottom.
 */
export function useChatScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const pinned = useRef(true);

  const onScroll = () => {
    const el = ref.current;
    if (el) pinned.current = isPinnedToBottom(el);
  };

  // No dependency list on purpose: it runs after every render, so new messages, the typing
  // dots and a late-loading photo all keep the newest message in view.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  });

  return { ref, onScroll };
}
