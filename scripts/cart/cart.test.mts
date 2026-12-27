/*
 * Prove del Carrello (src/widgets/cart/): funzioni pure di lib/ e cartRepository.ts su un SQLite vero (node:sqlite)
 * con tutte le migrazioni da zero. Fuso fisso Europe/Rome. Lancio (dalla cartella del repo):
 *   npx rolldown scripts/cart/cart.test.mts --file node_modules/.tmp/cart.test.mjs --platform node
 *   node node_modules/.tmp/cart.test.mjs
 */
process.env.TZ = "Europe/Rome";

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../../src/core/db/migrations";
import type { SqlDb } from "../../src/core/sync/syncRepository";
import { CartRepository } from "../../src/widgets/cart/data/cartRepository";
import { byteSizeOfDataUrl, fitWithin, imageKind } from "../../src/widgets/cart/lib/image";
import { briefText, firstText, fieldsWithValues, metaText, optionsFromText, parseFields, parseValues, shortDay, valueText } from "../../src/widgets/cart/lib/fields";
import { filterItems, groupItems, sortOptions } from "../../src/widgets/cart/lib/groups";
import { formatMoney, formatRounded, parsePrice, splitMoney } from "../../src/widgets/cart/lib/money";
import { changePrice, seenText, variation } from "../../src/widgets/cart/lib/price";
import { parseLink, shopFromLink } from "../../src/widgets/cart/lib/shop";
import { cartParts, lineCents, otherText, shopParts, splitTicks, topItems, totalsOf } from "../../src/widgets/cart/lib/totals";
import type { Cart, CartItem } from "../../src/widgets/cart/lib/types";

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

const NB = "\u00a0";
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

let nextId = 1;
const item = (over: Partial<CartItem> = {}): CartItem => ({
  id: nextId++, cartId: null, name: "Cosa", priceCents: 1000, currency: "EUR", shop: "Amazon", url: "", quantity: 1,
  priority: "media", note: "", values: {}, savedAt: at(2026, 12, 3), boughtAt: null, savedPriceCents: 1000,
  savedPriceAt: at(2026, 12, 3), priceReadAt: null, photoAt: null, ...over,
});
const cart = (id: number, over: Partial<Cart> = {}): Cart => ({ id, name: `C${id}`, color: "tinta1", position: id, createdAt: 0, fields: [], ...over });

// ------------------------------------------------------------ prezzi

await test("parsePrice: prezzi scritti a mano", () => {
  const ok: [string, number, string | null][] = [
    ["1.299,00 €", 129900, "EUR"], ["1.299,00", 129900, null], ["1299,00", 129900, null], ["1299.00", 129900, null],
    ["1.299", 129900, null], ["1.234.567,89", 123456789, null], ["$1,299.50", 129950, "USD"], ["$ 1,299", 129900, "USD"],
    ["12.50 $", 1250, "USD"], ["US $12.50", 1250, "USD"], ["12,5", 1250, null], ["12,50 euro", 1250, "EUR"], ["EUR 7", 700, "EUR"],
    ["£9.99", 999, "GBP"], [`1${NB}299,00${NB}€`, 129900, "EUR"], ["1 299,00", 129900, null], ["CHF 1'299.00", 129900, "CHF"],
    ["0", 0, null], ["0,99", 99, null], ["  45  ", 4500, null], ["19,-", 1900, null], ["19,-- €", 1900, "EUR"],
  ];
  for (const [text, cents, currency] of ok) assert.deepEqual(parsePrice(text), { cents, currency }, text);
});

await test("parsePrice: se è incerto non indovina", () => {
  for (const text of ["", "gratis", "€", "-5", "10 - 20", "10-20 €", "1,2,3", "1.29.9", "12,345", "1.299,000", "da 10", "12,50 al kg", "€ $ 5", "99999999999", "1..2", "5 €€"]) {
    assert.equal(parsePrice(text), null, text);
  }
});

await test("formatMoney e parti", () => {
  assert.equal(formatMoney(129900, "EUR"), `1.299,00${NB}€`);
  assert.equal(formatMoney(5, "USD"), `0,05${NB}$`);
  assert.equal(formatMoney(123456789, "EUR"), `1.234.567,89${NB}€`);
  assert.equal(formatRounded(42353, "EUR"), `424${NB}€`);
  assert.deepEqual(splitMoney(42353), ["423", "53"]);
  // ciò che scriviamo noi si rilegge uguale
  for (const c of [0, 99, 100, 129900, 123456789]) assert.equal(parsePrice(formatMoney(c, "EUR"))?.cents, c);
});

