// Shrinks a chosen photo to a small square (256 px) before it is uploaded,
// so a profile picture is only a few dozen KB.
import { AVATAR_MAX_BYTES, CHAT_PIC_MAX_BYTES } from "@game/shared";

export const PICTURE_MAX_FILE = 5 * 1024 * 1024; // what the player may pick

export async function shrinkPicture(file: File): Promise<{ blob: Blob; mime: "image/webp" | "image/jpeg" }> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  img.close();
  const as = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  for (const q of [0.82, 0.6, 0.4]) {
    const webp = await as("image/webp", q);
    if (webp && webp.type === "image/webp" && webp.size <= AVATAR_MAX_BYTES) return { blob: webp, mime: "image/webp" };
    const jpeg = await as("image/jpeg", q);
    if (jpeg && jpeg.size <= AVATAR_MAX_BYTES) return { blob: jpeg, mime: "image/jpeg" };
  }
  throw new Error("too big");
}

/** A picture or screenshot for chat: at most 1080 px on the long side, a couple of hundred KB. */
export async function shrinkChatPicture(file: File): Promise<{ blob: Blob; mime: "image/webp" | "image/jpeg" }> {
  const img = await createImageBitmap(file);
  for (const side of [1080, 800, 560]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const as = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
    for (const q of [0.75, 0.55]) {
      const webp = await as("image/webp", q);
      if (webp && webp.type === "image/webp" && webp.size <= CHAT_PIC_MAX_BYTES) { img.close(); return { blob: webp, mime: "image/webp" }; }
      const jpeg = await as("image/jpeg", q);
      if (jpeg && jpeg.size <= CHAT_PIC_MAX_BYTES) { img.close(); return { blob: jpeg, mime: "image/jpeg" }; }
    }
  }
  img.close();
  throw new Error("too big");
}
