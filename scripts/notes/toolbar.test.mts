/*
 * Prove della barra degli strumenti personalizzabile (src/widgets/notes/lib/toolbarConfig.ts). Funzioni pure.
 * Lancio (da questa cartella del repo):
 *   npx rolldown scripts/notes/toolbar.test.mts --file node_modules/.tmp/notes-toolbar.test.mjs --platform node
 *   node node_modules/.tmp/notes-toolbar.test.mjs
 */
import assert from "node:assert/strict";
import {
  TOOLBAR_GROUPS,
  TOOLBAR_SETTING_MAX,
  groupState,
  parseHidden,
  serializeHidden,
  toggleGroup,
  toggleItem,
} from "../../src/widgets/notes/lib/toolbarConfig";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const allIds = TOOLBAR_GROUPS.flatMap((g) => g.items.map((i) => i.id));

test("id unici in tutta la barra, gruppi con almeno un comando", () => {
  assert.equal(new Set(allIds).size, allIds.length);
  assert.equal(new Set(TOOLBAR_GROUPS.map((g) => g.id)).size, TOOLBAR_GROUPS.length);
  for (const g of TOOLBAR_GROUPS) assert.ok(g.items.length > 0, g.id);
});

test("vuoto o non valido = barra completa", () => {
  assert.equal(parseHidden("").size, 0);
  assert.equal(parseHidden(undefined).size, 0);
  assert.equal(parseHidden(42).size, 0);
});

test("lettura: solo id conosciuti, spazi tolti, niente doppioni", () => {
  assert.deepEqual([...parseHidden(" bold, nonEsiste ,bold,pdf,")].sort(), ["bold", "pdf"]);
});

test("scrittura nell'ordine della barra e andata e ritorno", () => {
  assert.equal(serializeHidden(new Set(["pdf", "undo", "bold"])), "undo,bold,pdf");
  const all = new Set(allIds);
  assert.deepEqual([...parseHidden(serializeHidden(all))].sort(), [...all].sort());
  assert.ok(serializeHidden(all).length <= TOOLBAR_SETTING_MAX);
});

test("comando singolo: nascondi e mostra; id sconosciuto ignorato", () => {
  let h = toggleItem(new Set(), "italic", false);
  assert.deepEqual([...h], ["italic"]);
  h = toggleItem(h, "italic", true);
  assert.equal(h.size, 0);
  assert.equal(toggleItem(new Set(), "boh", false).size, 0);
});

test("gruppo intero e stato tutto/parte/niente", () => {
  const formato = TOOLBAR_GROUPS.find((g) => g.id === "formato")!;
  let h = toggleGroup(new Set(), "formato", false);
  assert.equal(h.size, formato.items.length);
  assert.equal(groupState(h, "formato"), "niente");
  h = toggleItem(h, "bold", true);
  assert.equal(groupState(h, "formato"), "parte");
  h = toggleGroup(h, "formato", true);
  assert.equal(groupState(h, "formato"), "tutto");
  assert.equal(h.size, 0);
  // Gli altri gruppi non si toccano.
  h = toggleGroup(new Set(["undo"]), "formato", false);
  assert.ok(h.has("undo"));
  assert.equal(groupState(h, "modifica"), "parte");
});

console.log(`\n${passed} prove superate`);
