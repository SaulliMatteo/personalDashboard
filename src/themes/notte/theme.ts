import type { ThemeDef } from "../types.ts";

export const notte = {
  id: "notte",
  label: "Notte",
  description: "Blu inchiostro, ghiera a tacche.",
  nativeMode: "notte",
  modes: {
    notte: {
      scheme: "dark",
      defaultAccent: "#8EA6FF",
      glow: true,
      splash: { bg: "#090C15", accent: "#8EA6FF", card: "#151B2E", line: "#1F2740", text: "#E9ECF5", muted: "#9AA2BA", radius: "9px" },
    },
    giorno: {
      scheme: "light",
      defaultAccent: "#3B57D6",
      glow: false,
      splash: { bg: "#EEF1F7", accent: "#3B57D6", card: "#FFFFFF", line: "#DCE2EE", text: "#141A2E", muted: "#5B6480", radius: "9px" },
    },
  },
} as const satisfies ThemeDef;
