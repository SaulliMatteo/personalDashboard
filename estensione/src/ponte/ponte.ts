import { metti, prendi } from "./archivio";

/* Dialogo col ponte dell'app (src-tauri/src/cart_bridge/): solo 127.0.0.1, solo le sue cinque porte. */

/** Le stesse di `PORTS` in cart_bridge/mod.rs e del manifest: non cambiarle. */
export const PORTE = [47615, 41873, 38291, 29417, 23659] as const;

export interface Risposta<T = unknown> {
  ok: boolean;
  data?: T;
  token?: string;
  /** Parola fissa dell'app, o "rete" se non ha risposto. */
  error?: string;
}

export async function chiama<T>(porta: number, percorso: string, corpo: unknown, token?: string, attesa = 11_000): Promise<Risposta<T>> {
  try {
    const r = await fetch(`http://127.0.0.1:${porta}${percorso}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(attesa),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
    const json: unknown = await r.json();
    return typeof json === "object" && json !== null && "ok" in json ? (json as Risposta<T>) : { ok: false, error: "rete" };
  } catch {
    return { ok: false, error: "rete" };
  }
}

const esadecimale = (b: ArrayBuffer | Uint8Array<ArrayBuffer>) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Ciò che solo l'app associata sa rispondere, per quel numero casuale e quella porta (auth.rs, `proof`). */
export async function provaAttesa(token: string, nonce: string, porta: number): Promise<string> {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(token));
  const key = await crypto.subtle.importKey("raw", hash, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return esadecimale(await crypto.subtle.sign("HMAC", key, enc.encode(`hello|${nonce}|${porta}`)));
}

type Saluto = Risposta & { app?: string; paired?: boolean; proof?: string | null };

async function saluta(porta: number): Promise<{ risposta: Saluto; nonce: string }> {
  const nonce = esadecimale(crypto.getRandomValues(new Uint8Array(32)));
  return { risposta: (await chiama(porta, "/v1/hello", { nonce }, undefined, 2500)) as Saluto, nonce };
}

export type Ricerca =
  | { stato: "trovata"; porta: number; token: string }
  /** Un'app risponde ma non conosce questo browser: associazione revocata, o app di un altro utente del PC. */
  | { stato: "revocata" }
  | { stato: "chiusa" }
  | { stato: "da-associare" };

/** Cerca l'app vera tra le porte, dall'ultima usata. Il token non si manda a nessuno finché non ha superato la prova. */
export async function trovaApp(): Promise<Ricerca> {
  const [token, ultima] = await Promise.all([prendi("token"), prendi("porta")]);
  if (!token) return { stato: "da-associare" };
  let revocata = false;
  const prova = async (porta: number): Promise<boolean> => {
    const { risposta, nonce } = await saluta(porta);
    if (risposta.ok && risposta.app === "personal-dashboard" && risposta.paired === false) revocata = true;
    return typeof risposta.proof === "string" && risposta.proof === (await provaAttesa(token, nonce, porta));
  };
  if (ultima !== null && (await prova(ultima))) return { stato: "trovata", porta: ultima, token };
  const altre = PORTE.filter((p) => p !== ultima);
  const buone = await Promise.all(altre.map(prova));
  const porta = altre.find((_, k) => buone[k]);
  if (porta === undefined) return { stato: revocata ? "revocata" : "chiusa" };
  await metti({ porta });
  return { stato: "trovata", porta, token };
}

function browser(): string {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/OPR\//.test(ua)) return "opera";
  if (/Firefox\//.test(ua)) return "firefox";
  if ("brave" in navigator) return "brave";
  return /Chrome\//.test(ua) ? "chrome" : "altro";
}

/** Manda il codice all'app che ha risposto; "" se è andata, altrimenti il motivo. */
export async function associa(codice: string): Promise<"" | "chiusa" | "codice" | "scaduto" | "errore"> {
  const saluti = await Promise.all(PORTE.map(async (p) => ({ p, r: (await saluta(p)).risposta })));
  const app = saluti.filter(({ r }) => r.ok && r.app === "personal-dashboard");
  if (app.length === 0) return "chiusa";
  let motivo: "codice" | "scaduto" | "errore" = "scaduto";
  for (const { p } of app) {
    const r = await chiama(p, "/v1/pair", { code: codice, browser: browser() });
    if (r.ok && r.token) {
      await metti({ token: r.token, porta: p });
      return "";
    }
    if (r.error === "wrong_code") motivo = "codice";
    else if (r.error !== "no_code" && r.error !== "blocked") motivo = "errore";
  }
  return motivo;
}
