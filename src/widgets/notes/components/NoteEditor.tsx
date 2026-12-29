import { Fragment, useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  MdAdd,
  MdArrowBack,
  MdArrowDownward,
  MdArrowUpward,
  MdChecklist,
  MdChevronLeft,
  MdChevronRight,
  MdClose,
  MdFormatBold,
  MdFormatClear,
  MdFormatColorReset,
  MdFormatColorText,
  MdFormatItalic,
  MdFormatListBulleted,
  MdFormatListNumbered,
  MdFormatStrikethrough,
  MdFormatUnderlined,
  MdDoneAll,
  MdHighlight,
  MdHorizontalRule,
  MdCode,
  MdKeyboard,
  MdLink,
  MdLooks3,
  MdLooksOne,
  MdLooksTwo,
  MdMoreHoriz,
  MdOutlineAttachFile,
  MdOutlineBookmarkAdd,
  MdOutlinePictureAsPdf,
  MdOutlineImage,
  MdOutlinePushPin,
  MdContentCopy,
  MdContentCut,
  MdContentPaste,
  MdDeleteOutline,
  MdEdit,
  MdOutlineBackspace,
  MdOutlineShapeLine,
  MdOutlineBorderColor,
  MdOutlineCalendarToday,
  MdOutlineEdit,
  MdOutlineFileUpload,
  MdOutlineGesture,
  MdOutlineLayers,
  MdOutlineStarBorder,
  MdOutlineTableChart,
  MdOutlineStorage,
  MdAlternateEmail,
  MdFormatQuote,
  MdTune,
  MdLinkOff,
  MdOutlineDescription,
  MdOutlineVerticalSplit,
  MdOutlineViewSidebar,
  MdRedo,
  MdRemove,
  MdStar,
  MdUndo,
} from "react-icons/md";
import { reportActionError } from "../../../core/activity/activityBus";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { useCompact } from "../../../core/layout/useCompact";
import { useBackHandler } from "../../../core/nav/backHandlers";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import ConfirmButton from "../../../ui/ConfirmButton";
import {
  addPage,
  deleteAttachment,
  deletePage,
  getPages,
  listAttachments,
  loadCodeDetect,
  loadInkShapes,
  reorderPages,
  saveCodeDetect,
  saveInkShapes,
  savePage,
  anchorCitations,
  setPageBackground,
  setPagePdf,
  insertPdfPage,
  updateNote,
  setPageColor,
  setPagesColor,
  type Attachment,
  type InkStroke,
  type NotePage,
  type NoteSummary,
  type PageBackground,
} from "../data/notesRepository";
import { ExportTooTallError, noteToMarkdown, renderNoteImage, renderNotePdf, saveBytes, saveMarkdownWithPdfs, saveText } from "../lib/exportNote";
import { fileErrorMessage, openFile } from "../data/filesApi";
import { attachmentAbsolutePath, removeAttachmentFile, slugify } from "../lib/vault";
import { BACKGROUND_OPTIONS } from "../lib/templates";
import { THEME_INK } from "../lib/ink";
import { CONTRAST_LARGE, TITLE_COLORS, isTitleColor } from "../lib/titleColor";
import { useTitleColor } from "../lib/useTitleColor";
import NumberField from "../../../ui/NumberField";
import PageThumb from "./PageThumb";
import { PAGE_COLORS, customPageColor, isPageColorKey } from "../lib/pageColor";
import {
  DEFAULT_SIZE,
  MARK_COLORS,
  MARK_THEME,
  NOTE_DEFAULT_FONTS,
  NOTE_FONTS,
  SIZE_MAX,
  SIZE_MIN,
  TEXT_COLORS,
  applyTextAttr,
  inHeading,
  textAttrAt,
  type NoteFont,
} from "../lib/textStyle";
import {
  applyTextColor,
  clearFormatting,
  currentBlock,
  currentFontSizePx,
  normalizeUrl,
  toggleChecklist,
  toggleCurrentCheck,
  topBlockKey,
} from "../lib/editorDom";
import { formatWhen, monthYear, sanitizeHtml, wordCount } from "../lib/html";
import { createHistory, type RecordMeta } from "../lib/history";
import {
  MARKER_SELECTOR,
  PDF_LINK_SELECTOR,
  copiedHtmlFor,
  createMarker,
  createPdfLink,
  defaultBookmarkName,
  editMarkerInHtml,
  editPin,
  freshMarkerIds,
  newBookmarkId,
  pdfLinkIds,
  prepareMarkers,
  readBookmarks,
  readMarker,
  writeMarker,
  type BookmarkData,
  type BookmarkPatch,
  type PagePin,
} from "../lib/bookmarks";
import { getTextOffsets, setTextOffsets, type TextOffsets } from "../lib/selectionOffsets";
import { duplicateBlock, moveBlock } from "../lib/blockActions";
import { caretCell, createTableElement, placeCaret } from "../lib/tableDom";
import { shortcutLabel, type ShortcutAction } from "../lib/shortcuts";
import { filterInsertItems, type InsertItem } from "../lib/insertItems";
import {
  ANCHOR_SELECTOR,
  anchorLabel,
  createAnchorRef,
  createNoteRef,
  readAnchors,
  unwrapAnchor,
  wrapAnchor,
  type LinkTarget,
  type NoteLinksApi,
} from "../lib/anchors";
import { getAnchorsState, loadAnchors, reloadAnchorsSoon, useAnchors } from "../lib/anchorsStore";
import AnchorCitations, { type CitingNote } from "./AnchorCitations";
import { ToolbarSettingsDialog } from "./ToolbarSettings";
import { TOOLBAR_GROUPS, parseHidden } from "../lib/toolbarConfig";
import { useSettings } from "../../../core/settings/useSettings";
import {
  ATTACHMENT_BLOCK_SELECTOR,
  createCodeBlock,
  createFileBlock,
  createImageBlock,
  createRowRef,
  createViewBlock,
  insertBlocks,
  caretAt,
  serializeEditor,
} from "../lib/blocks";
import { attachmentPlaces, type AttachmentPlace } from "../lib/attachmentPlaces";
import { AttachmentsGallery } from "./AttachmentsGallery";
import { detectCode } from "../lib/codeDetect";
import { normalizeLang, type CodeLang } from "../lib/codeLanguages";
import { rowTitle } from "../lib/collections";
import { createCollection, createView, fieldsOf, restoreRow, rowInfo, setCell, trashRow, useCollections } from "../lib/collectionsStore";
import type { CollectionLinks } from "../collections/CollectionView";
import RowCard from "../collections/RowCard";
import { attachmentUrl, imageSize, isImageName, IMAGE_EXTENSIONS } from "../lib/attachmentUrls";
import { MAX_FILE_BYTES, classifyFile, pastedImageName, readPaths, textFileToHtml, type IncomingFile } from "../lib/insertFiles";
import type { EditorApi, ScreenPoint, StoredFile } from "../lib/editorApi";
import DropOverlay, { type DropZone } from "./DropOverlay";
import FindBar from "./FindBar";
import InsertMenu from "./InsertMenu";
import type { InkTool } from "./InkLayer";
import PageSurface from "./PageSurface";
import PdfBlock, { PDF_ZOOM_MAX, PDF_ZOOM_MIN } from "./pdf/PdfBlock";
import { PDF_MAX_BYTES, isPdfName, newPdfInfo, pagesLabel, pdfPageCount, pdfThumbName, type PdfBlockInfo, type PdfInk } from "../lib/pdf/pdfData";
import { PdfOpenError } from "../lib/pdf/pdfDocument";
import { inspectPdf, type PdfInspection } from "../lib/pdf/pdfImport";
import PdfRangeDialog from "./pdf/PdfRangeDialog";
import BookmarkPopover from "./BookmarkPopover";
import PageMenu, { type PageMenuItem } from "./PageMenu";
import Crumbs, { type Crumb } from "./Crumbs";
import BottomSheet from "./BottomSheet";
import ToolButton from "./ToolButton";
import "./noteEditor.css";
import { modKeyLabel } from "../../../core/system/platform";
import { useFieldSizing } from "../lib/fieldSizing";

interface NoteEditorProps {
  note: NoteSummary;
  /** "Lavoro / Progetto Atlante" (vuota se la nota non è in una cartella). */
  pathLabel: string;
  /** Percorso mostrato in alto: cartelle (cliccabili) e titolo della nota. */
  crumbs: Crumb[];
  /** Mostra/nasconde la barra laterale (solo nel pannello principale). */
  onToggleSide?: () => void;
  sideOpen?: boolean;
  onChanged: () => void;
  onToggleStar: () => void;
  onTrash: () => void;
  /** Cambia quando una nota riceve nuovi allegati dall'esterno (trascinamento di file). */
  attachVersion: number;
  onAttachPaths: (noteId: number, paths: string[]) => void;
  /** Apre un'altra nota affiancata (solo nel pannello principale). */
  onSplit?: (noteId: number) => void;
  splitCandidates?: NoteSummary[];
  /** Pannello stretto (schermo diviso): niente colonna delle pagine. */
  compact?: boolean;
  onClosePane?: () => void;
  /** Telefono: il ← della barra in alto chiude la nota (torna all'elenco). */
  onClose?: () => void;
  /** Il riquadro si registra per scorciatoie e file trascinati (lib/editorApi.ts); null = si toglie. */
  registerEditor?: (api: EditorApi | null) => void;
  /** Copia i file nella cartella della nota e li aggiunge agli allegati; restituisce i nomi finali. */
  onStoreFiles: (noteId: number, files: IncomingFile[]) => Promise<StoredFile[]>;
  /** Copia un PDF (e la sua miniatura) nella cartella della nota, fuori dagli allegati; restituisce il nome finale. */
  onStorePdf?: (noteId: number, file: IncomingFile, thumbnail: Uint8Array | null) => Promise<string>;
  onOpenShortcuts?: () => void;
  /** Note e navigazione per raccolte, viste collegate e riferimenti @. */
  collections: CollectionLinks;
  /** Collegamenti @ a note e frasi: note (anche nel cestino), apertura e ripristino. */
  links: NoteLinksApi;
  /** Segno da raggiungere (pannello dei segni): un oggetto nuovo per ogni richiesta. */
  jumpTo?: { id: string; nonce: number } | null;
  /** Il segno di jumpTo è stato raggiunto (chi chiama può dimenticare la richiesta). */
  onJumped?: () => void;
}

/** Popover di un segno: nel testo o sulla pagina, con i suoi dati come sono adesso. */
interface BookmarkPop {
  place: "testo" | "pagina";
  pageId: number;
  data: BookmarkData;
  anchor: DOMRect;
  fresh: boolean;
}

function sameOffsets(a: TextOffsets | null, b: TextOffsets | null): boolean {
  return a === b || (a !== null && b !== null && a.start === b.start && a.end === b.end);
}

/** Stato di una pagina per la cronologia (lib/history.ts). */
interface PageSnapshot {
  pageId: number;
  html: string;
  ink: InkStroke[];
  pins: PagePin[];
  /** Inchiostro sopra le pagine di un blocco PDF. */
  pdfInk: PdfInk;
  color: string | null;
  background: PageBackground;
  selection: TextOffsets | null;
}

interface SlashState {
  /** Pagina in cui è stato aperto: cambiando pagina il menu non vale più. */
  pageIndex: number;
  query: string;
  left: number;
  top: number;
  active: number;
}

const FORMAT_COMMANDS: Partial<Record<ShortcutAction, string>> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strike: "strikeThrough",
  bullets: "insertUnorderedList",
  numbers: "insertOrderedList",
};

const HEADING_TAGS: Partial<Record<ShortcutAction, string>> = { h1: "h1", h2: "h2", h3: "h3", paragraph: "p" };

const INK_SIZES = [1, 2, 3, 5, 8];
// L'ultimo è l'inchiostro del tema: chiaro di notte, scuro di giorno (vedi THEME_INK).
const INK_COLORS = ["#6c8dff", "#f472b6", "#34d399", "#fbbf24", "#ef4444", "#a855f7", "#000000", "#ffffff", THEME_INK];

