/*
 * Prove di In arrivo: pulizia dell'HTML delle email (core/mail/mailHtml.ts), con email ostili costruite a mano (il
 * parser vero è quello del browser; qui si prova cosa resta dopo).
 * Lancio (dalla cartella del repo):
 *   npx rolldown scripts/mail/mailHtml.test.mts --file node_modules/.tmp/mail-html.test.mjs --platform node
 *   node node_modules/.tmp/mail-html.test.mjs
 */
import assert from "node:assert/strict";
import { cleanMailDom, gmailWebUrl, hasContent, MAX_DEPTH, MAX_NODES, MAX_TEXT, safeHref, textToNodes, type DomLike, type MailNode } from "../../src/core/mail/mailHtml";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
}

type Child = DomLike | string;
const text = (value: string): DomLike => ({ nodeType: 3, nodeName: "#text", nodeValue: value, childNodes: [] });
function h(tag: string, attrs: Record<string, string> = {}, ...kids: Child[]): DomLike {
  return {
    nodeType: 1,
    nodeName: tag.toUpperCase(),
    nodeValue: null,
    childNodes: kids.map((k) => (typeof k === "string" ? text(k) : k)),
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
  };
}
const body = (...kids: Child[]) => h("body", {}, ...kids);
const comment: DomLike = { nodeType: 8, nodeName: "#comment", nodeValue: "<script>x</script>", childNodes: [] };

/** Tutto l'albero come testo con i tag, per confronti facili. */
function show(nodes: MailNode[]): string {
  return nodes
    .map((n) => {
      if (typeof n === "string") return n;
      if (n.tag === "img") return `[img:${n.alt}]`;
      const attrs = [n.href ? ` href=${n.href}` : "", n.colSpan ? ` colspan=${n.colSpan}` : "", n.rowSpan ? ` rowspan=${n.rowSpan}` : ""].join("");
      return `<${n.tag}${attrs}>${show(n.children)}</${n.tag}>`;
    })
    .join("");
}
const clean = (...kids: Child[]) => show(cleanMailDom(body(...kids)).nodes);

test("testo e formattazione restano", () => {
  assert.equal(clean(h("p", {}, "Ciao ", h("b", {}, "Matteo"))), "<p>Ciao <b>Matteo</b></p>");
  assert.equal(clean(h("h6", {}, "x"), h("center", {}, "y"), h("font", { color: "red" }, "z")), "<h4>x</h4><div>y</div><span>z</span>");
});

test("script, stili e contenuti attivi spariscono col loro contenuto", () => {
  const out = clean(
    h("script", {}, "alert(1)"),
    h("style", {}, "body{}"),
    h("iframe", { src: "https://x" }, "dentro"),
    h("svg", {}, h("script", {}, "x")),
    h("math", {}, "m"),
    h("form", {}, h("input", { value: "p" }), "testo del form"),
    h("noscript", {}, "<img src=x onerror=alert(1)>"),
    h("template", {}, "t"),
    comment,
    "fine"
  );
  assert.equal(out, "<div>testo del form</div>fine");
});

test("nessun attributo pericoloso passa", () => {
  const res = cleanMailDom(body(h("p", { onclick: "alert(1)", style: "color:red", class: "x", id: "y" }, "ok"), h("div", { onmouseover: "x" }, "z")));
  for (const n of res.nodes) {
    assert.ok(typeof n !== "string" && n.tag !== "img");
    assert.deepEqual(Object.keys(n).sort(), ["children", "tag"]);
  }
});

test("link: solo https, http e mailto", () => {
  assert.equal(clean(h("a", { href: "https://poste.it/traccia" }, "Traccia")), "<a href=https://poste.it/traccia>Traccia</a>");
  assert.equal(clean(h("a", { href: "mailto:a@b.it" }, "scrivi")), "<a href=mailto:a@b.it>scrivi</a>");
  for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "file:///C:/x", "#ancora", "/relativo", "tauri://x", "https://pay\u202epal.com"]) {
    assert.equal(clean(h("a", { href: bad }, "x")), "<span>x</span>", bad);
  }
  assert.equal(safeHref("https://" + "a".repeat(3000)), null);
  // un link dentro un link: quello interno diventa testo
  assert.equal(clean(h("a", { href: "https://a.it" }, h("a", { href: "https://b.it" }, "b"))), "<a href=https://a.it><span>b</span></a>");
});

