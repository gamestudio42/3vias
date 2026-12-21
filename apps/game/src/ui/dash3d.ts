import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

/**
 * The patrol's dashboard in 3D, low poly, along the bottom of the screen: a moulded
 * 1990s dash seen from the driver's seat, with dials whose needles turn, warning
 * lamps, the headlight and giroflex switches, the radio, and a small screen where a
 * live miniature of the patrol itself turns slowly, showing its real damage (dents,
 * missing doors, broken glass, a crushed roof, fire).
 *
 * It draws on its own canvas, at the screen's real resolution (not the road's low
 * one), so its numbers can be read. The miniature is the road scene drawn a second
 * time with a camera that sees only layer 1, where the patrol's own meshes are.
 * Everything answers the mouse: switches toggle, the radio opens what to call.
 */
export interface DashState {
  kmh: number;
  rpm: number;
  /** "1".."5", "R". */
  gear: string;
  fuel: number;
  tank: number;
  /** 0 cold .. 1 boiling. */
  heat: number;
  /** Engine condition, 0..1. */
  health: number;
  fuelLeak: boolean;
  radiatorLeak: boolean;
  lamps: boolean;
  siren: boolean;
  handbrake: boolean;
  /** Indicator repeaters, blinking with the lamps. */
  left: boolean;
  right: boolean;
  burning: boolean;
  radioReach: boolean;
  radioLine: string;
  /** Panel lights on (dusk, night): the dials glow green. */
  night: boolean;
  /** How hard the car is being shaken (crashes), for the dash to tremble. */
  jolt: number;
  /** A checkpoint is up: the radio offers to take it down. */
  blitz: boolean;
  /** The lane is closed: the radio offers to open it. */
  closed: boolean;
  /** The driver's seat belt is fastened. */
  belted: boolean;
  /** Moving: an unfastened belt makes its lamp blink. */
  moving: boolean;
  /** The Central is offering a call: the radio can answer it. */
  offered: boolean;
  /** The little display: clock, road, km. */
  info: string;
  /** Front wheels' angle (rad, + left): the steering wheel turns some 5 times as far. */
  steer: number;
  /** The indicator stalk: up for right, down for left. */
  indicator: 'left' | 'right' | 'hazard' | null;
  /** The hazard button, lit while it blinks. */
  hazard: boolean;
  /** 0 off, 1 slow, 2 fast. */
  wiper: number;
}

export interface DashActions {
  siren(): void;
  lamps(): void;
  belt(): void;
  hazard(): void;
  wiper(): void;
  call(what: 'ambulance' | 'tow' | 'blitz' | 'closure' | 'answer'): void;
}

/** The layer only the miniature camera sees: the patrol's own meshes and its light. */
export const MINI_LAYER = 1;

/** The strip's height in CSS pixels; its width is the window's. */
const HEIGHT = 215;
/** On a narrower window the strip is lower, so it never takes much of the screen. */
const HEIGHT_SHARE = 0.113;
const MIN_HEIGHT = 130;
/** Where the flat middle of the dash ends and the sides start to sweep down. */
const SHOULDER = 1.45;
const SWEEP = (240 * Math.PI) / 180;
const PLASTIC = '#22211f';

