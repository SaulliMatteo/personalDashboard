/*
 * Prove del ponte lato app (src/widgets/cart/lib/bridge.ts e bridge/handleRequest.ts) su un SQLite vero. Il server sta in
 * Rust: `cargo test --lib cart_bridge`. Lancio:
 *   npx rolldown scripts/cart/bridge.test.mts --file node_modules/.tmp/cart-bridge.test.mjs --platform node
 *   node node_modules/.tmp/cart-bridge.test.mjs
 */
process.env.TZ = "Europe/Rome";

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../../src/core/db/migrations";
import { handleBridgeRequest, type BridgeContext } from "../../src/widgets/cart/bridge/handleRequest";
import { CartRepository } from "../../src/widgets/cart/data/cartRepository";
import { linkKey, parseBridgeRequest, UNDO_MS, valuesForFields } from "../../src/widgets/cart/lib/bridge";
import type { CartField } from "../../src/widgets/cart/lib/types";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
  } catch (error) {
    console.error(`FALLITO: ${name}`);
    throw error;
  }
}

function openRepo(): CartRepository {
  const raw = new DatabaseSync(":memory:");
  for (const m of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    for (const s of m.statements) {
      try {
        raw.exec(s);
      } catch (error) {
        if (!String(error).includes("duplicate column name")) throw error;
      }
    }
  }
  return new CartRepository({
    select: async <T,>(q: string, v: unknown[] = []) => raw.prepare(q).all(...(v as string[])).map((r) => ({ ...r })) as T,
    execute: async (q, v = []) => {
      const r = raw.prepare(q).run(...(v as string[]));
      return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
    },
  });
}

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 3, 12).getTime();
const FIELDS: CartField[] = [
  { id: "chi", name: "Per chi", type: "testo" },
  { id: "entro", name: "Entro", type: "data" },
  { id: "col", name: "Colore", type: "scelta", options: ["Nero", "Bianco"] },
];
const ctx = (now = T0): BridgeContext => ({ now, theme: "notte", mode: "giorno", preparePhoto: async (b) => (b === "rotta" ? Promise.reject(new Error("no")) : `data:image/jpeg;base64,${b}`) });
const ADD = {
  requestId: "0f8fad5b-d9cb-469f-a165-70867728950e", cartId: 1, name: "Cuffie", priceCents: 21900, currency: "EUR", shop: "", url: "https://www.amazon.it/dp/B0ABCDEFGH",
  quantity: 1, priority: "media", note: "", values: {}, photo: null,
};
const req = (op: string, payload: unknown) => {
  const parsed = parseBridgeRequest({ id: 1, op, payload });
  assert.ok(parsed, `${op} rifiutata`);
  return parsed;
};

await test("contenuti non validi", () => {
  for (const bad of [null, [], "x", {}, { id: 0, op: "carts", payload: {} }, { id: 1, op: "list", payload: {} }, { id: 1, op: "carts" }, { id: 1.5, op: "carts", payload: {} }]) assert.equal(parseBridgeRequest(bad), null);
  for (const patch of [
    { requestId: "x" }, { requestId: 3 }, { cartId: "1" }, { cartId: undefined }, { name: "" }, { name: "x".repeat(301) }, { priceCents: 1.5 }, { priceCents: -1 }, { priceCents: "1" }, { currency: "BTC" },
    { url: "javascript:alert(1)" }, { url: "amazon.it/dp/1" }, { url: "ftp://x.it/" }, { quantity: 0 }, { priority: "x" }, { note: 5 }, { values: [] }, { values: { a: 1 } }, { photo: 4 }, { photo: "x".repeat(1_400_001) },
  ]) assert.equal(parseBridgeRequest({ id: 1, op: "add", payload: { ...ADD, ...patch } }), null, JSON.stringify(patch).slice(0, 60));
  assert.equal(parseBridgeRequest({ id: 1, op: "price", payload: { url: ADD.url, priceCents: null, currency: "EUR" } }), null);
});

await test("aggiunta: valori del carrello scelto, negozio dal link, foto", async () => {
  const repo = openRepo();
  await repo.createCart({ name: "Regali", color: "tinta1", fields: FIELDS }, 1);
  const values = { chi: "Papà", entro: "domani", col: "Rosso", estraneo: "x" };
  const out = await handleBridgeRequest(repo, req("add", { ...ADD, quantity: 2, priority: "alta", note: "n", values, photo: "AA" }), ctx());
  assert.deepEqual(out, { cart: "Regali", totalCents: 43800 });
  const [i] = await repo.listItems();
  assert.deepEqual([i.shop, i.quantity, i.priority, i.note, i.values], ["Amazon", 2, "alta", "n", { chi: "Papà" }]);
  assert.equal(await repo.getPhoto(i.id), "data:image/jpeg;base64,AA");
});