test("immagini mai caricate: resta il testo alternativo, niente per pixel spia e immagini senza testo", () => {
  const res = cleanMailDom(
    body(
      h("img", { src: "https://track.example/p.gif", width: "1", height: "1" }),
      h("img", { src: "https://cdn.example/logo.png", alt: "Logo Amazon" }),
      h("img", { src: "cid:abc", alt: "" }),
      h("img", { src: "https://x/y.png", style: "width:1px;height:1px" })
    )
  );
  assert.equal(show(res.nodes), "[img:Logo Amazon]");
  assert.equal(res.blockedImages, 4);
  assert.equal(show(cleanMailDom(body(h("img", { src: "https://x", alt: "a\u202eb  c" }))).nodes), "[img:ab c]");
});

test("testo nascosto apposta si toglie, font-size:0 no", () => {
  assert.equal(clean(h("div", { style: "display: none; max-height:0" }, "anteprima"), "visibile"), "visibile");
  assert.equal(clean(h("span", { style: "visibility:hidden" }, "x"), h("div", { hidden: "" }, "y"), h("div", { style: "mso-hide:all" }, "z")), "");
  assert.equal(clean(h("div", { style: "opacity:0" }, "x"), h("div", { style: "max-height:0px; overflow:hidden" }, "y")), "");
  assert.equal(clean(h("div", { style: "font-size:0" }, h("span", { style: "font-size:14px" }, "colonna"))), "<div><span>colonna</span></div>");
  assert.equal(clean(h("div", { style: "opacity:0.5" }, "mezzo")), "<div>mezzo</div>");
});

test("tag sconosciuti lasciano solo il testo", () => {
  assert.equal(clean(h("o:p", {}, "uno"), h("custom-el", {}, h("b", {}, "due"))), "uno<b>due</b>");
});

test("tabelle in ordine, celle con colspan controllato", () => {
  const row = (...cells: Child[]) => h("tr", {}, ...cells);
  assert.equal(
    clean(h("table", {}, "\n ", row(h("td", { colspan: "2", style: "x" }, "a"), h("td", { colspan: "999" }, "b")), row(h("td", {}, "c"), h("td", {}, "d")))),
    "<table><tbody><tr><td colspan=2>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>"
  );
  assert.equal(
    clean(h("table", {}, h("thead", {}, row(h("th", {}, "T"))), h("tbody", {}, row("sciolto", h("td", {}, "c"))))),
    "<table><tbody><tr><th>T</th></tr></tbody><tbody><tr><td>sciolto</td><td>c</td></tr></tbody></table>"
  );
  // celle e righe fuori dalle tabelle
  assert.equal(clean(h("td", {}, "x"), h("tr", {}, "y")), "<div>x</div><div>y</div>");
});

test("tabelle per impaginare: blocchi uno sotto l'altro, niente colonne schiacciate", () => {
  // tabella dentro una cella (impaginazione tipica delle newsletter)
  assert.equal(
    clean(h("table", {}, h("tr", {}, h("td", {}, h("table", {}, h("tr", {}, h("td", {}, "dentro"))))))),
    "<div><div><div><div>dentro</div></div></div></div>"
  );
  // una colonna sola
  assert.equal(clean(h("table", {}, h("tr", {}, h("td", {}, "uno")), h("tr", {}, h("td", {}, "due")))), "<div><div>uno</div></div><div><div>due</div></div>");
  // tabella di dati dentro un'impaginazione: resta tabella
  const dati = h("table", {}, h("tr", {}, h("th", {}, "Prodotto"), h("th", {}, "Prezzo")), h("tr", {}, h("td", {}, "Libro"), h("td", {}, "12 €")));
  assert.equal(
    clean(h("table", {}, h("tr", {}, h("td", {}, dati)))),
    "<div><div><table><tbody><tr><th>Prodotto</th><th>Prezzo</th></tr><tr><td>Libro</td><td>12 €</td></tr></tbody></table></div></div>"
  );
});

test("ordine nel testo: spaziatori, a capo in fila e blocchi vuoti", () => {
  assert.equal(clean(h("p", {}, "Ciao\u200c\u00a0\u200c\u00a0\u034f  a tutti")), "<p>Ciao a tutti</p>");
  assert.equal(clean(h("div", {}, h("br"), "a", h("br"), h("br"), h("br"), h("br"), "b", h("br"))), "<div>a<br></br><br></br>b</div>");
  assert.equal(clean(h("div", {}, " "), h("p", {}, h("span", {}, "\u00a0"), h("br")), h("div", {}, "x")), "<div>x</div>");
  // righe vuote volute (Gmail, Outlook): una sola, mai all'inizio o in fondo
  assert.equal(
    clean(h("div", {}, "Ciao"), h("div", {}, h("br")), h("p", {}, "\u00a0"), h("div", {}, "a presto"), h("div", {}, h("br"))),
    "<div>Ciao</div><div><br></br></div><div>a presto</div>"
  );
  assert.equal(clean(h("pre", {}, "a    b")), "<pre>a    b</pre>");
  assert.equal(clean(h("p", {}, "a ", h("b", {}, "b"), " c")), "<p>a <b>b</b> c</p>");
});

