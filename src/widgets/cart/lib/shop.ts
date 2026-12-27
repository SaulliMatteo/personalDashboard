/* Link dei prodotti e negozio ricavato dal link. Puro: la pagina del negozio non si scarica mai. */

const MAX_LINK = 2000;

/** Il link pulito se è http(s) e ha un dominio vero, altrimenti null. "amazon.it/…" senza schema diventa https. */
export function parseLink(text: string): string | null {
  const raw = text.trim();
  if (!raw || raw.length > MAX_LINK || /\s/.test(raw)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  if (!hasScheme && !/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  return url.href;
}

/** Nome proprio dei negozi conosciuti, dal nome del dominio. */
const KNOWN: Record<string, string> = {
  amazon: "Amazon",
  amzn: "Amazon",
  aliexpress: "AliExpress",
  decathlon: "Decathlon",
  ebay: "eBay",
  ikea: "IKEA",
  zalando: "Zalando",
  mediaworld: "MediaWorld",
  unieuro: "Unieuro",
  temu: "Temu",
  shein: "SHEIN",
  etsy: "Etsy",
  leroymerlin: "Leroy Merlin",
  lafeltrinelli: "laFeltrinelli",
  ibs: "IBS",
  apple: "Apple",
  steampowered: "Steam",
};

/** Il dominio senza www. */
export function hostOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** "Amazon" per i negozi conosciuti, altrimenti il dominio. Conta il dominio vero: "amazon.truffa.com" non è Amazon. */
export function shopFromLink(link: string): string {
  const host = hostOf(link);
  const labels = host.split(".");
  labels.pop();
  if (labels.length > 1 && /^(co|com|org|net)$/.test(labels[labels.length - 1])) labels.pop();
  return KNOWN[labels[labels.length - 1] ?? ""] ?? host;
}
