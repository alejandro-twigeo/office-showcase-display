import { useSyncExternalStore } from "react";

/**
 * Whether this browser tab is playing the office music out loud.
 * The TV page turns it on once its player is playing with sound; the Play page then keeps the song going
 * in a mini player in the top bar. The ✕ on the mini player turns it off for this tab only.
 * It lives in memory, so a reload starts quiet (browsers block sound until someone clicks anyway).
 */
let musicOn = false;
const listeners = new Set<() => void>();

export function setMusicOn(on: boolean) {
  if (musicOn === on) return;
  musicOn = on;
  listeners.forEach((l) => l());
}

export function useMusicOn() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => musicOn,
    () => false
  );
}
