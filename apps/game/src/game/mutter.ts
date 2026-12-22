import { fnv1a, RNG } from '@tres-vias/kernel';

/**
 * Voices by radio (owner, 22/12: "um murmúrio para vozes"): nobody says a word that can be made out.
 * A buzz of the throat goes through three resonances that move from vowel to vowel, as a mouth does,
 * and then through the narrow, dirty band of a police set, between the key pressed and let go.
 */
export interface Throat {
  /** Hz the voice sits at, how small the mouth is (1 is a grown man), and syllables a second. */
  pitch: number;
  mouth: number;
  pace: number;
  /** How much the pitch goes up and down as it talks. */
  lilt: number;
}

/** The set speaks at telephone quality: this is plenty, and cheap to work out in the middle of a drive. */
export const MUTTER_RATE = 16000;
/** Seconds of the channel opening before the voice, and closing after it. */
const OPENS = 0.13;
const CLOSES = 0.17;
/** The Central's two notes before it talks. */
const CHIME = 0.17;

/** Those heard the most have a voice of their own; everybody else's comes from the name. */
const KNOWN: [who: string, throat: Throat][] = [
  ['Central', { pitch: 212, mouth: 1.17, pace: 8.8, lilt: 0.1 }],
  ['Cap. Siqueira', { pitch: 92, mouth: 0.94, pace: 6.9, lilt: 0.1 }],
  ['Superint. Valadares', { pitch: 108, mouth: 0.9, pace: 6.1, lilt: 0.06 }],
];

/** The same person always has the same voice. */
export function throatOf(seed: string): Throat {
  const known = KNOWN.find(([who]) => seed.startsWith(who));
  if (known) return known[1];
  const rng = new RNG(parseInt(fnv1a(seed).slice(0, 8), 16) || 1);
  return { pitch: 100 + rng.nextFloat() * 62, mouth: 0.92 + rng.nextFloat() * 0.16, pace: 7 + rng.nextFloat() * 2, lilt: 0.07 + rng.nextFloat() * 0.1 };
}

/** The mouth's first two resonances in each vowel, Hz. */
const VOWELS: Record<string, [number, number]> = { a: [720, 1250], e: [470, 1900], i: [310, 2200], o: [480, 920], u: [340, 820] };

interface Syllable {
  at: number;
  length: number;
  first: number;
  second: number;
  pitch: number;
  loud: number;
  /** The hiss of an s or an f before it. */
  hiss: number;
}

/** The line's own vowels, as many as fit: the same words always sound the same. */
function syllables(text: string, throat: Throat, seconds: number, rng: RNG): Syllable[] {
  const vowels = [...text.normalize('NFD').toLowerCase()].filter((letter) => letter in VOWELS);
  const count = Math.max(2, Math.round(seconds * throat.pace));
  const out: Syllable[] = [];
  let at = 0;
  let left = 2 + Math.floor(rng.nextFloat() * 3);
  for (let n = 0; n < count; n += 1) {
    const [first, second] = VOWELS[vowels[Math.floor((n * vowels.length) / count)] ?? 'a']!;
    const length = 0.75 + rng.nextFloat() * 0.5;
    // Every few, a word ends: held a little, and a breath after it.
    left -= 1;
    const ends = left <= 0;
    if (ends) left = 2 + Math.floor(rng.nextFloat() * 3);
    // The voice falls to the end of the line, and stresses some on the way.
    const stress = rng.nextFloat() < 0.35 ? 1 : 0;
    const pitch = throat.pitch * (1.07 - 0.16 * (n / count) + throat.lilt * (stress + rng.nextFloat() - 0.7));
    out.push({ at, length, first: first * throat.mouth, second: second * throat.mouth, pitch, loud: 0.7 + 0.3 * stress, hiss: rng.nextFloat() < 0.3 ? 0.5 + rng.nextFloat() * 0.5 : 0 });
    at += length + (ends ? 0.45 : 0.06);
  }
  // Fitted to the time it has.
  for (const one of out) {
    one.at *= seconds / at;
    one.length *= seconds / at;
  }
  return out;
}

