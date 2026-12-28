import type { SoundStage } from "../../core/sound/engine";
import type { ThemeAmbient, ThemeSound, ThemeSounds } from "../../core/sound/themeSounds";

/**
 * I suoni di Ipogeo, tutti sintetizzati (Tema Ipogeo.html, `SOUNDS`): legno, ali, archi e pietra dentro il riverbero di
 * una grotta.
 */

/** Il riverbero si spegne in tanto: ogni suono dura almeno così, oltre alle sue note. */
const REVERB_S = 4.2;

interface Cave {
  ctx: AudioContext;
  at: number;
  /** Dove suonano le note: da qui escono asciutte e nel riverbero. */
  into: AudioNode;
  noise: AudioBuffer;
}

/** Riverbero e rumore si calcolano una volta: i buffer valgono per ogni contesto con la stessa frequenza. */
let buffers: { rate: number; reverb: AudioBuffer; noise: AudioBuffer } | null = null;
function buffersFor(ctx: AudioContext) {
  if (buffers?.rate === ctx.sampleRate) return buffers;
  const rate = ctx.sampleRate;
  const reverb = ctx.createBuffer(2, Math.round(rate * REVERB_S), rate);
  for (let c = 0; c < 2; c++) {
    const data = reverb.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
  }
  const noise = ctx.createBuffer(1, rate * 2, rate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return (buffers = { rate, reverb, noise });
}

/** La grotta: ciò che entra esce da `to` col suo riverbero. Preparare un ConvolverNode così lungo costa circa 30 ms. */
function openRoom(ctx: AudioContext, to: AudioNode): AudioNode {
  const wet = ctx.createGain();
  wet.gain.value = 0.85;
  const convolver = ctx.createConvolver();
  convolver.buffer = buffersFor(ctx).reverb;
  wet.connect(convolver);
  convolver.connect(to);
  return wet;
}

/** Una grotta sola per contesto, non una per suono: con un tocco dietro l'altro l'app andrebbe a scatti. */
const rooms = new WeakMap<BaseAudioContext, AudioNode>();

/** I suoni brevi ci mandano il loro palco, già al volume giusto. Il motore, chiudendo il palco, li stacca anche da qui. */
function enterCave({ ctx, out, at }: SoundStage): Cave {
  let room = rooms.get(ctx);
  if (!room) {
    room = openRoom(ctx, ctx.destination);
    rooms.set(ctx, room);
  }
  out.connect(room);
  return { ctx, at, into: out, noise: buffersFor(ctx).noise };
}

/** Attacco lineare in `attack` secondi, poi si spegne entro `len`. */
function envelope({ ctx, into }: Cave, start: number, len: number, volume: number, attack: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(volume, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + len);
  g.connect(into);
  return g;
}

function tone(cave: Cave, freq: number, t: number, len: number, volume: number, type: OscillatorType = "sine", to?: number) {
  const o = cave.ctx.createOscillator();
  const start = cave.at + t;
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (to) o.frequency.exponentialRampToValueAtTime(to, start + len);
  o.connect(envelope(cave, start, len, volume, 0.006));
  o.start(start);
  o.stop(start + len + 0.05);
}

function hiss(cave: Cave, t: number, len: number, volume: number, freq: number, q = 1, to?: number, attack = 0.004) {
  const source = cave.ctx.createBufferSource();
  const filter = cave.ctx.createBiquadFilter();
  const start = cave.at + t;
  source.buffer = cave.noise;
  source.loop = true;
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, start);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, start + len);
  source.connect(filter);
  filter.connect(envelope(cave, start, len, volume, attack));
  source.start(start, Math.random());
  source.stop(start + len + 0.05);
}

/** Una corda d'arco: due voci appena scordate, che crescono e calano piano. */
function bow(cave: Cave, freq: number, t: number, len: number, volume: number) {
  const { ctx, into } = cave;
  const start = cave.at + t;
  for (const detune of [0.997, 1.003]) {
    const o = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.value = freq * detune;
    filter.type = "lowpass";
    filter.frequency.value = freq * 3;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(volume, start + len * 0.4);
    g.gain.linearRampToValueAtTime(0, start + len);
    o.connect(filter);
    filter.connect(g);
    g.connect(into);
    o.start(start);
    o.stop(start + len + 0.05);
  }
}

function wood(cave: Cave, freq: number, t: number, volume: number) {
  tone(cave, freq, t, 0.55, volume, "triangle");
  tone(cave, freq * 3.93, t, 0.12, volume * 0.35);
}

function wings(cave: Cave, t: number, volume: number) {
  for (let i = 0; i < 9; i++) hiss(cave, t + i * 0.034, 0.03, volume * (1 - i / 11), 1900 + i * 130, 2.5);
}

