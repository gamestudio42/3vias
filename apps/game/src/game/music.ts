/**
 * The score, played live by the game itself: no recordings. A sequencer writes sixteenth notes a
 * moment ahead of the clock; what is going on picks the scene (chords, patterns, tempo) and how fast
 * the player goes picks, bar by bar, how much of it is heard. Owner, 22/12: "quero que as musicas
 * acompanhem a dinamica do jogo, velocidade, batida e etc, dia no posto".
 */

export type Scene = 'title' | 'postDay' | 'postNight' | 'road' | 'response' | 'chase' | 'race';

/** What the game tells the music each frame. */
export interface Mood {
  scene: Scene;
  /** 0 standing still .. 1 flat out. */
  pace: number;
  /** A menu or a paper is open: the music goes on behind a wall. */
  muffled: boolean;
}

const LAYERS = ['kick', 'snare', 'hat', 'shaker', 'bass', 'arp', 'pad', 'pluck', 'lead', 'stab'] as const;
type Layer = (typeof LAYERS)[number];
type Levels = Partial<Record<Layer, number>>;

/** Semitones above the root. */
const MINOR = [0, 3, 7];
const MAJOR = [0, 4, 7];
interface Chord {
  root: number;
  tones: readonly number[];
}
const Dm: Chord = { root: 38, tones: MINOR };
const F: Chord = { root: 41, tones: MAJOR };
const Gm: Chord = { root: 43, tones: MINOR };
const Bb: Chord = { root: 34, tones: MAJOR };
const C: Chord = { root: 36, tones: MAJOR };

interface Part {
  /** Beats per minute standing still and flat out. */
  bpm: [number, number];
  chords: readonly Chord[];
  /** Bars each chord lasts. */
  hold: number;
  /** The layers standing still and flat out; in between, in between. */
  calm: Levels;
  full: Levels;
  /** How far the synths' filter is open, Hz. */
  bright: [number, number];
  /** Which sixteenths of the bar each drum and the bass play: 'x' a drum, 'o' the root, 'O' its octave. */
  kick: string;
  snare: string;
  bass: string;
  /** Two bars of melody: which note of the chord (0..5, up two octaves), '.' is a rest. */
  tune: string;
  /** The tune plays in these of every four turns of the chords, so the routine does not wear out. */
  sings: readonly number[];
}

const PARTS: Record<Scene, Part> = {
  // The road at night, seen from the post: slow, melancholy, all synthesizer.
  title: {
    bpm: [96, 96], chords: [Dm, Bb, F, C], hold: 2, bright: [1100, 1100],
    calm: { pad: 0.9, bass: 0.6, arp: 0.5, lead: 0.55, kick: 0.45, hat: 0.2 },
    full: { pad: 0.9, bass: 0.6, arp: 0.5, lead: 0.55, kick: 0.45, hat: 0.2 },
    kick: 'x...x...x...x...', snare: '................', bass: 'o.....o...o.....',
    tune: '2.......4...3...2.......1.......', sings: [1, 2, 3],
  },
  // The day at the post: coffee, forms and a guitar with nothing to do.
  postDay: {
    bpm: [82, 88], chords: [F, C, Gm, Bb], hold: 1, bright: [900, 1200],
    calm: { pluck: 1.7, shaker: 0.8, bass: 0.9, pad: 0.7, lead: 0.45 }, full: { pluck: 1.8, shaker: 1.2, bass: 1.1, pad: 0.7, kick: 0.5, lead: 0.45 },
    kick: 'x.........x.....', snare: '................', bass: 'o.....o.O.....o.',
    tune: '....3.2.....4...3.......2.1.....', sings: [1, 3],
  },
  // The same post in the small hours: crickets' tempo, one lamp on.
  postNight: {
    bpm: [68, 72], chords: [Dm, Bb, Gm, Dm], hold: 2, bright: [600, 800],
    calm: { pad: 1.6, bass: 0.8, pluck: 0.9 }, full: { pad: 1.6, bass: 0.9, pluck: 1, shaker: 0.5 },
    kick: '................', snare: '................', bass: 'o.........o.....',
    tune: '................................', sings: [],
  },
  // Patrolling: a cold, insistent beat that fills up as the needle climbs.
  road: {
    bpm: [98, 116], chords: [Dm, F, C, Gm], hold: 2, bright: [500, 2200],
    calm: { pad: 1.3, bass: 0.8 }, full: { pad: 0.4, bass: 0.85, kick: 0.85, snare: 0.55, hat: 0.5, arp: 0.6, lead: 0.4 },
    kick: 'x...x...x...x...', snare: '....x.......x...', bass: 'o.o.O.o.o.o.O.o.',
    tune: '4.....3...2.....1.......2.......', sings: [1, 3],
  },
  // Giroflex on or a call accepted: the beat no longer waits for the speed.
  response: {
    bpm: [116, 126], chords: [Dm, Dm, Bb, C], hold: 1, bright: [1100, 2800],
    calm: { kick: 0.7, hat: 0.4, bass: 0.7, pad: 0.35 }, full: { kick: 0.95, snare: 0.65, hat: 0.65, bass: 0.9, arp: 0.65, pad: 0.35, stab: 0.3 },
    kick: 'x...x...x...x...', snare: '....x.......x...', bass: 'o.oOo.oOo.oOo.oO',
    tune: '................................', sings: [],
  },
  // Someone is getting away.
  chase: {
    bpm: [128, 142], chords: [Dm, Dm, Bb, C], hold: 1, bright: [1600, 4200],
    calm: { kick: 0.9, snare: 0.6, hat: 0.6, bass: 0.9, stab: 0.4 }, full: { kick: 1, snare: 0.85, hat: 0.8, bass: 1, arp: 0.75, stab: 0.75, lead: 0.5 },
    kick: 'x...x...x...x.x.', snare: '....x.......x..x', bass: 'oooOoooOoooOooOO',
    tune: '4...4.3.4...5...4...3...2.3.....', sings: [1, 3],
  },
  // The racha: the same nerve, and a tune to win by.
  race: {
    bpm: [132, 150], chords: [Dm, C, Bb, C], hold: 1, bright: [1400, 5000],
    calm: { kick: 0.8, hat: 0.6, bass: 0.7 }, full: { kick: 1, snare: 0.85, hat: 0.85, bass: 1, arp: 0.7, lead: 0.7, stab: 0.55 },
    kick: 'x...x...x.x.x...', snare: '....x..x....x...', bass: 'ooOoooOoooOoooOo',
    tune: '3.3.4...5...4.3.2.2.3...4...3...', sings: [1, 2, 3],
  },
};

