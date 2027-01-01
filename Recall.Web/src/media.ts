// Card pictures. A dropped or pasted image is shrunk to at most 1600 px, re-encoded as WebP
// (which also strips camera metadata) and sent to `POST /api/v1/media`, which stores it under
// its content hash; the card text only holds a short reference such as `media/7f3a91c2b0de.webp`.
// References resolve to `GET /api/v1/media/<id>.webp`; nothing else is ever fetched.
import { API_BASE, api } from "./api.ts";

const files = new Map<string, string>(); // pictures added in this page, shown from memory at once
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];
export const MAX_SIDE = 1600;
export const MAX_BYTES = 15 * 1024 * 1024;
const REFERENCE = /^media\/([0-9a-f]{12})\.webp$/;

const listeners = new Set<() => void>();
const changed = () => {
  listeners.forEach((listener) => {
    listener();
  });
};
/** For useSyncExternalStore: a picture added in this page shows from memory at once. */
export const subscribeMedia = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The displayable URL for a stored reference; null for anything that is not one (never fetched). */
export const resolveMedia = (src: string | null | undefined): string | null => {
  const added = files.get(src ?? "");
  if (added) return added;
  const match = REFERENCE.exec(src ?? "");
  // Older releases marked the unversioned URL immutable for a year.
  return match ? `${API_BASE}/media/${match[1]}.webp?v=2` : null;
};

const altFrom = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface IngestedImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  bytes: number;
}

export async function ingestImage(file: File): Promise<IngestedImage> {
  if (!IMAGE_TYPES.includes(file.type))
    throw new Error(`${file.name || "This file"} is not a PNG, JPEG, WebP, GIF or AVIF image.`);
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 15 MB.`);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error(`${file.name} could not be converted.`);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.86),
  );
  if (!blob) throw new Error(`${file.name} could not be converted.`);
  let src: string;
  try {
    ({ src } = await api.uploadMedia(blob));
  } catch (error) {
    throw new Error(
      `${file.name || "The picture"} could not be stored: ${(error as Error).message}`,
    );
  }
  if (!files.has(src)) {
    files.set(src, URL.createObjectURL(blob));
    changed();
  }
  return {
    src,
    alt: altFrom(file.name || ""),
    width: canvas.width,
    height: canvas.height,
    bytes: blob.size,
  };
}
