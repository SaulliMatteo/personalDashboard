/**
 * Frasi collegabili e collegamenti "@" a note e frasi.
 *
 * - Frase collegabile: <span data-anchor="ID">la frase</span> attorno a un pezzo di testo di UN solo blocco.
 *   Non cambia aspetto; si sceglie con "Rendi collegabile" (tasto destro o scorciatoia) e si toglie da lì.
 *   L'HTML della pagina è l'unica fonte: la tabella note_anchors è solo un indice (menu "@", etichette),
 *   ricalcolato a ogni salvataggio da `readAnchors` (data/notesRepository.ts), come quello dei segni.
 * - Collegamento a una frase: <span data-ref-anchor="ID">inizio della frase</span>.
 * - Collegamento a una nota: <span data-ref-note="ID">titolo</span>.
 *   Come i riferimenti alle righe delle raccolte (data-ref-row): pezzi unici nel testo (contenteditable=false a
 *   runtime), il testo si riallinea dall'indice (components/PageSurface.tsx → refreshLinks).
 *
 * Gli id delle frasi sono quelli dei segni (8 caratteri, `newBookmarkId`). La parte senza DOM si prova con node
 * (scripts/notes/anchors.test.mts); le funzioni che usano il DOM lo toccano solo quando vengono chiamate.
 */

import { MARKER_TEXT, asBookmarkId } from "./bookmarks";

export const ANCHOR_SELECTOR = "span[data-anchor]";
export const LINK_REF_SELECTOR = "span[data-ref-note], span[data-ref-anchor]";
/** Etichette nel testo: lunghezza massima dell'inizio della frase. */
export const ANCHOR_LABEL_MAX = 48;
/** Testo massimo salvato nell'indice per una frase (serve al menu e all'etichetta). */
export const ANCHOR_TEXT_MAX = 400;

/** Una nota come la vedono le etichette dei collegamenti (anche quelle nel cestino). */
export interface LinkNote {
  id: number;
  title: string;
  trashed: boolean;
}

/** Dove porta un collegamento @: una nota intera o una frase collegabile. */
export type LinkTarget = { kind: "note"; id: number } | { kind: "anchor"; id: string };

/** Quello che l'editor riceve dalla pagina Notes per i collegamenti @. */
export interface NoteLinksApi {
  notes: LinkNote[];
  /** Apre la nota (e va alla frase, se c'è); `other` = nell'altro lato dello schermo diviso. */
  onOpen: (noteId: number, anchorId: string | null, other: boolean) => void;
  /** Ripristina una nota dal cestino. */
  onRestore: (noteId: number) => void;
}

/** Id di una nota in un attributo: intero positivo. */
export function asNoteRefId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,15}$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

/** Testo su una riga, senza spazi doppi né il carattere dei segni. */
export function cleanAnchorText(text: string): string {
  return text.replaceAll(MARKER_TEXT, "").replace(/\s+/g, " ").trim().slice(0, ANCHOR_TEXT_MAX);
}

/** L'inizio della frase per l'etichetta: al massimo ANCHOR_LABEL_MAX caratteri, tagliato su una parola. */
export function anchorLabel(text: string): string {
  const clean = cleanAnchorText(text);
  if (!clean) return "Frase vuota";
  const chars = Array.from(clean);
  if (chars.length <= ANCHOR_LABEL_MAX) return clean;
  const cut = chars.slice(0, ANCHOR_LABEL_MAX).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > ANCHOR_LABEL_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// ---------------------------------------------------------------------
// Lettura dall'HTML salvato (senza DOM)
// ---------------------------------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

const ANCHOR_OPEN_RE = /<span\b[^>]*?\sdata-anchor\s*=\s*"([^"]*)"[^>]*>/gi;
const SPAN_TAG_RE = /<(\/?)span\b[^>]*>/gi;

export interface AnchorEntry {
  id: string;
  text: string;
  /** Ordine nella pagina, da 0. */
  position: number;
}

/** Le frasi collegabili di una pagina, in ordine (un id ripetuto vale una volta sola: la prima). */
export function readAnchors(html: string): AnchorEntry[] {
  if (!html.includes("data-anchor")) return [];
  const out: AnchorEntry[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(ANCHOR_OPEN_RE)) {
    const id = asBookmarkId(m[1]);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    // Lo span si chiude al </span> che pareggia le aperture (dentro ci possono essere altri span di stile).
    const start = (m.index ?? 0) + m[0].length;
    let depth = 1;
    let end = html.length;
    SPAN_TAG_RE.lastIndex = start;
    for (let t = SPAN_TAG_RE.exec(html); t; t = SPAN_TAG_RE.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = t.index;
        break;
      }
    }
    const inner = html
      .slice(start, end)
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "");
    out.push({ id, text: cleanAnchorText(decodeEntities(inner)), position: out.length });
  }
  return out;
}

/** Ids delle frasi collegate nell'HTML (data-ref-anchor), senza ripetizioni. */
export function readAnchorRefs(html: string): string[] {
  if (!html.includes("data-ref-anchor")) return [];
  const ids = new Set<string>();
  for (const m of html.matchAll(/\sdata-ref-anchor\s*=\s*"([^"]*)"/gi)) {
    const id = asBookmarkId(m[1]);
    if (id) ids.add(id);
  }
  return [...ids];
}

