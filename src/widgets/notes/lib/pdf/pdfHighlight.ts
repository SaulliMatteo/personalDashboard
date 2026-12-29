/**
 * Testo selezionato nei blocchi PDF: evidenziazione e testo pulito.
 *
 * L'evidenziazione non tocca il PDF: diventa tratti dell'evidenziatore nell'inchiostro della pagina (pdf_ink), uno per
 * riga selezionata. Così si salva, va col sync, esce nell'esportazione e si toglie con la gomma come gli altri tratti.
 * Funzioni pure (scripts/notes/pdfHighlight.test.mts): i rettangoli arrivano già misurati dal DOM.
 */

import type { InkStroke } from "../../data/notesRepository";
import { REF_WIDTH } from "../ink";

/** Colori dell'evidenziatore sul testo (gli stessi dell'inchiostro: giallo, verde, rosa, blu). */
export const PDF_HIGHLIGHT_COLORS: readonly { color: string; label: string }[] = [
  { color: "#fbbf24", label: "Giallo" },
  { color: "#34d399", label: "Verde" },
  { color: "#f472b6", label: "Rosa" },
  { color: "#6c8dff", label: "Blu" },
];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * I rettangoli della selezione (uno per pezzo di testo, spesso sovrapposti) uniti riga per riga: stessa riga se i
 * centri verticali distano meno di metà altezza; sulla riga, pezzi vicini (spazio minore dell'altezza) uniti.
 */
export function mergeLineBoxes(boxes: readonly Box[]): Box[] {
  const valid = boxes.filter((b) => b.right - b.left > 0.5 && b.bottom - b.top > 0.5);
  const sorted = [...valid].sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2 || a.left - b.left);
  const lines: Box[][] = [];
  for (const b of sorted) {
    const cy = (b.top + b.bottom) / 2;
    const line = lines.find((l) => {
      const ref = l[0];
      const h = Math.max(ref.bottom - ref.top, b.bottom - b.top);
      return Math.abs((ref.top + ref.bottom) / 2 - cy) < h / 2;
    });
    if (line) line.push(b);
    else lines.push([b]);
  }
  const out: Box[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.left - b.left);
    let cur = { ...line[0] };
    for (const b of line.slice(1)) {
      const h = Math.max(cur.bottom - cur.top, b.bottom - b.top);
      if (b.left - cur.right < h) {
        cur = { left: cur.left, top: Math.min(cur.top, b.top), right: Math.max(cur.right, b.right), bottom: Math.max(cur.bottom, b.bottom) };
      } else {
        out.push(cur);
        cur = { ...b };
      }
    }
    out.push(cur);
  }
  return out;
}

/**
 * Un tratto dell'evidenziatore per ogni riga, nelle coordinate dell'inchiostro della pagina (frazioni della larghezza,
 * spessore riferito a una pagina larga REF_WIDTH). Le punte arrotondate escono di metà spessore: i capi rientrano.
 */
export function highlightStrokes(boxes: readonly Box[], page: Box, color: string): InkStroke[] {
  const width = page.right - page.left;
  if (width <= 0) return [];
  const out: InkStroke[] = [];
  for (const b of mergeLineBoxes(boxes)) {
    const h = b.bottom - b.top;
    // L'evidenziatore disegna spesso 5 × size (lib/ink.ts).
    const size = Math.min(40, Math.max(0.5, (h / 5) * (REF_WIDTH / width)));
    const lineWidth = size * 5 * (width / REF_WIDTH);
    const y = ((b.top + b.bottom) / 2 - page.top) / width;
    const x1 = b.left - page.left + lineWidth / 2;
    const x2 = b.right - page.left - lineWidth / 2;
    const round = (n: number) => Math.round(n * 10000) / 10000;
    const points: [number, number][] =
      x2 > x1 ? [[round(x1 / width), round(y)], [round(x2 / width), round(y)]] : [[round((b.left + b.right) / 2 / width - page.left / width), round(y)]];
    out.push({ tool: "highlighter", color, size: Math.round(size * 100) / 100, points });
  }
  return out;
}

/** Il testo copiato da un PDF su una riga sola: a capo e spazi doppi tolti, parole spezzate col trattino riunite. */
export function cleanPdfText(text: string): string {
  return text
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
