import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CartIcon } from "../../../src/widgets/cart/components/icons";
import { formatMoney } from "../../../src/widgets/cart/lib/money";
import type { Currency } from "../../../src/widgets/cart/lib/types";
import type { Prezzo } from "../lettura/tipi";
import type { Aggiunta } from "../ponte/archivio";
import { associa, chiama } from "../ponte/ponte";
import { chiediPermesso, collega, leggiScheda, permessoDato, type Collegamento, type Scheda, type Trovato } from "./avvio";
import { fotoDi } from "./foto";
import Modulo from "./Modulo";

/** Cosa mostra la finestra (vista "estensione" di docs/mockup/widget/carrello.html). */
type Stato =
  | { tipo: "attesa" }
  | { tipo: "permesso" }
  | { tipo: "associa"; revocata: boolean }
  | { tipo: "illeggibile"; attesa: number }
  | { tipo: "modulo" }
  | { tipo: "gia"; trovato: Trovato; prezzo: Prezzo | null }
  | { tipo: "aggiunto"; item: Aggiunta; carrello: string | null; totale: number }
  | { tipo: "coda"; item: Aggiunta; attesa: number }
  | { tipo: "fine"; testo: string };

function Finestra() {
  const [stato, setStato] = useState<Stato>({ tipo: "attesa" });
  const [scheda, setScheda] = useState<Scheda | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  // chi preme il pulsante prima che la foto sia pronta la aspetta (al massimo pochi secondi)
  const fotoPronta = useRef<Promise<string | null>>(Promise.resolve(null));
  const [col, setCol] = useState<Collegamento | null>(null);

  const avvia = useCallback(async () => {
    // si legge subito: il permesso sulla scheda vale solo finché resta quella
    const lettura = leggiScheda();
    if (!(await permessoDato())) {
      setStato({ tipo: "permesso" });
      return;
    }
    const [letta, c] = await Promise.all([lettura, collega()]);
    setCol(c);
    setScheda(letta);
    if (c.carrelli) {
      document.documentElement.dataset.theme = c.carrelli.theme;
      document.documentElement.dataset.mode = c.carrelli.mode;
    }
    if (c.app.stato === "da-associare" || c.app.stato === "revocata") {
      setStato({ tipo: "associa", revocata: c.app.stato === "revocata" });
      return;
    }
    if (!letta) {
      setStato({ tipo: "illeggibile", attesa: c.attesa });
      return;
    }
    fotoPronta.current = fotoDi(letta.letto, letta.windowId).catch(() => null);
    void fotoPronta.current.then(setFoto);
    if (c.app.stato === "trovata") {
      const r = await chiama<{ found: Trovato | null }>(c.app.porta, "/v1/check", { url: letta.letto.product.url }, c.app.token);
      if (r.data?.found && !r.data.found.bought) {
        setStato({ tipo: "gia", trovato: r.data.found, prezzo: letta.letto.product.price });
        return;
      }
    }
    setStato({ tipo: "modulo" });
  }, []);

  useEffect(() => {
    // StrictMode monta due volte solo in sviluppo; leggere due volte non cambia niente
    void Promise.resolve().then(avvia).catch((error) => {
      console.error("Carrello", error);
      setStato({ tipo: "fine", testo: "Qualcosa non ha funzionato. Chiudi la finestra e riprova." });
    });
  }, [avvia]);

  const prodotto = scheda?.letto.product;
  const app = col?.app.stato === "trovata" ? col.app : null;

  switch (stato.tipo) {
    case "attesa":
      return <Guscio nota="un momento">{null}</Guscio>;

    case "permesso":
      return (
        <Guscio nota="manca un permesso">
          <p>Per parlare con l'app l'estensione deve poter raggiungere questo computer (127.0.0.1). Nessun altro sito.</p>
          <button type="button" className="cart-btn cart-btn--primary" onClick={() => void chiediPermesso().then((si) => (si ? avvia() : undefined))}>Consenti</button>
        </Guscio>
      );

    case "associa":
      return <Associa revocata={stato.revocata} onFatto={() => void avvia()} />;

    case "illeggibile":
      return (
        <Guscio nota={stato.attesa > 0 ? `${stato.attesa} in attesa` : app ? "app aperta" : "app chiusa"}>
          <p>Apri la pagina di un prodotto e premi di nuovo l'icona. Questa pagina non si può leggere.</p>
        </Guscio>
      );

    case "modulo":
      return prodotto ? (
        <Guscio nota={prodotto.price ? "letto dalla pagina" : "da completare"}>
          <Modulo
            prodotto={prodotto}
            foto={foto}
            aspettaFoto={() => fotoPronta.current}
            carrelli={col?.carrelli?.carts ?? []}
            app={app}
            onAggiunto={(item, carrello, totale) => setStato({ tipo: "aggiunto", item, carrello, totale })}
            onCoda={(item, attesa) => setStato({ tipo: "coda", item, attesa })}
            onRevocata={() => setStato({ tipo: "associa", revocata: true })}
          />
        </Guscio>
      ) : null;

    case "gia": {
      const { trovato, prezzo } = stato;
      const valuta = trovato.currency as Currency;
      const uguale = prezzo !== null && prezzo.cents === trovato.priceCents && prezzo.currency === valuta;
      const era = trovato.priceCents === null ? "Era senza prezzo" : `Era ${formatMoney(trovato.priceCents, valuta)}`;
      return (
        <Guscio nota={`in ${trovato.cart ?? "Senza carrello"}`}>
          <Riga nome={prodotto?.name ?? ""} foto={foto}>
            <div className="ex-sec">{prezzo === null ? `${era}. Non trovo il prezzo di oggi.` : uguale ? `${formatMoney(prezzo.cents, prezzo.currency)}, come prima` : `${era}, ora ${formatMoney(prezzo.cents, prezzo.currency)}`}</div>
          </Riga>
          {prezzo && !uguale && app && prodotto && (
            <button
              type="button"
              className="cart-btn cart-btn--primary"
              onClick={() =>
                void chiama<{ updated: boolean }>(app.porta, "/v1/price", { url: prodotto.url, priceCents: prezzo.cents, currency: prezzo.currency }, app.token).then((r) =>
                  setStato({ tipo: "fine", testo: r.data?.updated ? "Prezzo aggiornato." : "Non sono riuscito ad aggiornare il prezzo. Riprova." })
                )
              }
            >
              Aggiorna il prezzo
            </button>
          )}
          <button type="button" className="cart-btn" onClick={() => setStato({ tipo: "modulo" })}>Aggiungilo di nuovo</button>
        </Guscio>
      );
    }

    case "aggiunto":
      return (
        <Guscio nota="app aperta">
          <Riga nome={stato.item.name} foto={foto}>
            <div className="ex-sec">{stato.item.priceCents === null ? "senza prezzo" : formatMoney(stato.item.priceCents, stato.item.currency as Currency)}</div>
          </Riga>
          <p role="status">
            {stato.carrello ? `Aggiunto a ${stato.carrello}, che ora vale ${formatMoney(stato.totale, "EUR")}.` : "Aggiunto, senza carrello."}
          </p>
          <button
            type="button"
            className="cart-btn"
            onClick={() =>
              app &&
              void chiama<{ undone: boolean }>(app.porta, "/v1/undo", { requestId: stato.item.requestId }, app.token).then((r) =>
                setStato({ tipo: "fine", testo: r.data?.undone ? "Tolto dal carrello." : "Non sono riuscito ad annullare. Toglilo dall'app." })
              )
            }
          >
            Annulla
          </button>
        </Guscio>
      );

    case "coda":
      return (
        <Guscio nota={`${stato.attesa} in attesa`}>
          <Riga nome={stato.item.name} foto={foto}>
            {stato.item.priceCents !== null && <div className="ex-sec">{formatMoney(stato.item.priceCents, stato.item.currency as Currency)}</div>}
          </Riga>
          <p role="status">L'app è chiusa. Il prodotto resta salvato qui e passa nel carrello la prossima volta che apri questa finestra con l'app aperta.</p>
        </Guscio>
      );

    case "fine":
      return (
        <Guscio nota="">
          <p role="status">{stato.testo}</p>
        </Guscio>
      );
  }
}

