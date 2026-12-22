/**
 * Il corpo delle email di In arrivo, ripulito. L'HTML di un'email è scritto da chiunque: NON passa da `sanitizeHtml`
 * delle note (che non si allarga) e non torna mai HTML. Diventa un albero di nodi con pochi tag ammessi, che
 * `features/mail/MailContent.tsx` disegna con React (niente innerHTML):
 * - restano solo i tag di testo, elenchi, tabelle e link; gli altri si tolgono col loro contenuto (script, style,
 *   svg, iframe, form…) o lasciano solo il testo (tag sconosciuti);
 * - nessun attributo, tranne `href` dei link (solo https, http e mailto) e colspan/rowspan delle celle: via stili,
 *   classi, colori, eventi; l'email prende i colori del tema;
 * - le immagini non si caricano mai (spesso servono a sapere se hai aperto l'email): resta il testo alternativo,
 *   se c'è; il conto va in `blockedImages`;
 * - impaginazione da leggere: le tabelle usate per impaginare (quasi tutte nelle email) diventano blocchi uno sotto
 *   l'altro, restano tabelle solo quelle di dati; via blocchi vuoti, spaziatori e righe vuote in fila (`tidy`);
 * - il testo nascosto apposta (anteprime invisibili, `display:none`) si toglie;
 * - tetti a nodi e profondità, contro le email costruite per far piantare la pagina.
 * Il lavoro vero lo fa `cleanMailDom`, puro su un'interfaccia minima di DOM: prove in `scripts/mail/mailHtml.test.mts`.
 */

export type MailTag =
  | "p" | "br" | "div" | "span" | "b" | "strong" | "i" | "em" | "u" | "s" | "a" | "ul" | "ol" | "li"
  | "h1" | "h2" | "h3" | "h4" | "blockquote" | "pre" | "code" | "hr" | "table" | "tbody" | "tr" | "td" | "th"
  | "sub" | "sup" | "small";

export interface MailElement {
  tag: MailTag;
  /** Solo sui link, già controllato. */
  href?: string;
  colSpan?: number;
  rowSpan?: number;
  children: MailNode[];
}

/** Un'immagine non caricata: al suo posto un riquadro col testo alternativo. */
export interface MailImage {
  tag: "img";
  alt: string;
}

export type MailNode = string | MailElement | MailImage;

export interface CleanMail {
  nodes: MailNode[];
  /** Immagini da internet (o allegate) non caricate. */
  blockedImages: number;
  /** L'email era troppo grande (nodi o testo oltre il tetto): una parte non si vede. */
  truncated: boolean;
}

/** Quanto serve di un nodo del DOM (così si prova anche senza browser). */
export interface DomLike {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null;
  childNodes: ArrayLike<DomLike>;
  getAttribute?(name: string): string | null;
}

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

export const MAX_NODES = 20_000;
export const MAX_DEPTH = 48;
const MAX_HREF = 2048;
const MAX_SPAN = 20;

/** Si tolgono con tutto quello che hanno dentro. */
const DROP = new Set([
  "script", "style", "head", "title", "meta", "link", "base", "template", "noscript", "iframe", "frame", "frameset",
  "object", "embed", "applet", "svg", "math", "input", "select", "textarea", "option", "optgroup", "datalist",
  "video", "audio", "source", "track", "canvas", "map", "area", "portal", "picture", "dialog", "slot", "xml",
  "noembed", "noframes", "xmp", "plaintext", "param", "colgroup", "col",
]);

/** Restano così come sono. */
const KEEP = new Set<MailTag>([
  "p", "br", "div", "span", "b", "strong", "i", "em", "u", "s", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4",
  "blockquote", "pre", "code", "hr", "table", "tbody", "tr", "td", "th", "sub", "sup", "small",
]);

/** Diventano un altro tag ammesso. */
const MAP: Record<string, MailTag> = {
  h5: "h4", h6: "h4", strike: "s", del: "s", ins: "u", tt: "code", kbd: "code", samp: "code", var: "i", cite: "i",
  mark: "b", thead: "tbody", tfoot: "tbody", center: "div", section: "div", article: "div", header: "div",
  footer: "div", main: "div", nav: "div", aside: "div", figure: "div", figcaption: "div", address: "div",
  caption: "div", dl: "div", dt: "div", dd: "div", details: "div", summary: "div", fieldset: "div", legend: "div",
  form: "div", font: "span", label: "span", abbr: "span", big: "span", q: "span", time: "span", button: "span",
};

