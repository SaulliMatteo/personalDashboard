/* Foto dei prodotti: riconoscimento dai primi byte e misure. Puro (il disegno sta in data/photo.ts). */

/** Lato lungo massimo della foto salvata. */
export const PHOTO_SIDE = 480;
/** Peso massimo della foto salvata. */
export const PHOTO_BYTES = 150 * 1024;

export type ImageKind = "jpeg" | "png" | "webp";

const starts = (bytes: Uint8Array, at: number, sign: readonly number[]) => sign.every((b, k) => bytes[at + k] === b);

/** Il tipo vero del file, dai primi byte (nome ed estensione non contano). Tutto il resto, SVG compreso, è null. */
export function imageKind(bytes: Uint8Array): ImageKind | null {
  if (starts(bytes, 0, [0xff, 0xd8, 0xff])) return "jpeg";
  if (starts(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && starts(bytes, 8, [0x57, 0x45, 0x42, 0x50])) return "webp";
  return null;
}

/** Misure ridotte in proporzione perché il lato lungo stia in `side` (mai ingrandite). */
export function fitWithin(w: number, h: number, side: number): { w: number; h: number } {
  const scale = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Byte veri di un data URL in base64. */
export function byteSizeOfDataUrl(url: string): number {
  const data = url.slice(url.indexOf(",") + 1);
  return Math.floor((data.length * 3) / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
}
