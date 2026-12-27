# Estensione del Carrello

Aggiunge al Carrello della dashboard il prodotto della pagina che stai guardando. Funziona con l'app su questo stesso
computer (Windows o macOS).

## Installarla dall'app (la via normale)

L'estensione arriva con l'installer. Nell'app: Impostazioni, Widget, Carrello, rotellina, accendi "Collegamento col
browser" e segui "Come installare l'estensione". Il pulsante "Apri la cartella" la copia nei dati dell'app
(`estensione/Estensione Carrello`) e la mostra: basta trascinarla nella pagina `chrome://extensions` con la "Modalità
sviluppatore" accesa.

Quando l'app si aggiorna, all'avvio aggiorna anche quella cartella. Il browser la rilegge al riavvio, o con il pulsante di
ricarica nella scheda dell'estensione.

Il resto di questa pagina serve a chi sviluppa.

## Preparare la cartella

```bash
npm run estensione
```

Crea `estensione/dist/chrome` e `estensione/dist/firefox`, e una copia in `src-tauri/estensione/` per l'installer. Non spostare né cancellare la cartella dopo averla caricata: il
browser la legge da lì a ogni avvio.

## Installarla

| Browser | Pagina da aprire | Poi |
|---|---|---|
| Chrome | `chrome://extensions` | accendi "Modalità sviluppatore" (in alto a destra), "Carica estensione non pacchettizzata" |
| Edge | `edge://extensions` | accendi "Modalità sviluppatore", "Carica decompressa" |
| Opera | `opera://extensions` | accendi "Modalità sviluppatore", "Carica estensione non pacchettizzata" |
| Brave | `brave://extensions` | accendi "Modalità sviluppatore", "Carica estensione non pacchettizzata" |

Scegli la cartella `estensione/dist/chrome`, poi fissa l'icona del carrello nella barra (icona del puzzle).

Dopo una modifica: `npm run estensione` e il pulsante di ricarica nella scheda dell'estensione. L'id resta lo stesso, quindi
l'associazione non si perde.

## Associarla all'app

1. Nell'app: Impostazioni, Widget, Carrello, rotellina. Accendi "Collegamento col browser" e premi "Associa il browser".
2. Nel browser: premi l'icona del carrello e scrivi il codice. Vale 3 minuti.

Un solo browser alla volta: associarne un altro sostituisce il primo.

## Firefox: mai provata

La cartella `estensione/dist/firefox` si costruisce, ma nessuno l'ha ancora provata in Firefox. Dalla documentazione:

- si carica da `about:debugging`, "Questo Firefox", "Carica componente aggiuntivo temporaneo", scegliendo `manifest.json`;
  Firefox la toglie quando si chiude. Per tenerla va firmata da Mozilla;
- l'accesso a `127.0.0.1` può partire spento: la finestra ha il pulsante "Consenti";
- il suo indirizzo interno cambia a ogni installazione, quindi va associata di nuovo ogni volta.

## Com'è fatta

- `src/lettura/`: cosa si legge dalla pagina. Lettori dedicati in `amazon.ts` e `aliexpress.ts`: quando un sito cambia si
  correggono lì. `comune.ts`: dati strutturati, meta tag, titolo. Se il prezzo non è uno solo resta vuoto.
- `src/ponte/`: dialogo con l'app e coda dei prodotti in attesa.
- `src/finestra/`: la finestra. `src/sfondo.ts`: consegna la coda all'avvio del browser.
- `prove/`: pagine di esempio inventate e prove (`docs/PROGETTO.md`).

La chiave in `manifest.json` è solo quella pubblica e serve a tenere fisso l'id. La privata non è stata conservata.