/** Ids delle note collegate nell'HTML (data-ref-note), senza ripetizioni. */
export function readNoteRefs(html: string): number[] {
  if (!html.includes("data-ref-note")) return [];
  const ids = new Set<number>();
  for (const m of html.matchAll(/\sdata-ref-note\s*=\s*"([^"]*)"/gi)) {
    const id = asNoteRefId(m[1]);
    if (id !== null) ids.add(id);
  }
  return [...ids];
}

// ---------------------------------------------------------------------
// Nel DOM dell'editor
// ---------------------------------------------------------------------

/** Blocchi di testo dove una frase può stare (la frase non attraversa due blocchi). */
const TEXT_BLOCK = "p, div, h1, h2, h3, li, td, th, blockquote, figcaption";
/** Dove non si può rendere collegabile: codice, blocchi, segni, collegamenti. */
const NO_ANCHOR = "pre, [data-block], [data-runtime], [data-ref-row], [data-ref-note], [data-ref-anchor], span[data-bm], span[data-pdf]";

/** Il blocco di testo che contiene il nodo (dentro root), o root se il testo sta direttamente lì. */
function textBlockOf(root: HTMLElement, node: Node): Element | null {
  const el = node instanceof Element ? node : node.parentElement;
  if (!el || !root.contains(el)) return null;
  const block = el.closest(TEXT_BLOCK);
  return block && root.contains(block) ? block : root;
}

export type AnchorResult = { ok: true; el: HTMLSpanElement } | { ok: false; reason: string };

/**
 * Rende collegabile la selezione: la avvolge in <span data-anchor>. La selezione deve stare in un solo blocco
 * di testo, fuori da codice, blocchi e collegamenti. Le frasi collegabili già dentro la selezione si sciolgono
 * (una frase non sta dentro un'altra).
 */
export function wrapAnchor(root: HTMLElement, range: Range, id: string): AnchorResult {
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return { ok: false, reason: "Seleziona prima la frase" };
  const startBlock = textBlockOf(root, range.startContainer);
  const endBlock = textBlockOf(root, range.endContainer);
  if (!startBlock || startBlock !== endBlock) return { ok: false, reason: "La frase deve stare in un solo paragrafo" };
  const inside = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest(`${NO_ANCHOR}, ${ANCHOR_SELECTOR}`);
  if (inside(range.startContainer) || inside(range.endContainer)) {
    const what = inside(range.startContainer) ?? inside(range.endContainer);
    return {
      ok: false,
      reason: what?.matches(ANCHOR_SELECTOR) ? "Questa frase è già collegabile" : "Qui non si può: scegli del testo normale",
    };
  }
  if (!range.toString().replaceAll(MARKER_TEXT, "").trim()) return { ok: false, reason: "Seleziona delle parole, non solo spazi" };
  const frag = range.extractContents();
  frag.querySelectorAll?.(ANCHOR_SELECTOR).forEach((a) => a.replaceWith(...Array.from(a.childNodes)));
  const span = document.createElement("span");
  span.dataset.anchor = id;
  span.appendChild(frag);
  range.insertNode(span);
  // Pezzi vuoti lasciati dall'estrazione (es. <b></b> ai bordi).
  for (const side of [span.previousSibling, span.nextSibling]) {
    if (side instanceof HTMLElement && side.tagName !== "BR" && !side.textContent && !side.querySelector("br, [data-bm], [data-pdf]")) side.remove();
  }
  return { ok: true, el: span };
}

/**
 * Un id per frase nella pagina: Invio in mezzo a una frase fa copiare lo span al browser nella riga nuova. Resta
 * collegabile il primo pezzo, gli altri tornano testo normale. Restituisce true se ha cambiato qualcosa.
 */
export function dedupeAnchors(root: HTMLElement): boolean {
  const all = root.querySelectorAll<HTMLElement>(ANCHOR_SELECTOR);
  if (all.length < 2) return false;
  const seen = new Set<string>();
  let changed = false;
  all.forEach((el) => {
    const id = el.dataset.anchor ?? "";
    if (seen.has(id) || !el.textContent) {
      el.replaceWith(...Array.from(el.childNodes));
      changed = true;
    } else seen.add(id);
  });
  return changed;
}

/** Toglie la frase collegabile e lascia il testo com'era. */
export function unwrapAnchor(el: HTMLElement) {
  el.replaceWith(...Array.from(el.childNodes));
}

/** Etichetta di un collegamento a una frase. */
export function createAnchorRef(anchorId: string, text: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.dataset.refAnchor = anchorId;
  el.setAttribute("contenteditable", "false");
  el.textContent = anchorLabel(text);
  return el;
}

/** Etichetta di un collegamento a una nota. */
export function createNoteRef(noteId: number, title: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.dataset.refNote = String(noteId);
  el.setAttribute("contenteditable", "false");
  el.textContent = title.trim() || "Senza titolo";
  return el;
}
