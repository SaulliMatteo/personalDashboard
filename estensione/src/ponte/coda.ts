import { metti, prendi, type Aggiunta } from "./archivio";
import { chiama } from "./ponte";

/*
 * Prodotti in attesa: restano qui se l'app è chiusa o non ha confermato il salvataggio. Ognuno tiene il suo uuid, quindi
 * mandarlo due volte non crea doppioni. Un lucchetto evita che finestra e avvio del browser si pestino i piedi.
 */

/** Con le foto (fino a 200 KB l'una) sta sotto i 10 MB dell'archivio delle estensioni. */
export const MAX_CODA = 40;

const conLucchetto = <T>(job: () => Promise<T>): Promise<T> => navigator.locks.request("coda", job) as Promise<T>;

async function salva(coda: Aggiunta[]): Promise<number> {
  await metti({ coda });
  await chrome.action.setBadgeBackgroundColor({ color: "gray" });
  await chrome.action.setBadgeText({ text: coda.length > 0 ? String(coda.length) : "" });
  return coda.length;
}

/** Quanti ne aspettano, o null se la coda è piena. */
export const accoda = (item: Aggiunta): Promise<number | null> =>
  conLucchetto(async () => {
    const coda = (await prendi("coda")) ?? [];
    if (coda.some((x) => x.requestId === item.requestId)) return coda.length;
    if (coda.length >= MAX_CODA) return null;
    return salva([...coda, item]);
  });

/** Consegna la coda in ordine; si ferma al primo intoppo che non dipende dal prodotto. Restituisce quanti ne restano. */
export const svuota = (porta: number, token: string): Promise<number> =>
  conLucchetto(async () => {
    let coda = (await prendi("coda")) ?? [];
    while (coda.length > 0) {
      const r = await chiama(porta, "/v1/add", coda[0], token);
      // "invalid": l'app non lo accetterà mai, terrebbe fermi tutti gli altri
      if (!r.ok && r.error !== "invalid") break;
      if (!r.ok) console.error("Carrello: un prodotto in attesa non era valido");
      coda = coda.slice(1);
      await salva(coda);
    }
    return coda.length;
  });
