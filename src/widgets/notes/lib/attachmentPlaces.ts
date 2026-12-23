/*
 * Allegati nel pop-up della barra in basso (components/AttachmentsGallery.tsx): dove compare ogni allegato nelle
 * pagine e filtro dell'elenco. Funzioni pure, sull'HTML salvato delle pagine (niente DOM: si provano in node,
 * scripts/notes/attachments.test.mts).
 */

/** Un punto in cui un allegato compare: pagina (da 0) e posizione tra i blocchi con quel nome su quella pagina. */
export interface AttachmentPlace {
  page: number;
  nth: number;
}

export type AttachmentKind = "all" | "images" | "files";

/** Oltre questo numero di allegati il pop-up mostra la ricerca per nome. */
export const ATTACHMENT_SEARCH_MIN = 10;

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: "\u00A0" };

/** Valore di un attributo come lo scrive il browser (Chromium usa &amp; &quot; &nbsp; e a volte &lt; &gt;). */
function decodeAttr(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** Tag di apertura (i valori tra virgolette possono contenere ">"), poi si guarda se è un blocco immagine o file. */
const OPEN_TAG = /<[a-z][a-z0-9-]*(?:\s+[^\s=>"]+(?:="[^"]*")?)*\s*\/?>/gi;
const BLOCK_ATTR = /\sdata-block="(?:image|file)"/;
const ATTACHMENT_ATTR = /\sdata-attachment="([^"]*)"/;

/** Tutti i punti in cui un allegato compare nelle pagine, in ordine di pagina e di documento. */
export function attachmentPlaces(pages: readonly { content: string }[], name: string): AttachmentPlace[] {
  const places: AttachmentPlace[] = [];
  pages.forEach((p, page) => {
    let nth = 0;
    for (const tag of p.content.match(OPEN_TAG) ?? []) {
      if (!BLOCK_ATTR.test(tag)) continue;
      const m = ATTACHMENT_ATTR.exec(tag);
      if (m && decodeAttr(m[1]) === name) places.push({ page, nth: nth++ });
    }
  });
  return places;
}

function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Allegati per tipo e per nome (senza maiuscole né accenti); l'ordine resta quello dell'elenco. */
export function filterAttachments<T extends { name: string }>(
  list: readonly T[],
  kind: AttachmentKind,
  query: string,
  isImage: (name: string) => boolean
): T[] {
  const q = fold(query);
  return list.filter((a) => {
    if (kind === "images" && !isImage(a.name)) return false;
    if (kind === "files" && isImage(a.name)) return false;
    return q === "" || fold(a.name).includes(q);
  });
}
