import { mutter, MUTTER_RATE, type Mutter } from './mutter';
import type { VehicleKind } from './car';
import type { Vehicle } from './vehicle';

/**
 * Every sound of the road, made here from noise and pulses: no recordings, nothing to
 * download. Loops are rendered once into buffers; each frame `update` sets how fast and
 * how loud they play. The browser only lets sound start after a key or a click (`unlock`).
 */

/** What the game tells the sound each frame. */
export interface Heard {
  /** Where the listener is (the patrol, or the officer on foot) and which way the screen's right points. */
  x: number;
  z: number;
  rightX: number;
  rightZ: number;
  player: Vehicle;
  /** The officer is in the patrol: its sounds are close, the rain drums on the roof. */
  aboard: boolean;
  others: readonly Vehicle[];
  /** Fuel fires on the ground (a knocked-over pump). Burning vehicles are found among the vehicles. */
  fires?: readonly { x: number; z: number }[];
  /** The patrol's siren sounds. */
  siren: boolean;
  /** ...in its fast tone (a pursuit): the yelp, instead of the slow wail. */
  sirenFast?: boolean;
  /** The ambulance, while it runs with its siren. */
  ambulance: Vehicle | null;
  /** The police helicopter, while it is about. */
  helicopter?: { x: number; z: number } | null;
  /** 0 dry .. 1 pouring. */
  wet: number;
}

interface EngineSound {
  /** Cylinders firing over two turns of the crank. */
  cylinders: number;
  /** How unevenly they fire, 0..1: the lumpy beat of a boxer or a single. */
  uneven: number;
  /** The exhaust's note, Hz at BASE_RPM, and how fast it dies away. */
  tone: number;
  decay: number;
  /** Mechanical clatter mixed in (diesel knock, air-cooled fan). */
  clatter: number;
  /** Turns slower than the physics' revs say (its idle is 900 for everyone). */
  gearing: number;
  loud: number;
  /**
   * A motorcycle's, which revs three times as high as a car (owner, 21/12: he did not like the
   * 125's sound, "fino demais"; sped up like the cars', its note went up into a whine). Here the revs only
   * change how often it fires: the pipe's own notes stay where they are. Each is [Hz, Q, dB].
   */
  pipe?: [number, number, number][];
  /** What it idles at, rpm; it still reaches the red line at the red line. */
  idle?: number;
}

const ENGINES: Record<VehicleKind, EngineSound> = {
  patrol: { cylinders: 6, uneven: 0.12, tone: 95, decay: 26, clatter: 0.1, gearing: 0.85, loud: 1 },
  suv: { cylinders: 6, uneven: 0.12, tone: 90, decay: 26, clatter: 0.1, gearing: 0.85, loud: 1 },
  // The pickup's diesel: a deep knock.
  dually: { cylinders: 4, uneven: 0.1, tone: 72, decay: 20, clatter: 0.42, gearing: 0.8, loud: 1.15 },
  hatch: { cylinders: 4, uneven: 0.08, tone: 130, decay: 38, clatter: 0.12, gearing: 1, loud: 0.8 },
  sedan: { cylinders: 4, uneven: 0.05, tone: 110, decay: 34, clatter: 0.08, gearing: 0.95, loud: 0.75 },
  // Air-cooled boxer: uneven beat and a fan.
  van: { cylinders: 4, uneven: 0.35, tone: 150, decay: 30, clatter: 0.4, gearing: 1, loud: 0.95 },
  // The officers' old cars: the same air-cooled boxer, smaller and rattlier.
  beetle: { cylinders: 4, uneven: 0.38, tone: 160, decay: 32, clatter: 0.45, gearing: 1.05, loud: 0.9 },
  wagon: { cylinders: 4, uneven: 0.36, tone: 155, decay: 31, clatter: 0.42, gearing: 1.02, loud: 0.9 },
  // A small water-cooled four up front.
  notch: { cylinders: 4, uneven: 0.07, tone: 125, decay: 36, clatter: 0.1, gearing: 1, loud: 0.8 },
  // Diesels: slow, deep and knocking.
  truck: { cylinders: 6, uneven: 0.1, tone: 62, decay: 18, clatter: 0.5, gearing: 0.75, loud: 1.4 },
  bus: { cylinders: 6, uneven: 0.08, tone: 56, decay: 16, clatter: 0.38, gearing: 0.75, loud: 1.3 },
  // Four in line, high and smooth.
  policeMoto: {
    cylinders: 4, uneven: 0.07, tone: 170, decay: 0, clatter: 0.12, gearing: 1, loud: 0.6, idle: 1050,
    pipe: [[72, 0.9, 13], [170, 1.1, 10], [480, 1.2, 6], [2600, 0.7, -8]],
  },
  // One small cylinder: a dry pop each time, never two alike.
  moto: {
    cylinders: 1, uneven: 0.55, tone: 120, decay: 0, clatter: 0.4, gearing: 1, loud: 0.5, idle: 1500,
    pipe: [[78, 0.9, 13], [190, 1.2, 10], [560, 1.4, 5], [2400, 0.7, -9]],
  },
};