/** Tag che dentro le tabelle hanno un posto preciso (React avvisa se mancano). */
const BLOCKS_IN_TABLE = new Set<MailTag>(["tbody", "tr", "td", "th"]);

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
/** Caratteri invisibili o di direzione del testo nei link (inganni del tipo "paypal.com" scritto al contrario). */
// eslint-disable-next-line no-control-regex
const BAD_HREF_CHARS = /[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

export function safeHref(raw: string | null | undefined): string | null {
  const href = (raw ?? "").trim();
  if (!href || href.length > MAX_HREF || !SAFE_HREF.test(href) || BAD_HREF_CHARS.test(href)) return null;
  return href;
}

/**
 * Testo nascosto apposta dal mittente: anteprime invisibili, parti solo per Outlook o solo per il telefono. Non
 * `font-size:0`, che molte email usano per togliere gli spazi fra colonne (dentro il testo torna grande).
 */
const HIDDEN_STYLE = /(^|;)(display:none|visibility:hidden|mso-hide:all|opacity:0(\.0+)?(!important)?(;|$)|max-height:0(px)?(!important)?(;|$))/;

function isHidden(el: DomLike): boolean {
  const hidden = el.getAttribute?.("hidden");
  if (hidden !== null && hidden !== undefined) return true;
  const style = (el.getAttribute?.("style") ?? "").toLowerCase().replace(/\s+/g, "");
  return HIDDEN_STYLE.test(style);
}

function spanValue(raw: string | null | undefined): number | undefined {
  const n = Number(raw);
  return Number.isInteger(n) && n > 1 && n <= MAX_SPAN ? n : undefined;
}

/** Un'immagine minuscola: pixel spia, niente riquadro. */
function isTiny(el: DomLike): boolean {
  const num = (raw: string | null | undefined) => (raw && raw.trim() !== "" ? Number(raw) : NaN);
  const w = num(el.getAttribute?.("width"));
  const h = num(el.getAttribute?.("height"));
  const style = (el.getAttribute?.("style") ?? "").toLowerCase().replace(/\s+/g, "");
  return (w >= 0 && w <= 3) || (h >= 0 && h <= 3) || /(^|;)(width|height):[0-3]px/.test(style);
}

function cleanAlt(raw: string | null | undefined): string {
  const alt = (raw ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  return alt.length > 60 ? `${alt.slice(0, 59)}…` : alt;
}

/**
 * Ripulisce i figli di `root` (di solito il `<body>` di un documento fatto da `DOMParser`, che non esegue nulla e
 * non carica immagini).
 */
export function cleanMailDom(root: DomLike): CleanMail {
  let count = 0;
  let blockedImages = 0;
  let truncated = false;

  function children(node: DomLike, depth: number, inLink: boolean): MailNode[] {
    const out: MailNode[] = [];
    const list = node.childNodes;
    for (let i = 0; i < list.length; i++) {
      if (count >= MAX_NODES) {
        truncated = true;
        break;
      }
      const child = list[i];
      if (child.nodeType === TEXT_NODE) {
        const text = stripBidi(child.nodeValue ?? "");
        if (text === "") continue;
        count++;
        const last = out[out.length - 1];
        if (typeof last === "string") out[out.length - 1] = last + text;
        else out.push(text);
        continue;
      }
      if (child.nodeType !== ELEMENT_NODE) continue;
      const name = child.nodeName.toLowerCase();
      if (DROP.has(name) || isHidden(child)) continue;
      count++;
      if (name === "img") {
        const src = (child.getAttribute?.("src") ?? "").trim();
        if (src) blockedImages++;
        const alt = cleanAlt(child.getAttribute?.("alt"));
        // senza testo alternativo non c'è niente da mostrare (loghi, decorazioni)
        if (alt && !isTiny(child)) out.push({ tag: "img", alt });
        continue;
      }
      // troppo in profondità: resta solo il testo
      if (depth >= MAX_DEPTH) {
        for (const n of children(child, depth, inLink)) out.push(typeof n === "string" ? n : textOf(n));
        continue;
      }
      const mapped: MailTag | undefined = KEEP.has(name as MailTag) ? (name as MailTag) : MAP[name];
      // un link dentro un link non si può: quello interno resta testo
      const tag: MailTag | undefined = mapped === "a" && inLink ? "span" : mapped;
      const inner = children(child, depth + 1, inLink || tag === "a");
      if (!tag) {
        // tag sconosciuto (anche quelli con lo spazio dei nomi, tipo <o:p>): solo il contenuto
        out.push(...inner);
        continue;
      }
      const el: MailElement = { tag, children: inner };
      if (tag === "a") {
        const href = safeHref(child.getAttribute?.("href"));
        if (href) el.href = href;
        else el.tag = "span";
      }
      if (tag === "td" || tag === "th") {
        const col = spanValue(child.getAttribute?.("colspan"));
        const row = spanValue(child.getAttribute?.("rowspan"));
        if (col) el.colSpan = col;
        if (row) el.rowSpan = row;
      }
      if (tag === "br" || tag === "hr") el.children = [];
      out.push(el);
    }
    return out;
  }

  const nodes = trimEdges(tidy(linearize(fixTables(children(root, 0, false))), false));
  return { nodes, blockedImages, truncated };
}

/** Il testo di un nodo (per i pezzi troppo profondi e le celle fuori posto). */
function textOf(node: MailNode): string {
  if (typeof node === "string") return node;
  if (node.tag === "img") return node.alt ? `[${node.alt}]` : "";
  return node.children.map(textOf).join("");
}

/**
 * Tabelle in ordine: table > tbody > tr > td/th, come le vuole React. Le righe sciolte finiscono in un tbody, le celle
 * sciolte in una riga, gli spazi fra le righe si tolgono e il resto fuori posto diventa una cella. Fuori dalle
 * tabelle, tbody/tr/td diventano div.
 */
function fixTables(nodes: MailNode[]): MailNode[] {
  const out: MailNode[] = [];
  for (const node of nodes) {
    if (typeof node === "string" || node.tag === "img") out.push(node);
    else if (node.tag === "table") out.push({ ...node, children: tableBody(node.children) });
    else if (BLOCKS_IN_TABLE.has(node.tag)) out.push({ tag: "div", children: fixTables(node.children) });
    else out.push({ ...node, children: fixTables(node.children) });
  }
  return out;
}

function tableBody(children: MailNode[]): MailElement[] {
  const bodies: MailElement[] = [];
  let loose: MailElement | null = null;
  const looseBody = () => {
    if (!loose) {
      loose = { tag: "tbody", children: [] };
      bodies.push(loose);
    }
    return loose;
  };
  for (const node of children) {
    if (typeof node !== "string" && node.tag === "tbody") {
      loose = null;
      bodies.push({ tag: "tbody", children: tableRows(node.children) });
    } else if (typeof node !== "string" && node.tag === "tr") {
      looseBody().children.push(...tableRows([node]));
    } else if (typeof node === "string" && node.trim() === "") {
      continue;
    } else {
      looseBody().children.push(...tableRows([node]));
    }
  }
  return bodies;
}

function tableRows(children: MailNode[]): MailElement[] {
  const rows: MailElement[] = [];
  let loose: MailElement | null = null;
  for (const node of children) {
    if (typeof node !== "string" && node.tag === "tr") {
      loose = null;
      rows.push({ tag: "tr", children: tableCells(node.children) });
      continue;
    }
    if (typeof node === "string" && node.trim() === "") continue;
    if (!loose) {
      loose = { tag: "tr", children: [] };
      rows.push(loose);
    }
    loose.children.push(...tableCells([node]));
  }
  return rows;
}

function tableCells(children: MailNode[]): MailElement[] {
  const cells: MailElement[] = [];
  for (const node of children) {
    if (typeof node !== "string" && (node.tag === "td" || node.tag === "th")) {
      cells.push({ ...node, children: fixTables(node.children) });
    } else if (typeof node !== "string" || node.trim() !== "") {
      // contenuto fuori dalle celle: una cella sua
      const content = typeof node !== "string" && node.tag !== "img" && BLOCKS_IN_TABLE.has(node.tag) ? [textOf(node)] : fixTables([node]);
      cells.push({ tag: "td", children: content });
    }
  }
  return cells;
}

const BLOCK_TAGS = new Set<string>(["table", "div", "p", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "pre", "hr"]);

function containsTable(nodes: readonly MailNode[]): boolean {
  return nodes.some((n) => typeof n !== "string" && n.tag !== "img" && (n.tag === "table" || containsTable(n.children)));
}

function elementsOf(nodes: readonly MailNode[], tag: MailTag): MailElement[] {
  return nodes.filter((n): n is MailElement => typeof n !== "string" && n.tag === tag);
}

/**
 * Una tabella di dati (orari, riepilogo di un ordine) resta tabella: niente tabelle dentro e intestazioni, o almeno
 * metà delle righe con due celle o più. Le altre servono solo a impaginare: le colonne strette schiacciano il testo
 * fino a una lettera per riga.
 */
function isDataTable(table: MailElement, nested: boolean): boolean {
  if (nested) return false;
  const rows = elementsOf(table.children, "tbody").flatMap((b) => elementsOf(b.children, "tr"));
  if (rows.length === 0) return false;
  let multi = 0;
  for (const row of rows) {
    const cells = row.children.filter((c) => typeof c !== "string" && (c.tag === "td" || c.tag === "th"));
    if (cells.some((c) => typeof c !== "string" && c.tag === "th")) return true;
    if (cells.length >= 2) multi++;
  }
  return rows.length >= 2 && multi * 2 >= rows.length;
}

/** Tabelle di impaginazione → blocchi uno sotto l'altro (righe e celle diventano div). */
function linearize(nodes: MailNode[]): MailNode[] {
  const out: MailNode[] = [];
  for (const node of nodes) {
    if (typeof node === "string" || node.tag === "img") {
      out.push(node);
      continue;
    }
    const nested = node.tag === "table" && containsTable(node.children);
    const el: MailElement = { ...node, children: linearize(node.children) };
    if (el.tag !== "table" || isDataTable(el, nested)) {
      out.push(el);
      continue;
    }
    for (const body of elementsOf(el.children, "tbody")) {
      for (const row of elementsOf(body.children, "tr")) {
        const cells: MailNode[] = row.children.map((c) =>
          typeof c !== "string" && c.tag !== "img" && (c.tag === "td" || c.tag === "th") ? { tag: "div", children: c.children } : c
        );
        out.push({ tag: "div", children: cells });
      }
    }
  }
  return out;
}

/** Spaziatori invisibili usati per riempire le anteprime e i bordi (non U+200D, che unisce le emoji). */
const FILLER = /[\u200b\u200c\u2060\ufeff\u00ad]|\u034f/g;
const SPACES = /[\s\u00a0]{2,}/g;

function isBlank(node: MailNode): boolean {
  if (typeof node === "string") return node.trim() === "";
  if (node.tag === "img") return false;
  if (node.tag === "br") return true;
  if (node.tag === "hr" || node.tag === "td" || node.tag === "th" || node.tag === "tr" || node.tag === "tbody") return false;
  return node.children.every(isBlank);
}

/**
 * Ordine nel testo: via spaziatori invisibili, spazi ripetuti, blocchi vuoti, più di due a capo in fila e gli a capo
 * all'inizio e in fondo a un blocco. Dentro `pre` il testo resta com'è.
 */
function tidy(nodes: MailNode[], inPre: boolean): MailNode[] {
  const out: MailNode[] = [];
  let breaks = 0;
  for (const node of nodes) {
    if (typeof node === "string") {
      const text = inPre ? node : node.replace(FILLER, "").replace(SPACES, " ");
      if (text === "") continue;
      if (text.trim() !== "") breaks = 0;
      const last = out[out.length - 1];
      if (typeof last === "string") out[out.length - 1] = last + text;
      else out.push(text);
      continue;
    }
    if (node.tag === "img") {
      breaks = 0;
      out.push(node);
      continue;
    }
    if (node.tag === "br") {
      if (++breaks <= 2) out.push(node);
      continue;
    }
    const inner = node.children.length ? tidy(node.children, inPre || node.tag === "pre") : [];
    const el: MailElement = { ...node, children: BLOCK_TAGS.has(node.tag) || node.tag === "td" || node.tag === "th" ? trimEdges(inner) : inner };
    if (isBlank(el)) {
      // una riga vuota voluta (Gmail scrive <div><br></div>, Outlook <p>&nbsp;</p>): ne resta una, mai due in fila
      if ((el.tag === "div" || el.tag === "p") && inner.length > 0 && out.length > 0 && !isSpacer(out[out.length - 1])) {
        out.push({ tag: "div", children: [{ tag: "br", children: [] }] });
      }
      continue;
    }
    if (BLOCK_TAGS.has(el.tag)) {
      // un blocco va già a capo da solo: gli a capo prima di lui sono di troppo
      while (out.length && (isBr(out[out.length - 1]) || (typeof out[out.length - 1] === "string" && (out[out.length - 1] as string).trim() === ""))) out.pop();
    }
    breaks = 0;
    out.push(el);
  }
  return out;
}

function isBr(node: MailNode | undefined): boolean {
  return node !== undefined && typeof node !== "string" && node.tag === "br";
}

/** La riga vuota lasciata da `tidy`. */
function isSpacer(node: MailNode | undefined): boolean {
  return node !== undefined && typeof node !== "string" && node.tag === "div" && node.children.length === 1 && isBr(node.children[0]);
}

const isEdge = (node: MailNode | undefined) => isBr(node) || isSpacer(node) || (typeof node === "string" && node.trim() === "");

/** A capo e spazi all'inizio e in fondo a un blocco non servono. */
function trimEdges(nodes: MailNode[]): MailNode[] {
  let start = 0;
  let end = nodes.length;
  while (start < end && isEdge(nodes[start])) start++;
  while (end > start && isEdge(nodes[end - 1])) end--;
  return nodes.slice(start, end);
}

/** Ripulisce l'HTML di un'email (nel browser: `DOMParser` non esegue script né carica immagini). */
export function cleanMailHtml(html: string): CleanMail {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return cleanMailDom(doc.body as unknown as DomLike);
}

const URL_IN_TEXT = /\b(https?:\/\/[^\s<>"'`]+)/gi;
/** Caratteri di direzione del testo: girano le parole ("moc.lapyap" che si legge "paypal.com"). */
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** Testo di un'email solo testo oltre il quale non si mostra (come i nodi dell'HTML). */
export const MAX_TEXT = 300_000;
const TRAIL = new Set([")", ".", ",", ";", ":", "!", "?", "]"]);

/** Toglie i caratteri di direzione dal testo dell'email (oggetto e mittente li toglie già il Rust). */
export function stripBidi(text: string): string {
  return text.replace(BIDI, "");
}

/** Un'email solo testo: paragrafi così come sono, con i link cliccabili. */
export function textToNodes(raw: string): CleanMail {
  const truncated = raw.length > MAX_TEXT;
  const text = stripBidi(truncated ? raw.slice(0, MAX_TEXT) : raw);
  const nodes: MailNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    let url = match[1];
    // la punteggiatura in fondo non fa parte del link (a mano: un'espressione regolare qui può piantare la pagina)
    let end = url.length;
    while (end > 0 && TRAIL.has(url[end - 1])) end--;
    url = url.slice(0, end);
    const start = match.index ?? 0;
    const href = safeHref(url);
    if (!href) continue;
    if (nodes.length >= MAX_NODES) break;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push({ tag: "a", href, children: [url] });
    last = start + url.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return { nodes, blockedImages: 0, truncated };
}

/** C'è qualcosa da leggere? (un'email HTML tutta nascosta o tolta resta vuota: meglio la parte di testo) */
export function hasContent(nodes: readonly MailNode[]): boolean {
  return nodes.some((n) => (typeof n === "string" ? n.trim() !== "" : n.tag === "img" || hasContent(n.children)));
}

/** Link per aprire l'email vera in Gmail (`webId` = X-GM-MSGID in esadecimale). */
export function gmailWebUrl(address: string, webId: string | null): string {
  if (webId && /^[0-9a-f]{1,16}$/.test(webId)) {
    return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(address)}#all/${webId}`;
  }
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(address)}#inbox`;
}
