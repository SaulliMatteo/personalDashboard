import { invoke } from "@tauri-apps/api/core";
import type { BrainSnapshot } from "../../../core/pixy/engine/snapshot";
import type { AppSettings } from "../../../core/settings/schema";
import type { Pigment } from "../../../core/theme/themes";
import { isAndroid, isMac, isWindows } from "../../../core/system/platform";

/*
 * Pixy sul desktop (docs/WIDGET.md "Pixy sul desktop", mockup docs/mockup/widget/pixy-desktop-extra.html): comandi di
 * src-tauri/src/desk_pixy/ ed eventi tra la finestra principale (dove vive il cervello, useDeskPixyBridge) e la
 * finestra "pixy" (pixy.html, DeskPixyWindow). La finestra "pixy" non ha DB né impostazioni: riceve tutto qui sotto.
 */

/** Solo Windows e macOS dentro Tauri: su Linux la finestra trasparente non regge, sul telefono non ha senso. */
export function deskPixySupported(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && !isAndroid() && (isWindows() || isMac());
}

export type DeskPlace = AppSettings["deskPixyPlace"];
export type DeskSize = AppSettings["deskPixySize"];
export type DeskBubbles = AppSettings["deskPixyBubbles"];

/** Impostazioni di aspetto che la finestra "pixy" riceve (le applica come la principale): niente altro esce. */
export const DRAW_KEYS = [
  "theme",
  "themeMode",
  "animationsEnabled",
  "companionColor",
  "companionShowMouth",
  "companionPersonality",
  "accentOverrideGiorno",
  "accentOverrideNotte",
  "accentColorGiorno",
  "accentColorNotte",
] as const satisfies readonly (keyof AppSettings)[];

export type DrawSettings = Pick<AppSettings, (typeof DRAW_KEYS)[number]>;

/** Dalla principale alla finestra "pixy" (evento `deskpixy:state`). */
export interface DeskState {
  snapshot: BrainSnapshot;
  draw: DrawSettings;
  pigment: Pigment;
  name: string;
  place: DeskPlace;
  walk: boolean;
  drag: boolean;
  size: DeskSize;
  bubbles: DeskBubbles;
  /** "Reagisce ai colpetti" e "Saltello col doppio clic": spenti, il clic sul corpo non fa niente. */
  poke: boolean;
  doubleClick: boolean;
}

/** Dal Rust alla finestra "pixy": dove disegnare il corpo, in pixel CSS (evento `deskpixy:layout`). */
export interface DeskLayout {
  width: number;
  height: number;
  bodyLeft: number;
  bodyTop: number;
  bodySize: number;
  /** Il fumetto va sotto il corpo (appeso, o vicino al bordo alto dello schermo). */
  bubbleBelow: boolean;
  /** Appeso alla corda: da dove parte (pixel CSS); la corda va fino al centro della cima del corpo. null = niente corda. */
  rope: DeskPoint | null;
  /** La corda appena lanciata verso il prossimo punto, mentre passa di corda in corda sotto un soffitto. */
  toss: DeskPoint | null;
}

export interface DeskPoint {
  x: number;
  y: number;
}

/** Le pose (`Pose` in desk_pixy/motion.rs, mockup docs/mockup/widget/pixy-desktop-vivo.html e pixy-desktop-corde.html). */
export type DeskPose =
  | "rest"
  | "look"
  | "hop"
  | "climb"
  | "peek"
  | "over"
  | "back"
  | "thread"
  | "hang"
  | "jump"
  | "catch"
  | "shake"
  | "thrown"
  | "fall"
  | "land"
  | "dizzy"
  | "dragged";

/** Dal Rust: posa, verso, passo (ogni passo fa ripartire l'animazione) e durata (evento `deskpixy:motion`). */
export interface DeskMotion {
  pose: DeskPose;
  dir: -1 | 1;
  step: number;
  durMs: number;
}

