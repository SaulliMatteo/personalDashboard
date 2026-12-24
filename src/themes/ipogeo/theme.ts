import type { ThemeDef } from "../types.ts";

export const ipogeo = {
  id: "ipogeo",
  label: "Ipogeo",
  description: "Una città sotterranea in rovina, incisa a inchiostro.",
  nativeMode: "notte",
  // In costruzione: ciò che non è ancora disegnato arriva da Notte. Si toglie quando ogni pezzo è suo.
  base: "notte",
  modes: {
    notte: {
      scheme: "dark",
      defaultAccent: "#E58A66",
      glow: false,
      splash: { bg: "#1C1A21", accent: "#E58A66", card: "#131116", line: "#77717C", text: "#DDD7CA", muted: "#A49DA3", radius: "3px 18px 3px 18px" },
    },
    giorno: {
      scheme: "light",
      defaultAccent: "#0C5244",
      glow: false,
      splash: { bg: "#A9C7B2", accent: "#0C5244", card: "#EFF5E5", line: "#34594C", text: "#0B211B", muted: "#28483D", radius: "3px 18px 3px 18px" },
    },
  },
} as const satisfies ThemeDef;