const BASE_RPM = 1800;
/** Engine cycles in a loop: enough that its unevenness does not read as a rhythm. */
const CYCLES = 24;
const VOICES = 6;
const SPEED_OF_SOUND = 340;

type Fill = (data: Float32Array<ArrayBuffer>, rate: number) => void;

function scaleToRms(data: Float32Array, rms: number): void {
  let sum = 0;
  for (const s of data) sum += s * s;
  const gain = rms / Math.max(1e-6, Math.sqrt(sum / data.length));
  // Soft peaks: a pulse may stand out, not clip.
  for (let i = 0; i < data.length; i += 1) data[i] = Math.tanh((data[i] ?? 0) * gain);
}

/** Bare puffs of gas for a motorcycle's pipe to shape: one short push per firing, a little pull after it, some hiss. */
function popLoop(sound: EngineSound): { seconds: number; fill: Fill } {
  const cycles = 48;
  return {
    seconds: (120 / BASE_RPM) * cycles,
    fill(data, rate) {
      const total = cycles * sound.cylinders;
      const width = 1 / (sound.tone * 2 * Math.PI);
      const length = Math.floor(width * 9 * rate);
      for (let shot = 0; shot < total; shot += 1) {
        const cylinder = shot % sound.cylinders;
        const at = ((shot + (Math.random() - 0.5) * 0.09 * sound.uneven) / total) * data.length;
        const force = 1 + (sound.cylinders > 1 ? Math.sin(cylinder * 1.7 + 0.6) * sound.uneven : 0) + (Math.random() - 0.5) * sound.uneven * 0.8;
        let hiss = 0;
        for (let i = 0; i < length; i += 1) {
          const t = i / rate / width;
          hiss += (Math.random() * 2 - 1 - hiss) * 0.6;
          const push = t * Math.exp(1 - t) - 0.35 * Math.max(0, t - 1.5) * Math.exp(2.5 - t);
          const index = (((Math.floor(at) + i) % data.length) + data.length) % data.length;
          data[index] = (data[index] ?? 0) + force * (push + hiss * sound.clatter * Math.exp(-t * 0.6));
        }
      }
      scaleToRms(data, 0.25);
    },
  };
}

