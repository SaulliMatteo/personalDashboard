/**
 * UNICA fonte di verità delle impostazioni.
 *
 * Per aggiungerne una:
 *  1. aggiungi la chiave con il valore di default in DEFAULT_SETTINGS;
 *  2. aggiungi una voce in SETTING_DEFS (gruppo, sezione, etichetta, tipo):
 *     compare da sola dove renderizzi quel gruppo con <SettingsSection>;
 *  3. leggila con useSettings() dove serve.
 * Nessuna migrazione DB: i valori sono righe chiave/valore e le chiavi
 * mancanti ricadono sul default.
 *
 * Gruppi: general/appearance/glow/dashboard hanno la loro scheda in Impostazioni;
 * i gruppi dei widget si modificano dalla rotellina della card nel catalogo
 * (Impostazioni > Widget; ogni widget dichiara il suo gruppo con `settingsGroup`).
 *
 * Raggi, spaziature, font e larghezza della sidebar li decide il tema
 * (src/themes/<id>/tokens.css): non sono più impostazioni.
 */

import { THEMES, THEME_IDS, isThemeId, type ThemeId, type ThemeMode } from "../theme/themes";
import type { ThemeVariants } from "../theme/variants";

/** Palette del glow dei widget: tre colori usati per il bordo "mesh". */
export const GLOW_PALETTES = {
  aurora: { label: "Aurora", colors: ["#c084fc", "#f472b6", "#38bdf8"] },
  sunset: { label: "Tramonto", colors: ["#fb923c", "#f43f5e", "#facc15"] },
  ocean: { label: "Oceano", colors: ["#22d3ee", "#3b82f6", "#a78bfa"] },
  forest: { label: "Foresta", colors: ["#4ade80", "#22c55e", "#a3e635"] },
  mono: { label: "Monocromatica", colors: ["#e5e7eb", "#9ca3af", "#f9fafb"] },
} as const;

export type GlowPaletteKey = keyof typeof GLOW_PALETTES | "accent";

/** Cosa mostra lo spazio dell'intestazione impostato su "Come il tema" (`headerSlot1` = "auto"):
 *  il mini dei mockup. Sono id del registry dei widget, che core non importa. */
export const HEADER_SLOT_AUTO: ThemeVariants<string> = {
  notte: "study",
  opaco: "none",
  quaderno: "none",
  fosforo: "clock",
  vetro: "study",
  ipogeo: "study",
};

