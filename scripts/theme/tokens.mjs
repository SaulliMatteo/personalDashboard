/**
 * Confronta il valore CALCOLATO di ogni token dei temi tra due versioni del CSS, in un browser vero (Edge o Chrome
 * senza finestra): ogni tema × giorno/notte, su <html> e dentro i blocchi che ridefiniscono i token (pigmenti di
 * Opaco, post-it, riquadro del Guardiano, Pixy sul desktop, esportazione delle note).
 *
 *   node scripts/theme/tokens.mjs --ref dev                    la cartella di lavoro contro un commit o un ramo
 *   node scripts/theme/tokens.mjs --ref dev --css a.css b.css  file CSS qualsiasi (es. dist/assets/*.css) contro un commit
 *
 * I CSS sono quelli importati da src/pixy-main.tsx (solo token, niente componenti), seguendo gli @import.
 * Esce con 1 se qualcosa è diverso. I temi e i token che nel commit non c'erano si saltano (e si dice).
 * Il browser si può indicare con la variabile BROWSER_PATH.
 */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "lightningcss";
import postcss from "postcss";

const ENTRY = "src/pixy-main.tsx";
const MODES = ["giorno", "notte"];
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();

const args = process.argv.slice(2);
const refAt = args.indexOf("--ref");
const cssAt = args.indexOf("--css");
const ref = refAt >= 0 ? args[refAt + 1] : "dev";
const cssFiles = cssAt >= 0 ? args.slice(cssAt + 1).filter((a, i, all) => a !== "--ref" && all[i - 1] !== "--ref") : null;

const fromDisk = (file) => readFileSync(path.join(root, file), "utf8");
const fromRef = (file) => execFileSync("git", ["show", `${ref}:${file}`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });

/** Il CSS con gli @import relativi sostituiti dal file, nell'ordine in cui li vede il browser. */
function inline(file, read) {
  const dir = path.posix.dirname(file);
  return read(file).replace(/^@import\s+"(\.[^"]+)";/gm, (_, target) => inline(path.posix.join(dir, target), read));
}

function entryCss(read) {
  const imports = [...read(ENTRY).matchAll(/^import "(\.[^"]+\.css)";/gm)].map((m) => m[1]);
  return imports.map((file) => inline(path.posix.join(path.posix.dirname(ENTRY), file), read)).join("\n");
}

/** Temi, nomi dei token e selettori usati da un CSS. */
function inspect(css) {
  const themes = new Set();
  const names = new Set(["color-scheme"]);
  const selectors = new Set();
  postcss.parse(css).walkRules((rule) => {
    if (!rule.nodes.some((n) => n.type === "decl" && n.prop.startsWith("--"))) return;
    for (const selector of rule.selectors) {
      selectors.add(selector);
      for (const m of selector.matchAll(/data-theme="?([\w-]+)/g)) themes.add(m[1]);
    }
    rule.walkDecls((d) => void (d.prop.startsWith("--") && names.add(d.prop)));
  });
  return { themes, names, selectors };
}

const PIGMENTS = ["salvia", "blu", "senape", "malva", "carta"];
const BLOCKS = ["card-postit", "guard-box", "dk-root", "nq-export-light"];
const BODY = [
  ...BLOCKS.map((c) => `<i class="${c}" data-at=".${c}"></i>`),
  ...PIGMENTS.map(
    (p) => `<b data-pigment="${p}" data-at="${p}">${BLOCKS.map((c) => `<i class="${c}" data-at="${p} .${c}"></i>`).join("")}</b>`
  ),
].join("");

/** Gira nella pagina: legge tutti i token in tutti i posti e scrive il risultato nel documento. */
function probe(themes, modes, names, selectors) {
  const html = document.documentElement;
  const places = [html, ...document.querySelectorAll("[data-at]")];
  const out = {};
  const reached = new Set();
  const set = (key, value) => (value ? (html.dataset[key] = value) : delete html.dataset[key]);
  // "" = attributo assente (pixy.html prima che arrivi lo stato); "sconosciuto" = un tema che qui non c'è.
  for (const theme of [...themes, "", "sconosciuto"]) {
    for (const mode of [...modes, ""]) {
      set("theme", theme);
      set("mode", mode);
      for (const s of selectors) if (document.querySelector(s)) reached.add(s);
      for (const el of places) {
        const style = getComputedStyle(el);
        const values = names.map((n) => style.getPropertyValue(n).replace(/\s+/g, " ").trim());
        out[`${theme || "(senza tema)"} ${mode || "(senza variante)"} ${el.dataset.at ?? "html"}`] = values;
      }
    }
  }
  const text = JSON.stringify({ out, missed: selectors.filter((s) => !reached.has(s)) });
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  document.body.innerHTML = `<pre id="esito">${btoa(bin)}</pre>`;
}

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error("Nessun browser trovato: indica il percorso in BROWSER_PATH.");
  return found;
}

function measure(css, themes, names, selectors, tmp, label) {
  const page = path.join(tmp, `${label}.html`);
  const call = `(${probe})(${[themes, MODES, names, selectors].map((v) => JSON.stringify(v)).join(",")})`;
  writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${BODY}<script>${call}</script></body></html>`);
  const flags = ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(tmp, label)}`, "--dump-dom", pathToFileURL(page).href];
  return new Promise((resolve, reject) => {
    execFile(findBrowser(), flags, { maxBuffer: 1 << 28, timeout: 50_000 }, (error, stdout) => {
      const m = /<pre id="esito">([^<]+)</.exec(stdout ?? "");
      if (!m) return reject(new Error(`${label}: il browser non ha risposto. ${error?.message ?? ""}`));
      resolve(JSON.parse(Buffer.from(m[1], "base64").toString("utf8")));
    });
  });
}