await test("stesso prodotto due volte: uno solo, e la foto cambiata resta", async () => {
  const repo = openRepo();
  const r = req("add", { ...ADD, photo: "AA" });
  await handleBridgeRequest(repo, r, ctx());
  const [i] = await repo.listItems();
  await repo.setPhoto(i.id, "data:image/jpeg;base64,MIA", 5);
  await handleBridgeRequest(repo, r, ctx(T0 + 1000));
  assert.equal((await repo.listItems()).length, 1);
  assert.equal(await repo.getPhoto(i.id), "data:image/jpeg;base64,MIA");
});

await test("carrello eliminato nel frattempo e foto rotta: il prodotto si salva lo stesso", async () => {
  const repo = openRepo();
  assert.deepEqual(await handleBridgeRequest(repo, req("add", { ...ADD, cartId: 77, photo: "rotta" }), ctx()), { cart: null, totalCents: 21900 });
  const [i] = await repo.listItems();
  assert.deepEqual([i.cartId, i.photoAt], [null, null]);
});

await test("annulla: solo quella richiesta, entro 10 minuti", async () => {
  const repo = openRepo();
  await handleBridgeRequest(repo, req("add", ADD), ctx());
  const undo = req("undo", { requestId: ADD.requestId });
  assert.deepEqual(await handleBridgeRequest(repo, req("undo", { requestId: "0f8fad5b-d9cb-469f-a165-708677289500" }), ctx()), { undone: false });
  assert.deepEqual(await handleBridgeRequest(repo, undo, ctx(T0 + UNDO_MS + 1)), { undone: false });
  assert.deepEqual(await handleBridgeRequest(repo, undo, ctx(T0 + UNDO_MS)), { undone: true });
  assert.equal((await repo.listItems()).length, 0);
});

await test("già nel carrello e prezzo nuovo", async () => {
  const repo = openRepo();
  await repo.createCart({ name: "Regali", color: "tinta1", fields: [] }, 1);
  await handleBridgeRequest(repo, req("add", ADD), ctx());
  const same = "https://amazon.it/Cuffie-belle/dp/b0abcdefgh/ref=sr_1_1?tag=x-21&th=1";
  assert.deepEqual(await handleBridgeRequest(repo, req("check", { url: same }), ctx()), { found: { cart: "Regali", priceCents: 21900, currency: "EUR", bought: false } });
  assert.deepEqual(await handleBridgeRequest(repo, req("check", { url: "https://www.amazon.it/dp/B0ALTROOOO" }), ctx()), { found: null });
  assert.deepEqual(await handleBridgeRequest(repo, req("price", { url: same, priceCents: 18900, currency: "EUR" }), ctx(T0 + 20 * DAY)), { updated: true });
  const [i] = await repo.listItems();
  assert.deepEqual([i.priceCents, i.savedPriceCents], [18900, 21900]);
  assert.deepEqual(await handleBridgeRequest(repo, req("price", { url: "https://x.it/a", priceCents: 1, currency: "EUR" }), ctx()), { updated: false });
});

await test("carrelli: nome, colore, campi e tema, nessun prodotto", async () => {
  const repo = openRepo();
  await repo.createCart({ name: "Regali", color: "tinta2", fields: FIELDS }, 1);
  await handleBridgeRequest(repo, req("add", ADD), ctx());
  const out = JSON.stringify(await handleBridgeRequest(repo, req("carts", {}), ctx()));
  assert.deepEqual(JSON.parse(out), { theme: "notte", mode: "giorno", carts: [{ id: 1, name: "Regali", color: "tinta2", fields: FIELDS }] });
  assert.ok(!out.includes("Cuffie"));
});

await test("link uguali scritti in modi diversi", () => {
  const eq = (a: string, b: string, same: boolean) => assert.equal(linkKey(a) === linkKey(b), same, `${a} ${b}`);
  eq("https://www.amazon.it/dp/B0ABCDEFGH", "https://www.amazon.it/gp/product/B0ABCDEFGH?psc=1", true);
  eq("https://www.amazon.it/dp/B0ABCDEFGH", "https://www.amazon.de/dp/B0ABCDEFGH", false);
  eq("https://it.aliexpress.com/item/100500.html?spm=a", "https://www.aliexpress.com/item/100500.html", true);
  eq("https://it.aliexpress.com/item/1.html?sku_id=1", "https://it.aliexpress.com/item/1.html?sku_id=2", false);
  eq("https://www.x.it/p/?utm_source=a&c=1#z", "https://x.it/p?c=1", true);
  eq("https://x.it/p?colore=nero", "https://x.it/p?colore=blu", false);
});

await test("valori: prototipi e tipi sbagliati non passano", () => {
  assert.deepEqual(valuesForFields([{ id: "constructor", name: "x", type: "testo" }], {}), {});
  assert.deepEqual(valuesForFields(FIELDS, { entro: "2027-01-14", col: "Nero" }), { entro: "2027-01-14", col: "Nero" });
});

console.log(`Ponte del Carrello (lato app): ${passed} prove superate`);
