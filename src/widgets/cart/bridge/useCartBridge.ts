import { useEffect } from "react";
import { getMeta, setMeta } from "../../../core/db/meta";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { useSettings } from "../../../core/settings/useSettings";
import { useTheme } from "../../../core/theme/useTheme";
import { BRIDGE_AVAILABLE, onBridgeChanged, onBridgeRequest, replyToBridge, startBridge, stopBridge } from "../data/bridgeApi";
import type { CartRepository } from "../data/cartRepository";
import { preparePhoto } from "../data/photo";
import { parseBridgeRequest } from "../lib/bridge";
import { refreshBridgeStatus, setBridgeStatus } from "./bridgeStore";
import { handleBridgeRequest } from "./handleRequest";

const PORT_KEY = "cart_bridge_port";

/** Avvio e spegnimento in fila: con StrictMode (o un interruttore toccato due volte) non si scavalcano. */
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (what: string, job: () => Promise<void>) => {
  queue = queue.then(job).catch((error) => console.error(`Carrello: ${what}`, error));
};

/** Avvia il ponte; anche "Riprova" quando le porte erano tutte occupate. */
export function launchBridge(): void {
  enqueue("ponte non avviato", async () => {
    const saved = Number(await getMeta(PORT_KEY));
    const status = await startBridge(Number.isInteger(saved) && saved > 0 && saved <= 65535 ? saved : null);
    setBridgeStatus(status);
    if (status.port !== null && status.port !== saved) await setMeta(PORT_KEY, String(status.port));
  });
}

async function photoFromBase64(base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return preparePhoto(new Blob([bytes]));
}

/**
 * Il ponte col browser, montato nel provider del Carrello: funziona anche col widget fuori dalla dashboard e con la
 * finestra nascosta. Prima si ascolta, poi si apre la porta. `run` scrive nel DB in fila con le altre modifiche; null =
 * non riuscito, e all'estensione si dice di riprovare.
 */
export function useCartBridge(run: <T>(what: string, job: (repo: CartRepository) => Promise<T>) => Promise<T | null>): void {
  const { settings } = useSettings();
  const theme = useTheme();
  const enabled = BRIDGE_AVAILABLE && settings.cartBridgeEnabled;
  const ref = useLatestRef({ run, theme: theme.id, mode: theme.mode });

  useEffect(() => {
    if (!enabled) return;
    const off: (() => void)[] = [];
    enqueue("ascolto del ponte non riuscito", async () => {
      off.push(
        await onBridgeRequest((raw) => {
          const id = typeof raw === "object" && raw !== null && "id" in raw && typeof raw.id === "number" ? raw.id : null;
          const request = parseBridgeRequest(raw);
          if (id === null) return;
          const { run, theme, mode } = ref.current;
          const work = request
            ? run("Richiesta del browser non riuscita", (repo) => handleBridgeRequest(repo, request, { now: Date.now(), theme, mode, preparePhoto: photoFromBase64 }))
            : Promise.resolve(null);
          work
            .then((data) => replyToBridge(id, data !== null, data))
            .catch((error) => console.error("Carrello: risposta al ponte non mandata", error));
        }),
        await onBridgeChanged(refreshBridgeStatus)
      );
    });
    launchBridge();
    return () => {
      enqueue("ponte non fermato", async () => {
        for (const stop of off) stop();
        setBridgeStatus(await stopBridge());
      });
    };
  }, [enabled, ref]);
}
