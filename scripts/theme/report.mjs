/**
 * Cosa ha di suo un tema e cosa prende dalla sua `base` (src/themes/types.ts).
 *
 *   npm run theme:report             tutti i temi, una riga ciascuno
 *   npm run theme:report -- <id>     un tema, voce per voce
 *
 * - Mappe: ogni `ThemeVariants` di src/ (anche quelle passate a useThemeVariant/resolveVariant senza il tipo scritto).
 * - CSS: i file con regole solo della base, che per il tema NON valgono (il CSS non si eredita): vanno guardati a occhio.
 *   E le regole "tutti tranne la base" (`:not([data-theme="<base>"])`), che invece per il tema valgono.
 * - Token: quelli che il tema non definisce e che arrivano dal ripiego su :root (Notte), e quelli che ha solo la base.
 *
 * postcss e typescript arrivano già con Vite e con la build: nessuna dipendenza in più.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import postcss from "postcss";
import ts from "typescript";
import { THEME_IDS, THEMES } from "../../src/themes/registry.ts";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);
process.chdir(git("rev-parse", "--show-toplevel")[0]);
/** Anche i file nuovi non ancora in git, mai quelli cancellati o ignorati. */
const files = (...globs) => git("ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate", "--", ...globs);
const deleted = new Set(git("ls-files", "--deleted"));

const FALLBACK = "notte"; // il suo blocco vale anche da :root

function findMaps() {
  const sources = files("src/*.ts", "src/*.tsx")
    .filter((f) => !deleted.has(f))
    .map((file) => ({ file, text: readFileSync(file, "utf8") }))
    .filter(({ text }) => /ThemeVariant|resolveVariant|_CARDS/.test(text))
    .map(({ file, text }) => ({ file, ast: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS) }));
  const walk = (node, visit) => (visit(node), ts.forEachChild(node, (child) => walk(child, visit)));

  const used = new Set();
  for (const { ast } of sources)
    walk(ast, (n) => {
      if (ts.isCallExpression(n) && /^(useThemeVariant|resolveVariant)$/.test(n.expression.getText()) && n.arguments[0]) used.add(n.arguments[0].getText());
    });

  const maps = [];
  for (const { file, ast } of sources)
    walk(ast, (n) => {
      if (!ts.isVariableDeclaration(n) || !n.initializer) return;
      let value = n.initializer;
      let typed = n.type?.getText().startsWith("ThemeVariants") ?? false;
      while (ts.isSatisfiesExpression(value) || ts.isAsExpression(value)) {
        typed ||= value.type.getText().startsWith("ThemeVariants");
        value = value.expression;
      }
      if (!ts.isObjectLiteralExpression(value) || !(typed || used.has(n.name.getText()))) return;
      const entries = Object.fromEntries(
        value.properties.map((p) => [p.name.getText().replace(/["']/g, ""), (p.initializer ?? p).getText().replace(/\s+/g, " ").slice(0, 60)])
      );
      const line = ast.getLineAndCharacterOfPosition(n.getStart()).line + 1;
      maps.push({ name: n.name.getText(), at: `${file}:${line}`, entries });
      used.delete(n.name.getText());
    });
  return { maps, unknown: [...used].filter((name) => /^[A-Z_]+$/.test(name)) };
}

function findCss() {
  const rules = {};
  const except = {};
  for (const file of files("src/*.css").filter((f) => !f.startsWith("src/themes/") && !deleted.has(f))) {
    postcss.parse(readFileSync(file, "utf8")).walkRules((rule) => {
      const where = { file, line: rule.source.start.line, selector: rule.selector.replace(/\s+/g, " ") };
      for (const m of rule.selector.matchAll(/:not\(\[data-theme="?([\w-]+)"?\]\)/g)) (except[m[1]] ??= []).push(where);
      const ids = new Set([...rule.selector.replace(/:not\([^)]*\)/g, "").matchAll(/data-theme="?([\w-]+)/g)].map((m) => m[1]));
      for (const id of ids) (rules[id] ??= []).push(where);
    });
  }
  return { rules, except };
}

/** I token scritti nel blocco principale della variante nativa. */
function mainTokens(id) {
  const names = new Set();
  postcss.parse(readFileSync(`src/themes/${id}/tokens.css`, "utf8")).walkRules((rule) => {
    if (rule.selectors.includes(`:root[data-theme="${id}"]`)) rule.walkDecls((d) => void names.add(d.prop));
  });
  return names;
}

const { maps, unknown } = findMaps();
const { rules: css, except } = findCss();
const wanted = process.argv[2];
if (wanted && !THEMES[wanted]) {
  console.error(`Tema sconosciuto: ${wanted}. Ci sono: ${THEME_IDS.join(", ")}`);
  process.exit(1);
}

for (const id of wanted ? [wanted] : THEME_IDS) {
  const base = THEMES[id].base;
  const own = maps.filter((m) => id in m.entries);
  const inherited = maps.filter((m) => !(id in m.entries));
  const mine = mainTokens(id);
  const missing = [...mainTokens(FALLBACK)].filter((name) => !mine.has(name));
  console.log(`${THEMES[id].label}: ${base ? `parte da ${THEMES[base].label}` : "completo"}. Mappe: ${own.length} sue, ${inherited.length} ereditate. Regole CSS sue: ${css[id]?.length ?? 0}. Token dal ripiego: ${missing.length}.`);
  if (!wanted) continue;

  console.log(`\nMappe sue (${own.length}):`);
  for (const m of own) console.log(`  ${m.name} = ${m.entries[id]}   ${m.at}`);
  console.log(`\nMappe ereditate${base ? ` da ${THEMES[base].label}` : ""} (${inherited.length}):`);
  for (const m of inherited) console.log(`  ${m.name} = ${m.entries[base]}   ${m.at}`);
  if (base) {
    console.log(`\nRegole CSS solo di ${THEMES[base].label}, che qui non valgono (${css[base]?.length ?? 0}):`);
    for (const r of css[base] ?? []) console.log(`  ${r.file}:${r.line}   ${r.selector.slice(0, 110)}`);
    console.log(`\nRegole "tutti tranne ${THEMES[base].label}", che qui valgono (${except[base]?.length ?? 0}):`);
    for (const r of except[base] ?? []) console.log(`  ${r.file}:${r.line}   ${r.selector.slice(0, 110)}`);
    const fallback = mainTokens(FALLBACK);
    const absent = [...mainTokens(base)].filter((name) => !mine.has(name) && !fallback.has(name));
    if (absent.length) console.log(`\nToken che ha solo ${THEMES[base].label}, qui assenti (${absent.length}):\n  ${absent.join(", ")}`);
  }
  if (missing.length) console.log(`\nToken che arrivano dal ripiego su :root (${missing.length}):\n  ${missing.join(", ")}`);
}
if (unknown.length) {
  console.error(`\nMappe usate ma non trovate dal report: ${unknown.join(", ")}`);
  process.exitCode = 1;
}