// ------------------------------------------------------------ totali

await test("totali: quantità, prezzi mancanti e valute", () => {
  const a = [item({ quantity: 2, priceCents: 680 }), item({ priceCents: null }), item({ priceCents: 1200, currency: "USD" }), item({ priceCents: 300, currency: "USD", quantity: 2 }), item({ priceCents: 0 })];
  const t = totalsOf(a);
  assert.equal(t.cents, 1360);
  assert.equal(t.missing, 1);
  assert.deepEqual(t.others, [{ currency: "USD", cents: 1800 }]);
  assert.equal(otherText(t.others), `più 18,00${NB}$`);
  assert.equal(lineCents(a[1]), null);
  assert.equal(lineCents(a[4]), 0);
});

await test("parti per carrello: ordine, Senza carrello in fondo, mai più di 4", () => {
  const carts = [cart(1, { color: "tinta2" }), cart(2), cart(3)];
  const a = [item({ cartId: 2, priceCents: 500 }), item({ cartId: 1 }), item(), item({ cartId: 99 })];
  const p = cartParts(a, carts);
  assert.deepEqual(p.map((x) => [x.name, x.tint, x.cents]), [["C1", "tinta2", 1000], ["C2", "tinta1", 500], ["Senza carrello", "nessuna", 2000]]);
  const many = [1, 2, 3, 4, 5].map((n) => cart(n));
  const b = many.map((c) => item({ cartId: c.id, priceCents: c.id * 100 }));
  const q = cartParts(b, many);
  assert.deepEqual(q.map((x) => x.name), ["C3", "C4", "C5", "Altri carrelli"]);
  assert.equal(q[3].cents, 300);
  assert.equal(q.reduce((n, x) => n + x.items.length, 0), 5);
});

await test("parti per negozio: maiuscole ignorate, i più costosi prima", () => {
  const p = shopParts([item({ shop: "amazon" }), item({ shop: "Amazon" }), item({ shop: "Ikea", priceCents: 9000 }), item({ shop: "" })]);
  assert.deepEqual(p.map((x) => [x.name, x.tint, x.items.length]), [["Ikea", "tinta1", 1], ["amazon", "tinta2", 2], ["Senza negozio", "nessuna", 1]]);
  const five = shopParts(["a", "b", "c", "d", "e"].map((shop, k) => item({ shop, priceCents: (k + 1) * 100 })));
  assert.deepEqual(five.map((x) => x.name), ["e", "d", "c", "Altri negozi"]);
});

await test("tacche in proporzione alla spesa", () => {
  const p = shopParts([item({ shop: "A", priceCents: 7500 }), item({ shop: "B", priceCents: 2500 })]);
  const t = splitTicks(p, 8);
  assert.equal(t.length, 8);
  assert.equal(t.filter((x) => x === "tinta1").length, 6);
  assert.deepEqual(splitTicks([], 3), [null, null, null]);
});

await test("prima la priorità, poi il costo della riga", () => {
  const a = [item({ name: "b", priority: "bassa", priceCents: 9999 }), item({ name: "m1" }), item({ name: "m2", quantity: 3 }), item({ name: "a", priority: "alta", priceCents: null })];
  assert.deepEqual(topItems(a).map((i) => i.name), ["a", "m2", "m1", "b"]);
});

// ------------------------------------------------------------ campi

const FIELDS = [
  { id: "f1", name: "Per chi", type: "testo" as const },
  { id: "f2", name: "Entro quando", type: "data" as const },
  { id: "f3", name: "Impacchettato", type: "sino" as const },
  { id: "f4", name: "Pezzi", type: "numero" as const },
];

await test("campi: testi delle righe", () => {
  const values = { f1: "Papà", f2: "2027-01-14", f3: "si", altro: "nascosto" };
  assert.equal(metaText(FIELDS, values), "Per chi: Papà, entro quando: 14 gen, impacchettato");
  assert.equal(briefText(FIELDS, values), "Papà, 14 gen");
  assert.equal(firstText(FIELDS, values), "Papà");
  assert.equal(firstText(FIELDS, { f3: "si" }), "");
  assert.equal(metaText(FIELDS, { f3: "no" }), "");
  assert.equal(valueText(FIELDS[1], "boh"), "boh");
  assert.equal(shortDay("2027-02-03"), "3 feb");
});