/** Dal Rust: dove guardare (-1..1, come `pointer` di FaceAnimator); null = cursore lontano (evento `deskpixy:pointer`). */
export type DeskPointer = { x: number; y: number } | null;

/** Dal Rust alla principale: cose successe da far commentare al cervello (`Event` in motion.rs). */
export type DeskTumble = "thrown" | "fell" | "dizzy" | "shaken";

/**
 * Le sole azioni che la finestra "pixy" può chiedere (`Action` in desk_pixy/mod.rs): le interazioni col corpo, che la
 * principale passa al cervello. Le scelte si cambiano dalla pagina di Pixy nell'app (DeskSection).
 */
export type DeskAction = { kind: "poke" } | { kind: "doubleClick" };

/** Posizione salvata (impostazione `deskPixyPosition`), come la manda il Rust alla fine di un trascinamento. */
export interface DeskPosition {
  monitor: string;
  x: number;
  y: number;
}

/** Le azioni che si possono spegnere una per una (`Moves` in desk_pixy/motion.rs). */
export interface DeskMoves {
  climb: boolean;
  thread: boolean;
  jump: boolean;
  hang: boolean;
  peek: boolean;
  approach: boolean;
  look: boolean;
  throw: boolean;
  shake: boolean;
}

/** Impostazione → azione: le righe di DeskOptions e la `Config` del Rust. */
export const MOVE_KEYS = {
  climb: "deskPixyClimb",
  thread: "deskPixyThread",
  jump: "deskPixyJump",
  hang: "deskPixyHang",
  peek: "deskPixyPeek",
  approach: "deskPixyApproach",
  look: "deskPixyLook",
  throw: "deskPixyThrow",
  shake: "deskPixyShake",
} as const satisfies Record<keyof DeskMoves, string>;

/** Le scelte per il Rust (`Config` in desk_pixy/mod.rs). */
export interface DeskConfig {
  enabled: boolean;
  hidden: boolean;
  place: DeskPlace;
  walk: boolean;
  drag: boolean;
  moves: DeskMoves;
  size: DeskSize;
  hideFullscreen: boolean;
  hideWithDashboard: boolean;
  position: DeskPosition | null;
}

export const EVENT_STATE = "deskpixy:state";
export const EVENT_READY = "deskpixy:ready";
export const EVENT_LAYOUT = "deskpixy:layout";
export const EVENT_MOTION = "deskpixy:motion";
export const EVENT_POINTER = "deskpixy:pointer";
export const EVENT_TUMBLE = "deskpixy:event";
export const EVENT_ACTION = "deskpixy:action";
export const EVENT_MOVED = "deskpixy:moved";

export function parsePosition(raw: string): DeskPosition | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DeskPosition>;
    if (typeof v.monitor === "string" && typeof v.x === "number" && typeof v.y === "number" && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      return { monitor: v.monitor.slice(0, 200), x: Math.min(1, Math.max(0, v.x)), y: Math.min(1, Math.max(0, v.y)) };
    }
  } catch {
    // posizione rovinata: si riparte dal posto di partenza
  }
  return null;
}

export function serializePosition(p: DeskPosition): string {
  const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
  return JSON.stringify({ monitor: p.monitor.slice(0, 200), x: round(p.x), y: round(p.y) });
}

/** Fumetti sul desktop: "importanti" = tutti tranne le chiacchiere spontanee (priorità 0 nel cervello). */
export function showsBubble(mode: DeskBubbles, priority: number): boolean {
  if (mode === "never") return false;
  if (mode === "all") return true;
  return priority >= 1;
}

// --- comandi della finestra principale ---
export const deskConfig = (config: DeskConfig) => invoke<void>("deskpixy_config", { config });

// --- comandi della finestra "pixy" ---
export const deskReady = () => invoke<void>("deskpixy_ready");
export const deskDrag = (start: boolean) => invoke<void>("deskpixy_drag", { start });
export const deskAction = (action: DeskAction) => invoke<void>("deskpixy_action", { action });