/** The exhaust: one damped thump per firing, wrapped round so the loop has no seam. */
function engineLoop(sound: EngineSound): { seconds: number; fill: Fill } {
  if (sound.pipe) return popLoop(sound);
  const cycle = 120 / BASE_RPM;
  return {
    seconds: cycle * CYCLES,
    fill(data, rate) {
      const total = CYCLES * sound.cylinders;
      const length = Math.floor((8 / sound.decay) * rate);
      for (let shot = 0; shot < total; shot += 1) {
        const cylinder = shot % sound.cylinders;
        // The same cylinder is always a little early or late; each shot varies a little too.
        const lean = Math.sin(cylinder * 2.4 + 1) * sound.uneven;
        const at = ((shot + lean * 0.35 + (Math.random() - 0.5) * 0.03) / total) * data.length;
        const force = 1 + Math.sin(cylinder * 1.7) * sound.uneven * 0.6 + (Math.random() - 0.5) * 0.15;
        let hiss = 0;
        for (let i = 0; i < length; i += 1) {
          const t = i / rate;
          const fade = Math.exp(-t * sound.decay * 2.2);
          const phase = 2 * Math.PI * sound.tone * t;
          const thump = Math.sin(phase) + 0.5 * Math.sin(phase * 2.03) + 0.28 * Math.sin(phase * 3.9);
          hiss += (Math.random() * 2 - 1 - hiss) * 0.5;
          const knock = hiss * Math.exp(-t * 160) * 2.2 * sound.clatter;
          const index = (((Math.floor(at) + i) % data.length) + data.length) % data.length;
          data[index] = (data[index] ?? 0) + force * (thump * fade + knock);
        }
      }
      scaleToRms(data, 0.25);
    },
  };
}

function noise(data: Float32Array): void {
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
}

/** A tone whose pitch follows `hertz(0..1)` round the loop, closing on a whole number of turns. */
function sweep(hertz: (t: number) => number): Fill {
  return (data, rate) => {
    let turns = 0;
    for (let i = 0; i < data.length; i += 1) turns += hertz(i / data.length) / rate;
    const fit = Math.round(turns) / turns;
    let phase = 0;
    for (let i = 0; i < data.length; i += 1) {
      phase += (hertz(i / data.length) / rate) * fit;
      // A horn driver, not a pure tone.
      data[i] = Math.tanh(2.2 * Math.sin(2 * Math.PI * phase)) * 0.5 + 0.12 * Math.sin(6 * Math.PI * phase);
    }
  };
}

/**
 * A crash: "powww", not "tein" (owner, 20/12). A deep body blow whose pitch falls, a
 * dull crunch of low noise, and only a little low, quickly damped metal on top: the
 * high ringing partials were what made it sound like a pan dropped on the floor.
 */
const metal: Fill = (data, rate) => {
  const partials = Array.from({ length: 6 }, () => ({ f: 90 + Math.random() * 420, a: Math.random(), d: 14 + Math.random() * 18, p: Math.random() * 6 }));
  let low = 0;
  let lower = 0;
  let phase = 0;
  for (let i = 0; i < data.length; i += 1) {
    const t = i / rate;
    // Noise through two one-pole low-passes: crunch, without the hiss.
    low += (Math.random() * 2 - 1 - low) * 0.18;
    lower += (low - lower) * 0.18;
    // The blow: about 95 Hz falling to 38 Hz, swelling in over 6 ms.
    phase += (38 + 57 * Math.exp(-t * 9)) / rate;
    const attack = Math.min(1, t / 0.006);
    let s = Math.sin(2 * Math.PI * phase) * 2.4 * attack * Math.exp(-t * 4.5);
    s += lower * 6 * Math.exp(-t * 9);
    for (const { f, a, d, p } of partials) s += 0.18 * a * Math.sin(2 * Math.PI * f * t + p) * Math.exp(-t * d);
    data[i] = Math.tanh(s) * Math.min(1, (data.length - i) / 600);
  }
};

/** A fire's roar: noise that swells and ebbs slowly, as flames breathe. */
const roar: Fill = (data, rate) => {
  let low = 0;
  for (let i = 0; i < data.length; i += 1) {
    const t = i / data.length;
    low += (Math.random() * 2 - 1 - low) * 0.08;
    // Whole cycles over the loop, so it closes without a seam.
    const breath = 0.65 + 0.2 * Math.sin(2 * Math.PI * 3 * t) + 0.15 * Math.sin(2 * Math.PI * 7 * t + 1);
    data[i] = low * 3 * breath;
  }
};

/** Crackle: short snaps at random, some in quick bursts, on a faint hiss. */
const crackle: Fill = (data, rate) => {
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * 0.03;
  for (let pop = 0; pop < 90; pop += 1) {
    const start = Math.floor(Math.random() * (data.length - rate * 0.02));
    const a = 0.2 + Math.random() ** 2 * 0.8;
    const decay = 300 + Math.random() * 900;
    for (let i = start; i < data.length; i += 1) {
      const t = (i - start) / rate;
      const e = Math.exp(-t * decay);
      if (e < 0.003) break;
      data[i] = (data[i] ?? 0) + a * e * (Math.random() * 2 - 1);
    }
  }
};