/** A bigger number breaks in on the next beat; a smaller one waits for the bar, and for things to settle. */
const URGENCY: Record<Scene, number> = { title: 0, postDay: 0, postNight: 0, road: 1, response: 2, chase: 3, race: 3 };
/** Seconds a calmer scene has to last before the music believes it. */
const SETTLE = 3.5;
/** How far ahead of the clock notes are written: longer than a slow frame. */
const AHEAD = 0.25;

const hertz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

type Fill = (t: number, i: number) => number;

export class Score {
  /** Everything passes here on its way out. */
  private readonly bus: GainNode;
  /** The wall between a menu and the music, and the daze after a crash. */
  private readonly wall: BiquadFilterNode;
  /** The synths' own filter, opened by the pace. */
  private readonly tone: BiquadFilterNode;
  private readonly layers: Record<Layer, GainNode>;
  private readonly drums: Record<'kick' | 'snare' | 'hat' | 'shaker' | 'cymbal' | 'string', AudioBuffer>;
  private scene: Scene | null = null;
  private pace = 0;
  private bpm = 90;
  /** Sixteenths since the scene began, and when the next one sounds. */
  private step = 0;
  private next = 0;
  private calmer = 0;
  private lastAt = 0;
  private dazed = 0;
  private volume = 0.6;
  /** The wall's and the bus's last targets, so that a frame with nothing new writes nothing. */
  private shut = 0;
  private loud = -1;

  constructor(private readonly context: BaseAudioContext, out: AudioNode) {
    this.bus = context.createGain();
    this.bus.gain.value = 0;
    this.wall = context.createBiquadFilter();
    this.wall.type = 'lowpass';
    this.wall.frequency.value = 18000;
    this.wall.connect(this.bus).connect(out);
    this.tone = context.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 2;
    this.tone.frequency.value = 800;
    this.tone.connect(this.wall);
    // One echo, a dotted eighth or so behind, for the plucked and sung parts.
    const echo = context.createDelay(1);
    echo.delayTime.value = 0.36;
    const again = context.createGain();
    again.gain.value = 0.32;
    echo.connect(again).connect(echo);
    again.connect(this.wall);
    this.layers = Object.fromEntries(
      LAYERS.map((name) => {
        const gain = context.createGain();
        gain.gain.value = 0;
        gain.connect(name === 'bass' || name === 'arp' || name === 'pad' || name === 'stab' ? this.tone : this.wall);
        if (name === 'pluck' || name === 'lead' || name === 'arp') gain.connect(echo);
        return [name, gain];
      }),
    ) as Record<Layer, GainNode>;
    const hiss = (): number => Math.random() * 2 - 1;
    /** Noise less its own neighbour: all treble. */
    let last = 0;
    const treble = (): number => {
      const n = hiss();
      const s = n - last;
      last = n;
      return s;
    };
    let turn = 0;
    this.drums = {
      // A drum machine's: the pitch falls from a click to a thud.
      kick: this.render(0.32, (t) => {
        turn += (46 + 150 * Math.exp(-t * 38)) / context.sampleRate;
        return Math.sin(2 * Math.PI * turn) * Math.exp(-t * 11) + hiss() * 0.25 * Math.exp(-t * 400);
      }),
      snare: this.render(0.25, (t) => hiss() * 0.6 * Math.exp(-t * 20) + Math.sin(2 * Math.PI * 185 * t) * 0.6 * Math.exp(-t * 28)),
      hat: this.render(0.07, (t) => treble() * 0.4 * Math.exp(-t * 70)),
      shaker: this.render(0.11, (t) => treble() * 0.25 * Math.min(1, t / 0.03) * Math.exp(-t * 32)),
      cymbal: this.render(1.6, (t) => treble() * 0.35 * Math.exp(-t * 3.2)),
      string: this.string(),
    };
  }

