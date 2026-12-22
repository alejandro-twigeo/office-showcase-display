/** Finding a song by title, channel or who queued it: any word order, ignoring accents and capitals */

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The words someone typed, without the characters that mean something to the database's search */
export const searchWords = (term: string) => term.replace(/[%_*(),"\\]/g, " ").split(/\s+/).filter(Boolean);

export function matchesSong(v: { title: string; queued_by: string; channel_title?: string | null }, term: string): boolean {
  const text = fold(`${v.title} ${v.channel_title ?? ""} ${v.queued_by}`);
  return searchWords(term).every((w) => text.includes(fold(w)));
}

/** The video in a YouTube link (or a bare video id), if there is one */
export function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];
  for (const pattern of patterns) {
    const match = url.trim().match(pattern);
    if (match) return match[1];
  }
  return null;
}

/** Like extractVideoId, but only for real links: "summertimes" has 11 letters and is a search, not a video */
export const videoIdFromLink = (text: string) => (/youtu\.?be/i.test(text) ? extractVideoId(text) : null);
