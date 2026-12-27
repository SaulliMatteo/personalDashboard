import type { AppCategory } from "../../../core/system/appCategory";

/**
 * Pixy guardiano della concentrazione: decide quando Pixy ti guarda storto, quando arriva la notifica e quanto tempo
 * sei stato su un'app che distrae. Puro, con l'orologio passato a ogni chiamata (`now`): si prova senza browser
 * (scripts/study/focusGuard.test.mts). Lo usa TimerContext, nello stesso giro di 5 s dello Stop automatico.
 *
 * Due pezzi:
 *  - `FocusGuard`: la scala di un tratto in cui il timer corre in fase di lavoro (nuovo a ogni avvio, ripresa o cambio
 *    di fase, come AutoStopTracker). Calmo → sguardo storto → notifica; al ritorno "sollevato" e l'episodio si chiude.
 *  - `DistractionLog`: i tratti di distrazione di tutta la fase di lavoro (anche tra una pausa e l'altra), in secondi
 *    di studio dall'inizio della sessione. Diventa `study_sessions.distraction_json`. Solo il nome del programma, mai il
 *    titolo della finestra.
 */

export type GuardLevel = "gentle" | "normal" | "strict";

/** Dopo quanto (ms) arriva lo sguardo storto e dopo quanto la notifica (null = mai). */
export const GUARD_LEVELS: Record<GuardLevel, { glareMs: number; notifyMs: number | null }> = {
  gentle: { glareMs: 20_000, notifyMs: null },
  normal: { glareMs: 20_000, notifyMs: 120_000 },
  strict: { glareMs: 10_000, notifyMs: 30_000 },
};

export function isGuardLevel(value: string): value is GuardLevel {
  return value in GUARD_LEVELS;
}

/** L'app in primo piano, già classificata (core/system/appCategory.ts). */
export interface GuardApp {
  /** Chiave stabile: il processo ("steam") o, per un sito nel browser, "web:youtube". */
  key: string;
  /** Nome da mostrare ("Steam", "YouTube"). */
  name: string;
  category: AppCategory;
  /** È una videochiamata (Teams, Zoom, Meet…). */
  call: boolean;
}

export interface GuardConfig {
  level: GuardLevel;
  /** "Distrazioni durante lo studio". */
  categories: ReadonlySet<AppCategory>;
  /** Chiavi delle app consentite (per questa materia e per tutte). */
  allowed: ReadonlySet<string>;
  /** Zitto in videochiamata: una chiamata non è mai una distrazione. */
  quietInCalls: boolean;
}

/** Un'app distrae se la sua categoria è tra le distrazioni e non è consentita. */
export function isDistraction(app: GuardApp | null, cfg: Pick<GuardConfig, "categories" | "allowed" | "quietInCalls">): boolean {
  if (app === null) return false;
  if (cfg.quietInCalls && app.call) return false;
  if (cfg.allowed.has(app.key)) return false;
  return cfg.categories.has(app.category);
}

export type GuardState = "calm" | "glare" | "alarm";

export type GuardEvent =
  | { type: "glare"; app: GuardApp }
  | { type: "notify"; app: GuardApp; distractedMs: number }
  /** Tornato a studiare dopo lo sguardo storto (o la notifica). */
  | { type: "relief"; app: GuardApp; distractedMs: number; notified: boolean };

/** Un pezzo di distrazione chiuso, in ms dell'orologio. */
export interface WallSpan {
  from: number;
  to: number;
  app: GuardApp;
}

export interface GuardStep {
  state: GuardState;
  event: GuardEvent | null;
  /** Pezzi di distrazione chiusi in questo giro (cambio di app, ritorno, buco). */
  spans: WallSpan[];
  /** Tempo davvero osservato dal giro prima (0 al primo giro e dopo un buco). */
  watchedMs: number;
}

/**
 * Un buco così lungo tra due controlli (PC sospeso, WebView congelato) non diventa distrazione: l'episodio si chiude
 * all'ultimo controllo. Come lo Stop automatico (MIN_GAP_MS): a finestra coperta i timer possono rallentare fino a un
 * giro al minuto, e quello non è un buco.
 */
export const GUARD_MAX_GAP_MS = 3 * 60_000;

/** Una sessione ha il resoconto solo se il Guardiano l'ha guardata almeno per questa parte: altrimenti la
 *  percentuale direbbe "concentrato" anche per il tempo in cui non vedeva niente. */
export const GUARD_MIN_WATCHED_SHARE = 0.8;

export class FocusGuard {
  private lastCheckAt: number | null = null;
  /** Inizio dell'episodio (prima app che distrae). */
  private since: number | null = null;
  /** Inizio del pezzo con l'app di adesso. */
  private pieceFrom: number | null = null;
  private app: GuardApp | null = null;
  private state: GuardState = "calm";

