import type { AppCategory } from "../../../core/system/appCategory";
import type { DistractionData, DistractionSpan } from "../timer/focusGuard";

/** Nomi delle categorie per le chip di "Distrazioni durante lo studio". */
export const CATEGORY_CHIP: Record<AppCategory, string> = {
  game: "Giochi",
  social: "Social",
  video: "Video",
  music: "Musica",
  chat: "Chat",
  browser: "Browser",
  design: "Grafica",
  other: "Altro",
  coding: "Programmazione",
  office: "Documenti",
};

/** Le stesse in minuscolo, accanto al nome di un'app ("giochi · distrazione"). */
export function categoryText(category: AppCategory): string {
  return CATEGORY_CHIP[category].toLowerCase();
}

export const LEVEL_HINT = {
  gentle: "Gentile: sguardo dopo 20 s, nessuna notifica.",
  normal: "Normale: sguardo dopo 20 s, notifica dopo 2 min.",
  strict: "Severo: sguardo dopo 10 s, notifica dopo 30 s.",
} as const;

/** "2 min", "40 s". */
export function shortDuration(seconds: number): string {
  return seconds < 60 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.round(seconds / 60)} min`;
}

/** L'app su cui hai passato più tempo, coi suoi secondi (null = nessuna distrazione). */
export function topDistraction(spans: readonly DistractionSpan[]): { name: string; seconds: number } | null {
  const byKey = new Map<string, { name: string; seconds: number }>();
  for (const s of spans) {
    const entry = byKey.get(s.key) ?? { name: s.name, seconds: 0 };
    entry.seconds += s.end - s.start;
    byKey.set(s.key, entry);
  }
  let best: { name: string; seconds: number } | null = null;
  for (const entry of byKey.values()) if (!best || entry.seconds > best.seconds) best = entry;
  return best;
}

/** La frase del resoconto: com'è andata con le distrazioni. */
export function reportMessage(data: DistractionData): string {
  const { spans, glares, notifies } = data;
  if (spans.length === 0) return "Nessuna distrazione. Pixy è fiero di te.";
  const tail = "Le distrazioni non tolgono minuti allo Studio.";
  if (notifies > 0) return `${notifies === 1 ? "Ti ho dovuto chiamare una volta" : `Ti ho dovuto chiamare ${notifies} volte`}. ${tail}`;
  if (glares > 0) return `Sei tornato da solo dopo l'occhiataccia, prima della notifica. ${tail}`;
  return `Solo qualche occhiata altrove. ${tail}`;
}
