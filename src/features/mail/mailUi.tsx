import type { IconType } from "react-icons";
import { MdAutorenew, MdLocalShipping, MdSchool } from "react-icons/md";
import type { MailCategory } from "../../core/mail/rules";

/** Icona di ogni categoria (mockup: furgone, frecce del rinnovo, tocco). */
export const CATEGORY_ICON: Record<MailCategory, IconType> = { pacco: MdLocalShipping, abbo: MdAutorenew, esame: MdSchool };

/** Colori proposti per una casella (li sceglie l'utente: l'unica eccezione agli esadecimali). */
export const ACCOUNT_COLORS = ["#E5A64B", "#5FB98C", "#7C9CF5", "#E57C9A", "#B08CE5"] as const;

/** Ordine delle categorie nelle Impostazioni (quello del mockup; la priorità fra loro è in `rules.ts`). */
export const CATEGORY_DISPLAY: readonly MailCategory[] = ["pacco", "abbo", "esame"];

const pad = (n: number) => String(n).padStart(2, "0");

export function timeText(at: number): string {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Prima lettera del mittente, per il riquadro delle email normali. */
export function initial(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}
