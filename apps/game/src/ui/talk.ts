import * as THREE from 'three';
import { ps1Material, useLand } from '../render/ps1';
import { buildFigure } from '../game/effects';

/**
 * Whoever is talking (owner, 21/12: "o retrato do policial em 3d falando e o balão de texto"):
 * the person's own 3D figure from the chest up, moving the head and the mouth, beside a speech
 * balloon that types itself out. By radio the picture is green and noisy, and the whole of it
 * goes to the radio's panel in the top left corner (ui/radioLog.ts; owner, 22/12).
 */
export interface Speaker {
  name: string;
  /** The figure's seed and shirt: the same person as walks about the post. */
  seed: string;
  shirt: string;
  radio: boolean;
  /** Under the picture, in place of "AO VIVO". */
  where?: string;
}
interface Line extends Speaker {
  text: string;
  /** Orders are never dropped for being late; radio chatter is. */
  keep: boolean;
}

const WIDTH = 72;
const HEIGHT = 90;
/** Letters a second, and pictures a second (a stiff PS1 puppet; and cheap). */
const TYPING = 42;
const RATE = 12;
const WAITING = 3;

const STYLE = `
#talk { display:none; position:fixed; left:50%; transform:translateX(-50%); align-items:flex-end; gap:16px; z-index:21; pointer-events:none }
#talk .face { position:relative; width:108px; border:3px solid #1a1814; background:#1a1814; box-shadow:3px 3px 0 rgb(0 0 0 / 35%) }
#talk canvas { display:block; width:108px; height:135px; image-rendering:pixelated }
#talk .where { font:bold 10px 'Courier New',monospace; letter-spacing:1px; text-align:center; padding:2px 0; color:#f2c230 }
#talk.radio .where { color:#7dff9a }
#talk .say { position:relative; box-sizing:border-box; width:min(430px,58vw); min-height:74px; margin-bottom:22px; padding:8px 12px 18px; background:#f4f1e8; color:#1a1814;
  border:2px solid #1a1814; border-radius:10px; font:14px/1.45 'Courier New',monospace; box-shadow:3px 3px 0 rgb(0 0 0 / 35%) }
#talk .say::before { content:''; position:absolute; left:-12px; bottom:16px; border:9px solid transparent; border-right-color:#1a1814; border-left:0 }
#talk .say b { display:block; color:#22305a }
#talk .say i { position:absolute; right:10px; bottom:3px; font:10px 'Courier New',monospace; color:#8a8272 }
#talk .rest { visibility:hidden }
#talk.radio { position:static; transform:none; align-items:flex-start; gap:8px }
#talk.radio .face { flex:none; width:60px; border-width:2px; box-shadow:none }
#talk.radio canvas { width:60px; height:75px }
#talk.radio .where { display:none }
#talk.radio .say { flex:1; width:auto; min-width:0; min-height:0; margin:0; padding:0 0 14px; background:none; color:inherit; border:0; border-radius:0; font:inherit; box-shadow:none }
#talk.radio .say::before { display:none }
#talk.radio .say b { color:#7dff9a }
#talk.radio .say i { right:0; bottom:0; color:#8fa08c }
`;

/** How long a line takes to be typed, s: the voice lasts as long. */
export const secondsFor = (text: string): number => text.length / TYPING;

