import type { ThemeDef } from "../types.ts";

export const quaderno = {
  id: "quaderno",
  label: "Quaderno",
  description: "Foglio a quadretti, inchiostro blu.",
  nativeMode: "giorno",
  modes: {
    giorno: {
      scheme: "light",
      defaultAccent: "#2340A0",
      glow: false,
      splash: { bg: "#FCFDFF", accent: "#2340A0", card: "#FFFFFF", line: "#C9D3E3", text: "#1B2433", muted: "#556178", radius: "4px" },
    },
    notte: {
      scheme: "dark",
      defaultAccent: "#9FB6FF",
      glow: false,
      splash: { bg: "#121620", accent: "#9FB6FF", card: "#1A1F2B", line: "#2C3446", text: "#E6EAF2", muted: "#98A3B8", radius: "4px" },
    },
  },
} as const satisfies ThemeDef;