await test("campi: JSON rovinato non rompe niente", () => {
  assert.deepEqual(parseFields("non json"), []);
  assert.deepEqual(parseFields('{"a":1}'), []);
  assert.deepEqual(parseFields('[{"id":"x","name":"N","type":"boh"},{"name":"senza id"},{"id":"y","name":"S","type":"scelta","options":["a",3]}]'), [
    { id: "x", name: "N", type: "testo" }, { id: "y", name: "S", type: "scelta", options: ["a"] },
  ]);
  assert.deepEqual(parseValues('{"a":"1","b":2,"c":null}'), { a: "1" });
  assert.deepEqual(parseValues("[]"), {});
  assert.deepEqual(optionsFromText(" Nero, Bianco,, Nero ,Legno"), ["Nero", "Bianco", "Legno"]);
});

await test("campi tolti che hanno valori", () => {
  const a = [item({ cartId: 1, values: { f1: "Papà" } }), item({ cartId: 2, values: { f2: "2027-01-01" } })];
  assert.deepEqual(fieldsWithValues(["f1", "f2"], a, 1), ["f1"]);
});

// ------------------------------------------------------------ gruppi e filtri

await test("filtri: carrello, comprati, negozio", () => {
  const carts = [cart(1)];
  const a = [item({ cartId: 1 }), item({ cartId: 1, boughtAt: 5 }), item({ cartId: 77, shop: "Ikea" })];
  assert.equal(filterItems(a, carts, { cart: "all", bought: false, shop: null }).length, 2);
  assert.equal(filterItems(a, carts, { cart: 1, bought: true, shop: null }).length, 1);
  assert.equal(filterItems(a, carts, { cart: "none", bought: false, shop: null }).length, 1);
  assert.equal(filterItems(a, carts, { cart: "all", bought: false, shop: "IKEA" }).length, 1);
});

await test("gruppi: campi personalizzati, date in ordine, vuoti in fondo", () => {
  const c = cart(1, { fields: FIELDS, color: "tinta3" });
  const a = [item({ cartId: 1 }), item({ cartId: 1, values: { f2: "2027-02-01" } }), item({ cartId: 1, values: { f2: "2027-01-05" } })];
  const g = groupItems(a, [c], c, "f:f2");
  assert.deepEqual(g.map((x) => x.name), ["5 gen", "1 feb", "Entro quando: da scrivere"]);
  assert.equal(g[0].tint, "tinta3");
  assert.deepEqual(sortOptions(c).map((s) => s.key), ["f:f1", "f:f2", "f:f3", "negozio", "priorita", "prezzo"]);
  assert.deepEqual(sortOptions(null).map((s) => s.key), ["carrello", "negozio", "priorita", "prezzo"]);
  const flat = groupItems([item({ priceCents: null, name: "x" }), item({ name: "y" })], [], null, "prezzo");
  assert.equal(flat.length, 1);
  assert.equal(flat[0].name, null);
  assert.deepEqual(flat[0].items.map((i) => i.name), ["y", "x"]);
});

await test("gruppi per carrello e negozio: tutti i gruppi, senza 'Altri'", () => {
  const carts = [1, 2, 3, 4, 5].map((n) => cart(n));
  const a = carts.map((c) => item({ cartId: c.id, shop: `s${c.id}` }));
  assert.equal(groupItems(a, carts, null, "carrello").length, 5);
  assert.equal(groupItems(a, carts, null, "negozio").length, 5);
});

await test("in Tutti ogni carrello è diviso anche per negozio", () => {
  const carts = [cart(1), cart(2)];
  const a = [item({ cartId: 1, shop: "Amazon" }), item({ cartId: 1, shop: "AliExpress", priceCents: 5000 }), item({ cartId: 1, shop: "amazon" }), item({ cartId: 2, shop: "" }), item({ shop: "Ikea" })];
  const g = groupItems(a, carts, null, "carrello");
  assert.deepEqual(g.map((x) => [x.name, x.cartId, x.shops.map((s) => [s.name, s.items.length])]), [
    ["C1", 1, [["AliExpress", 1], ["Amazon", 2]]], ["C2", 2, []], ["Senza carrello", null, [["Ikea", 1]]],
  ]);
  for (const x of g) if (x.shops.length) assert.equal(x.shops.reduce((n, s) => n + s.items.length, 0), x.items.length);
});

// ------------------------------------------------------------ prezzo nel tempo