export class Talk {
  private readonly root = document.createElement('div');
  private readonly picture = document.createElement('canvas');
  private readonly where = document.createElement('div');
  private readonly name = document.createElement('b');
  private readonly words = document.createElement('span');
  /** What is still to be typed, unseen: the line takes its full height from the first letter. */
  private readonly rest = document.createElement('span');
  private readonly queue: Line[] = [];
  private line: Line | null = null;
  private time = 0;
  private sinceFrame = 1;
  private reading = false;
  private booth: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget } | null = null;
  private puppet: { key: string; figure: THREE.Group; head: THREE.Object3D; mouth: THREE.Mesh } | null = null;
  private readonly pixels = new Uint8Array(WIDTH * HEIGHT * 4);

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    /** Someone starts a line, that takes so many seconds to say (the radio's voice). */
    private readonly onLine: (line: Speaker, text: string, seconds: number) => void,
    /** Where a line by radio is drawn, and what to do with it once said. */
    private readonly radioSlot: HTMLElement,
    private readonly onSaid: (line: Speaker, text: string) => void,
    /** The line was cut short: the voice stops. */
    private readonly onHush: () => void,
  ) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.root.id = 'talk';
    const face = document.createElement('div');
    face.className = 'face';
    this.picture.width = WIDTH;
    this.picture.height = HEIGHT;
    this.where.className = 'where';
    face.append(this.picture, this.where);
    const say = document.createElement('div');
    say.className = 'say';
    const skip = document.createElement('i');
    skip.textContent = 'Enter passa';
    this.rest.className = 'rest';
    say.append(this.name, this.words, this.rest, skip);
    this.root.append(face, say);
    document.body.appendChild(this.root);
  }

  get open(): boolean {
    return this.line !== null;
  }
  /** Someone is talking there and then, not by radio: at the foot of the screen. */
  get live(): boolean {
    return this.line !== null && !this.line.radio;
  }
  get saying(): string {
    return this.line?.text ?? '';
  }

  say(speaker: Speaker, lines: string[], keep = false): void {
    for (const text of lines) this.queue.push({ ...speaker, text, keep });
    // Chatter that piled up is old news.
    while (this.queue.filter((line) => !line.keep).length > WAITING) this.queue.splice(this.queue.findIndex((line) => !line.keep), 1);
    if (!this.line) this.next();
  }

  clear(): void {
    if (this.line) this.onHush();
    this.queue.length = 0;
    this.line = null;
    this.root.style.display = 'none';
  }

  /** Out of sight under a menu, and back. */
  hide(on: boolean): void {
    this.root.style.visibility = on ? 'hidden' : 'visible';
  }

  /** Enter: the rest of the line at once, then the next one. False if nobody is talking. */
  skip(): boolean {
    if (!this.line) return false;
    this.onHush();
    const typed = this.line.text.length / TYPING;
    if (this.time < typed) this.time = typed;
    else this.next();
    return true;
  }

  private next(): void {
    if (this.line?.radio) this.onSaid(this.line, this.line.text);
    this.line = this.queue.shift() ?? null;
    this.time = 0;
    this.sinceFrame = 1;
    if (!this.line) {
      this.root.style.display = 'none';
      return;
    }
    this.name.textContent = this.line.name;
    this.where.textContent = this.line.where ?? (this.line.radio ? 'RÁDIO' : 'AO VIVO');
    this.root.classList.toggle('radio', this.line.radio);
    const home = this.line.radio ? this.radioSlot : document.body;
    if (this.root.parentElement !== home) home.appendChild(this.root);
    this.words.textContent = '';
    this.rest.textContent = this.line.text;
    this.root.style.display = 'flex';
    this.onLine(this.line, this.line.text, secondsFor(this.line.text));
  }

  /** `bottom`: how far up the screen the dash reaches, px. `draw` off for tests that run ahead. */
  update(dt: number, bottom: number, draw: boolean): void {
    if (!this.line) return;
    this.time += dt;
    const typed = this.line.text.length / TYPING;
    if (this.time > typed + 1.6 + this.line.text.length * 0.03) {
      this.next();
      if (!this.line) return;
    }
    if (!draw) return;
    this.root.style.bottom = `${bottom + 12}px`;
    const text = this.line.text.slice(0, Math.floor(this.time * TYPING));
    if (this.words.textContent !== text) {
      this.words.textContent = text;
      this.rest.textContent = this.line.text.slice(text.length);
    }
    this.sinceFrame += dt;
    if (this.sinceFrame < 1 / RATE || this.reading) return;
    this.sinceFrame = 0;
    this.film(this.time < typed);
  }

  private film(talking: boolean): void {
    const line = this.line!;
    if (!this.booth) {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#8fa0a8');
      scene.add(new THREE.HemisphereLight('#ffffff', '#6a6660', 1.6));
      const lamp = new THREE.DirectionalLight('#ffffff', 1.4);
      lamp.position.set(0.8, 2.4, 3);
      scene.add(lamp);
      this.booth = { scene, camera: new THREE.PerspectiveCamera(22, WIDTH / HEIGHT, 0.1, 20), target: new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { colorSpace: THREE.SRGBColorSpace }) };
    }
    const { scene, camera, target } = this.booth;
    const key = `${line.seed} ${line.shirt}`;
    if (this.puppet?.key !== key) {
      this.puppet?.figure.removeFromParent();
      const figure = buildFigure(line.shirt, { seed: line.seed });
      const head = figure.children[0]!;
      // A mouth that opens, over the one painted on the face (effects.ts, faceTexture).
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1, 0.012), ps1Material('#2a0f0c'));
      mouth.position.set(0, 0.055, 0.136);
      head.add(mouth);
      scene.add(figure);
      this.puppet = { key, figure, head, mouth };
      figure.updateMatrixWorld(true);
      const at = head.getWorldPosition(new THREE.Vector3());
      const scale = figure.scale.y;
      camera.position.set(0.25, at.y + 0.1 * scale, 2.35 * scale);
      camera.lookAt(0, at.y + 0.02 * scale, 0);
    }
    const { figure, head, mouth } = this.puppet;
    (scene.background as THREE.Color).set(line.radio ? '#2c3438' : '#8fa0a8');
    const t = this.time;
    const say = talking ? Math.abs(Math.sin(t * 11) * Math.sin(t * 6.3 + 1)) : 0;
    mouth.visible = say > 0.12;
    mouth.scale.y = 0.012 + say * 0.04;
    head.rotation.set(talking ? Math.sin(t * 5.1) * 0.06 : 0, Math.sin(t * 1.7) * 0.16, talking ? Math.sin(t * 2.9) * 0.05 : 0);
    figure.rotation.y = 0.12 + Math.sin(t * 0.9) * 0.05;
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    // Drawn apart from the world: not lifted by the land under the origin.
    useLand(false);
    this.renderer.render(scene, camera);
    useLand(true);
    this.renderer.setRenderTarget(before);
    // Read back without making the frame wait for the graphics card.
    this.reading = true;
    this.renderer
      .readRenderTargetPixelsAsync(target, 0, 0, WIDTH, HEIGHT, this.pixels)
      .then(() => this.develop(line.radio))
      .catch(() => undefined)
      .finally(() => (this.reading = false));
  }

  /** The pixels onto the page, right way up; by radio in green, with snow and a rolling bar. */
  private develop(radio: boolean): void {
    const g = this.picture.getContext('2d')!;
    const image = g.createImageData(WIDTH, HEIGHT);
    const bar = Math.floor(this.time * 40) % (HEIGHT + 30);
    for (let row = 0; row < HEIGHT; row += 1) {
      const from = (HEIGHT - 1 - row) * WIDTH * 4;
      for (let x = 0; x < WIDTH; x += 1) {
        const a = from + x * 4;
        const b = (row * WIDTH + x) * 4;
        let [red, green, blue] = [this.pixels[a]!, this.pixels[a + 1]!, this.pixels[a + 2]!];
        if (radio) {
          let light = red * 0.35 + green * 0.5 + blue * 0.15 + (Math.random() - 0.5) * 24;
          // More contrast than live: the face has to be read through the green.
          light = (light - 110) * 1.35 + 125;
          if (row % 3 === 0) light *= 0.82;
          if (row > bar - 6 && row < bar) light += 45;
          [red, green, blue] = [light * 0.45, light * 1.05, light * 0.55];
        }
        image.data[b] = red;
        image.data[b + 1] = green;
        image.data[b + 2] = blue;
        image.data[b + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  }
}
