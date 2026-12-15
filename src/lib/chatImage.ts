/**
 * Shrink a photo on the phone before it's shared in the chat: at most 1280 px on the long side,
 * WebP (or JPEG where the browser can't make WebP), stepping the quality down until it's small
 * (about 150 KB). Photos live only as long as the chat, so they don't need to be big.
 */
const MAX_SIDE = 1280;
const TARGET_CHARS = 220_000; // the data URL; about 160 KB of image
const LIMIT_CHARS = 650_000; // the database refuses anything over 700 000

export interface ChatPhoto {
  data: string;
  width: number;
  height: number;
}

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    // Turns phone photos the right way up (EXIF orientation)
    return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn't read the image"));
    r.readAsDataURL(file);
  });
}

export async function shrinkPhoto(file: File): Promise<ChatPhoto> {
  if (!file.type.startsWith("image/")) throw new Error("That isn't a photo");
  const src = await decode(file);
  // GIFs go as they are, so they keep moving (redrawing one would keep only its first frame)
  if (file.type === "image/gif") {
    const data = await readAsDataUrl(file);
    if (data.length > LIMIT_CHARS) throw new Error("That GIF is too big to share (about 450 KB at most)");
    return { data, width: src.width, height: src.height };
  }
  let w = src.width;
  let h = src.height;
  for (let side = MAX_SIDE; side >= 480; side = Math.round(side * 0.75)) {
    const scale = Math.min(1, side / Math.max(src.width, src.height));
    w = Math.max(1, Math.round(src.width * scale));
    h = Math.max(1, Math.round(src.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't read the photo");
    ctx.drawImage(src, 0, 0, w, h);
    for (const q of [0.82, 0.72, 0.6, 0.5]) {
      let data = canvas.toDataURL("image/webp", q);
      if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", q);
      if (data.length <= TARGET_CHARS || (q === 0.5 && data.length <= LIMIT_CHARS)) return { data, width: w, height: h };
    }
  }
  throw new Error("That photo is too big to share");
}

/**
 * What was pasted (⌘V / Ctrl+V) or dropped into the chat box: an image file, or the address of a GIF.
 * Read straight away, inside the paste or drop event (the browser empties it right after).
 * Browsers copy a GIF from a web page as a still PNG, but they also copy the page's <img>, so when
 * that points at a GIF it's fetched as the real, moving GIF where the site allows it (Giphy and Tenor do).
 */
export function readPastedImage(data: DataTransfer | null): { file: File | null; gifUrl: string | null } {
  if (!data) return { file: null, gifUrl: null };
  let file: File | null = null;
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      file = item.getAsFile();
      if (file?.type === "image/gif") break;
    }
  }
  if (!file) file = Array.from(data.files ?? []).find((f) => f.type.startsWith("image/")) ?? null;
  const html = data.getData("text/html") || "";
  const src = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? null;
  const gifUrl = src && file?.type !== "image/gif" && /^https?:\/\/\S+\.gif(\?|$)/i.test(src.replace(/&amp;/g, "&")) ? src.replace(/&amp;/g, "&") : null;
  return { file, gifUrl };
}

/** The image to share from a paste or drop: the moving GIF when it can be fetched, otherwise the pasted file */
export async function pastedImageFile({ file, gifUrl }: { file: File | null; gifUrl: string | null }): Promise<File | null> {
  if (gifUrl) {
    try {
      const res = await fetch(gifUrl, { mode: "cors" });
      const blob = res.ok ? await res.blob() : null;
      if (blob && blob.type === "image/gif") return new File([blob], "pasted.gif", { type: "image/gif" });
    } catch {
      /* the site doesn't allow it: use the still image instead */
    }
  }
  return file;
}

/**
 * What was dropped on the chat: like a paste, but a drag from another app (Slack, a browser tab)
 * often carries only the image's address, not the image. Then that address is fetched, so the
 * image itself is shared instead of its link landing in the box as text.
 */
export function readDroppedImage(data: DataTransfer | null): { file: File | null; gifUrl: string | null; url: string | null } {
  const pasted = readPastedImage(data);
  if (pasted.file || pasted.gifUrl || !data) return { ...pasted, url: null };
  const html = data.getData("text/html") || "";
  const fromHtml = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, "&") ?? "";
  const fromText = (data.getData("text/uri-list") || data.getData("text/plain") || "").split(/\s+/).find((l) => /^(https?|file):\/\//i.test(l)) ?? "";
  const url = fromHtml || fromText || null;
  return { ...pasted, url };
}

/** The image to share from a drop: the file, or the image at the dropped address. Rejects with a reason to show. */
export async function droppedImageFile(dropped: { file: File | null; gifUrl: string | null; url: string | null }): Promise<File> {
  if (dropped.file || dropped.gifUrl) {
    const f = await pastedImageFile(dropped);
    if (f) return f;
  }
  if (dropped.url && /^https?:/i.test(dropped.url)) {
    try {
      const res = await fetch(dropped.url, { mode: "cors" });
      const blob = res.ok ? await res.blob() : null;
      if (blob?.type.startsWith("image/")) return new File([blob], "dropped", { type: blob.type });
    } catch {
      /* the site keeps its images to itself (Slack does): explained below */
    }
  }
  throw new Error(
    dropped.url && /slack/i.test(dropped.url)
      ? "Slack doesn't let other sites take its images. In Slack, right-click the image → Copy image, then paste it here."
      : "Couldn't get that image. Copy it (right-click → Copy image) and paste it here, or drag the file from your computer.",
  );
}

/** Something being dragged over the page that could be an image (a file, or a link to one) */
export const looksLikeImageDrag = (e: { dataTransfer: DataTransfer | null }) =>
  Array.from(e.dataTransfer?.types ?? []).some((t) => t === "Files" || t === "text/uri-list" || t === "text/html");