export const DEFAULT_SETTINGS = {
  // ---- Generale ----
  userName: "",
  dashboardName: "Personal Dashboard",
  /**
   * Controllo automatico degli aggiornamenti, al massimo una volta al giorno (core/updater/autoCheck.ts): una versione
   * nuova finisce nella campanella. L'interruttore sta in Impostazioni > Generale > Versione e aggiornamenti
   * (UpdateSection), solo dove gli aggiornamenti funzionano: per questo non ha una voce in SETTING_DEFS.
   */
  autoCheckUpdates: true,
  /**
   * La X nasconde la finestra e l'app resta vicino all'orologio (src-tauri/src/app_tray.rs), così Tempo al PC continua
   * a contare. Si cambia in Impostazioni > Generale > Finestra e avvio (WindowSection), solo sul desktop: per questo
   * non ha una voce in SETTING_DEFS. L'avvio col computer non è un'impostazione: lo stato vero lo tiene il sistema.
   */
  closeToTray: true,
  /**
   * In arrivo (core/mail/): controlla le caselle ogni 5 minuti. Senza caselle non va in rete. Solo sul PC, per
   * dispositivo; l'interruttore sta in Impostazioni > In arrivo, per questo non ha una voce in SETTING_DEFS.
   */
  mailEnabled: true,

  // ---- Aspetto ----
  theme: "notte" as ThemeId,
  /** Variante del tema: "auto" segue il sistema. Chi aveva già impostazioni parte dalla variante nativa (convertLegacySettings). */
  themeMode: "auto" as ThemeMode | "auto",
  // Accent per variante: false = si usa l'accent della variante; true = si usa accentColor<Variante>.
  accentOverrideGiorno: false,
  accentColorGiorno: "#3B57D6",
  accentOverrideNotte: false,
  accentColorNotte: "#8EA6FF",
  sidebarPosition: "left" as "left" | "right",
  sidebarShowTitle: true,
  animationsEnabled: true,

  // ---- Effetti (glow) ----
  glowEnabled: true,
  glowSweepOnLoad: true,
  glowPalette: "aurora" as GlowPaletteKey,
  glowHue: 40,
  glowIntensity: 0.7,
  glowRadius: 33,
  glowEdgeSensitivity: 24,
  glowConeSpread: 25,
  glowFillOpacity: 0.5,

  // ---- Effetti dei temi (Vetro ha i suoi, qui sotto) ----
  /** Lo sfondo disegnato dal tema si muove; spento resta fermo. Compare solo coi temi che lo usano (themes/effects.ts). */
  themeAnimatedBackground: true,
  /** Suoni del tema (core/sound/themeSounds.ts): uno per momento dell'app, più l'ambiente. Spenti di default. */
  themeSoundTap: false,
  themeSoundPageChange: false,
  themeSoundTimerStarted: false,
  themeSoundTimerPaused: false,
  themeSoundTaskDone: false,
  themeSoundCycleDone: false,
  themeSoundNotification: false,
  themeSoundError: false,
  themeAmbient: false,
  themeSoundVolume: 60,

  // ---- Effetti del vetro (solo tema Vetro) ----
  /** Il riflesso dentro le card che segue il mouse. */
  glassSheen: true,
  /** La stanza dietro il vetro si muove piano. */
  glassAnimatedWall: true,
  /** Spento ("sfocatura leggera"): meno blur e niente blur sulle card, resta solo sul pannello principale. */
  glassStrongBlur: true,

  // ---- Dashboard ----
  showDashboardHeader: true,
  dashboardGreeting: "time" as "welcome" | "time" | "off",
  // Spazi in alto a destra dell'intestazione: "auto" = come il mockup del tema,
  // "none" = vuoto, altrimenti l'id di un widget con `mini` (vedi features/dashboard/HeaderSlots).
  headerSlot1: "auto",
  headerSlot2: "none",
  gridRows: 4,
  lockLayout: false,
  gridPushDelayMs: 600,
  dragThreshold: 3,
  openDetailOnClick: true,
  showDragGhost: true,
  ghostOpacity: 0.45,
  ghostBlur: 1.5,

  // ---- Widget: Studio ----
  pomodoroWorkMinutes: 25,
  pomodoroShortBreakMinutes: 5,
  pomodoroLongBreakMinutes: 15,
  pomodoroCyclesBeforeLongBreak: 4,
  studyAutoStartNext: true,
  studyDefaultMode: "pomodoro" as "pomodoro" | "stopwatch",
  studySoundEnabled: true,
  studyVolume: 50,
  studyNotificationsEnabled: true,
  studyStopwatchLapMinutes: 60,
  studyAutoStopEnabled: true,
  studyAutoStopMinutes: 10,
  /** Pixy guardiano della concentrazione (widgets/study/timer/focusGuard.ts). Solo Windows e macOS, per dispositivo. */
  studyGuardEnabled: true,
  studyGuardLevel: "normal" as "gentle" | "normal" | "strict",
  studyGuardQuietInCalls: true,
  /**
   * "Distrazioni durante lo studio": categorie separate da virgole (focusGuard.ts), per il Guardiano e per lo Stop
   * automatico. Sincronizzata. Ha preso il posto delle caselle studyAutoStopGame/Video/Chat (convertLegacySettings).
   */
  studyDistractions: "game,social,video",
  /** App consentite in tutte le materie (JSON [{k, n}], focusGuard.ts). Quelle di una materia: subjects.allowed_apps. */
  studyAllowedApps: "",
  studyDailyGoalMinutes: 0,
  studyMinLoggableSeconds: 10,
  studySleepHours: 8,
  /** Vuoto = il colore del tema (`--theme-study-break`). */
  studyBreakColor: "",
  studyShowSubjectsInWidget: true,
  /**
   * Finestra di studio del Pianificatore a ritroso del Calendario ("HH:MM", a mezz'ore; fine "24:00" = mezzanotte):
   * i blocchi si mettono solo lì dentro. Viaggiano col sync: la generazione deve dare lo stesso piano ovunque.
   */
  studyPlanDayStart: "09:00",
  studyPlanDayEnd: "21:00",

  // ---- Widget: Clessidra delle scadenze ----
  /**
   * La scadenza della 1×2: id locale dell'evento (0 = automatica, la prossima). Per dispositivo: l'id locale cambia
   * da un dispositivo all'altro e le dashboard sono diverse. Lo scrive la card: nessuna voce in SETTING_DEFS.
   */
  hourglassEventId: 0,

  // ---- Widget: Carrello ----
  /**
   * Il carrello mostrato dal widget: id locale (0 = tutti). Per dispositivo, come la scadenza della Clessidra: l'id
   * cambia da un dispositivo all'altro. Lo scrive il titolo della card 2×2: nessuna voce in SETTING_DEFS.
   */
  cartWidgetCartId: 0,
  /**
   * Ponte con l'estensione del browser (src-tauri/src/cart_bridge/): apre una porta su questo computer, quindi spento di
   * default e mai sincronizzato. L'interruttore sta nel pannello del Carrello (CartBridgeSettings).
   */
  cartBridgeEnabled: false,

  // ---- Widget: YouTube ----
  youtubeCountAsStudy: false,

  // ---- Widget: Companion ----
  companionName: "Pixy",
  companionPersonality: "cheerful" as "cheerful" | "calm" | "sleepy" | "grumpy",
  companionColor: "text" as "text" | "accent",
  companionShowMouth: true,
  companionBubbles: true,
  companionBubbleRate: "normal" as "rare" | "normal" | "often",
  companionRandomEmotes: true,
  companionEmoteRate: "normal" as "rare" | "normal" | "often",
  companionIdleMinutes: 5,
  companionWatchForegroundApp: true,
  /** Animazioni spente, "id,id,…". Si modifica dalla pagina del Companion: nessuna voce in SETTING_DEFS. */
  companionDisabledAnimations: "",
  /** Sopra questa temperatura (°C, dal widget Meteo) ogni tanto diventa una fiamma. */
  companionHotC: 28,
  /** Sotto questa temperatura (°C, dal widget Meteo) ogni tanto diventa un fiocco di neve. */
  companionColdC: 5,
  /** Categorie scelte a mano per le app, "processo=categoria;…". Si modifica dalla pagina del Companion e da Tempo allo
   *  schermo: nessuna voce in SETTING_DEFS. Sincronizzata: vale anche per le righe arrivate dagli altri dispositivi. */
  companionAppCategories: "",
  // Pixy sul desktop (widgets/companion/desk/, src-tauri/src/desk_pixy/): tutte per dispositivo, solo Windows e macOS.
  // Si cambiano dalla scheda "Sul desktop" della pagina di Pixy e da DeskPixySettings (DeskOptions): nessun
  // controllo automatico (`custom`).
  deskPixyEnabled: false,
  deskPixyPlace: "bar" as "bar" | "corner" | "explore",
  deskPixyWalk: true,
  deskPixyDrag: true,
  /** Le singole azioni di Pixy sul desktop, tutte accese di default (DeskOptions, `Moves` in desk_pixy/motion.rs). */
  deskPixyClimb: true,
  deskPixyThread: true,
  deskPixyJump: true,
  deskPixyHang: true,
  deskPixyPeek: true,
  deskPixyApproach: true,
  deskPixyLook: true,
  deskPixyThrow: true,
  deskPixyShake: true,
  deskPixyPoke: true,
  deskPixyDoubleClick: true,
  deskPixySize: "medium" as "small" | "medium" | "large",
  deskPixyBubbles: "important" as "important" | "all" | "never",
  deskPixyHideFullscreen: true,
  deskPixyHideInCalls: true,
  deskPixyHideWithDashboard: false,
  /** Dove l'hai lasciato: JSON {monitor, x, y} (frazioni dell'area di lavoro), "" = posto di partenza. */
  deskPixyPosition: "",
  /** "Nascondi per un'ora": fino a quando (ms), 0 = non nascosto. */
  deskPixyHiddenUntil: 0,

  // ---- Widget: Meteo ----
  /** Vuota = meteo spento: nessuna richiesta in rete. */
  weatherCity: "",

  // ---- Widget: Monitor di sistema (per dispositivo: hardware diverso su ogni computer) ----
  /** Metriche del widget, "cpu,gpu,…" (widgets/sysmon/lib/metrics.ts); vuota = la scelta di default. Si modifica dal
   *  dialog del widget: nessuna voce in SETTING_DEFS. */
  sysmonMetrics: "",
  /** Ogni quanti secondi si aggiorna (widget e pagina). */
  sysmonInterval: "2" as "1" | "2" | "5",

  // ---- Widget: Tempo allo schermo (conteggio, soglie e filtro per dispositivo; categorie, classi e obiettivo
  // sincronizzati, perché la vista somma i dispositivi) ----
  screentimeEnabled: true,
  /** Minuti senza mouse né tastiera dopo cui sei "via dal PC" (tranne video, musica e chiamate). */
  screentimeIdleMinutes: 3,
  /** Promemoria dopo tanti minuti al PC senza una pausa di 5; 0 = spento. */
  screentimeBreakMinutes: 50,
  /** Obiettivo giornaliero di tempo in focus (minuti); 0 = nessun obiettivo. */
  screentimeFocusGoalMinutes: 240,
  /** Classe di ogni categoria, "categoria=focus|fun|neutral;…" (widgets/screentime/lib/focus.ts); vuota = i default.
   *  Si modifica dalla pagina del widget: nessuna voce in SETTING_DEFS. */
  screentimeFocusClasses: "",
  /** Cosa si somma nel widget e nella pagina (widgets/screentime/lib/devices.ts). Si sceglie nella pagina del
   *  widget: nessuna voce in SETTING_DEFS. */
  screentimeDeviceFilter: "all" as "all" | "computer" | "phone",
  /** "Prima lo studio" (widgets/screentime/lib/studyLock.ts, solo Windows): app di svago bloccate finché non studi
   *  quanto previsto oggi, o fino a `screentimeStudyLockUntil`. Si modifica dalla pagina del widget: nessuna voce
   *  in SETTING_DEFS. Per dispositivo, come il blocco dei limiti. */
  screentimeStudyLockEnabled: false,
  /** Da dove vengono gli obiettivi: obiettivo del giorno delle materie o sessioni di studio di oggi nel Calendario. */
  screentimeStudyLockSource: "subjects" as "subjects" | "planner",
  /** "HH:MM": da quest'ora lo svago è libero comunque; "" = solo dopo lo studio. */
  screentimeStudyLockUntil: "19:00",
  /** App bloccate anche se non sono di svago, JSON [{k, n}]. */
  screentimeStudyLockBlockApps: "",
  /** App di svago mai bloccate (servono per studiare), JSON [{k, n}]. */
  screentimeStudyLockAllowApps: "",

  // ---- Gruppi ----
  /** Il nome della materia in corso arriva ai compagni di gruppo solo se attivo (spento di default). */
  groupsShowSubject: false,
  /** Il tempo delle materie abbinate e confermate entra nei report dei gruppi (spento di default). Senza effetto fino al report per materie. */
  groupsReportSubjects: false,
  // Sync dei propri dati tra i propri dispositivi (core/sync/): spento finché non lo accendi in Account.
  syncEnabled: false,
  /** Le pose vere di Pixy rivelano l'app in primo piano: ai compagni arrivano solo se attivo (spento di default). */
  groupsSharePixy: false,
  /** I fumetti di Pixy ai compagni (solo con le espressioni condivise). */
  groupsSharePixyBubbles: false,
  /** Chi guarda può non vedere i fumetti degli altri anche se li mandano. */
  groupsShowOthersBubbles: true,
  /** Nella Stanza comune si siede anche col timer fermo, per compagnia; "Alzati" lo spegne (acceso di default). */
  groupsSitInRoom: true,
  /** Il foglietto Da fare ai compagni, solo dal vivo (spento di default). */
  groupsShareTodo: false,
  /** Notifica di sistema per i messaggi nuovi dei gruppi. */
  groupsNotifyMessages: true,
  /** Comandi nascosti nella barra degli strumenti delle note, separati da virgole ("" = tutti visibili; widgets/notes/lib/toolbarConfig.ts). */
  notesToolbarHidden: "",
};