/** Glass: many small high rings, thick at first and thinning out. */
const glass: Fill = (data, rate) => {
  for (let bit = 0; bit < 60; bit += 1) {
    const start = Math.floor(Math.random() ** 2.5 * 0.55 * data.length);
    const f = 2500 + Math.random() * 5500;
    const decay = 40 + Math.random() * 90;
    const a = 0.05 + Math.random() * 0.22;
    for (let i = start; i < data.length; i += 1) {
      const t = (i - start) / rate;
      const s = Math.exp(-t * decay);
      if (s < 0.002) break;
      data[i] = (data[i] ?? 0) + a * s * Math.sin(2 * Math.PI * f * t);
    }
  }
};

/** A gunshot: a sharp crack of noise over a short low thump. */
const gunshot: Fill = (data, rate) => {
  let low = 0;
  for (let i = 0; i < data.length; i += 1) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.25;
    data[i] = noise * Math.exp(-t * 60) * 0.8 + low * Math.exp(-t * 9) * 1.4 + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 25) * 0.6;
  }
};

/** A helicopter: the blades slap the air 11 times a second, over the turbine's hiss. */
const rotor: Fill = (data, rate) => {
  let low = 0;
  for (let i = 0; i < data.length; i += 1) {
    const t = ((i / rate) * 11) % 1;
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.12;
    data[i] = low * (0.5 + 3.2 * Math.exp(-t * 7)) + Math.sin(t * 2 * Math.PI) * Math.exp(-t * 5) * 0.55;
  }
};

/** The relay behind the dash. */
const tick: Fill = (data, rate) => {
  for (let i = 0; i < data.length; i += 1) {
    const t = i / rate;
    data[i] = Math.sin(2 * Math.PI * 2100 * t) * Math.exp(-t * 420) * 0.7 + (Math.random() * 2 - 1) * Math.exp(-t * 900) * 0.5;
  }
};

/** One vehicle's engine, playing. */
interface Voice {
  vehicle: Vehicle | null;
  source: AudioBufferSourceNode | null;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

/** A loop whose loudness is all that changes (and where it comes from). */
interface Bed {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

/** How loud the radio is, and how much softer each line gets when they come one after another. */
const RADIO = 0.4;
const RADIO_TIRES = 0.82;
const RADIO_LEAST = 0.5;
/** Seconds of silence after which the radio is news again. */
const RADIO_RESTS = 9;

export class RoadAudio {
  private readonly buffers = new Map<string, AudioBuffer>();
  /** What the volume keys turn: the road's sounds and the music. */
  readonly master: GainNode;
  /** Everything outside the menus: quiet while the papers are open. */
  private readonly world: GainNode;
  /** The radio's own way out: it can go on at the old PC, with the road quiet. */
  private readonly air: GainNode;
  private onAir: { source: AudioBufferSourceNode; gain: GainNode; ends: number } | null = null;
  private airLoud = 1;
  private readonly own: Voice;
  private readonly voices: Voice[];
  private readonly beds: Record<'roll' | 'gravel' | 'spray' | 'wind' | 'rain' | 'roof' | 'squeal' | 'scrub' | 'wail' | 'yelp' | 'hilo' | 'roar' | 'crackle' | 'rotor', Bed>;
  private frame = 0;
  private lastCrash = -1;
  private lastGlass = -1;