/** La build riscrive i valori (#FFFFFF diventa #fff): il lato "prima" passa dallo stesso riduttore di Vite. */
const minify = (css) => transform({ filename: "prima.css", code: Buffer.from(css), minify: true }).code.toString();

const before = cssFiles ? minify(entryCss(fromRef)) : entryCss(fromRef);
const after = cssFiles ? cssFiles.map((f) => readFileSync(f, "utf8")).join("\n") : entryCss(fromDisk);
const a = inspect(before);
const b = inspect(after);
const themes = [...a.themes].filter((t) => b.themes.has(t));
// Solo i token del commit: uno nuovo non può cambiare gli altri (e nel CSS compilato ci sono anche quelli dei componenti).
const names = [...a.names].sort();
const newNames = cssFiles ? [] : [...b.names].filter((n) => !a.names.has(n)).sort();
const gone = [...a.themes].filter((t) => !b.themes.has(t));
const added = [...b.themes].filter((t) => !a.themes.has(t));

const tmp = mkdtempSync(path.join(tmpdir(), "token-temi-"));
try {
  const [x, y] = await Promise.all([
    measure(before, themes, names, [...a.selectors], tmp, "prima"),
    measure(after, themes, names, [...b.selectors], tmp, "dopo"),
  ]);
  const diffs = [];
  let filled = 0;
  for (const place of Object.keys(x.out)) {
    names.forEach((name, i) => {
      if (x.out[place][i] !== "") filled++;
      if (x.out[place][i] !== y.out[place][i]) diffs.push(`${place}  ${name}\n    prima: ${x.out[place][i] || "(vuoto)"}\n    dopo:  ${y.out[place][i] || "(vuoto)"}`);
    });
  }
  // Un selettore mai raggiunto dalla pagina di prova sarebbe un controllo mancato: si dice, invece di tacere.
  const missed = [...new Set([...x.missed, ...(cssFiles ? [] : y.missed)])].filter((s) => !added.some((t) => s.includes(t)));
  console.log(`Temi: ${themes.join(", ")} × ${MODES.join("/")}; ${names.length} token in ${Object.keys(x.out).length} posti (${filled} valori).`);
  if (added.length) console.log(`Temi nuovi, non confrontati: ${added.join(", ")}`);
  if (newNames.length) console.log(`Token nuovi, non confrontati: ${newNames.join(", ")}`);
  if (gone.length) console.log(`TEMI SPARITI: ${gone.join(", ")}`);
  if (missed.length) console.log(`SELETTORI NON PROVATI:\n  ${missed.join("\n  ")}`);
  if (diffs.length) console.log(`${diffs.length} DIFFERENZE (le prime 40):\n${diffs.slice(0, 40).join("\n")}`);
  const ok = filled > 0 && !diffs.length && !missed.length && !gone.length;
  console.log(ok ? "Identici." : "NON identici.");
  process.exitCode = ok ? 0 : 1;
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
