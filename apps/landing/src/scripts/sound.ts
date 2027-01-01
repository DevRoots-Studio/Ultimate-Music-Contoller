import type { EffectId } from "../data/effects";
import type { TrackId } from "../data/tracks";

/**
 * Three short loops made from oscillators, so that the page has music without using anyone's song.
 * Everything starts on a click only.
 */

interface Note {
  at: number;
  length: number;
  midi: number;
  volume: number;
  type: OscillatorType;
  pan?: number;
  attack?: number;
  /** Upper limit of the tone in Hz. */
  soft?: number;
}

interface Loop {
  seconds: number;
  notes: Note[];
  drums: { at: number; kind: "kick" | "snare" | "hat"; volume: number }[];
}

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function boats(): Loop {
  const beat = 60 / 78;
  const chords = [
    [53, 57, 60, 64],
    [52, 55, 59, 62],
    [50, 53, 57, 60],
    [48, 52, 55, 59],
  ];
  const tune = [76, 0, 72, 74, 0, 71, 67, 0, 69, 0, 72, 69, 67, 0, 64, 0];
  const notes: Note[] = [];
  const drums: Loop["drums"] = [];
  chords.forEach((chord, bar) => {
    const start = bar * 4 * beat;
    for (const [hit, offset] of [0, 2.5].entries()) {
      chord.forEach((midi, index) => {
        const pan = index % 2 ? 0.6 : -0.6;
        const at = start + offset * beat + index * 0.018;
        notes.push({
          at,
          length: beat * (hit ? 1.4 : 2.3),
          midi: midi + 12,
          volume: 0.075,
          type: "triangle",
          pan,
        });
      });
    }
    notes.push({ at: start, length: beat * 1.8, midi: chord[0]! - 12, volume: 0.24, type: "sine" });
    notes.push({
      at: start + 2.5 * beat,
      length: beat,
      midi: chord[0]! - 12,
      volume: 0.2,
      type: "sine",
    });
    for (let step = 0; step < 4; step += 1) {
      const midi = tune[bar * 4 + step]!;
      if (midi)
        notes.push({
          at: start + step * beat + beat / 2,
          length: beat * 0.9,
          midi,
          volume: 0.09,
          type: "sine",
        });
      drums.push({ at: start + (step + 0.56) * beat, kind: "hat", volume: 0.05 });
      drums.push({ at: start + step * beat, kind: "hat", volume: 0.08 });
    }
    drums.push(
      { at: start, kind: "kick", volume: 0.5 },
      { at: start + 2.56 * beat, kind: "kick", volume: 0.4 },
    );
    drums.push(
      { at: start + beat, kind: "snare", volume: 0.2 },
      { at: start + 3 * beat, kind: "snare", volume: 0.22 },
    );
  });
  return { seconds: 16 * beat, notes, drums };
}

function grid(): Loop {
  const beat = 60 / 122;
  const chords = [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ];
  const notes: Note[] = [];
  const drums: Loop["drums"] = [];
  chords.forEach((chord, bar) => {
    const start = bar * 4 * beat;
    for (let step = 0; step < 16; step += 1) {
      const at = start + (step * beat) / 4;
      const midi = chord[step % 3]! + (step % 4 === 3 ? 24 : 12);
      notes.push({
        at,
        length: beat / 4,
        midi,
        volume: 0.045,
        type: "square",
        pan: step % 2 ? 0.7 : -0.7,
        soft: 2_600,
      });
      if (step % 2 === 0) {
        notes.push({
          at,
          length: beat / 2.4,
          midi: chord[0]! - 24,
          volume: 0.17,
          type: "sawtooth",
          soft: 480,
        });
        drums.push({ at: at + beat / 4, kind: "hat", volume: 0.07 });
      }
    }
    for (let step = 0; step < 4; step += 1) {
      drums.push({ at: start + step * beat, kind: "kick", volume: 0.6 });
      if (step % 2) drums.push({ at: start + step * beat, kind: "snare", volume: 0.18 });
    }
    notes.push({
      at: start,
      length: beat * 1.5,
      midi: chord[2]! + 12,
      volume: 0.07,
      type: "triangle",
    });
    notes.push({
      at: start + beat * 1.5,
      length: beat * 2.4,
      midi: chord[1]! + 12,
      volume: 0.07,
      type: "triangle",
    });
  });
  return { seconds: 16 * beat, notes, drums };
}