  get current(): GuardState {
    return this.state;
  }

  /** Da quando dura l'episodio (ms), o null se sei calmo. */
  get episodeSince(): number | null {
    return this.since;
  }

  check(now: number, app: GuardApp | null, cfg: GuardConfig): GuardStep {
    const spans: WallSpan[] = [];
    let event: GuardEvent | null = null;
    const gap = this.lastCheckAt === null ? null : now - this.lastCheckAt;
    const watchedMs = gap !== null && gap > 0 && gap < GUARD_MAX_GAP_MS ? gap : 0;

    // Buco: l'episodio in corso si chiude all'ultimo controllo, senza reazioni (non eri lì a vederle).
    if (this.lastCheckAt !== null && now - this.lastCheckAt >= GUARD_MAX_GAP_MS && this.since !== null) {
      this.closePiece(this.lastCheckAt, spans);
      this.reset();
    }
    this.lastCheckAt = now;

    if (!isDistraction(app, cfg) || app === null) {
      if (this.since !== null) {
        const distractedMs = now - this.since;
        const was = this.state;
        const last = this.app;
        this.closePiece(now, spans);
        this.reset();
        if (was !== "calm" && last) event = { type: "relief", app: last, distractedMs, notified: was === "alarm" };
      }
      return { state: this.state, event, spans, watchedMs };
    }

    if (this.since === null) {
      this.since = now;
      this.pieceFrom = now;
      this.app = app;
    } else if (this.app?.key !== app.key) {
      // Da Steam a YouTube: stesso episodio (la scala continua), pezzo nuovo per il resoconto.
      this.closePiece(now, spans);
      this.pieceFrom = now;
      this.app = app;
    }

    const elapsed = now - this.since;
    const { glareMs, notifyMs } = GUARD_LEVELS[cfg.level];
    if (this.state === "calm" && elapsed >= glareMs) {
      this.state = "glare";
      event = { type: "glare", app };
    }
    if (this.state === "glare" && notifyMs !== null && elapsed >= notifyMs) {
      this.state = "alarm";
      event = { type: "notify", app, distractedMs: elapsed };
    }
    return { state: this.state, event, spans, watchedMs };
  }

  /** Chiude il pezzo in corso a `at` (fine della fase, pausa): da chiamare prima di buttare la scala. */
  flush(at: number): WallSpan[] {
    const spans: WallSpan[] = [];
    // dopo un buco (PC sospeso, giro saltato) il pezzo finisce all'ultimo controllo, come in check()
    const end = this.lastCheckAt !== null && at - this.lastCheckAt >= GUARD_MAX_GAP_MS ? this.lastCheckAt : at;
    if (this.since !== null) this.closePiece(Math.max(end, this.pieceFrom ?? end), spans);
    this.reset();
    return spans;
  }

  private closePiece(at: number, out: WallSpan[]) {
    if (this.pieceFrom !== null && this.app !== null && at > this.pieceFrom) out.push({ from: this.pieceFrom, to: at, app: this.app });
    this.pieceFrom = at;
  }

  /** "Serve per studiare": se l'episodio in corso è su quell'app, finisce senza tratti né sollievo. */
  forget(key: string) {
    if (this.app?.key === key) this.reset();
  }

  private reset() {
    this.since = null;
    this.pieceFrom = null;
    this.app = null;
    this.state = "calm";
  }
}

// ----------------------------------------------------------------- tratti della sessione

/** Un tratto di distrazione: secondi di studio dall'inizio della sessione [inizio, fine), app. */
export interface DistractionSpan {
  start: number;
  end: number;
  key: string;
  name: string;
}

/** App vista in primo piano durante il lavoro (anche se non distrae): per "Viste nei tuoi pomodori". */
export interface SeenApp {
  key: string;
  name: string;
  category: AppCategory;
}

export interface DistractionData {
  spans: DistractionSpan[];
  seen: SeenApp[];
  /** Sguardi storti e notifiche: per la frase del resoconto. */
  glares: number;
  notifies: number;
}

const MAX_SPANS = 60;
const MAX_SEEN = 16;
/** Due tratti della stessa app a meno di così si uniscono (un giro di controllo perso). */
const JOIN_GAP_S = 6;

export class DistractionLog {
  private spans: DistractionSpan[] = [];
  private seen = new Map<string, SeenApp>();
  glares = 0;
  notifies = 0;
  /** Secondi di lavoro in cui il Guardiano ha davvero guardato (app chiusa, PC sospeso o acceso a metà: meno). */
  watchedSeconds = 0;
  /** Secondi dei tratti che non ci stavano più (oltre MAX_SPANS): non si disegnano ma contano nel totale. */
  droppedSeconds = 0;

