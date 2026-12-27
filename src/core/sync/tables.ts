/**
 * Sync tra dispositivi: quali tabelle passano dal cloud e com'è fatto ogni loro elemento. Logica PURA (niente DB né
 * rete): la usano `engine/records.ts` (traduzione da riga a elemento e ritorno) e `syncRepository.ts` (SQL).
 *
 * Ogni riga sincronizzata ha un id globale (uuid; per le impostazioni la chiave) in `sync_map`, dato dai trigger
 * della migrazione 23 (core/db/migrations.ts). Nel cloud gli id locali non compaiono mai: le colonne in `refs` e gli
 * id dentro i contenuti (vedi `engine/records.ts`) diventano id globali al push e tornano id locali al pull.
 * Una tabella nuova da sincronizzare: trigger in una migrazione nuova + una voce qui.
 */

export type SyncKind =
  | "subject"
  | "session"
  | "folder"
  | "note"
  | "page"
  | "attachment"
  | "collection"
  | "field"
  | "row"
  | "view"
  | "screen_usage"
  | "calendar_category"
  | "calendar_property"
  | "calendar_event"
  | "calendar_note"
  | "study_plan"
  | "cart"
  | "cart_item"
  | "cart_photo"
  | "setting";

export interface RefSpec {
  kind: SyncKind;
  nullable?: true;
}

export interface TableSpec {
  kind: SyncKind;
  /** Tabella SQLite (e `tbl` in sync_map / sync_outbox). */
  table: string;
  /** Chiave della tabella: `id` numerico, oppure `key` testuale (impostazioni, id globale = chiave). */
  key: "id" | "key";
  /** Colonne che viaggiano (le stesse dei trigger, senza la chiave). Le altre restano di questo dispositivo. */
  columns: readonly string[];
  /**
   * Colonne che contengono l'id locale di un'altra tabella sincronizzata. `nullable`: se l'elemento a cui punta non
   * c'è più, la colonna diventa NULL (es. la cartella madre); altrimenti senza di lui la riga non ha senso.
   */
  refs: Readonly<Record<string, RefSpec>>;
  /**
   * Colonne di questo dispositivo da leggere prima che il sync cancelli una riga, per chi deve fare pulizia fuori dal
   * DB (es. la cartella su disco di una nota): arrivano in `deleted` dell'evento di syncEvents.ts.
   */
  localColumns?: readonly string[];
  /**
   * Valori per le colonne aggiunte dopo: un elemento mandato da una versione dell'app che non le conosce arriva senza,
   * e una colonna NOT NULL non può diventare NULL.
   */
  defaults?: Readonly<Record<string, unknown>>;
  /**
   * La tabella ha `origin_device` (tra le `columns`): NULL qui = "fatta su questo dispositivo", nel cloud l'id del
   * dispositivo che l'ha fatta. La traduce records.ts.
   */
  origin?: true;
  /**
   * Le modifiche non fanno partire un giro da sole (SyncContext.tsx): viaggiano col giro successivo (al massimo ogni
   * 5 minuti). Per le righe che cambiano di continuo, come i minuti di Tempo allo schermo ogni 30 s.
   */
  lazy?: true;
}

