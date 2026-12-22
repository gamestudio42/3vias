import * as THREE from 'three';
import { UNIFORM } from '../game/effects';
import { ps1Material } from '../render/ps1';
import type { DashState } from './dash3d';
import { dialFace, halfFace, Label, needleAngle, PLASTIC, SYMBOL } from './gauges';

/**
 * The motorcycles' answer to the dashboard (owner, 21/12): the handlebars as the rider sees them,
 * the hands on the grips, in the same strip at the foot of the screen. The bars turn with the
 * steering, the right fist twists the throttle, two fingers of it pull the brake and two of the left
 * one the clutch at each gear, and everything comes up or falls back with the
 * rider's body. The PRB's 750 has a fairing with a screen, two dials, a switch panel and the radio;
 * the 125 two round white dials side by side, four lamps between them and the key underneath, after
 * the owner's photo (docs/referencias/moto-guidao-foto.png).
 *
 * It keeps no renderer: Dash3D draws it on its own canvas, does the clicks and opens the radio.
 * One unit is about the height of the instruments; `y` 0 is near the foot of the strip.
 */
export type BikeKind = 'police' | 'street';

export interface BikeState {
  kind: BikeKind;
  paint: string;
  /** The rider is on it: no hands on the bars otherwise. */
  aboard: boolean;
  throttle: number;
  brake: number;
  /** The rider's body: 1 flat on the tank, -1 back on the seat. */
  lean: number;
  /** How far the front wheel is up, rad. */
  pitch: number;
}

/**
 * What the strip shows, in units: from the foot of each one's instruments, with nothing empty under
 * them (owner, 22/12), to over the screen.
 */
const BOTTOM: Record<BikeKind, number> = { police: 0.09, street: 0.085 };
const TOP = 1.32;
/** A unit's size as a share of the window's width, and its limits in CSS pixels. */
const UNIT_SHARE = 0.0894;
const MIN_UNIT = 89;
const MAX_UNIT = 163;
/** The camera: far and narrow, so that the hands at the ends are not drawn out of shape. */
const DISTANCE = 9;
const LOOK = (14 * Math.PI) / 180;

const CHROME = '#b8bcc0';
const BLACK = '#1a1918';
/** The hands against the instruments: larger than life, or they are lost at this size (owner, 22/12). */
const HAND = 1.65;

const NEEDLE = '#ff7a1a';
const UNLIT = '#6a655c';

interface Switch {
  pivot: THREE.Group;
  positions: number;
}

/** One hand at work: the fist on its grip, the lever ahead of it and the two fingers that pull it. */
interface Grip {
  side: 1 | -1;
  rubber: THREE.Group;
  lever: THREE.Group;
  fist: THREE.Group;
  arm: THREE.Group;
  fingers: { near: THREE.Group; far: THREE.Group }[];
  /** 0..1: the two fingers out over the lever, and the lever pulled. */
  reach: number;
  pull: number;
}

/** The picture for each kind's two mirrors: pixels across and high, and how wide it sees, rad. */
const REAR: Record<BikeKind, { w: number; h: number; spread: number }> = { police: { w: 156, h: 32, spread: 0.96 }, street: { w: 110, h: 62, spread: 0.84 } };
/** How much of it each mirror shows: the left one its left side, the right one its right. */
const HALF = 0.56;
/** How quickly the bars follow the steering, 1/s: most of the way in a third of a second. */
const TURN_RATE = 11;
/** How far the wrist goes down with the throttle wide open, rad. */
const TWIST = 0.75;
/** How quickly the wrist follows the throttle, 1/s. */
const TWIST_RATE = 14;
/** How far a pulled lever comes in, rad. */
const LEVER = 0.22;
/** A finger's two joints (rad): closed on the grip, out over the lever, and pulling it. */
const CLOSED = [0.08, -1.55] as const;
const OUT = [0.8, -0.95] as const;
const PULLING = [0.42, -1.05] as const;
/** Seconds the clutch stays in at a change of gear. */
const CLUTCH = 0.32;

/** Moves a value toward another at so much a second. */
function toward(value: number, goal: number, step: number): number {
  return value + Math.max(-step, Math.min(step, goal - value));
}

/** A value that eases to its goal like something with weight: no jerk at either end, no swing past it. */
class Eased {
  at = 0;
  private speed = 0;

  constructor(private readonly rate: number) {}

  // A critically damped spring, solved exactly, so a long frame cannot shake it.
  to(goal: number, dt: number): number {
    const off = this.at - goal;
    const pull = this.speed + this.rate * off;
    const fade = Math.exp(-this.rate * dt);
    this.speed = (this.speed - this.rate * pull * dt) * fade;
    this.at = goal + (off + pull * dt) * fade;
    return this.at;
  }
}

