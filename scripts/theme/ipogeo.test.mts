// Ipogeo: il disegno della città e uno stemma per ogni widget.
// npx rolldown scripts/theme/ipogeo.test.mts --file node_modules/.tmp/theme-ipogeo.test.mjs --platform node
// node node_modules/.tmp/theme-ipogeo.test.mjs   (dalla radice del progetto)
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { citySvg } from "../../src/themes/ipogeo/city";

const colors = { far: "#010101", mid: "#020202", near: "#030303", stroke: "#040404", rim: "#050505", window: "#060606", windowLine: "#070707" };
const all = (width: number, height: number, phone: boolean) => Object.values(citySvg(colors, width, height, phone)).join("");

// Stessa misura, stesso disegno; nessun numero o colore mancante a nessuna misura.
for (const [width, height, phone] of [[1500, 876, false], [3840, 2160, false], [390, 800, true], [1, 1, false]] as const) {
  const svg = all(width, height, phone);
  assert.equal(svg, all(width, height, phone));
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${width}x${height}`);
}
// Sul telefono niente lanterne appese.
assert.ok(citySvg(colors, 390, 800, true).roots.length < citySvg(colors, 390, 800, false).roots.length);

// Ogni widget del registro ha il suo stemma, e nessuno stemma si ripete.
// (la cartella di un widget si chiama come il suo id; Gruppi sta in src/social/widget)
const ids = [...readdirSync("src/widgets", { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(`src/widgets/${d.name}/index.ts`)).map((d) => d.name), "groups"];
const frame = readFileSync("src/themes/ipogeo/Frame.tsx", "utf8");
const crests = new Map([...frame.matchAll(/^ {2}(\w+): \{ crest: "(\w+)"/gm)].map((m) => [m[1], m[2]]));
const registered = readFileSync("src/widgets/registry.ts", "utf8").match(/WIDGET_REGISTRY[^=]*= \[([^\]]*)\]/)?.[1].split(",").filter((s) => s.trim()).length;
console.log(`${ids.length} widget letti, ${registered} nel registro, ${crests.size} stemmi`);
for (const id of ids) assert.ok(crests.has(id), `manca lo stemma di "${id}" in Frame.tsx`);
assert.equal(ids.length, registered);
assert.equal(crests.size, registered);
assert.equal(new Set(crests.values()).size, crests.size, "due widget con lo stesso stemma");
console.log("ok: Ipogeo");