export type AppSettings = typeof DEFAULT_SETTINGS;
export type SettingKey = keyof AppSettings;
export type SettingsGroup = "general" | "appearance" | "glow" | "glass" | "themeEffects" | "dashboard" | "study" | "youtube" | "companion" | "weather" | "sysmon" | "screentime" | "groups" | "notes";

interface BaseDef {
  key: SettingKey;
  group: SettingsGroup;
  /** Titoletto sotto cui il campo viene raggruppato (ordine = prima apparizione). */
  section: string;
  label: string;
  description?: string;
  /** Chiave booleana da cui dipende: se è false il campo resta visibile ma disattivato. */
  dependsOn?: SettingKey;
  /** Solo nel layout del desktop: sul telefono (useCompact) il campo non compare, il valore resta. */
  desktopOnly?: true;
  /** Solo dove ci sono i segnali di sistema (Windows e macOS, `systemSignalsAvailable`): altrove non compare. */
  systemSignals?: true;
  /** Solo dove si conta il tempo allo schermo: Windows, macOS e Android (`screenUsageAvailable`). */
  screenUsage?: true;
  /** Lo mostra un pannello del widget (es. GuardSettings dello Studio), non SettingsSection: qui solo la validazione. */
  custom?: true;
  /** Testi da usare su Android, se lì il campo vuol dire altro (es. lo stop automatico dello Studio). */
  android?: { label: string; description?: string };
}

export type SettingDef = BaseDef &
  (
    | { type: "boolean" }
    | { type: "number"; min: number; max: number; step: number; unit?: string; control?: "slider" | "input" }
    | { type: "select"; options: { value: string; label: string }[] }
    /** `themeToken`: il token col colore del tema; il valore vuoto è ammesso e vuol dire "quello del tema". */
    | { type: "color"; themeToken?: `--theme-${string}` }
    | { type: "text"; maxLength: number; placeholder?: string }
  );

/** "00:00", "00:30" … "24:00": orari della finestra di studio del Pianificatore. */
const HALF_HOUR_OPTIONS = Array.from({ length: 49 }, (_, i) => {
  const text = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
  return { value: text, label: text };
});

/** Minuti dalla mezzanotte di un orario "HH:MM" delle impostazioni (null se non valido). */
export function settingTimeMinutes(text: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes >= 0 && minutes <= 1440 ? minutes : null;
}

const GLOW_PALETTE_OPTIONS = [
  ...Object.entries(GLOW_PALETTES).map(([value, p]) => ({ value, label: p.label })),
  { value: "accent", label: "Colore accent" },
];

