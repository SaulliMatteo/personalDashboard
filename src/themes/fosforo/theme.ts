import type { ThemeDef } from "../types.ts";

export const fosforo = {
  id: "fosforo",
  label: "Fosforo",
  description: "Moduli hardware, display a punti.",
  nativeMode: "notte",
  modes: {
    notte: {
      scheme: "dark",
      defaultAccent: "#F4E9E4",
      glow: false,
      splash: { bg: "#110709", accent: "#F4E9E4", card: "#1A0D0F", line: "rgba(255,214,206,.12)", text: "#F2E6E1", muted: "#B39C97", radius: "6px" },
    },
    giorno: {
      scheme: "light",
      defaultAccent: "#2A1215",
      glow: false,
      splash: { bg: "#EFE9E5", accent: "#2A1215", card: "#FDFAF8", line: "rgba(70,24,28,.12)", text: "#2A1517", muted: "#77605D", radius: "6px" },
    },
  },
} as const satisfies ThemeDef;
