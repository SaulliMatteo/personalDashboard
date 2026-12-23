import type { ThemeDef } from "../types.ts";

export const opaco = {
  id: "opaco",
  label: "Opaco",
  description: "Blocchi di colore pigmentato.",
  nativeMode: "giorno",
  modes: {
    giorno: {
      scheme: "light",
      defaultAccent: "#22251F",
      glow: false,
      splash: { bg: "#D8D5CD", accent: "#22251F", card: "#C9C5BB", line: "transparent", text: "#22251F", muted: "#4D5047", radius: "12px" },
    },
    notte: {
      scheme: "dark",
      defaultAccent: "#ECE9E2",
      glow: false,
      splash: { bg: "#1B1C18", accent: "#ECE9E2", card: "#34352F", line: "transparent", text: "#ECE9E2", muted: "#A9A79E", radius: "12px" },
    },
  },
} as const satisfies ThemeDef;
