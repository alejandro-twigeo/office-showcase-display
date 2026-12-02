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

export async function shrinkPhoto(file: File): Promise<ChatPhoto> {
  if (!file.type.startsWith("image/")) throw new Error("That isn't a photo");
  const src = await decode(file);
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