  private render(seconds: number, fill: Fill): AudioBuffer {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, Math.ceil(seconds * rate), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = fill(i / rate, i);
    return buffer;
  }

  /** A steel string plucked at 220 Hz (A3): a burst of noise going round, duller each time. */
  private string(): AudioBuffer {
    const period = Math.round(this.context.sampleRate / 220);
    const ring = Float32Array.from({ length: period }, () => Math.random() * 2 - 1);
    return this.render(1.5, (t, i) => {
      const at = i % period;
      const s = ring[at] ?? 0;
      ring[at] = 0.4985 * (s + (ring[(at + 1) % period] ?? 0));
      return s * 0.6 * Math.min(1, (1.5 - t) * 8);
    });
  }

  /** 0..1, of the game's own volume. */
  setVolume(volume: number): void {
    this.volume = volume;
  }

  /** A hard crash (0..1): the music goes deaf with the driver, and comes back. */
  daze(force: number): void {
    this.dazed = Math.max(this.dazed, 0.6 + 2.2 * Math.min(1, force));
  }

  /** What is playing (tests). */
  get now(): { scene: Scene | null; bpm: number; pace: number; dazed: boolean } {
    return { scene: this.scene, bpm: Math.round(this.bpm), pace: Math.round(this.pace * 100) / 100, dazed: this.dazed > 0 };
  }

  /** Each frame. `now` is the context's clock; a test with an offline context passes its own. */
  update(mood: Mood, now = this.context.currentTime): void {
    const dt = Math.max(0, Math.min(0.5, now - this.lastAt));
    this.lastAt = now;
    // The pace climbs with the car and lets go slowly: a bend must not empty the song.
    this.pace += (mood.pace - this.pace) * Math.min(1, dt * (mood.pace > this.pace ? 0.9 : 0.35));
    this.dazed = Math.max(0, this.dazed - dt);

    const shut = this.dazed > 0 ? 260 : mood.muffled ? 620 : 18000;
    if (shut !== this.shut) this.wall.frequency.setTargetAtTime(shut, now, this.dazed > 0 ? 0.03 : 0.35);
    this.shut = shut;
    const loud = 0.5 * this.volume * this.volume * (mood.muffled ? 0.55 : 1);
    if (loud !== this.loud) this.bus.gain.setTargetAtTime(loud, now, 0.25);
    this.loud = loud;

    this.calmer = this.scene !== null && mood.scene !== this.scene && URGENCY[mood.scene] <= URGENCY[this.scene] ? this.calmer + dt : 0;
    // The tab slept or the frame hung: start again from here, not in a burst.
    if (this.next < now) this.next = now + 0.02;
    while (this.next < now + AHEAD) {
      this.choose(mood.scene, this.next);
      this.play(this.next);
      this.next += 15 / this.bpm;
      this.step += 1;
    }
  }

  /** Before each sixteenth: whether another scene takes over on it. */
  private choose(scene: Scene, at: number): void {
    if (scene === this.scene) return;
    const first = this.scene === null;
    const rises = this.scene === null || URGENCY[scene] > URGENCY[this.scene];
    if (!first && !(rises ? this.step % 4 === 0 : this.calmer >= SETTLE && this.step % 16 === 0)) return;
    this.scene = scene;
    this.step = 0;
    this.calmer = 0;
    const [slow, fast] = PARTS[scene].bpm;
    if (rises) this.bpm = slow + (fast - slow) * this.pace;
    if (!first && URGENCY[scene] >= 3) this.hit(this.drums.cymbal, at, 0.5, this.wall);
  }

