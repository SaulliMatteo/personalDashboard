import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isAndroid } from "../system/platform";
import { useDocumentVisible } from "./useDocumentVisible";

/** Nascondere o ridurre la finestra le toglie il fuoco un attimo prima che lo stato sia aggiornato. */
const SETTLE_MS = 300;

/**
 * La finestra si vede davvero? `document.hidden` da solo non basta: su Windows la WebView non lo cambia quando la
 * finestra è nascosta nel tray (la X), quindi si chiede anche a Tauri, a ogni cambio di fuoco o di misura.
 */
export function useWindowVisible(): boolean {
  const documentVisible = useDocumentVisible();
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (isAndroid() || !("__TAURI_INTERNALS__" in window)) return;
    const win = getCurrentWindow();
    let disposed = false;
    let timer = 0;
    let latest = 0;
    const check = async () => {
      const mine = ++latest;
      try {
        const [visible, minimized] = await Promise.all([win.isVisible(), win.isMinimized()]);
        if (!disposed && mine === latest) setShown(visible && !minimized);
      } catch (error) {
        console.error("Stato della finestra non letto:", error);
      }
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void check(), SETTLE_MS);
    };
    const offs = [
      win.onFocusChanged(({ payload: focused }) => {
        if (!focused) return later();
        window.clearTimeout(timer);
        latest++;
        setShown(true);
      }),
      win.onResized(later),
      // la X che nasconde (lib.rs): senza fuoco non arriverebbe nessuno dei due eventi sopra
      win.listen("window:hidden", later),
    ];
    void check();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      for (const off of offs) off.then((stop) => stop()).catch(() => undefined);
    };
  }, []);

  return documentVisible && shown;
}
