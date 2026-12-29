import type { CartField, CartItem, FieldType, FieldValues } from "./types";

/* Campi personalizzati dei carrelli: lettura dal DB, testi delle righe, modelli. Puro. */

export const FIELD_TYPES: readonly { id: FieldType; label: string }[] = [
  { id: "testo", label: "Testo" },
  { id: "data", label: "Data" },
  { id: "numero", label: "Numero" },
  { id: "scelta", label: "Scelta" },
  { id: "sino", label: "Sì o no" },
];

const isType = (t: unknown): t is FieldType => FIELD_TYPES.some((x) => x.id === t);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Campi dal JSON salvato; ciò che non torna si salta, un tipo sconosciuto diventa testo. */
export function parseFields(json: string): CartField[] {
  const raw = parseJson(json);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((f: unknown) => {
    if (typeof f !== "object" || f === null) return [];
    const { id, name, type, options } = f as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof name !== "string") return [];
    const field: CartField = { id, name, type: isType(type) ? type : "testo" };
    if (field.type === "scelta") field.options = Array.isArray(options) ? options.filter((o): o is string => typeof o === "string") : [];
    return [field];
  });
}

export function parseValues(json: string): FieldValues {
  const raw = parseJson(json);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/** "Nero, Bianco" → ["Nero", "Bianco"], senza vuoti né doppioni. */
export function optionsFromText(text: string): string[] {
  return [...new Set(text.split(",").map((o) => o.trim()).filter(Boolean))];
}

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** "2027-01-14" → "14 gen"; un testo che non è una data resta com'è. */
export function shortDay(day: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day);
  const month = m ? MONTHS[Number(m[1]) - 1] : undefined;
  return m && month ? `${Number(m[2])} ${month}` : day;
}

/** Istante → "3 dic", con l'anno se non è quello di `now`. */
export function shortDate(ms: number, now: number): string {
  const d = new Date(ms);
  const text = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date(now).getFullYear() ? text : `${text} ${d.getFullYear()}`;
}

/** Il valore da leggere ("" se non c'è). */
export function valueText(field: CartField, value: string | undefined): string {
  const v = value?.trim() ?? "";
  if (field.type === "data") return shortDay(v);
  if (field.type === "sino") return v === "si" ? "Sì" : v === "no" ? "No" : "";
  return v;
}

/** Riga sotto il nome: "Per chi: Papà, entro quando: 14 gen, impacchettato" (un sì/no compare solo se è sì). */
export function metaText(fields: readonly CartField[], values: FieldValues): string {
  const parts = fields.flatMap((f) => {
    const text = valueText(f, values[f.id]);
    if (!text) return [];
    if (f.type === "sino") return text === "Sì" ? [f.name] : [];
    return [`${f.name}: ${text}`];
  });
  return parts.map((p, k) => (k ? p[0].toLocaleLowerCase("it") + p.slice(1) : p)).join(", ");
}

const plain = (fields: readonly CartField[], values: FieldValues) =>
  fields.filter((f) => f.type !== "sino").map((f) => valueText(f, values[f.id])).filter(Boolean);

/** Solo i valori, per le righe strette: "Papà, 14 gen". */
export const briefText = (fields: readonly CartField[], values: FieldValues): string => plain(fields, values).join(", ");

/** Il primo valore leggibile: "Papà". */
export const firstText = (fields: readonly CartField[], values: FieldValues): string => plain(fields, values)[0] ?? "";

/** Tra `fieldIds`, quelli che almeno un prodotto del carrello ha compilato. */
export function fieldsWithValues(fieldIds: readonly string[], items: readonly CartItem[], cartId: number): string[] {
  return fieldIds.filter((id) => items.some((i) => i.cartId === cartId && (i.values[id] ?? "").trim() !== ""));
}

export const newFieldId = (): string => crypto.randomUUID();

export type TemplateId = "vuoto" | "regali" | "studio" | "viaggio";

/** Modelli del nuovo carrello. */
export const TEMPLATES: readonly { id: TemplateId; label: string; name: string; fields: readonly Omit<CartField, "id">[] }[] = [
  { id: "vuoto", label: "Vuoto", name: "", fields: [] },
  {
    id: "regali",
    label: "Regali",
    name: "Regali",
    fields: [{ name: "Per chi", type: "testo" }, { name: "Entro quando", type: "data" }, { name: "Impacchettato", type: "sino" }],
  },
  { id: "studio", label: "Studio", name: "Studio", fields: [{ name: "Materia", type: "testo" }, { name: "Serve dal", type: "data" }] },
  {
    id: "viaggio",
    label: "Viaggio",
    name: "Viaggio",
    fields: [{ name: "Taglia", type: "scelta", options: ["S", "M", "L"] }, { name: "Serve entro", type: "data" }, { name: "Già in valigia", type: "sino" }],
  },
];