  constructor(readonly context: BaseAudioContext) {
    this.master = context.createGain();
    // Many things at once must not clip.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    // What still gets past the limiter bends instead of cracking.
    const bend = context.createWaveShaper();
    bend.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i / 512 - 1) * 2;
      return Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((Math.abs(x) - 0.6) / 0.38));
    });
    const half = context.createGain();
    half.gain.value = 0.5; // the curve covers -2..2
    this.master.connect(limiter).connect(half).connect(bend).connect(context.destination);
    this.world = context.createGain();
    this.world.connect(this.master);
    this.air = context.createGain();
    this.air.connect(this.master);
    // The first voices take the browser ten times as long to work out: got over with now, not in the middle of a drive.
    for (const text of ['um', 'dois', 'três']) mutter({ text, seed: text, seconds: 0.8, clear: 1 });

    this.own = this.voice();
    this.voices = Array.from({ length: VOICES }, () => this.voice());
    const hiss = this.buffer('noise', 3, noise);
    this.beds = {
      roll: this.bed(hiss, 'lowpass', 260, 0.6),
      gravel: this.bed(hiss, 'bandpass', 700, 0.7),
      spray: this.bed(hiss, 'highpass', 2600, 0.5),
      wind: this.bed(hiss, 'bandpass', 480, 0.5),
      rain: this.bed(hiss, 'highpass', 3200, 0.4),
      roof: this.bed(hiss, 'bandpass', 950, 0.6),
      // Rubber sings on a narrow band; on dirt it only scrubs.
      squeal: this.bed(this.buffer('squeal', 1.7, sweep((t) => 870 + 60 * Math.sin(t * 2 * Math.PI * 9) + 35 * Math.sin(t * 2 * Math.PI * 23))), 'bandpass', 950, 1.2),
      scrub: this.bed(hiss, 'bandpass', 380, 0.8),
      wail: this.bed(this.buffer('wail', 3.6, sweep((t) => 620 + 720 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI)))), 'bandpass', 1100, 0.6),
      yelp: this.bed(this.buffer('yelp', 0.32, sweep((t) => 620 + 720 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI)))), 'bandpass', 1100, 0.6),
      hilo: this.bed(this.buffer('hilo', 1.3, sweep((t) => (t < 0.5 ? 455 : 610))), 'bandpass', 900, 0.5),
      // Fire: a low, breathing roar and the snap of what burns in it.
      roar: this.bed(this.buffer('roar', 4, roar), 'lowpass', 420, 0.5),
      crackle: this.bed(this.buffer('crackle', 3, crackle), 'highpass', 900, 0.5),
      rotor: this.bed(this.buffer('rotor', 1, rotor), 'lowpass', 900, 0.4),
    };
  }

  private buffer(name: string, seconds: number, fill: Fill): AudioBuffer {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      const rate = this.context.sampleRate;
      buffer = this.context.createBuffer(1, Math.ceil(seconds * rate), rate);
      const data = buffer.getChannelData(0);
      fill(data, rate);
      this.buffers.set(name, buffer);
    }
    return buffer;
  }

  private voice(): Voice {
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = this.context.createGain();
    gain.gain.value = 0;
    const pan = this.context.createStereoPanner();
    filter.connect(gain).connect(pan).connect(this.world);
    return { vehicle: null, source: null, filter, gain, pan };
  }

  private bed(buffer: AudioBuffer, type: BiquadFilterType, hertz: number, q: number): Bed {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hertz;
    filter.Q.value = q;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    const pan = this.context.createStereoPanner();
    source.connect(filter).connect(gain).connect(pan).connect(this.world);
    // Not all from the same spot of the same noise.
    source.start(0, Math.random() * buffer.duration);
    return { source, gain, pan };
  }

  private to(param: AudioParam, value: number, time = 0.06): void {
    param.setTargetAtTime(value, this.context.currentTime, time);
  }

  /** `volume` 0..1, felt evenly: the ear hears in steps of proportion. */
  setVolume(volume: number): void {
    this.to(this.master.gain, 3 * volume * volume, 0.03);
  }

  /** The papers are open: the road goes on, far away. The radio too, unless somebody still talks. */
  setQuiet(quiet: boolean, talking = false): void {
    this.to(this.world.gain, quiet ? 0.15 : 1, 0.15);
    this.to(this.air.gain, quiet && !talking ? 0.15 : 1, 0.15);
  }

  /** Puts a vehicle's engine on a voice (or silences it). */
  private assign(voice: Voice, vehicle: Vehicle | null): void {
    if (voice.vehicle === vehicle) return;
    voice.vehicle = vehicle;
    const now = this.context.currentTime;
    voice.source?.stop(now);
    voice.source = null;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(0, now);
    if (!vehicle) return;
    const kind = vehicle.model.kind;
    const { pipe } = ENGINES[kind];
    const { seconds, fill } = engineLoop(ENGINES[kind]);
    const source = this.context.createBufferSource();
    source.buffer = this.buffer(`engine-${kind}`, seconds, fill);
    source.loop = true;
    let out: AudioNode = source;
    for (const [hertz, q, db] of pipe ?? []) {
      const note = this.context.createBiquadFilter();
      note.type = 'peaking';
      note.frequency.value = hertz;
      note.Q.value = q;
      note.gain.value = db;
      out = out.connect(note);
    }
    out.connect(voice.filter);
    source.start(now, Math.random() * seconds);
    voice.source = source;
  }

  private engine(voice: Voice, heard: Heard, close: boolean): void {
    const v = voice.vehicle;
    if (!v || !voice.source) return;
    const sound = ENGINES[v.model.kind];
    const place = this.place(heard, v.x, v.z);
    // Pitch rises coming, falls going.
    const doppler = close ? 1 : SPEED_OF_SOUND / (SPEED_OF_SOUND + ((v.vx - heard.player.vx) * place.dx + (v.vz - heard.player.vz) * place.dz) / Math.max(4, place.distance));
    const { redline } = v.spec;
    const rpm = sound.idle ? sound.idle + ((v.rpm - 900) * (redline - sound.idle)) / (redline - 900) : v.rpm * sound.gearing;
    this.to(voice.source.playbackRate, (rpm / BASE_RPM) * doppler, 0.09);
    const revs = Math.min(1, v.rpm / v.spec.redline);
    const load = v.throttle;
    // Off the throttle the exhaust closes up; on it, it opens and barks.
    this.to(voice.filter.frequency, 220 + 900 * revs + load * (700 + 1800 * revs), 0.08);
    const loud = v.running ? sound.loud * (0.35 + 0.3 * revs + 0.35 * load) : 0;
    this.to(voice.gain.gain, loud * (close ? 0.42 : 0.6 * place.near), v.running ? 0.08 : 0.25);
    this.to(voice.pan.pan, close ? 0 : place.pan, 0.08);
  }

  /** Where a spot is for the ear: how near (1 at arm's length, fading to 0) and how far to a side. */
  private place(heard: Heard, x: number, z: number): { dx: number; dz: number; distance: number; near: number; pan: number } {
    const dx = x - heard.x;
    const dz = z - heard.z;
    const distance = Math.hypot(dx, dz);
    const near = (Math.max(0, 1 - distance / 130) * 9) / (9 + distance);
    const side = (dx * heard.rightX + dz * heard.rightZ) / 28;
    return { dx, dz, distance, near, pan: Math.max(-0.85, Math.min(0.85, side)) };
  }

  update(heard: Heard): void {
    const { player } = heard;
    this.assign(this.own, player);
    this.engine(this.own, heard, heard.aboard);

    // The nearest others get the voices; one that has a voice keeps it while it is among them.
    if (this.frame % 12 === 0) {
      const near = heard.others
        .filter((v) => v.running)
        .map((v) => ({ v, distance: Math.hypot(v.x - heard.x, v.z - heard.z) }))
        .filter(({ distance }) => distance < 125)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, VOICES)
        .map(({ v }) => v);
      const free = this.voices.filter((voice) => !voice.vehicle || !near.includes(voice.vehicle));
      const waiting = near.filter((v) => !this.voices.some((voice) => voice.vehicle === v));
      for (const voice of free) this.assign(voice, waiting.shift() ?? null);
    }
    this.frame += 1;
    for (const voice of this.voices) this.engine(voice, heard, false);

    const { beds } = this;
    const speed = heard.aboard ? Math.min(1.3, player.speed / 33) : 0;
    const paved = player.surface === 'asphalt';
    // Under the engine, not over it (owner, 22/12: too loud from inside the car).
    this.to(beds.roll.gain.gain, paved ? 0.18 * speed : 0.2 * speed);
    this.to(beds.gravel.gain.gain, paved ? 0 : 0.55 * Math.min(1, player.speed / 14) * (heard.aboard ? 1 : 0));
    this.to(beds.spray.gain.gain, paved ? 0.16 * speed * heard.wet : 0);
    // A little wind always blows on the serra; the rest is the car's own speed.
    this.to(beds.wind.gain.gain, 0.025 + 0.2 * speed * speed, 0.3);
    this.to(beds.rain.gain.gain, 0.1 * heard.wet, 0.5);
    this.to(beds.roof.gain.gain, heard.aboard ? 0.13 * heard.wet : 0, 0.3);

    // The tyres that slide the loudest.
    let squeal = 0;
    let scrub = 0;
    let pan = 0;
    for (const v of [player, ...heard.others]) {
      const slide = Math.max(v.slideFront, v.slideRear, v.braking * 0.45);
      // Wheels spinning on the spot sing as loud as a car sliding.
      const slip = Math.max(v.speed, v.wheelspin * 1.5);
      if (slide < 0.2 || slip < 2 || v.rolledOver) continue;
      const place = this.place(heard, v.x, v.z);
      const loud = Math.min(1, (slide - 0.2) * 1.6) * Math.min(1, slip / 9) * (v === player ? 1 : place.near * 1.3);
      if (v.surface === 'asphalt') {
        // Wet rubber hisses more than it sings.
        const sings = loud * (1 - 0.7 * heard.wet);
        if (sings > squeal) {
          squeal = sings;
          pan = v === player ? 0 : place.pan;
        }
        scrub = Math.max(scrub, loud * 0.35);
      } else scrub = Math.max(scrub, loud);
    }
    this.to(beds.squeal.gain.gain, 0.2 * squeal, 0.04);
    this.to(beds.squeal.pan.pan, pan, 0.05);
    this.to(beds.squeal.source.playbackRate, 0.9 + 0.2 * squeal, 0.05);
    this.to(beds.scrub.gain.gain, 0.6 * scrub, 0.05);

    // Fire: the loudest of what burns near (vehicles and fuel on the ground).
    let fire = 0;
    let firePan = 0;
    const burning = [player, ...heard.others].filter((v) => v.burning).map((v) => ({ x: v.x, z: v.z, big: 1 }));
    for (const spot of [...burning, ...(heard.fires ?? []).map((f) => ({ x: f.x, z: f.z, big: 1.3 }))]) {
      const place = this.place(heard, spot.x, spot.z);
      const loud = Math.min(1, place.near * 2.2) * spot.big;
      if (loud > fire) {
        fire = loud;
        firePan = place.pan;
      }
    }
    this.to(beds.roar.gain.gain, 0.5 * fire, 0.4);
    this.to(beds.roar.pan.pan, firePan, 0.2);
    this.to(beds.crackle.gain.gain, 0.32 * fire, 0.4);
    this.to(beds.crackle.pan.pan, firePan, 0.2);

    // The blades are heard well before it is seen.
    const chopper = heard.helicopter ? this.place(heard, heard.helicopter.x, heard.helicopter.z) : null;
    this.to(beds.rotor.gain.gain, chopper ? 0.34 * Math.max(0, 1 - chopper.distance / 380) ** 1.6 : 0, 0.2);
    if (chopper) this.to(beds.rotor.pan.pan, chopper.pan);

    const car = this.place(heard, player.x, player.z);
    // Slow giroflex: the wail, rising and falling in 3.6 s. Fast (a pursuit): the yelp,
    // the same sweep in 0.32 s.
    const sirenLoud = heard.siren ? 0.16 * (heard.aboard ? 1 : Math.min(1, car.near * 1.6)) : 0;
    this.to(beds.wail.gain.gain, heard.sirenFast ? 0 : sirenLoud, 0.12);
    this.to(beds.wail.pan.pan, heard.aboard ? 0 : car.pan);
    this.to(beds.yelp.gain.gain, heard.sirenFast ? sirenLoud : 0, 0.12);
    this.to(beds.yelp.pan.pan, heard.aboard ? 0 : car.pan);
    if (heard.ambulance) {
      const place = this.place(heard, heard.ambulance.x, heard.ambulance.z);
      // A siren carries much further than an engine.
      this.to(beds.hilo.gain.gain, 0.26 * Math.max(0, 1 - place.distance / 320) ** 1.5, 0.1);
      this.to(beds.hilo.pan.pan, place.pan);
    } else this.to(beds.hilo.gain.gain, 0, 0.2);
  }

  private shot(name: string, seconds: number, fill: Fill, loud: number, pan: number, rate = 1, into: AudioNode = this.world): void {
    const source = this.context.createBufferSource();
    source.buffer = this.buffer(name, seconds, fill);
    source.playbackRate.value = rate;
    const gain = this.context.createGain();
    gain.gain.value = loud;
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(into);
    source.start();
  }

  /** A hit that changed a vehicle's speed by `deltaV` m/s. */
  crash(heard: Heard, x: number, z: number, deltaV: number): void {
    const now = this.context.currentTime;
    // One crash is many contacts in a row: they are one sound.
    if (deltaV < 0.8 || now - this.lastCrash < 0.09) return;
    this.lastCrash = now;
    const place = this.place(heard, x, z);
    const force = Math.min(1, deltaV / 13);
    const loud = (0.12 + 0.85 * force) * Math.min(1, place.near * 1.5);
    if (loud < 0.01) return;
    // Harder hits play lower and longer.
    this.shot(`metal-${Math.floor(Math.random() * 3)}`, 1.1, metal, loud, place.pan, 1.15 - 0.4 * force + Math.random() * 0.08);
  }

  shatter(heard: Heard, x: number, z: number): void {
    const now = this.context.currentTime;
    if (now - this.lastGlass < 0.12) return;
    this.lastGlass = now;
    const place = this.place(heard, x, z);
    this.shot('glass', 0.9, glass, 0.4 * Math.min(1, place.near * 1.4), place.pan, 0.9 + Math.random() * 0.25);
  }

  /** A shot from a gun; `pitch` below 1 is a bigger gun. */
  gunshot(heard: Heard, x: number, z: number, loud: number, pitch: number): void {
    const place = this.place(heard, x, z);
    this.shot('gunshot', 0.6, gunshot, loud * Math.min(1, place.near * 1.5), place.pan, pitch * (0.95 + Math.random() * 0.1));
  }

  /** Reloading: a dry click. */
  click(): void {
    this.shot('tick', 0.03, tick, 0.5, 0, 0.55);
  }

  /** The indicator relay: the second click of each blink is a little lower. */
  relay(on: boolean): void {
    this.shot('tick', 0.03, tick, 0.4, 0, on ? 1 : 0.8);
  }

  /** Somebody speaks by radio: the set opens, a voice without words, and it closes. One at a time. */
  radio(line: Mutter): void {
    const now = this.context.currentTime;
    const last = this.onAir?.ends ?? -Infinity;
    this.hush();
    // A string of messages settles into the background.
    this.airLoud = now - last > RADIO_RESTS ? 1 : Math.max(RADIO_LEAST, this.airLoud * RADIO_TIRES);
    const data = mutter(line);
    const buffer = this.context.createBuffer(1, data.length, MUTTER_RATE);
    buffer.copyToChannel(data, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const gain = this.context.createGain();
    gain.gain.value = RADIO * this.airLoud;
    const panner = this.context.createStereoPanner();
    panner.pan.value = 0.2;
    source.connect(gain).connect(panner).connect(this.air);
    source.start();
    this.onAir = { source, gain, ends: now + buffer.duration };
  }

  /** Cut off in the middle: the player passed the line. */
  hush(): void {
    const now = this.context.currentTime;
    if (!this.onAir || this.onAir.ends <= now) return;
    this.onAir.gain.gain.setTargetAtTime(0, now, 0.015);
    this.onAir.source.stop(now + 0.1);
    this.onAir.ends = now;
  }
}