await test("variazione: salvato, corretto lo stesso giorno, riletto", () => {
  const i = item({ priceCents: 21900, savedPriceCents: 21900 });
  assert.equal(variation(i), null);
  const same = { ...i, ...changePrice(i, 22900, "EUR", at(2026, 12, 3, 18)) };
  assert.equal(variation(same), null);
  const later = { ...i, ...changePrice(i, 18900, "EUR", at(2026, 12, 24)) };
  assert.deepEqual(variation(later), { down: true, cents: 3000 });
  assert.equal(seenText(later, at(2026, 12, 27)), `Salvato il 3 dic a 219,00${NB}€, riletto il 24 dic.`);
  const usd = { ...later, ...changePrice(later, 100, "USD", at(2026, 12, 26)) };
  assert.equal(variation(usd), null);
  const none = item({ priceCents: null, savedPriceCents: null, savedPriceAt: null });
  const first = { ...none, ...changePrice(none, 500, "EUR", at(2026, 12, 20)) };
  assert.equal(first.savedPriceCents, 500);
  assert.equal(seenText(first, at(2026, 12, 27)), "Prezzo del 20 dic. Quando cambia, scrivilo qui.");
  const cleared = { ...later, ...changePrice(later, null, "EUR", at(2026, 12, 25)) };
  assert.equal(cleared.priceCents, null);
  assert.equal(variation(cleared), null);
  // tolto il prezzo e cambiata la valuta: non si confrontano euro e dollari
  const swapped = { ...cleared, ...changePrice(cleared, null, "USD", at(2026, 12, 26)) };
  assert.equal(variation({ ...swapped, ...changePrice(swapped, 1200, "USD", at(2026, 12, 27)) }), null);
});

// ------------------------------------------------------------ link e negozi

await test("link: solo http e https", () => {
  assert.equal(parseLink("https://www.amazon.it/dp/B0"), "https://www.amazon.it/dp/B0");
  assert.equal(parseLink("  amazon.it/dp/B0 "), "https://amazon.it/dp/B0");
  for (const bad of ["javascript:alert(1)", "file:///c:/x", "mailto:a@b.it", "data:text/html,x", "ciao", "due parole.it", "", "https://", "http://user:pw@x.it/", "ftp://x.it"]) assert.equal(parseLink(bad), null, bad);
  assert.equal(parseLink("https://x.it/" + "a".repeat(3000)), null);
});

await test("negozio dal link, senza farsi ingannare dai sottodomini", () => {
  const cases: [string, string][] = [
    ["https://www.amazon.it/dp/1", "Amazon"], ["https://amazon.co.uk/x", "Amazon"], ["https://amzn.eu/d/1", "Amazon"],
    ["https://it.aliexpress.com/item/1.html", "AliExpress"], ["https://www.decathlon.it/p", "Decathlon"],
    ["https://amazon.truffa.com/", "amazon.truffa.com"], ["https://www.negozio-di-esempio.it/a", "negozio-di-esempio.it"],
  ];
  for (const [url, shop] of cases) assert.equal(shopFromLink(url), shop, url);
});

// ------------------------------------------------------------ foto