/** `seconds` = quanto suonano le note, la coda del riverbero si aggiunge qui. */
const sound = (description: string, seconds: number, notes: (cave: Cave) => void): ThemeSound => ({
  description,
  seconds: seconds + 0.05 + REVERB_S,
  play: (stage) => notes(enterCave(stage)),
});

export const ipogeoSounds: ThemeSounds = {
  tap: sound("Un'unghia sulla pietra.", 0.07, (c) => {
    hiss(c, 0, 0.04, 0.4, 1500, 3);
    tone(c, 190, 0, 0.07, 0.16, "triangle", 120);
  }),
  pageChange: sound("Aria fredda in una galleria.", 0.9, (c) => hiss(c, 0, 0.9, 0.34, 190, 0.9, 520, 0.3)),
  timerStarted: sound("Un fiammifero, poi due note d'arco basse.", 3, (c) => {
    hiss(c, 0, 0.3, 0.24, 2900, 1.1);
    bow(c, 110, 0.15, 2.2, 0.07);
    bow(c, 130.8, 0.8, 2.2, 0.055);
  }),
  timerPaused: sound("La brace si copre.", 1.6, (c) => {
    bow(c, 98, 0, 1.6, 0.07);
    hiss(c, 0.1, 0.7, 0.12, 420, 1, 160, 0.1);
  }),
  taskDone: sound("Ali di carta e una nota sola.", 2.16, (c) => {
    wings(c, 0, 0.15);
    wood(c, 293.7, 0.16, 0.22);
    tone(c, 146.8, 0.16, 2, 0.08);
  }),
  cycleDone: sound("Una campana lontana, tre rintocchi.", 5.9, (c) => {
    [0, 1.1, 2.3].forEach((t, k) =>
      [1, 2.76, 5.4, 8.1].forEach((r, i) => tone(c, 98 * r, t, 3.6 / (i + 1), (0.26 - k * 0.06) / (i + 1)))
    );
    wings(c, 0.5, 0.1);
    bow(c, 73.4, 0.4, 4, 0.05);
  }),
  notification: sound("Una goccia nel buio.", 1.04, (c) => {
    tone(c, 760, 0, 0.5, 0.18, "sine", 560);
    tone(c, 570, 0.24, 0.8, 0.1, "sine", 470);
  }),
  error: sound("Un colpo sordo nella terra.", 0.6, (c) => {
    tone(c, 74, 0, 0.6, 0.5, "sine", 38);
    hiss(c, 0, 0.16, 0.3, 150, 1);
  }),
};

/** Le note dell'arco lontano. */
const FAR_BOW = [55, 65.4, 73.4];

export const ipogeoAmbient: ThemeAmbient = {
  description: "Vento basso, gocce, un arco lontano.",
  start: (stage) => {
    const { ctx, out, at } = stage;
    // il vento resta fuori dal riverbero: qui la grotta è solo delle gocce e dell'arco
    const drops = ctx.createGain();
    drops.connect(out);
    drops.connect(openRoom(ctx, out));
    const cave: Cave = { ctx, at, into: drops, noise: buffersFor(ctx).noise };
    const wind = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const gusts = ctx.createOscillator();
    const depth = ctx.createGain();
    wind.buffer = cave.noise;
    wind.loop = true;
    filter.type = "lowpass";
    filter.frequency.value = 210;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.16, at + 2);
    // le raffiche: il filtro si apre e si chiude in circa 14 secondi
    gusts.frequency.value = 0.07;
    depth.gain.value = 90;
    gusts.connect(depth);
    depth.connect(filter.frequency);
    wind.connect(filter);
    filter.connect(g);
    g.connect(out);
    wind.start(at);
    gusts.start(at);

    let timer: ReturnType<typeof setTimeout>;
    let last = -1;
    const drip = () => {
      timer = setTimeout(drip, 1600 + Math.random() * 4200);
      // audio fermo (PC sospeso, scheda staccata): le gocce si ammasserebbero, e cadrebbero tutte insieme al ritorno
      if (ctx.currentTime === last) return;
      last = ctx.currentTime;
      const now = { ...cave, at: last };
      const freq = 500 + Math.random() * 500;
      tone(now, freq, 0, 0.16, 0.06, "sine", freq * 1.4);
      if (Math.random() < 0.25) bow(now, FAR_BOW[Math.floor(Math.random() * FAR_BOW.length)], 0.4, 5, 0.03);
    };
    timer = setTimeout(drip, 900);
    return () => {
      clearTimeout(timer);
      wind.stop();
      gusts.stop();
    };
  },
};
