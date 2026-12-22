/**
 * Barra degli strumenti delle note (desktop): cosa si vede. I comandi sono divisi in gruppi; ogni gruppo si accende o
 * si spegne tutto insieme e, aperto, comando per comando. L'impostazione `notesToolbarHidden` (per dispositivo,
 * core/settings/schema.ts) tiene gli id dei comandi NASCOSTI separati da virgole: "" = barra completa, e un comando
 * nuovo aggiunto in futuro compare da solo. I comandi nascosti restano raggiungibili con le scorciatoie e il menu "/".
 * Funzioni pure (scripts/notes/toolbar.test.mts).
 */

export interface ToolbarItem {
  id: string;
  label: string;
}

export interface ToolbarGroup {
  id: string;
  label: string;
  /** Nome scritto sopra il gruppo nella barra (corto: non deve allargare il gruppo). */
  short: string;
  items: readonly ToolbarItem[];
}

export const TOOLBAR_GROUPS: readonly ToolbarGroup[] = [
  {
    id: "modifica",
    label: "Modifica",
    short: "Modifica",
    items: [
      { id: "undo", label: "Annulla" },
      { id: "redo", label: "Ripeti" },
    ],
  },
  {
    id: "testo",
    label: "Testo",
    short: "Testo",
    items: [
      { id: "block", label: "Stile del paragrafo" },
      { id: "font", label: "Font" },
      { id: "size", label: "Dimensione del testo" },
    ],
  },
  {
    id: "formato",
    label: "Formato",
    short: "Formato",
    items: [
      { id: "bold", label: "Grassetto" },
      { id: "italic", label: "Corsivo" },
      { id: "underline", label: "Sottolineato" },
      { id: "strike", label: "Barrato" },
      { id: "color", label: "Colore del testo" },
      { id: "mark", label: "Evidenzia" },
      { id: "clear", label: "Cancella la formattazione" },
    ],
  },
  {
    id: "elenchi",
    label: "Elenchi e collegamenti",
    short: "Elenchi",
    items: [
      { id: "bullets", label: "Elenco puntato" },
      { id: "checklist", label: "Checklist" },
      { id: "link", label: "Link" },
      { id: "bookmark", label: "Inserisci un segno" },
    ],
  },
  {
    id: "inserisci",
    label: "Inserisci",
    short: "Inserisci",
    items: [
      { id: "table", label: "Tabella" },
      { id: "code", label: "Blocco di codice" },
      { id: "image", label: "Immagine" },
      { id: "file", label: "Allega file" },
      { id: "pdf", label: "PDF" },
      { id: "views", label: "Vista di una raccolta" },
    ],
  },
  {
    id: "pagina",
    label: "Pagina",
    short: "Pagina",
    items: [{ id: "pageColor", label: "Colore della pagina" }],
  },
  {
    id: "altro",
    label: "Altro",
    short: "Altro",
    items: [
      { id: "ink", label: "Scrittura a mano" },
      { id: "help", label: "Scorciatoie" },
    ],
  },
];

const ALL_IDS = new Set(TOOLBAR_GROUPS.flatMap((g) => g.items.map((i) => i.id)));
/** Lunghezza massima dell'impostazione (tutti gli id insieme ci stanno larghi). */
export const TOOLBAR_SETTING_MAX = 400;

/** Gli id nascosti letti dall'impostazione: solo quelli che esistono, senza doppioni. */
export function parseHidden(value: unknown): Set<string> {
  const out = new Set<string>();
  if (typeof value !== "string") return out;
  for (const part of value.split(",")) {
    const id = part.trim();
    if (ALL_IDS.has(id)) out.add(id);
  }
  return out;
}

/** L'impostazione dagli id nascosti, nell'ordine della barra (stabile: lo stesso insieme dà la stessa stringa). */
export function serializeHidden(hidden: ReadonlySet<string>): string {
  return TOOLBAR_GROUPS.flatMap((g) => g.items.map((i) => i.id))
    .filter((id) => hidden.has(id))
    .join(",");
}

/** Nasconde o mostra un comando. */
export function toggleItem(hidden: ReadonlySet<string>, id: string, visible: boolean): Set<string> {
  const next = new Set(hidden);
  if (visible) next.delete(id);
  else if (ALL_IDS.has(id)) next.add(id);
  return next;
}

/** Nasconde o mostra tutti i comandi di un gruppo. */
export function toggleGroup(hidden: ReadonlySet<string>, groupId: string, visible: boolean): Set<string> {
  const group = TOOLBAR_GROUPS.find((g) => g.id === groupId);
  const next = new Set(hidden);
  for (const item of group?.items ?? []) {
    if (visible) next.delete(item.id);
    else next.add(item.id);
  }
  return next;
}

export type GroupState = "tutto" | "parte" | "niente";

/** Quanto del gruppo si vede: tutto, una parte o niente. */
export function groupState(hidden: ReadonlySet<string>, groupId: string): GroupState {
  const items = TOOLBAR_GROUPS.find((g) => g.id === groupId)?.items ?? [];
  const shown = items.filter((i) => !hidden.has(i.id)).length;
  return shown === items.length ? "tutto" : shown === 0 ? "niente" : "parte";
}