function NoteEditor({
  note,
  pathLabel,
  crumbs,
  onToggleSide,
  sideOpen = true,
  onChanged,
  onToggleStar,
  onTrash,
  attachVersion,
  onAttachPaths,
  onSplit,
  splitCandidates = [],
  compact = false,
  onClosePane,
  onClose,
  registerEditor,
  onStoreFiles,
  onStorePdf,
  onOpenShortcuts,
  collections,
  links,
  jumpTo = null,
  onJumped,
}: NoteEditorProps) {
  const [title, setTitle] = useState(note.title);
  const [pages, setPages] = useState<NotePage[]>([]);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<"text" | "ink">("text");
  const [tool, setTool] = useState<InkTool>("pen");
  const [color, setColor] = useState(INK_COLORS[0]);
  const [size, setSize] = useState(2);
  const [shapes, setShapes] = useState(true);
  const [zoom, setZoom] = useState(100);
  /** Zoom dei blocchi PDF (100 = adatta larghezza), separato da quello delle pagine di testo. */
  const [pdfZoom, setPdfZoom] = useState(100);
  /** Il contenitore che scorre: il blocco PDF ci disegna solo le pagine vicine. */
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [block, setBlock] = useState("p");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(note.updatedAt);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  /** Pulsante dell'avviso (es. "Converti in codice"); null = avviso semplice. */
  const [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null);
  /** Riconoscimento del codice incollato (opzione nel menu "⋯"). */
  const [codeDetectOn, setCodeDetectOn] = useState(true);
  /** Ctrl+Shift+V appena premuto: il prossimo incolla è sempre testo semplice. */
  const plainPaste = useRef(false);
  /** Durante una trasformazione a più passi i singoli input non entrano in cronologia (una voce sola). */
  const silentInput = useRef(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fontSize, setFontSize] = useState(15);
  /** Colore libero del testo (l'ultimo scelto nel selettore). */
  const [textColor, setTextColor] = useState("#e03131");
  /** Font, colore ed evidenziatore sotto il cursore ("" = quello del tema). */
  const [fontKey, setFontKey] = useState("");
  const [colorKey, setColorKey] = useState("");
  const [inTitle, setInTitle] = useState(false);
  const [noteFont, setNoteFont] = useState<NoteFont | null>(note.font);
  /** Colore del titolo (null = quello del tema) e se adesso è corretto per il contrasto. */
  const [titleColor, setTitleColor] = useState<string | null>(note.titleColor);
  const [titleAdjusted, setTitleAdjusted] = useState(false);
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  // il titolo va a capo: su Safari prima della 26 field-sizing non c'è e il textarea resterebbe di una riga
  useFieldSizing(titleInputRef, title, "height");
  /** Colore del titolo ancora da scrivere nel DB (lo scrive flush, anche uscendo dall'editor). */
  const titleColorDirty = useRef(false);
  const titleColorRef = useLatestRef(titleColor);
  // Il titolo sta solo sulla prima pagina: si ricolora quando torna visibile o cambia lo sfondo della pagina.
  useTitleColor(titleInputRef, titleColor, CONTRAST_LARGE, [index, ready, pages[0]?.color, pages[0]?.background], setTitleAdjusted);
  // "format", "insert" e "note" sono i fogli del telefono (Aa, + e ⋯); gli altri sono i menu del desktop, che sul
  // telefono si aprono anch'essi come fogli
  const [menu, setMenu] = useState<
    "export" | "split" | "color" | "mark" | "more" | "pages" | "views" | "format" | "insert" | "note" | "page" | "attachments" | null
  >(null);
  /** Telefono (core/layout/useCompact.ts): barra in alto ridotta, una riga di strumenti in basso, fogli dal basso. */
  const phone = useCompact();
  /** Grassetto e corsivo sotto il cursore (lo stato dei pulsanti B e I del telefono). */
  const [boldOn, setBoldOn] = useState(false);
  const [italicOn, setItalicOn] = useState(false);
  const store = useCollections();
  // Indice delle frasi collegabili (menu "@", etichette): caricato una volta, poi segue i salvataggi.
  const anchorsState = useAnchors();
  useEffect(() => {
    if (!getAnchorsState().loaded) void loadAnchors();
  }, []);
  /** Collegamento a una nota nel cestino (o a una frase di una nota nel cestino): riquadro con "Ripristina". */
  const [goneLink, setGoneLink] = useState<{ noteId: number; title: string; phrase: boolean } | null>(null);
  // Barra degli strumenti: comandi nascosti su questo dispositivo (lib/toolbarConfig.ts) e il riquadro per sceglierli.
  const { settings: appSettings } = useSettings();
  const hiddenTools = parseHidden(appSettings.notesToolbarHidden);
  const [toolbarSetup, setToolbarSetup] = useState(false);
  const [toolbarMenu, setToolbarMenu] = useState<{ x: number; y: number } | null>(null);
  /** Riquadro "Citata in" di una frase collegabile (passaggio del mouse o tasto destro). */
  const [citePop, setCitePop] = useState<{ id: string; rect: DOMRect; notes: CitingNote[] | null } | null>(null);
  const citeTimer = useRef<number | undefined>(undefined);
  const citeHoverId = useRef<string | null>(null);
  const citeInside = useRef(false);
  const [mentionState, setMention] = useState<SlashState | null>(null);
  /** Riga aperta da un riferimento @ (scheda della riga). */
  const [refRow, setRefRow] = useState<number | null>(null);
  const zoomRef = useLatestRef(zoom);
  const [lightExport, setLightExport] = useState(true);
  /** Esportazione: i segni si vedono sulle pagine (nel PDF diventano comunque i suoi segnalibri). */
  const [exportMarks, setExportMarks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [splitQuery, setSplitQuery] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  /** File trascinati sopra la pagina: zona sotto il puntatore e quanti sono. */
  const [dropDrag, setDropDrag] = useState<{ zone: DropZone; count: number } | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const [slashState, setSlash] = useState<SlashState | null>(null);
  const slash = slashState && slashState.pageIndex === index ? slashState : null;
  const mention = mentionState && mentionState.pageIndex === index ? mentionState : null;
  // Cronologia della nota: una per editor (cambiando nota l'editor si ricrea e la cronologia riparte).
  const [history] = useState(() => createHistory<PageSnapshot>({ now: () => Date.now() }));
  

  // pagesRef rispecchia SEMPRE `pages` in modo sincrono: i salvataggi con
  // debounce e il flush allo smontaggio leggono da qui, mai da uno state vecchio.
  const pagesRef = useRef<NotePage[]>([]);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRange = useRef<Range | null>(null);
  const dirtyPages = useRef(new Set<number>());
  const titleDirty = useRef(false);
  const timer = useRef<number | null>(null);
  const titleRef = useLatestRef(title);
  /** Cursore prima dell'ultima modifica (la voce della cronologia lo rimette). */
  const lastSelection = useRef<TextOffsets | null>(null);
  /** Cursore da rimettere quando la pagina giusta sarà aperta (annulla su un'altra pagina). */
  const pendingSelection = useRef<{ pageId: number; selection: TextOffsets | null } | null>(null);
  /** True mentre gira un comando della barra: la modifica non è "digitazione". */
  const commandActive = useRef(false);
  // Il menu "/" si aggiorna anche quando si sposta il cursore (selectionchange).
  const slashCheckRef = useLatestRef(checkSlash);

  useEffect(() => {
    const onSelection = () => {
      const root = editorRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return;
      savedRange.current = range.cloneRange();
      lastSelection.current = getTextOffsets(root);
      const px = currentFontSizePx(root, zoomRef.current / 100);
      if (px) setFontSize(px);
      setFontKey(textAttrAt(root, "data-font") ?? "");
      setColorKey(textAttrAt(root, "data-color") ?? "");
      setInTitle(inHeading(root));
      setBoldOn(document.queryCommandState("bold"));
      setItalicOn(document.queryCommandState("italic"));
      slashCheckRef.current(false);
    };
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
  }, [zoomRef, slashCheckRef]);

  // Cambiando pagina l'editor viene ricreato: la vecchia selezione non vale più.
  useEffect(() => {
    savedRange.current = null;
    lastSelection.current = null;
  }, [index]);

  // Dopo un annulla su un'altra pagina: la pagina è stata aperta, si rimette il cursore.
  useEffect(() => {
    const pending = pendingSelection.current;
    const el = editorRef.current;
    if (!pending || !el || pagesRef.current[index]?.id !== pending.pageId) return;
    pendingSelection.current = null;
    if (pending.selection) {
      el.focus();
      setTextOffsets(el, pending.selection);
    }
  }, [index, ready]);

  useEffect(() => {
    let cancelled = false;
    getPages(note.id)
      .then((loaded) => {
        if (cancelled) return;
        pagesRef.current = loaded;
        setPages(loaded);
        setReady(true);
      })
      .catch((error) => {
        console.error("Errore nel caricamento delle pagine:", error);
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [note.id]);

  useEffect(() => {
    let cancelled = false;
    listAttachments(note.id)
      .then((list) => {
        if (!cancelled) setAttachments(list);
      })
      .catch((error) => {
        console.error("Errore nel caricamento degli allegati:", error);
        if (!cancelled) setToast("Impossibile caricare gli allegati");
      });
    return () => {
      cancelled = true;
    };
  }, [note.id, attachVersion]);

  const flush = useCallback(async () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const ids = [...dirtyPages.current];
    dirtyPages.current.clear();
    const saveTitle = titleDirty.current;
    titleDirty.current = false;
    const saveColor = titleColorDirty.current;
    titleColorDirty.current = false;
    if (ids.length === 0 && !saveTitle && !saveColor) return;
    try {
      if (saveTitle || saveColor) {
        await updateNote(note.id, {
          ...(saveTitle ? { title: titleRef.current } : {}),
          ...(saveColor ? { titleColor: titleColorRef.current } : {}),
        });
      }
      for (const id of ids) {
        const page = pagesRef.current.find((p) => p.id === id);
        if (page) await savePage(page.id, note.id, page.content, page.ink, page.pins, page.pdfInk);
      }
      if (ids.length > 0) reloadAnchorsSoon();
      setSavedAt(Date.now());
      setSaving(false);
      onChanged();
    } catch (error) {
      console.error("Errore nel salvataggio della nota:", error);
      // Restano "da salvare": la prossima modifica riprova a scriverle.
      for (const id of ids) dirtyPages.current.add(id);
      if (saveTitle) titleDirty.current = true;
      if (saveColor) titleColorDirty.current = true;
      setToast("Salvataggio non riuscito");
    }
  }, [note.id, onChanged, titleRef, titleColorRef]);

  const flushRef = useLatestRef(flush);

  // Uscendo dall'editor si scrive subito quello che è in sospeso. Anche quando l'app va in sfondo: su Android
  // potrebbe non tornare più (processo chiuso per memoria), e i 700 ms del debounce non arriverebbero.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) void flushRef.current();
    };
    const onPageHide = () => void flushRef.current();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      void flushRef.current();
    };
  }, [flushRef]);

  const schedule = useCallback(() => {
    setSaving(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 700);
  }, [flushRef]);

  function snapshotOf(p: NotePage): PageSnapshot {
    return {
      pageId: p.id,
      html: p.content,
      ink: p.ink,
      pins: p.pins,
      pdfInk: p.pdfInk,
      color: p.color,
      background: p.background,
      selection: p.id === pagesRef.current[index]?.id ? lastSelection.current : null,
    };
  }

  /** Stato attuale di una pagina (va in "ripeti" quando si annulla). */
  function liveSnapshot(pageId: number): PageSnapshot | null {
    const p = pagesRef.current.find((x) => x.id === pageId);
    if (!p) return null;
    const isOpen = p.id === pagesRef.current[index]?.id && editorRef.current;
    return { ...snapshotOf(p), selection: isOpen ? getTextOffsets(editorRef.current!) ?? lastSelection.current : null };
  }

  /** Modifica di testo o inchiostro: prima entra nella cronologia lo stato di adesso. */
  function patchPage(id: number, patch: Partial<Pick<NotePage, "content" | "ink" | "pins" | "pdfInk">>, meta: RecordMeta = { kind: "other" }) {
    const prev = pagesRef.current.find((p) => p.id === id);
    if (!prev) return;
    const changed =
      (patch.content !== undefined && patch.content !== prev.content) ||
      (patch.ink !== undefined && patch.ink !== prev.ink) ||
      (patch.pins !== undefined && patch.pins !== prev.pins) ||
      (patch.pdfInk !== undefined && patch.pdfInk !== prev.pdfInk);
    if (!changed) return;
    history.record(snapshotOf(prev), meta);
    const next = pagesRef.current.map((p) => (p.id === id ? { ...p, ...patch } : p));
    pagesRef.current = next;
    setPages(next);
    dirtyPages.current.add(id);
    schedule();
    if (patch.content !== undefined) checkRemovedPdfLinks(prev.content, patch.content);
  }

  function showToast(text: string) {
    setToastAction(null);
    setToast(text);
  }

  /** Avviso con un pulsante: resta qualche secondo in più, sparisce se si continua a scrivere. */
  function showSuggestion(text: string, label: string, run: () => void) {
    setToastAction({ label, run });
    setToast(text);
  }

  // Un solo timer: un avviso nuovo non viene chiuso da quello del precedente.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => {
        setToast(null);
        setToastAction(null);
      },
      toastAction ? 6000 : 2200
    );
    return () => window.clearTimeout(timer);
  }, [toast, toastAction]);

  // Esc chiude il menu o il foglio aperto; sul telefono così lo chiude anche l'indietro (core/nav/overlays.ts).
  useEffect(() => {
    if (menu === null) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  // Telefono: l'indietro esce dalla scrittura a mano prima di chiudere la nota.
  useBackHandler(phone && mode === "ink", () => setMode("text"));

  // Telefono: con un foglio aperto il testo resta selezionato ma non chiede la tastiera (Android la riaprirebbe al
  // tocco su un pulsante, coprendo il foglio); chiuso il foglio si torna a scrivere.
  useEffect(() => {
    const el = editorRef.current;
    if (!phone || !el) return;
    if (menu !== null || linkOpen) el.inputMode = "none";
    else el.removeAttribute("inputmode");
  }, [phone, menu, linkOpen, index, ready]);

  // Telefono: aprendo la tastiera la pagina si accorcia; il cursore deve restare in vista sopra la riga di strumenti.
  useEffect(() => {
    const wrap = scrollWrapRef.current;
    if (!phone || !wrap) return;
    const observer = new ResizeObserver(() => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || document.activeElement !== el) return;
      const caret = sel.getRangeAt(0).getBoundingClientRect();
      const box = wrap.getBoundingClientRect();
      if (caret.height === 0) return;
      const scroller = wrap.querySelector<HTMLElement>(".nq-scroll");
      if (caret.bottom > box.bottom - 16) scroller?.scrollBy({ top: caret.bottom - box.bottom + 48 });
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [phone, ready]);

  /** Azione dell'utente: se fallisce lo dice con un avviso (dettagli in console). */
  async function attempt(failure: string, action: () => Promise<void>) {
    try {
      await action();
    } catch (error) {
      reportActionError(`${failure}:`, error);
      showToast(failure);
    }
  }

  const page = pages[index] ?? null;

  // ---------------- Comandi testo ----------------

  function commitEditor() {
    const el = editorRef.current;
    if (el && page) patchPage(page.id, { content: serializeEditor(el) });
  }

  /** Comando del browser sul testo: è una voce sola nella cronologia, non digitazione. */
  function exec(command: string, value?: string) {
    const el = editorRef.current;
    if (!el || mode !== "text") return;
    el.focus();
    commandActive.current = true;
    try {
      document.execCommand(command, false, value);
    } finally {
      commandActive.current = false;
    }
    commitEditor();
  }

  /** Testo scritto nella pagina: si unisce alla voce precedente se si continua nello stesso blocco. */
  function handleTyping(html: string) {
    if (!page || silentInput.current) return;
    // Si continua a scrivere: il suggerimento "Converti in codice" non serve più.
    if (toastAction && !commandActive.current) {
      setToast(null);
      setToastAction(null);
    }
    const meta: RecordMeta = commandActive.current ? { kind: "other" } : { kind: "typing", blockKey: topBlockKey(editorRef.current) };
    patchPage(page.id, { content: html }, meta);
  }

  function handleChecklist() {
    const el = editorRef.current;
    if (!el || mode !== "text") return;
    el.focus();
    if (toggleChecklist(el)) commitEditor();
  }

  function withSelection(action: (root: HTMLElement) => boolean) {
  const el = editorRef.current;
  if (!el || mode !== "text") return;
  el.focus();
  const sel = window.getSelection();
  if (savedRange.current && sel) {
    sel.removeAllRanges();
    sel.addRange(savedRange.current);
  }
  commandActive.current = true;
  let done = false;
  try {
    done = action(el);
  } finally {
    commandActive.current = false;
  }
  if (done) commitEditor();
}

  /** Dimensione 12–40 px (la normale, 15, non lascia attributi). */
  function handleFontSize(px: number) {
    const value = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(px)));
    setFontSize(value);
    withSelection((root) => applyTextAttr(root, "data-size", value === DEFAULT_SIZE ? null : String(value)));
  }

  /** Font della selezione: "" = quello del tema (o della nota). */
  function handleFont(key: string) {
    setFontKey(key);
    withSelection((root) => applyTextAttr(root, "data-font", key || null));
  }

  /** Colore della palette (null = colore del tema). */
  function handleTextColor(key: string | null) {
    setMenu(null);
    setColorKey(key ?? "");
    withSelection((root) => applyTextAttr(root, "data-color", key));
  }

  /** Colore libero scelto col selettore. */
  function handleCustomTextColor(color: string) {
    setTextColor(color);
    withSelection((root) => applyTextColor(root, color));
  }

  /** Evidenziatore: chiave della palette, "tema", o null per toglierlo. */
  function handleMark(key: string | null) {
    setMenu(null);
    withSelection((root) => applyTextAttr(root, "data-mark", key));
  }

  /**
   * Colore del titolo: si vede subito e si salva col resto della nota (il selettore libero manda
   * un evento a ogni spostamento del cursore, non serve scrivere ognuno).
   */
  function changeTitleColor(color: string | null) {
    setTitleColor(color);
    titleColorDirty.current = true;
    schedule();
  }

  async function changeNoteFont(font: NoteFont | null) {
    setNoteFont(font);
    await attempt("Impossibile cambiare il font della nota", async () => {
      await updateNote(note.id, { font });
      onChanged();
    });
  }

/** "Applica a tutte le pagine": una sola voce nella cronologia per tutte le pagine cambiate. */
async function applyColorToAll() {
  if (!page) return;
  const color = page.color;
  const group = Date.now();
  const changed = pagesRef.current.filter((p) => p.color !== color);
  if (changed.length === 0) {
    showToast("Tutte le pagine hanno già questo colore");
    return;
  }
  for (const p of changed) history.record(snapshotOf(p), { kind: "other", group });
  const next = pagesRef.current.map((p) => ({ ...p, color }));
  pagesRef.current = next;
  setPages(next);
  await attempt("Impossibile applicare il colore alle pagine", async () => {
    await setPagesColor(note.id, color);
    setSavedAt(Date.now());
    showToast("Colore applicato a tutte le pagine");
    onChanged();
  });
}

async function changePageColor(color: string | null) {
  if (!page || page.color === color) return;
  history.record(snapshotOf(page), { kind: "other" });
  const next = pagesRef.current.map((p) => (p.id === page.id ? { ...p, color } : p));
  pagesRef.current = next;
  setPages(next);
  await attempt("Impossibile cambiare il colore della pagina", async () => {
    await setPageColor(page.id, note.id, color);
    setSavedAt(Date.now());
    onChanged();
  });
}

  function handleBlockChange(value: string) {
    setBlock(value);
    exec("formatBlock", `<${value}>`);
  }

  function openLink() {
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    savedRange.current =
      range && editorRef.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
    setLinkUrl("");
    setLinkOpen(true);
  }

  function applyLink() {
    const url = normalizeUrl(linkUrl);
    setLinkOpen(false);
    const el = editorRef.current;
    if (!url || !el) return;
    el.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    if (sel && sel.isCollapsed) {
      const safe = url.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      document.execCommand("insertHTML", false, `<a href="${safe.replace(/"/g, "&quot;")}">${safe}</a>`);
    } else {
      document.execCommand("createLink", false, url);
    }
    commitEditor();
  }

  /** Rimette una pagina com'era (testo, inchiostro, colore, sfondo, cursore) e la salva. */
  function applySnapshot(snap: PageSnapshot, navigate: boolean) {
    const prev = pagesRef.current.find((p) => p.id === snap.pageId);
    if (!prev) return;
    const next = pagesRef.current.map((p) =>
      p.id === snap.pageId ? { ...p, content: snap.html, ink: snap.ink, pins: snap.pins, pdfInk: snap.pdfInk, color: snap.color, background: snap.background } : p
    );
    pagesRef.current = next;
    setPages(next);
    dirtyPages.current.add(snap.pageId);
    schedule();
    if (prev.color !== snap.color) {
      void attempt("Impossibile ripristinare il colore della pagina", () => setPageColor(snap.pageId, note.id, snap.color));
    }
    if (prev.background !== snap.background) {
      void attempt("Impossibile ripristinare lo sfondo della pagina", () => setPageBackground(snap.pageId, note.id, snap.background));
    }
    const target = next.findIndex((p) => p.id === snap.pageId);
    const el = editorRef.current;
    if (target === index && el) {
      // PageSurface non è controllato da React: l'HTML si riscrive a mano.
      el.innerHTML = sanitizeHtml(snap.html) || "<p><br></p>";
      lastSelection.current = snap.selection;
      if (snap.selection && mode === "text") {
        el.focus();
        setTextOffsets(el, snap.selection);
      }
    } else if (navigate) {
      pendingSelection.current = { pageId: snap.pageId, selection: snap.selection };
      setIndex(target);
    }
  }

  /** Applica una voce (o un gruppo): si va alla pagina toccata solo se quella aperta non c'entra. */
  function applySnapshots(list: PageSnapshot[]) {
    const openId = pagesRef.current[index]?.id;
    const touchesOpen = list.some((snap) => snap.pageId === openId);
    list.forEach((snap, i) => applySnapshot(snap, !touchesOpen && i === 0));
  }

  function handleUndo() {
    const snaps = history.undo(liveSnapshot);
    if (snaps.length > 0) applySnapshots(snaps);
    else showToast("Niente da annullare");
  }

  function handleRedo() {
    const snaps = history.redo(liveSnapshot);
    if (snaps.length > 0) applySnapshots(snaps);
    else showToast("Niente da ripetere");
  }

  /** Blocco di codice dove sta il cursore; il cursore va dentro il blocco. */
  function insertCodeBlock(lang: CodeLang = "plaintext", text = "") {
    const el = editorRef.current;
    if (!el || mode !== "text") return;
    const at = insertionPoint();
    el.focus({ preventScroll: true });
    insertBlocks(el, at && el.contains(at.startContainer) ? at : null, [createCodeBlock(lang, text, true)]);
    commitEditor();
  }

  /**
   * Il testo appena incollato (da `start` a `end` nel testo della pagina) diventa un blocco di
   * codice. È una modifica a parte: Ctrl+Z torna al testo incollato normale.
   */
  function convertPastedToCode(start: number, end: number, lang: CodeLang, text: string) {
    setToast(null);
    setToastAction(null);
    const el = editorRef.current;
    if (!el || mode !== "text") return;
    el.focus({ preventScroll: true });
    setTextOffsets(el, { start, end });
    const sel = window.getSelection();
    const squash = (s: string) => s.replace(/\s+/g, "");
    if (!sel || sel.rangeCount === 0 || squash(sel.getRangeAt(0).toString()) !== squash(text)) {
      showToast("Il testo è cambiato: non si può più convertire");
      return;
    }
    commandActive.current = true;
    try {
      document.execCommand("delete");
    } finally {
      commandActive.current = false;
    }
    const at = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    insertBlocks(el, at, [createCodeBlock(lang, text, true)]);
    commitEditor();
  }

  /** Tabella 3×3 con intestazione dove sta il cursore (dopo il paragrafo, o al suo posto se è vuoto). */
  function insertTable() {
    const el = editorRef.current;
    if (!el || mode !== "text") return;
    const at = insertionPoint();
    el.focus({ preventScroll: true });
    const table = createTableElement(3, 3);
    insertBlocks(el, at && el.contains(at.startContainer) ? at : null, [table]);
    const first = table.querySelector<HTMLElement>("th, td");
    if (first) placeCaret(first, false);
    commitEditor();
  }

  // Riconoscimento del codice incollato, e Ctrl+Shift+V (incolla sempre come testo semplice).
  useEffect(() => {
    let alive = true;
    loadCodeDetect()
      .then((on) => {
        if (alive) setCodeDetectOn(on);
      })
      .catch((err) => console.error("Riconoscimento del codice: lettura non riuscita", err));
    let timer: number | undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v") {
        plainPaste.current = true;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => (plainPaste.current = false), 500);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  function toggleCodeDetect() {
    const next = !codeDetectOn;
    setCodeDetectOn(next);
    saveCodeDetect(next).catch((err) => console.error("Riconoscimento del codice: salvataggio non riuscito", err));
  }

  // Forme automatiche: la scelta resta tra un'apertura e l'altra.
  useEffect(() => {
    let alive = true;
    loadInkShapes()
      .then((on) => {
        if (alive) setShapes(on);
      })
      .catch((err) => console.error("Forme automatiche: lettura non riuscita", err));
    return () => {
      alive = false;
    };
  }, []);

  function toggleShapes() {
    const next = !shapes;
    setShapes(next);
    saveInkShapes(next).catch((err) => console.error("Forme automatiche: salvataggio non riuscito", err));
  }

  /** Inchiostro su una pagina di un blocco PDF: separato dal PDF, per numero di pagina. */
  function handlePdfInk(pageNumber: number, strokes: InkStroke[]) {
    const current = page ? pagesRef.current.find((p) => p.id === page.id) : undefined;
    if (!current) return;
    const next: PdfInk = { ...current.pdfInk };
    if (strokes.length > 0) next[String(pageNumber)] = strokes;
    else delete next[String(pageNumber)];
    patchPage(current.id, { pdfInk: next });
  }

  /**
   * "Nella nota" dal testo selezionato in un PDF: la citazione va in fondo alla pagina di testo più vicina prima del
   * blocco (o dopo, se prima non ce ne sono), con il nome del PDF, la pagina e il collegamento al blocco.
   */
  function quoteFromPdf(text: string, pageNumber: number) {
    const list = pagesRef.current;
    const info = list[index]?.pdf;
    if (!info) return;
    let target = -1;
    for (let i = index - 1; i >= 0 && target < 0; i--) if (!list[i].pdf) target = i;
    for (let i = index + 1; i < list.length && target < 0; i++) if (!list[i].pdf) target = i;
    if (target < 0) {
      showToast("Aggiungi una pagina di testo alla nota per copiarci il testo");
      return;
    }
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const link = createPdfLink({ id: info.id, name: info.name, pages: pdfPageCount(info), file: info.file });
    const html =
      `<p><i>«${esc(text)}»</i></p>` + `<p>— ${esc(info.name)}, pag. ${pageNumber} ${link.outerHTML}</p>`;
    const p = list[target];
    // Una pagina vuota (<p><br></p>) si sostituisce invece di lasciare la riga vuota sopra.
    const base = p.content.trim() === "<p><br></p>" ? "" : p.content;
    patchPage(p.id, { content: base + html });
    showToast(`Copiato in fondo alla pagina ${target + 1} della nota`);
  }

  /** Dati del blocco PDF (dimensioni lette, colori invertiti): si salvano subito, fuori dalla cronologia. */
  function handlePdfInfo(pageId: number, info: PdfBlockInfo) {
    const next = pagesRef.current.map((p) => (p.id === pageId ? { ...p, pdf: info } : p));
    pagesRef.current = next;
    setPages(next);
    // non `attempt`: succede anche da solo, all'apertura del PDF
    setPagePdf(pageId, info).catch((error) => {
      console.error("Impossibile salvare i dati del PDF:", error);
      showToast("Impossibile salvare i dati del PDF");
    });
  }

  function handleInk(strokes: InkStroke[]) {
    if (!page) return;
    patchPage(page.id, { ink: strokes });
  }

  /** Azioni sul blocco sotto il cursore (duplica, sposta, spunta). */
  function blockAction(action: (root: HTMLElement) => boolean): boolean {
    const el = editorRef.current;
    if (!el || mode !== "text") return false;
    if (action(el)) commitEditor();
    return true;
  }

  // ---------------- Segni (lib/bookmarks.ts) ----------------

  const [bmPop, setBmPop] = useState<BookmarkPop | null>(null);
  /** Menu del tasto destro: dove, e il segno sotto il puntatore (id) se c'era. */
  const [pageMenu, setPageMenu] = useState<{
    x: number;
    y: number;
    marker: string | null;
    pdfLink: string | null;
    hasSelection: boolean;
    /** La frase collegabile dove sta il cursore. */
    anchor: string | null;
  } | null>(
    null
  );
  /** Segno da mostrare appena la sua pagina è aperta (pannello, segno dopo/prima). */
  const pendingJump = useRef<string | null>(null);
  /** Ultimo segno raggiunto e il cursore di allora: "segno dopo/prima" riparte da lì. */
  const lastJump = useRef<{ id: string; pageId: number; at: TextOffsets | null } | null>(null);

  function markerEl(id: string): HTMLElement | null {
    return editorRef.current?.querySelector<HTMLElement>(`span[data-bm="${id}"], span[data-pdf="${id}"]`) ?? null;
  }

  /** Il testo è cambiato per un segno. `live` = colore libero trascinato: una voce sola nella cronologia. */
  function commitBookmark(live: string | null = null) {
    const el = editorRef.current;
    if (el && page) patchPage(page.id, { content: serializeEditor(el) }, live ? { kind: "typing", blockKey: `bm-${live}` } : { kind: "other" });
  }

  function caretAfterMarker(el: HTMLElement) {
    const root = editorRef.current;
    const sel = window.getSelection();
    if (!root || !sel) return;
    root.focus({ preventScroll: true });
    const range = document.createRange();
    range.setStartAfter(el);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function openMarkerPopover(el: HTMLElement, fresh: boolean) {
    const data = readMarker(el);
    if (!data || !page) return;
    setPageMenu(null);
    setBmPop({ place: "testo", pageId: page.id, data, anchor: el.getBoundingClientRect(), fresh });
  }

  /**
   * Mette un pezzo unico (segno, collegamento a un PDF) nel punto `at` del testo. Nel codice e nelle
   * didascalie no: va in una riga nuova sopra il blocco ("codice" / "blocco" = è stato spostato lì).
   */
  function placeInText(root: HTMLElement, el: HTMLElement, at: Range | null): "codice" | "blocco" | null {
    const node = at ? at.startContainer : null;
    const inside = node ? (node instanceof Element ? node : node.parentElement) : null;
    const blocked = inside?.closest<HTMLElement>("[data-block], figcaption") ?? null;
    if (blocked && root.contains(blocked)) {
      let top: HTMLElement = blocked;
      while (top.parentElement && top.parentElement !== root) top = top.parentElement;
      const line = document.createElement("p");
      line.append(el, document.createElement("br"));
      top.before(line);
      return top.matches('[data-block="code"]') ? "codice" : "blocco";
    }
    if (at && root.contains(at.startContainer)) {
      at.collapse(true);
      at.insertNode(el);
    } else {
      // Nessun cursore nella pagina: all'inizio della prima riga.
      const first = root.firstElementChild ?? root;
      first.insertBefore(el, first.firstChild);
    }
    return null;
  }

  /** La riga di testo che contiene il segno (paragrafo, titolo, voce di lista, cella). */
  function lineOf(el: HTMLElement): HTMLElement {
    return el.parentElement?.closest<HTMLElement>("p, h1, h2, h3, li, td, th") ?? el.parentElement ?? editorRef.current ?? el;
  }

  /**
   * Un segno dove sta il cursore. Nel codice e nelle didascalie no (il codice è solo testo):
   * va in una riga nuova subito sopra il blocco. In modalità penna si passa allo strumento "segno".
   */
  function insertBookmark() {
    if (page?.pdf) {
      showToast("Sulle pagine PDF i segni non si mettono: usa la scrittura a mano");
      return;
    }
    if (mode === "ink") {
      setTool("pin");
      showToast("Clicca sulla pagina dove vuoi il segno");
      return;
    }
    const root = editorRef.current;
    if (!root || !page) return;
    const at = insertionPoint();
    root.focus({ preventScroll: true });
    const marker = createMarker({ id: newBookmarkId(), name: "Segno", kind: "bookmark", color: null });
    const moved = placeInText(root, marker, at);
    if (moved) showToast(moved === "codice" ? "Nel codice non si possono mettere segni: l'ho messo sopra il blocco" : "Il segno è sopra il blocco");
    const line = lineOf(marker);
    const after = document.createRange();
    after.setStartAfter(marker);
    after.setEnd(line, line.childNodes.length);
    const before = document.createRange();
    before.setStart(line, 0);
    before.setEndBefore(marker);
    writeMarker(marker, { name: defaultBookmarkName(after.toString(), before.toString()), kind: "bookmark", color: null });
    caretAfterMarker(marker);
    commitBookmark();
    openMarkerPopover(marker, true);
  }

  /** Nome, tipo o colore cambiati nel popover. */
  function changeBookmark(patch: BookmarkPatch, live = false) {
    if (!bmPop || !page || bmPop.pageId !== page.id) return;
    const id = bmPop.data.id;
    if (bmPop.place === "testo") {
      const el = markerEl(id);
      if (!el) {
        setBmPop(null);
        return;
      }
      writeMarker(el, { ...bmPop.data, ...patch });
      commitBookmark(live ? id : null);
      const data = readMarker(el);
      if (data) setBmPop({ ...bmPop, data, fresh: false });
      return;
    }
    const current = pagesRef.current.find((p) => p.id === page.id);
    const pins = current ? editPin(current.pins, id, patch) : null;
    if (!pins) return;
    patchPage(page.id, { pins }, live ? { kind: "typing", blockKey: `bm-${id}` } : { kind: "other" });
    const data = pins.find((p) => p.id === id);
    if (data) setBmPop({ ...bmPop, data, fresh: false });
  }

  function deleteBookmark(place: "testo" | "pagina", id: string) {
    if (!page) return;
    if (place === "testo") {
      const el = markerEl(id);
      if (!el) return;
      const sel = window.getSelection();
      const range = document.createRange();
      range.setStartBefore(el);
      range.collapse(true);
      el.remove();
      editorRef.current?.focus({ preventScroll: true });
      sel?.removeAllRanges();
      sel?.addRange(range);
      commitBookmark();
    } else {
      const current = pagesRef.current.find((p) => p.id === page.id);
      const pins = current ? editPin(current.pins, id, "delete") : null;
      if (pins) patchPage(page.id, { pins });
    }
  }

  function closeBookmarkPopover(restoreFocus: boolean) {
    const pop = bmPop;
    setBmPop(null);
    if (restoreFocus && pop?.place === "testo" && mode === "text") {
      const el = markerEl(pop.data.id);
      if (el) caretAfterMarker(el);
    }
  }

  /** Segno appoggiato sulla pagina con lo strumento "segno". */
  function placePin(point: [number, number], client: { x: number; y: number }) {
    const current = page ? pagesRef.current.find((p) => p.id === page.id) : undefined;
    if (!current) return;
    const n = current.pins.length + 1;
    const pin: PagePin = {
      id: newBookmarkId(),
      name: n === 1 ? "Segno sulla pagina" : `Segno sulla pagina ${n}`,
      kind: "bookmark",
      color: null,
      x: point[0],
      y: point[1],
    };
    patchPage(current.id, { pins: [...current.pins, pin] });
    setBmPop({ place: "pagina", pageId: current.id, data: pin, anchor: new DOMRect(client.x - 10, client.y - 10, 20, 20), fresh: true });
  }

  function movePin(id: string, x: number, y: number) {
    const current = page ? pagesRef.current.find((p) => p.id === page.id) : undefined;
    if (current) patchPage(current.id, { pins: current.pins.map((p) => (p.id === id ? { ...p, x, y } : p)) });
  }

  function flashBookmark(el: HTMLElement) {
    el.removeAttribute("data-bm-flash");
    void el.offsetWidth; // fa ripartire l'animazione
    el.setAttribute("data-bm-flash", "");
    window.setTimeout(() => el.removeAttribute("data-bm-flash"), 1600);
  }

  /** La frase collegabile raggiunta (o appena creata) si illumina per un attimo. */
  function flashAnchor(el: HTMLElement) {
    el.removeAttribute("data-anchor-flash");
    void el.offsetWidth; // fa ripartire l'animazione
    el.setAttribute("data-anchor-flash", "");
    window.setTimeout(() => el.removeAttribute("data-anchor-flash"), 1800);
  }

  /** Il segno è nella pagina aperta: ci si scorre, il cursore va subito dopo e il segno lampeggia. */
  function revealBookmark(id: string): boolean {
    const root = editorRef.current;
    const pageId = pagesRef.current[index]?.id;
    if (!root || pageId === undefined) return false;
    const el = markerEl(id);
    if (el) {
      if (mode !== "text") {
        // Il cursore va solo nel testo: si torna al testo e si riprova appena è modificabile.
        pendingJump.current = id;
        setMode("text");
        return true;
      }
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      caretAfterMarker(el);
      flashBookmark(el);
      lastJump.current = { id, pageId, at: getTextOffsets(root) };
      return true;
    }
    // Una frase collegabile (collegamento @ da un'altra nota o da questa).
    const anchor = root.querySelector<HTMLElement>(`span[data-anchor="${id}"]`);
    if (anchor) {
      if (mode !== "text") {
        pendingJump.current = id;
        setMode("text");
        return true;
      }
      anchor.scrollIntoView({ block: "center", behavior: "smooth" });
      caretAfterMarker(anchor);
      flashAnchor(anchor);
      return true;
    }
    const pin = scrollWrapRef.current?.querySelector<HTMLElement>(`[data-pin="${id}"]`);
    if (pin) {
      pin.scrollIntoView({ block: "center", behavior: "smooth" });
      flashBookmark(pin);
      lastJump.current = { id, pageId, at: getTextOffsets(root) };
      return true;
    }
    return false;
  }

  /** Blocco PDF da mostrare (e far lampeggiare) appena la sua pagina è aperta. */
  const pendingPdfBlock = useRef<string | null>(null);

  /** Apre il blocco PDF e lo fa lampeggiare (clic sul collegamento, pannello dei segni). */
  function goToPdfBlock(id: string) {
    const target = pagesRef.current.findIndex((p) => p.pdf?.id === id);
    if (target < 0) {
      showToast("Il PDF collegato non è più nella nota");
      return;
    }
    setBmPop(null);
    setPageMenu(null);
    pendingPdfBlock.current = id;
    if (target !== index) setIndex(target);
    else revealPdfBlock();
  }

  function revealPdfBlock() {
    const id = pendingPdfBlock.current;
    if (!id) return;
    pendingPdfBlock.current = null;
    window.requestAnimationFrame(() => {
      scrollEl?.scrollTo({ top: 0, behavior: "smooth" });
      const bar = scrollEl?.querySelector<HTMLElement>(`[data-pdf-block="${id}"] .nq-pdf-bar`);
      if (bar) flashBookmark(bar);
    });
  }
  /**
   * Va a un segno della nota, anche su un'altra pagina. Un collegamento a un PDF porta al blocco PDF,
   * tranne con `toMarker` ("torna al punto", segno dopo/prima): allora al collegamento nel testo.
   */
  function goToBookmark(id: string, toMarker = false) {
    if (!toMarker && pagesRef.current.some((p) => p.pdf?.id === id)) {
      goToPdfBlock(id);
      return;
    }
    const target = pagesRef.current.findIndex(
      (p) => readBookmarks(p.content, p.pins).some((b) => b.id === id) || p.content.includes(`data-anchor="${id}"`)
    );
    if (target < 0) {
      showToast(getAnchorsState().byId.has(id) ? "La frase non c'è più" : "Il segno non c'è più");
      return;
    }
    setBmPop(null);
    setPageMenu(null);
    if (target !== index) {
      pendingJump.current = id;
      setIndex(target);
      return;
    }
    if (!revealBookmark(id)) pendingJump.current = id;
  }

  /** Segno dopo (1) o prima (−1) del cursore, passando di pagina in pagina e ricominciando dall'inizio. */
  function stepBookmark(delta: 1 | -1) {
    const seq = pagesRef.current.flatMap((p, i) => readBookmarks(p.content, p.pins).map((b) => ({ id: b.id, page: i })));
    if (seq.length === 0) {
      showToast("Nessun segno in questa nota");
      return;
    }
    const root = editorRef.current;
    const pageId = pagesRef.current[index]?.id;
    const now = root ? getTextOffsets(root) : null;
    const last = lastJump.current;
    const from = last && last.pageId === pageId && sameOffsets(last.at, now) ? seq.findIndex((b) => b.id === last.id) : -1;
    let target: number;
    if (from >= 0) target = from + delta;
    else {
      // Dal cursore: quanti segni della pagina aperta stanno prima di lui.
      const start = seq.findIndex((b) => b.page >= index);
      const first = start < 0 ? seq.length : start;
      let before = 0;
      const sel = window.getSelection();
      const range = root && sel && sel.rangeCount > 0 && root.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0) : null;
      if (range && root) {
        root.querySelectorAll(MARKER_SELECTOR).forEach((m) => {
          const parent = m.parentNode;
          if (!parent) return;
          const at = Array.prototype.indexOf.call(parent.childNodes, m) as number;
          if (range.comparePoint(parent, at + 1) <= 0) before++;
        });
      }
      target = delta > 0 ? first + before : first + before - 1;
    }
    target = ((target % seq.length) + seq.length) % seq.length;
    goToBookmark(seq[target].id, true);
  }

  /**
   * Rinomina, cambia o elimina un segno di questa nota su qualunque pagina (dal pannello dei segni).
   * Sulla pagina aperta si modifica il DOM; sulle altre l'HTML salvato. false = non è in questa nota.
   */
  function editBookmark(id: string, change: BookmarkPatch | "delete"): boolean {
    const target = pagesRef.current.findIndex((p) => readBookmarks(p.content, p.pins).some((b) => b.id === id));
    if (target < 0) return false;
    const p = pagesRef.current[target];
    if (bmPop?.data.id === id) setBmPop(null);
    const pins = editPin(p.pins, id, change);
    if (pins) {
      patchPage(p.id, { pins });
      return true;
    }
    if (target === index) {
      const el = markerEl(id);
      const data = el ? readMarker(el) : null;
      if (el && data) {
        if (change === "delete") el.remove();
        else writeMarker(el, { ...data, ...change });
        commitBookmark();
        return true;
      }
    }
    const html = editMarkerInHtml(p.content, id, change);
    if (html === null) return false;
    patchPage(p.id, { content: html });
    return true;
  }

  const revealRef = useLatestRef(revealBookmark);
  const goToRef = useLatestRef(goToBookmark);
  const onJumpedRef = useLatestRef(onJumped);
  const toastRef = useLatestRef(showToast);

  // Pagina (o modalità) appena cambiata per raggiungere un segno: lo si mostra quando è nel DOM.
  useEffect(() => {
    const id = pendingJump.current;
    if (!id || !ready) return;
    pendingJump.current = null;
    // Un fotogramma dopo: la pagina appena montata deve avere la sua altezza prima di scorrere.
    window.requestAnimationFrame(() => {
      if (!revealRef.current(id)) toastRef.current("Il segno non c'è più");
    });
  }, [index, ready, mode, revealRef, toastRef]);

  // Richiesta dal pannello dei segni (anche appena aperta la nota).
  useEffect(() => {
    if (!jumpTo || !ready) return;
    goToRef.current(jumpTo.id);
    // Fatto: riaprendo la nota più tardi non si torna di nuovo a questo segno.
    onJumpedRef.current?.();
  }, [jumpTo, ready, goToRef, onJumpedRef]);

  /** Tasto destro nel testo: il cursore va dove si è cliccato (se non è dentro la selezione). */
  function openPageMenu(point: { x: number; y: number }, marker: HTMLElement | null) {
    const root = editorRef.current;
    const sel = window.getSelection();
    if (!root || !sel) return;
    if (!marker) {
      const range = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      const inSelection =
        range &&
        !range.collapsed &&
        root.contains(range.commonAncestorContainer) &&
        Array.from(range.getClientRects()).some((r) => point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom);
      if (!inSelection) {
        const caret = caretAt(root, point.x, point.y);
        if (caret) {
          root.focus({ preventScroll: true });
          sel.removeAllRanges();
          sel.addRange(caret);
        }
      }
    }
    setBmPop(null);
    const after = window.getSelection();
    const hasSelection = Boolean(after && !after.isCollapsed && root.contains(after.anchorNode));
    const at = after && after.rangeCount > 0 ? after.getRangeAt(0).startContainer : null;
    const anchorEl = at && root.contains(at) ? (at instanceof Element ? at : at.parentElement)?.closest<HTMLElement>(ANCHOR_SELECTOR) : null;
    setPageMenu({
      ...point,
      marker: marker?.dataset.bm ?? null,
      pdfLink: marker?.dataset.pdf ?? null,
      hasSelection,
      anchor: anchorEl?.dataset.anchor ?? null,
    });
  }

  /** HTML copiato da una nota (con i suoi segni): i segni incollati sono segni nuovi. */
  function insertOwnHtml(html: string) {
    const root = editorRef.current;
    if (!root) return;
    const box = document.createElement("template");
    box.innerHTML = sanitizeHtml(html, { source: "esterno", bookmarks: true });
    freshMarkerIds(box.content);
    box.content.querySelectorAll(ANCHOR_SELECTOR).forEach((a) => a.setAttribute("data-pasted", ""));
    const out = document.createElement("div");
    out.appendChild(box.content);
    commandActive.current = true;
    try {
      document.execCommand("insertHTML", false, out.innerHTML);
    } finally {
      commandActive.current = false;
    }
    prepareMarkers(root);
    keepAnchorsUnique(root);
    commitEditor();
  }

  /**
   * Frasi collegabili appena incollate: una copia non ruba il collegamento. Se la frase esiste ancora altrove (in
   * questa pagina, in un'altra pagina della nota o, per l'indice, in un'altra nota) quella incollata torna testo
   * normale; se non c'è più (taglia e incolla) resta collegabile e i collegamenti la seguono.
   */
  function keepAnchorsUnique(root: HTMLElement) {
    const pasted = root.querySelectorAll<HTMLElement>("span[data-anchor][data-pasted]");
    if (pasted.length === 0) return;
    const otherPages = new Set<string>();
    pagesRef.current.forEach((p, i) => {
      if (i !== index) for (const a of readAnchors(p.content)) otherPages.add(a.id);
    });
    const indexed = getAnchorsState().byId;
    pasted.forEach((el) => {
      el.removeAttribute("data-pasted");
      const id = el.dataset.anchor ?? "";
      const twin = Array.from(root.querySelectorAll(`span[data-anchor="${id}"]`)).some((o) => o !== el && !o.hasAttribute("data-pasted"));
      const otherNote = (indexed.get(id)?.noteId ?? note.id) !== note.id;
      if (twin || otherPages.has(id) || otherNote) unwrapAnchor(el);
    });
  }

  // ---------------- Frasi collegabili (lib/anchors.ts) ----------------

  /** "Rendi collegabile": la selezione diventa una frase che si può collegare con "@" da qualunque nota. */
  function makeAnchor() {
    const root = editorRef.current;
    const sel = window.getSelection();
    if (!root || mode !== "text" || page?.pdf) return;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !root.contains(sel.anchorNode)) {
      showToast("Seleziona prima la frase da rendere collegabile");
      return;
    }
    const result = wrapAnchor(root, sel.getRangeAt(0), newBookmarkId());
    if (!result.ok) {
      showToast(result.reason);
      return;
    }
    caretAfterMarker(result.el);
    flashAnchor(result.el);
    commitEditor();
    showToast("Frase collegabile: scrivi @ in una nota per collegarla");
  }

  /** Toglie "collegabile" alla frase: il testo resta, i collegamenti verso di lei non portano più qui. */
  function removeAnchor(id: string) {
    const el = editorRef.current?.querySelector<HTMLElement>(`span[data-anchor="${id}"]`);
    if (!el) return;
    unwrapAnchor(el);
    commitEditor();
    showToast("La frase non è più collegabile");
  }

  /** Apre "Citata in" per la frase e cerca le note che la collegano (nelle pagine salvate). */
  function openCitations(el: HTMLElement) {
    const id = el.dataset.anchor;
    if (!id) return;
    setCitePop({ id, rect: el.getBoundingClientRect(), notes: null });
    anchorCitations(id)
      .then((notes) => setCitePop((p) => (p && p.id === id ? { ...p, notes } : p)))
      .catch((error) => {
        console.error("Ricerca di \"Citata in\" non riuscita:", error);
        setCitePop((p) => (p && p.id === id ? { ...p, notes: [] } : p));
      });
  }

  /** Il mouse sopra una frase collegabile: dopo un attimo "Citata in"; uscendo si chiude (non se è sul riquadro). */
  function handleAnchorHover(el: HTMLElement | null) {
    const id = el?.dataset.anchor ?? null;
    if (id === citeHoverId.current) return;
    citeHoverId.current = id;
    window.clearTimeout(citeTimer.current);
    if (el && id) {
      citeTimer.current = window.setTimeout(() => openCitations(el), 450);
      return;
    }
    citeTimer.current = window.setTimeout(() => {
      if (!citeInside.current) setCitePop(null);
    }, 250);
  }

  useEffect(() => () => window.clearTimeout(citeTimer.current), []);

  /** Clic su un collegamento @ a una nota o a una frase. */
  function handleLinkClick(target: LinkTarget, other: boolean) {
    if (target.kind === "note") {
      const n = links.notes.find((x) => x.id === target.id);
      if (!n) showToast("Questa nota è stata eliminata per sempre");
      else if (n.trashed) setGoneLink({ noteId: n.id, title: n.title, phrase: false });
      else if (n.id === note.id && !other) showToast("Sei già in questa nota");
      else links.onOpen(n.id, null, other);
      return;
    }
    const a = getAnchorsState().byId.get(target.id);
    if (!a) {
      showToast("La frase non c'è più: è stata cancellata o non è più collegabile");
      return;
    }
    if (a.noteTrashed) {
      setGoneLink({ noteId: a.noteId, title: links.notes.find((x) => x.id === a.noteId)?.title ?? "", phrase: true });
      return;
    }
    if (a.noteId === note.id && !other) goToBookmark(a.id);
    else links.onOpen(a.noteId, a.id, other);
  }

  /** Taglia/Copia dal menu: gli stessi eventi di Ctrl+X/C (i segni passano da PageSurface). */
  function clipboardCommand(command: "cut" | "copy") {
    editorRef.current?.focus({ preventScroll: true });
    if (!document.execCommand(command)) showToast(command === "cut" ? `Usa ${modKeyLabel()}+X per tagliare` : `Usa ${modKeyLabel()}+C per copiare`);
  }

  /** Incolla dal menu: dagli appunti di sistema (se il sistema lo permette), altrimenti si chiede Ctrl+V. */
  async function pasteFromMenu() {
    const root = editorRef.current;
    if (!root) return;
    try {
      const text = await navigator.clipboard.readText();
      root.focus({ preventScroll: true });
      const own = copiedHtmlFor(text);
      if (own) {
        insertOwnHtml(own);
        return;
      }
      let html = "";
      try {
        for (const item of await navigator.clipboard.read()) {
          if (item.types.includes("text/html")) {
            html = await (await item.getType("text/html")).text();
            break;
          }
        }
      } catch {
        /* solo testo */
      }
      const clean = html ? sanitizeHtml(html, { source: "esterno" }) : "";
      commandActive.current = true;
      try {
        if (clean) document.execCommand("insertHTML", false, clean);
        else document.execCommand("insertText", false, text);
      } finally {
        commandActive.current = false;
      }
      commitEditor();
    } catch (error) {
      reportActionError("Incolla dal menu non riuscito:", error);
      showToast(`Qui l'incolla dal menu non è permesso: usa ${modKeyLabel()}+V`);
    }
  }

  // ---------------- PDF aggiunti alla nota (lib/pdf) ----------------

  /** PDF in attesa della scelta delle pagine (riquadro "tutte / intervallo"). */
  const [pdfAsk, setPdfAsk] = useState<{ file: IncomingFile; inspection: PdfInspection; at: Range | null; pageId: number } | null>(null);

  /**
   * Un PDF rilasciato o scelto: si legge, poi (se ha più pagine e `ask`) si chiede l'intervallo.
   * false = non è un PDF leggibile o è troppo grande: chi chiama lo inserisce come scheda del file.
   */
  async function startPdfInsert(file: IncomingFile, at: Range | null, ask: boolean): Promise<boolean> {
    if (!page || !onStorePdf) return false;
    if (file.bytes.length > PDF_MAX_BYTES) {
      showToast(`«${file.name}» supera i 200 MB: inserito come file`);
      return false;
    }
    let inspection: PdfInspection;
    try {
      setBusy(true);
      inspection = await inspectPdf(file.bytes);
    } catch (error) {
      if (error instanceof PdfOpenError && error.kind === "damaged") {
        showToast(`«${file.name}» è danneggiato: inserito come file`);
        return false;
      }
      throw error;
    } finally {
      setBusy(false);
    }
    if (ask && inspection.pages > 1) setPdfAsk({ file, inspection, at, pageId: page.id });
    else await finishPdfInsert(file, inspection, at, page.id, 1, inspection.pages);
    return true;
  }

  /** Copia il PDF, crea il blocco subito dopo la pagina `pageId` e mette il collegamento nel testo. */
  async function finishPdfInsert(file: IncomingFile, inspection: PdfInspection, at: Range | null, pageId: number, from: number, to: number) {
    if (!onStorePdf) return;
    setBusy(true);
    try {
      await flush();
      const stored = await onStorePdf(note.id, file, inspection.thumbnail);
      const info = newPdfInfo(stored, file.name, from, to, inspection.sizes.slice(from - 1, to));
      const anchor = pagesRef.current.find((p) => p.id === pageId);
      if (!anchor) return;
      const created = await insertPdfPage(note.id, anchor.position, info);
      const at2 = pagesRef.current.findIndex((p) => p.id === pageId);
      const shifted = pagesRef.current.map((p) => (p.position > anchor.position ? { ...p, position: p.position + 1 } : p));
      const next = [...shifted.slice(0, at2 + 1), created, ...shifted.slice(at2 + 1)];
      pagesRef.current = next;
      setPages(next);

      // Il collegamento nel punto del rilascio (solo se quella pagina di testo è ancora aperta).
      const root = editorRef.current;
      if (root && !anchor.pdf && pagesRef.current[index]?.id === pageId) {
        const link = createPdfLink({ id: info.id, name: file.name, pages: pdfPageCount(info), file: stored });
        root.focus({ preventScroll: true });
        placeInText(root, link, at);
        caretAfterMarker(link);
        commitEditor();
      }
      showSuggestion(`PDF inserito: ${pagesLabel(info)} dopo questa pagina · trascina il collegamento per spostarlo`, "Vai al PDF", () => goToPdfBlock(info.id));
      if (inspection.locked) showToast(`«${file.name}» è protetto: la password si chiede quando lo apri`);
      onChanged();
    } catch (error) {
      reportActionError("PDF non inserito:", error);
      showToast("Impossibile inserire il PDF (dettagli nella console)");
    } finally {
      setBusy(false);
    }
  }

  /** "Inserisci PDF" dalla barra: si sceglie il file e va dove sta il cursore. */
  async function pickPdf() {
    const at = insertionPoint();
    try {
      const picked = await openDialog({ multiple: false, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (typeof picked !== "string") return;
      const [file] = await readPaths([picked]);
      if (file && !(await startPdfInsert(file, at, true))) await insertIncoming([file], at, false);
    } catch (error) {
      reportActionError("PDF non inserito:", error);
      showToast("Impossibile leggere il PDF (controlla i permessi di lettura)");
    }
  }

  const revealPdfBlockRef = useLatestRef(revealPdfBlock);

  useEffect(() => {
    if (ready) revealPdfBlockRef.current();
  }, [index, ready, revealPdfBlockRef]);

  const attachBtnRef = useRef<HTMLButtonElement>(null);
  /** Allegato da mostrare (e far lampeggiare) appena la sua pagina è aperta ("Mostra nella nota"). */
  const pendingAttachment = useRef<{ name: string; nth: number } | null>(null);
  /** "Mostra nella nota" a giro: per ogni allegato, il prossimo punto da visitare. */
  const attachmentCycle = useRef(new Map<string, number>());
  useEffect(() => {
    attachmentCycle.current.clear();
  }, [note.id]);

  function goToAttachment(name: string, place: AttachmentPlace) {
    pendingAttachment.current = { name, nth: place.nth };
    if (place.page !== index) setIndex(place.page);
    else revealAttachment();
  }

  function revealAttachment() {
    const target = pendingAttachment.current;
    if (!target) return;
    pendingAttachment.current = null;
    // Un fotogramma dopo: la pagina appena montata deve avere la sua altezza prima di scorrere.
    window.requestAnimationFrame(() => {
      const blocks = [...(editorRef.current?.querySelectorAll<HTMLElement>(ATTACHMENT_BLOCK_SELECTOR) ?? [])].filter(
        (el) => el.dataset.attachment === target.name && !el.closest("[data-runtime]")
      );
      const el = blocks[target.nth];
      if (!el) {
        showToast("L'allegato non è più in quel punto");
        return;
      }
      // Scorre solo la pagina: scrollIntoView sposterebbe anche i contenitori dell'app.
      if (scrollEl) {
        const box = scrollEl.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        scrollEl.scrollTo({ top: scrollEl.scrollTop + r.top - box.top - (box.height - r.height) / 2, behavior: "smooth" });
      }
      el.removeAttribute("data-att-flash");
      void el.offsetWidth; // fa ripartire l'animazione
      el.setAttribute("data-att-flash", "");
      window.setTimeout(() => el.removeAttribute("data-att-flash"), 1600);
    });
  }

  const revealAttachmentRef = useLatestRef(revealAttachment);
  useEffect(() => {
    if (ready) revealAttachmentRef.current();
  }, [index, ready, revealAttachmentRef]);

  // Collegamenti a blocchi PDF che non ci sono più: in grigio ("PDF rimosso").
  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    const ids = new Set(pages.flatMap((p) => (p.pdf ? [p.pdf.id] : [])));
    root.querySelectorAll<HTMLElement>(PDF_LINK_SELECTOR).forEach((el) => el.toggleAttribute("data-missing", !ids.has(el.dataset.pdf ?? "")));
  }, [pages, index]);

  /**
   * Un collegamento a un PDF tolto dal testo (Canc, taglia…): le pagine restano, ma l'avviso propone
   * di eliminarle. Ctrl+Z riporta il collegamento.
   */
  function checkRemovedPdfLinks(before: string, after: string) {
    if (!before.includes("data-pdf")) return;
    const still = new Set(pdfLinkIds(after));
    for (const p of pagesRef.current) for (const id of pdfLinkIds(p.content)) still.add(id);
    const gone = pdfLinkIds(before).filter((id) => !still.has(id));
    const block = gone.map((id) => pagesRef.current.find((p) => p.pdf?.id === id)).find((p) => p?.pdf);
    if (!block?.pdf) return;
    const blockId = block.id;
    showSuggestion(`Collegamento a «${block.pdf.name}» tolto`, `Elimina anche le ${pagesLabel(block.pdf)}`, () => void removePage(blockId));
  }

  // ---------------- Scorciatoie (lib/shortcuts.ts) ----------------

  /** Esegue l'azione di una scorciatoia; false = non riguarda questo editor (il tasto fa il suo lavoro). */
  function handleAction(action: ShortcutAction): boolean {
    const command = FORMAT_COMMANDS[action];
    if (command) {
      if (mode !== "text") return false;
      exec(command);
      return true;
    }
    const heading = HEADING_TAGS[action];
    if (heading) {
      if (mode !== "text") return false;
      handleBlockChange(heading);
      return true;
    }
    switch (action) {
      case "undo":
        handleUndo();
        return true;
      case "redo":
        handleRedo();
        return true;
      case "link":
        if (mode !== "text") return false;
        openLink();
        return true;
      case "checklist":
        if (mode !== "text") return false;
        handleChecklist();
        return true;
      case "toggleCheck":
        return blockAction(toggleCurrentCheck);
      case "indent":
      case "outdent":
        // Nel testo li gestisce già la pagina; altrove Tab resta quello del browser.
        return false;
      case "duplicate":
        return blockAction(duplicateBlock);
      case "table":
        if (mode !== "text") return false;
        insertTable();
        return true;
      case "code":
        if (mode !== "text") return false;
        insertCodeBlock();
        return true;
      case "moveUp":
        return blockAction((root) => moveBlock(root, -1));
      case "moveDown":
        return blockAction((root) => moveBlock(root, 1));
      case "find":
        setFindOpen(true);
        return true;
      case "prevPage":
        setIndex((i) => Math.max(0, i - 1));
        return true;
      case "nextPage":
        setIndex((i) => Math.min(pagesRef.current.length - 1, i + 1));
        return true;
      case "zoomIn":
        if (page?.pdf) setPdfZoom((z) => Math.min(PDF_ZOOM_MAX, z + 10));
        else setZoom((z) => Math.min(160, z + 10));
        return true;
      case "zoomOut":
        if (page?.pdf) setPdfZoom((z) => Math.max(PDF_ZOOM_MIN, z - 10));
        else setZoom((z) => Math.max(60, z - 10));
        return true;
      case "zoomReset":
        if (page?.pdf) setPdfZoom(100);
        else setZoom(100);
        return true;
      case "pen":
      case "highlighter":
      case "eraser":
        if (mode !== "ink") return false;
        setTool(action === "pen" ? "pen" : action === "highlighter" ? "highlighter" : "eraser");
        return true;
      case "textMode":
        if (mode !== "ink") return false;
        setMode("text");
        return true;
      case "pinTool":
        if (mode !== "ink") return false;
        setTool("pin");
        return true;
      case "bookmark":
        insertBookmark();
        return true;
      case "anchor":
        makeAnchor();
        return true;
      case "nextBookmark":
        stepBookmark(1);
        return true;
      case "prevBookmark":
        stepBookmark(-1);
        return true;
      case "escape": {
        // Chiude quello che è aperto; se non c'è niente esce dal disegno o deseleziona.
        const open = Boolean(slash || mention || menu || linkOpen || findOpen || bmPop || pageMenu);
        setBmPop(null);
        setPageMenu(null);
        setSlash(null);
        setMention(null);
        setMenu(null);
        setLinkOpen(false);
        setFindOpen(false);
        let done = open;
        if (!done && mode === "ink") {
          setMode("text");
          done = true;
        }
        if (!done) {
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed && editorRef.current?.contains(sel.anchorNode)) {
            sel.collapseToEnd();
            done = true;
          }
        }
        return done;
      }
      default:
        return false;
    }
  }

  const actionRef = useLatestRef(handleAction);
  const dragOverRef = useLatestRef(dragOver);
  const dropRef = useLatestRef(dropFiles);
  const editBookmarkRef = useLatestRef(editBookmark);
  useEffect(() => {
    if (!registerEditor) return;
    registerEditor({
      action: (action) => actionRef.current(action),
      dragOver: (point, count) => dragOverRef.current(point, count),
      drop: (paths, point) => dropRef.current(paths, point),
      noteId: note.id,
      editBookmark: (id, change) => editBookmarkRef.current(id, change),
    });
    return () => registerEditor(null);
  }, [registerEditor, actionRef, dragOverRef, dropRef, editBookmarkRef, note.id]);

  // ---------------- Menu "/" ----------------

  const insertItems: InsertItem[] = [
    { id: "h1", label: "Titolo 1", icon: <MdLooksOne />, hint: shortcutLabel("h1"), keywords: "titolo h1 intestazione" },
    { id: "h2", label: "Titolo 2", icon: <MdLooksTwo />, hint: shortcutLabel("h2"), keywords: "titolo h2 sottotitolo" },
    { id: "h3", label: "Titolo 3", icon: <MdLooks3 />, hint: shortcutLabel("h3"), keywords: "titolo h3" },
    { id: "bullets", label: "Elenco puntato", icon: <MdFormatListBulleted />, hint: shortcutLabel("bullets"), keywords: "lista elenco punti" },
    { id: "numbers", label: "Elenco numerato", icon: <MdFormatListNumbered />, hint: shortcutLabel("numbers"), keywords: "lista elenco numeri" },
    { id: "checklist", label: "Checklist", icon: <MdChecklist />, hint: shortcutLabel("checklist"), keywords: "cose da fare spunta todo" },
    { id: "table", label: "Tabella", icon: <MdOutlineTableChart />, hint: shortcutLabel("table"), keywords: "tabella griglia righe colonne" },
    { id: "code", label: "Codice", icon: <MdCode />, hint: shortcutLabel("code"), keywords: "codice programma script blocco python sql java javascript html" },
    { id: "view", label: "Tabella da una raccolta", icon: <MdOutlineStorage />, hint: "vista", keywords: "raccolta vista collegata database dati" },
    { id: "ref", label: "Riferimento a una riga", icon: <MdAlternateEmail />, hint: "@", keywords: "riferimento riga raccolta menzione chiocciola" },
    { id: "divider", label: "Divisore", icon: <MdHorizontalRule />, keywords: "linea separatore riga" },
    { id: "image", label: "Immagine", icon: <MdOutlineImage />, hint: `${modKeyLabel()} V`, keywords: "foto figura png jpg" },
    { id: "file", label: "File", icon: <MdOutlineAttachFile />, hint: "nella pagina", keywords: "allegato documento pdf scheda" },
  ];
  const slashItems = slash ? filterInsertItems(insertItems, slash.query) : [];

  /**
   * Il menu si apre scrivendo "/" a inizio riga e segue quello che si scrive dopo ("/tit").
   * `open` = può aprirlo (dopo una battuta); spostando il cursore lo si può solo chiudere.
   */
  function checkSlash(open: boolean) {
    const el = editorRef.current;
    const sel = window.getSelection();
    const close = () => setSlash((s) => (s ? null : s));
    if (!el || !sel || sel.rangeCount === 0 || !sel.isCollapsed || mode !== "text") return close();
    const block = currentBlock(el);
    if (!block || !sel.anchorNode || !block.contains(sel.anchorNode)) return close();
    const before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(sel.anchorNode, sel.anchorOffset);
    const match = /^\/([^\s/]{0,24})$/.exec(before.toString().replace(/\u200b/g, ""));
    if (!match) return close();
    if (!open && !slash) return;
    const caret = sel.getRangeAt(0).getBoundingClientRect();
    const rect = caret.height > 0 ? caret : block.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 300));
    const below = rect.bottom + 6;
    const top = below + 320 > window.innerHeight ? Math.max(8, rect.top - 326) : below;
    setSlash((s) => ({ pageIndex: index, query: match[1], left, top, active: s && s.query === match[1] ? s.active : 0 }));
  }


  // ---------------- Riferimenti "@" a una riga di raccolta ----------------

  // Il menu "@": note, frasi collegabili e righe delle raccolte, in tre gruppi (al massimo 5 voci ciascuno).
  const mentionCtx = { now: new Date(), noteTitle: () => null };
  const mentionQ = mention ? mention.query.toLowerCase() : "";
  const noteTitleOf = (id: number) => links.notes.find((n) => n.id === id)?.title.trim() || "Senza titolo";
  const mentionItems: InsertItem[] = mention
    ? [
        ...links.notes
          .filter((n) => !n.trashed && n.id !== note.id && (n.title.trim() || "Senza titolo").toLowerCase().includes(mentionQ))
          .slice(0, 5)
          .map((n) => ({ id: `n:${n.id}`, label: n.title.trim() || "Senza titolo", hint: "nota", icon: <MdOutlineDescription />, group: "Note" })),
        ...anchorsState.anchors
          .filter((a) => !a.noteTrashed && a.text.toLowerCase().includes(mentionQ))
          .slice(0, 5)
          .map((a) => ({
            id: `a:${a.id}`,
            label: anchorLabel(a.text),
            hint: a.noteId === note.id ? "questa nota" : noteTitleOf(a.noteId),
            icon: <MdFormatQuote />,
            group: "Frasi",
          })),
        ...store.rows
          .flatMap((r) => {
            if (r.deletedAt !== null) return [];
            const info = rowInfo(store, r.id);
            if (!info || info.collection.deletedAt !== null) return [];
            const label = rowTitle(info.fields, r, mentionCtx);
            return label.toLowerCase().includes(mentionQ)
              ? [{ id: `r:${r.id}`, label, hint: info.collection.name, icon: <MdAlternateEmail />, group: "Righe delle raccolte" }]
              : [];
          })
          .slice(0, 5),
      ]
    : [];

  /** Il "@testo" appena prima del cursore (anche dentro una cella), o null. */
  function mentionBefore(): { node: Text; start: number; end: number; query: string } | null {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
    const node = sel.anchorNode;
    if (!(node instanceof Text) || !el.contains(node) || node.parentElement?.closest("[data-block], [data-ref-row]")) return null;
    const before = (node.textContent ?? "").slice(0, sel.anchorOffset);
    const m = /(?:^|[\s(\u00a0])@([^\s@]{0,30})$/.exec(before);
    if (!m) return null;
    return { node, start: sel.anchorOffset - m[1].length - 1, end: sel.anchorOffset, query: m[1] };
  }

  function checkMention(open: boolean) {
    const found = mode === "text" ? mentionBefore() : null;
    if (!found) {
      setMention((s) => (s ? null : s));
      return;
    }
    if (!open && !mention) return;
    const range = document.createRange();
    range.setStart(found.node, found.start);
    range.setEnd(found.node, found.end);
    const rect = range.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 300));
    const below = rect.bottom + 6;
    const top = below + 320 > window.innerHeight ? Math.max(8, rect.top - 326) : below;
    setMention((s) => ({ pageIndex: index, query: found.query, left, top, active: s && s.query === found.query ? s.active : 0 }));
  }

  function pickMention(item: InsertItem) {
    setMention(null);
    const found = mentionBefore();
    const raw = item.id.slice(2);
    let chip: HTMLElement | null = null;
    if (item.id.startsWith("r:")) {
      const info = rowInfo(store, Number(raw));
      if (info) chip = createRowRef(info.row.id, rowTitle(info.fields, info.row, mentionCtx));
    } else if (item.id.startsWith("n:")) {
      const n = links.notes.find((x) => x.id === Number(raw));
      if (n) chip = createNoteRef(n.id, n.title);
    } else if (item.id.startsWith("a:")) {
      const a = getAnchorsState().byId.get(raw);
      if (a) chip = createAnchorRef(a.id, a.text);
    }
    if (!found || !chip) return;
    const range = document.createRange();
    range.setStart(found.node, found.start);
    range.setEnd(found.node, found.end);
    range.deleteContents();
    const space = document.createTextNode("\u00a0");
    range.insertNode(space);
    range.insertNode(chip);
    const sel = window.getSelection();
    const caret = document.createRange();
    caret.setStartAfter(space);
    caret.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(caret);
    commitEditor();
  }

  // ---------------- Viste collegate ----------------

  /** Mette nella pagina una vista (nuova) della raccolta; "nuova" = crea prima la raccolta. */
  async function insertView(collectionId: number | "nuova") {
    setMenu(null);
    const el = editorRef.current;
    if (!el || !page) return;
    const at = insertionPoint();
    try {
      const id = collectionId === "nuova" ? await createCollection() : collectionId;
      const viewId = await createView(id);
      if (editorRef.current !== el) return;
      el.focus({ preventScroll: true });
      insertBlocks(el, at && el.contains(at.startContainer) ? at : null, [createViewBlock(viewId)]);
      commitEditor();
    } catch (error) {
      reportActionError("Vista non inserita:", error);
      showToast("Impossibile inserire la vista della raccolta");
    }
  }

  function pickInsert(item: InsertItem) {
    const el = editorRef.current;
    setSlash(null);
    if (!el) return;
    // Toglie "/testo" scritto per aprire il menu, poi inserisce la voce lì.
    const block = currentBlock(el);
    const sel = window.getSelection();
    if (block && sel && sel.rangeCount > 0 && sel.anchorNode) {
      const typed = document.createRange();
      typed.selectNodeContents(block);
      typed.setEnd(sel.anchorNode, sel.anchorOffset);
      sel.removeAllRanges();
      sel.addRange(typed);
      commandActive.current = true;
      try {
        document.execCommand("delete");
      } finally {
        commandActive.current = false;
      }
    }
    switch (item.id) {
      case "h1":
      case "h2":
      case "h3":
        handleBlockChange(item.id);
        break;
      case "bullets":
        exec("insertUnorderedList");
        break;
      case "numbers":
        exec("insertOrderedList");
        break;
      case "checklist":
        handleChecklist();
        break;
      case "divider":
        exec("insertHorizontalRule");
        break;
      case "table":
        insertTable();
        break;
      case "code":
        insertCodeBlock();
        break;
      case "view":
        commitEditor();
        setMenu("views");
        break;
      case "ref":
        // Scrive "@": si apre il menu dei riferimenti.
        exec("insertText", "@");
        checkMention(true);
        break;
      case "image":
        commitEditor();
        void pickAndInsert("image");
        break;
      case "file":
        commitEditor();
        void pickAndInsert("file");
        break;
    }
  }

  /**
   * "-" seguito da due spazi all'inizio di una riga di testo: la riga diventa un elenco puntato
   * (si intercetta il secondo spazio; con uno solo "- " resta testo). Ctrl+Z torna a "- ".
   */
  function autoBullet(e: KeyboardEvent<HTMLDivElement>): boolean {
    if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || mode !== "text") return false;
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !sel.isCollapsed || caretCell(el)) return false;
    const block = currentBlock(el);
    if (!block || !/^(P|DIV)$/.test(block.tagName) || block.hasAttribute("data-check") || block.hasAttribute("data-block")) return false;
    const before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(sel.anchorNode!, sel.anchorOffset);
    if (before.toString().replace(/\u00a0/g, " ") !== "- ") return false;
    sel.removeAllRanges();
    sel.addRange(before);
    commandActive.current = true;
    silentInput.current = true;
    try {
      document.execCommand("delete");
      document.execCommand("insertUnorderedList");
    } finally {
      commandActive.current = false;
      silentInput.current = false;
    }
    commitEditor();
    return true;
  }

  function handleEditorKey(e: KeyboardEvent<HTMLDivElement>): boolean {
    if (autoBullet(e)) return true;
    if (mention) {
      const count = mentionItems.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (count > 0) setMention({ ...mention, active: (mention.active + (e.key === "ArrowDown" ? 1 : -1) + count) % count });
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        const item = mentionItems[mention.active];
        if (!item) {
          setMention(null);
          return false;
        }
        pickMention(item);
        return true;
      }
      if (e.key === "Escape") {
        setMention(null);
        return true;
      }
    }
    if (!slash) return false;
    const count = slashItems.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (count === 0) return true;
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setSlash({ ...slash, active: (slash.active + delta + count) % count });
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      const item = slashItems[slash.active];
      if (!item) {
        setSlash(null);
        return false;
      }
      pickInsert(item);
      return true;
    }
    if (e.key === "Escape") {
      setSlash(null);
      return true;
    }
    return false;
  }

  // ---------------- Titolo e tag ----------------

  function handleTitle(value: string) {
    setTitle(value);
    titleDirty.current = true;
    schedule();
  }

  async function addTag() {
    const tag = tagDraft.trim().replace(/^#/, "").toLowerCase().slice(0, 24);
    setTagDraft("");
    if (!tag || note.tags.includes(tag)) return;
    await attempt("Impossibile aggiungere il tag", async () => {
      await updateNote(note.id, { tags: [...note.tags, tag] });
      onChanged();
    });
  }

  async function removeTag(tag: string) {
    await attempt("Impossibile rimuovere il tag", async () => {
      await updateNote(note.id, { tags: note.tags.filter((t) => t !== tag) });
      onChanged();
    });
  }

  function handleTagKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") void addTag();
  }

  // ---------------- Pagine ----------------

  async function handleAddPage() {
    await flush();
    await attempt("Impossibile aggiungere la pagina", async () => {
      const created = await addPage(note.id, page?.background ?? "none", page?.color ?? null);
      const next = [...pagesRef.current, created];
      pagesRef.current = next;
      setPages(next);
      setIndex(next.length - 1);
      setMode("text");
    });
  }

  async function movePage(from: number, to: number) {
    if (to < 0 || to >= pagesRef.current.length) return;
    const currentId = pagesRef.current[index]?.id;
    const next = [...pagesRef.current];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const reordered = next.map((p, i) => ({ ...p, position: i }));
    pagesRef.current = reordered;
    setPages(reordered);
    setIndex(Math.max(0, reordered.findIndex((p) => p.id === currentId)));
    await attempt("Impossibile salvare il nuovo ordine delle pagine", () => reorderPages(reordered.map((p) => p.id)));
  }

  async function removePage(id: number) {
    if (pagesRef.current.length <= 1) return;
    await attempt("Impossibile eliminare la pagina", async () => {
      const removed = pagesRef.current.find((p) => p.id === id);
      await deletePage(id);
      dirtyPages.current.delete(id);
      const next = pagesRef.current.filter((p) => p.id !== id);
      // La copia del PDF va via solo se nessun altro blocco della nota la usa.
      const file = removed?.pdf?.file;
      if (file && note.diskPath && !next.some((p) => p.pdf?.file === file)) {
        await removeAttachmentFile(note.diskPath, file);
        await removeAttachmentFile(note.diskPath, pdfThumbName(file));
      }
      pagesRef.current = next;
      setPages(next);
      setIndex((i) => Math.min(i, next.length - 1));
      onChanged();
    });
  }

  async function changeBackground(background: PageBackground) {
    if (!page || page.background === background) return;
    history.record(snapshotOf(page), { kind: "other" });
    const next = pagesRef.current.map((p) => (p.id === page.id ? { ...p, background } : p));
    pagesRef.current = next;
    setPages(next);
    await attempt("Impossibile cambiare lo sfondo della pagina", async () => {
      await setPageBackground(page.id, note.id, background);
      setSavedAt(Date.now());
      onChanged();
    });
  }

  async function exportAs(kind: "pdf" | "png" | "jpg" | "md" | "copy") {
    setMenu(null);
    await flush();
    const list = pagesRef.current;
    const meta = {
      title,
      kicker: (pathLabel || "Senza cartella").toUpperCase(),
      createdAt: note.createdAt,
      font: noteFont,
      noteDir: note.diskPath,
      titleColor,
    };
    const base = slugify(title || "nota");
    setBusy(true);
    try {
      if (kind === "copy") {
        await navigator.clipboard.writeText(noteToMarkdown(title, list));
        showToast("Markdown copiato negli appunti");
      } else if (kind === "md") {
        // Con dei PDF: una cartella con il .md e le copie dei PDF accanto.
        if (list.some((p) => p.pdf)) {
          if (await saveMarkdownWithPdfs(base, title, list, titleColor, note.diskPath)) showToast("Markdown e PDF salvati");
        } else if (await saveText(`${base}.md`, "md", "Markdown", noteToMarkdown(title, list, titleColor))) showToast("Markdown salvato");
      } else if (kind === "pdf") {
        const bytes = await renderNotePdf(list, meta, { scale: 2, light: lightExport, marks: exportMarks });
        if (await saveBytes(`${base}.pdf`, "pdf", "PDF", bytes)) showToast("PDF salvato");
      } else {
        const bytes = await renderNoteImage(list, meta, kind === "png" ? "png" : "jpeg", { scale: 3, light: lightExport, marks: exportMarks });
        if (await saveBytes(`${base}.${kind}`, kind, kind === "png" ? "Immagine PNG" : "Immagine JPG", bytes)) {
          showToast("Immagine salvata");
        }
      }
    } catch (error) {
      reportActionError("Esportazione non riuscita:", error);
      showToast(error instanceof ExportTooTallError ? "Troppe pagine per una sola immagine: esporta in PDF" : "Esportazione non riuscita");
    } finally {
      setBusy(false);
    }
  }

  /** Il punto del testo dove inserire (cursore nella pagina, o l'ultimo che c'era). */
  function insertionPoint(): Range | null {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer)) return sel.getRangeAt(0).cloneRange();
    return savedRange.current && el?.contains(savedRange.current.startContainer) ? savedRange.current.cloneRange() : null;
  }

  /**
   * Mette dei file nella pagina: immagini come blocco immagine, .md e .txt come testo, gli altri
   * come scheda file. Immagini e file vanno nella cartella della nota (allegati), mai nel DB.
   */
  async function insertIncoming(incoming: IncomingFile[], at: Range | null, pdfAsBlocks = true) {
    // I PDF diventano blocchi PDF (pagine nuove + collegamento nel testo); quelli che non si possono
    // leggere restano schede di file come prima.
    const files: IncomingFile[] = [];
    const pdfs = pdfAsBlocks ? incoming.filter((f) => isPdfName(f.name)) : [];
    for (const pdf of pdfs) if (!(await startPdfInsert(pdf, at, pdfs.length === 1))) files.push(pdf);
    files.push(...incoming.filter((f) => !pdfs.includes(f)));
    if (files.length === 0) return;
    const el = editorRef.current;
    if (!el || !page) return;
    const pageId = page.id;
    const tooBig = files.filter((f) => f.bytes.length > MAX_FILE_BYTES);
    if (tooBig.length > 0) showToast(`«${tooBig[0].name}» supera i 50 MB e non è stato inserito`);
    const ok = files.filter((f) => f.bytes.length <= MAX_FILE_BYTES);
    const toStore = ok.filter((f) => {
      const kind = classifyFile(f.name);
      return kind === "image" || kind === "file";
    });
    const stored = toStore.length > 0 ? await onStoreFiles(note.id, toStore) : [];
    const nodes: Node[] = [];
    let next = 0;
    for (const file of ok) {
      const kind = classifyFile(file.name);
      if (kind === "markdown" || kind === "text") {
        const template = document.createElement("template");
        template.innerHTML = textFileToHtml(file);
        nodes.push(...Array.from(template.content.childNodes));
        continue;
      }
      const saved = stored[next++];
      if (!saved) continue;
      if (kind === "image") {
        const dims = await imageSize(file.bytes, file.name).catch(() => ({ width: 0, height: 0 }));
        nodes.push(createImageBlock(saved.name, dims.width, dims.height));
      } else {
        nodes.push(createFileBlock(saved.name, saved.size));
      }
    }
    // Se intanto si è cambiata pagina si inserisce comunque qui, ma solo nella pagina di partenza.
    if (nodes.length === 0 || editorRef.current !== el || pagesRef.current[index]?.id !== pageId) return;
    el.focus({ preventScroll: true });
    insertBlocks(el, at && el.contains(at.startContainer) ? at : null, nodes);
    commitEditor();
    showToast(nodes.length === 1 ? "Inserito" : `Inseriti ${nodes.length} elementi`);
  }

  /** "Inserisci immagine" / "File" (barra o menu "/"): sceglie i file e li mette dove sta il cursore. */
  async function pickAndInsert(kind: "image" | "file") {
    const at = insertionPoint();
    try {
      const picked = await openDialog({
        multiple: true,
        filters: kind === "image" ? [{ name: "Immagini", extensions: IMAGE_EXTENSIONS }] : undefined,
      });
      if (!picked) return;
      setBusy(true);
      await insertIncoming(await readPaths(Array.isArray(picked) ? picked : [picked]), at);
    } catch (error) {
      reportActionError("Inserimento non riuscito:", error);
      showToast("Impossibile inserire il file (controlla i permessi di lettura)");
    } finally {
      setBusy(false);
    }
  }

  /** Incolla: immagini e file dagli appunti vanno nella pagina; l'HTML di altre app viene ripulito. */
  function handlePaste(e: ClipboardEvent<HTMLDivElement>): boolean {
    const files = Array.from(e.clipboardData.files);
    if (files.length > 0) {
      e.preventDefault();
      const at = insertionPoint();
      void (async () => {
        try {
          const incoming = await Promise.all(
            files.map(async (f) => ({
              // Gli screenshot arrivano come "image.png": si dà un nome con data e ora.
              name: f.name && f.name !== "image.png" ? f.name : pastedImageName(f.type),
              bytes: new Uint8Array(await f.arrayBuffer()),
            }))
          );
          await insertIncoming(incoming, at);
        } catch (error) {
          reportActionError("Incolla non riuscito:", error);
          showToast("Impossibile incollare il file");
        }
      })();
      return true;
    }
    const text = e.clipboardData.getData("text/plain");
    const el = editorRef.current;
    // Copiato da una nota con dei segni (PageSurface): si incolla il nostro HTML, con segni nuovi.
    const own = copiedHtmlFor(text);
    if (own && e.clipboardData.getData("text/html")) {
      e.preventDefault();
      insertOwnHtml(own);
      return true;
    }
    const insertPlain = () => {
      commandActive.current = true;
      try {
        document.execCommand("insertText", false, text);
      } finally {
        commandActive.current = false;
      }
    };
    // Ctrl+Shift+V: sempre testo semplice, senza riconoscimento.
    if (plainPaste.current) {
      plainPaste.current = false;
      e.preventDefault();
      insertPlain();
      commitEditor();
      return true;
    }
    // Codice incollato: prima il linguaggio dato dagli appunti (VS Code), poi le euristiche.
    if (codeDetectOn && text && el && !caretCell(el)) {
      let hint: CodeLang | null = null;
      try {
        const vscode = e.clipboardData.getData("vscode-editor-data");
        if (vscode) hint = normalizeLang((JSON.parse(vscode) as { mode?: string }).mode) ?? "plaintext";
      } catch {
        /* dati di VS Code illeggibili: si usano le euristiche */
      }
      const guess = detectCode(text, { hint });
      if (guess.level !== "nessuna") {
        e.preventDefault();
        const before = getTextOffsets(el);
        insertPlain();
        commitEditor(); // prima voce: incollato come testo (Ctrl+Z dopo la conversione torna qui)
        const after = getTextOffsets(el);
        if (before && after) {
          const convert = () => convertPastedToCode(before.start, after.end, guess.lang, text);
          if (guess.level === "alta") convert();
          else showSuggestion("Sembra codice", "Converti in codice", convert);
        }
        return true;
      }
    }
    const html = e.clipboardData.getData("text/html");
    if (html) {
      e.preventDefault();
      const clean = sanitizeHtml(html, { source: "esterno" });
      commandActive.current = true;
      try {
        if (clean) document.execCommand("insertHTML", false, clean);
        else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      } finally {
        commandActive.current = false;
      }
      commitEditor();
      return true;
    }
    return false;
  }

  // ---------------- File trascinati dal sistema (eventi di Tauri, via NotesDetail) ----------------

  /** La zona del pannello sotto il punto, o null se il punto è fuori dalla pagina. */
  function zoneAt(point: ScreenPoint): DropZone | null {
    const wrap = scrollWrapRef.current;
    if (!wrap) return null;
    const r = wrap.getBoundingClientRect();
    if (point.x < r.left || point.x > r.right || point.y < r.top || point.y > r.bottom) return null;
    // Due colonne affiancate; su finestre strette sono una sopra l'altra (DropOverlay.css).
    if (window.innerWidth <= 860) return point.y < r.top + r.height / 2 ? "insert" : "attach";
    return point.x < r.left + r.width / 2 ? "insert" : "attach";
  }

  function dragOver(point: ScreenPoint | null, count: number) {
    const zone = point ? zoneAt(point) : null;
    setDropDrag((prev) => (zone === null ? null : prev && prev.zone === zone && prev.count === count ? prev : { zone, count }));
  }

  async function dropFiles(paths: string[], point: ScreenPoint): Promise<boolean> {
    const zone = zoneAt(point);
    setDropDrag(null);
    if (!zone) return false;
    if (zone === "attach") {
      onAttachPaths(note.id, paths);
      showToast("Allegato");
      return true;
    }
    const root = editorRef.current;
    const at = root ? caretAt(root, point.x, point.y) : null;
    setBusy(true);
    try {
      await insertIncoming(await readPaths(paths), at);
    } catch (error) {
      reportActionError("Inserimento dei file trascinati non riuscito:", error);
      showToast("Impossibile inserire il file (controlla i permessi di lettura)");
    } finally {
      setBusy(false);
    }
    return true;
  }

  async function pickFiles() {
    try {
      const picked = await openDialog({ multiple: true });
      if (!picked) return;
      onAttachPaths(note.id, Array.isArray(picked) ? picked : [picked]);
    } catch (error) {
      reportActionError("Selezione file non riuscita:", error);
      showToast("Impossibile aprire la scelta dei file");
    }
  }

  /** "Inserisci nella pagina" da un allegato che c'è già: il blocco usa lo stesso file, senza copiarlo. */
  async function insertAttachment(attachment: Attachment, point?: Range | null) {
    const el = editorRef.current;
    if (!el || !note.diskPath) {
      showToast("La copia su disco non è ancora pronta, riprova tra un attimo");
      return;
    }
    const at = point ?? insertionPoint();
    let block: HTMLElement;
    if (isImageName(attachment.name)) {
      const dims = await attachmentUrl(note.diskPath, attachment.name)
        .then((url) => {
          const img = new Image();
          img.src = url;
          return img.decode().then(() => ({ width: img.naturalWidth, height: img.naturalHeight }));
        })
        .catch(() => ({ width: 0, height: 0 }));
      block = createImageBlock(attachment.name, dims.width, dims.height);
    } else {
      block = createFileBlock(attachment.name, attachment.size);
    }
    el.focus({ preventScroll: true });
    insertBlocks(el, at, [block]);
    commitEditor();
    showToast("Inserito nella pagina");
  }

  async function openAttachment(attachment: Attachment) {
    if (!note.diskPath) {
      showToast("La copia su disco non è ancora pronta, riprova tra un attimo");
      return;
    }
    try {
      await openFile(await attachmentAbsolutePath(note.diskPath, attachment.name));
    } catch (error) {
      reportActionError("Impossibile aprire l'allegato:", error);
      showToast(fileErrorMessage(error, "Impossibile aprire il file"));
    }
  }

  async function removeAttachment(attachment: Attachment) {
    await attempt("Impossibile rimuovere l'allegato", async () => {
      if (note.diskPath) await removeAttachmentFile(note.diskPath, attachment.name);
      await deleteAttachment(attachment.id);
      setAttachments((list) => list.filter((a) => a.id !== attachment.id));
      // Tolto l'ultimo allegato sparisce il pulsante: il pop-up non deve restare "aperto" senza vedersi.
      if (attachments.every((a) => a.id === attachment.id)) setMenu((m) => (m === "attachments" ? null : m));
    });
  }

  /** Voci del menu del tasto destro: sul segno (modifica, elimina) o nel testo. */
  function pageMenuGroups(markerId: string | null, hasSelection: boolean, pdfLink: string | null = null, anchor: string | null = null): PageMenuItem[][] {
    if (pdfLink) {
      return [
        [
          { label: "Apri il PDF", icon: <MdOutlinePictureAsPdf />, onSelect: () => goToPdfBlock(pdfLink) },
          {
            label: "Togli il collegamento",
            icon: <MdDeleteOutline />,
            danger: true,
            onSelect: () => {
              markerEl(pdfLink)?.remove();
              commitEditor();
            },
          },
        ],
      ];
    }
    if (markerId) {
      return [
        [
          {
            label: "Modifica il segno",
            icon: <MdEdit />,
            onSelect: () => {
              const el = markerEl(markerId);
              if (el) openMarkerPopover(el, false);
            },
          },
          { label: "Elimina il segno", icon: <MdDeleteOutline />, danger: true, onSelect: () => deleteBookmark("testo", markerId) },
        ],
      ];
    }
    return [
      [
        { label: "Inserisci un segno qui", icon: <MdOutlineBookmarkAdd />, hint: shortcutLabel("bookmark"), onSelect: insertBookmark },
        ...(anchor
          ? [
              {
                label: "Citata in…",
                icon: <MdFormatQuote />,
                onSelect: () => {
                  const el = editorRef.current?.querySelector<HTMLElement>(`span[data-anchor="${anchor}"]`);
                  if (el) openCitations(el);
                },
              },
            ]
          : []),
        anchor
          ? { label: "Non più collegabile", icon: <MdLinkOff />, onSelect: () => removeAnchor(anchor) }
          : {
              label: "Rendi collegabile",
              icon: <MdFormatQuote />,
              hint: shortcutLabel("anchor"),
              disabled: !hasSelection || Boolean(page?.pdf),
              onSelect: makeAnchor,
            },
      ],
      [
        { label: "Taglia", icon: <MdContentCut />, hint: `${modKeyLabel()} X`, disabled: !hasSelection, onSelect: () => clipboardCommand("cut") },
        { label: "Copia", icon: <MdContentCopy />, hint: `${modKeyLabel()} C`, disabled: !hasSelection, onSelect: () => clipboardCommand("copy") },
        { label: "Incolla", icon: <MdContentPaste />, hint: `${modKeyLabel()} V`, onSelect: () => void pasteFromMenu() },
      ],
      [
        { label: "Annulla", icon: <MdUndo />, hint: shortcutLabel("undo"), onSelect: handleUndo },
        { label: "Ripeti", icon: <MdRedo />, hint: shortcutLabel("redo"), onSelect: handleRedo },
      ],
    ];
  }

  const splitQ = splitQuery.trim().toLowerCase();
  const splitList = splitCandidates
    .filter((n) => n.id !== note.id && n.title.toLowerCase().includes(splitQ))
    .slice(0, 30);

  if (loadFailed) {
    return (
      <p className="nq-loading nq-loading--error" role="alert">
        Impossibile aprire la nota (dettagli nella console).
      </p>
    );
  }
  if (!ready || !page) return <p className="nq-loading">Caricamento…</p>;

  const savedLabel = saving
    ? "Salvataggio…"
    : `Salvato automaticamente · ${new Date(savedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`;

  const kicker = pathLabel || "Senza cartella";
  const createdLabel = new Date(note.createdAt).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  // Su un blocco PDF i comandi del testo non servono (si scrive solo a mano).
  const textOff = mode !== "text" || Boolean(page.pdf);
  const pdfBlockId = page.pdf?.id ?? null;


  const titleBlock = (
    <div className="nq-page-titleblock">
      <textarea
        ref={titleInputRef}
        className="nq-page-title"
        value={title}
        rows={1}
        placeholder="Senza titolo"
        maxLength={120}
        aria-label="Titolo della nota"
        onChange={(e) => handleTitle(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          // Invio e Tab passano al testo della pagina; Shift+Tab non fa uscire dall'editor.
          if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
            e.preventDefault();
            editorRef.current?.focus();
          } else if (e.key === "Tab") {
            e.preventDefault();
          }
        }}
      />
      <div className="nq-props">
        <span className="nq-chip nq-chip--prop">
          <MdOutlineCalendarToday aria-hidden="true" /> Creata {createdLabel}
        </span>
        <span>{pages.length === 1 ? "1 pagina" : `${pages.length} pagine`}</span>
      </div>
    </div>
  );

  // ---------------- Pezzi in comune tra desktop (menu) e telefono (fogli dal basso) ----------------

  const tagRow = (
    <div className="nq-tag-row">
      {note.tags.map((tag) => (
        <span key={tag} className="nq-chip">
          #{tag}
          <button type="button" onClick={() => void removeTag(tag)} aria-label={`Rimuovi il tag ${tag}`}>
            <MdClose />
          </button>
        </span>
      ))}
      <input
        className="nq-tag-input"
        value={tagDraft}
        placeholder="+ tag"
        maxLength={24}
        aria-label="Aggiungi un tag"
        onChange={(e) => setTagDraft(e.target.value)}
        onKeyDown={handleTagKey}
        onBlur={() => void addTag()}
      />
    </div>
  );

  const exportItems = (
    <>
      <button type="button" onClick={() => void exportAs("pdf")}>
        <strong>PDF</strong>
        <span>Una pagina PDF per ogni pagina della nota</span>
      </button>
      <button type="button" onClick={() => void exportAs("png")}>
        <strong>Immagine PNG</strong>
        <span>Alta risoluzione, tutte le pagine in verticale</span>
      </button>
      <button type="button" onClick={() => void exportAs("jpg")}>
        <strong>Immagine JPG</strong>
        <span>Più leggera del PNG</span>
      </button>
      <button type="button" onClick={() => void exportAs("md")}>
        <strong>Markdown (.md)</strong>
        <span>Solo testo, senza la scrittura a mano</span>
      </button>
      <button type="button" onClick={() => void exportAs("copy")}>
        <strong>Copia Markdown</strong>
        <span>Negli appunti</span>
      </button>
      <label className="nq-menu-check">
        <input type="checkbox" checked={lightExport} onChange={(e) => setLightExport(e.target.checked)} />
        Sfondo chiaro (consigliato per stampare)
      </label>
      <label className="nq-menu-check">
        <input type="checkbox" checked={exportMarks} onChange={(e) => setExportMarks(e.target.checked)} />
        Mostra i segni nelle pagine (PDF e immagini)
      </label>
    </>
  );

  const trashButton = (
    <ConfirmButton
      className="nq-menu-danger"
      label="Sposta nel cestino"
      confirmLabel={phone ? "Sicuro? Tocca ancora" : "Sicuro? Clicca ancora"}
      onConfirm={() => {
        setMenu(null);
        onTrash();
      }}
    />
  );

  // sul telefono lo stato del salvataggio sta nella barra in alto e il cestino nel foglio ⋯
  const moreItems = (
    <>
      {!phone && <p className="nq-menu-status">{savedLabel}</p>}
      <p className="nq-menu-status">
        {kicker} · Modificata {formatWhen(note.updatedAt).toLowerCase()}
      </p>
      <label className="nq-menu-field">
        <span>Font della nota</span>
        <select
          className="nq-tsel"
          value={noteFont ?? ""}
          onChange={(e) => void changeNoteFont((e.target.value || null) as NoteFont | null)}
        >
          <option value="">Font del tema</option>
          {NOTE_DEFAULT_FONTS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <div className="nq-menu-field" role="group" aria-label="Colore del titolo">
        <span>Colore del titolo</span>
        <span className="nq-title-colors">
          <button
            type="button"
            className="nq-title-default"
            aria-pressed={titleColor === null}
            title="Torna al colore del tema"
            onClick={() => changeTitleColor(null)}
          >
            Predefinito
          </button>
          {TITLE_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              className="nq-ink-dot"
              aria-pressed={titleColor === c.color}
              style={{ background: c.color }}
              aria-label={`Titolo: ${c.label}`}
              title={c.label}
              onClick={() => changeTitleColor(c.color)}
            />
          ))}
          <label
            className={`nq-ink-dot nq-ink-custom${titleColor && !TITLE_COLORS.some((c) => c.color === titleColor) ? " is-on" : ""}`}
            title="Colore libero"
            style={titleColor && !TITLE_COLORS.some((c) => c.color === titleColor) ? { background: titleColor } : undefined}
          >
            <input
              type="color"
              value={isTitleColor(titleColor) ? titleColor : "#1c7ed6"}
              onChange={(e) => changeTitleColor(e.target.value.toLowerCase())}
              aria-label="Titolo: colore libero"
            />
          </label>
        </span>
        {titleColor && titleAdjusted && <small className="nq-title-warn">Adattato per leggibilità su questo sfondo</small>}
      </div>
      <label className="nq-menu-check nq-menu-check--pref">
        <input type="checkbox" checked={codeDetectOn} onChange={toggleCodeDetect} />
        <span>
          Riconosci il codice incollato
          {!phone && <small>{modKeyLabel()}+Shift+V incolla sempre come testo</small>}
        </span>
      </label>
      {!phone && (
        <button
          type="button"
          onClick={() => {
            setMenu(null);
            setToolbarSetup(true);
          }}
        >
          <MdTune aria-hidden="true" /> Personalizza la barra degli strumenti…
        </button>
      )}
      {!phone && trashButton}
    </>
  );

  const fontSelect = (
    <select
      className="nq-tsel nq-tsel--font"
      value={fontKey}
      disabled={textOff}
      onChange={(e) => handleFont(e.target.value)}
      aria-label="Font della selezione"
      title="Font della selezione"
    >
      <option value="">{noteFont ? "Font della nota" : "Font del tema"}</option>
      {NOTE_FONTS.map((f) => (
        <option key={f.key} value={f.key} disabled={f.key === "punti" && !inTitle && fontKey !== "punti"}>
          {f.label}
        </option>
      ))}
    </select>
  );

  const sizeControl = (
    <span className="nq-tsize">
      <button type="button" className="nq-tsize-btn" disabled={textOff} onClick={() => handleFontSize(fontSize - 1)} aria-label="Riduci il testo" title="Riduci il testo">
        A−
      </button>
      <NumberField className="nq-size-input" value={fontSize} min={SIZE_MIN} max={SIZE_MAX} disabled={textOff} onCommit={handleFontSize} aria-label="Dimensione del testo in pixel" title={`Dimensione del testo (${SIZE_MIN}–${SIZE_MAX} px)`} />
      <button type="button" className="nq-tsize-btn" disabled={textOff} onClick={() => handleFontSize(fontSize + 1)} aria-label="Ingrandisci il testo" title="Ingrandisci il testo">
        A+
      </button>
    </span>
  );

  const textColorPanel = (
    <>
      <div className="nq-swatch-grid">
        <button type="button" className="nq-sw nq-sw--theme" aria-label="Colore del tema" title="Colore del tema" aria-pressed={colorKey === ""} onClick={() => handleTextColor(null)}>
          <MdFormatColorReset />
        </button>
        {TEXT_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            className="nq-sw nq-sw--ink"
            data-color={c.key}
            aria-label={c.label}
            title={c.label}
            aria-pressed={colorKey === c.key}
            onClick={() => handleTextColor(c.key)}
          />
        ))}
      </div>
      <label className="nq-sw-custom-row">
        <input type="color" value={textColor} onChange={(e) => handleCustomTextColor(e.target.value)} />
        <span>Altro colore…</span>
      </label>
    </>
  );

  const markPanel = (
    <>
      <div className="nq-swatch-grid">
        <button type="button" className="nq-sw nq-sw--mark" data-mark={MARK_THEME} aria-label="Colore del tema" title="Colore del tema" onClick={() => handleMark(MARK_THEME)} />
        {MARK_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            className="nq-sw nq-sw--mark"
            data-mark={c.key}
            aria-label={c.label}
            title={c.label}
            onClick={() => handleMark(c.key)}
          />
        ))}
      </div>
      <button type="button" className="nq-menu-reset nq-menu-reset--after" onClick={() => handleMark(null)}>
        <strong>Togli l'evidenziatura</strong>
      </button>
    </>
  );

  const viewsItems = (
    <>
      {store.collections
        .filter((c) => c.deletedAt === null)
        .map((c) => (
          <button key={c.id} type="button" role="menuitem" onClick={() => void insertView(c.id)}>
            <strong>{c.name}</strong>
            <span>{fieldsOf(store, c.id).length} campi</span>
          </button>
        ))}
      <button type="button" role="menuitem" onClick={() => void insertView("nuova")}>
        <strong>+ Nuova raccolta</strong>
        <span>Con i campi Titolo, Stato e Data</span>
      </button>
    </>
  );

  const pageColorControls = (
    <>
      <span className="nq-swatches" role="group" aria-label="Colore della pagina">
        <button
          type="button"
          className="nq-psw nq-psw--theme"
          aria-label="Pagina: colore del tema"
          title="Pagina: colore del tema"
          aria-pressed={page.color === null}
          onClick={() => void changePageColor(null)}
        />
        {PAGE_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            className="nq-psw"
            data-k={c.key}
            aria-label={`Pagina: ${c.label}`}
            title={`Pagina: ${c.label}`}
            aria-pressed={page.color === c.key}
            onClick={() => void changePageColor(c.key)}
          />
        ))}
        <label
          className="nq-psw nq-psw--custom"
          title="Pagina: altro colore"
          data-on={page.color !== null && !isPageColorKey(page.color) ? "" : undefined}
          style={page.color !== null && !isPageColorKey(page.color) ? { background: page.color } : undefined}
        >
          <input
            type="color"
            value={customPageColor(page.color)}
            onChange={(e) => void changePageColor(e.target.value)}
            aria-label="Pagina: altro colore"
          />
        </label>
      </span>
      <ToolButton label="Applica il colore a tutte le pagine" legend="tutte" text={phone ? "A tutte" : undefined} icon={<MdDoneAll />} onClick={() => void applyColorToAll()} />
      <select
        className="nq-tsel"
        value={page.background}
        onChange={(e) => void changeBackground(e.target.value as PageBackground)}
        aria-label="Sfondo della pagina"
        title="Sfondo: puntini, quadretti, righe"
      >
        {BACKGROUND_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  );

  const pagesPanel = (
    <>
      <div className="nq-pages-head">
        <span>Pagine</span>
        <span>{pages.length}</span>
      </div>
      <div className="nq-pages-list">
        {pages.map((p, i) => (
          <div key={p.id} className={`nq-thumb-wrap${i === index ? " is-active" : ""}`}>
            <div
              className="nq-thumb"
              role="button"
              tabIndex={0}
              aria-label={`Vai alla pagina ${i + 1}`}
              aria-current={i === index ? "page" : undefined}
              onClick={() => {
                setIndex(i);
                if (phone) setMenu(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIndex(i);
                }
              }}
            >
              <PageThumb page={p} kicker={kicker} dateLabel={monthYear(note.createdAt)} />
            </div>
            <div className="nq-thumb-foot">
              <span>Pagina {i + 1}</span>
              <span className="nq-thumb-tools">
                <button type="button" disabled={i === 0} onClick={() => void movePage(i, i - 1)} aria-label={`Sposta la pagina ${i + 1} prima`}>
                  <MdArrowUpward />
                </button>
                <button type="button" disabled={i === pages.length - 1} onClick={() => void movePage(i, i + 1)} aria-label={`Sposta la pagina ${i + 1} dopo`}>
                  <MdArrowDownward />
                </button>
                {pages.length > 1 && (
                  <ConfirmButton className="nq-thumb-del" label="✕" confirmLabel="Elimina?" onConfirm={() => removePage(p.id)} />
                )}
              </span>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="nq-btn nq-btn--block"
        onClick={() => {
          if (phone) setMenu(null);
          void handleAddPage();
        }}
      >
        <MdAdd /> Aggiungi pagina
      </button>
    </>
  );

  /** Griglia degli allegati: pop-up della barra in basso (desktop) o foglio "Opzioni della nota" (telefono). */
  const attachmentsGallery = (
    <AttachmentsGallery
      attachments={attachments}
      noteDir={note.diskPath}
      placesOf={(name) => attachmentPlaces(pagesRef.current, name)}
      nextShow={(name) => attachmentCycle.current.get(name) ?? 0}
      onInsert={(a) => {
        setMenu(null);
        void insertAttachment(a);
      }}
      onShow={(a) => {
        const places = attachmentPlaces(pagesRef.current, a.name);
        if (places.length === 0) return;
        const i = (attachmentCycle.current.get(a.name) ?? 0) % places.length;
        attachmentCycle.current.set(a.name, (i + 1) % places.length);
        setMenu(null);
        goToAttachment(a.name, places[i]);
      }}
      onOpen={(a) => {
        setMenu(null);
        void openAttachment(a);
      }}
      onRemove={(a) => void removeAttachment(a)}
      onDragStart={phone ? undefined : startAttachmentDrag}
    />
  );

  /**
   * Trascinamento di un allegato dal pop-up nella pagina, con i puntatori: il drag-and-drop HTML non va bene perché
   * la finestra intercetta i file trascinati dall'esterno (DropOverlay). Sotto i 5 px resta un clic (inserisci nel
   * cursore); oltre, il pop-up si chiude, un fantasma segue il puntatore e il cursore della pagina mostra il punto.
   * Si inserisce solo rilasciando sul testo di una pagina normale; altrove, con Esc o pointercancel, niente.
   */
  function startAttachmentDrag(attachment: Attachment, e: ReactPointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let ghost: HTMLDivElement | null = null;
    const canDrop = () => mode === "text" && !page?.pdf;
    // Il cursore di prima: se il trascinamento non inserisce niente, si rimette lì.
    const before = insertionPoint();
    const onMove = (ev: PointerEvent) => {
      // Rilascio perso (Alt+Tab, finestra di sistema): niente pointerup, quindi si annulla qui.
      if (ghost && ev.buttons === 0) {
        finish(null);
        return;
      }
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        ghost = document.createElement("div");
        ghost.className = "nq-agal-ghost";
        ghost.textContent = attachment.name;
        document.body.append(ghost);
        setMenu(null);
        if (canDrop()) editorRef.current?.focus({ preventScroll: true });
      }
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      const root = editorRef.current;
      const range = root && canDrop() ? caretAt(root, ev.clientX, ev.clientY) : null;
      if (range) {
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    };
    const finish = (ev: PointerEvent | null) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onCancel);
      if (!ghost) return;
      ghost.remove();
      ghost = null;
      const root = editorRef.current;
      const range = ev && root && canDrop() ? caretAt(root, ev.clientX, ev.clientY) : null;
      if (range) {
        void insertAttachment(attachment, range);
        return;
      }
      if (before && root?.contains(before.startContainer)) {
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(before);
      }
    };
    const onUp = (ev: PointerEvent) => finish(ev);
    const onCancel = () => finish(null);
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === "Escape" && ghost) {
        ev.stopPropagation();
        finish(null);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onCancel);
  }

  /** Apre o chiude il pop-up degli allegati; prima salva la pagina, così i punti contano le modifiche appena fatte. */
  function toggleAttachments() {
    if (menu === "attachments") {
      setMenu(null);
      return;
    }
    commitEditor();
    setMenu("attachments");
  }

  const linkInput = (
    <span className="nq-link-pop">
      <input
        autoFocus
        value={linkUrl}
        placeholder="https://…"
        aria-label="Indirizzo del link"
        onChange={(e) => setLinkUrl(e.target.value)}
        onKeyDown={(e) => {
          // senza preventDefault l'Invio, finito applyLink, arriverebbe alla pagina e sostituirebbe il testo del link
          if (e.key === "Enter") {
            e.preventDefault();
            applyLink();
          }
          if (e.key === "Escape") setLinkOpen(false);
        }}
      />
      <button type="button" className="nq-icon-btn" onClick={applyLink} aria-label="Applica il link">
        <MdAdd />
      </button>
    </span>
  );

  const inkColors = (
    <span className="nq-ink-colors">
      {(phone ? [THEME_INK, ...INK_COLORS.slice(0, 6)] : INK_COLORS).map((c) => (
        <button
          key={c}
          type="button"
          className="nq-ink-dot"
          aria-pressed={c === color}
          style={{ background: c === THEME_INK ? "var(--text-primary)" : c }}
          onClick={() => setColor(c)}
          aria-label={c === THEME_INK ? "Inchiostro del tema" : `Colore ${c}`}
        />
      ))}
      <label
        className={`nq-ink-dot nq-ink-custom${INK_COLORS.includes(color) ? "" : " is-on"}`}
        title="Colore personalizzato"
        style={INK_COLORS.includes(color) ? undefined : { background: color }}
      >
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colore personalizzato" />
      </label>
    </span>
  );

  const sizeSelect = (
    <select className="nq-tsel" value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Spessore" title="Spessore">
      {INK_SIZES.map((s) => (
        <option key={s} value={s}>
          {s} px
        </option>
      ))}
    </select>
  );

  const pageArea = (
    <div ref={scrollWrapRef} className="nq-scroll-wrap">
      {dropDrag && <DropOverlay zone={dropDrag.zone} count={dropDrag.count} />}
      {findOpen && !page.pdf && (
        <FindBar
          pages={pages}
          index={index}
          editorRef={editorRef}
          onGoToPage={setIndex}
          onClose={() => {
            setFindOpen(false);
            editorRef.current?.focus();
          }}
        />
      )}

      <div ref={setScrollEl} className="nq-scroll">
        {page.pdf ? (
          <PdfBlock
            key={page.id}
            page={page}
            info={page.pdf}
            noteDir={note.diskPath}
            header={index === 0 ? titleBlock : null}
            scrollEl={scrollEl}
            zoom={pdfZoom}
            onZoom={setPdfZoom}
            mode={mode}
            tool={tool}
            color={color}
            size={size}
            shapes={shapes}
            onInk={handlePdfInk}
            onInfo={(info) => handlePdfInfo(page.id, info)}
            findOpen={findOpen}
            onCloseFind={() => setFindOpen(false)}
            onNotice={showToast}
            onBackToLink={pdfBlockId && pages.some((p) => pdfLinkIds(p.content).includes(pdfBlockId)) ? () => goToBookmark(pdfBlockId, true) : undefined}
            onQuote={pages.some((p) => !p.pdf) ? quoteFromPdf : undefined}
          />
        ) : (
        <PageSurface
          key={page.id}
          page={page}
          zoom={zoom}
          background={page.background}
          mode={mode}
          tool={tool}
          color={color}
          size={size}
          shapes={shapes}
          header={index === 0 ? titleBlock : null}
          noteFont={noteFont}
          noteDir={note.diskPath}
          editorRef={editorRef}
          onContent={handleTyping}
          onBlockChange={commitEditor}
          onPaste={handlePaste}
          onNotice={showToast}
          onInk={handleInk}
          onEditorKeyDown={handleEditorKey}
          onAfterInput={() => {
            checkSlash(true);
            checkMention(true);
          }}
          collections={collections}
          linkNotes={links.notes}
          onLinkClick={handleLinkClick}
          onAnchorHover={handleAnchorHover}
          onRefClick={(rowId) => {
            const info = rowInfo(store, rowId);
            if (!info) showToast("Riga eliminata per sempre dalla sua raccolta");
            else setRefRow(rowId);
          }}
          onHistory={(direction) => (direction === "undo" ? handleUndo() : handleRedo())}
          onMarkerClick={(el) => openMarkerPopover(el, false)}
          onPdfLinkClick={goToPdfBlock}
          onPageMenu={openPageMenu}
          onPlacePin={placePin}
          onOpenPin={(pin, anchor) => {
            setPageMenu(null);
            setBmPop({ place: "pagina", pageId: page.id, data: pin, anchor, fresh: false });
          }}
          onMovePin={movePin}
        />
        )}
      </div>

      {phone && pages.length > 1 && (
        <button type="button" className="nq-ph-pages" onClick={() => setMenu("pages")} aria-label={`Pagina ${index + 1} di ${pages.length}: gestisci le pagine`}>
          <MdOutlineLayers aria-hidden="true" />
          <b>{index + 1}</b> / {pages.length}
        </button>
      )}
    </div>
  );

  const floating = (
    <>
      {slash && (
        <InsertMenu
          items={slashItems}
          active={slash.active}
          left={slash.left}
          top={slash.top}
          onPick={pickInsert}
          onHover={(i) => setSlash({ ...slash, active: i })}
        />
      )}

      {mention && (
        <InsertMenu
          items={mentionItems}
          active={mention.active}
          left={mention.left}
          top={mention.top}
          onPick={pickMention}
          onHover={(i) => setMention({ ...mention, active: i })}
        />
      )}

      {toolbarSetup && <ToolbarSettingsDialog onClose={() => setToolbarSetup(false)} />}
      {toolbarMenu && (
        <PageMenu
          x={toolbarMenu.x}
          y={toolbarMenu.y}
          groups={[[{ label: "Personalizza la barra…", icon: <MdTune />, onSelect: () => setToolbarSetup(true) }]]}
          onClose={() => setToolbarMenu(null)}
        />
      )}

      {citePop && (
        <AnchorCitations
          anchor={citePop.rect}
          notes={citePop.notes}
          currentNoteId={note.id}
          onHover={(inside) => {
            citeInside.current = inside;
            if (!inside && citeHoverId.current !== citePop.id) {
              window.clearTimeout(citeTimer.current);
              citeTimer.current = window.setTimeout(() => setCitePop(null), 250);
            } else window.clearTimeout(citeTimer.current);
          }}
          onOpen={(id, other) => {
            setCitePop(null);
            citeInside.current = false;
            if (id === note.id && !other) showToast("Sei già in questa nota");
            else links.onOpen(id, null, other);
          }}
        />
      )}

      {goneLink && (
        <div className="nq-ref-gone" role="dialog" aria-label="Nota nel cestino">
          <span>
            {goneLink.phrase ? "La frase sta in una nota nel cestino" : "La nota è nel cestino"}: «{goneLink.title.trim() || "Senza titolo"}»
          </span>
          <button
            type="button"
            className="nq-btn nq-btn--small"
            onClick={() => {
              setGoneLink(null);
              links.onRestore(goneLink.noteId);
            }}
          >
            Ripristina
          </button>
          <button type="button" className="nq-icon-btn" aria-label="Chiudi" onClick={() => setGoneLink(null)}>
            ×
          </button>
        </div>
      )}

      {refRow !== null &&
        (() => {
          const info = rowInfo(store, refRow);
          if (!info) return null;
          if (info.row.deletedAt !== null || info.collection.deletedAt !== null) {
            return (
              <div className="nq-ref-gone" role="dialog" aria-label="Riga eliminata">
                <span>
                  Riga eliminata da «{info.collection.name}»
                  {info.collection.deletedAt !== null ? " (la raccolta è nel cestino)" : ""}
                </span>
                {info.collection.deletedAt === null && (
                  <button
                    type="button"
                    className="nq-btn nq-btn--small"
                    onClick={() => {
                      setRefRow(null);
                      void restoreRow(info.row.id).catch(() => showToast("Impossibile ripristinare la riga"));
                    }}
                  >
                    Ripristina
                  </button>
                )}
                <button type="button" className="nq-icon-btn" aria-label="Chiudi" onClick={() => setRefRow(null)}>
                  ×
                </button>
              </div>
            );
          }
          return (
            <RowCard
              collectionName={info.collection.name}
              fields={info.fields}
              row={info.row}
              notes={collections.notes}
              ctx={{ now: new Date(), noteTitle: (id) => collections.notes.find((n) => n.id === id)?.title ?? null }}
              onCell={(f, v) => void setCell(info.row.id, f.id, v).catch(() => showToast("Impossibile salvare la cella"))}
              onDelete={() => {
                setRefRow(null);
                void trashRow(info.row.id).catch(() => showToast("Impossibile eliminare la riga"));
              }}
              onClose={() => setRefRow(null)}
              onOpenNote={(id) => {
                setRefRow(null);
                collections.onOpenNote(id);
              }}
              onNotice={showToast}
            />
          );
        })()}

      {bmPop && bmPop.pageId === page.id && (
        <BookmarkPopover
          key={bmPop.data.id}
          data={bmPop.data}
          anchor={bmPop.anchor}
          fresh={bmPop.fresh}
          onChange={changeBookmark}
          onDelete={() => deleteBookmark(bmPop.place, bmPop.data.id)}
          onClose={closeBookmarkPopover}
        />
      )}

      {pdfAsk && (
        <PdfRangeDialog
          name={pdfAsk.file.name}
          pages={pdfAsk.inspection.pages}
          onCancel={() => setPdfAsk(null)}
          onConfirm={(from, to) => {
            const ask = pdfAsk;
            setPdfAsk(null);
            void finishPdfInsert(ask.file, ask.inspection, ask.at, ask.pageId, from, to);
          }}
        />
      )}

      {pageMenu && <PageMenu x={pageMenu.x} y={pageMenu.y} groups={pageMenuGroups(pageMenu.marker, pageMenu.hasSelection, pageMenu.pdfLink, pageMenu.anchor)} onClose={() => setPageMenu(null)} />}

      {toast && (
        <div className={`nq-toast${toastAction ? " nq-toast--action" : ""}`} role="status">
          {toast}
          {toastAction && (
            <button type="button" className="nq-toast-btn" onMouseDown={(e) => e.preventDefault()} onClick={toastAction.run}>
              {toastAction.label}
            </button>
          )}
        </div>
      )}
    </>
  );

  // I pulsanti delle barre non rubano la selezione al testo (né chiudono la tastiera), salvo select e campi.
  const keepSelection = (e: { target: EventTarget; preventDefault: () => void }) => {
    if (!(e.target instanceof HTMLSelectElement) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
  };

  // ---------------- Telefono (docs/mockup/mobile/quaderno.html) ----------------

  if (phone) {
    const closeThen = (action: () => void) => {
      setMenu(null);
      action();
    };
    return (
      <div className="nq-editor nq-editor--phone">
        <header className="nq-ph-head">
          {onClose && (
            <button type="button" className="nq-icon-btn" onClick={onClose} aria-label="Chiudi la nota">
              <MdArrowBack />
            </button>
          )}
          <span className="nq-ph-title">{title || "Senza titolo"}</span>
          <span className="nq-ph-saved" aria-live="polite">
            {saving ? "Salvataggio…" : "Salvato"}
          </span>
          <button
            type="button"
            className={`nq-icon-btn nq-star${note.starred ? " is-on" : ""}`}
            onClick={onToggleStar}
            aria-label={note.starred ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
            aria-pressed={note.starred}
          >
            {note.starred ? <MdStar /> : <MdOutlineStarBorder />}
          </button>
          <button type="button" className="nq-icon-btn" aria-label="Opzioni della nota" aria-expanded={menu === "note"} onClick={() => setMenu("note")}>
            <MdMoreHoriz />
          </button>
        </header>

        {pageArea}

        {mode === "ink" ? (
          <div className="nq-ph-bar nq-ph-bar--ink" role="toolbar" aria-label="Scrittura a mano" onMouseDown={keepSelection}>
            <ToolButton label="Penna" icon={<MdOutlineEdit />} pressed={tool === "pen"} onClick={() => setTool("pen")} />
            <ToolButton label="Evidenziatore" icon={<MdOutlineBorderColor />} pressed={tool === "highlighter"} onClick={() => setTool("highlighter")} />
            <ToolButton label="Gomma" icon={<MdOutlineBackspace />} pressed={tool === "eraser"} onClick={() => setTool("eraser")} />
            <ToolButton label="Segno sulla pagina (tocca dove vuoi metterlo)" icon={<MdOutlinePushPin />} pressed={tool === "pin"} disabled={Boolean(page.pdf)} onClick={() => setTool("pin")} />
            <span className="nq-tsep" />
            <span className="nq-ph-scroll">
              {inkColors}
              {sizeSelect}
              <ToolButton
                label={shapes ? "Forme automatiche: accese (tieni fermo a fine tratto)" : "Forme automatiche: spente"}
                icon={<MdOutlineShapeLine />}
                pressed={shapes}
                disabled={tool === "eraser" || tool === "pin"}
                onClick={toggleShapes}
              />
            </span>
            <button type="button" className="nq-ph-done" onClick={() => setMode("text")}>
              Fine
            </button>
          </div>
        ) : (
          <div className="nq-ph-bar" role="toolbar" aria-label="Strumenti di scrittura" onMouseDown={keepSelection}>
            <ToolButton label="Annulla" icon={<MdUndo />} onClick={handleUndo} />
            <ToolButton label="Ripeti" icon={<MdRedo />} onClick={handleRedo} />
            <span className="nq-tsep" />
            <ToolButton label="Formato del testo" icon={<span className="nq-ph-aa">Aa</span>} pressed={menu === "format"} onClick={() => setMenu(menu === "format" ? null : "format")} />
            <ToolButton label="Grassetto" icon={<MdFormatBold />} pressed={boldOn} onClick={() => exec("bold")} />
            <ToolButton label="Corsivo" icon={<MdFormatItalic />} pressed={italicOn} onClick={() => exec("italic")} />
            <ToolButton label="Elenco puntato" icon={<MdFormatListBulleted />} onClick={() => exec("insertUnorderedList")} />
            <ToolButton label="Checklist" icon={<MdChecklist />} onClick={handleChecklist} />
            <span className="nq-tsep" />
            <ToolButton
              label="Inserisci"
              icon={<MdAdd />}
              pressed={menu === "insert"}
              onClick={() => {
                commitEditor();
                setMenu(menu === "insert" ? null : "insert");
              }}
            />
            <ToolButton label="Scrittura a mano" icon={<MdOutlineGesture />} onClick={() => setMode("ink")} />
          </div>
        )}

        {menu === "format" && (
          <BottomSheet label="Formato del testo" onClose={() => setMenu(null)}>
            <h5>Paragrafo</h5>
            <div className="nq-ph-chips">
              {(
                [
                  ["p", "Testo"],
                  ["h1", "Titolo 1"],
                  ["h2", "Titolo 2"],
                  ["h3", "Titolo 3"],
                ] as const
              ).map(([value, label]) => (
                <button key={value} type="button" className="nq-ph-chip" aria-pressed={block === value} onClick={() => handleBlockChange(value)}>
                  {label}
                </button>
              ))}
            </div>
            <h5>Font e dimensione</h5>
            <div className="nq-ph-row">
              {fontSelect}
              {sizeControl}
            </div>
            <h5>Stile</h5>
            <div className="nq-ph-seg">
              <ToolButton label="Grassetto" icon={<MdFormatBold />} pressed={boldOn} onClick={() => exec("bold")} />
              <ToolButton label="Corsivo" icon={<MdFormatItalic />} pressed={italicOn} onClick={() => exec("italic")} />
              <ToolButton label="Sottolineato" icon={<MdFormatUnderlined />} onClick={() => exec("underline")} />
              <ToolButton label="Barrato" icon={<MdFormatStrikethrough />} onClick={() => exec("strikeThrough")} />
              <ToolButton label="Cancella la formattazione" text="Pulisci" icon={<MdFormatClear />} onClick={() => withSelection(clearFormatting)} />
            </div>
            <h5>Colore del testo</h5>
            <div className="nq-menu nq-menu--sheet">{textColorPanel}</div>
            <h5>Evidenziatore</h5>
            <div className="nq-menu nq-menu--sheet">{markPanel}</div>
          </BottomSheet>
        )}

        {menu === "insert" && (
          <BottomSheet label="Inserisci" onClose={() => setMenu(null)}>
            <h5>Inserisci</h5>
            <div className="nq-ph-tiles">
              <button type="button" onClick={() => closeThen(insertTable)}>
                <MdOutlineTableChart aria-hidden="true" /> Tabella
              </button>
              <button type="button" onClick={() => closeThen(() => insertCodeBlock())}>
                <MdCode aria-hidden="true" /> Codice
              </button>
              <button type="button" disabled={busy} onClick={() => closeThen(() => void pickAndInsert("image"))}>
                <MdOutlineImage aria-hidden="true" /> Immagine
              </button>
              <button type="button" onClick={() => closeThen(() => void pickFiles())}>
                <MdOutlineAttachFile aria-hidden="true" /> File
              </button>
              <button type="button" onClick={() => closeThen(openLink)}>
                <MdLink aria-hidden="true" /> Link
              </button>
              <button type="button" onClick={() => setMenu("views")}>
                <MdOutlineStorage aria-hidden="true" /> Raccolta
              </button>
              <button type="button" onClick={() => closeThen(insertBookmark)}>
                <MdOutlineBookmarkAdd aria-hidden="true" /> Segno
              </button>
              {onStorePdf && (
                <button type="button" disabled={busy} onClick={() => closeThen(() => void pickPdf())}>
                  <MdOutlinePictureAsPdf aria-hidden="true" /> PDF
                </button>
              )}
            </div>
          </BottomSheet>
        )}

        {menu === "views" && (
          <BottomSheet label="Vista di una raccolta" onClose={() => setMenu(null)}>
            <h5>Vista di una raccolta</h5>
            <div className="nq-menu nq-menu--sheet" role="menu" aria-label="Raccolte">
              {viewsItems}
            </div>
          </BottomSheet>
        )}

        {linkOpen && (
          <BottomSheet label="Link" onClose={() => setLinkOpen(false)}>
            <h5>Link</h5>
            {linkInput}
          </BottomSheet>
        )}

        {menu === "note" && (
          <BottomSheet label="Opzioni della nota" onClose={() => setMenu(null)}>
            <h5>Tag</h5>
            {tagRow}
            {attachments.length > 0 && (
              <>
                <h5>Allegati ({attachments.length})</h5>
                {attachmentsGallery}
              </>
            )}
            <h5>Pagine</h5>
            <div className="nq-ph-thumbs">
              {pages.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className="nq-pdot"
                  aria-pressed={i === index}
                  aria-label={`Pagina ${i + 1}`}
                  onClick={() => {
                    setIndex(i);
                    setMenu(null);
                  }}
                >
                  <PageThumb page={p} kicker={kicker} dateLabel={monthYear(note.createdAt)} />
                </button>
              ))}
              <button type="button" className="nq-ph-newpage" aria-label="Aggiungi pagina" onClick={() => closeThen(() => void handleAddPage())}>
                <MdAdd />
              </button>
            </div>
            <div className="nq-ph-list">
              <button type="button" onClick={() => setMenu("pages")}>
                <MdOutlineLayers aria-hidden="true" /> Gestisci le pagine <small>{pages.length === 1 ? "1 pagina" : `${pages.length} pagine`}</small>
              </button>
              <button type="button" onClick={() => setMenu("page")}>
                <MdFormatColorText aria-hidden="true" /> Colore e sfondo della pagina
                <small>{BACKGROUND_OPTIONS.find((o) => o.value === page.background)?.label}</small>
              </button>
              <button type="button" disabled={busy} onClick={() => setMenu("export")}>
                <MdOutlineFileUpload aria-hidden="true" /> Esporta <small>PDF, Markdown, immagine</small>
              </button>
              <button type="button" onClick={() => setMenu("more")}>
                <MdMoreHoriz aria-hidden="true" /> Titolo, font e altro
              </button>
            </div>
            <div className="nq-menu nq-menu--sheet">{trashButton}</div>
          </BottomSheet>
        )}

        {menu === "pages" && (
          <BottomSheet label="Gestisci le pagine" onClose={() => setMenu(null)}>
            <div className="nq-pages-pop nq-ph-pages-panel">{pagesPanel}</div>
          </BottomSheet>
        )}

        {menu === "page" && (
          <BottomSheet label="Colore e sfondo della pagina" onClose={() => setMenu(null)}>
            <h5>Colore e sfondo della pagina</h5>
            <div className="nq-ph-row nq-ph-row--wrap">{pageColorControls}</div>
          </BottomSheet>
        )}

        {menu === "export" && (
          <BottomSheet label="Esporta" onClose={() => setMenu(null)}>
            <h5>Esporta</h5>
            <div className="nq-menu nq-menu--sheet">{exportItems}</div>
          </BottomSheet>
        )}

        {menu === "more" && (
          <BottomSheet label="Titolo, font e altro" onClose={() => setMenu(null)}>
            <h5>Titolo, font e altro</h5>
            <div className="nq-menu nq-menu--sheet">{moreItems}</div>
          </BottomSheet>
        )}

        {floating}
      </div>
    );
  }

  // ---------------- Desktop e tablet ----------------

  // Barra degli strumenti per gruppi (stesso ordine di lib/toolbarConfig.ts): solo i comandi non nascosti; un gruppo
  // senza comandi visibili sparisce con il suo separatore.
  const show = (id: string) => !hiddenTools.has(id);
  const toolGroup = (id: string, nodes: (ReactNode | false)[]) => ({ id, nodes: nodes.filter((n): n is ReactNode => n !== false) });
  const toolbarGroups = [
    toolGroup("modifica", [
      show("undo") && <ToolButton key="undo" label="Annulla" shortcut="undo" icon={<MdUndo />} onClick={handleUndo} />,
      show("redo") && <ToolButton key="redo" label="Ripeti" shortcut="redo" icon={<MdRedo />} onClick={handleRedo} />,
    ]),
    toolGroup("testo", [
      show("block") && (
        <select
          key="block"
          className="nq-tsel"
          value={block}
          disabled={textOff}
          onChange={(e) => handleBlockChange(e.target.value)}
          aria-label="Stile del paragrafo"
          title="Stile del paragrafo"
        >
          <option value="p">Testo normale</option>
          <option value="h1">Titolo 1</option>
          <option value="h2">Titolo 2</option>
          <option value="h3">Titolo 3</option>
        </select>
      ),
      show("font") && <Fragment key="font">{fontSelect}</Fragment>,
      show("size") && <Fragment key="size">{sizeControl}</Fragment>,
    ]),
    toolGroup("formato", [
      show("bold") && <ToolButton key="bold" label="Grassetto" shortcut="bold" icon={<MdFormatBold />} disabled={textOff} onClick={() => exec("bold")} />,
      show("italic") && <ToolButton key="italic" label="Corsivo" shortcut="italic" icon={<MdFormatItalic />} disabled={textOff} onClick={() => exec("italic")} />,
      show("underline") && (
        <ToolButton key="underline" label="Sottolineato" shortcut="underline" icon={<MdFormatUnderlined />} disabled={textOff} onClick={() => exec("underline")} />
      ),
      show("strike") && (
        <ToolButton key="strike" label="Barrato" shortcut="strike" icon={<MdFormatStrikethrough />} disabled={textOff} onClick={() => exec("strikeThrough")} />
      ),
      show("color") && (
        <div key="color" className="nq-menu-anchor">
          <ToolButton
            label="Colore del testo"
            legend="colore"
            icon={<MdFormatColorText className="nq-color-ico" data-color={colorKey || undefined} />}
            disabled={textOff}
            pressed={menu === "color"}
            onClick={() => setMenu(menu === "color" ? null : "color")}
          />
          {menu === "color" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu nq-menu--swatches" role="dialog" aria-label="Colore del testo">
                {textColorPanel}
              </div>
            </>
          )}
        </div>
      ),
      show("mark") && (
        <div key="mark" className="nq-menu-anchor">
          <ToolButton label="Evidenzia" legend="evid." icon={<MdHighlight />} disabled={textOff} pressed={menu === "mark"} onClick={() => setMenu(menu === "mark" ? null : "mark")} />
          {menu === "mark" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu nq-menu--swatches" role="dialog" aria-label="Evidenziatore">
                {markPanel}
              </div>
            </>
          )}
        </div>
      ),
      show("clear") && (
        <ToolButton key="clear" label="Cancella la formattazione" legend="pulisci" icon={<MdFormatClear />} disabled={textOff} onClick={() => withSelection(clearFormatting)} />
      ),
    ]),
    toolGroup("elenchi", [
      show("bullets") && (
        <ToolButton key="bullets" label="Elenco puntato" shortcut="bullets" icon={<MdFormatListBulleted />} disabled={textOff} onClick={() => exec("insertUnorderedList")} />
      ),
      show("checklist") && <ToolButton key="checklist" label="Checklist" shortcut="checklist" icon={<MdChecklist />} disabled={textOff} onClick={handleChecklist} />,
      show("link") && <ToolButton key="link" label="Link" shortcut="link" icon={<MdLink />} disabled={textOff} pressed={linkOpen} onClick={openLink} />,
      show("bookmark") && <ToolButton key="bookmark" label="Inserisci un segno" shortcut="bookmark" icon={<MdOutlineBookmarkAdd />} onClick={insertBookmark} />,
    ]),
    toolGroup("inserisci", [
      show("table") && <ToolButton key="table" label="Inserisci tabella" shortcut="table" icon={<MdOutlineTableChart />} disabled={textOff} onClick={insertTable} />,
      show("code") && <ToolButton key="code" label="Blocco di codice" shortcut="code" icon={<MdCode />} disabled={textOff} onClick={() => insertCodeBlock()} />,
      show("image") && (
        <ToolButton key="image" label="Inserisci immagine" legend="img" icon={<MdOutlineImage />} disabled={busy} onClick={() => void pickAndInsert("image")} />
      ),
      show("file") && <ToolButton key="file" label="Allega file" legend="file" icon={<MdOutlineAttachFile />} onClick={() => void pickFiles()} />,
      show("pdf") && Boolean(onStorePdf) && (
        <ToolButton key="pdf" label="Inserisci un PDF (pagine nuove dopo questa)" legend="pdf" icon={<MdOutlinePictureAsPdf />} disabled={busy} onClick={() => void pickPdf()} />
      ),
      show("views") && (
        <div key="views" className="nq-menu-anchor">
          <ToolButton
            label="Inserisci vista di una raccolta"
            legend="racc."
            icon={<MdOutlineStorage />}
            disabled={textOff}
            pressed={menu === "views"}
            onClick={() => {
              commitEditor();
              setMenu(menu === "views" ? null : "views");
            }}
          />
          {menu === "views" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu" role="menu" aria-label="Vista di una raccolta" onMouseDown={(e) => e.preventDefault()}>
                {viewsItems}
              </div>
            </>
          )}
        </div>
      ),
    ]),
    toolGroup("pagina", [show("pageColor") && <Fragment key="pageColor">{pageColorControls}</Fragment>]),
    toolGroup("altro", [
      show("ink") && (
        <ToolButton
          key="ink"
          label={mode === "ink" ? "Torna al testo" : "Scrittura a mano"}
          legend="mano"
          icon={<MdOutlineGesture />}
          pressed={mode === "ink"}
          onClick={() => setMode(mode === "ink" ? "text" : "ink")}
        />
      ),
      show("help") && Boolean(onOpenShortcuts) && <ToolButton key="help" label="Scorciatoie" shortcut="help" icon={<MdKeyboard />} onClick={() => onOpenShortcuts?.()} />,
    ]),
  ].filter((g) => g.nodes.length > 0);

  return (
    <div className={`nq-editor${compact ? " nq-editor--compact" : ""}`}>
      <header className="nq-ed-head">
        {onToggleSide && (
          <button
            type="button"
            className="nq-icon-btn"
            onClick={onToggleSide}
            aria-label={sideOpen ? "Nascondi la barra laterale" : "Mostra la barra laterale"}
            aria-pressed={sideOpen}
          >
            <MdOutlineViewSidebar />
          </button>
        )}
        <Crumbs items={crumbs} />

        {tagRow}

        <button
          type="button"
          className={`nq-icon-btn nq-star${note.starred ? " is-on" : ""}`}
          onClick={onToggleStar}
          aria-label={note.starred ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
          aria-pressed={note.starred}
          title="Preferiti"
        >
          {note.starred ? <MdStar /> : <MdOutlineStarBorder />}
        </button>

        {onSplit && (
          <div className="nq-menu-anchor">
            <button
              type="button"
              className={`nq-icon-btn${menu === "split" ? " is-on" : ""}`}
              aria-label="Schermo diviso"
              aria-expanded={menu === "split"}
              title="Schermo diviso: affianca un'altra nota"
              onClick={() => {
                setSplitQuery("");
                setMenu(menu === "split" ? null : "split");
              }}
            >
              <MdOutlineVerticalSplit />
            </button>
            {menu === "split" && (
              <>
                <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
                <div className="nq-menu nq-menu--right nq-menu--list" role="dialog" aria-label="Schermo diviso">
                  <input
                    autoFocus
                    className="nq-menu-search"
                    placeholder="Cerca una nota da affiancare…"
                    aria-label="Cerca una nota da affiancare"
                    value={splitQuery}
                    onChange={(e) => setSplitQuery(e.target.value)}
                  />
                  {splitList.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setMenu(null);
                        onSplit(n.id);
                      }}
                    >
                      <strong>{n.title || "Senza titolo"}</strong>
                      <span>{formatWhen(n.updatedAt)}</span>
                    </button>
                  ))}
                  {splitList.length === 0 && <p className="nq-menu-empty">Nessuna nota trovata.</p>}
                </div>
              </>
            )}
          </div>
        )}

        <div className="nq-menu-anchor">
          <button
            type="button"
            className={`nq-icon-btn${menu === "export" ? " is-on" : ""}`}
            disabled={busy}
            aria-label={busy ? "Esportazione in corso" : "Esporta"}
            aria-expanded={menu === "export"}
            title="Esporta (PDF, Markdown, PNG, JPG)"
            onClick={() => setMenu(menu === "export" ? null : "export")}
          >
            <MdOutlineFileUpload />
          </button>
          {menu === "export" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu nq-menu--right" role="dialog" aria-label="Esporta">
                {exportItems}
              </div>
            </>
          )}
        </div>

        <div className="nq-menu-anchor">
          <button
            type="button"
            className={`nq-icon-btn${menu === "more" ? " is-on" : ""}`}
            aria-label="Altre azioni"
            aria-expanded={menu === "more"}
            title="Altre azioni"
            onClick={() => setMenu(menu === "more" ? null : "more")}
          >
            <MdMoreHoriz />
          </button>
          {menu === "more" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu nq-menu--right nq-menu--more" role="dialog" aria-label="Altre azioni">
                {moreItems}
              </div>
            </>
          )}
        </div>

        {onClosePane && (
          <button type="button" className="nq-icon-btn" onClick={onClosePane} aria-label="Chiudi riquadro" title="Chiudi riquadro">
            <MdClose />
          </button>
        )}
      </header>

      <div
        className="nq-toolbar"
        role="toolbar"
        aria-label="Strumenti di scrittura"
        onMouseDown={keepSelection}
        onContextMenu={(e) => {
          e.preventDefault();
          setToolbarMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {toolbarGroups.length > 0 ? (
          toolbarGroups.map((g, i) => {
            const info = TOOLBAR_GROUPS.find((t) => t.id === g.id);
            return (
              <Fragment key={g.id}>
                {i > 0 && <span className="nq-tsep" />}
                {/* Il nome del gruppo sopra i suoi comandi. */}
                <div className="nq-tgroup" role="group" aria-label={info?.label}>
                  <span className="nq-tgroup-label" aria-hidden="true">
                    {info?.short}
                  </span>
                  <div className="nq-tgroup-items">{g.nodes}</div>
                </div>
              </Fragment>
            );
          })
        ) : (
          <button type="button" className="nq-tb-empty" onClick={() => setToolbarSetup(true)}>
            <MdTune aria-hidden="true" /> Barra nascosta: scegli cosa vedere
          </button>
        )}
        {linkOpen && linkInput}
      </div>

      {mode === "ink" && (
        <div className="nq-toolbar nq-ink-bar" role="toolbar" aria-label="Scrittura a mano">
          <ToolButton label="Penna" shortcut="pen" text="Penna" icon={<MdOutlineEdit />} pressed={tool === "pen"} onClick={() => setTool("pen")} />
          <ToolButton label="Evidenziatore" shortcut="highlighter" text="Evidenziatore" icon={<MdOutlineBorderColor />} pressed={tool === "highlighter"} onClick={() => setTool("highlighter")} />
          <ToolButton label="Gomma" shortcut="eraser" text="Gomma" icon={<MdOutlineBackspace />} pressed={tool === "eraser"} onClick={() => setTool("eraser")} />
          <ToolButton label="Segno sulla pagina (clicca dove vuoi metterlo)" shortcut="pinTool" text="Segno" icon={<MdOutlinePushPin />} pressed={tool === "pin"} disabled={Boolean(page.pdf)} onClick={() => setTool("pin")} />
          <ToolButton
            label={shapes ? "Forme automatiche: accese (tieni fermo a fine tratto)" : "Forme automatiche: spente"}
            legend="forme"
            text="Forme"
            icon={<MdOutlineShapeLine />}
            pressed={shapes}
            disabled={tool === "eraser" || tool === "pin"}
            onClick={toggleShapes}
          />
          <span className="nq-tsep" />
          {inkColors}
          {sizeSelect}
        </div>
      )}

      {pageArea}

      <footer className="nq-pagebar">
        <span className="nq-pdots" aria-label="Pagine">
          {pages.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className="nq-pdot"
              aria-pressed={i === index}
              aria-label={`Pagina ${i + 1}`}
              title={`Pagina ${i + 1}`}
              onClick={() => setIndex(i)}
            >
              <PageThumb page={p} kicker={kicker} dateLabel={monthYear(note.createdAt)} />
            </button>
          ))}
        </span>
        <span className="nq-pager">
          <button type="button" className="nq-icon-btn" disabled={index === 0} onClick={() => setIndex(index - 1)} aria-label="Pagina precedente">
            <MdChevronLeft />
          </button>
          Pagina {index + 1} di {pages.length}
          <button type="button" className="nq-icon-btn" disabled={index >= pages.length - 1} onClick={() => setIndex(index + 1)} aria-label="Pagina successiva">
            <MdChevronRight />
          </button>
        </span>
        {attachments.length > 0 && (
          <div className="nq-menu-anchor">
            <button
              ref={attachBtnRef}
              type="button"
              className={`nq-btn nq-btn--small${menu === "attachments" ? " is-on" : ""}`}
              aria-expanded={menu === "attachments"}
              aria-label={`Allegati (${attachments.length})`}
              title="Allegati della nota"
              onClick={toggleAttachments}
            >
              <MdOutlineAttachFile aria-hidden="true" /> {attachments.length}
            </button>
            {menu === "attachments" && (
              <>
                <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
                <div
                  className="nq-menu nq-menu--up nq-att-pop"
                  role="dialog"
                  aria-label="Allegati"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") attachBtnRef.current?.focus();
                  }}
                >
                  {attachmentsGallery}
                </div>
              </>
            )}
          </div>
        )}
        <div className="nq-menu-anchor">
          <button
            type="button"
            className={`nq-btn nq-btn--small${menu === "pages" ? " is-on" : ""}`}
            aria-expanded={menu === "pages"}
            onClick={() => setMenu(menu === "pages" ? null : "pages")}
          >
            <MdOutlineLayers aria-hidden="true" /> Pagine
          </button>
          {menu === "pages" && (
            <>
              <div className="nq-menu-backdrop" onClick={() => setMenu(null)} />
              <div className="nq-menu nq-menu--up nq-pages-pop" role="dialog" aria-label="Gestisci le pagine">
                {pagesPanel}
              </div>
            </>
          )}
        </div>
        <button type="button" className="nq-icon-btn" onClick={() => void handleAddPage()} aria-label="Aggiungi pagina" title="Aggiungi pagina">
          <MdAdd />
        </button>
        <span className="nq-pager nq-pager--muted">{page.pdf ? `PDF · ${pagesLabel(page.pdf)}` : `${wordCount(page.content)} parole`}</span>
        {page.pdf ? (
          <span className="nq-pager">
            <button type="button" className="nq-icon-btn" disabled={pdfZoom <= PDF_ZOOM_MIN} onClick={() => setPdfZoom(Math.max(PDF_ZOOM_MIN, pdfZoom - 10))} aria-label="Riduci lo zoom">
              <MdRemove />
            </button>
            Zoom {pdfZoom}%
            <button type="button" className="nq-icon-btn" disabled={pdfZoom >= PDF_ZOOM_MAX} onClick={() => setPdfZoom(Math.min(PDF_ZOOM_MAX, pdfZoom + 10))} aria-label="Aumenta lo zoom">
              <MdAdd />
            </button>
          </span>
        ) : (
        <span className="nq-pager">
          <button type="button" className="nq-icon-btn" disabled={zoom <= 60} onClick={() => setZoom(zoom - 10)} aria-label="Riduci lo zoom">
            <MdRemove />
          </button>
          Zoom {zoom}%
          <button type="button" className="nq-icon-btn" disabled={zoom >= 160} onClick={() => setZoom(zoom + 10)} aria-label="Aumenta lo zoom">
            <MdAdd />
          </button>
        </span>
        )}
        <span className="nq-pager nq-pager--muted nq-save-status">{savedLabel}</span>
      </footer>

      {floating}
    </div>
  );
}

export default NoteEditor;