function lantern(): Loop {
  const beat = 60 / 64;
  const chords = [
    [50, 57, 62, 66],
    [47, 54, 59, 62],
    [43, 50, 59, 62],
    [45, 52, 57, 61],
  ];
  const bells = [78, 0, 81, 0, 74, 0, 0, 78, 0, 83, 0, 74, 81, 0, 76, 0];
  const notes: Note[] = [];
  chords.forEach((chord, bar) => {
    const start = bar * 4 * beat;
    chord.forEach((midi, index) => {
      const shared = { at: start, length: beat * 4.2, volume: 0.05, attack: 0.9, soft: 900 };
      notes.push({ ...shared, midi, type: "sawtooth", pan: index % 2 ? 0.5 : -0.5 });
      notes.push({ ...shared, midi: midi + 0.08, type: "sawtooth", pan: index % 2 ? -0.5 : 0.5 });
    });
    for (let step = 0; step < 4; step += 1) {
      const midi = bells[bar * 4 + step]!;
      if (midi)
        notes.push({ at: start + step * beat, length: beat * 2, midi, volume: 0.07, type: "sine" });
    }
  });
  return { seconds: 16 * beat, notes, drums: [] };
}

const LOOPS: Record<TrackId, () => Loop> = { boats, grid, lantern };
const rendered = new Map<TrackId, Promise<AudioBuffer>>();
const RATE = 44_100;

async function render(id: TrackId): Promise<AudioBuffer> {
  const loop = LOOPS[id]();
  const context = new OfflineAudioContext(2, Math.round(loop.seconds * RATE), RATE);
  for (const note of loop.notes) addNote(context, note, loop.seconds);
  const noise = context.createBuffer(1, RATE / 4, RATE);
  const samples = noise.getChannelData(0);
  for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
  for (const { at, kind, volume } of loop.drums) {
    if (kind === "kick") addKick(context, at, volume);
    else addNoise(context, noise, at, kind === "hat" ? [7_000, 0.045] : [1_600, 0.16], volume);
  }
  return context.startRendering();
}

function addNote(context: OfflineAudioContext, note: Note, end: number) {
  const { at, length, midi, volume, type, pan = 0, attack = 0.008, soft = 8_000 } = note;
  const tone = new OscillatorNode(context, { type, frequency: hertz(midi) });
  const filter = new BiquadFilterNode(context, { type: "lowpass", frequency: soft });
  const gain = new GainNode(context, { gain: 0 });
  const stop = Math.min(at + length, end);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, Math.min(at + attack, stop));
  gain.gain.linearRampToValueAtTime(0, stop);
  tone
    .connect(filter)
    .connect(gain)
    .connect(new StereoPannerNode(context, { pan }))
    .connect(context.destination);
  tone.start(at);
  tone.stop(stop);
}

function addKick(context: OfflineAudioContext, at: number, volume: number) {
  const tone = new OscillatorNode(context, { type: "sine", frequency: 120 });
  const gain = new GainNode(context, { gain: volume });
  tone.frequency.setValueAtTime(120, at);
  tone.frequency.exponentialRampToValueAtTime(42, at + 0.12);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.26);
  tone.connect(gain).connect(context.destination);
  tone.start(at);
  tone.stop(at + 0.28);
}

function addNoise(
  context: OfflineAudioContext,
  buffer: AudioBuffer,
  at: number,
  [frequency, length]: [number, number],
  volume: number,
) {
  const source = new AudioBufferSourceNode(context, { buffer });
  const filter = new BiquadFilterNode(context, { type: "highpass", frequency });
  const gain = new GainNode(context, { gain: volume });
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(at, 0, length);
}

let context: AudioContext | null = null;
let master: GainNode;
let analyser: AnalyserNode;
let bins: Uint8Array<ArrayBuffer>;
let rest = 0;
let playing: { source: AudioBufferSourceNode; gain: GainNode; owner: string } | null = null;
let turn = 0;

/** Something else on the page started to play, or nothing plays any more. */
export const events = new EventTarget();

function prepare() {
  if (context) return context;
  context = new AudioContext();
  master = new GainNode(context, { gain: 0.8 });
  analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0.7 });
  bins = new Uint8Array(analyser.frequencyBinCount);
  master.connect(analyser).connect(context.destination);
  return context;
}

