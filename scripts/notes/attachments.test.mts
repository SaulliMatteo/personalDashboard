/*
 * Prove degli allegati nel pop-up (src/widgets/notes/lib/attachmentPlaces.ts). Funzioni pure.
 * Lancio (da questa cartella del repo):
 *   npx rolldown scripts/notes/attachments.test.mts --file node_modules/.tmp/notes-attachments.test.mjs --platform node
 *   node node_modules/.tmp/notes-attachments.test.mjs
 */
import assert from "node:assert/strict";
import { ATTACHMENT_SEARCH_MIN, attachmentPlaces, filterAttachments } from "../../src/widgets/notes/lib/attachmentPlaces";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const img = (name: string) => `<figure data-block="image" data-attachment="${name}"><figcaption></figcaption></figure>`;
const file = (name: string) => `<div data-attachment="${name}" data-block="file"></div>`;

test("nessun blocco = nessun punto", () => {
  assert.deepEqual(attachmentPlaces([{ content: "<p>ciao</p>" }], "a.png"), []);
});

test("immagini e schede file, su più pagine, in ordine", () => {
  const pages = [{ content: `<p>x</p>${img("a.png")}${file("b.pdf")}<p>y</p>${img("a.png")}` }, { content: `<p>z</p>${img("a.png")}` }];
  assert.deepEqual(attachmentPlaces(pages, "a.png"), [
    { page: 0, nth: 0 },
    { page: 0, nth: 1 },
    { page: 1, nth: 0 },
  ]);
  assert.deepEqual(attachmentPlaces(pages, "b.pdf"), [{ page: 0, nth: 0 }]);
});

test("nomi con caratteri speciali", () => {
  const pages = [{ content: img("Tom &amp; Jerry &quot;1&quot; &#39;è&#39; &lt;x&gt;.png") }];
  assert.deepEqual(attachmentPlaces(pages, `Tom & Jerry "1" 'è' <x>.png`), [{ page: 0, nth: 0 }]);
});

test("spazio non separabile ed entità numeriche (come le scrive Chromium)", () => {
  const pages = [{ content: img("foto&nbsp;mare &#8364; &#x41;.png") }];
  assert.deepEqual(attachmentPlaces(pages, "foto\u00A0mare € A.png"), [{ page: 0, nth: 0 }]);
});

test("> non codificato dentro il nome (WebView più vecchie)", () => {
  const pages = [{ content: `<figure data-attachment="a>b.png" data-block="image"></figure>` }];
  assert.deepEqual(attachmentPlaces(pages, "a>b.png"), [{ page: 0, nth: 0 }]);
});

test("un nome non ne trova un altro che lo contiene", () => {
  assert.deepEqual(attachmentPlaces([{ content: img("xa.png") }], "a.png"), []);
});

test("solo i blocchi immagine e file contano", () => {
  assert.deepEqual(attachmentPlaces([{ content: `<span data-attachment="a.png"></span>` }], "a.png"), []);
});

const list = [{ name: "a.png" }, { name: "b.pdf" }];
const isImage = (n: string) => n.endsWith(".png");

test("filtro per tipo", () => {
  assert.deepEqual(filterAttachments(list, "images", "", isImage), [{ name: "a.png" }]);
  assert.deepEqual(filterAttachments(list, "files", "", isImage), [{ name: "b.pdf" }]);
  assert.deepEqual(filterAttachments(list, "all", "", isImage), list);
});

test("ricerca senza maiuscole e accenti", () => {
  const l = [{ name: "perché.png" }, { name: "altro.png" }];
  assert.deepEqual(filterAttachments(l, "all", "  PERCHE ", isImage), [{ name: "perché.png" }]);
  assert.deepEqual(filterAttachments(l, "all", "", isImage), l);
});

test("soglia della ricerca", () => {
  assert.equal(ATTACHMENT_SEARCH_MIN, 10);
});

console.log(`\n${passed} prove superate`);
