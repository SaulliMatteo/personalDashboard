import { chiudiArchivio, prendi } from "./ponte/archivio";
import { svuota } from "./ponte/coda";
import { trovaApp } from "./ponte/ponte";

/* All'avvio del browser prova a consegnare i prodotti in attesa. Se l'app è chiusa ci riprova la finestra, quando si apre. */

async function consegna() {
  await chiudiArchivio();
  if (((await prendi("coda")) ?? []).length === 0) return;
  const app = await trovaApp();
  if (app.stato === "trovata") await svuota(app.porta, app.token);
}

const avvia = () => void consegna().catch((error) => console.error("Carrello: coda non consegnata", error));
chrome.runtime.onStartup.addListener(avvia);
chrome.runtime.onInstalled.addListener(avvia);