  /** `start`/`end` in secondi di studio. Pezzi vuoti o rovesciati si ignorano. */
  add(start: number, end: number, app: { key: string; name: string }) {
    const s = Math.max(0, Math.round(start));
    const e = Math.round(end);
    if (e <= s) return;
    const last = this.spans.at(-1);
    if (last && last.key === app.key && s - last.end <= JOIN_GAP_S && s >= last.start) {
      last.end = Math.max(last.end, e);
      return;
    }
    if (this.spans.length >= MAX_SPANS) {
      this.droppedSeconds += e - s;
      return;
    }
    this.spans.push({ start: s, end: e, key: app.key, name: app.name });
  }

  see(app: SeenApp) {
    if (this.seen.has(app.key) || this.seen.size >= MAX_SEEN) return;
    this.seen.set(app.key, { ...app });
  }

  /** "Serve per studiare": i tratti di quell'app non erano distrazioni. */
  forget(key: string) {
    this.spans = this.spans.filter((s) => s.key !== key);
  }

  get empty(): boolean {
    return this.spans.length === 0 && this.seen.size === 0 && this.glares === 0 && this.notifies === 0;
  }

  /** I dati da salvare per una sessione lunga `durationSeconds`: i tratti oltre la fine si tagliano. */
  finish(durationSeconds: number): DistractionData {
    const spans = this.spans
      .map((s) => ({ ...s, start: Math.min(s.start, durationSeconds), end: Math.min(s.end, durationSeconds) }))
      .filter((s) => s.end > s.start);
    return { spans, seen: [...this.seen.values()], glares: this.glares, notifies: this.notifies };
  }
}

/** Secondi di distrazione (tratti sovrapposti contati una volta). */
export function distractionSeconds(spans: readonly DistractionSpan[]): number {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let total = 0;
  let reach = -Infinity;
  for (const s of sorted) {
    const from = Math.max(s.start, reach);
    if (s.end > from) total += s.end - from;
    reach = Math.max(reach, s.end);
  }
  return total;
}

/** Percentuale di concentrazione (0..100, intera): la parte della sessione senza distrazioni. */
export function focusPercent(durationSeconds: number, distracted: number): number {
  if (durationSeconds <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - distracted / durationSeconds))));
}

// ----------------------------------------------------------------- salvataggio

const CATEGORY_SET = new Set<string>(["coding", "office", "design", "game", "chat", "social", "video", "music", "browser", "other"]);

export function serializeDistraction(data: DistractionData): string {
  return JSON.stringify({
    v: 1,
    spans: data.spans.map((s) => [s.start, s.end, s.key, s.name]),
    seen: data.seen.map((a) => [a.key, a.name, a.category]),
    glares: data.glares,
    notifies: data.notifies,
  });
}

const str = (x: unknown, max: number): string | null => (typeof x === "string" && x.length > 0 && x.length <= max ? x : null);
const int = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x) : null);

/** Legge `distraction_json` (anche arrivato da un altro dispositivo): voci non valide ignorate, null se illeggibile. */
export function parseDistraction(raw: string | null): DistractionData | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const o = data as Record<string, unknown>;
  const spans: DistractionSpan[] = [];
  for (const item of Array.isArray(o.spans) ? o.spans.slice(0, MAX_SPANS) : []) {
    if (!Array.isArray(item)) continue;
    const [start, end, key, name] = [int(item[0]), int(item[1]), str(item[2], 80), str(item[3], 80)];
    if (start !== null && end !== null && end > start && key && name) spans.push({ start, end, key, name });
  }
  const seen: SeenApp[] = [];
  for (const item of Array.isArray(o.seen) ? o.seen.slice(0, MAX_SEEN) : []) {
    if (!Array.isArray(item)) continue;
    const [key, name, category] = [str(item[0], 80), str(item[1], 80), str(item[2], 20)];
    if (key && name && category && CATEGORY_SET.has(category)) seen.push({ key, name, category: category as AppCategory });
  }
  return { spans, seen, glares: int(o.glares) ?? 0, notifies: int(o.notifies) ?? 0 };
}

// ----------------------------------------------------------------- impostazioni

/** Categorie che si possono scegliere come distrazioni (programmazione e documenti mai). */
export const DISTRACTION_CHOICES: readonly AppCategory[] = ["game", "social", "video", "music", "chat", "browser", "design", "other"];

/** Impostazione `studyDistractions` ("game,social,video") → insieme di categorie valide. */
export function parseDistractionCategories(raw: string): Set<AppCategory> {
  const out = new Set<AppCategory>();
  for (const part of raw.split(",")) {
    const c = part.trim();
    if ((DISTRACTION_CHOICES as readonly string[]).includes(c)) out.add(c as AppCategory);
  }
  return out;
}

