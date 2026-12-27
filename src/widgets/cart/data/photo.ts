import { byteSizeOfDataUrl, fitWithin, imageKind, PHOTO_BYTES, PHOTO_SIDE } from "../lib/image";

/** Oltre, il file non si legge nemmeno (una foto del telefono sta sotto i 15 MB). */
const MAX_FILE = 30 * 1024 * 1024;
const QUALITIES = [0.85, 0.7, 0.55, 0.4];

/** Errore da mostrare così com'è. */
export class PhotoError extends Error {}

/**
 * Prepara la foto di un prodotto: solo JPEG, PNG o WebP riconosciuti dai primi byte, sempre ridisegnata (via metadati
 * e tutto ciò che non è immagine) e ridotta a 480 px e 150 KB. Restituisce un JPEG come data URL.
 */
export async function preparePhoto(file: Blob): Promise<string> {
  if (file.size > MAX_FILE) throw new PhotoError("La foto è troppo grande.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = imageKind(bytes);
  if (!kind) throw new PhotoError("Serve una foto JPEG, PNG o WebP.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: `image/${kind}` }));
  } catch {
    throw new PhotoError("Non riesco a leggere questa foto.");
  }
  try {
    for (let side = PHOTO_SIDE; side >= 120; side = Math.round(side * 0.75)) {
      const { w, h } = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext("2d");
      if (!g) throw new PhotoError("Non riesco a preparare la foto.");
      // il JPEG non ha trasparenza: sotto un PNG ritagliato ci va il bianco, come sulle pagine dei negozi
      g.fillStyle = "white";
      g.fillRect(0, 0, w, h);
      g.drawImage(bitmap, 0, 0, w, h);
      for (const quality of QUALITIES) {
        const url = canvas.toDataURL("image/jpeg", quality);
        if (byteSizeOfDataUrl(url) <= PHOTO_BYTES) return url;
      }
    }
  } finally {
    bitmap.close();
  }
  throw new PhotoError("Non riesco a ridurre questa foto.");
}