await test("foto: riconosciute dai primi byte, SVG no", () => {
  const b = (...n: number[]) => new Uint8Array([...n, ...Array(12).fill(0)]);
  assert.equal(imageKind(b(0xff, 0xd8, 0xff)), "jpeg");
  assert.equal(imageKind(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "png");
  assert.equal(imageKind(new Uint8Array([...Buffer.from("RIFF0000WEBP")])), "webp");
  assert.equal(imageKind(new Uint8Array([...Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'>")])), null);
  assert.equal(imageKind(new Uint8Array(2)), null);
  assert.deepEqual(fitWithin(2000, 1000, 480), { w: 480, h: 240 });
  assert.deepEqual(fitWithin(100, 50, 480), { w: 100, h: 50 });
  assert.deepEqual(fitWithin(5000, 2, 480), { w: 480, h: 1 });
  assert.equal(byteSizeOfDataUrl("data:image/jpeg;base64," + Buffer.from("ciao!").toString("base64")), 5);
});

// ------------------------------------------------------------ database

function openDb(): { raw: DatabaseSync; repo: CartRepository } {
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
  const db: SqlDb = {
    select: async <T,>(q: string, v: unknown[] = []) => raw.prepare(q).all(...(v as string[])).map((r) => ({ ...r })) as T,
    execute: async (q, v = []) => {
      const r = raw.prepare(q).run(...(v as string[]));
      return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
    },
  };
  return { raw, repo: new CartRepository(db) };
}

const DRAFT = { cartId: null, name: "Cuffie", priceCents: 1000, currency: "EUR" as const, shop: "Amazon", url: "https://www.amazon.it/dp/1" };

await test("DB: carrello con campi, prodotto, spostamento, eliminazione", async () => {
  const { repo } = openDb();
  const regali = await repo.createCart({ name: "Regali", color: "tinta2", fields: FIELDS }, 1);
  const altro = await repo.createCart({ name: "Studio", color: "tinta1", fields: [] }, 2);
  const id = await repo.createItem({ ...DRAFT, cartId: regali }, 10);
  await repo.updateItem(id, { values: { f2: "2027-01-14" } }, 11);
  await repo.updateItem(id, { cartId: altro }, 12);
  assert.deepEqual((await repo.listItems())[0].values, { f2: "2027-01-14" });
  await repo.updateItem(id, { cartId: regali }, 13);
  assert.equal(metaText((await repo.listCarts())[0].fields, (await repo.listItems())[0].values), "Entro quando: 14 gen");
  await repo.deleteCart(regali, 14);
  assert.deepEqual((await repo.listCarts()).map((c) => c.name), ["Studio"]);
  const [left] = await repo.listItems();
  assert.equal(left.cartId, null);
  assert.deepEqual(left.values, { f2: "2027-01-14" });
});

await test("DB: campo rinominato tiene i valori, comprato e rimesso", async () => {
  const { repo } = openDb();
  const c = await repo.createCart({ name: "R", color: "tinta1", fields: FIELDS }, 1);
  const id = await repo.createItem({ ...DRAFT, cartId: c }, 1);
  await repo.updateItem(id, { values: { f1: "Papà" } }, 2);
  await repo.updateCart(c, { name: "R", color: "tinta4", fields: [{ ...FIELDS[0], name: "Destinatario" }] });
  const [cc] = await repo.listCarts();
  assert.equal(cc.color, "tinta4");
  assert.equal(metaText(cc.fields, (await repo.listItems())[0].values), "Destinatario: Papà");
  await repo.updateItem(id, { boughtAt: 99 }, 99);
  assert.equal((await repo.listItems())[0].boughtAt, 99);
  await repo.updateItem(id, { boughtAt: null }, 100);
  assert.equal((await repo.listItems())[0].boughtAt, null);
});

await test("DB: stessa richiesta due volte = un prodotto solo", async () => {
  const { raw, repo } = openDb();
  const a = await repo.createItem({ ...DRAFT, requestId: "u-1" }, 1);
  const b = await repo.createItem({ ...DRAFT, name: "Doppione", requestId: "u-1" }, 2);
  assert.equal(a, b);
  await repo.createItem(DRAFT, 3);
  await repo.createItem(DRAFT, 4);
  assert.equal(Number((raw.prepare("SELECT COUNT(*) AS n FROM cart_items").get() as { n: number }).n), 3);
});

await test("DB: foto a parte, cancellata col prodotto", async () => {
  const { raw, repo } = openDb();
  const id = await repo.createItem(DRAFT, 1);
  assert.equal((await repo.listItems())[0].photoAt, null);
  await repo.setPhoto(id, "data:image/jpeg;base64,AA", 5);
  await repo.setPhoto(id, "data:image/jpeg;base64,BB", 6);
  assert.equal((await repo.listItems())[0].photoAt, 6);
  assert.equal(await repo.getPhoto(id), "data:image/jpeg;base64,BB");
  await assert.rejects(repo.setPhoto(id, "https://sito.it/foto.jpg", 7));
  await repo.deleteItem(id);
  assert.equal(Number((raw.prepare("SELECT COUNT(*) AS n FROM cart_photos").get() as { n: number }).n), 0);
});

await test("DB: valori fuori elenco letti come predefiniti", async () => {
  const { raw, repo } = openDb();
  const id = await repo.createItem(DRAFT, 1);
  raw.prepare("UPDATE cart_items SET currency = 'XXX', priority = 'boh', quantity = 0, url = 'javascript:1' WHERE id = ?").run(id);
  const [i] = await repo.listItems();
  assert.deepEqual([i.currency, i.priority, i.quantity, i.url], ["EUR", "media", 1, ""]);
});

console.log(`Carrello: ${passed} prove superate`);
