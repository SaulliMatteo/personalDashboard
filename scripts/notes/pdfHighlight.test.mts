/*
 * Prove del testo selezionato nei PDF (src/widgets/notes/lib/pdf/pdfHighlight.ts): righe unite, tratti
 * dell'evidenziatore, testo pulito. Funzioni pure. Lancio (da questa cartella del repo):
 *   npx rolldown scripts/notes/pdfHighlight.test.mts --file node_modules/.tmp/notes-pdfhl.test.mjs --platform node
 *   node node_modules/.tmp/notes-pdfhl.test.mjs
 */
import assert from "node:assert/strict";
import { cleanPdfText, highlightStrokes, mergeLineBoxes } from "../../src/widgets/notes/lib/pdf/pdfHighlight";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

test("pezzi della stessa riga uniti, righe diverse separate", () => {
  const lines = mergeLineBoxes([box(10, 100, 50, 112), box(48, 101, 90, 112), box(10, 120, 70, 132), box(0, 0, 0, 0)]);
  assert.deepEqual(lines, [box(10, 100, 90, 112), box(10, 120, 70, 132)]);
});

test("spazio grande sulla stessa riga: due pezzi (colonne)", () => {
  const lines = mergeLineBoxes([box(10, 100, 50, 112), box(200, 100, 260, 112)]);
  assert.equal(lines.length, 2);
});

test("tratto: frazioni della larghezza della pagina, capi rientrati di metà spessore", () => {
  const page = box(100, 50, 1000, 1250); // larga 900 = REF_WIDTH
  const [s] = highlightStrokes([box(200, 150, 500, 170)], page, "#fbbf24");
  assert.equal(s.tool, "highlighter");
  assert.equal(s.color, "#fbbf24");
  assert.equal(s.size, 4); // 20 px / 5
  // spessore 20 px: i capi rientrano di 10 px
  assert.deepEqual(s.points, [
    [Math.round((110 / 900) * 10000) / 10000, Math.round((110 / 900) * 10000) / 10000],
    [Math.round((390 / 900) * 10000) / 10000, Math.round((110 / 900) * 10000) / 10000],
  ]);
});

test("pagina più piccola: lo spessore salvato si riferisce a 900 px", () => {
  const [s] = highlightStrokes([box(0, 0, 300, 9)], box(0, 0, 450, 600), "#34d399");
  assert.equal(s.size, 3.6); // 9/5 × 900/450
});

test("parola cortissima: un punto solo; pagina senza larghezza: niente", () => {
  const [s] = highlightStrokes([box(100, 100, 108, 120)], box(0, 0, 900, 1200), "#6c8dff");
  assert.equal(s.points.length, 1);
  assert.deepEqual(highlightStrokes([box(1, 1, 5, 5)], box(0, 0, 0, 10), "#6c8dff"), []);
});

test("testo pulito: a capo, spazi e parole col trattino", () => {
  assert.equal(cleanPdfText("La fotosin-\ntesi  clorofil-\n liana\nè un processo"), "La fotosintesi clorofilliana è un processo");
  assert.equal(cleanPdfText("Nord-\nOvest"), "Nord- Ovest");
  assert.equal(cleanPdfText("  \n "), "");
});

console.log(`\n${passed} prove superate`);