/** In ordine di dipendenza: al pull un elemento si applica dopo quelli a cui punta. */
export const SYNC_TABLES: readonly TableSpec[] = [
  {
    kind: "subject",
    table: "subjects",
    key: "id",
    columns: ["name", "created_at", "color", "mode", "work_minutes", "short_break_minutes", "long_break_minutes", "cycles_before_long_break", "archived_at", "study_days", "daily_goal_minutes", "allowed_apps"],
    refs: {},
    // migrazione 26: senza giorni = ogni giorno, senza obiettivo = 0; migrazione 38: nessuna app consentita
    defaults: { study_days: 0, daily_goal_minutes: 0, allowed_apps: "" },
  },
  {
    kind: "session",
    table: "study_sessions",
    key: "id",
    columns: ["subject_id", "started_at", "ended_at", "duration_seconds", "origin_device", "distraction_seconds", "distraction_json"],
    refs: { subject_id: { kind: "subject" } },
    origin: true,
    // migrazione 38: le versioni vecchie mandano sessioni senza Guardiano
    defaults: { distraction_seconds: 0, distraction_json: null },
  },
  { kind: "folder", table: "note_folders", key: "id", columns: ["parent_id", "name", "color", "icon", "created_at"], refs: { parent_id: { kind: "folder", nullable: true } } },
  {
    kind: "note",
    table: "notes",
    key: "id",
    // disk_path e synced_at descrivono la copia su disco di questo dispositivo: non viaggiano.
    columns: ["folder_id", "title", "tags", "starred", "created_at", "updated_at", "deleted_at", "font", "title_color"],
    refs: { folder_id: { kind: "folder", nullable: true } },
    localColumns: ["disk_path"],
  },
  {
    kind: "page",
    table: "note_pages",
    key: "id",
    columns: ["note_id", "position", "content", "ink", "background", "color", "pdf", "pdf_ink", "pins"],
    refs: { note_id: { kind: "note" } },
  },
  { kind: "attachment", table: "note_attachments", key: "id", columns: ["note_id", "name", "size", "created_at"], refs: { note_id: { kind: "note" } } },
  { kind: "collection", table: "note_collections", key: "id", columns: ["name", "icon", "color", "created_at", "deleted_at"], refs: {} },
  {
    kind: "field",
    table: "note_collection_fields",
    key: "id",
    columns: ["collection_id", "name", "type", "options", "position"],
    refs: { collection_id: { kind: "collection" } },
  },
  {
    kind: "row",
    table: "note_collection_rows",
    key: "id",
    columns: ["collection_id", "data", "position", "created_at", "updated_at", "deleted_at"],
    refs: { collection_id: { kind: "collection" } },
  },
  {
    kind: "view",
    table: "note_collection_views",
    key: "id",
    columns: ["collection_id", "name", "layout", "filter", "sort", "fields", "group_field"],
    refs: { collection_id: { kind: "collection" }, group_field: { kind: "field", nullable: true } },
  },
  {
    kind: "screen_usage",
    table: "screen_usage",
    key: "id",
    // Tempo allo schermo (widgets/screentime/): secondi per giorno, ora e app di ogni dispositivo. Mai titoli né siti.
    columns: ["origin_device", "device_kind", "day", "hour", "app_key", "app_label", "category", "seconds", "first_at", "last_at"],
    refs: {},
    origin: true,
    lazy: true,
  },
  // Calendario (widgets/calendar). Nei JSON degli elementi non ci sono id locali: `props` è indicizzato per
  // calendar_properties.uid (che viaggia come colonna), exdates/done/original_start sono istanti.
  {
    kind: "calendar_category",
    table: "calendar_categories",
    key: "id",
    columns: ["name", "color", "position", "created_at", "show_in_hourglass"],
    refs: {},
    // migrazione 37: una categoria di una versione vecchia arriva senza il flag della Clessidra (spento)
    defaults: { show_in_hourglass: 0 },
  },
  { kind: "calendar_property", table: "calendar_properties", key: "id", columns: ["uid", "name", "type", "options", "position"], refs: {} },
  {
    kind: "calendar_event",
    table: "calendar_events",
    key: "id",
    columns: ["kind", "title", "start_at", "end_at", "all_day", "category_id", "subject_id", "parent_id", "series_id", "original_start", "color", "repeat", "reminders", "props", "todos", "description", "done", "created_at", "updated_at", "plan_id", "plan_pinned", "plan_slot"],
    // categoria, materia, evento padre (sessione collegata), serie e piano possono sparire: l'elemento resta, senza
    refs: {
      category_id: { kind: "calendar_category", nullable: true },
      subject_id: { kind: "subject", nullable: true },
      parent_id: { kind: "calendar_event", nullable: true },
      series_id: { kind: "calendar_event", nullable: true },
      plan_id: { kind: "study_plan", nullable: true },
    },
    // migrazione 36: un elemento di una versione vecchia arriva senza piano (plan_id e plan_slot NULL), non fissato
    defaults: { reminders: "[]", props: "{}", todos: "[]", description: "", done: "[]", plan_pinned: 0 },
  },
  {
    kind: "calendar_note",
    table: "calendar_note_links",
    key: "id",
    columns: ["note_id", "day", "event_id", "created_at"],
    // senza la nota (o senza l'elemento, se era collegata a uno) il collegamento non ha senso
    refs: { note_id: { kind: "note" }, event_id: { kind: "calendar_event" } },
  },
  // Piani di preparazione agli esami (widgets/calendar/lib/planner.ts). Dopo calendar_event, a cui punta; le sessioni
  // (calendar_event.plan_id) puntano a lui: il riferimento circolare lo regge l'attesa dei riferimenti mancanti.
  // L'id globale non è casuale: "plan:<uid dell'esame>" (widgets/calendar/data/planRepository.ts), così due
  // dispositivi che creano lo stesso piano offline scrivono lo stesso elemento. `slots` non contiene id locali.
  {
    kind: "study_plan",
    table: "study_plans",
    key: "id",
    columns: ["exam_id", "subject_id", "target_minutes", "study_days", "daily_max_minutes", "light_last_day", "start_day", "slots", "created_at", "updated_at"],
    // senza l'esame (o la materia) il piano non ha senso
    refs: { exam_id: { kind: "calendar_event" }, subject_id: { kind: "subject" } },
    defaults: { study_days: 0, light_last_day: 1, slots: "[]" },
  },
  // Carrello (widgets/cart/). Nei JSON non ci sono id locali: `fields` ha gli uuid dei campi e `field_values` è
  // indicizzato con quelli. `request_id` (ponte del browser) non viaggia: ha un indice unico.
  {
    kind: "cart",
    table: "carts",
    key: "id",
    columns: ["name", "color", "position", "created_at", "fields"],
    refs: {},
    defaults: { color: "tinta1", position: 0, fields: "[]" },
  },
  {
    kind: "cart_item",
    table: "cart_items",
    key: "id",
    columns: ["cart_id", "name", "price_cents", "currency", "shop", "url", "quantity", "priority", "note", "field_values", "saved_at", "bought_at", "saved_price_cents", "saved_price_at", "price_read_at", "updated_at"],
    // un carrello eliminato altrove: il prodotto resta, in "Senza carrello"
    refs: { cart_id: { kind: "cart", nullable: true } },
    defaults: { currency: "EUR", shop: "", url: "", quantity: 1, priority: "media", note: "", field_values: "{}" },
  },
  // la foto a parte: cambiare un prezzo non rimanda anche lei (al massimo 200 KB in base64, il server ne ammette 2 MB)
  {
    kind: "cart_photo",
    table: "cart_photos",
    key: "id",
    columns: ["item_id", "data", "updated_at"],
    refs: { item_id: { kind: "cart_item" } },
  },
  { kind: "setting", table: "settings", key: "key", columns: ["value"], refs: {} },
];

const BY_KIND = new Map<SyncKind, TableSpec>(SYNC_TABLES.map((t) => [t.kind, t]));
const BY_TABLE = new Map<string, TableSpec>(SYNC_TABLES.map((t) => [t.table, t]));

export function specOf(kind: SyncKind): TableSpec {
  const spec = BY_KIND.get(kind);
  if (!spec) throw new Error(`Tipo non sincronizzato: ${kind}`);
  return spec;
}

/** La descrizione di una tabella SQLite, o null se non si sincronizza. */
export function specOfTable(table: string): TableSpec | null {
  return BY_TABLE.get(table) ?? null;
}

export function isSyncKind(value: unknown): value is SyncKind {
  return typeof value === "string" && BY_KIND.has(value as SyncKind);
}

/** Posizione nell'ordine di dipendenza (per ordinare gli elementi da applicare). */
export function kindOrder(kind: SyncKind): number {
  return SYNC_TABLES.findIndex((t) => t.kind === kind);
}