export async function play(
  id: TrackId,
  // The volume is in percent, like in the bots.
  { owner, effect = "off", volume = 100 }: { owner: string; effect?: EffectId; volume?: number },
) {
  const audio = prepare();
  const mine = (turn += 1);
  clearTimeout(rest);
  await audio.resume();
  if (!rendered.has(id)) rendered.set(id, render(id));
  const buffer = await rendered.get(id)!;
  if (mine !== turn) return;
  fadeOut();
  const rate = effect === "nightcore" ? 1.25 : effect === "vaporwave" ? 0.8 : 1;
  const source = new AudioBufferSourceNode(audio, { buffer, loop: true, playbackRate: rate });
  const gain = new GainNode(audio, { gain: 0 });
  gain.gain.linearRampToValueAtTime(volume / 100, audio.currentTime + 0.12);
  applyEffect(audio, source, effect).connect(gain).connect(master);
  source.start();
  playing = { source, gain, owner };
  events.dispatchEvent(new CustomEvent("change", { detail: owner }));
}

/** The same values that the bots give to FFmpeg. */
function applyEffect(audio: AudioContext, input: AudioNode, effect: EffectId): AudioNode {
  if (effect === "bass") {
    return input.connect(
      new BiquadFilterNode(audio, { type: "lowshelf", frequency: 110, gain: 10 }),
    );
  }
  if (effect === "treble") {
    return input.connect(
      new BiquadFilterNode(audio, { type: "highshelf", frequency: 3_000, gain: 6 }),
    );
  }
  if (effect === "surround") {
    const panner = new StereoPannerNode(audio, { pan: 0 });
    const wave = new OscillatorNode(audio, { frequency: 0.09 });
    wave.connect(panner.pan);
    wave.start();
    input.addEventListener("ended", () => wave.stop());
    return input.connect(panner);
  }
  if (effect === "karaoke") {
    // What both sides share is the middle. Only a twentieth of it stays.
    const split = new ChannelSplitterNode(audio, { numberOfOutputs: 2 });
    const merge = new ChannelMergerNode(audio, { numberOfInputs: 2 });
    input.connect(split);
    for (const [from, to, amount] of [
      [0, 0, 0.525],
      [1, 0, -0.475],
      [1, 1, 0.525],
      [0, 1, -0.475],
    ] as const) {
      const part = new GainNode(audio, { gain: amount });
      split.connect(part, from);
      part.connect(merge, 0, to);
    }
    return merge;
  }
  return input;
}

function fadeOut() {
  if (!playing || !context) return;
  const { source, gain } = playing;
  gain.gain.cancelScheduledValues(context.currentTime);
  gain.gain.setTargetAtTime(0, context.currentTime, 0.04);
  source.stop(context.currentTime + 0.3);
  playing = null;
}

/** Makes what plays louder or quieter, in percent. */
export function setVolume(volume: number) {
  if (!playing || !context) return;
  playing.gain.gain.setTargetAtTime(volume / 100, context.currentTime, 0.04);
}

export function stop() {
  turn += 1;
  fadeOut();
  // A silent sound engine keeps working until someone sends it to sleep.
  clearTimeout(rest);
  rest = window.setTimeout(() => void context?.suspend(), 800);
  events.dispatchEvent(new CustomEvent("change", { detail: null }));
}

/** How loud the parts between these limits are now, each from 0 to 1. The limits are in Hz. */
function measure(limits: number[]): number[] {
  const parts = new Array<number>(limits.length - 1).fill(0);
  if (!playing || !context) return parts;
  analyser.getByteFrequencyData(bins);
  const width = context.sampleRate / analyser.fftSize;
  for (let index = 0; index < parts.length; index += 1) {
    const from = Math.floor(limits[index]! / width);
    const to = Math.max(from + 1, Math.floor(limits[index + 1]! / width));
    let sum = 0;
    for (let bin = from; bin < to; bin += 1) sum += bins[bin]!;
    parts[index] = sum / (to - from) / 255;
  }
  return parts;
}

const RINGS = [40, 150, 340, 800, 2_200, 8_000];
/** Five parts from low to high, for the rings of an island. */
export const levels = () => measure(RINGS).map((level) => Math.min(1, level ** 1.6 * 1.5));

let limits: number[] = [];
/** The whole sound from low to high in as many bars as wanted. */
export function spectrum(bars: number) {
  if (limits.length !== bars + 1) {
    limits = Array.from({ length: bars + 1 }, (_, index) => 45 * 240 ** (index / bars));
  }
  return measure(limits);
}
