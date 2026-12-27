import { preparePhoto } from "../../../src/widgets/cart/data/photo";
import type { Letto } from "../lettura/pagina";

/** Oltre non si scarica: la foto di un prodotto sta sotto i 2 MB. */
const MAX_FOTO = 8 * 1024 * 1024;

/** Scaricamento normale, senza cookie: riesce se il sito delle foto lo permette a tutti (CORS). */
async function scarica(url: string): Promise<string> {
  const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(6000) });
  if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MAX_FOTO) throw new Error("foto non scaricata");
  const blob = await r.blob();
  if (blob.size > MAX_FOTO) throw new Error("foto troppo grande");
  return preparePhoto(blob);
}

/** Ripiego: si ritaglia la foto da ciò che si vede nella scheda (basta activeTab, niente permessi in più). */
async function ritaglia(windowId: number, area: NonNullable<Letto["area"]>): Promise<string> {
  const shot = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  const canvas = new OffscreenCanvas(Math.round(area.w), Math.round(area.h));
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas non disponibile");
  g.drawImage(bitmap, area.x, area.y, area.w, area.h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return preparePhoto(await canvas.convertToBlob({ type: "image/png" }));
}

/** La foto come data URL JPEG già ridotto, o null: il prodotto si salva anche senza. */
export async function fotoDi(letto: Letto, windowId: number): Promise<string | null> {
  if (letto.product.image.startsWith("https:")) {
    try {
      return await scarica(letto.product.image);
    } catch {
      // il sito non lo permette: si prova col ritaglio
    }
  }
  if (!letto.area) return null;
  return ritaglia(windowId, letto.area).catch(() => null);
}
