/*
 * Prove delle frasi collegabili (src/widgets/notes/lib/anchors.ts): lettura delle frasi e dei collegamenti
 * dall'HTML salvato, etichette, id delle note. Funzioni pure, niente DOM. Lancio (da questa cartella del repo):
 *   npx rolldown scripts/notes/anchors.test.mts --file node_modules/.tmp/notes-anchors.test.mjs --platform node
 *   node node_modules/.tmp/notes-anchors.test.mjs
 */
import assert from "node:assert/strict";
import { MARKER_TEXT } from "../../src/widgets/notes/lib/bookmarks";
import {
  ANCHOR_LABEL_MAX,
  ANCHOR_TEXT_MAX,
  anchorLabel,
  asNoteRefId,
  cleanAnchorText,
  readAnchorRefs,
  readAnchors,
  readNoteRefs,
} from "../../src/widgets/notes/lib/anchors";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

test("niente frasi: elenco vuoto", () => {
  assert.deepEqual(readAnchors("<p>Ciao <b>mondo</b></p>"), []);
  assert.deepEqual(readAnchors(""), []);
});

test("frase semplice con il suo testo e la posizione", () => {
  const html = '<p>Prima <span data-anchor="abc12345">la frase</span> dopo</p>';
  assert.deepEqual(readAnchors(html), [{ id: "abc12345", text: "la frase", position: 0 }]);
});

test("span di stile dentro la frase: il testo arriva fino alla chiusura giusta", () => {
  const html =
    '<p><span data-anchor="aaaa1111">uno <span data-size="18">due</span> <b>tre</b></span> fuori <span data-color="rosso">no</span></p>';
  assert.deepEqual(readAnchors(html), [{ id: "aaaa1111", text: "uno due tre", position: 0 }]);
});

test("più frasi in ordine; un id ripetuto vale una volta", () => {
  const html =
    '<p><span data-anchor="aaaa1111">a</span></p><h2><span class="x" data-anchor="bbbb2222">b</span></h2><p><span data-anchor="aaaa1111">copia</span></p>';
  assert.deepEqual(
    readAnchors(html).map((a) => [a.id, a.text, a.position]),
    [
      ["aaaa1111", "a", 0],
      ["bbbb2222", "b", 1],
    ]
  );
});

test("id non validi ignorati", () => {
  assert.deepEqual(readAnchors('<span data-anchor="AB">x</span><span data-anchor="abc&quot;1234">y</span>'), []);
});

test("entità, <br>, spazi e carattere dei segni ripuliti", () => {
  const html = `<span data-anchor="cccc3333">A &amp; B&nbsp;&lt;c&gt;<br>riga ${MARKER_TEXT}due   spazi</span>`;
  assert.equal(readAnchors(html)[0].text, "A & B <c> riga due spazi");
});

test("frase non chiusa (HTML troncato): prende fino alla fine", () => {
  assert.equal(readAnchors('<p><span data-anchor="dddd4444">resto del testo').at(0)?.text, "resto del testo");
});

test("testo tagliato a ANCHOR_TEXT_MAX", () => {
  assert.equal(cleanAnchorText("x".repeat(ANCHOR_TEXT_MAX + 50)).length, ANCHOR_TEXT_MAX);
});

test("etichetta: corta resta intera, lunga tagliata su una parola con …", () => {
  assert.equal(anchorLabel("  breve   frase "), "breve frase");
  assert.equal(anchorLabel(""), "Frase vuota");
  const long = "La fotosintesi clorofilliana trasforma energia luminosa in energia chimica nelle piante verdi";
  const label = anchorLabel(long);
  assert.ok(label.endsWith("…"));
  assert.ok(Array.from(label).length <= ANCHOR_LABEL_MAX + 1);
  assert.ok(long.startsWith(label.slice(0, -1)));
  assert.ok(!label.slice(0, -1).endsWith(" "));
  // Una parola sola lunghissima: taglio secco.
  assert.equal(anchorLabel("a".repeat(100)), `${"a".repeat(ANCHOR_LABEL_MAX)}…`);
});

test("collegamenti a frasi e note letti dall'HTML, senza ripetizioni", () => {
  const html =
    '<p><span data-ref-anchor="aaaa1111" contenteditable="false">x</span> <span data-ref-note="12">N</span> <span data-ref-anchor="aaaa1111">y</span> <span data-ref-note="0">no</span> <span data-ref-anchor="BAD">no</span></p>';
  assert.deepEqual(readAnchorRefs(html), ["aaaa1111"]);
  assert.deepEqual(readNoteRefs(html), [12]);
  assert.deepEqual(readAnchorRefs("<p>niente</p>"), []);
});

test("id delle note: solo interi positivi", () => {
  assert.equal(asNoteRefId("7"), 7);
  assert.equal(asNoteRefId("0"), null);
  assert.equal(asNoteRefId("-3"), null);
  assert.equal(asNoteRefId("1.5"), null);
  assert.equal(asNoteRefId("12a"), null);
  assert.equal(asNoteRefId(12), null);
  assert.equal(asNoteRefId("99999999999999999"), null);
});

console.log(`\n${passed} prove superate`);