/** A dial face painted on a canvas: ticks and numbers, by day and lit at night. */
function dialFace(max: number, step: number, label: string, night: boolean, red?: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const r = size / 2;
  g.fillStyle = '#0d0d0c';
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  const ink = night ? '#7cf09a' : '#e4ded0';
  const ticks = max / (step / 2);
  for (let index = 0; index <= ticks; index += 1) {
    const value = (index * step) / 2;
    const angle = -SWEEP / 2 + (value / max) * SWEEP - Math.PI / 2;
    const major = index % 2 === 0;
    const hot = red !== undefined && value >= red;
    g.strokeStyle = hot ? '#e04a36' : ink;
    g.lineWidth = major ? 5 : 3;
    g.beginPath();
    g.moveTo(r + Math.cos(angle) * (r - (major ? 30 : 20)), r + Math.sin(angle) * (r - (major ? 30 : 20)));
    g.lineTo(r + Math.cos(angle) * (r - 8), r + Math.sin(angle) * (r - 8));
    g.stroke();
    if (major) {
      g.fillStyle = hot ? '#e04a36' : ink;
      g.font = `bold ${max >= 100 ? 24 : 30}px Courier New, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(value), r + Math.cos(angle) * (r - 54), r + Math.sin(angle) * (r - 54));
    }
  }
  g.fillStyle = night ? '#4aa86a' : '#8a8478';
  g.font = '22px Courier New, monospace';
  g.textAlign = 'center';
  g.fillText(label, r, r + 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A small half dial (fuel, water): an arc with its two end letters and a label. */
function halfFace(low: string, high: string, label: string, night: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0d0d0c';
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.fill();
  const ink = night ? '#7cf09a' : '#e4ded0';
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(64, 70, 44, Math.PI * 1.2, Math.PI * 1.8);
  g.stroke();
  g.fillStyle = ink;
  g.font = 'bold 20px Courier New, monospace';
  g.textAlign = 'center';
  g.fillText(low, 26, 56);
  g.fillText(high, 102, 56);
  g.fillStyle = night ? '#4aa86a' : '#8a8478';
  g.font = '15px Courier New, monospace';
  g.fillText(label, 64, 104);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A short text on a little canvas: lamp labels, the gear window, the radio's display. */
class Label {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private last = '';
  constructor(
    width: number,
    height: number,
    private readonly font: string,
    private readonly ink: string,
    private readonly paper: string,
  ) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }
  set(text: string, ink = this.ink): void {
    const key = `${text}|${ink}`;
    if (key === this.last) return;
    this.last = key;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = this.paper;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.fillStyle = ink;
    g.font = this.font;
    g.textBaseline = 'top';
    // Wrapped on words, as many lines as fit.
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > this.canvas.width - 8 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const size = Number.parseInt(this.font.match(/(\d+)px/)?.[1] ?? '16', 10);
    const single = lines.length === 1;
    g.textAlign = single ? 'center' : 'left';
    lines.forEach((text, index) =>
      g.fillText(text, single ? this.canvas.width / 2 : 4, single ? (this.canvas.height - size) / 2 : 3 + index * (size + 2)),
    );
    this.texture.needsUpdate = true;
  }
}

interface Dial {
  needle: THREE.Object3D;
  face: THREE.Mesh;
  day: THREE.Texture;
  night: THREE.Texture;
}

interface Lamp {
  mesh: THREE.Mesh;
  label: Label;
  text: string;
  /** The lit colour. */
  color: string;
}

/** How far the stalks lean up from level, out from the column. */
const STALK_LEAN = 0.62;

export class Dash3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** Drawn last, over the damage screen too: the stalks, and over them the steering wheel. */
  private readonly front = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(16, 8, 0.1, 10);
  private width = 0;
  private distance = 1.42;
  private height = HEIGHT;
  private readonly wings: THREE.Group[] = [];
  private radioAt = new THREE.Vector3();
  private readonly mini = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
  private readonly dials: Dial[] = [];
  private readonly speed: Dial;
  private readonly revs: Dial;
  private readonly fuelNeedle: THREE.Object3D;
  private readonly tempNeedle: THREE.Object3D;
  private readonly gear = new Label(64, 64, 'bold 44px Courier New, monospace', '#ff9a3a', '#050505');
  private readonly radioText = new Label(320, 96, '22px Courier New, monospace', '#9aff7a', '#14200f');
  private readonly info = new Label(400, 92, 'bold 21px Courier New, monospace', '#9aff7a', '#0f1a0c');
  /** The steering wheel, the two stalks either side of it and the gear lever's knob. */
  private readonly wheel = new THREE.Group();
  private readonly turnStalk = new THREE.Group();
  private readonly wiperStalk = new THREE.Group();
  private readonly lever = new THREE.Group();
  private readonly lamps: Record<string, Lamp> = {};
  private readonly clickable: THREE.Object3D[] = [];
  /** The miniature's screen, in the dash's own pixels (from the top left). */
  private screen = { x: 0, y: 0, w: 1, h: 1 };
  private readonly screenCorners: THREE.Vector3[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private orbit = 0.6;
  private reach = false;
  private night = false;
  private lastRadio = '';
  private shake = 0;
  private rx: THREE.Mesh = new THREE.Mesh();
  private tx: THREE.Mesh = new THREE.Mesh();
  /** Seconds the RX lamp stays lit after the base speaks. */
  private heard = 0;
  private readonly ambient = new THREE.HemisphereLight('#e8e4d8', '#2a2622', 1.6);
  private readonly key = new THREE.DirectionalLight('#fff2dc', 1.4);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly menu: HTMLElement,
    private readonly actions: DashActions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.autoClear = false;
    this.camera.position.set(0, 0.16, 1.42);
    this.camera.lookAt(0, 0.01, 0);
    this.mini.layers.set(MINI_LAYER);

    this.scene.add(this.ambient, this.key);
    this.key.position.set(-1, 2, 2);
    this.front.add(this.ambient.clone(), this.key.clone());

    this.build();
    this.speed = this.dials[0]!;
    this.revs = this.dials[1]!;
    this.fuelNeedle = this.scene.getObjectByName('fuel')!;
    this.tempNeedle = this.scene.getObjectByName('temp')!;

    // The strip is see-through above the curved sides: clicks there go on to the road.
    // Only a click on the dash itself is the dash's.
    canvas.style.pointerEvents = 'none';
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (!this.onDash(event)) return;
        event.stopPropagation();
        this.click(event);
      },
      true,
    );
    window.addEventListener(
      'contextmenu',
      (event) => {
        if (this.onDash(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true,
    );
    window.addEventListener('pointermove', (event) => {
      document.body.style.cursor = this.onDash(event) && this.hit(event) ? 'pointer' : '';
    });
    for (const button of menu.querySelectorAll<HTMLButtonElement>('[data-call]')) {
      button.onclick = () => {
        menu.classList.remove('open');
        const what = button.dataset.call;
        if (what === 'ambulance' || what === 'tow' || what === 'blitz' || what === 'closure' || what === 'answer') actions.call(what);
      };
    }
  }

  private box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  /** A round instrument: chrome-ish bezel, a hood over it, the face and a needle. */
  private dial(x: number, y: number, radius: number, max: number, step: number, label: string, red?: number): Dial {
    const pod = new THREE.Group();
    pod.position.set(x, y, 0.02);
    this.scene.add(pod);
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.1, radius * 1.16, 0.04, 16).rotateX(Math.PI / 2), ps1Material('#4a4844'));
    pod.add(bezel);
    const day = dialFace(max, step, label, false, red);
    const night = dialFace(max, step, label, true, red);
    const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), new THREE.MeshBasicMaterial({ map: day }));
    face.position.z = 0.021;
    pod.add(face);
    // The hood: half a tube over the top of the dial, against the glare.
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.2, radius * 1.2, 0.09, 12, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), ps1Material(PLASTIC));
    hood.material.side = THREE.DoubleSide;
    hood.position.z = 0.03;
    pod.add(hood);
    const needle = new THREE.Group();
    needle.position.z = 0.03;
    pod.add(needle);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.05, radius * 0.86, 0.006), new THREE.MeshBasicMaterial({ color: '#ff7a1a' }));
    blade.position.y = radius * 0.38;
    needle.add(blade);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.09, radius * 0.09, 0.02, 8).rotateX(Math.PI / 2), ps1Material('#2a2826'));
    hub.position.z = 0.035;
    pod.add(hub);
    const dial = { needle, face, day, night };
    this.dials.push(dial);
    return dial;
  }

  private halfDial(name: string, x: number, y: number, low: string, high: string, label: string): void {
    const pod = new THREE.Group();
    pod.position.set(x, y, 0.02);
    this.scene.add(pod);
    pod.add(new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.03, 12).rotateX(Math.PI / 2), ps1Material('#4a4844')));
    const day = halfFace(low, high, label, false);
    const night = halfFace(low, high, label, true);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.056, 16), new THREE.MeshBasicMaterial({ map: day }));
    face.position.z = 0.016;
    pod.add(face);
    const needle = new THREE.Group();
    needle.name = name;
    needle.position.set(0, -0.006, 0.022);
    pod.add(needle);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.04, 0.004), new THREE.MeshBasicMaterial({ color: '#ff7a1a' }));
    blade.position.y = 0.02;
    needle.add(blade);
    this.dials.push({ needle, face, day, night });
  }

  private lamp(name: string, text: string, color: string, x: number, y: number, button = false): void {
    const label = new Label(128, 40, 'bold 22px Courier New, monospace', '#6a655c', '#141312');
    label.set(text);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.034, button ? 0.03 : 0.01), [
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      new THREE.MeshBasicMaterial({ map: label.texture }),
      ps1Material('#3a3834'),
    ]);
    mesh.position.set(x, y, button ? 0.03 : 0.012);
    if (button) {
      mesh.userData.action = name;
      this.clickable.push(mesh);
    }
    this.scene.add(mesh);
    this.lamps[name] = { mesh, label, text, color };
  }

  private knob(parent: THREE.Object3D, x: number, y: number, radius: number): void {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, 0.03, 10).rotateX(Math.PI / 2), ps1Material('#141312'));
    knob.position.set(x, y, 0.068);
    parent.add(knob);
    // Knurled rim and the white pointer line.
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, 0.012, 10).rotateX(Math.PI / 2), ps1Material('#2a2826'));
    rim.position.set(x, y, 0.056);
    parent.add(rim);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.18, radius * 0.7, 0.004), new THREE.MeshBasicMaterial({ color: '#e8e2d4' }));
    mark.position.set(x - radius * 0.3, y + radius * 0.35, 0.085);
    mark.rotation.z = 0.7;
    parent.add(mark);
  }

  /** A painted strip of small labels (button names, knob names). */
  private legend(parent: THREE.Object3D, text: string, x: number, y: number, w: number, h: number, ink = '#bdb6a6'): void {
    const label = new Label(Math.round(w * 1600), Math.round(h * 1600), `bold ${Math.round(h * 1100)}px Courier New, monospace`, ink, '#34322e');
    label.set(text);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: label.texture }));
    plate.position.set(x, y, 0.062);
    parent.add(plate);
  }

  private build(): void {
    // The dash itself: a long moulded slab, a padded lip along the top, frisos.
    this.box(SHOULDER * 2, 0.9, 0.3, PLASTIC, 0, -0.27, -0.16);
    const lip = this.box(SHOULDER * 2, 0.05, 0.22, '#1a1918', 0, 0.19, -0.05);
    lip.rotation.x = 0.25;
        const cluster = this.box(1.3, 0.32, 0.04, '#191817', -0.62, 0.005, -0.01);
    cluster.rotation.x = -0.05;

    // The miniature's screen: a dark recess with a frame; the patrol is drawn over it.
    this.box(0.36, 0.3, 0.04, '#0b0b0a', -1.2, 0.0, 0.0);
    this.box(0.39, 0.33, 0.02, '#3a3834', -1.2, 0.0, -0.005);
    this.screenCorners.push(new THREE.Vector3(-1.2 - 0.17, 0.14, 0.025), new THREE.Vector3(-1.2 + 0.17, -0.14, 0.025));

    this.dial(-0.82, 0.0, 0.145, 160, 20, 'km/h');
    this.dial(-0.47, 0.0, 0.12, 6, 1, 'x1000 rpm', 5);
    const gear = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.044), new THREE.MeshBasicMaterial({ map: this.gear.texture }));
    gear.position.set(-0.47, -0.09, 0.06);
    this.scene.add(gear);
    this.halfDial('fuel', -0.2, 0.068, 'R', 'C', 'GASOLINA');
    this.halfDial('temp', -0.2, -0.072, 'F', 'Q', 'ÁGUA');

    // Warning lamps in two columns, and the two switches under them.
    const lamps: [string, string, string][] = [
      ['motor', 'MOTOR', '#ff5a3a'],
      ['agua', 'ÁGUA', '#ff5a3a'],
      ['tanque', 'TANQUE', '#ff5a3a'],
      ['reserva', 'RESERVA', '#ffb020'],
      ['freio', 'FREIO', '#ffb020'],
      ['fogo', 'FOGO', '#ff3a1a'],
    ];
    lamps.forEach(([name, text, color], index) => this.lamp(name, text, color, 0.0 + (index % 2) * 0.125, 0.1 - Math.floor(index / 2) * 0.05));
    this.lamp('esquerda', '◄', '#7cff8a', 0.0, -0.0375);
    this.lamp('direita', '►', '#7cff8a', 0.125, -0.0375);
    this.lamp('farol', 'FAROL', '#7cff8a', 0.0, -0.075, true);
    this.lamp('giroflex', 'GIROFLEX', '#8ac8ff', 0.125, -0.075, true);
    // Red while unfastened (blinking on the move), dark once it clicks in.
    this.lamp('cinto', 'CINTO', '#ff3a1a', 0.0625, -0.1125, true);

    // The little green display along the top: clock, road and km.
    const info = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.069), new THREE.MeshBasicMaterial({ map: this.info.texture }));
    info.position.set(0.355, 0.085, 0.02);
    this.box(0.29, 0.085, 0.02, '#3a3834', 0.355, 0.085, 0.005);
    this.scene.add(info);
    // The hazard switch: a big red-triangle button, under the display.
    this.lamp('alerta', '▲ ALERTA', '#ff3a1a', 0.29, 0.0, true);

    this.buildWheel();
    this.buildLever();
    this.buildRadio();
    for (const side of [-1, 1]) this.wing(side);
  }

  /**
   * The steering wheel in front of the instruments: only the top of the rim shows over
   * the bottom of the strip, as from the driver's seat. Thin spokes, a grip stripe at the
   * top to see it turn, and the two stalks on the column: indicators on the left, the
   * wiper on the right.
   */
  private buildWheel(): void {
    const wheel = this.wheel;
    wheel.position.set(-0.62, -0.31, 0.2);
    this.front.add(wheel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 28), ps1Material('#262421'));
    wheel.add(rim);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.05), ps1Material('#8a8478'));
    stripe.position.set(0, 0.3, 0);
    wheel.add(stripe);
    for (const angle of [Math.PI / 2 + 0.2, -Math.PI / 2 - 0.2 + Math.PI, -Math.PI / 2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.02), ps1Material('#1e1d1b'));
      spoke.position.set(Math.cos(angle - Math.PI / 2) * 0.15, Math.sin(angle - Math.PI / 2) * 0.15, -0.01);
      spoke.rotation.z = angle - Math.PI / 2;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.05, 10).rotateX(Math.PI / 2), ps1Material('#1e1d1b'));
    wheel.add(hub);
    for (const [stalk, side, color, action] of [
      [this.turnStalk, -1, '#4a4640', 'seta'],
      [this.wiperStalk, 1, '#4a4640', 'limpador'],
    ] as const) {
      // Out of the column's shroud, low behind the wheel, leaning up and out: from the seat
      // only their ends show, past the rim (owner's sketch, 21/12).
      stalk.position.set(-0.62 + side * 0.06, -0.24, 0.165);
      stalk.rotation.z = side * STALK_LEAN;
      this.front.add(stalk);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.026, 0.026), ps1Material(color));
      arm.position.x = side * 0.18;
      // The wiper stalk clicks through its speeds; the indicators go by Z, X and V.
      if (action === 'limpador') {
        arm.userData.action = action;
        this.clickable.push(arm);
      }
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.032), ps1Material('#6a655c'));
      tip.position.x = side * 0.37;
      if (action === 'limpador') {
        tip.userData.action = action;
        this.clickable.push(tip);
      }
      stalk.add(arm, tip);
    }
  }

  /** The gear lever coming up from the tunnel, its knob leaning into the gate of the gear. */
  private buildLever(): void {
    const lever = this.lever;
    lever.position.set(0.44, -0.15, 0.06);
    this.scene.add(lever);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.05, 8), ps1Material('#141312'));
    boot.position.y = 0.02;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.13, 6), ps1Material('#8a8478'));
    stick.position.y = 0.08;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), ps1Material('#5a5650'));
    knob.position.y = 0.15;
    lever.add(boot, stick, knob);
  }

  /** Where the radio is across the page (px), for the balloon over it. */
  radioAnchor(): number {
    const rect = this.canvas.getBoundingClientRect();
    const at = this.radioAt.clone().project(this.camera);
    return rect.left + ((at.x + 1) / 2) * rect.width;
  }

  /**
   * One side of the dash past the shoulder: it runs out to the edge of the screen and
   * sweeps down in a curve, the way the dash meets the doors, with the padded lip on
   * top following it. Built over 0..1 and stretched by fit() to reach the screen edge.
   */
  private wing(side: number): void {
    const wing = new THREE.Group();
    wing.position.x = side * SHOULDER;
    this.scene.add(wing);
    const steps = 28;
    const top = (u: number): number => 0.21 - 0.6 * Math.pow(u, 2.4);
    for (let step = 0; step < steps; step += 1) {
      const u0 = step / steps;
      const u1 = (step + 1) / steps;
      const y = top((u0 + u1) / 2);
      const height = y + 0.9;
      const slab = this.box((u1 - u0) * 1.02, height, 0.3, PLASTIC, side * (u0 + u1) / 2, y - height / 2 - 0.02, -0.16 + (u0 + u1) * 0.05, wing);
      slab.userData.u = 1;
      // The padded lip, tilted along the curve.
      const pad = this.box((u1 - u0) * 1.08, 0.05, 0.24, '#1a1918', side * (u0 + u1) / 2, y - 0.02, -0.04 + (u0 + u1) * 0.05, wing);
      pad.rotation.z = -side * Math.atan2(top(u1) - top(u0), u1 - u0);
      pad.rotation.x = 0.25;
    }
    // An air vent near the shoulder, and a speaker grille low where it meets the door.
    const vent = this.box(0.16, 0.13, 0.03, '#0e0e0d', side * 0.14, 0.03, 0.0, wing);
    for (let slat = 0; slat < 5; slat += 1) {
      const blade = this.box(0.15, 0.007, 0.03, '#3a3834', side * 0.14, -0.02 + slat * 0.025, 0.02, wing);
      blade.rotation.x = -0.6;
    }
    vent.userData.vent = true;
    const grille = this.box(0.22, 0.09, 0.02, '#141312', side * 0.62, -0.2, 0.0, wing);
    grille.rotation.z = side * 0.35;
    this.wings.push(wing);
  }

  /** Follows the window's width: the strip is as wide as the screen; the sides stretch. */
  private fit(): void {
    const width = this.canvas.clientWidth;
    if (width === this.width || width === 0) return;
    this.width = width;
    const frame = Math.round(Math.max(MIN_HEIGHT, Math.min(HEIGHT, width * HEIGHT_SHARE)));
    this.camera.aspect = width / frame;
    this.camera.clearViewOffset();
    // On a narrow window the camera backs off so the whole middle of the dash fits.
    const slope = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * (width / frame);
    this.distance = Math.max(1.42, (SHOULDER + 1.0) / slope);
    this.camera.position.set(0, 0.16, this.distance);
    this.camera.lookAt(0, 0.01, 0);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    // The strip shows only the dash itself: from the padded lip on top down to the foot
    // of the radio. Nothing empty above or below.
    const row = (y: number, z: number): number => ((1 - new THREE.Vector3(0, y, z).project(this.camera).y) / 2) * frame;
    const top = Math.max(0, Math.floor(row(0.225, -0.02)));
    const bottom = Math.min(frame, Math.ceil(row(-0.14, 0.1)));
    this.height = bottom - top;
    this.canvas.style.height = `${this.height}px`;
    this.renderer.setSize(width, this.height, false);
    this.camera.setViewOffset(width, frame, 0, top, width, this.height);
    this.camera.updateProjectionMatrix();
    // Half the width the camera sees at the dash's face.
    const half = slope * this.distance;
    const reach = Math.max(0.2, half - SHOULDER + 0.05);
    for (const wing of this.wings) wing.scale.x = reach;
  }


  /**
   * The radio: a 1990s mobile transceiver bolted under the dash in a bracket with
   * thumbscrews, heat-sink fins on top, a bevelled face with the red channel readout,
   * the green text display, RX and TX lamps, a row of keys, VOL and SQL knobs, a
   * speaker grille, the big red talk key, and the hand microphone on its clip with the
   * coiled cord. Clicking any of it opens what to call.
   */
  private buildRadio(): void {
    const radio = new THREE.Group();
    radio.position.set(0.92, -0.01, 0.03);
    this.radioAt.set(0.92, 0.14, 0.03);
    this.scene.add(radio);
    const hit = (mesh: THREE.Object3D): void => {
      mesh.userData.action = 'radio';
      this.clickable.push(mesh);
    };
    // Bracket and thumbscrews.
    for (const side of [-1, 1]) {
      this.box(0.02, 0.2, 0.13, '#55524c', side * 0.33, 0, -0.02, radio);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8).rotateZ(Math.PI / 2), ps1Material('#8a8680'));
      screw.position.set(side * 0.355, 0, 0.0);
      radio.add(screw);
    }
    const body = this.box(0.62, 0.27, 0.1, '#2c2b28', 0, 0, 0, radio);
    hit(body);
    for (let fin = 0; fin < 14; fin += 1) this.box(0.006, 0.02, 0.1, '#3a3834', -0.28 + fin * 0.043, 0.143, 0, radio);
    const face = this.box(0.6, 0.25, 0.012, '#3a3834', 0, 0, 0.054, radio);
    hit(face);
    // Channel readout and the text display.
    const channel = new Label(96, 48, 'bold 38px Courier New, monospace', '#ff4a2a', '#1a0503');
    channel.set('02');
    const ch = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshBasicMaterial({ map: channel.texture }));
    ch.position.set(-0.24, 0.068, 0.063);
    radio.add(ch);
    this.box(0.33, 0.11, 0.008, '#0a0a09', -0.05, 0.055, 0.06, radio);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.093), new THREE.MeshBasicMaterial({ map: this.radioText.texture }));
    display.position.set(-0.05, 0.055, 0.066);
    hit(display);
    radio.add(display);
    this.radioText.set('PRB · CANAL 2');
    this.legend(radio, 'CH', -0.24, 0.103, 0.04, 0.016);
    // RX (green) and TX (red) lamps, lit by update().
    this.rx = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, 0.006), new THREE.MeshBasicMaterial({ color: '#173a17' }));
    this.rx.position.set(-0.255, 0.03, 0.063);
    this.tx = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, 0.006), new THREE.MeshBasicMaterial({ color: '#3a1410' }));
    this.tx.position.set(-0.225, 0.03, 0.063);
    radio.add(this.rx, this.tx);
    this.legend(radio, 'RX TX', -0.24, 0.014, 0.05, 0.012);
    // A row of keys under the display, with their names.
    this.legend(radio, 'SCAN  CH▲  CH▼  PA  H/L', -0.05, -0.014, 0.3, 0.014);
    for (let key = 0; key < 5; key += 1) this.box(0.045, 0.022, 0.016, '#55524c', -0.17 + key * 0.06, -0.04, 0.062, radio);
    // Knobs, with their names.
    this.knob(radio, -0.24, -0.075, 0.026);
    this.knob(radio, -0.155, -0.09, 0.019);
    this.legend(radio, 'VOL', -0.24, -0.113, 0.04, 0.013);
    this.legend(radio, 'SQL', -0.155, -0.113, 0.04, 0.013);
    // The talk key.
    const talk = this.box(0.15, 0.05, 0.026, '#7a2a1e', 0.02, -0.088, 0.066, radio);
    hit(talk);
    const talkLabel = new Label(128, 40, 'bold 24px Courier New, monospace', '#ffc0a8', '#7a2a1e');
    talkLabel.set('RÁDIO');
    const talkFace = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.045), new THREE.MeshBasicMaterial({ map: talkLabel.texture }));
    talkFace.position.set(0.02, -0.088, 0.08);
    hit(talkFace);
    radio.add(talkFace);
    // Speaker grille: a grid of holes.
    this.box(0.15, 0.2, 0.006, '#22211f', 0.2, 0.0, 0.061, radio);
    for (let row = 0; row < 7; row += 1)
      for (let col = 0; col < 5; col += 1) {
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 6).rotateX(Math.PI / 2), ps1Material('#050505'));
        hole.position.set(0.15 + col * 0.025, -0.075 + row * 0.025, 0.065);
        radio.add(hole);
      }
    this.legend(radio, 'PRB', 0.2, 0.113, 0.06, 0.016, '#e8c84a');

    // The hand microphone on its clip, at the right of the radio.
    const mic = new THREE.Group();
    mic.position.set(0.44, 0.02, 0.06);
    mic.rotation.z = -0.12;
    radio.add(mic);
    this.box(0.04, 0.03, 0.02, '#55524c', 0, 0.09, -0.02, mic);
    const handset = this.box(0.085, 0.15, 0.045, '#151413', 0, 0.0, 0, mic);
    hit(handset);
    for (let slot = 0; slot < 5; slot += 1) this.box(0.05, 0.005, 0.004, '#050505', 0, 0.045 - slot * 0.013, 0.024, mic);
    const ptt = this.box(0.014, 0.05, 0.03, '#2c2b28', -0.05, 0.0, 0, mic);
    hit(ptt);
    // The coiled cord, from the bottom of the mic down and back into the radio's side.
    for (let coil = 0; coil < 16; coil += 1) {
      const t = coil / 15;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.004, 4, 8), ps1Material('#111'));
      ring.position.set(0.44 - t * 0.1 + Math.sin(t * Math.PI) * 0.03, -0.07 - Math.sin(t * Math.PI) * 0.06, 0.04 - t * 0.03);
      ring.rotation.y = 1.3;
      radio.add(ring);
    }
  }

  private pointer(event: PointerEvent): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
  }

  private hit(event: PointerEvent): THREE.Object3D | null {
    this.raycaster.setFromCamera(this.pointer(event), this.camera);
    return this.raycaster.intersectObjects(this.clickable, false)[0]?.object ?? null;
  }

  /** Whether the pointer is over the dash's own surface (not the clear sky above the sides). */
  private onDash(event: MouseEvent): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) return false;
    const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
    this.raycaster.setFromCamera(pointer, this.camera);
    return this.raycaster.intersectObjects([...this.scene.children, ...this.front.children], true).length > 0;
  }

  private click(event: PointerEvent): void {
    const target = this.hit(event);
    const action = target?.userData.action as string | undefined;
    if (action === 'farol') this.actions.lamps();
    else if (action === 'giroflex') this.actions.siren();
    else if (action === 'cinto') this.actions.belt();
    else if (action === 'alerta') this.actions.hazard();
    else if (action === 'limpador') this.actions.wiper();
    else if (action === 'radio') {
      if (!this.reach) {
        this.radioText.set('Fora do alcance: entre na viatura ou encoste na janela do motorista.', '#5a8a4a');
        // Shown until the next line from the base, or the next update.
        this.lastRadio = '\u0000';
        return;
      }
      // The menu opens over the radio.
      const rect = this.canvas.getBoundingClientRect();
      const at = this.radioAt.clone().project(this.camera);
      this.menu.style.left = `${rect.left + ((at.x + 1) / 2) * rect.width}px`;
      this.menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
      this.menu.classList.toggle('open');
    } else this.menu.classList.remove('open');
  }

  update(state: DashState, dt: number): void {
    const angle = (value: number, max: number): number => SWEEP / 2 - (Math.max(0, Math.min(max, value)) / max) * SWEEP;
    this.speed.needle.rotation.z = angle(state.kmh, 160);
    this.revs.needle.rotation.z = angle(state.rpm / 1000, 6);
    const fuel = state.tank > 0 ? state.fuel / state.tank : 0;
    this.fuelNeedle.rotation.z = 0.9 - fuel * 1.8;
    this.tempNeedle.rotation.z = 0.9 - (0.35 + state.heat * 0.65) * 1.8;
    this.gear.set(state.gear);
    if (state.night !== this.night) {
      this.night = state.night;
      for (const dial of this.dials) (dial.face.material as THREE.MeshBasicMaterial).map = state.night ? dial.night : dial.day;
      // At night the cabin is dark and only the instruments glow.
      this.ambient.intensity = state.night ? 0.45 : 1.6;
      this.key.intensity = state.night ? 0.2 : 1.4;
    }
    const lit: Record<string, boolean> = {
      motor: state.health < 0.5,
      agua: state.heat > 0.5 || state.radiatorLeak,
      tanque: state.fuelLeak,
      reserva: fuel < 0.15,
      freio: state.handbrake,
      fogo: state.burning,
      esquerda: state.left,
      direita: state.right,
      farol: state.lamps,
      giroflex: state.siren,
      cinto: !state.belted && (!state.moving || performance.now() % 800 < 450),
      alerta: state.hazard,
    };
    for (const [name, lamp] of Object.entries(this.lamps)) {
      const on = lit[name] ?? false;
      lamp.label.set(lamp.text, on ? lamp.color : '#6a655c');
      lamp.mesh.position.z = lamp.mesh.userData.action ? (on ? 0.02 : 0.03) : 0.012;
    }
    this.reach = state.radioReach;
    this.info.set(state.info);
    this.wheel.rotation.z = state.steer * 5;
    this.turnStalk.rotation.z = -STALK_LEAN + (state.indicator === 'right' ? 0.18 : state.indicator === 'left' ? -0.18 : 0);
    this.wiperStalk.rotation.z = STALK_LEAN - state.wiper * 0.12;
    // The H gate: 1 3 5 across the top, 2 4 R along the bottom.
    const gate: Record<string, [number, number]> = { '1': [-1, 1], '2': [-1, -1], '3': [0, 1], '4': [0, -1], '5': [1, 1], R: [1, -1] };
    const [column, row] = gate[state.gear] ?? [0, 0];
    this.lever.rotation.z = -column * 0.22;
    this.lever.rotation.x = -row * 0.25;
    const answer = this.menu.querySelector<HTMLButtonElement>('[data-call="answer"]');
    if (answer) answer.style.display = state.offered ? '' : 'none';
    const blitz = this.menu.querySelector<HTMLButtonElement>('[data-call="blitz"]');
    if (blitz) blitz.textContent = state.blitz ? 'Desmontar blitz' : 'Montar blitz';
    const closed = this.menu.querySelector<HTMLButtonElement>('[data-call="closure"]');
    if (closed) closed.textContent = state.closed ? 'Liberar a pista' : 'Interditar a pista';
    if (!state.radioReach) this.menu.classList.remove('open');
    this.heard = Math.max(0, this.heard - dt);
    (this.rx.material as THREE.MeshBasicMaterial).color.set(this.heard > 0 && Math.floor(this.heard * 8) % 2 === 0 ? '#5aff5a' : '#173a17');
    (this.tx.material as THREE.MeshBasicMaterial).color.set(this.menu.classList.contains('open') ? '#ff3a2a' : '#3a1410');
    if (state.radioLine !== this.lastRadio) {
      if (state.radioLine) this.heard = 2;
      this.lastRadio = state.radioLine;
      this.radioText.set(state.radioLine || 'PRB · CANAL 2');
    }
    // Hits shake the dash with the car.
    this.shake = Math.max(this.shake * Math.exp(-6 * dt), state.jolt);
    const jolt = this.shake * this.shake * 0.004;
    this.camera.position.set((Math.random() - 0.5) * jolt, 0.16 + (Math.random() - 0.5) * jolt, this.distance);
    this.camera.lookAt(0, 0.01, 0);
    this.orbit += dt * 0.5;
  }

  /** Draws the dash, then the miniature of `car` (its meshes on MINI_LAYER) on its screen. */
  render(road: THREE.Scene, car: THREE.Object3D): void {
    const renderer = this.renderer;
    this.fit();
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    // The screen's corners, projected, give the miniature's viewport.
    const [a, b] = this.screenCorners.map((corner) => corner.clone().project(this.camera));
    if (!a || !b) return;
    const x = ((a.x + 1) / 2) * this.width;
    const y = ((b.y + 1) / 2) * this.height;
    const w = ((b.x - a.x) / 2) * this.width;
    const h = ((a.y - b.y) / 2) * this.height;
    this.screen = { x, y, w, h };
    const at = car.getWorldPosition(new THREE.Vector3());
    this.mini.aspect = w / h;
    this.mini.updateProjectionMatrix();
    this.mini.position.set(at.x + Math.sin(this.orbit) * 7.5, at.y + 4.5, at.z + Math.cos(this.orbit) * 7.5);
    this.mini.lookAt(at.x, at.y + 0.6, at.z);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
    renderer.setClearColor('#0b100c', 1);
    renderer.clear();
    renderer.render(road, this.mini);
    renderer.setClearColor('#000000', 0);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.width, this.height);
    // Over everything, the screen included: the stalks, and the wheel in front of them.
    renderer.clearDepth();
    renderer.render(this.front, this.camera);
  }
}