/** A two-pole resonance whose pitch can move. */
function resonance(width: number): (x: number, hertz: number) => number {
  const r = Math.exp((-Math.PI * width) / MUTTER_RATE);
  let y1 = 0;
  let y2 = 0;
  let turn = 0;
  let count = 0;
  return (x, hertz) => {
    // The mouth moves slowly: worked out again every 2 ms.
    if (count % 32 === 0) turn = 2 * r * Math.cos((2 * Math.PI * Math.min(hertz, MUTTER_RATE * 0.45)) / MUTTER_RATE);
    count += 1;
    const y = x * (1 - r) * 2 + turn * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

export interface Mutter {
  text: string;
  /** Who: the same seed as the portrait. */
  seed: string;
  /** Seconds the voice lasts: as long as the line takes to be typed. */
  seconds: number;
  /** 1 is a clean signal; towards 0 it sinks into static and breaks up. */
  clear: number;
}

export function mutter({ text, seed, seconds, clear }: Mutter): Float32Array<ArrayBuffer> {
  const rng = new RNG(parseInt(fnv1a(seed + text).slice(0, 8), 16) || 1);
  const throat = throatOf(seed);
  const chime = seed.startsWith('Central') ? CHIME : 0;
  const start = OPENS + chime;
  const talk = Math.max(0.5, seconds);
  const total = start + talk + CLOSES;
  const data = new Float32Array(Math.round(total * MUTTER_RATE));
  const said = syllables(text, throat, talk, rng);
  const [low, middle, high] = [resonance(90), resonance(120), resonance(200)];
  // Static needs speed, not quality.
  let seedling = rng.nextUint32() | 1;
  let k = 0;
  let phase = 0;
  let throatLow = 0;
  let [first, second, pitch, loud] = [500, 1300, throat.pitch, 0];
  let [bass, treble, treble2, sibilant] = [0, 0, 0, 0];
  let fade = 1;
  const glide = 1 - Math.exp(-1 / (0.02 * MUTTER_RATE));
  const lips = 1 - Math.exp(-1 / (0.009 * MUTTER_RATE));
  const highpass = 1 - Math.exp((-2 * Math.PI * 380) / MUTTER_RATE);
  const lowpass = 1 - Math.exp((-2 * Math.PI * 2300) / MUTTER_RATE);
  for (let i = 0; i < data.length; i += 1) {
    const t = i / MUTTER_RATE;
    seedling = (Math.imul(seedling, 1664525) + 1013904223) | 0;
    const noise = seedling / 0x8000_0000;
    const now = t - start;
    let voice = 0;
    if (now >= 0 && now < talk) {
      while (k < said.length - 1 && now >= said[k + 1]!.at) k += 1;
      const one = said[k]!;
      const part = (now - one.at) / one.length;
      first += (one.first - first) * glide;
      second += (one.second - second) * glide;
      pitch += (one.pitch - pitch) * glide * 0.6;
      const open = part < 1 ? one.loud * Math.min(1, part / 0.18, (1 - part) / 0.3) : 0;
      loud += (open - loud) * lips;
      phase += (pitch * (1 + 0.012 * Math.sin(t * 33) + 0.01 * noise)) / MUTTER_RATE;
      if (phase >= 1) phase -= 1;
      throatLow += (phase * 2 - 1 - throatLow) * 0.35;
      const buzz = throatLow + noise * 0.08;
      voice = (low(buzz, first) + middle(buzz, second) * 0.75 + high(buzz, 2600 * throat.mouth) * 0.3) * loud;
      // The hiss is what noise has and its own average has not.
      sibilant += (noise - sibilant) * 0.6;
      if (one.hiss && part < 0.3) voice += (noise - sibilant) * one.hiss * 0.3 * Math.sin((Math.PI * part) / 0.3);
    }
    // A weak signal comes and goes.
    if (i % 1600 === 0) fade = rng.nextFloat() < (1 - clear) * 0.7 ? 0.25 : 1;
    // The set's band, and its small speaker pushed too hard.
    bass += (voice - bass) * highpass;
    treble += (voice - bass - treble) * lowpass;
    treble2 += (treble - treble2) * lowpass;
    const pushed = treble2 * 3.2;
    const speech = (pushed / (1 + Math.abs(pushed) * 0.8)) * fade;
    const hiss = noise * (0.085 + 0.16 * (1 - clear));
    let set = 0;
    if (t < 0.05) set = noise * 0.34;
    else if (t > total - CLOSES + 0.03) set = noise * 0.4 * Math.min(1, (total - t) / 0.02);
    // The key pressed, and let go.
    const press = t < 0.03 ? t : t > total - 0.03 ? t - total + 0.03 : -1;
    const click = press < 0 ? 0 : Math.exp(-press * 500) * Math.sin(2 * Math.PI * (t < 1 ? 1300 : 900) * press) * 0.6;
    const note = chime && t > OPENS - 0.04 && t < start - 0.05 ? Math.sin(2 * Math.PI * (t < OPENS + 0.03 ? 1050 : 1400) * t) * 0.22 : 0;
    data[i] = (speech * 0.75 + hiss + set + click + note) * Math.min(1, t / 0.002, (total - t) / 0.002);
  }
  return data;
}
