import type { Letto } from "../lettura/pagina";
import { metti, prendi, type Carrelli } from "../ponte/archivio";
import { svuota } from "../ponte/coda";
import { chiama, PORTE, trovaApp, type Ricerca } from "../ponte/ponte";

/** Firefox non ammette la porta in un permesso: lì vale tutto 127.0.0.1 (manifest di Firefox). */
const ORIGINI = /Firefox\//.test(navigator.userAgent) ? ["http://127.0.0.1/*"] : PORTE.map((p) => `http://127.0.0.1:${p}/*`);

/** L'utente può negare o togliere i permessi sugli indirizzi (in Firefox partono spenti). */
export const permessoDato = (): Promise<boolean> => chrome.permissions.contains({ origins: ORIGINI });
/** Solo da un clic. */
export const chiediPermesso = (): Promise<boolean> => chrome.permissions.request({ origins: ORIGINI });

export interface Scheda {
  letto: Letto;
  windowId: number;
}

/** Legge la scheda aperta; null se il browser non lo permette (pagine interne, negozio delle estensioni). */
export async function leggiScheda(): Promise<Scheda | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;
  const { id: tabId, windowId } = tab;
  // una pagina che sta ancora cambiando può sparire sotto lo script: si riprova una volta
  return (await leggiUna(tabId, windowId)) ?? new Promise((ok) => setTimeout(ok, 500)).then(() => leggiUna(tabId, windowId));
}

async function leggiUna(tabId: number, windowId: number): Promise<Scheda | null> {
  const target = { tabId };
  try {
    await chrome.scripting.executeScript({ target, files: ["pagina.js"] });
    const [out] = await chrome.scripting.executeScript({
      target,
      func: () => (globalThis as typeof globalThis & { __carrelloLeggi?: () => Letto }).__carrelloLeggi?.() ?? null,
    });
    const letto = out?.result ?? null;
    return letto && /^https?:/.test(letto.product.url) ? { letto, windowId } : null;
  } catch (error) {
    console.warn("Carrello: pagina non letta", error);
    return null;
  }
}

/** Il prodotto già nel carrello, come lo dice l'app. */
export interface Trovato {
  cart: string | null;
  priceCents: number | null;
  currency: string;
  bought: boolean;
}

export interface Collegamento {
  app: Ricerca;
  carrelli: Carrelli | null;
  attesa: number;
}

/** Cerca l'app; se c'è, prende i carrelli e consegna la coda. Se è chiusa valgono i carrelli dell'ultima volta. */
export async function collega(): Promise<Collegamento> {
  const app = await trovaApp();
  const [salvati, coda] = await Promise.all([prendi("carrelli"), prendi("coda")]);
  if (app.stato !== "trovata") return { app, carrelli: salvati, attesa: coda?.length ?? 0 };
  const r = await chiama<Carrelli>(app.porta, "/v1/carts", {}, app.token);
  if (r.ok && r.data) await metti({ carrelli: r.data });
  const attesa = await svuota(app.porta, app.token);
  return { app, carrelli: r.data ?? salvati, attesa };
}
