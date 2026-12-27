import { useEffect, useState } from "react";
import { formatMoney, parsePrice } from "../../../src/widgets/cart/lib/money";
import { shopFromLink } from "../../../src/widgets/cart/lib/shop";
import { PRIORITIES, type CartField, type Priority } from "../../../src/widgets/cart/lib/types";
import type { Prodotto } from "../lettura/tipi";
import { metti, prendi, type Aggiunta, type CarrelloLetto } from "../ponte/archivio";
import { accoda, MAX_CODA } from "../ponte/coda";
import { chiama } from "../ponte/ponte";

interface ModuloProps {
  prodotto: Prodotto;
  foto: string | null;
  aspettaFoto: () => Promise<string | null>;
  carrelli: CarrelloLetto[];
  /** null = app chiusa: il prodotto va in coda. */
  app: { porta: number; token: string } | null;
  onAggiunto: (item: Aggiunta, carrello: string | null, totale: number) => void;
  onCoda: (item: Aggiunta, attesa: number) => void;
  onRevocata: () => void;
}

const ETICHETTA: Record<Priority, string> = { alta: "Alta", media: "Media", bassa: "Bassa" };

/** Il prodotto letto, da controllare e correggere prima di salvarlo. Senza il pulsante non parte niente. */
function Modulo({ prodotto, foto, aspettaFoto, carrelli, app, onAggiunto, onCoda, onRevocata }: ModuloProps) {
  // un solo uuid per questo prodotto: se si riprova dopo un errore non nasce un doppione
  const [requestId] = useState(() => crypto.randomUUID());
  const [nome, setNome] = useState(prodotto.name);
  const [prezzo, setPrezzo] = useState(prodotto.price ? formatMoney(prodotto.price.cents, prodotto.price.currency) : "");
  const [scelto, setScelto] = useState<number | null>(carrelli[0]?.id ?? null);
  const [valori, setValori] = useState<Record<string, string>>({});
  const [priorita, setPriorita] = useState<Priority>("media");
  const [nota, setNota] = useState("");
  const [errore, setErrore] = useState("");
  const [invio, setInvio] = useState(false);

  useEffect(() => {
    // si riparte dal carrello usato l'ultima volta, se c'è ancora
    void prendi("ultimoCarrello").then((id) => {
      if (carrelli.some((c) => c.id === id)) setScelto(id);
    });
  }, [carrelli]);

  const carrello = carrelli.find((c) => c.id === scelto) ?? null;
  // i sì/no (es. "Impacchettato") si decidono dopo, nell'app
  const campi = carrello?.fields.filter((f) => f.type !== "sino") ?? [];

  async function invia() {
    const letto = prezzo.trim() ? parsePrice(prezzo) : null;
    if (prezzo.trim() && !letto) {
      setErrore("Non capisco questo prezzo. Scrivilo come 1.299,00 oppure lascialo vuoto.");
      return;
    }
    setInvio(true);
    setErrore("");
    const immagine = foto ?? (await aspettaFoto());
    const item: Aggiunta = {
      requestId,
      cartId: carrello?.id ?? null,
      name: nome.replace(/\s+/g, " ").trim().slice(0, 300),
      priceCents: letto?.cents ?? null,
      currency: letto?.currency ?? prodotto.price?.currency ?? "EUR",
      shop: shopFromLink(prodotto.url).slice(0, 80),
      url: prodotto.url,
      quantity: 1,
      priority: priorita,
      note: nota.trim(),
      values: Object.fromEntries(campi.map((f) => [f.id, (valori[f.id] ?? "").trim()]).filter(([, v]) => v)),
      photo: immagine?.slice(immagine.indexOf(",") + 1) ?? null,
    };
    await metti({ ultimoCarrello: carrello?.id ?? 0 });
    const r = app ? await chiama<{ cart: string | null; totalCents: number }>(app.porta, "/v1/add", item, app.token) : { ok: false, error: "rete" };
    if (r.ok && "data" in r && r.data) {
      onAggiunto(item, r.data.cart, r.data.totalCents);
      return;
    }
    if (r.error === "token" || r.error === "not_paired" || r.error === "origin") {
      onRevocata();
      return;
    }
    if (r.error === "invalid") {
      setInvio(false);
      setErrore("L'app non accetta questo prodotto. Accorcia il nome o la nota e riprova.");
      return;
    }
    // app chiusa o nessuna conferma del salvataggio: in coda con lo stesso uuid
    const attesa = await accoda(item);
    setInvio(false);
    if (attesa === null) setErrore(`Ci sono già ${MAX_CODA} prodotti in attesa. Apri l'app e riprova.`);
    else onCoda(item, attesa);
  }

  return (
    <form
      className="ex-form"
      onSubmit={(e) => {
        e.preventDefault();
        void invia();
      }}
    >
      <div className="ex-prod">
        <span className="ex-pic">{foto && <img src={foto} alt="" />}</span>
        <div>
          <textarea className="ex-nome ex-nome--campo" aria-label="Nome del prodotto" maxLength={300} value={nome} onChange={(e) => setNome(e.target.value)} />
          {prodotto.price && <input className="cart-num ex-prezzo" aria-label="Prezzo" value={prezzo} onChange={(e) => setPrezzo(e.target.value)} />}
        </div>
      </div>
      {!prodotto.price && (
        <label className="cart-fd">
          Prezzo
          <input className="cart-f" inputMode="decimal" placeholder="Non lo trovo: scrivilo tu" value={prezzo} onChange={(e) => setPrezzo(e.target.value)} />
        </label>
      )}
      <label className="cart-fd">
        Carrello
        <select className="cart-f" value={scelto ?? ""} onChange={(e) => setScelto(e.target.value === "" ? null : Number(e.target.value))}>
          {carrelli.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          <option value="">Senza carrello</option>
        </select>
      </label>
      {campi.length > 0 && (
        <div className="ex-campi">
          {campi.map((f) => (
            <Campo key={f.id} campo={f} valore={valori[f.id] ?? ""} onCambia={(v) => setValori((x) => ({ ...x, [f.id]: v }))} />
          ))}
        </div>
      )}
      <div className="cart-fd">
        Priorità
        <div className="cart-tabs ex-prio" role="group" aria-label="Priorità">
          {PRIORITIES.map((p) => (
            <button key={p} type="button" aria-pressed={priorita === p} onClick={() => setPriorita(p)}>{ETICHETTA[p]}</button>
          ))}
        </div>
      </div>
      <label className="cart-fd">
        Nota
        <input className="cart-f" maxLength={1000} placeholder="Taglia, colore, quando comprarlo" value={nota} onChange={(e) => setNota(e.target.value)} />
      </label>
      {errore && <p className="ex-errore" role="alert">{errore}</p>}
      <button type="submit" className="cart-btn cart-btn--primary" disabled={!nome.trim() || invio}>{app ? "Aggiungi al carrello" : "Tieni in attesa"}</button>
      {!app && <p>L'app è chiusa: il prodotto resta qui finché non la riapri.</p>}
    </form>
  );
}

function Campo({ campo, valore, onCambia }: { campo: CartField; valore: string; onCambia: (v: string) => void }) {
  return (
    <label className="cart-fd">
      <span className="cart-el">{campo.name}</span>
      {campo.type === "scelta" ? (
        <select className="cart-f" value={valore} onChange={(e) => onCambia(e.target.value)}>
          <option value="">Da scegliere</option>
          {campo.options?.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input className="cart-f" type={campo.type === "data" ? "date" : campo.type === "numero" ? "number" : "text"} maxLength={200} value={valore} onChange={(e) => onCambia(e.target.value)} />
      )}
    </label>
  );
}

export default Modulo;
