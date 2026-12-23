import type { ThemeDef } from "../types.ts";

export const vetro = {
  id: "vetro",
  label: "Vetro",
  description: "Vetro smerigliato su una stanza sfocata.",
  nativeMode: "giorno",
  modes: {
    giorno: {
      scheme: "light",
      defaultAccent: "#1D1C1A",
      glow: false,
      splash: { bg: "#CDBFAE", accent: "#1D1C1A", card: "#DCD2C6", line: "rgba(255,255,255,.5)", text: "#1C1A17", muted: "#6B6356", radius: "10px" },
    },
    notte: {
      scheme: "dark",
      defaultAccent: "#F6F2EC",
      glow: false,
      splash: { bg: "#1B1612", accent: "#F6F2EC", card: "#2A241E", line: "rgba(255,255,255,.16)", text: "#F6F2EC", muted: "#A3998B", radius: "10px" },
    },
  },
} as const satisfies ThemeDef;