  /** One sixteenth of everything, at `at`. */
  private play(at: number): void {
    if (!this.scene) return;
    const part = PARTS[this.scene];
    const { pace, step } = this;
    const [slow, fast] = part.bpm;
    this.bpm += (slow + (fast - slow) * pace - this.bpm) * 0.06;
    this.tone.frequency.setTargetAtTime(part.bright[0] * (part.bright[1] / part.bright[0]) ** pace, at, 0.4);

    const beat = step % 16;
    const bar = Math.floor(step / 16);
    const chord = part.chords[Math.floor(bar / part.hold) % part.chords.length]!;
    const sings = part.sings.includes(Math.floor(bar / (part.chords.length * part.hold)) % 4);
    const level = (layer: Layer): number => {
      const calm = part.calm[layer] ?? 0;
      return layer === 'lead' && !sings ? 0 : calm + ((part.full[layer] ?? 0) - calm) * pace;
    };
    if (step % 4 === 0) for (const name of LAYERS) this.layers[name].gain.setTargetAtTime(level(name), at, 0.12);
    const on = (layer: Layer): boolean => level(layer) > 0.03;
    const length = 15 / this.bpm;
    /** The chord's notes, counted up from its lowest: 3 is the root again, an octave up. */
    const tone = (n: number): number => chord.root + (chord.tones[n % 3] ?? 0) + 12 * Math.floor(n / 3);

    if (on('kick') && part.kick[beat] === 'x') this.hit(this.drums.kick, at, 0.85, this.layers.kick);
    if (on('snare') && part.snare[beat] === 'x') this.hit(this.drums.snare, at, 0.5, this.layers.snare);
    if (on('hat')) {
      // Off the beat first; the sixteenths in between come with the speed.
      if (beat % 4 === 2) this.hit(this.drums.hat, at, 0.55, this.layers.hat);
      else if (pace > 0.55) this.hit(this.drums.hat, at, 0.22, this.layers.hat);
    }
    if (on('shaker') && beat % 2 === 0) this.hit(this.drums.shaker, at, beat % 4 === 0 ? 0.35 : 0.6, this.layers.shaker);
    const low = part.bass[beat];
    if (on('bass') && low !== '.') this.note('sawtooth', chord.root + (low === 'O' ? 12 : 0), at, length * (part.bass[beat + 1] === '.' ? 1.8 : 0.85), 0.3, this.layers.bass);
    if (on('arp')) this.note('square', tone([0, 2, 1, 3, 2, 4, 3, 5][step % 8]!) + 24, at, length * 0.7, 0.075, this.layers.arp);
    if (on('pad') && step % (16 * part.hold) === 0) {
      for (const n of [0, 1, 2, 4]) for (const off of [-0.07, 0.07]) this.swell(tone(n) + 12 + off, at, length * 16 * part.hold);
    }
    if (on('pluck')) {
      // Picked, not strummed: thumb on the beat, fingers around it.
      const n = [3, -1, 5, 4, -1, 6, 4, -1, 3, -1, 5, -1, 7, 4, -1, 5][beat]!;
      if (n >= 0) this.hit(this.drums.string, at + Math.random() * 0.008, beat % 8 === 0 ? 0.42 : 0.27, this.layers.pluck, hertz(tone(n)) / 220);
    }
    const sung = part.tune[step % 32];
    if (on('lead') && sung !== undefined && sung !== '.') this.note('triangle', tone(Number(sung)) + 24, at, length * 3.4, 0.2, this.layers.lead);
    if (on('stab') && (beat === 0 || beat === 6 || (beat === 11 && pace > 0.6))) {
      for (const n of [3, 4, 5]) this.note('sawtooth', tone(n) + 12, at, length * 1.1, 0.1, this.layers.stab);
    }
  }

  private hit(buffer: AudioBuffer, at: number, loud: number, into: AudioNode, rate = 1): void {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.context.createGain();
    gain.gain.value = loud;
    source.connect(gain).connect(into);
    source.start(at);
  }

  private note(type: OscillatorType, pitch: number, at: number, seconds: number, loud: number, into: AudioNode): void {
    const osc = this.context.createOscillator();
    osc.type = type;
    osc.frequency.value = hertz(pitch);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.005);
    gain.gain.setTargetAtTime(loud * 0.45, at + 0.005, 0.07);
    gain.gain.setTargetAtTime(0, at + seconds, 0.025);
    osc.connect(gain).connect(into);
    osc.start(at);
    osc.stop(at + seconds + 0.2);
  }

  /** A pad's note: comes up slowly and leaves under the next. */
  private swell(pitch: number, at: number, seconds: number): void {
    const osc = this.context.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = hertz(pitch);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.035, at + Math.min(0.7, seconds * 0.3));
    gain.gain.setTargetAtTime(0, at + seconds, 0.25);
    osc.connect(gain).connect(this.layers.pad);
    osc.start(at);
    osc.stop(at + seconds + 1.4);
  }
}