export class Bars3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(8, 8, 1, 30);
  readonly clickable: THREE.Object3D[] = [];
  /** Everything, moving with the rider's body; and in it what turns with the steering. */
  private readonly root = new THREE.Group();
  private readonly bars = new THREE.Group();
  private readonly hands = new THREE.Group();
  private readonly glasses: THREE.MeshBasicMaterial[] = [];
  private behind: THREE.CanvasTexture | null = null;
  private behindSize = '';
  /** Both hands, by `side`. */
  private readonly grips: Grip[] = [];
  /** Where the bars are, -1..1 (+ left), after the steering. */
  private readonly turn = new Eased(TURN_RATE);
  /** The throttle in the right hand, 0..1. */
  private readonly twist = new Eased(TWIST_RATE);
  private clutch = 0;
  private lastGear = '';
  private readonly ignitionKey = new THREE.Group();
  private readonly faces: { mesh: THREE.Mesh; day: THREE.Texture; night: THREE.Texture }[] = [];
  private readonly lamps: Record<string, { label: Label; text: string; color: string }> = {};
  private readonly switches: Record<string, Switch> = {};
  private readonly icons: Record<string, { paint: (lit: boolean) => void; lit: boolean }> = {};
  private readonly gear = new Label(64, 64, 'bold 44px Courier New, monospace', '#ff9a3a', '#050505');
  private readonly info = new Label(236, 72, 'bold 21px Courier New, monospace', '#9aff7a', '#0f1a0c');
  private readonly speed: { needle: THREE.Group; max: number };
  private revs: { needle: THREE.Group; max: number } | null = null;
  private fuel: THREE.Group | null = null;
  private rx: THREE.MeshBasicMaterial | null = null;
  private tx: THREE.MeshBasicMaterial | null = null;
  private readonly radio = new THREE.Object3D();
  private heard = 0;
  private lastRadio = '';
  private shake = 0;
  private night = false;
  private readonly ambient = new THREE.HemisphereLight('#e8e4d8', '#2a2622', 1.7);
  private readonly sun = new THREE.DirectionalLight('#fff2dc', 1.6);

  private readonly bottom: number;

  constructor(
    readonly kind: BikeKind,
    private readonly paint: string,
  ) {
    this.bottom = BOTTOM[kind];
    this.sun.position.set(-1, 2.4, 2);
    this.scene.add(this.ambient, this.sun, this.root);
    this.root.add(this.bars);
    this.speed = kind === 'police' ? this.buildPolice() : this.buildStreet();
    this.root.add(this.radio);
  }

  // --- pieces

  private put<T extends THREE.Object3D>(piece: T, x: number, y: number, z: number, parent: THREE.Object3D): T {
    piece.position.set(x, y, z);
    parent.add(piece);
    return piece;
  }

  private box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
    return this.put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color)), x, y, z, parent);
  }

  /** A round bar from one point to another. */
  private rod(from: [number, number, number], to: [number, number, number], radius: number, color: string, parent: THREE.Object3D, end = radius): THREE.Mesh {
    const a = new THREE.Vector3(...from);
    const along = new THREE.Vector3(...to).sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(end, radius, along.length(), 8), ps1Material(color));
    mesh.position.copy(a).addScaledVector(along, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
    parent.add(mesh);
    return mesh;
  }

  private tube(points: [number, number, number][], radius: number, color: string, parent: THREE.Object3D): void {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 7), ps1Material(color)));
  }

  /** A flat panel cut to an outline drawn for the right half, mirrored to the left. */
  private panel(right: [number, number][], depth: number, material: THREE.Material, z: number): THREE.Mesh {
    const left = [...right].reverse().map(([x, y]): [number, number] => [-x, y]);
    const shape = new THREE.Shape([...right, ...left].map(([x, y]) => new THREE.Vector2(x, y)));
    return this.put(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), material), 0, 0, z, this.root);
  }

  /** What takes the click, wider than the piece it stands for but never touching the next one's. */
  private target(action: string, w: number, h: number, x: number, y: number, z: number, parent: THREE.Object3D): void {
    const zone = this.put(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), new THREE.MeshBasicMaterial({ visible: false })), x, y, z, parent);
    zone.userData.action = action;
    this.clickable.push(zone);
  }

  private plate(texture: THREE.Texture, w: number, h: number, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
    return this.put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture })), x, y, z, parent);
  }

  /** A mirror's glass, with its side of the road behind (reflect). */
  private glass(geometry: THREE.BufferGeometry, side: 1 | -1, z: number, mirror: THREE.Object3D): void {
    const uv = geometry.getAttribute('uv');
    for (let n = 0; n < uv.count; n += 1) uv.setX(n, uv.getX(n) * HALF + (side > 0 ? 1 - HALF : 0));
    const mesh = this.put(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#8fa3ae' })), 0, 0, z, mirror);
    this.glasses.push(mesh.material);
  }

  /** The picture its mirrors want. */
  get rear(): { w: number; h: number; spread: number } {
    return REAR[this.kind];
  }

  /** What is behind, new in this canvas (ui/mirror.ts). */
  reflect(picture: HTMLCanvasElement): void {
    const { width, height } = picture;
    // A texture keeps the size it went up with.
    if (!this.behind || this.behindSize !== `${width} ${height}`) {
      this.behind?.dispose();
      this.behindSize = `${width} ${height}`;
      this.behind = new THREE.CanvasTexture(picture);
      this.behind.colorSpace = THREE.SRGBColorSpace;
      this.behind.generateMipmaps = false;
      this.behind.minFilter = THREE.LinearFilter;
      this.behind.magFilter = THREE.NearestFilter;
      for (const glass of this.glasses) {
        glass.map = this.behind;
        glass.color.set('#e6edf0');
        glass.needsUpdate = true;
      }
    }
    this.behind.needsUpdate = true;
  }

  private face(radius: number, day: THREE.Texture, night: THREE.Texture, pod: THREE.Object3D): void {
    const mesh = this.put(new THREE.Mesh(new THREE.CircleGeometry(radius, 28), new THREE.MeshBasicMaterial({ map: day })), 0, 0, 0.05, pod);
    this.faces.push({ mesh, day, night });
  }

  private needle(length: number, pod: THREE.Object3D, color = NEEDLE): THREE.Group {
    const needle = this.put(new THREE.Group(), 0, 0, 0.065, pod);
    this.put(new THREE.Mesh(new THREE.BoxGeometry(length * 0.055, length, 0.01), new THREE.MeshBasicMaterial({ color })), 0, length * 0.42, 0, needle);
    return needle;
  }

  private dial(x: number, y: number, radius: number, max: number, step: number, label: string, rim: string, parent: THREE.Object3D, red?: number, white = false): { needle: THREE.Group; max: number; pod: THREE.Group } {
    const pod = this.put(new THREE.Group(), x, y, 0.06, parent);
    pod.add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.08, radius * 1.13, 0.09, 20).rotateX(Math.PI / 2), ps1Material(rim)));
    this.face(radius, dialFace(max, step, label, false, red, white), dialFace(max, step, label, true, red, white), pod);
    const needle = this.needle(radius * 0.86, pod, white ? '#d8281e' : NEEDLE);
    this.put(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.1, radius * 0.1, 0.03, 8).rotateX(Math.PI / 2), ps1Material('#2a2826')), 0, 0, 0.075, pod);
    return { needle, max, pod };
  }

  private lamp(name: string, text: string, color: string, x: number, y: number, w: number, z: number, parent: THREE.Object3D): void {
    const label = new Label(Math.round(w * 520), 44, 'bold 27px Courier New, monospace', UNLIT, '#141312');
    label.set(text);
    this.plate(label.texture, w, 0.085, x, y, z, parent);
    this.lamps[name] = { label, text, color };
  }

  private legend(text: string, w: number, x: number, y: number, z: number, parent: THREE.Object3D): void {
    const label = new Label(Math.round(w * 520), 32, 'bold 23px Courier New, monospace', '#cfc8b8', '#191817');
    label.set(text);
    this.plate(label.texture, w, 0.062, x, y, z, parent);
  }

  private icon(name: keyof typeof SYMBOL, size: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D): void {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    (this.plate(texture, size, size, x, y, z, parent).material as THREE.MeshBasicMaterial).transparent = true;
    const paint = (lit: boolean): void => {
      g.clearRect(0, 0, 64, 64);
      g.strokeStyle = g.fillStyle = lit ? color : '#9a9488';
      g.lineWidth = 7;
      g.lineCap = g.lineJoin = 'round';
      g.shadowColor = color;
      g.shadowBlur = lit ? 10 : 0;
      SYMBOL[name](g);
      texture.needsUpdate = true;
    };
    paint(false);
    this.icons[name] = { paint, lit: false };
  }

  /** A chrome toggle with its lit symbol over it and its name under it, `pitch` from the next. */
  private toggle(name: 'farol' | 'giroflex' | 'sirene' | 'holofote', text: string, color: string, x: number, y: number, positions: number, pitch: number, parent: THREE.Object3D): void {
    this.put(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 6).rotateX(Math.PI / 2), ps1Material('#8a8478')), x, y, 0.02, parent);
    const pivot = this.put(new THREE.Group(), x, y, 0.03, parent);
    this.put(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.024, 0.15, 6).rotateX(Math.PI / 2), ps1Material('#d8d4ca')), 0, 0, 0.075, pivot);
    this.put(new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 4), ps1Material('#efece4')), 0, 0, 0.15, pivot);
    this.switches[name] = { pivot, positions };
    this.icon(name, 0.15, color, x, y + 0.155, 0.012, parent);
    this.legend(text, pitch - 0.02, x, y - 0.15, 0.012, parent);
    this.target(name, pitch - 0.03, 0.4, x, y + 0.03, 0.22, parent);
  }

  private keyAt(x: number, y: number, z: number, parent: THREE.Object3D): void {
    this.put(new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.04, 10).rotateX(Math.PI / 2), ps1Material('#a8a49a')), x, y, z, parent);
    const key = this.put(this.ignitionKey, x, y, z + 0.03, parent);
    this.box(0.062, 0.1, 0.02, '#1e1d1b', 0, 0.02, 0.02, key);
    this.put(new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 4, 10), ps1Material('#c8c4ba')), 0, -0.05, 0.025, key);
    this.target('ignicao', 0.17, 0.17, x, y, z + 0.08, parent);
  }

  /**
   * One end of the bars: the switch housing, the rubber grip, the lever ahead of it and the rider's
   * hand. The left housing carries the indicators' two buttons, well apart from everything else.
   */
  private end(side: 1 | -1, from: number, y: number, z: number, glove: string, cuff: string, sleeve: string): void {
    const grip = new THREE.Group();
    this.put(grip, side * (from + 0.36), y, z, this.bars);
    grip.rotation.z = side * -0.06;
    this.box(0.38, 0.27, 0.22, '#242321', side * (from + 0.16), y + 0.01, z - 0.02, this.bars);
    const rubber = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.98, 10).rotateZ(Math.PI / 2), ps1Material('#121110'));
    this.put(rubber, side * 0.49, 0, 0, grip);
    // Ribs along the rubber: the throttle can be seen turning.
    for (let rib = 0; rib < 10; rib += 1) {
      const angle = (rib / 10) * Math.PI * 2;
      const strip = this.box(0.9, 0.02, 0.03, '#34322e', side * 0.49, Math.cos(angle) * 0.108, Math.sin(angle) * 0.108, grip);
      strip.rotation.x = angle;
    }
    for (const at of [0.01, 0.99]) this.put(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.05, 10).rotateZ(Math.PI / 2), ps1Material('#2c2b28')), side * at, 0, 0, grip);
    const lever = new THREE.Group();
    this.put(lever, side * (from + 0.2), y + 0.09, z - 0.12, this.bars);
    this.rod([0, 0, 0], [side * 0.3, 0.13, -0.24], 0.034, CHROME, lever);
    this.rod([side * 0.3, 0.13, -0.24], [side * 1.12, 0.12, -0.2], 0.032, CHROME, lever, 0.027);
    if (side < 0) {
      for (const [dx, text, action] of [[-0.09, '◄', 'setaBaixo'], [0.09, '►', 'setaCima']] as const) {
        this.lamp(`botao${text}`, text, '#7cff8a', side * (from + 0.16) + dx, y + 0.02, 0.13, z + 0.095, this.bars);
        this.target(action, 0.17, 0.24, side * (from + 0.16) + dx, y + 0.01, z + 0.12, this.bars);
      }
    }
    // The hand, closed on the grip: its back over it, four fingers going down the far side, the thumb under it.
    const hand = this.put(new THREE.Group(), side * (from + 0.88), y, z, this.hands);
    hand.scale.setScalar(HAND);
    const fist = this.put(new THREE.Group(), 0, 0, 0, hand);
    const arm = this.put(new THREE.Group(), 0, 0, 0, hand);
    const back = this.box(0.34, 0.1, 0.19, glove, 0, 0.08, 0.065, fist);
    back.rotation.x = 0.45;
    // The fingers stand over the back of the hand, each apart from the next, so they can be told at this size.
    const between = `#${new THREE.Color(glove).multiplyScalar(0.55).getHexString()}`;
    this.box(0.33, 0.07, 0.16, between, 0, 0.1, -0.03, fist);
    const fingers = [0, 1, 2, 3].map((finger) => {
      const x = side * (-0.138 + finger * 0.092);
      const short = Math.abs(finger - 1.3) * 0.012;
      const near = this.put(new THREE.Group(), x, 0.14 - short, 0.045 + short, fist);
      this.box(0.07, 0.085, 0.17, glove, 0, 0, -0.075, near);
      const far = this.put(new THREE.Group(), 0, 0, -0.15, near);
      this.box(0.068, 0.072, 0.19, glove, 0, 0, -0.075, far);
      near.rotation.x = CLOSED[0];
      far.rotation.x = CLOSED[1];
      return { near, far };
    });
    this.grips.push({ side, rubber: grip, lever, fist, arm, fingers: fingers.slice(0, 2), reach: 0, pull: 0 });
    // The thumb leaves the palm on the inner side and closes under the grip.
    this.rod([side * -0.1, 0.07, 0.1], [side * -0.19, 0.02, 0.095], 0.05, glove, fist, 0.042);
    this.rod([side * -0.18, 0.025, 0.095], [side * -0.235, -0.06, 0.05], 0.042, glove, fist, 0.038);
    this.rod([side * -0.23, -0.055, 0.055], [side * -0.255, -0.075, -0.06], 0.038, glove, fist, 0.034);
    this.rod([side * -0.255, -0.075, -0.05], [side * -0.24, 0.0, -0.11], 0.034, glove, fist, 0.028);
    // The wrist and the forearm follow it down without turning.
    this.rod([0, 0.07, 0.12], [side * 0.06, -0.06, 0.42], 0.12, cuff, arm, 0.15);
    this.rod([side * 0.05, -0.04, 0.38], [side * 0.22, -0.75, 1.5], 0.14, sleeve, arm, 0.2);
  }

  // --- the two motorcycles

  /** The PRB's 750: black instruments inside a painted fairing, switches to the left, radio to the right. */
  private buildPolice(): { needle: THREE.Group; max: number } {
    const outline: [number, number][] = [[2.24, -0.7], [2.24, 0.5], [2.08, 0.72], [1.16, 0.78], [1.0, 0.95], [0, 0.99]];
    this.panel(outline.map(([x, y]): [number, number] => [x * 1.025, y < 0 ? y : y + 0.035]), 0.1, ps1Material(this.paint), -0.2);
    this.panel(outline, 0.12, ps1Material(PLASTIC), -0.18);
    // The screen: seen through, with its edge catching the light. It never stops a click.
    const screen: [number, number][] = [[1.0, 0.94], [0.86, 1.13], [0.6, 1.2], [0, 1.215]];
    const glass = this.panel(screen, 0.01, new THREE.MeshBasicMaterial({ color: '#a8c4d0', transparent: true, opacity: 0.2, depthWrite: false }), -0.3);
    glass.raycast = () => {};
    const edge = [...screen, ...[...screen].reverse().slice(1).map(([x, y]): [number, number] => [-x, y])].map(([x, y]) => new THREE.Vector3(x, y, -0.29));
    const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, 'catmullrom', 0.2), 24, 0.009, 4), new THREE.MeshBasicMaterial({ color: '#dce8ec', transparent: true, opacity: 0.6 }));
    line.raycast = () => {};
    this.root.add(line);

    this.box(2.06, 0.82, 0.06, '#131211', 0, 0.47, -0.05, this.root);
    const speed = this.dial(-0.62, 0.5, 0.335, 240, 40, 'km/h', '#4a4844', this.root);
    const revs = this.dial(0.62, 0.5, 0.335, 11, 1, 'x1000 rpm', '#4a4844', this.root, 9.5);
    this.revs = revs;
    this.plate(this.gear.texture, 0.12, 0.12, 0, -0.235, 0.06, revs.pod);
    const tank = this.put(new THREE.Group(), 0, 0.72, 0.0, this.root);
    tank.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.08, 14).rotateX(Math.PI / 2), ps1Material('#4a4844')));
    this.face(0.155, halfFace('R', 'C', 'GASOLINA', false), halfFace('R', 'C', 'GASOLINA', true), tank);
    this.fuel = this.needle(0.11, tank);
    this.lamp('motor', 'MOTOR', '#ff5a3a', -0.115, 0.485, 0.22, 0.0, this.root);
    this.lamp('reserva', 'RESERV', '#ffb020', 0.115, 0.485, 0.22, 0.0, this.root);
    this.lamp('freio', 'FREIO', '#ffb020', -0.115, 0.395, 0.22, 0.0, this.root);
    this.lamp('fogo', 'FOGO', '#ff3a1a', 0.115, 0.395, 0.22, 0.0, this.root);
    this.lamp('esquerda', '◄', '#7cff8a', -0.115, 0.305, 0.22, 0.0, this.root);
    this.lamp('direita', '►', '#7cff8a', 0.115, 0.305, 0.22, 0.0, this.root);
    this.keyAt(0, 0.195, 0.02, this.root);

    // The switch panel, on the left of the fairing.
    const panel = this.put(new THREE.Group(), -1.64, 0.42, -0.02, this.root);
    this.box(1.1, 0.5, 0.02, '#191817', 0, 0.02, 0, panel);
    this.toggle('farol', 'FAROL', '#7cff8a', -0.43, -0.03, 2, 0.215, panel);
    this.toggle('giroflex', 'GIRO', '#6ab8ff', -0.215, -0.03, 2, 0.215, panel);
    this.toggle('sirene', 'SIREN', '#ffcf4a', 0, -0.03, 3, 0.215, panel);
    this.toggle('holofote', 'HOLOF', '#fff2b0', 0.215, -0.03, 2, 0.215, panel);
    this.box(0.18, 0.18, 0.06, '#8a1a12', 0.43, 0.04, 0.03, panel);
    this.icon('alerta', 0.17, '#ffd0c0', 0.43, 0.04, 0.066, panel);
    this.legend('ALERT', 0.195, 0.43, -0.18, 0.012, panel);
    this.target('alerta', 0.185, 0.4, 0.43, 0, 0.22, panel);

    this.buildRadio(this.put(new THREE.Group(), 1.64, 0.42, -0.02, this.root));

    // High bars pulled back to the rider, after the owner's photo of a patrol 750: low in front of the
    // fairing, then steeply up to the grips, with a rectangular mirror on a stalk from each housing.
    for (const side of [-1, 1] as const) {
      this.tube([[0, -0.1, 0.3], [side * 1.4, -0.09, 0.34], [side * 2.12, 0.1, 0.42], [side * 2.3, 0.44, 0.46], [side * 2.52, 0.62, 0.46]], 0.08, '#232220', this.bars);
      this.rod([side * 2.5, 0.7, 0.42], [side * 2.42, 0.9, 0.36], 0.026, '#232220', this.bars);
      const mirror = this.put(new THREE.Group(), side * 2.49, 0.99, 0.36, this.bars);
      mirror.rotation.z = side * -0.06;
      this.box(0.6, 0.27, 0.07, '#2c2b28', 0, 0, 0, mirror);
      this.glass(new THREE.PlaneGeometry(0.54, 0.21), side, 0.045, mirror);
      this.end(side, 2.38, 0.6, 0.46, '#4a3a2e', '#33291f', UNIFORM);
    }
    this.bars.add(this.hands);
    return speed;
  }

  /** The transceiver, in the car's likeness: clock and place on its display, the red key, the hand microphone. */
  private buildRadio(radio: THREE.Group): void {
    this.box(0.8, 0.52, 0.1, '#2c2b28', -0.15, 0.02, 0, radio);
    this.box(0.76, 0.48, 0.02, '#3a3834', -0.15, 0.02, 0.055, radio);
    this.box(0.71, 0.245, 0.01, '#0a0a09', -0.15, 0.12, 0.067, radio);
    this.plate(this.info.texture, 0.69, 0.21, -0.15, 0.12, 0.074, radio);
    const channel = new Label(72, 48, 'bold 38px Courier New, monospace', '#ff4a2a', '#1a0503');
    channel.set('02');
    this.plate(channel.texture, 0.17, 0.115, -0.41, -0.115, 0.07, radio);
    const bulb = (x: number): THREE.MeshBasicMaterial => {
      const material = new THREE.MeshBasicMaterial();
      this.put(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.01), material), x, -0.115, 0.07, radio);
      return material;
    };
    this.rx = bulb(-0.27);
    this.tx = bulb(-0.2);
    const key = new Label(180, 60, 'bold 38px Courier New, monospace', '#ffc0a8', '#7a2a1e');
    key.set('RÁDIO');
    this.box(0.38, 0.14, 0.05, '#7a2a1e', 0.03, -0.115, 0.07, radio);
    this.plate(key.texture, 0.36, 0.12, 0.03, -0.115, 0.1, radio);
    const mic = this.put(new THREE.Group(), 0.41, 0.06, 0.06, radio);
    mic.rotation.z = -0.08;
    this.box(0.18, 0.32, 0.1, '#0e0d0d', 0, 0, 0, mic);
    for (let slot = 0; slot < 4; slot += 1) this.box(0.11, 0.014, 0.01, '#4a4844', 0, 0.1 - slot * 0.035, 0.052, mic);
    for (let coil = 0; coil < 7; coil += 1) {
      const ring = this.put(new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.011, 4, 8), ps1Material('#0e0d0d')), 0.4 - coil * 0.035, -0.15 - Math.sin((coil / 6) * Math.PI) * 0.05, 0.08, radio);
      ring.rotation.y = 1.1;
    }
    this.target('radio', 1.06, 0.54, -0.02, 0.02, 0.2, radio);
    this.radio.position.set(1.5, 0.75, 0);
  }

  /**
   * The 125, after the owner's photo: a black housing on the chromed bars with two white dials, the
   * lamps between them and the key in the clamp's cover underneath, round mirrors on black stalks
   * and the nose of the painted tank. No orange indicators under the bars: the owner had them out.
   */
  private buildStreet(): { needle: THREE.Group; max: number } {
    const head = this.put(new THREE.Group(), 0, 0, 0, this.bars);
    this.box(0.86, 0.56, 0.12, BLACK, 0, 0.63, -0.02, head);
    const speed = this.dial(-0.44, 0.64, 0.295, 140, 20, 'km/h', BLACK, head, undefined, true);
    const revs = this.dial(0.44, 0.64, 0.295, 11, 1, 'x1000 rpm', BLACK, head, 9.5, true);
    this.revs = revs;
    this.plate(this.gear.texture, 0.11, 0.11, 0, -0.21, 0.06, revs.pod);
    this.lamp('esquerda', '◄', '#7cff8a', -0.056, 0.8, 0.105, 0.05, head);
    this.lamp('direita', '►', '#7cff8a', 0.056, 0.8, 0.105, 0.05, head);
    this.lamp('farol', 'FAROL', '#8ac8ff', 0, 0.69, 0.217, 0.05, head);
    this.lamp('reserva', 'RESERV', '#ffb020', 0, 0.58, 0.217, 0.05, head);
    this.target('farol', 0.24, 0.12, 0, 0.69, 0.17, head);
    this.box(0.36, 0.3, 0.1, BLACK, 0, 0.34, 0.02, head);
    const cover = this.box(0.44, 0.3, 0.16, '#141312', 0, 0.2, 0.16, head);
    cover.rotation.x = -0.25;
    this.keyAt(0, 0.23, 0.26, head);
    const tank = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), ps1Material(this.paint));
    tank.scale.set(0.8, 0.42, 0.6);
    this.put(tank, 0, -0.17, 0.95, this.root);
    for (const side of [1, -1] as const) {
      // Clutch and throttle cables, looping from the housings in behind the dials.
      this.tube([[side * 1.6, 0.5, 0.2], [side * 1.25, 0.68, 0.0], [side * 0.9, 0.5, -0.15], [side * 0.4, 0.25, -0.2]], 0.018, '#141312', head);
      this.tube([[0, 0.04, 0.1], [side * 0.5, 0.06, 0.12], [side * 1.0, 0.3, 0.2], [side * 1.6, 0.4, 0.3]], 0.072, CHROME, head);
      this.rod([side * 1.52, 0.45, 0.25], [side * 1.72, 1.0, 0.1], 0.024, BLACK, head);
      const mirror = this.put(new THREE.Group(), side * 1.78, 1.0, 0.1, head);
      mirror.add(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.185, 0.06, 18).rotateX(Math.PI / 2), ps1Material(BLACK)));
      this.glass(new THREE.CircleGeometry(0.178, 18), side, 0.04, mirror);
      this.end(side, 1.45, 0.4, 0.3, '#c99a72', '#c99a72', '#f2d24a');
    }
    // The red engine cut-off, on top of the left housing.
    this.box(0.12, 0.07, 0.1, '#c8281e', -1.7, 0.57, 0.28, this.bars);
    this.bars.add(this.hands);
    this.radio.position.set(0, 1.05, 0);
    return speed;
  }

  // --- each frame

  /** Frames the strip for a window this wide; returns its height in CSS pixels. */
  fit(width: number): number {
    const height = Math.round(Math.max(MIN_UNIT, Math.min(MAX_UNIT, width * UNIT_SHARE)) * (TOP - this.bottom));
    this.camera.aspect = width / height;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((TOP - this.bottom) / 2 / DISTANCE));
    this.camera.updateProjectionMatrix();
    this.look(0);
    return height;
  }

  private look(jolt: number): void {
    const middle = (TOP + this.bottom) / 2;
    const wobble = (): number => (Math.random() - 0.5) * jolt;
    this.camera.position.set(wobble(), middle + Math.sin(LOOK) * DISTANCE + wobble(), Math.cos(LOOK) * DISTANCE);
    this.camera.lookAt(0, middle, 0);
    this.camera.updateMatrixWorld();
  }

  radioOnScreen(): THREE.Vector3 {
    return this.radio.getWorldPosition(new THREE.Vector3()).project(this.camera);
  }

  /** The hands at the controls: the throttle twisted, the brake and the clutch pulled with two fingers. */
  private work(bike: BikeState, state: DashState, dt: number): void {
    if (this.lastGear && state.gear !== this.lastGear && bike.aboard && state.ignition) this.clutch = CLUTCH;
    this.lastGear = state.gear;
    this.clutch = Math.max(0, this.clutch - dt);
    // Off the throttle while the clutch is in, as one does.
    const twist = this.twist.to(bike.throttle * (this.clutch > 0 ? 0.25 : 1), dt);
    for (const grip of this.grips) {
      const right = grip.side > 0;
      const wanted = !bike.aboard ? 0 : right ? Math.max(Math.min(1, bike.brake), state.handbrake ? 1 : 0) : this.clutch > 0 ? 1 : 0;
      // The fingers go out first and only then pull; they let go of the lever before closing again.
      grip.reach = toward(grip.reach, wanted > 0.02 || grip.pull > 0.1 ? 1 : 0, dt * 11);
      grip.pull = toward(grip.pull, grip.reach > 0.7 ? 0.35 * Math.sign(wanted) + 0.65 * wanted : 0, dt * 9);
      grip.lever.rotation.y = -grip.side * LEVER * grip.pull;
      for (const { near, far } of grip.fingers) {
        const joint = (n: 0 | 1): number => THREE.MathUtils.lerp(CLOSED[n], THREE.MathUtils.lerp(OUT[n], PULLING[n], grip.pull), grip.reach);
        near.rotation.x = joint(0);
        far.rotation.x = joint(1);
      }
      if (right) {
        grip.rubber.rotation.x = grip.fist.rotation.x = twist * TWIST;
        grip.arm.position.set(0, -0.08 * twist, -0.02 * twist);
      }
    }
  }

  update(state: DashState, dt: number, calling: boolean): void {
    const bike = state.bike;
    if (!bike) return;
    // Small corrections at speed show too; a full lock stays in the strip.
    const turn = this.turn.to(Math.tanh(state.steer * 7), dt);
    this.bars.rotation.set(0, turn * 0.2, turn * 0.06);
    // The body: down on the tank the instruments come closer, back on the seat they fall away; and
    // the front wheel coming up brings them with it.
    // (The 125's key rests on the foot of the screen: going back, it only gets smaller.)
    const drop = this.kind === 'police' ? 0.05 : 0;
    this.root.position.y = (bike.lean > 0 ? 0.04 : drop) * bike.lean + Math.min(0.12, bike.pitch * 0.25);
    this.root.scale.setScalar(1 + bike.lean * 0.05);
    this.hands.visible = bike.aboard;
    this.work(bike, state, dt);

    this.speed.needle.rotation.z = needleAngle(state.kmh, this.speed.max);
    if (this.revs) this.revs.needle.rotation.z = needleAngle(state.rpm / 1000, this.revs.max);
    const fuel = state.tank > 0 ? state.fuel / state.tank : 0;
    if (this.fuel) this.fuel.rotation.z = 0.9 - fuel * 1.8;
    this.gear.set(state.gear);
    this.ignitionKey.rotation.z = state.ignition ? -Math.PI / 2 : 0;

    const on: Record<string, boolean> = {
      motor: state.health < 0.5 || state.heat > 0.5,
      reserva: fuel < 0.15,
      freio: state.handbrake,
      fogo: state.burning || state.fuelLeak,
      farol: state.lamps,
      esquerda: state.left,
      direita: state.right,
      'botao◄': state.left,
      'botao►': state.right,
    };
    for (const [name, lamp] of Object.entries(this.lamps)) lamp.label.set(lamp.text, on[name] ? lamp.color : UNLIT);
    const shine: Record<string, boolean> = { farol: state.lamps, giroflex: state.giroflex, sirene: state.giroflex && state.sirenTone > 0, holofote: state.searchlight, alerta: state.hazard };
    for (const [name, icon] of Object.entries(this.icons)) {
      const lit = shine[name] ?? false;
      if (icon.lit !== lit) icon.paint(lit);
      icon.lit = lit;
    }
    const level: Record<string, number> = { farol: state.lamps ? 1 : 0, giroflex: state.giroflex ? 1 : 0, sirene: state.sirenTone, holofote: state.searchlight ? 1 : 0 };
    for (const [name, { pivot, positions }] of Object.entries(this.switches)) pivot.rotation.x = 0.55 - (Math.min(positions - 1, level[name] ?? 0) / (positions - 1)) * 1.1;

    // Only the clock and the place fit here: the unit and the shift's count stay out.
    this.info.set(state.info.replace(/^VTR \S+\s+/, '').replace(/ \([^)]*\)/, '').replace(/ · (subida|descida) \d+%/, ''));
    if (state.radioLine !== this.lastRadio) {
      if (state.radioLine) this.heard = 2;
      this.lastRadio = state.radioLine;
    }
    this.heard = Math.max(0, this.heard - dt);
    this.rx?.color.set(this.heard > 0 && Math.floor(this.heard * 8) % 2 === 0 ? '#5aff5a' : '#173a17');
    this.tx?.color.set(calling ? '#ff3a2a' : '#3a1410');

    if (state.night !== this.night) {
      this.night = state.night;
      for (const { mesh, day, night } of this.faces) (mesh.material as THREE.MeshBasicMaterial).map = state.night ? night : day;
      this.ambient.intensity = state.night ? 0.5 : 1.7;
      this.sun.intensity = state.night ? 0.25 : 1.6;
    }
    this.shake = Math.max(this.shake * Math.exp(-6 * dt), state.jolt);
    this.look(this.shake * this.shake * 0.025);
  }
}
