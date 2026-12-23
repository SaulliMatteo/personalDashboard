// Registro dei temi e id sconosciuti (un altro dispositivo con una versione più nuova sincronizza un tema che qui non c'è).
// npx rolldown scripts/theme/registry.test.mts --file node_modules/.tmp/theme-registry.test.mjs --platform node
// node node_modules/.tmp/theme-registry.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, keysToPersistOnLoad, sanitizeSettings } from "../../src/core/settings/schema";
import { THEME_IDS, THEME_MODES, THEMES } from "../../src/core/theme/themes";

// Un id sconosciuto ricade su un tema valido e non viene riscritto: gli altri dispositivi tengono la loro scelta.
for (const raw of [{ theme: "tema-del-futuro", themeMode: "notte" }, { theme: "tema-del-futuro", themeMode: "auto" }, { theme: "tema-del-futuro" }]) {
  const settings = sanitizeSettings(raw);
  assert.equal(settings.theme, DEFAULT_SETTINGS.theme);
  assert.ok(!keysToPersistOnLoad(raw, settings).includes("theme"), JSON.stringify(raw));
}
assert.equal(sanitizeSettings({ theme: "ombra", themeMode: "notte" }).theme, "notte");

// Ogni tema del registro ha i suoi token, nelle due varianti, ed è importato da tokens.css.
const index = readFileSync("src/themes/tokens.css", "utf8");
const html = readFileSync("index.html", "utf8");
for (const id of THEME_IDS) {
  assert.equal(THEMES[id].id, id);
  assert.ok(index.includes(`@import "./${id}/tokens.css";`), `${id}: manca in tokens.css`);
  const css = readFileSync(`src/themes/${id}/tokens.css`, "utf8");
  for (const mode of THEME_MODES) {
    const { nativeMode, modes } = THEMES[id];
    const selector = mode === nativeMode ? `:root[data-theme="${id}"] {` : `:root[data-theme="${id}"][data-mode="${mode}"] {`;
    assert.ok(css.includes(selector), `${id} ${mode}: manca il blocco dei token`);
    // I colori della splash in index.html sono quelli del tema.
    const s = modes[mode].splash;
    const line = `--s-bg: ${s.bg}; --s-accent: ${s.accent}; --s-card: ${s.card}; --s-line: ${s.line}; --s-text: ${s.text}; --s-muted: ${s.muted}; --s-radius: ${s.radius};`;
    const at = mode !== nativeMode ? `:root[data-theme="${id}"][data-mode="${mode}"]` : id === "notte" ? ":root" : `:root[data-theme="${id}"]`;
    assert.ok(html.includes(`      ${at} { ${line} }`), `${id} ${mode}: splash diversa da index.html`);
  }
}
// Lo script di avvio di index.html: temi ammessi e temi che di natura sono di giorno.
const allowed = JSON.parse(/if \((\[[^\]]+\])\.indexOf\(t\)/.exec(html)![1]);
assert.deepEqual(allowed, [...THEME_IDS], "temi ammessi in index.html");
const fallback = /m = (t === .+?) \? "giorno" : "notte"/.exec(html)![1];
assert.deepEqual([...fallback.matchAll(/t === "([\w-]+)"/g)].map((m) => m[1]), THEME_IDS.filter((id) => THEMES[id].nativeMode === "giorno"), "varianti native in index.html");

// I due ingressi importano i token, e nell'app stanno tra Tailwind e base.css.
const cssImports = (file: string) => [...readFileSync(file, "utf8").matchAll(/^import "(\.[^"]+\.css)";/gm)].map((m) => m[1]);
assert.deepEqual(cssImports("src/main.tsx"), ["./styles/tailwind.css", "./themes/tokens.css", "./styles/base.css"]);
assert.deepEqual(cssImports("src/pixy-main.tsx"), ["./themes/tokens.css"]);

console.log(`ok: ${THEME_IDS.length} temi`);
