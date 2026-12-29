/**
 * Pigmenti del tema Opaco: ogni widget ha il suo colore di fondo fisso.
 * I valori stanno nel tokens.css qui accanto (`[data-pigment="<nome>"]`); i widget non
 * elencati ciclano sulla lista nell'ordine del registry.
 */
export const PIGMENTS = ["salvia", "blu", "senape", "malva", "carta"] as const;
export type Pigment = (typeof PIGMENTS)[number];

const PIGMENT_BY_WIDGET: Record<string, Pigment> = {
  study: "salvia",
  companion: "blu",
  filetransfer: "senape",
  youtube: "malva",
  notes: "carta",
  clock: "senape",
  date: "salvia",
  weather: "blu",
  whiteboard: "salvia",
  sysmon: "malva",
  screentime: "blu",
  calendar: "malva",
  hourglass: "senape",
  cart: "senape",
};

/** Pigmento di un widget; `index` (posizione nel registry) serve solo per i widget nuovi. */
export function pigmentFor(widgetId: string, index: number): Pigment {
  return PIGMENT_BY_WIDGET[widgetId] ?? PIGMENTS[index % PIGMENTS.length];
}
