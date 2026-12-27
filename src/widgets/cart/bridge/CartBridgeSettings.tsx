import { useEffect, useState } from "react";
import { useNow } from "../../../core/hooks/useNow";
import { useSettings } from "../../../core/settings/useSettings";
import ConfirmButton from "../../../ui/ConfirmButton";
import { cancelPairing, startPairing, unpairBridge, type BridgeStatus } from "../data/bridgeApi";
import { shortDate } from "../lib/fields";
import { refreshBridgeStatus, setBridgeStatus, useBridgeStatus } from "./bridgeStore";
import { launchBridge } from "./useCartBridge";
import "../components/controls.css";
import "./bridge.css";

const BROWSER_NAME: Record<string, string> = { chrome: "Chrome", edge: "Edge", opera: "Opera", brave: "Brave", firefox: "Firefox" };

/** "Collegamento col browser" nelle impostazioni del Carrello: acceso, codice per associare, revoca. Per dispositivo. */
function CartBridgeSettings() {
  const { settings, updateSetting } = useSettings();
  const status = useBridgeStatus();
  const [failed, setFailed] = useState("");
  const on = settings.cartBridgeEnabled;

  useEffect(() => {
    refreshBridgeStatus();
  }, []);

  const act = (job: () => Promise<BridgeStatus>, error: string) => {
    setFailed("");
    job()
      .then(setBridgeStatus)
      .catch((cause) => {
        console.error("Carrello: ponte", cause);
        setFailed(error);
        refreshBridgeStatus();
      });
  };

  return (
    <section className="cart-bridge" aria-label="Collegamento col browser">
      <div className="cart-bridge-row">
        <label htmlFor="cart-bridge-on" className="cart-bridge-title">
          Collegamento col browser
        </label>
        <input
          id="cart-bridge-on"
          type="checkbox"
          role="switch"
          className="settings-switch"
          checked={on}
          onChange={(e) => updateSetting("cartBridgeEnabled", e.target.checked)}
        />
      </div>
      <p className="cart-hint">L'estensione del browser aggiunge i prodotti al Carrello. Funziona solo dentro questo computer: dalla rete di casa e da internet non si raggiunge.</p>

      {on && status?.error && (
        <div className="cart-bridge-row" role="alert">
          <p className="cart-warn">
            {status.error === "ports"
              ? "Altri programmi occupano tutte le porte che posso usare. Chiudine qualcuno e riprova: i prodotti restano in attesa nel browser."
              : "Non riesco a leggere l'archivio sicuro del computer."}
          </p>
          <button type="button" className="cart-btn" onClick={launchBridge}>Riprova</button>
        </div>
      )}

      {on && status?.port != null && (
        <>
          <p className="cart-hint">Attivo sulla porta {status.port}.</p>
          {status.pairing ? (
            <PairingCode key={status.pairing.expiresAt} pairing={status.pairing} onCancel={() => act(cancelPairing, "Non sono riuscito ad annullare.")} />
          ) : status.paired ? (
            <PairedBrowser
              paired={status.paired}
              onReplace={() => act(startPairing, "Non sono riuscito a creare il codice.")}
              onRevoke={() => act(unpairBridge, "Il browser è scollegato adesso, ma potrebbe ricollegarsi al prossimo avvio. Riprova.")}
            />
          ) : (
            <div className="cart-bridge-row">
              <span>Nessun browser associato.</span>
              <button type="button" className="cart-btn cart-btn--primary" onClick={() => act(startPairing, "Non sono riuscito a creare il codice.")}>Associa il browser</button>
            </div>
          )}
        </>
      )}
      {failed && <p className="cart-warn" role="alert">{failed}</p>}
    </section>
  );
}

function PairedBrowser({ paired, onReplace, onRevoke }: { paired: NonNullable<BridgeStatus["paired"]>; onReplace: () => void; onRevoke: () => void }) {
  const now = useNow().getTime();
  return (
    <div className="cart-bridge-row">
      <span>
        {BROWSER_NAME[paired.browser] ?? "Browser"} associato dal {shortDate(paired.since, now)}
      </span>
      <span className="cart-bridge-buttons">
        <button type="button" className="cart-btn" onClick={onReplace}>Associa un altro</button>
        <ConfirmButton className="cart-btn cart-btn--danger" label="Revoca" confirmLabel="Sicuro? Revoca" onConfirm={onRevoke} />
      </span>
    </div>
  );
}

/** Il codice da scrivere nell'estensione, col tempo che resta. */
function PairingCode({ pairing, onCancel }: { pairing: NonNullable<BridgeStatus["pairing"]>; onCancel: () => void }) {
  const left = Math.max(0, Math.ceil((pairing.expiresAt - useNow(1000).getTime()) / 1000));
  useEffect(() => {
    if (left === 0) refreshBridgeStatus();
  }, [left]);
  return (
    <div className="cart-bridge-row">
      <div>
        <p className="cart-hint">Scrivi questo codice nell'estensione:</p>
        <output className="cart-num cart-bridge-code" aria-label={`Codice ${[...pairing.code].join(" ")}`}>
          {pairing.code.slice(0, 3)} {pairing.code.slice(3)}
        </output>
        <p className="cart-hint">
          Scade tra {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </p>
      </div>
      <button type="button" className="cart-btn" onClick={onCancel}>Annulla</button>
    </div>
  );
}

export default CartBridgeSettings;