export function serializeDistractionCategories(set: ReadonlySet<AppCategory>): string {
  return DISTRACTION_CHOICES.filter((c) => set.has(c)).join(",");
}

/** Un'app consentita: chiave e nome da mostrare. */
export interface AllowedApp {
  key: string;
  name: string;
}

/** `subjects.allowed_apps` e l'impostazione `studyAllowedApps`: JSON [{k, n}]. '' = nessuna. */
export function parseAllowedApps(raw: string | null | undefined): AllowedApp[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    const out: AllowedApp[] = [];
    for (const item of data) {
      const key = str((item as { k?: unknown })?.k, 80);
      const name = str((item as { n?: unknown })?.n, 80);
      if (key && name && !out.some((a) => a.key === key)) out.push({ key, name });
    }
    return out;
  } catch {
    return [];
  }
}

/** Come `maxLength` di `studyAllowedApps` nello schema: oltre, il valore verrebbe scartato tutto al caricamento. */
export const ALLOWED_APPS_MAX_CHARS = 8000;

/** Le ultime aggiunte che non ci stanno più nel limite si lasciano fuori (mai perdere tutto l'elenco). */
export function serializeAllowedApps(list: readonly AllowedApp[]): string {
  const items = list.map((a) => ({ k: a.key, n: a.name }));
  let text = items.length === 0 ? "" : JSON.stringify(items);
  while (text.length > ALLOWED_APPS_MAX_CHARS && items.length > 0) {
    items.pop();
    text = items.length === 0 ? "" : JSON.stringify(items);
  }
  return text;
}

// ----------------------------------------------------------------- report

export interface FocusSummary {
  /** Concentrazione media del periodo (0..100), pesata sulla durata delle sessioni. */
  percent: number;
  distractionSeconds: number;
  /** Sessioni guardate dal Guardiano. */
  sessions: number;
  /** Concentrazione di ogni giorno chiesto (null = nessuna sessione guardata quel giorno). */
  perDay: (number | null)[];
  /** Le app che ti hanno distratto di più, dalla prima. */
  topApps: { key: string; name: string; seconds: number }[];
}

/**
 * Riassunto per il report dello Studio delle sessioni col Guardiano (`distraction_json` non nullo). `days` = confini
 * [start, end) dei giorni da mostrare (li calcola chi chiama, nel fuso locale). Null se non c'è nessuna sessione.
 */
export function summarizeFocus(
  sessions: readonly { endedAt: number; durationSeconds: number; distractionSeconds: number; distractionJson: string | null }[],
  days: readonly { start: number; end: number }[],
  topLimit = 3
): FocusSummary | null {
  const guarded = sessions.filter((s) => s.distractionJson !== null && s.durationSeconds > 0);
  if (guarded.length === 0) return null;
  let total = 0;
  let distracted = 0;
  const apps = new Map<string, { key: string; name: string; seconds: number }>();
  const dayTotals = days.map(() => ({ total: 0, distracted: 0 }));
  for (const s of guarded) {
    const d = Math.min(s.durationSeconds, Math.max(0, s.distractionSeconds));
    total += s.durationSeconds;
    distracted += d;
    const i = days.findIndex((day) => s.endedAt >= day.start && s.endedAt < day.end);
    if (i >= 0) {
      dayTotals[i].total += s.durationSeconds;
      dayTotals[i].distracted += d;
    }
    for (const span of parseDistraction(s.distractionJson)?.spans ?? []) {
      const entry = apps.get(span.key) ?? { key: span.key, name: span.name, seconds: 0 };
      entry.seconds += span.end - span.start;
      apps.set(span.key, entry);
    }
  }
  return {
    percent: focusPercent(total, distracted),
    distractionSeconds: distracted,
    sessions: guarded.length,
    perDay: dayTotals.map((d) => (d.total > 0 ? focusPercent(d.total, d.distracted) : null)),
    topApps: [...apps.values()].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name)).slice(0, topLimit),
  };
}

/** Le app viste nelle sessioni (distrazioni e no), per "Viste nei tuoi pomodori": la più recente prima, senza doppioni. */
export function seenApps(sessions: readonly { endedAt: number; distractionJson: string | null }[]): SeenApp[] {
  const out = new Map<string, SeenApp>();
  for (const s of [...sessions].sort((a, b) => b.endedAt - a.endedAt)) {
    const data = parseDistraction(s.distractionJson);
    if (!data) continue;
    for (const app of data.seen) if (!out.has(app.key)) out.set(app.key, app);
  }
  return [...out.values()];
}
