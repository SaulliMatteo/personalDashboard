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

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', "#39": "'", lt: "<", gt: ">" };

function decodeAttr(value: string): string {
  return value.replace(/&(amp|quot|#39|lt|gt);/g, (_, e: string) => ENTITIES[e]);
}

/** Tag di apertura che contiene un attributo data-block (immagine o scheda file). */
const OPEN_TAG = /<[a-z]+\s[^>]*data-block="(?:image|file)"[^>]*>/gi;
const ATTACHMENT_ATTR = /\sdata-attachment="([^"]*)"/;

/** Tutti i punti in cui un allegato compare nelle pagine, in ordine di pagina e di documento. */
export function attachmentPlaces(pages: readonly { content: string }[], name: string): AttachmentPlace[] {
  const places: AttachmentPlace[] = [];
  pages.forEach((p, page) => {
    let nth = 0;
    for (const tag of p.content.match(OPEN_TAG) ?? []) {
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
