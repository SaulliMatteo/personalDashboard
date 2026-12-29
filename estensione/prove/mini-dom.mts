/*
 * Un DOM minimo per provare i lettori senza browser: elementi, attributi, testo e i pochi selettori che i lettori usano
 * (tag, #id, .classe, [attr], [attr="v"], [attr*="v"], discendenti, virgole). Un selettore che non conosce è un errore,
 * così una prova non passa per sbaglio.
 */
import type { Nodo } from "../src/lettura/tipi";

const VUOTI = new Set(["meta", "img", "link", "input", "br", "hr", "source"]);
const ENTITA: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: "\u00a0", euro: "€", "#39": "'" };
const decodifica = (t: string) => t.replace(/&(#?\w+);/g, (m, e: string) => ENTITA[e] ?? m);

interface Passo {
  tag: string;
  test: ((el: Elemento) => boolean)[];
}

function passo(text: string): Passo {
  const m = /^([a-z][\w-]*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/i.exec(text);
  if (!m) throw new Error(`Selettore non previsto: ${text}`);
  const test = [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:(\*)?="([^"]*)")?\]/g)].map(([, id, cls, attr, star, value]) => (el: Elemento) => {
    if (id) return el.getAttribute("id") === id;
    if (cls) return (el.getAttribute("class") ?? "").split(/\s+/).includes(cls);
    const v = el.getAttribute(attr);
    return v !== null && (value === undefined || (star ? v.includes(value) : v === value));
  });
  return { tag: (m[1] ?? "").toLowerCase(), test };
}

/** Divide su un separatore, ma non dentro [ ]. */
const dividi = (text: string, sep: RegExp) => text.split(new RegExp(`${sep.source}(?![^\\[]*\\])`)).map((x) => x.trim()).filter(Boolean);

class Elemento implements Nodo {
  figli: (Elemento | string)[] = [];
  tag: string;
  padre: Elemento | null;
  private attributi: Record<string, string>;

  constructor(tag: string, padre: Elemento | null, attributi: Record<string, string>) {
    this.tag = tag;
    this.padre = padre;
    this.attributi = attributi;
  }
  get textContent(): string {
    return this.figli.map((f) => (typeof f === "string" ? f : f.textContent)).join("");
  }
  getAttribute(name: string): string | null {
    return this.attributi[name] ?? null;
  }
  private *discendenti(): Generator<Elemento> {
    for (const f of this.figli) {
      if (typeof f === "string") continue;
      yield f;
      yield* f.discendenti();
    }
  }
  querySelectorAll(selector: string): Elemento[] {
    const catene = dividi(selector, /,/).map((s) => dividi(s, /\s+/).map(passo));
    const va = (el: Elemento, p: Passo) => (!p.tag || el.tag === p.tag) && p.test.every((t) => t(el));
    const corrisponde = (el: Elemento, catena: Passo[]): boolean => {
      if (!va(el, catena[catena.length - 1])) return false;
      let k = catena.length - 2;
      for (let su = el.padre; su && k >= 0; su = su.padre) if (va(su, catena[k])) k--;
      return k < 0;
    };
    return [...this.discendenti()].filter((el) => catene.some((c) => corrisponde(el, c)));
  }
  querySelector(selector: string): Elemento | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

export function leggiHtml(html: string): Nodo {
  const radice = new Elemento("#document", null, {});
  let qui = radice;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [, chiude, apre, attr, slash, testo] = m;
    if (testo !== undefined) qui.figli.push(decodifica(testo));
    else if (chiude) {
      let el: Elemento | null = qui;
      while (el && el.tag !== chiude.toLowerCase()) el = el.padre;
      if (el?.padre) qui = el.padre;
    } else if (apre) {
      const tag = apre.toLowerCase();
      const el = new Elemento(tag, qui, Object.fromEntries([...attr.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, decodifica(v ?? "")])));
      qui.figli.push(el);
      if (tag === "script" || tag === "style") {
        const fine = html.indexOf(`</${tag}>`, re.lastIndex);
        el.figli.push(html.slice(re.lastIndex, fine));
        re.lastIndex = fine + tag.length + 3;
      } else if (!slash && !VUOTI.has(tag)) qui = el;
    }
  }
  return radice;
}
