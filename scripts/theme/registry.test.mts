// Registro dei temi e id sconosciuti (un altro dispositivo con una versione più nuova sincronizza un tema che qui non c'è).
// npx rolldown scripts/theme/registry.test.mts --file node_modules/.tmp/theme-registry.test.mjs --platform node
// node node_modules/.tmp/theme-registry.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, keysToPersistOnLoad, sanitizeSettings } from "../../src/core/settings/schema";
import { THEME_IDS, THEME_MODES, THEMES } from "../../src/core/theme/themes";
import { resolveVariant, type ThemeVariants } from "../../src/core/theme/variants";
import { nativeModes, splashCss, themeHtml } from "./htmlPlugin";

// Un id sconosciuto ricade su un tema valido e non viene riscritto: gli altri dispositivi tengono la loro scelta.
for (const raw of [{ theme: "tema-del-futuro", themeMode: "notte" }, { theme: "tema-del-futuro", themeMode: "auto" }, { theme: "tema-del-futuro" }]) {
  const settings = sanitizeSettings(raw);
  assert.equal(settings.theme, DEFAULT_SETTINGS.theme);
  assert.ok(!keysToPersistOnLoad(raw, settings).includes("theme"), JSON.stringify(raw));
}
assert.equal(sanitizeSettings({ theme: "ombra", themeMode: "notte" }).theme, "notte");

// Ogni tema del registro ha i suoi token, nelle due varianti, ed è importato da tokens.css.
const index = readFileSync("src/themes/tokens.css", "utf8");
const splash = splashCss();
for (const id of THEME_IDS) {
  assert.equal(THEMES[id].id, id);
  assert.ok(index.includes(`@import "./${id}/tokens.css";`), `${id}: manca in tokens.css`);
  const css = readFileSync(`src/themes/${id}/tokens.css`, "utf8");
  for (const mode of THEME_MODES) {
    const { nativeMode, modes } = THEMES[id];
    const selector = mode === nativeMode ? `:root[data-theme="${id}"] {` : `:root[data-theme="${id}"][data-mode="${mode}"] {`;
    assert.ok(css.includes(selector), `${id} ${mode}: manca il blocco dei token`);
    // L'anteprima in Aspetto: senza uno di questi token uscirebbe trasparente.
    const preview = mode === nativeMode ? id : `${id}-${mode}`;
    for (const part of ["bg", "a", "b", "border", "radius"]) assert.ok(css.includes(`--preview-${preview}-${part}:`), `${id} ${mode}: --preview-${preview}-${part}`);
    // I colori della splash in index.html sono quelli del tema.
    const s = modes[mode].splash;
    const line = `--s-bg: ${s.bg}; --s-accent: ${s.accent}; --s-card: ${s.card}; --s-line: ${s.line}; --s-text: ${s.text}; --s-muted: ${s.muted}; --s-radius: ${s.radius};`;
    const at = mode !== nativeMode ? `:root[data-theme="${id}"][data-mode="${mode}"]` : id === "notte" ? ":root" : `:root[data-theme="${id}"]`;
    assert.ok(splash.split("\n").some((l) => l.trim() === `${at} { ${line} }`), `${id} ${mode}: splash`);
  }
}
// index.html: gli elenchi li riempie la build, i segnaposto ci sono una volta sola.
const html = readFileSync("index.html", "utf8");
for (const mark of ["__TEMI__", "/*__SPLASH_DEI_TEMI__*/"]) assert.equal(html.split(mark).length, 2, mark);
const { handler } = themeHtml().transformIndexHtml as unknown as { handler: (html: string, ctx: { filename: string }) => string };
for (const filename of ["C:\\app\\index.html", "/app/index.html"]) {
  const filled = handler(html, { filename });
  assert.ok(filled.includes(`var temi = ${nativeModes()};`) && filled.includes(splash) && !filled.includes("__TEMI__"), filename);
}
assert.equal(handler("<p>", { filename: "C:\\app\\pixy.html" }), "<p>");
assert.deepEqual(JSON.parse(nativeModes()), Object.fromEntries(THEME_IDS.map((id) => [id, THEMES[id].nativeMode])));

// Le mappe: null e false sono scelte del tema, non voci mancanti da prendere dalla base.
const flags = Object.fromEntries(THEME_IDS.map((id) => [id, id === "notte" ? "sì" : null])) as ThemeVariants<string | null>;
for (const id of THEME_IDS) assert.equal(resolveVariant(flags, id), id === "notte" ? "sì" : null);
// Un tema con la base prende la voce mancante da lì (un tema finto, finché nessuno la usa).
const themes = THEMES as Record<string, (typeof THEMES)["notte"]>;
themes.finto = { ...THEMES.notte, base: "notte" };
assert.equal(resolveVariant(flags, "finto" as "notte"), "sì");
for (const own of [null, false, ""]) assert.equal(resolveVariant({ ...flags, finto: own } as typeof flags, "finto" as "notte"), own);
delete themes.finto;

// I due ingressi importano i token, e nell'app stanno tra Tailwind e base.css (i @font-face di un tema stanno coi font, prima).
const cssImports = (file: string) => [...readFileSync(file, "utf8").matchAll(/^import "(\.[^"]+\.css)";/gm)].map((m) => m[1]).filter((f) => !f.endsWith("/fonts.css"));
assert.deepEqual(cssImports("src/main.tsx"), ["./styles/tailwind.css", "./themes/tokens.css", "./styles/base.css"]);
assert.deepEqual(cssImports("src/pixy-main.tsx"), ["./themes/tokens.css"]);

console.log(`ok: ${THEME_IDS.length} temi`);