function Guscio({ nota, children }: { nota: string; children: ReactNode }) {
  return (
    <main className="ex">
      <header className="ex-head">
        <CartIcon size={20} />
        <h1>Carrello</h1>
        <small>{nota}</small>
      </header>
      {children}
    </main>
  );
}

function Riga({ nome, foto, children }: { nome: string; foto: string | null; children: ReactNode }) {
  return (
    <div className="ex-prod">
      <span className="ex-pic">{foto && <img src={foto} alt="" />}</span>
      <div>
        <div className="ex-nome">{nome}</div>
        {children}
      </div>
    </div>
  );
}

const MOTIVI = {
  chiusa: "Non trovo l'app. Aprila e accendi il collegamento dalle impostazioni del Carrello.",
  codice: "Il codice non è giusto. Ricontrollalo nell'app.",
  scaduto: "Il codice non vale più. Creane uno nuovo nell'app.",
  errore: "Non sono riuscito ad associare il browser. Riprova.",
};

function Associa({ revocata, onFatto }: { revocata: boolean; onFatto: () => void }) {
  const [codice, setCodice] = useState("");
  const [errore, setErrore] = useState("");
  const [invio, setInvio] = useState(false);
  return (
    <Guscio nota={revocata ? "non più associato" : "da associare"}>
      {revocata && <p>L'app non riconosce più questo browser. Associalo di nuovo.</p>}
      <p>Nell'app apri Impostazioni, Widget, Carrello. Accendi "Collegamento col browser", premi "Associa il browser" e scrivi qui il codice.</p>
      <form
        className="ex-form"
        onSubmit={(e) => {
          e.preventDefault();
          setInvio(true);
          setErrore("");
          void associa(codice).then((motivo) => {
            setInvio(false);
            if (motivo === "") onFatto();
            else setErrore(MOTIVI[motivo]);
          });
        }}
      >
        <label className="cart-fd">
          Codice di 6 cifre
          <input
            className="cart-f ex-codice"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={7}
            value={codice.length > 3 ? `${codice.slice(0, 3)} ${codice.slice(3)}` : codice}
            onChange={(e) => setCodice(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </label>
        {errore && <p className="ex-errore" role="alert">{errore}</p>}
        <button type="submit" className="cart-btn cart-btn--primary" disabled={codice.length !== 6 || invio}>Associa</button>
      </form>
    </Guscio>
  );
}

export default Finestra;
