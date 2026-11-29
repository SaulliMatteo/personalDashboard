import { invoke } from "@tauri-apps/api/core";
import type { BrainSnapshot } from "../../../core/pixy/engine/snapshot";
import type { AppSettings } from "../../../core/settings/schema";
import type { Pigment } from "../../../core/theme/themes";
import { isAndroid, isMac, isWindows } from "../../../core/system/platform";

/*
 * Pixy sul desktop (docs/WIDGET.md "Pixy sul desktop", mockup docs/mockup/widget/pixy-desktop-extra.html): comandi di
 * src-tauri/src/desk_pixy.rs ed eventi tra la finestra principale (dove vive il cervello, useDeskPixyBridge) e la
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
  /** "Pomodoro · Analisi 1" o, a timer avviato, "Studio · Analisi 1"; null = nessuna materia scelta. */
  pomodoro: { label: string; running: boolean } | null;
}

/** Dal Rust alla finestra "pixy": dove disegnare corpo e mini schermata, in pixel CSS (evento `deskpixy:layout`). */
export interface DeskLayout {
  width: number;
  height: number;
  bodyLeft: number;
  bodyTop: number;
  bodySize: number;
  /** `height`: spazio per la mini schermata; se è più alta scorre. */
  panel: { left: number; top: number; below: boolean; height: number } | null;
}

/** Dal Rust: sta camminando e in che verso (evento `deskpixy:motion`). */
export interface DeskMotion {
  walking: boolean;
  dir: -1 | 1;
}

/** Le sole azioni che la finestra "pixy" può chiedere (`Action` in desk_pixy.rs): le esegue la principale. */
export type DeskAction =
  | { kind: "openDashboard" }
  | { kind: "startPomodoro" }
  | { kind: "hideForHour" }
  | { kind: "backToWidget" }
  | { kind: "openSettings" }
  | { kind: "setWalk"; value: boolean }
  | { kind: "setDrag"; value: boolean }
  | { kind: "setPlace"; value: DeskPlace }
  | { kind: "setSize"; value: DeskSize }
  | { kind: "setBubbles"; value: DeskBubbles };

/** Posizione salvata (impostazione `deskPixyPosition`), come la manda il Rust alla fine di un trascinamento. */
export interface DeskPosition {
  monitor: string;
  x: number;
  y: number;
}

/** Le scelte per il Rust (`Config` in desk_pixy.rs). */
export interface DeskConfig {
  enabled: boolean;
  hidden: boolean;
  place: DeskPlace;
  walk: boolean;
  drag: boolean;
  size: DeskSize;
  hideFullscreen: boolean;
  hideWithDashboard: boolean;
  position: DeskPosition | null;
}

export const EVENT_STATE = "deskpixy:state";
export const EVENT_READY = "deskpixy:ready";
export const EVENT_LAYOUT = "deskpixy:layout";
export const EVENT_MOTION = "deskpixy:motion";
export const EVENT_ACTION = "deskpixy:action";
export const EVENT_MOVED = "deskpixy:moved";
/** Dal Rust: clic fuori da Pixy con la mini schermata aperta (solo Windows). */
export const EVENT_OUTSIDE = "deskpixy:outside";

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
export const deskPanel = (open: boolean, width: number, height: number) => invoke<void>("deskpixy_panel", { open, width, height });
export const deskAction = (action: DeskAction) => invoke<void>("deskpixy_action", { action });
