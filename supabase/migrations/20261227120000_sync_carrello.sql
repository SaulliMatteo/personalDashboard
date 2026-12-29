-- Sync: anche il Carrello (src/core/sync/tables.ts: cart, cart_item, cart_photo). Si allarga solo l'elenco dei tipi
-- ammessi; righe, letture, limite di 2 MB per elemento e sync_push restano come prima.
-- Va applicata al server PRIMA di avviare una versione dell'app che sincronizza il Carrello: con il vincolo vecchio
-- sync_push rifiuterebbe l'intero blocco e il sync di quell'utente si fermerebbe.

alter table public.sync_records drop constraint sync_records_kind;

alter table public.sync_records
  add constraint sync_records_kind check (kind in ('subject', 'session', 'folder', 'note', 'page', 'attachment',
    'collection', 'field', 'row', 'view', 'screen_usage', 'setting',
    'calendar_category', 'calendar_property', 'calendar_event', 'calendar_note', 'study_plan',
    'cart', 'cart_item', 'cart_photo'));
