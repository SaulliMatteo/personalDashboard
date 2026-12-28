// Ipogeo: il disegno della città con le sue luci, i movimenti, i suoni e uno stemma per ogni widget.
// npx rolldown scripts/theme/ipogeo.test.mts --file node_modules/.tmp/theme-ipogeo.test.mjs --platform node --module-types .css=empty
// node node_modules/.tmp/theme-ipogeo.test.mjs   (dalla radice del progetto)
import assert from "node:assert/strict";
import { mock } from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { THEME_MOMENTS } from "../../src/core/theme/moments";
import { citySvg, dustSpecks, LIT_BOX, sceneScale } from "../../src/themes/ipogeo/city";
import { darkRadius, firefly, flightPath, swarm } from "../../src/themes/ipogeo/motion";
import { ipogeoAmbient, ipogeoSounds } from "../../src/themes/ipogeo/sounds";

const colors = { far: "#010101", mid: "#020202", near: "#030303", stroke: "#040404", rim: "#050505", window: "#060606", windowLine: "#070707", windowLit: "#080808", light: "#090909" };
const all = (width: number, height: number, phone: boolean) => Object.values(citySvg(colors, width, height, phone)).flat().join("");

// Stessa misura, stesso disegno; nessun numero o colore mancante a nessuna misura.
for (const [width, height, phone] of [[1500, 876, false], [3840, 2160, false], [390, 800, true], [1, 1, false]] as const) {
  const svg = all(width, height, phone);
  assert.equal(svg, all(width, height, phone));
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${width}x${height}`);
}
// Sul telefono niente lanterne appese.
assert.ok(citySvg(colors, 390, 800, true).roots.length < citySvg(colors, 390, 800, false).roots.length);

// Le luci: una accesa e un alone per ogni finestra spenta, tutte dentro il loro riquadro, che arriva al bordo destro.
{
  const city = citySvg(colors, 1500, 876, false);
  const count = (svg: string, color: string) => svg.split(`fill="${color}"`).length - 1;
  const halos = [...city.townHalos, city.lampsHalo].join("").match(/<circle [^>]*>/g)!;
  assert.equal(count(city.townLit, colors.windowLit), count(city.town, colors.window));
  assert.equal(count(city.lampsLit, colors.windowLit), count(city.roots, colors.window));
  assert.equal(halos.length, count(city.town, colors.window) + count(city.roots, colors.window));
  for (const halo of halos) {
    const [cx, cy, r] = ["cx", "cy", "r"].map((k) => Number(halo.match(new RegExp(` ${k}="([^"]+)"`))![1]));
    assert.ok(cx - r >= LIT_BOX.x && cx + r <= LIT_BOX.x + LIT_BOX.w && cy - r >= LIT_BOX.y && cy + r <= LIT_BOX.y + LIT_BOX.h, halo);
  }
  assert.equal(LIT_BOX.x + LIT_BOX.w, 1400);
  assert.equal(count(citySvg(colors, 390, 800, true).lampsLit, colors.windowLit), 0, "sul telefono niente lanterne accese");
  assert.equal(sceneScale(1400, 100), 1);
  assert.equal(sceneScale(100, 1840), 2);
  for (const { left, top, elapsed } of dustSpecks()) assert.ok(left >= 30 && left <= 98 && top >= 0 && top <= 34 && elapsed >= 0 && elapsed <= 14);
}

// Il buio parte chiuso, si riapre senza tornare indietro e alla fine scopre anche gli angoli.
{
  const radii = Array.from({ length: 101 }, (_, i) => darkRadius(i / 100, 1000));
  assert.ok(radii[0] <= -90);
  radii.slice(1).forEach((r, i) => assert.ok(r > radii[i]));
  assert.equal(radii[100], 1000);
}
// La lucciola parte dalla cosa fatta e arriva nella lanterna.
{
  const path = flightPath({ x: 10, y: 700 }, { x: 900, y: 200 });
  assert.deepEqual(path[0], { x: 10, y: 700 });
  const end = path[path.length - 1];
  assert.ok(Math.abs(end.x - 900) < 1e-6 && Math.abs(end.y - 200) < 1e-6);
}