test("tetti a profondità e numero di nodi", () => {
  let deep: DomLike = h("b", {}, "fondo");
  for (let i = 0; i < MAX_DEPTH * 3; i++) deep = h("div", {}, deep);
  const res = cleanMailDom(body(deep));
  let depth = 0;
  let node: MailNode | undefined = res.nodes[0];
  while (node && typeof node !== "string" && node.tag !== "img") {
    depth++;
    node = node.children[0];
  }
  assert.ok(depth <= MAX_DEPTH + 1, `profondità ${depth}`);
  assert.equal(node, "fondo");

  const many = Array.from({ length: MAX_NODES + 500 }, () => h("span", {}, "x"));
  const big = cleanMailDom(body(...many));
  assert.ok(big.nodes.length <= MAX_NODES);
  assert.ok(big.truncated);
  assert.ok(!cleanMailDom(body(h("p", {}, "corta"))).truncated);
});

test("testo semplice con link cliccabili", () => {
  assert.equal(show(textToNodes("Vai su https://unipg.it/appelli. Grazie").nodes), "Vai su <a href=https://unipg.it/appelli>https://unipg.it/appelli</a>. Grazie");
  assert.equal(show(textToNodes("(vedi https://a.it/x)").nodes), "(vedi <a href=https://a.it/x>https://a.it/x</a>)");
  assert.equal(show(textToNodes("niente javascript:alert(1) qui").nodes), "niente javascript:alert(1) qui");
});

test("link a Gmail", () => {
  assert.equal(gmailWebUrl("io@gmail.com", "18c2f"), "https://mail.google.com/mail/u/?authuser=io%40gmail.com#all/18c2f");
  assert.equal(gmailWebUrl("io@gmail.com", "nope<x>"), "https://mail.google.com/mail/u/?authuser=io%40gmail.com#inbox");
  assert.equal(gmailWebUrl("io@gmail.com", null), "https://mail.google.com/mail/u/?authuser=io%40gmail.com#inbox");
});

test("email solo testo costruita per piantare la pagina", () => {
  const started = Date.now();
  const res = textToNodes("https://" + ")".repeat(200_000) + "x " + "https://a.it/" + ".".repeat(200_000));
  assert.ok(Date.now() - started < 2000, "troppo lenta");
  assert.ok(res.nodes.length < 10);
  const long = textToNodes("a".repeat(MAX_TEXT + 10));
  assert.ok(long.truncated);
  assert.equal((long.nodes[0] as string).length, MAX_TEXT);
});

test("caratteri di direzione tolti dal testo", () => {
  assert.equal(show(textToNodes("vai su \u202emoc.lapyap\u202c").nodes), "vai su moc.lapyap");
  assert.equal(clean(h("p", {}, "a\u2066b\u200fc")), "<p>abc</p>");
  // le emoji composte (ZWJ) restano
  assert.equal(clean(h("p", {}, "\u{1F469}\u200d\u{1F4BB}")), "<p>\u{1F469}\u200d\u{1F4BB}</p>");
});

test("immagine con larghezza vuota non è un pixel spia", () => {
  assert.equal(show(cleanMailDom(body(h("img", { src: "https://x/a.png", width: "", alt: "Logo" }))).nodes), "[img:Logo]");
});

test("email HTML che resta vuota", () => {
  assert.ok(!hasContent(cleanMailDom(body(h("div", { style: "display:none" }, "tutto nascosto"), h("p", {}, "  "))).nodes));
  assert.ok(hasContent(cleanMailDom(body(h("img", { src: "https://x", alt: "Logo" }))).nodes));
  assert.ok(!hasContent(cleanMailDom(body(h("img", { src: "https://x", alt: "" }))).nodes));
  assert.ok(hasContent(cleanMailDom(body(h("table", {}, h("tr", {}, h("td", {}, "x"))))).nodes));
});

console.log(`In arrivo, HTML delle email: ${passed} prove passate`);
