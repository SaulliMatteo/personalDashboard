/*
 * Prove dell'estensione: lettori (su pagine di esempio ridotte, in prove/pagine/), link puliti, prova di identità
 * dell'app e manifest. Lancio (dalla cartella del repo):
 *   npx rolldown estensione/prove/lettura.test.mts --file node_modules/.tmp/estensione.test.mjs --platform node
 *   node node_modules/.tmp/estensione.test.mjs
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cleanLink } from "../../src/widgets/cart/lib/bridge";
import { concordi, prezzoMacchina } from "../src/lettura/comune";
import { leggiProdotto } from "../src/lettura/leggi";
import { PORTE, provaAttesa } from "../src/ponte/ponte";
import { leggiHtml } from "./mini-dom.mts";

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

const leggi = (file: string, url: string) => leggiProdotto(leggiHtml(readFileSync(`estensione/prove/pagine/${file}.html`, "utf8")), url);
const pagina = (json: unknown, url = "https://x.it/p") => leggiProdotto(leggiHtml(`<html><head><script type="application/ld+json">${JSON.stringify(json)}</script></head></html>`), url);
const euro = (cents: number) => ({ cents, currency: "EUR" });

await test("Amazon: il prezzo da pagare, non barrato, rate, abbonamento, coupon o simili", () => {
  assert.deepEqual(leggi("amazon", "https://www.amazon.it/Cuffie/dp/B0PROVA001/ref=sr_1_3?keywords=x&tag=aff-21"), {
    name: "Cuffie di prova con cancellazione del rumore, Nere",
    price: euro(118950),
    image: "https://m.media-amazon.com/images/I/prova._AC_SL1500_.jpg",
    // la variante scelta nella pagina, non quella dell'indirizzo
    url: "https://www.amazon.it/dp/B0PROVA002",
  });
});

await test("Amazon: intervallo di varianti e prodotto esaurito, prezzo vuoto", () => {
  const varianti = leggi("amazon-varianti", "https://www.amazon.it/dp/B0PROVA003");
  assert.deepEqual([varianti.name, varianti.price, varianti.url], ["Maglietta di prova", null, "https://www.amazon.it/dp/B0PROVA003"]);
  assert.equal(leggi("amazon-esaurito", "https://www.amazon.it/dp/8800000001").price, null);
});

await test("AliExpress: prezzo attuale, foto senza schema, link corto", () => {
  assert.deepEqual(leggi("aliexpress", "https://it.aliexpress.com/item/100500123.html?spm=a2g0o.x&algo_pvid=1"), {
    name: "Hub USB di prova 7 in 1",
    price: euro(1745),
    image: "https://ae01.alicdn.com/kf/prova.jpg",
    url: "https://it.aliexpress.com/item/100500123.html",
  });
});

await test("AliExpress: intervallo e prezzo per nuovi utenti, vuoto", () => {
  for (const f of ["aliexpress-intervallo", "aliexpress-nuovi"]) assert.equal(leggi(f, "https://it.aliexpress.com/item/1.html").price, null, f);
});

await test("AliExpress non ancora caricato: nome senza il sito, prezzo vuoto", () => {
  const p = pagina({ "@type": "Product", name: "Hub di prova - AliExpress 7", offers: [] }, "https://it.aliexpress.com/item/1.html");
  assert.deepEqual([p.name, p.price], ["Hub di prova", null]);
});

await test("altri negozi: JSON-LD, microdati, meta tag", () => {
  assert.deepEqual(leggi("negozio-jsonld", "https://www.negozio.it/zaino?utm_source=x&colore=blu#recensioni"), {
    name: "Zaino di prova da 25 litri",
    price: euro(3999),
    image: "https://www.negozio.it/img/zaino.jpg",
    url: "https://www.negozio.it/zaino?colore=blu",
  });
  const lampada = leggi("negozio-microdati", "https://negozio.it/luci/lampada");
  assert.deepEqual([lampada.name, lampada.price, lampada.image], ["Lampada di prova", euro(3499), "https://negozio.it/luci/lampada.png"]);
  const tazza = leggi("negozio-meta", "https://negozio.it/tazza");
  assert.deepEqual([tazza.name, tazza.price, tazza.image], ["Tazza termica & tappo", euro(1850), ""]);
});

await test("un elenco di prodotti non ha un prezzo; la pagina di uno di loro sì", () => {
  assert.equal(leggi("negozio-elenco", "https://www.negozio.it/offerte").price, null);
  const b = leggi("negozio-elenco", "https://negozio.it/b?utm_medium=x");
  assert.deepEqual([b.name, b.price], ["B", euro(2000)]);
});

await test("JSON-LD: offerte multiple solo se concordi", () => {
  const p = (offers: unknown) => pagina({ "@type": ["Product"], name: "P", offers }).price;
  const o = (price: unknown, extra = {}) => ({ "@type": "Offer", price, priceCurrency: "EUR", ...extra });
  assert.deepEqual(p([o("10.00"), o(10)]), euro(1000));
  assert.equal(p([o(10), o(12)]), null);
  assert.deepEqual(p({ "@type": "AggregateOffer", lowPrice: 5, highPrice: "5.00", priceCurrency: "EUR" }), euro(500));
  assert.equal(p({ "@type": "AggregateOffer", lowPrice: 5, highPrice: 9, priceCurrency: "EUR" }), null);
  assert.equal(p({ "@type": "AggregateOffer", lowPrice: 5, priceCurrency: "EUR" }), null);
  assert.equal(p(o(10, { priceCurrency: "PLN" })), null);
  assert.equal(p(o(0)), null);
  assert.equal(pagina({ "@type": "ProductGroup", name: "G", hasVariant: [{ "@type": "Product", offers: o(10) }, { "@type": "Product", offers: o(20) }] }).price, null);
});

await test("prezzi per macchine", () => {
  assert.deepEqual(prezzoMacchina("189", "EUR"), euro(18900));
  assert.deepEqual(prezzoMacchina(19.9, "eur"), euro(1990));
  assert.deepEqual(prezzoMacchina("1.299,00", "EUR"), euro(129900));
  assert.equal(prezzoMacchina("1.299", "EUR"), "incerto");
  assert.equal(prezzoMacchina("10", ""), "incerto");
  assert.equal(prezzoMacchina("", "EUR"), null);
  assert.equal(concordi([null, "incerto", euro(1) as never]), "incerto");
  assert.equal(concordi([]), null);
});

await test("pagine strane non rompono niente", () => {
  assert.deepEqual(leggiProdotto(leggiHtml(""), "https://x.it/"), { name: "", price: null, image: "", url: "https://x.it/" });
  assert.equal(pagina([null, 3, { "@type": "Product", name: { a: 1 }, image: 7, offers: "x" }]).price, null);
  let deep: unknown = { "@type": "Product", name: "in fondo" };
  for (let i = 0; i < 50; i++) deep = { "@graph": [deep] };
  assert.equal(pagina(deep).name, "");
});

await test("link: via tracciamento e affiliazioni, resta la variante", () => {
  const cases: [string, string][] = [
    ["https://www.amazon.it/gp/product/B0ABCDEFGH?psc=1&linkCode=ll1&tag=x-21", "https://www.amazon.it/dp/B0ABCDEFGH"],
    ["https://it.aliexpress.com/item/9.html?sku_id=12&aff_fcid=1", "https://it.aliexpress.com/item/9.html?sku_id=12"],
    ["https://shop.it/p?variant=3&gclid=1&fbclid=2&awc=3#foto", "https://shop.it/p?variant=3"],
    ["https://shop.it/#/prodotto/5", "https://shop.it/#/prodotto/5"],
  ];
  for (const [a, b] of cases) assert.equal(cleanLink(a), b);
});

await test("prova di identità: la stessa del Rust (auth.rs)", async () => {
  // HMAC-SHA256(SHA256("t"), "hello|aa|47615") calcolato a parte
  const { createHmac } = await import("node:crypto");
  const atteso = createHmac("sha256", createHash("sha256").update("t").digest()).update("hello|aa|47615").digest("hex");
  assert.equal(await provaAttesa("t", "aa", 47615), atteso);
  assert.notEqual(await provaAttesa("t", "aa", 41873), atteso);
});

await test("manifest: permessi minimi, porte uguali a quelle dell'app, id stabile", () => {
  const m = JSON.parse(readFileSync("estensione/manifest.json", "utf8"));
  assert.deepEqual(m.permissions, ["activeTab", "scripting", "storage"]);
  assert.deepEqual(m.host_permissions, PORTE.map((p) => `http://127.0.0.1:${p}/*`));
  const rust = /const PORTS: \[u16; 5\] = \[([\d, ]+)\]/.exec(readFileSync("src-tauri/src/cart_bridge/mod.rs", "utf8"));
  assert.deepEqual(rust?.[1].split(",").map(Number), [...PORTE]);
  const id = [...createHash("sha256").update(Buffer.from(m.key, "base64")).digest().subarray(0, 16)].map((b) => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join("");
  assert.equal(id, "mdinoannnnoikjdfpnngdicmekfbdcbk");
  assert.ok(!m.content_scripts && !m.optional_permissions && !m.externally_connectable && !m.web_accessible_resources);
});

console.log(`Estensione del Carrello: ${passed} prove superate`);