// I suoni, su un contesto finto che rifiuta valori rotti: ogni nodo parte, si ferma ed è finito quando il palco si smonta.
{
  let last = 0;
  let started = 0;
  let endless = 0;
  let convolvers = 0;
  const param = () => {
    const at = (v: number, t: number) => assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0);
    return {
      value: 0,
      setValueAtTime: at,
      linearRampToValueAtTime: at,
      exponentialRampToValueAtTime: (v: number, t: number) => (at(v, t), assert.ok(v > 0, "rampa esponenziale a zero")),
    };
  };
  // chi è collegato a chi: ogni sorgente deve arrivare al palco, e fermarsi una volta sola
  const wires = new Map<unknown, unknown[]>();
  const sources: { stops: number }[] = [];
  const reaches = (from: unknown, to: unknown): boolean => from === to || (wires.get(from) ?? []).some((next) => reaches(next, to));
  const node = () => {
    const n = {
      stops: 0,
      gain: param(), frequency: param(), Q: param(), type: "", loop: false, buffer: null as unknown,
      connect: (to: unknown) => (wires.set(n, [...(wires.get(n) ?? []), to]), to),
      start: () => (started++, endless++, sources.push(n)),
      stop: (t = 0) => ((last = Math.max(last, t)), endless--, n.stops++),
    };
    // chi modula un parametro (le raffiche del vento) arriva dove arriva quel nodo
    for (const p of [n.gain, n.frequency, n.Q]) wires.set(p, [n]);
    return n;
  };
  const ctx = {
    sampleRate: 8000, currentTime: 2,
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: node, createConvolver: () => (convolvers++, node()), destination: {}, createOscillator: node, createBufferSource: node, createBiquadFilter: node,
  } as unknown as AudioContext;
  const out = node();
  const stage = { ctx, out: out as unknown as AudioNode, at: 2 };
  for (const moment of THEME_MOMENTS) {
    const sound = ipogeoSounds[moment];
    assert.ok(sound?.description, `manca il suono di ${moment}`);
    last = started = endless = sources.length = 0;
    sound.play(stage);
    assert.ok(started > 0 && endless === 0, moment);
    for (const s of sources) assert.ok(s.stops === 1 && reaches(s, out), `${moment}: sorgente muta o non fermata`);
    // le note finite, resta tutto il riverbero (4,2 s)
    assert.ok(sound.seconds - (last - 2) >= 4.2 - 1e-6 && sound.seconds - (last - 2) < 4.5, `${moment}: ${sound.seconds} s, ultima nota a ${last - 2}`);
  }
  assert.equal(convolvers, 1, "un riverbero solo per tutti i suoni");

  mock.timers.enable({ apis: ["setTimeout"] });
  const random = Math.random;
  Math.random = () => 0.1; // sotto 0,25: con la goccia suona anche l'arco
  endless = sources.length = 0;
  const stop = ipogeoAmbient.start(stage);
  assert.equal(endless, 2);
  mock.timers.tick(900);
  assert.equal(sources.length, 5, "una goccia e due voci d'arco");
  mock.timers.tick(20_000);
  assert.equal(sources.length, 5, "ad audio fermo le gocce non si ammassano");
  (ctx as { currentTime: number }).currentTime = 30;
  mock.timers.tick(6000);
  assert.ok(sources.length > 5);
  for (const s of sources) assert.ok(reaches(s, out));
  stop();
  assert.ok(endless === 0 && sources.every((s) => s.stops === 1), "l'ambiente ferma tutto");
  const before = sources.length;
  (ctx as { currentTime: number }).currentTime = 90;
  mock.timers.tick(60_000);
  assert.equal(sources.length, before, "fermato, non gocciola più");
  Math.random = random;
  mock.timers.reset();
}

// Le lucciole: `done` una volta sola dopo l'ultima, fermarle toglie tutto; senza lanterna non ne vola nessuna.
{
  const nodes = new Set<unknown>();
  const flying: { onfinish: (() => void) | null; cancel: () => void }[] = [];
  let lantern = false;
  const lamp = { getBoundingClientRect: () => ({ left: 100, top: 100, width: 80, height: 100 }), contains: () => true };
  Object.assign(globalThis, {
    document: {
      querySelectorAll: () => (lantern ? [lamp] : []),
      elementFromPoint: () => ({ contains: () => false }),
      createElement: () => {
        const el = {
          remove: () => void nodes.delete(el),
          animate: (frames: Keyframe[]) => {
            for (const f of frames) assert.doesNotMatch(String(f.transform), /NaN|Infinity/);
            const a = { onfinish: null, cancel() {} };
            flying.push(a);
            return a;
          },
        };
        return el;
      },
    },
  });
  const host = { clientWidth: 1200, clientHeight: 800, append: (n: unknown) => void nodes.add(n) } as unknown as HTMLElement;
  let done = 0;
  const run = (piece: typeof swarm) => ((done = flying.length = 0), piece.run(host, null, () => void done++));
  run(firefly);
  assert.deepEqual([nodes.size, done], [0, 1], "senza lanterna finisce subito");
  run(swarm);
  assert.equal(nodes.size, 22);
  flying.slice(1).forEach((a) => a.onfinish!());
  assert.deepEqual([nodes.size, done], [1, 0]);
  flying[0].onfinish!();
  assert.deepEqual([nodes.size, done], [0, 1]);
  lantern = true;
  const cancel = run(firefly);
  assert.equal(nodes.size, 1);
  cancel();
  assert.deepEqual([nodes.size, done], [0, 0], "fermata a metà");
}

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