export const SETTING_DEFS: SettingDef[] = [
  // ======================= GENERALE =======================
  { key: "userName", group: "general", section: "Personalizzazione", type: "text", maxLength: 30, placeholder: "Il tuo nome", label: "Il tuo nome", description: "Usato nel saluto della dashboard." },
  { key: "dashboardName", group: "general", section: "Personalizzazione", type: "text", maxLength: 30, placeholder: "Personal Dashboard", label: "Titolo dell'app", description: "Mostrato in cima alla barra laterale." },

  // ======================= ASPETTO =======================
  {
    key: "theme", group: "appearance", section: "Tema e colori", type: "select", label: "Tema",
    options: THEME_IDS.map((id) => ({ value: id, label: THEMES[id].label })),
  },
  {
    key: "themeMode", group: "appearance", section: "Tema e colori", type: "select", label: "Variante",
    options: [{ value: "giorno", label: "Giorno" }, { value: "notte", label: "Notte" }, { value: "auto", label: "Automatico" }],
  },
  { key: "accentOverrideGiorno", group: "appearance", section: "Tema e colori", type: "boolean", label: "Accent personalizzato (giorno)", description: "Spento: si usa l'accent del tema." },
  { key: "accentColorGiorno", group: "appearance", section: "Tema e colori", type: "color", dependsOn: "accentOverrideGiorno", label: "Colore accent (giorno)" },
  { key: "accentOverrideNotte", group: "appearance", section: "Tema e colori", type: "boolean", label: "Accent personalizzato (notte)", description: "Spento: si usa l'accent del tema." },
  { key: "accentColorNotte", group: "appearance", section: "Tema e colori", type: "color", dependsOn: "accentOverrideNotte", label: "Colore accent (notte)" },

  { key: "sidebarPosition", desktopOnly: true, group: "appearance", section: "Barra laterale", type: "select", label: "Posizione", options: [{ value: "left", label: "Sinistra" }, { value: "right", label: "Destra" }] },
  { key: "sidebarShowTitle", group: "appearance", section: "Barra laterale", type: "boolean", label: "Mostra il titolo dell'app" },

  { key: "animationsEnabled", group: "appearance", section: "Movimento", type: "boolean", label: "Animazioni", description: "Spente: niente transizioni né giro di luce del glow." },

  // ======================= EFFETTI (GLOW) =======================
  { key: "glowEnabled", group: "glow", section: "Glow dei widget", type: "boolean", label: "Effetto glow sui widget", description: "Il bordo luminoso che segue il mouse." },
  { key: "glowSweepOnLoad", group: "glow", section: "Glow dei widget", type: "boolean", dependsOn: "glowEnabled", label: "Animazione iniziale", description: "Un giro di luce quando il widget compare." },

  { key: "glowPalette", group: "glow", section: "Colori", type: "select", dependsOn: "glowEnabled", label: "Palette del bordo", options: GLOW_PALETTE_OPTIONS },
  { key: "glowHue", group: "glow", section: "Colori", type: "number", control: "slider", min: 0, max: 360, step: 5, unit: "°", dependsOn: "glowEnabled", label: "Tinta dell'alone esterno" },

  { key: "glowIntensity", group: "glow", section: "Intensità e forma", type: "number", control: "slider", min: 0.1, max: 1, step: 0.05, dependsOn: "glowEnabled", label: "Intensità" },
  { key: "glowRadius", group: "glow", section: "Intensità e forma", type: "number", control: "slider", min: 0, max: 60, step: 1, unit: "px", dependsOn: "glowEnabled", label: "Raggio" },
  { key: "glowEdgeSensitivity", group: "glow", section: "Intensità e forma", type: "number", control: "slider", min: 5, max: 45, step: 1, dependsOn: "glowEnabled", label: "Sensibilità al bordo", description: "Alta: si accende solo col mouse vicino al bordo. Bassa: anche da lontano." },
  { key: "glowConeSpread", group: "glow", section: "Intensità e forma", type: "number", control: "slider", min: 10, max: 45, step: 1, dependsOn: "glowEnabled", label: "Ampiezza del cono" },
  { key: "themeAnimatedBackground", group: "themeEffects", section: "Effetti del tema", type: "boolean", label: "Sfondo animato", description: "Spento, lo sfondo resta fermo." },
  // I suoni li mostra ThemeSoundSettings (Aspetto), solo quelli che il tema dichiara e con la sua descrizione.
  { key: "themeSoundVolume", custom: true, group: "themeEffects", section: "Suoni del tema", type: "number", control: "slider", min: 5, max: 100, step: 5, unit: "%", label: "Volume" },
  { key: "themeAmbient", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Ambiente" },
  { key: "themeSoundTap", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Tocco" },
  { key: "themeSoundPageChange", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Cambio pagina" },
  { key: "themeSoundTimerStarted", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Avvia lo studio" },
  { key: "themeSoundTimerPaused", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Metti in pausa" },
  { key: "themeSoundTaskDone", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Attività completata" },
  { key: "themeSoundCycleDone", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Ciclo finito" },
  { key: "themeSoundNotification", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Notifica" },
  { key: "themeSoundError", custom: true, group: "themeEffects", section: "Suoni del tema", type: "boolean", label: "Errore" },
  { key: "glassSheen", group: "glass", section: "Effetti del vetro", type: "boolean", label: "Riflesso che segue il mouse" },
  { key: "glassAnimatedWall", group: "glass", section: "Effetti del vetro", type: "boolean", label: "Sfondo animato", description: "La stanza dietro il vetro si muove piano." },
  {
    key: "glassStrongBlur", group: "glass", section: "Effetti del vetro", type: "boolean", label: "Sfocatura forte",
    description: "Pesante sui dispositivi vecchi. Spenta, il vetro resta solo sul riquadro principale.",
  },
  { key: "glowFillOpacity", group: "glow", section: "Intensità e forma", type: "number", control: "slider", min: 0, max: 1, step: 0.05, dependsOn: "glowEnabled", label: "Riempimento vicino ai bordi" },

  // ======================= DASHBOARD =======================
  { key: "showDashboardHeader", group: "dashboard", section: "Intestazione", type: "boolean", label: "Mostra l'intestazione" },
  {
    key: "dashboardGreeting", group: "dashboard", section: "Intestazione", type: "select", dependsOn: "showDashboardHeader", label: "Saluto",
    options: [{ value: "time", label: "In base all'ora del giorno" }, { value: "welcome", label: "Ciao" }, { value: "off", label: "Nessuno (titolo «Dashboard»)" }],
  },
  // Le opzioni vengono dal registry dei widget (che core non conosce): la scheda Dashboard
  // le mostra come select con SettingsField; qui basta la validazione da testo.
  { key: "headerSlot1", desktopOnly: true, group: "dashboard", section: "Intestazione", type: "text", maxLength: 40, dependsOn: "showDashboardHeader", label: "Spazio in alto a destra", description: "Un mini widget accanto al saluto." },
  { key: "headerSlot2", desktopOnly: true, group: "dashboard", section: "Intestazione", type: "text", maxLength: 40, dependsOn: "showDashboardHeader", label: "Secondo spazio", description: "Un altro mini widget, affiancato al primo." },

  { key: "gridRows", desktopOnly: true, group: "dashboard", section: "Griglia", type: "number", control: "slider", min: 4, max: 8, step: 1, label: "Righe disponibili", description: "Più righe, widget più bassi: la dashboard resta dentro lo schermo. Mai meno delle righe già occupate." },

  { key: "lockLayout", desktopOnly: true, group: "dashboard", section: "Trascinamento", type: "boolean", label: "Blocca layout", description: "Impedisce di trascinare i widget." },
  { key: "gridPushDelayMs", desktopOnly: true, group: "dashboard", section: "Trascinamento", type: "number", control: "slider", min: 0, max: 1500, step: 50, unit: "ms", label: "Ritardo spinta widget", description: "Quanto aspetta un widget tenuto sopra un altro prima di spostarlo. Rilasciandolo lo sposta subito." },
  { key: "dragThreshold", desktopOnly: true, group: "dashboard", section: "Trascinamento", type: "number", control: "slider", min: 0, max: 20, step: 1, unit: "px", label: "Distanza prima che parta il trascinamento", description: "Evita di trascinare per sbaglio quando clicchi." },
  { key: "openDetailOnClick", desktopOnly: true, group: "dashboard", section: "Trascinamento", type: "boolean", label: "Apri il dettaglio con un doppio click sul widget" },

  { key: "showDragGhost", desktopOnly: true, group: "dashboard", section: "Anteprima di spostamento", type: "boolean", label: "Mostra l'anteprima fantasma", description: "La copia sfocata che mostra dove andrà il widget." },
  { key: "ghostOpacity", desktopOnly: true, group: "dashboard", section: "Anteprima di spostamento", type: "number", control: "slider", min: 0.15, max: 0.8, step: 0.05, dependsOn: "showDragGhost", label: "Opacità" },
  { key: "ghostBlur", desktopOnly: true, group: "dashboard", section: "Anteprima di spostamento", type: "number", control: "slider", min: 0, max: 6, step: 0.5, unit: "px", dependsOn: "showDragGhost", label: "Sfocatura" },

  // ======================= WIDGET: STUDIO =======================
  // Le durate qui sotto sono i valori PREDEFINITI delle nuove materie:
  // ogni materia può poi avere i propri (icona ingranaggio nella pagina Studio).
  { key: "studyDefaultMode", group: "study", section: "Nuove materie", type: "select", label: "Modalità predefinita", options: [{ value: "pomodoro", label: "Pomodoro" }, { value: "stopwatch", label: "Cronometro" }] },
  { key: "pomodoroWorkMinutes", group: "study", section: "Nuove materie", type: "number", control: "input", min: 1, max: 180, step: 1, label: "Lavoro (min)" },
  { key: "pomodoroShortBreakMinutes", group: "study", section: "Nuove materie", type: "number", control: "input", min: 1, max: 60, step: 1, label: "Pausa breve (min)" },
  { key: "pomodoroLongBreakMinutes", group: "study", section: "Nuove materie", type: "number", control: "input", min: 1, max: 120, step: 1, label: "Pausa lunga (min)" },
  { key: "pomodoroCyclesBeforeLongBreak", group: "study", section: "Nuove materie", type: "number", control: "input", min: 1, max: 12, step: 1, label: "Cicli prima della pausa lunga", description: "Valgono per le materie create da ora in poi." },

  { key: "studyAutoStartNext", group: "study", section: "Timer", type: "boolean", label: "Avvia in automatico la fase successiva", description: "Solo pomodoro. Spento, a fine fase il timer aspetta play." },
  { key: "studyStopwatchLapMinutes", group: "study", section: "Timer", type: "number", control: "input", min: 1, max: 240, step: 1, label: "Giro dell'anello del cronometro (min)", description: "Ogni quanti minuti l'anello fa un giro." },

  { key: "studyAutoStopEnabled", group: "study", section: "Stop automatico", type: "boolean", label: "Ferma il timer se sei inattivo", description: "Senza mouse né tastiera per il tempo qui sotto, il timer si ferma e salva lo studio fino a quando hai smesso. Windows e macOS.", android: { label: "Ferma il timer se usi altre app", description: "Se resti in altre app per il tempo qui sotto, al rientro il timer si ferma e salva lo studio fino all'uscita. Lo schermo spento conta come studio." } },
  { key: "studyAutoStopMinutes", group: "study", section: "Stop automatico", type: "number", control: "input", min: 1, max: 120, step: 1, dependsOn: "studyAutoStopEnabled", label: "Inattività prima dello stop (min)", description: "Vale anche per le distrazioni del Guardiano. Le assenze più brevi contano come studio.", android: { label: "Minuti in altre app prima dello stop", description: "Le uscite più brevi contano come studio." } },

  // Il Guardiano ha un pannello suo (widgets/study/guard/GuardSettings.tsx): queste definizioni servono alla validazione.
  { key: "studyGuardEnabled", custom: true, systemSignals: true, group: "study", section: "Guardiano della concentrazione", type: "boolean", label: "Guardiano della concentrazione" },
  {
    key: "studyGuardLevel", custom: true, systemSignals: true, group: "study", section: "Guardiano della concentrazione", type: "select", label: "Livello",
    options: [{ value: "gentle", label: "Gentile" }, { value: "normal", label: "Normale" }, { value: "strict", label: "Severo" }],
  },
  { key: "studyGuardQuietInCalls", custom: true, systemSignals: true, group: "study", section: "Guardiano della concentrazione", type: "boolean", label: "Zitto se sono in una videochiamata" },
  { key: "studyDistractions", custom: true, group: "study", section: "Guardiano della concentrazione", type: "text", maxLength: 120, label: "Distrazioni durante lo studio" },
  { key: "studyAllowedApps", custom: true, group: "study", section: "Guardiano della concentrazione", type: "text", maxLength: 8000, label: "App consentite in tutte le materie" },

  { key: "studySoundEnabled", group: "study", section: "Suoni e notifiche", type: "boolean", label: "Suono a fine fase" },
  { key: "studyVolume", group: "study", section: "Suoni e notifiche", type: "number", control: "slider", min: 5, max: 100, step: 5, unit: "%", dependsOn: "studySoundEnabled", label: "Volume" },
  { key: "studyNotificationsEnabled", group: "study", section: "Suoni e notifiche", type: "boolean", label: "Notifica di sistema a fine fase" },

  { key: "studyDailyGoalMinutes", group: "study", section: "Obiettivi e registrazione", type: "number", control: "input", min: 0, max: 720, step: 5, label: "Obiettivo giornaliero (min)", description: "Se nessuna materia di oggi ha un obiettivo. 0 = nessuno." },
  { key: "studyMinLoggableSeconds", group: "study", section: "Obiettivi e registrazione", type: "number", control: "input", min: 1, max: 300, step: 1, label: "Durata minima da registrare (sec)", description: "Le sessioni più brevi si scartano (avvii per sbaglio)." },
  { key: "studySleepHours", group: "study", section: "Obiettivi e registrazione", type: "number", control: "input", min: 0, max: 16, step: 1, label: "Ore di sonno al giorno", description: "Per la scheda Prospettiva: il tempo da sveglio è 24 ore meno queste." },

  { key: "studyPlanDayStart", group: "study", section: "Pianificatore", type: "select", label: "Studio dalle", description: "Il Pianificatore mette i blocchi per gli esami solo in questa fascia, nei buchi liberi.", options: HALF_HOUR_OPTIONS.slice(0, 48) },
  { key: "studyPlanDayEnd", group: "study", section: "Pianificatore", type: "select", label: "Studio fino alle", options: HALF_HOUR_OPTIONS.slice(1) },

  { key: "studyBreakColor", group: "study", section: "Aspetto", type: "color", themeToken: "--theme-study-break", label: "Colore delle pause" },
  { key: "studyShowSubjectsInWidget", group: "study", section: "Aspetto", type: "boolean", label: "Mostra le materie nel widget grande" },

  // ======================= WIDGET: YOUTUBE =======================
  {
    key: "youtubeCountAsStudy", group: "youtube", section: "Collegamento con lo Studio", type: "boolean",
    label: "Conta i video come tempo di studio",
    description:
      "Il tempo di riproduzione va alla materia con lo stesso nome della cartella del video (maiuscole e accenti non contano). Non conta col timer dello Studio già acceso.",
  },

  // ======================= WIDGET: METEO =======================
  {
    key: "weatherCity", group: "weather", section: "Località", type: "text", maxLength: 60, placeholder: "Es. Milano", label: "Città",
    description: "Usa internet (Open-Meteo, senza account) solo col widget in uso e la città impostata.",
  },

  // ======================= WIDGET: MONITOR DI SISTEMA =======================
  {
    key: "sysmonInterval", group: "sysmon", section: "Aggiornamento", type: "select", label: "Aggiorna ogni",
    options: [{ value: "1", label: "1 secondo" }, { value: "2", label: "2 secondi" }, { value: "5", label: "5 secondi" }],
    description: "Misura solo col widget in dashboard o la pagina aperta. Vale per questo computer.",
  },

  // ======================= WIDGET: TEMPO AL PC =======================
  {
    key: "screentimeEnabled", screenUsage: true, group: "screentime", section: "Conteggio", type: "boolean", label: "Conta il tempo al PC",
    description: "Guarda l'app in primo piano. Salva solo app, categoria e minuti, mai i titoli. Col sync, anche sugli altri tuoi dispositivi.",
    android: {
      label: "Conta il tempo sul telefono",
      description: "Legge l'uso delle app quando apri la dashboard (permesso \"Accesso ai dati di utilizzo\"). Salva solo app, categoria e minuti. Col sync, anche sugli altri tuoi dispositivi.",
    },
  },
  {
    key: "screentimeIdleMinutes", systemSignals: true, group: "screentime", section: "Conteggio", type: "number", control: "input", min: 1, max: 30, step: 1, dependsOn: "screentimeEnabled",
    label: "Via dal PC dopo (min)", description: "Senza mouse né tastiera. Video, musica e chiamate contano.",
  },
  {
    key: "screentimeBreakMinutes", systemSignals: true, group: "screentime", section: "Pause e obiettivi", type: "number", control: "input", min: 0, max: 240, step: 5, dependsOn: "screentimeEnabled",
    label: "Ricordami una pausa dopo (min)", description: "Minuti senza una pausa di almeno 5. 0 = mai.",
  },
  {
    key: "screentimeFocusGoalMinutes", screenUsage: true, group: "screentime", section: "Pause e obiettivi", type: "number", control: "input", min: 0, max: 960, step: 15, dependsOn: "screentimeEnabled",
    label: "Obiettivo di focus al giorno (min)", description: "Le categorie di focus si scelgono nella pagina del widget. 0 = nessuno.",
  },

  // ======================= GRUPPI =======================
  {
    key: "groupsShowSubject", group: "groups", section: "Cosa vedono i gruppi", type: "boolean", label: "Mostra la materia che sto studiando",
    description: "Spento: vedono che studi e da quanto, ma non cosa.",
  },
  {
    key: "groupsReportSubjects", group: "groups", section: "Cosa vedono i gruppi", type: "boolean", label: "Includi le mie materie nei report dei gruppi",
    description: "Solo quelle abbinate nel report del gruppo. Spento, il tuo tempo va in \"Altre materie\".",
  },
  {
    key: "groupsSharePixy", group: "groups", section: "Cosa vedono i gruppi", type: "boolean", label: "Condividi le espressioni di Pixy",
    description:
      "Le pose rivelano che tipo di app usi (un gioco, YouTube…). Spento: vedono solo se studi o sei in pausa.",
  },
  {
    key: "groupsSharePixyBubbles", group: "groups", section: "Cosa vedono i gruppi", type: "boolean", dependsOn: "groupsSharePixy", label: "Condividi anche i fumetti",
    description: "Le frasi possono contenere il tuo nome e il nome delle app.",
  },
  {
    key: "groupsShareTodo", group: "groups", section: "Cosa vedono i gruppi", type: "boolean", label: "Mostra la mia lista Da fare",
    description: "In sola lettura, ai compagni connessi. Non resta sul server.",
  },
  {
    key: "groupsNotifyMessages", group: "groups", section: "Stanza comune", type: "boolean", label: "Notifica i messaggi nuovi",
    description: "Con l'app in secondo piano o la scheda Messaggi chiusa.",
  },
  {
    key: "groupsSitInRoom", group: "groups", section: "Stanza comune", type: "boolean", label: "Siediti nella stanza anche col timer fermo",
    description: "Spento: in sala ci sei solo mentre studi.",
  },
  {
    key: "groupsShowOthersBubbles", group: "groups", section: "Stanza comune", type: "boolean", label: "Mostra i fumetti degli altri",
    description: "Spento: non vedi le frasi dei Pixy dei compagni.",
  },

  // ======================= WIDGET: COMPANION =======================
  // Personalità e animazioni singole si scelgono anche dalla pagina del Companion.
  { key: "companionName", group: "companion", section: "Aspetto", type: "text", maxLength: 16, placeholder: "Pixy", label: "Nome" },
  {
    key: "companionPersonality", group: "companion", section: "Aspetto", type: "select", label: "Personalità",
    options: [
      { value: "cheerful", label: "Allegro" },
      { value: "calm", label: "Calmo" },
      { value: "sleepy", label: "Dormiglione" },
      { value: "grumpy", label: "Brontolone" },
    ],
  },
  { key: "companionColor", group: "companion", section: "Aspetto", type: "select", label: "Colore della faccia", options: [{ value: "text", label: "Quello del tema" }, { value: "accent", label: "Colore accent" }] },
  { key: "companionShowMouth", group: "companion", section: "Aspetto", type: "boolean", label: "Mostra la bocca" },

  { key: "companionBubbles", group: "companion", section: "Fumetti ed emozioni", type: "boolean", label: "Fumetti", description: "Frasi brevi quando succede qualcosa, o ogni tanto." },
  {
    key: "companionBubbleRate", group: "companion", section: "Fumetti ed emozioni", type: "select", dependsOn: "companionBubbles", label: "Quanto chiacchiera",
    options: [{ value: "rare", label: "Poco" }, { value: "normal", label: "Normale" }, { value: "often", label: "Tanto" }],
  },
  { key: "companionRandomEmotes", group: "companion", section: "Fumetti ed emozioni", type: "boolean", label: "Emozioni casuali" },
  {
    key: "companionEmoteRate", group: "companion", section: "Fumetti ed emozioni", type: "select", dependsOn: "companionRandomEmotes", label: "Frequenza delle emozioni",
    options: [{ value: "rare", label: "Rara" }, { value: "normal", label: "Normale" }, { value: "often", label: "Frequente" }],
  },

  { key: "companionIdleMinutes", group: "companion", section: "Comportamento", type: "number", control: "input", min: 1, max: 120, step: 1, label: "Si addormenta dopo (min)", description: "Minuti senza usare il dispositivo. Non dorme mentre studi o guardi un video." },
  {
    key: "companionWatchForegroundApp", systemSignals: true, group: "companion", section: "Comportamento", type: "boolean",
    label: "Osserva l'app in primo piano (Windows e macOS)",
    description: "Capisce se ascolti musica, programmi o guardi un video. I titoli delle finestre non si salvano mai; il Guardiano salva solo i nomi dei programmi usati nei pomodori, mai condivisi coi Gruppi.",
  },
  { key: "deskPixyEnabled", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Pixy sul desktop" },
  {
    key: "deskPixyPlace", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "select", label: "Dove sta",
    options: [{ value: "bar", label: "Sulla barra" }, { value: "corner", label: "In un angolo" }, { value: "explore", label: "Esplora" }],
  },
  { key: "deskPixyWalk", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Cammina da solo" },
  { key: "deskPixyDrag", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Posso trascinarlo" },
  { key: "deskPixyClimb", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si arrampica sui fianchi" },
  { key: "deskPixyThread", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Scende con la corda" },
  { key: "deskPixyJump", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Salta" },
  { key: "deskPixyHang", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si appende e dondola" },
  { key: "deskPixyPeek", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si affaccia dal bordo" },
  { key: "deskPixyApproach", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Viene verso di me" },
  { key: "deskPixyLook", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Mi guarda" },
  { key: "deskPixyThrow", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Posso lanciarlo" },
  { key: "deskPixyShake", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Cade se scuoto la finestra" },
  { key: "deskPixyPoke", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Reagisce ai colpetti" },
  { key: "deskPixyDoubleClick", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Saltello col doppio clic" },
  {
    key: "deskPixySize", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "select", label: "Grandezza",
    options: [{ value: "small", label: "Piccolo" }, { value: "medium", label: "Medio" }, { value: "large", label: "Grande" }],
  },
  {
    key: "deskPixyBubbles", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "select", label: "Fumetti sul desktop",
    options: [{ value: "important", label: "Solo importanti" }, { value: "all", label: "Tutti" }, { value: "never", label: "Mai" }],
  },
  { key: "deskPixyHideFullscreen", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si nasconde con un'app a schermo intero" },
  { key: "deskPixyHideInCalls", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si nasconde in videochiamata" },
  { key: "deskPixyHideWithDashboard", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "boolean", label: "Si nasconde con la dashboard aperta" },
  { key: "deskPixyPosition", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "text", maxLength: 300, label: "Posizione" },
  {
    key: "deskPixyHiddenUntil", custom: true, desktopOnly: true, group: "companion", section: "Pixy sul desktop", type: "number", min: 0, max: 8_640_000_000_000_000, step: 1,
    label: "Nascosto fino a",
  },
  {
    key: "companionHotC", group: "companion", section: "Meteo", type: "number", control: "input", min: 15, max: 45, step: 1, label: "Caldo da (°C)",
    description: "Sopra questa temperatura ogni tanto diventa una fiamma. Serve il Meteo con la città impostata.",
  },
  {
    key: "companionColdC", group: "companion", section: "Meteo", type: "number", control: "input", min: -20, max: 20, step: 1, label: "Freddo da (°C)",
    description: "Sotto questa temperatura ogni tanto diventa un fiocco di neve.",
  },

  // La barra delle note ha un pannello suo (widgets/notes/components/ToolbarSettings.tsx): qui solo la validazione.
  { key: "notesToolbarHidden", custom: true, desktopOnly: true, group: "notes", section: "Barra degli strumenti", type: "text", maxLength: 400, label: "Comandi nascosti nella barra delle note" },
];

/**
 * Impostazioni di questo dispositivo: il sync tra dispositivi (core/sync/) non le manda né le riceve. Sono quelle che
 * dipendono dallo schermo, dal sistema o dall'hardware (layout del desktop, effetto luce, audio, segnali di sistema,
 * stop automatico, che su Android vuol dire altro). Un'impostazione nuova si sincronizza, a meno di metterla qui.
 */
export const PER_DEVICE_SETTINGS: ReadonlySet<SettingKey> = new Set<SettingKey>([
  "autoCheckUpdates",
  "closeToTray",
  // In arrivo: le caselle e le email stanno solo su questo computer.
  "mailEnabled",
  "themeMode",
  "animationsEnabled",
  "sidebarPosition",
  "headerSlot1",
  "headerSlot2",
  "gridRows",
  "lockLayout",
  "gridPushDelayMs",
  "dragThreshold",
  "openDetailOnClick",
  "showDragGhost",
  "ghostOpacity",
  "ghostBlur",
  "glowEnabled",
  "glowSweepOnLoad",
  "glowPalette",
  "glowHue",
  "glowIntensity",
  "glowRadius",
  "glowEdgeSensitivity",
  "glowConeSpread",
  "glowFillOpacity",
  "themeAnimatedBackground",
  "themeSoundVolume",
  "themeAmbient",
  "themeSoundTap",
  "themeSoundPageChange",
  "themeSoundTimerStarted",
  "themeSoundTimerPaused",
  "themeSoundTaskDone",
  "themeSoundCycleDone",
  "themeSoundNotification",
  "themeSoundError",
  "glassSheen",
  "glassAnimatedWall",
  "glassStrongBlur",
  "studySoundEnabled",
  "studyVolume",
  "studyNotificationsEnabled",
  "studyAutoStopEnabled",
  "studyAutoStopMinutes",
  "studyGuardEnabled",
  "studyGuardLevel",
  "studyGuardQuietInCalls",
  "companionWatchForegroundApp",
  // Pixy sul desktop: dipende dagli schermi di questo computer (posizione, monitor, grandezza).
  "deskPixyEnabled",
  "deskPixyPlace",
  "deskPixyWalk",
  "deskPixyDrag",
  "deskPixyClimb",
  "deskPixyThread",
  "deskPixyJump",
  "deskPixyHang",
  "deskPixyPeek",
  "deskPixyApproach",
  "deskPixyLook",
  "deskPixyThrow",
  "deskPixyShake",
  "deskPixyPoke",
  "deskPixyDoubleClick",
  "deskPixySize",
  "deskPixyBubbles",
  "deskPixyHideFullscreen",
  "deskPixyHideInCalls",
  "deskPixyHideWithDashboard",
  "deskPixyPosition",
  "deskPixyHiddenUntil",
  "sysmonMetrics",
  "sysmonInterval",
  "screentimeEnabled",
  "screentimeIdleMinutes",
  "screentimeBreakMinutes",
  "screentimeDeviceFilter",
  "screentimeStudyLockEnabled",
  "screentimeStudyLockSource",
  "screentimeStudyLockUntil",
  "screentimeStudyLockBlockApps",
  "screentimeStudyLockAllowApps",
  "hourglassEventId",
  "cartWidgetCartId",
  "cartBridgeEnabled",
  "syncEnabled",
  "notesToolbarHidden",
]);

const DEFS_BY_KEY = new Map<SettingKey, SettingDef>(SETTING_DEFS.map((d) => [d.key, d]));

/** True se `value` è ammesso per `key` (tipo, intervallo, opzioni, lunghezza). */
export function isValidSetting(key: SettingKey, value: unknown): boolean {
  if (typeof value !== typeof DEFAULT_SETTINGS[key]) return false;
  const def = DEFS_BY_KEY.get(key);
  if (!def) return true;
  switch (def.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value) && value >= def.min && value <= def.max;
    case "select":
      return def.options.some((o) => o.value === value);
    case "color":
      return typeof value === "string" && (/^#[0-9a-f]{6}$/i.test(value) || (value === "" && def.themeToken !== undefined));
    case "text":
      return typeof value === "string" && value.length <= def.maxLength;
    default:
      return true;
  }
}

/**
 * Prende i valori grezzi letti dal DB e ritorna impostazioni sempre valide:
 * chiavi sconosciute ignorate, valori di tipo/intervallo sbagliato sostituiti
 * dal default. Un DB parzialmente corrotto non può rompere l'app.
 */
export function sanitizeSettings(raw: Record<string, unknown>): AppSettings {
  const converted = convertLegacySettings(raw);
  const result: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as SettingKey[]) {
    if (key in converted && isValidSetting(key, converted[key])) result[key] = converted[key];
  }
  return result as AppSettings;
}

/** Chiavi dell'accent di ciascuna variante. */
export const ACCENT_KEYS = {
  giorno: { override: "accentOverrideGiorno", color: "accentColorGiorno" },
  notte: { override: "accentOverrideNotte", color: "accentColorNotte" },
} as const satisfies Record<ThemeMode, { override: SettingKey; color: SettingKey }>;

/** Accent scelto dall'utente per la variante, o null se usa quello del tema. */
export function accentFor(settings: AppSettings, mode: ThemeMode): string | null {
  const keys = ACCENT_KEYS[mode];
  return settings[keys.override] ? settings[keys.color] : null;
}

/** Vecchi valori del tema (prima dei 4 temi) -> tema nuovo, così l'utente non perde la scelta. */
/** Temi che non ci sono più: Ombra (tolto il 2026-12-23) torna a Notte. */
const LEGACY_THEMES: Record<string, ThemeId> = { dark: "notte", light: "quaderno", system: "notte", ombra: "notte" };

/**
 * Converte i valori salvati da versioni precedenti PRIMA della validazione
 * (che altrimenti li scarterebbe facendoli tornare al default).
 */
function convertLegacySettings(raw: Record<string, unknown>): Record<string, unknown> {
  // "Pixel" era il nome predefinito del Companion: chi non l'aveva cambiato diventa Pixy.
  if (raw.companionName === "Pixel") raw = { ...raw, companionName: "Pixy" };
  // Le caselle dello Stop automatico (giochi acceso, video e chat spenti di default) sono diventate "Distrazioni
  // durante lo studio", che parte da giochi, social e video: si rispettano le scelte esplicite (giochi spento, chat
  // accesa); video spento era il vecchio default, quindi non conta come scelta.
  if (!("studyDistractions" in raw) && (raw.studyAutoStopGame === false || raw.studyAutoStopChat === true)) {
    const list = ["social", "video"];
    if (raw.studyAutoStopGame !== false) list.unshift("game");
    if (raw.studyAutoStopChat === true) list.push("chat");
    raw = { ...raw, studyDistractions: list.join(",") };
  }
  const theme = raw.theme;
  if (typeof theme === "string" && !isThemeId(theme) && LEGACY_THEMES[theme]) raw = { ...raw, theme: LEGACY_THEMES[theme] };
  return convertToThemeModes(raw);
}

/**
 * Prima delle varianti giorno/notte: chi ha già impostazioni salvate resta sulla
 * variante nativa del suo tema (vede esattamente ciò che vedeva) e il vecchio
 * accent unico diventa quello di quella variante. Un DB vuoto (installazione
 * nuova) resta sul default "auto".
 */
function convertToThemeModes(raw: Record<string, unknown>): Record<string, unknown> {
  if ("themeMode" in raw || Object.keys(raw).length === 0) return raw;
  const native = THEMES[isThemeId(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme].nativeMode;
  const keys = ACCENT_KEYS[native];
  const converted: Record<string, unknown> = { ...raw, themeMode: native };
  if ("accentOverride" in raw) converted[keys.override] = raw.accentOverride;
  if ("accentColor" in raw) converted[keys.color] = raw.accentColor;
  return converted;
}

/**
 * Chiavi ricavate dalla conversione che vanno salvate subito: il DB tiene solo le
 * chiavi cambiate, e senza `themeMode` salvato un'installazione nuova che modifica
 * un'altra impostazione al riavvio verrebbe presa per una installazione vecchia.
 */
export function keysToPersistOnLoad(raw: Record<string, unknown>, settings: AppSettings): SettingKey[] {
  if ("themeMode" in raw) return [];
  if (settings.themeMode === "auto") return ["themeMode"];
  const keys = ACCENT_KEYS[settings.themeMode];
  return ["themeMode", keys.override, keys.color];
}
