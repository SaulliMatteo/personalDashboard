import type { FigureStance } from "../../../core/pixy/render/styles";
import type { DeskPose } from "./deskApi";

/**
 * Come si tiene il corpo in ogni posa sul desktop, per i temi che disegnano una figura intera (la falena di Ipogeo,
 * `DK` in Tema Ipogeo.html): vola solo quando salta o cade, appesa si chiude nelle ali. Le pose che mancano sono
 * quelle in piedi. Il movimento lo fanno desk.css e il Rust.
 */
export const DESK_STANCES: Partial<Record<DeskPose, FigureStance>> = {
  thread: { wings: "wrapped", aloft: true },
  hang: { wings: "wrapped", antenna: 40, aloft: true },
  climb: { aloft: true },
  over: { aloft: true },
  back: { aloft: true },
  catch: { aloft: true },
  shake: { wings: "wrapped", aloft: true, glyph: false },
  jump: { wings: "open", aloft: true, glyph: false },
  thrown: { wings: "open", aloft: true, glyph: false },
  fall: { wings: "open", aloft: true, glyph: false },
  dragged: { wings: "open", aloft: true, glyph: false },
  land: { antenna: 60 },
};
