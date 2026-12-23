import type { Plugin } from "vite";
import { THEME_IDS, THEMES } from "../../src/themes/registry.ts";
import { THEME_MODES, type SplashColors } from "../../src/themes/types.ts";

const DEFAULT_THEME = "notte";

function rule(selector: string, s: SplashColors): string {
  return `${selector} { --s-bg: ${s.bg}; --s-accent: ${s.accent}; --s-card: ${s.card}; --s-line: ${s.line}; --s-text: ${s.text}; --s-muted: ${s.muted}; --s-radius: ${s.radius}; }`;
}

/** Colori della splash: prima le varianti native, poi le altre. Notte vale anche senza attributi. */
export function splashCss(): string {
  const native = THEME_IDS.map((id) => {
    const { nativeMode, modes } = THEMES[id];
    return rule(id === DEFAULT_THEME ? ":root" : `:root[data-theme="${id}"]`, modes[nativeMode].splash);
  });
  const others = THEME_IDS.flatMap((id) =>
    THEME_MODES.filter((mode) => mode !== THEMES[id].nativeMode).map((mode) =>
      rule(`:root[data-theme="${id}"][data-mode="${mode}"]`, THEMES[id].modes[mode].splash)
    )
  );
  return [...native, ...others].join("\n      ");
}

/** Temi ammessi -> variante nativa, per lo script che applica il tema prima del bundle. */
export function nativeModes(): string {
  return JSON.stringify(Object.fromEntries(THEME_IDS.map((id) => [id, THEMES[id].nativeMode])));
}

/**
 * Riempie in index.html gli elenchi che dipendono dai temi. Lo script resta inline e fisso dopo la build, quindi la
 * CSP non cambia: Tauri ne calcola l'hash da dist/index.html come prima.
 */
export function themeHtml(): Plugin {
  return {
    name: "temi-in-index-html",
    transformIndexHtml: {
      order: "pre",
      handler(html, { filename }) {
        if (!/[\\/]index\.html$/.test(filename)) return html;
        for (const [mark, text] of [["__TEMI__", nativeModes()], ["/*__SPLASH_DEI_TEMI__*/", splashCss()]]) {
          if (html.split(mark).length !== 2) throw new Error(`index.html: ${mark} deve comparire una volta sola`);
          html = html.replace(mark, () => text);
        }
        return html;
      },
    },
  };
}
