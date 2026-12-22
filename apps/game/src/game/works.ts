import * as THREE from 'three';
import { flatMaterial, onLand, ps1Material } from '../render/ps1';
import type { Track } from '../world/track';
import { Base, CELL, COLUMNS, DOOR_COST, DOOR_HEIGHT, DOOR_WIDTH, FROM_EDGE, ITEMS, WALL, WINDOW, windowSash, ZONES, type Foreman, type ItemKind, type Zone } from './base';
import type { VehicleKind } from './car';
import type { Vehicle } from './vehicle';
import { Walker } from './walker';

/**
 * The works at the post (owner, 21/12: "a construção no brasil é de alvenaria"): what is ordered at
 * the PC, or marked out on the ground, is built by masons and brought by lorries, by the game's
 * clock, whether or not anyone watches.
 *
 * - The masons come in their van, the ladder and a barrow on its roof, from 7:00 to 16:20.
 * - A lorry backs into the material yard, a fixed place beside the lot; two hands with two barrows
 *   stack the bricks, heap the sand and the gravel and pile the bags of cement. The masons fetch
 *   it from there.
 * - Slab, walls course by course, roof; then the doors and windows, which come by lorry too;
 *   then the plaster and the paint. Scaffolding stands along the walls once they are out of reach
 *   from the ground, and goes as each stretch is painted; nobody brings it (owner, 21/12).
 * - Equipment comes in a box van with two delivery men in blue caps and a hand truck.
 *
 * The clock decides everything (`step`): every trip and every load has its length in seconds of
 * the game, and a skipped hour just settles it. Vehicles and people are only drawn where that
 * has got to (`show`), and only with the player near.
 */

/** Seconds of play in an hour of the game (game/sky.ts: 0.01 h a second). */
const HOUR = 100;
const OPENS = 7;
/** Seconds to clear up the tools and load the van. */
const PACKING = 35;
/** The masons drive off at 16:20 every day (owner, 21/12): they down tools in time to pack. */
const LEAVES = 16 + 20 / 60;
const CLOSES = LEAVES - PACKING / HOUR;
/** Nothing sets off for the post after this: whatever comes has gone again by the time they do. */
const LAST_TRIP = 15;
/** Seconds a van waits for its way to be cleared before it squeezes by. */
const PATIENCE = 45;
/** From the order to the first van, h. */
const LEAD = 0.35;
/** The player this near sees it, m. */
const NEAR = 260;
/** How far down the road the vans come from and go to, m. */
const REACH = 300;

/** Shares of the labour at which each stage ends. */
const STAGE = { slab: 0.12, walls: 0.55, roof: 0.75, frames: 0.85 };
const COURSES = 14;
/** The scaffold's boards: how high, and how far from the wall their middle is, m. */
const BOARDS = 1.2;
const BOARDS_OFF = 0.62;

interface Spot {
  /** Metres along the road from the post's door, and out from the road's edge. */
  a: number;
  o: number;
}

/**
 * The headquarters as a site: in the lot's squares, though in front of the lot and off its grid.
 * Its walls are where the finished building's are (-9 to 9 along, 20.5 to 28.5 out).
 */
export const SEDE_SITE = { i: 7.5, j: -5.25, along: 9, out: 4, door: 'o11.5,-5.25' } as const;
export const SEDE_COST = ZONES.sede.perCell * SEDE_SITE.along * SEDE_SITE.out;

interface Site {
  kind: Zone;
  i: number;
  j: number;
  along: number;
  out: number;
  doors: string[];
  cost: number;
  /** Hours of labour put in, out of `need`. */
  done: number;
  need: number;
  /** Hours since the order, for the first van. */
  age: number;
  material: boolean;
  frames: boolean;
}

type Order = { age: number; cost: number } & ({ item: ItemKind; i: number; j: number; turned: boolean } | { door: string });

export interface WorksSave {
  sites: Site[];
  orders: Order[];
  stock: number;
}

/** What the works need from the game round them. */
export interface Host {
  scene: THREE.Scene;
  track: Track;
  base: Base;
  /** The headquarters stand (nobody walks through them). */
  full(): boolean;
  /** The masons have finished the headquarters. */
  raised(): void;
  vehicle(kind: VehicleKind, color: string, accent?: string): Vehicle;
  patrol(): Vehicle;
  /** Someone on foot joins or leaves the game's people. */
  enter(walker: Walker): void;
  leave(walker: Walker): void;
  /** Something of the player's stands in the way at this spot. */
  blocked(x: number, z: number): boolean;
  say(text: string): void;
  /** The post changed: worth saving. */
  changed(): void;
}

// --- the ways in and out

interface Sample {
  x: number;
  z: number;
  heading: number;
  back: boolean;
  /** Seconds from setting off, and the speed there. */
  t: number;
  v: number;
}

/** The lane behind the building, and where the vans leave the road and join it again. */
const LANE = 30.5;
const GATE_IN: Spot = { a: -20, o: -0.8 };
const GATE_OUT: Spot = { a: 17.5, o: -0.8 };
const WAY_IN: Spot[] = [GATE_IN, { a: -18, o: 2.5 }, { a: -17.5, o: 6 }, { a: -17.5, o: 24 }, { a: -16, o: 28.5 }, { a: -12.5, o: LANE }];
const WAY_OUT: Spot[] = [{ a: 8, o: LANE }, { a: 12.2, o: 29.5 }, { a: 13.1, o: 25.5 }, { a: 13.1, o: 4 }, { a: 15, o: 0.2 }, GATE_OUT];

/** The material yard beside the lot, and what stands where in it. */
const YARD = { a: [-41, -25], o: [20, 37] } as const;
const TRUCK_BAY: Spot = { a: -28.4, o: LANE };
const VAN_BAY: Spot = { a: -27.8, o: 25.6 };
const TAIL: Spot = { a: -33.7, o: LANE };
const STORE = {
  sand: { a: -38.4, o: 35 },
  gravel: { a: -38.4, o: 31.4 },
  brick: { a: -38.2, o: 27.6 },
  cement: { a: -38.2, o: 23.2 },
  frames: { a: -32, o: 21.2 },
} as const;
type Goods = keyof typeof STORE;

/** The rounds each of the lorry's two hands makes with his barrow. */
const ROUNDS: [Goods[], Goods[]] = [
  ['brick', 'sand', 'brick', 'sand'],
  ['cement', 'gravel', 'cement', 'gravel'],
];

type RunKind = 'material' | 'frames' | 'delivery' | 'car';
interface Run {
  kind: RunKind;
  phase: 'in' | 'work' | 'out';
  /** Seconds into the phase. */
  t: number;
  orders: Order[];
  site: Site | null;
  way: Sample[];
  /** The jobs at the stop: when each starts, how long, and the walk of it. */
  jobs: Job[];
  /** Where the lorry's tail is when it has stopped. */
  tail: Spot;
}
interface Job {
  who: number;
  start: number;
  load: number;
  drop: number;
  /** Seconds to walk there. */
  walk: number;
  path: Spot[];
  goods: Goods | null;
  order: Order | null;
  done: boolean;
}

/** Someone of the works, drawn. */
interface Hand {
  walker: Walker;
  route: Spot[];
  goal: Spot | null;
  /** What he pushes or carries. */
  prop: THREE.Group | null;
  propKind: string;
  height: number;
  /** The mason's helper: going for material or bringing it. */
  loaded: boolean;
  pause: number;
  /** The wall piece whose scaffold he is on, or -1. */
  board: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));
const gapOf = (p: Spot, q: Spot): number => Math.hypot(p.a - q.a, p.o - q.o);
const lengthOf = (path: Spot[]): number => path.reduce((sum, p, n) => (n ? sum + gapOf(p, path[n - 1]!) : 0), 0);
function pointOn(path: Spot[], far: number): Spot {
  let left = Math.max(0, far);
  for (let n = 1; n < path.length; n += 1) {
    const step = gapOf(path[n - 1]!, path[n]!);
    if (left <= step && step > 0) return { a: lerp(path[n - 1]!.a, path[n]!.a, left / step), o: lerp(path[n - 1]!.o, path[n]!.o, left / step) };
    left -= step;
  }
  return path[path.length - 1]!;
}
/** The path without its last `cut` metres. */
function shortened(path: Spot[], cut: number): Spot[] {
  const keep = Math.max(0.1, lengthOf(path) - cut);
  const out: Spot[] = [path[0]!];
  let gone = 0;
  for (let n = 1; n < path.length; n += 1) {
    gone += gapOf(path[n - 1]!, path[n]!);
    if (gone >= keep) break;
    out.push(path[n]!);
  }
  out.push(pointOn(path, keep));
  return out;
}

/** Hours of labour for a room: a small one takes most of a day, a big garage two. */
function labour(kind: Zone, cells: number): number {
  const shell = ZONES[kind].shell;
  // The headquarters are the big one: two days of work.
  if (kind === 'sede') return 16;
  if (kind === 'corredor') return 1.2 + cells * 0.3;
  if (shell === 'room') return 2.5 + cells * 0.3;
  if (shell === 'open') return 2 + cells * 0.24;
  return shell === 'fence' ? 1.4 + cells * 0.09 : 2 + cells * 0.3;
}

// --- textures

let brickMaterial: THREE.MeshLambertMaterial | null = null;
/** Hollow clay bricks in courses of 20 cm, half a brick staggered, grey mortar. */
function brick(): THREE.MeshLambertMaterial {
  if (brickMaterial) return brickMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#a89c8c';
  g.fillRect(0, 0, 32, 32);
  const tones = ['#b5593a', '#c06a46', '#a84e32', '#bc6340'];
  for (let course = 0; course < 2; course += 1) {
    for (let n = -1; n < 2; n += 1) {
      g.fillStyle = tones[(course * 2 + n + 4) % 4]!;
      g.fillRect(n * 16 + course * 8 + 1, course * 16 + 2, 14, 13);
    }
    g.fillStyle = tones[(course * 2 + 5) % 4]!;
    if (course) g.fillRect(25, 18, 7, 13);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  brickMaterial = ps1Material('#ffffff');
  brickMaterial.map = map;
  return brickMaterial;
}
/** A box whose bricks keep their size and line up with the courses, whatever its own size. */
function brickBox(w: number, h: number, d: number, y: number): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  for (let n = 0; n < at.count; n += 1) {
    const flat = Math.abs(normal.getY(n)) > 0.5;
    const side = Math.abs(normal.getX(n)) > 0.5 || flat ? at.getZ(n) : at.getX(n);
    uv.setXY(n, side / 0.8, flat ? at.getX(n) / 0.4 : (at.getY(n) + h / 2 + y) / 0.4);
  }
  return geometry;
}
const tones = new Map<string, THREE.MeshLambertMaterial>();
/** One material a colour for everything of the works. */
function tone(color: string): THREE.MeshLambertMaterial {
  let material = tones.get(color);
  if (!material) tones.set(color, (material = ps1Material(color)));
  return material;
}
function part(parent: THREE.Object3D, w: number, h: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tone(color));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function free(object: THREE.Object3D): void {
  object.removeFromParent();
  object.traverse((one) => (one as THREE.Mesh).geometry?.dispose());
}

// --- the things they use

/** A mason's barrow, its handles towards -z; `load` heaped in the tray. */
function barrow(load: Goods | null): THREE.Group {
  const group = new THREE.Group();
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 10).rotateZ(Math.PI / 2), tone('#1c1c1c'));
  wheel.position.set(0, 0.2, 0.62);
  group.add(wheel);
  part(group, 0.62, 0.07, 0.8, '#3f6f8a', 0, 0.42, 0.12);
  for (const side of [-1, 1]) {
    part(group, 0.05, 0.24, 0.86, '#4d83a2', side * 0.33, 0.55, 0.12);
    part(group, 0.05, 0.05, 1.5, '#8a6a44', side * 0.27, 0.42, -0.2);
    part(group, 0.05, 0.4, 0.05, '#2a2a2a', side * 0.27, 0.2, -0.25);
  }
  for (const end of [-0.3, 0.55]) part(group, 0.66, 0.24, 0.05, '#4d83a2', 0, 0.55, end);
  if (load === 'sand' || load === 'gravel') {
    const heap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 7), tone(load === 'sand' ? '#d6b673' : '#8d8f92'));
    heap.position.set(0, 0.72, 0.12);
    group.add(heap);
  } else if (load === 'brick') {
    for (let n = 0; n < 6; n += 1) part(group, 0.26, 0.18, 0.2, n % 2 ? '#c06a46' : '#a84e32', (n % 2 ? 1 : -1) * 0.14, 0.58 + Math.floor(n / 4) * 0.19, -0.12 + (Math.floor(n / 2) % 2) * 0.28);
  } else if (load === 'cement') {
    for (let n = 0; n < 2; n += 1) part(group, 0.5, 0.15, 0.7, n ? '#c9c2ae' : '#b7b09c', 0, 0.55 + n * 0.16, 0.12);
  }
  return group;
}

/** A hand truck, tipped back under its cardboard box, or empty. */
function handTruck(box: number): THREE.Group {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8).rotateZ(Math.PI / 2), tone('#1c1c1c'));
    wheel.position.set(side * 0.24, 0.13, 0.3);
    group.add(wheel);
    const rail = part(group, 0.05, 1.3, 0.05, '#c8382a', side * 0.18, 0.78, 0.02);
    rail.rotation.x = -0.4;
  }
  for (const [y, z] of [[1.3, -0.2], [0.75, 0.04]] as const) part(group, 0.4, 0.05, 0.05, '#c8382a', 0, y, z);
  part(group, 0.46, 0.04, 0.3, '#8a8c88', 0, 0.16, 0.42);
  if (box) {
    const crate = new THREE.Group();
    crate.position.set(0, 0.2, 0.36);
    crate.rotation.x = -0.4;
    group.add(crate);
    part(crate, 0.7 * box, 0.95 * box, 0.55, '#b98d5a', 0, 0.48 * box, 0.2);
    part(crate, 0.72 * box, 0.08, 0.57, '#d9c08a', 0, 0.5 * box, 0.2);
    part(crate, 0.1, 0.96 * box, 0.57, '#d9c08a', 0, 0.48 * box, 0.2);
  }
  return group;
}

/** A window or a door leaf carried under the arm, or leaning in the yard. */
function frameOf(kind: 'door' | 'window'): THREE.Group {
  const group = new THREE.Group();
  if (kind === 'door') {
    part(group, 0.06, 2.0, 0.9, '#7a5232', 0, 1.0, 0);
    part(group, 0.08, 0.7, 0.6, '#8c6240', 0, 1.45, 0);
    part(group, 0.08, 0.6, 0.6, '#8c6240', 0, 0.55, 0);
  } else {
    part(group, 0.05, 0.95, 1.15, '#3e4a50', 0, 0.5, 0);
    for (const z of [-0.28, 0.28]) part(group, 0.07, 0.8, 0.46, '#5f8794', 0, 0.5, z);
  }
  return group;
}

function ladder(length: number): THREE.Group {
  const group = new THREE.Group();
  for (const side of [-1, 1]) part(group, 0.06, 0.07, length, '#c49a5c', side * 0.2, 0, 0);
  for (let z = -length / 2 + 0.2; z < length / 2; z += 0.32) part(group, 0.4, 0.04, 0.05, '#a87f48', 0, 0, z);
  return group;
}

/** Hats: the masons' straw or cloth, the delivery men's blue caps. */
function hat(walker: Walker, style: 'straw' | 'cap', color: string): void {
  const head = walker.figure.children[0]!;
  if (style === 'straw') {
    part(head, 0.52, 0.03, 0.52, color, 0, 0.3, 0);
    part(head, 0.31, 0.13, 0.31, color, 0, 0.37, 0);
    return;
  }
  part(head, 0.32, 0.14, 0.33, color, 0, 0.34, -0.005);
  part(head, 0.27, 0.03, 0.18, color, 0, 0.29, 0.23);
}

export class Works implements Foreman {
  sites: Site[] = [];
  orders: Order[] = [];
  /** How full the material yard is, 0 to 1. */
  stock = 0;
  private crew: { phase: 'off' | 'in' | 'here' | 'packing' | 'out'; t: number } = { phase: 'off', t: 0 };
  private run: Run | null = null;
  private last: number | null = null;
  private hour = 12;
  private near = false;
  private held = 0;
  /** Vans standing still for something in their way. */
  private readonly stuck = new Set<Vehicle>();
  /** Seconds since the player was asked to clear the way. */
  private asked = 99;
  private time = 0;
  /** Seconds since the clock last jumped (sleep, a meal). */
  private jumped = 99;

  private readonly vanWays: { in: Sample[]; out: Sample[] };
  private readonly truckOut: Sample[];
  private van: Vehicle | null = null;
  private vanRack: THREE.Group | null = null;
  private lorry: Vehicle | null = null;
  private lorryLoad: THREE.Object3D[] = [];
  private lorryFor: Run | null = null;
  private readonly masons: Hand[] = [];
  private readonly movers: Hand[] = [];
  private readonly drawn = new Map<Site, { group: THREE.Group; key: string; roof: THREE.MeshLambertMaterial }>();
  private readonly heaps = new THREE.Group();
  private heapsKey = '';

  constructor(private readonly host: Host) {
    this.vanWays = {
      in: this.way(true, [...WAY_IN, { a: -6, o: LANE }], [{ a: -6, o: LANE }, { a: -14, o: LANE - 0.2 }, { a: -20, o: 27.2 }, { a: -24, o: VAN_BAY.o }, VAN_BAY]),
      out: this.way(false, [VAN_BAY, { a: -23, o: 26 }, { a: -18, o: 29.4 }, { a: -13, o: LANE }, ...WAY_OUT]),
    };
    this.truckOut = this.way(false, [TRUCK_BAY, { a: -12, o: LANE }, ...WAY_OUT]);
    this.layYard();
    host.scene.add(this.heaps);
  }

  // --- the post's frame

  private world(p: Spot): { x: number; z: number } {
    return this.host.base.spot((p.a + COLUMNS) / 2, (p.o - FROM_EDGE) / 2);
  }

  private walk(from: Spot, to: Spot): Spot[] {
    const square = (p: Spot): [number, number] => [(p.a + COLUMNS) / 2, (p.o - FROM_EDGE) / 2];
    // Nobody goes through the headquarters.
    // While it goes up, only its inside: they work along its walls.
    const rising = !!this.sedeWalls;
    const shut = (i: number, j: number): boolean =>
      this.host.full() ? i >= 7 && i <= 16 && j >= -6 && j <= -2 : rising && i >= 8 && i <= 15 && j >= -5 && j <= -3;
    return this.host.base.path(square(from), square(to), shut).map(([i, j]) => ({ a: i * 2 - COLUMNS, o: j * 2 + FROM_EDGE }));
  }

  /** The drive of a van, every quarter of a metre: from the road (or the bay) to where it stops, and any backing after. */
  private way(inward: boolean, ahead: Spot[], back: Spot[] = []): Sample[] {
    const { track } = this.host;
    const out: Sample[] = [];
    const limits: number[] = [];
    const road = (gate: Spot, s: number): void => {
      const spot = this.world(gate);
      const at = track.locate(spot.x, spot.z);
      const side = at.lateral >= 0 ? 1 : -1;
      const index = track.along(at.index, side * s, 30);
      const blend = Math.min(1, Math.abs(s) / 40);
      const p = track.offset(index, at.lateral * (1 - blend) + side * 1.75 * blend);
      out.push({ x: p.x, z: p.z, heading: track.heading(index) + (side > 0 ? 0 : Math.PI), back: false, t: 0, v: 0 });
      limits.push(17);
    };
    const drive = (corners: Spot[], reverse: boolean): void => {
      // Corners cut round, then a sample every quarter metre.
      let points = corners;
      for (let pass = 0; pass < 3; pass += 1) {
        const next: Spot[] = [points[0]!];
        for (let n = 0; n < points.length - 1; n += 1) {
          const [p, q] = [points[n]!, points[n + 1]!];
          if (n) next.push({ a: lerp(p.a, q.a, 0.25), o: lerp(p.o, q.o, 0.25) });
          if (n < points.length - 2) next.push({ a: lerp(p.a, q.a, 0.75), o: lerp(p.o, q.o, 0.75) });
        }
        next.push(points[points.length - 1]!);
        points = next;
      }
      const length = lengthOf(points);
      for (let s = 0; s <= length; s += 0.25) {
        const here = this.world(pointOn(points, s));
        const a = this.world(pointOn(points, Math.max(0, s - 0.8)));
        const b = this.world(pointOn(points, Math.min(length, s + 0.8)));
        out.push({ ...here, heading: Math.atan2(b.x - a.x, b.z - a.z) + (reverse ? Math.PI : 0), back: reverse, t: 0, v: 0 });
        limits.push(reverse ? 1.7 : 3.4);
      }
      // It stops before it backs, and at the end.
      if (inward) limits[limits.length - 1] = 0;
    };
    if (inward) for (let s = -REACH; s < 0; s += 2) road(GATE_IN, s);
    if (!inward) limits.push();
    drive(ahead, false);
    if (back.length) drive(back, true);
    if (!inward) {
      for (let s = 2; s <= REACH; s += 2) road(GATE_OUT, s);
      limits[0] = 0;
    }
    // Speeds it can brake and pull away for, then the time at every sample.
    const step = (n: number): number => Math.hypot(out[n]!.x - out[n - 1]!.x, out[n]!.z - out[n - 1]!.z);
    for (let n = 1; n < out.length; n += 1) limits[n] = Math.min(limits[n]!, Math.sqrt(limits[n - 1]! ** 2 + 2 * 1.5 * step(n)));
    for (let n = out.length - 2; n >= 0; n -= 1) limits[n] = Math.min(limits[n]!, Math.sqrt(limits[n + 1]! ** 2 + 2 * 1.5 * step(n + 1)));
    let t = 0;
    out.forEach((sample, n) => {
      if (n) t += step(n) / Math.max(0.35, (limits[n]! + limits[n - 1]!) / 2);
      sample.t = t;
      sample.v = limits[n]!;
    });
    return out;
  }

  private static lasts(way: Sample[]): number {
    return way[way.length - 1]!.t;
  }

  // --- orders (Foreman)

  private costOf(kind: Zone, along: number, out: number): number {
    return ZONES[kind].perCell * along * out;
  }

  room(kind: Zone, i: number, j: number, along: number, out: number, doors: string[] = []): string {
    const { base } = this.host;
    const no = base.refuseRoom(kind, i, j, along, out);
    if (no) return no;
    const cost = this.costOf(kind, along, out) + doors.length * DOOR_COST;
    if (base.budget < cost) return `Verba insuficiente: ${ZONES[kind].name} custa Cr$ ${cost} mil.`;
    base.budget -= cost;
    this.sites.push({ kind, i, j, along, out, doors: [...doors], cost, done: 0, need: labour(kind, along * out), age: 0, material: false, frames: false });
    const spec = ZONES[kind];
    const hint = spec.shell === 'room' && kind !== 'corredor' && !doors.length ? ' Marque a porta (aba Passagens) antes de subirem as paredes.' : '';
    return `${spec.name}: obra aprovada, Cr$ ${cost} mil. ${this.when(this.sites.length > 1)}${hint}`;
  }

  /** The headquarters ordered: paid now, raised like any other room. */
  sede(): string {
    const { base } = this.host;
    if (this.host.full() || this.sedeSite) return 'A sede já está encaminhada.';
    if (base.budget < SEDE_COST) return `Verba insuficiente: a sede custa Cr$ ${SEDE_COST} mil.`;
    base.budget -= SEDE_COST;
    const { i, j, along, out, door } = SEDE_SITE;
    this.sites.push({ kind: 'sede', i, j, along, out, doors: [door], cost: SEDE_COST, done: 0, need: labour('sede', along * out), age: 0, material: false, frames: false });
    return `Sede: obra aprovada, Cr$ ${SEDE_COST} mil. ${this.when(this.sites.length > 1)}`;
  }

  private get sedeSite(): Site | null {
    return this.sites.find((site) => site.kind === 'sede') ?? null;
  }
  /** The headquarters' walls are going up: nobody on foot goes through them. */
  get sedeWalls(): boolean {
    const site = this.sedeSite;
    return !!site && site.done / site.need > STAGE.slab;
  }

  /** What to expect after an order. */
  private when(queued: boolean): string {
    if (queued) return 'Entrou na fila dos pedreiros.';
    return this.hour >= OPENS && this.hour < LAST_TRIP - LEAD ? 'Os pedreiros já vêm.' : 'Os pedreiros vêm às 7 da manhã.';
  }

  door(key: string): string {
    const { base } = this.host;
    const no = base.refuseDoor(key);
    if (no) return no;
    const site = this.siteOn(key);
    if (site) {
      if (site.doors.includes(key)) return 'Já tem porta aí na planta.';
      if (site.done / site.need > STAGE.slab) return 'As paredes já estão subindo: peça a porta quando o cômodo ficar pronto.';
      site.doors.push(key);
      site.cost += DOOR_COST;
      base.budget -= DOOR_COST;
      return `Porta marcada na planta. Verba: Cr$ ${base.budget} mil.`;
    }
    if (this.orders.some((one) => 'door' in one && one.door === key)) return 'Essa porta já está a caminho.';
    base.budget -= DOOR_COST;
    this.orders.push({ age: 0, cost: DOOR_COST, door: key });
    return `Porta encomendada, vem no caminhão. Verba: Cr$ ${base.budget} mil.`;
  }

  item(kind: ItemKind, i: number, j: number, turned: boolean): string {
    const { base } = this.host;
    const no = base.refuseItem(kind, i, j, turned);
    if (no) return no;
    const spec = ITEMS[kind];
    base.budget -= spec.cost;
    this.orders.push({ age: 0, cost: spec.cost, item: kind, i, j, turned });
    const day = this.hour >= OPENS && this.hour < LAST_TRIP - LEAD;
    return `${spec.name}: pedido feito, Cr$ ${spec.cost} mil. ${kind === 'vagaReserva' ? 'A viatura vem rodando' : 'Vem no caminhão de entrega'}${day ? '' : ' amanhã, a partir das 7'}.`;
  }

  cancel(i: number, j: number): string | null {
    const { base } = this.host;
    const site = this.sites.find((one) => i >= one.i && i < one.i + one.along && j >= one.j && j < one.j + one.out);
    if (site) {
      const back = site.material || this.run?.site === site ? Math.round(site.cost / 2) : site.cost;
      base.budget += back;
      this.sites.splice(this.sites.indexOf(site), 1);
      this.undraw(site);
      return `${ZONES[site.kind].name}: obra cancelada, voltaram Cr$ ${back} mil.`;
    }
    const order = this.orders.find((one) => 'item' in one && i >= one.i && j >= one.j && i < one.i + this.sizeOf(one)[0] && j < one.j + this.sizeOf(one)[1]);
    if (!order) return null;
    this.orders.splice(this.orders.indexOf(order), 1);
    base.budget += order.cost;
    return `Pedido cancelado, voltaram Cr$ ${order.cost} mil.`;
  }

  private sizeOf(order: { item: ItemKind; turned: boolean }): [number, number] {
    const { w, d } = ITEMS[order.item];
    return order.turned ? [d, w] : [w, d];
  }

  taken(i: number, j: number, along: number, out: number): boolean {
    return this.sites.some((one) => i < one.i + one.along && one.i < i + along && j < one.j + one.out && one.j < j + out);
  }

  /** Ordered and not in its place yet: waiting, or on the van. */
  private get pending(): Order[] {
    return [...this.orders, ...(this.run?.jobs.length ? this.run.jobs.flatMap((job) => (job.order && !job.done ? [job.order] : [])) : (this.run?.orders ?? []))];
  }

  awaited(i: number, j: number, w: number, d: number): boolean {
    return this.pending.some((one) => 'item' in one && i < one.i + this.sizeOf(one)[0] && one.i < i + w && j < one.j + this.sizeOf(one)[1] && one.j < j + d);
  }

  /** For the PC: this item, ordered and on its way. */
  coming(kind: ItemKind, i: number, j: number): boolean {
    return this.pending.some((one) => 'item' in one && one.item === kind && one.i === i && one.j === j);
  }

  /** For the PC: how a room ordered at this place is getting on, or null. */
  progress(kind: Zone, i: number, j: number): string | null {
    const site = this.sites.find((one) => one.kind === kind && one.i === i && one.j === j);
    if (!site) return null;
    if (site !== this.sites[0]) return 'NA FILA';
    if (!site.done) return 'APROVADO';
    return `OBRA ${Math.min(99, Math.floor((site.done / site.need) * 100))}%`;
  }

  /** One line on the works, for the post's panel. */
  get summary(): string {
    const site = this.sites[0];
    const pending = this.pending.length;
    const parts: string[] = [];
    if (site) parts.push(`${ZONES[site.kind].name} ${Math.floor((site.done / site.need) * 100)}% (${this.stageOf(site)})${this.sites.length > 1 ? `, mais ${this.sites.length - 1} na fila` : ''}`);
    if (pending) parts.push(`${pending} ${pending > 1 ? 'entregas' : 'entrega'} a caminho`);
    return parts.join(' · ') || 'nenhuma';
  }

  private stageOf(site: Site): string {
    const f = site.done / site.need;
    if (this.crew.phase !== 'here') return this.hour >= OPENS && this.hour < CLOSES ? 'pedreiros a caminho' : 'pedreiros só às 7h';
    if (!site.material) return 'esperando o material';
    if (f < STAGE.slab) return 'contrapiso';
    if (ZONES[site.kind].shell === 'fence') return 'alambrado';
    if (f < STAGE.walls) return ZONES[site.kind].shell === 'none' ? 'colunas' : 'paredes';
    if (f < STAGE.roof) return 'telhado';
    if (!site.frames && this.openings(site).length) return 'esperando portas e janelas';
    return f < STAGE.frames ? 'portas e janelas' : 'reboco e pintura';
  }

  // --- the walls of a site

  /** The edges it raises itself: not a front left open, nor a wall that already stands. */
  private own(site: Site): string[] {
    const { shell } = ZONES[site.kind];
    if (shell === 'none') return [];
    return Base.ring(site.i, site.j, site.along, site.out).filter((key) => {
      const j = Number(key.slice(1).split(',')[1]);
      if (shell !== 'room' && key[0] === 'o' && j === site.j) return false;
      return !this.host.base.stands(key);
    });
  }

  private siteOn(key: string): Site | null {
    return this.sites.find((site) => ZONES[site.kind].shell !== 'fence' && this.own(site).includes(key)) ?? null;
  }

  planned(key: string): boolean {
    return this.siteOn(key) !== null;
  }

  wall(key: string): 'none' | 'wall' | 'gap' {
    for (const site of this.sites) {
      if (site.done / site.need <= STAGE.slab) continue;
      const own = this.own(site);
      const n = own.indexOf(key);
      if (n < 0) continue;
      if (site.doors.includes(key)) return 'gap';
      return this.heightOf(site, own.length, n) >= 0.6 ? 'wall' : 'none';
    }
    return 'none';
  }

  /** Two masons, half the ring each, course by course: how high piece `n` is. */
  private heightOf(site: Site, count: number, n: number): number {
    const p = clamp((site.done / site.need - STAGE.slab) / (STAGE.walls - STAGE.slab));
    const half = Math.ceil(count / 2);
    const [first, length] = n < half ? [0, half] : [half, count - half];
    const laid = p * COURSES * length;
    const course = Math.floor(laid / length);
    // One course to the right, the next back to the left.
    const turn = course % 2 ? length - 1 - (n - first) : n - first;
    return Math.min(COURSES, course + (turn < laid - course * length ? 1 : 0)) * (WALL / COURSES);
  }

  /** Coats on piece `n`: 0 bare, 1 plastered, 2 painted. Each mason does his half of the ring. */
  private coatsOf(site: Site, count: number, n: number): number {
    const coats = clamp((site.done / site.need - STAGE.frames) / (1 - STAGE.frames)) * 2;
    const half = Math.ceil(count / 2);
    const place = n < half ? n / half : (n - half) / Math.max(1, count - half);
    return coats >= 2 ? 2 : Math.floor(coats) + (coats % 1 > place + 0.5 / half ? 1 : 0);
  }

  /** Which pieces have scaffolding now: the wall past reach from the ground and not painted yet. */
  private scaffold(site: Site, own: string[]): boolean[] {
    const f = site.done / site.need;
    if (f <= STAGE.slab || ZONES[site.kind].shell === 'fence') return own.map(() => false);
    const foot = this.ladderSpot(site);
    const climbing = f > STAGE.walls - 0.03 && f < STAGE.roof;
    return own.map((key, n) => {
      if (this.heightOf(site, own.length, n) < BOARDS - 0.01 || this.coatsOf(site, own.length, n) >= 2) return false;
      // Not out in the vans' lane, nor before a doorway once people carry things in, nor where the ladder stands.
      if (key[0] === 'o' && (key.endsWith(',0') || (site.kind === 'sede' && key.endsWith(`,${site.j + site.out}`)))) return false;
      if (site.doors.includes(key) && f >= STAGE.roof) return false;
      return !(climbing && gapOf(this.edgeSpot(key, BOARDS_OFF, site), foot) < 1.3);
    });
  }

  /** Between two neighbouring pieces' scaffolds: the corner to turn, null straight on, or false if they do not meet. */
  private corner(site: Site, one: string, other: string): Spot | null | false {
    const [p, q] = [this.edgeSpot(one, BOARDS_OFF, site), this.edgeSpot(other, BOARDS_OFF, site)];
    if (one[0] === other[0]) return gapOf(p, q) < CELL + 0.1 ? null : false;
    const [side, front] = one[0] === 'a' ? [p, q] : [q, p];
    const turn = { a: side.a, o: front.o };
    // Only round the outside of a corner: both ends reach past the wall.
    return Math.abs(gapOf(turn, side) - (CELL / 2 + BOARDS_OFF)) < 0.1 && Math.abs(gapOf(turn, front) - (CELL / 2 + BOARDS_OFF)) < 0.1 ? turn : false;
  }

  /** Doors and windows that come by lorry; the pump for a pump bay. */
  private openings(site: Site): { key: string; kind: 'door' | 'window' }[] {
    if (site.kind === 'bomba') return [{ key: '', kind: 'door' }];
    const { base } = this.host;
    return this.own(site).flatMap((key): { key: string; kind: 'door' | 'window' }[] =>
      site.doors.includes(key) ? [{ key, kind: 'door' }] : base.windowed(site.kind, site.j, site.out, key) ? [{ key, kind: 'window' }] : [],
    );
  }

  // --- the clock

  /** After a load: time went by, but not for the works. */
  settle(hour: number): void {
    this.last = this.hour = hour;
  }

  /** Each frame: the works move on by the game's clock, and what can be seen of them is drawn. */
  update(dt: number, hour: number, who: { x: number; z: number }): void {
    const passed = this.last === null ? 0 : (hour - this.last + 24) % 24;
    this.hour = this.last ?? hour;
    this.last = hour;
    this.time += dt;
    this.asked += dt;
    this.jumped = passed < 0.02 ? this.jumped + dt : 0;
    const centre = this.host.base.centre;
    this.near = Math.hypot(centre.x - who.x, centre.z - who.z) < NEAR;
    // A long skip (sleep, a meal) in small steps, so everything happens in its order.
    for (let left = passed; left > 1e-9; left -= 0.01) {
      const h = Math.min(0.01, left);
      this.hour = (this.hour + h) % 24;
      this.step(h, passed < 0.02);
    }
    this.hour = hour;
    this.show(dt);
  }

  private step(h: number, live: boolean): void {
    const seconds = h * HOUR;
    const open = this.hour >= OPENS && this.hour < CLOSES;
    const early = this.hour >= OPENS && this.hour < LAST_TRIP;
    for (const site of this.sites) site.age += h;
    for (const order of this.orders) order.age += h;
    // The van: in for the day's work, home when it closes or there is none left.
    const crew = this.crew;
    const site = this.sites[0];
    if (crew.phase === 'off') {
      if (early && site && site.age >= LEAD) this.turn('in');
    } else if (crew.phase === 'in') {
      if (!this.waits(this.van, live, seconds)) crew.t += seconds;
      if (crew.t >= Works.lasts(this.vanWays.in)) this.turn('here');
    } else if (crew.phase === 'here') {
      if (!open || (!site && !this.run)) this.turn('packing');
    } else if (crew.phase === 'packing') {
      crew.t += seconds;
      if (crew.t >= PACKING) this.turn('out');
    } else {
      if (!this.waits(this.van, live, seconds)) crew.t += seconds;
      if (crew.t >= Works.lasts(this.vanWays.out)) this.turn('off');
    }
    // One lorry at a time: the site's material first, then its frames, then what was bought.
    if (!this.run && early) this.dispatch();
    if (this.run) this.drive(this.run, seconds, live);
    // The labour itself.
    if (site && crew.phase === 'here' && open && site.material) {
      const waiting = !site.frames && this.openings(site).length > 0;
      const stop = waiting ? site.need * STAGE.roof : site.need;
      const before = site.done;
      site.done = Math.min(stop, site.done + h);
      this.stock = Math.max(0.08, this.stock - ((site.done - before) / site.need) * 0.85);
      if (site.done >= site.need) this.finish(site);
    }
  }

  private turn(phase: Works['crew']['phase']): void {
    this.crew = { phase, t: 0 };
    this.held = 0;
  }

  private dispatch(): void {
    const site = this.sites[0];
    const start = (kind: RunKind, way: Sample[], tail: Spot, orders: Order[] = [], at: Site | null = null): void => {
      this.run = { kind, phase: 'in', t: 0, orders, site: at, way, jobs: [], tail };
    };
    const backed = (): Sample[] => this.way(true, [...WAY_IN, { a: -6, o: LANE }], [{ a: -6, o: LANE }, TRUCK_BAY]);
    if (site && this.crew.phase === 'here') {
      if (!site.material) return start('material', backed(), TAIL, [], site);
      // The frames set off so as to arrive about when the roof is on.
      if (!site.frames && this.openings(site).length && site.done / site.need > STAGE.roof - 0.8 / site.need) return start('frames', backed(), TAIL, [], site);
    }
    const ready = this.orders.filter((one) => one.age >= LEAD);
    const car = ready.find((one) => 'item' in one && one.item === 'vagaReserva');
    const first = ready[0];
    if (!first) return;
    if (car === first && 'item' in car) {
      const [w, d] = this.sizeOf(car);
      const bay: Spot = { a: (car.i + w / 2) * 2 - COLUMNS, o: (car.j + d / 2) * 2 + FROM_EDGE };
      this.orders.splice(this.orders.indexOf(car), 1);
      return start('car', this.way(true, [...WAY_IN, { a: bay.a + 6, o: LANE }], [{ a: bay.a + 6, o: LANE }, { a: bay.a + 2, o: LANE + 0.4 }, { a: bay.a, o: LANE + 2.6 }, bay]), bay, [car]);
    }
    // Everything ordered by now comes in one box van, which stops near the first of it.
    const load = this.orders.filter((one) => !('item' in one && one.item === 'vagaReserva'));
    this.orders = this.orders.filter((one) => !load.includes(one));
    const stop: Spot = { a: clamp(this.placeOf(first).a + 4, -8, 6), o: LANE };
    start('delivery', this.way(true, [...WAY_IN, stop]), { a: stop.a - 5.2, o: LANE }, load);
  }

  /** The middle of where an order goes. */
  private placeOf(order: Order): Spot {
    if ('door' in order) return this.edgeSpot(order.door, 0);
    const [w, d] = this.sizeOf(order);
    return { a: (order.i + w / 2) * 2 - COLUMNS, o: (order.j + d / 2) * 2 + FROM_EDGE };
  }

  private drive(run: Run, seconds: number, live: boolean): void {
    if (run.phase !== 'work' && this.waits(this.lorry, live, seconds)) return;
    run.t += seconds;
    if (run.phase === 'in' && run.t >= Works.lasts(run.way)) {
      if (run.kind === 'car') {
        // Off the road first: an order still on its way holds its own place.
        this.run = null;
        this.deliver(run.orders[0]!);
        return;
      }
      run.phase = 'work';
      run.t = 0;
      this.held = 0;
      run.jobs = this.jobsOf(run);
      if (this.near) this.host.say(run.kind === 'material' ? 'Chegou o caminhão do material de construção.' : run.kind === 'frames' ? 'Chegou o caminhão com as portas e janelas.' : 'Chegou o caminhão de entrega.');
    } else if (run.phase === 'work') {
      for (const job of run.jobs) {
        if (job.done || run.t < job.start + job.load + job.walk + job.drop) continue;
        job.done = true;
        if (job.order) this.deliver(job.order);
      }
      if (run.kind === 'material') this.stock = Math.max(this.stock, clamp(run.jobs.filter((job) => job.done).length / run.jobs.length));
      const end = Math.max(0, ...run.jobs.map((job) => job.start + job.load + job.drop + job.walk * 2));
      if (run.t < end + 4) return;
      if (run.site) {
        if (run.kind === 'material') run.site.material = true;
        else run.site.frames = true;
      }
      run.phase = 'out';
      run.t = 0;
      run.way = run.kind === 'delivery' ? this.way(false, [{ a: run.tail.a + 5.2, o: LANE }, ...WAY_OUT]) : this.truckOut;
      this.host.changed();
    } else if (run.phase === 'out' && run.t >= Works.lasts(run.way)) this.run = null;
  }

  /** The loads carried at a stop, two people at a time, or together with the hand truck. */
  private jobsOf(run: Run): Job[] {
    const jobs: Job[] = [];
    const add = (who: number, start: number, path: Spot[], load: number, drop: number, pace: number, goods: Goods | null, order: Order | null): number => {
      const walk = lengthOf(path) / pace;
      jobs.push({ who, start, load, drop, walk, path, goods, order, done: false });
      return start + load + drop + walk * 2;
    };
    if (run.kind === 'delivery') {
      let t = 3;
      for (const order of run.orders) {
        const to = this.placeOf(order);
        t = add(0, t, shortened(this.walk(run.tail, to), 1.1), 7, 6, 1.4, null, order);
      }
      return jobs;
    }
    for (const who of [0, 1]) {
      let t = 3 + who * 3;
      const from = { a: run.tail.a, o: run.tail.o + (who ? -0.7 : 0.7) };
      const count = run.site ? this.openings(run.site).length : 0;
      const rounds: Goods[] = run.kind === 'material' ? ROUNDS[who]! : Array.from({ length: Math.min(3, Math.ceil((count - who) / 2)) }, () => 'frames');
      for (const goods of rounds) {
        // Up to the heap's open side, not into it.
        const at = STORE[goods];
        t = add(who, t, [from, { a: goods === 'frames' ? at.a : at.a + 2.6, o: goods === 'frames' ? at.o + 0.9 : at.o }], 5, 4, 1.3, goods, null);
      }
    }
    return jobs;
  }

  private deliver(order: Order): void {
    const { base } = this.host;
    let said: string;
    let placed: boolean;
    if ('door' in order) {
      said = base.cutDoor(order.door, true);
      placed = base.doors.has(order.door);
    } else {
      const name = ITEMS[order.item].name;
      said = base.addItem(order.item, order.i, order.j, order.turned, true);
      placed = base.roomFrom(order.i, order.j)?.kind === ITEMS[order.item].room && base.holds(order.item, order.i, order.j);
      if (placed) said = `Entregue no posto: ${name.toLowerCase()}.`;
    }
    if (!placed) {
      base.budget += order.cost;
      said = `Entrega voltou, o lugar mudou. Voltaram Cr$ ${order.cost} mil.`;
    }
    this.host.say(said);
    this.host.changed();
  }

  private finish(site: Site): void {
    const { base } = this.host;
    this.sites.splice(this.sites.indexOf(site), 1);
    this.undraw(site);
    if (site.kind === 'sede') {
      this.host.raised();
      this.host.changed();
      return;
    }
    const said = base.addRoom(site.kind, site.i, site.j, site.along, site.out, true);
    for (const key of site.doors) base.cutDoor(key, true);
    const spec = ZONES[site.kind];
    if (base.roomFrom(site.i, site.j)) this.host.say(`Obra pronta: ${spec.name.toLowerCase()} construíd${spec.ending}.${spec.shell === 'room' && site.kind !== 'corredor' && !site.doors.length ? ' Falta a porta.' : ''}`);
    else {
      base.budget += site.cost;
      this.host.say(said);
    }
    this.host.changed();
  }

  /** The van holds for whatever of the player's is in front of it; after a while it asks, then squeezes by. */
  private waits(vehicle: Vehicle | null, live: boolean, seconds: number): boolean {
    if (!vehicle) return false;
    this.stuck.delete(vehicle);
    if (!this.near || !live || this.held > PATIENCE) return false;
    const ahead = this.backing(vehicle) ? -1 : 1;
    const reach = vehicle.halfLength + 2;
    const at = { x: vehicle.x + Math.sin(vehicle.heading) * ahead * reach, z: vehicle.z + Math.cos(vehicle.heading) * ahead * reach };
    if (this.masons.some(({ walker }) => !walker.down && Math.hypot(walker.x - at.x, walker.z - at.z) < 1.8)) {
      this.held += seconds;
      this.stuck.add(vehicle);
      return true;
    }
    if (!this.host.blocked(at.x, at.z)) return false;
    this.held += seconds;
    this.stuck.add(vehicle);
    if (this.held > 4 && this.asked > 40) {
      this.asked = 0;
      this.host.say('Motorista: ô chefia, libera a passagem aí!');
    }
    return true;
  }

  /** Squeezing by, or just come out of a jump of the clock: its vans knock nobody down then. */
  get gentle(): boolean {
    return this.held > PATIENCE || this.jumped < 3;
  }

  private backing(vehicle: Vehicle): boolean {
    return vehicle.vx * Math.sin(vehicle.heading) + vehicle.vz * Math.cos(vehicle.heading) < -0.05;
  }

  // --- saving

  snapshot(): WorksSave {
    return {
      sites: this.sites.map((site) => ({ ...site, doors: [...site.doors] })),
      orders: this.pending.map((order) => ({ ...order })),
      stock: this.stock,
    };
  }

  restore(save: WorksSave | undefined, hour: number): void {
    for (const site of [...this.drawn.keys()]) this.undraw(site);
    this.sites = (save?.sites ?? []).map((site) => ({ ...site, doors: [...site.doors] }));
    this.orders = (save?.orders ?? []).map((order) => ({ ...order }));
    this.stock = save?.stock ?? 0;
    this.run = null;
    this.crew = { phase: 'off', t: 0 };
    this.clearPeople();
    this.settle(hour);
  }

  // --- what can be seen

  /** The vans on the map, for collisions and the traffic. */
  get vehicles(): Vehicle[] {
    return [this.van, this.lorry].filter((one): one is Vehicle => !!one);
  }

  /** The scene was cleared (R in development): people and vans are drawn afresh. */
  clearPeople(): void {
    for (const hand of [...this.masons, ...this.movers]) this.dismiss(hand);
    this.masons.length = 0;
    this.movers.length = 0;
    for (const v of this.vehicles) v.model.root.removeFromParent();
    this.van = this.lorry = null;
    this.lorryFor = null;
  }

  private show(dt: number): void {
    this.showHeaps();
    if (!this.near) {
      if (this.vehicles.length || this.masons.length || this.movers.length) this.clearPeople();
      for (const site of [...this.drawn.keys()]) this.undraw(site);
      return;
    }
    for (const site of this.sites) this.drawSite(site, dt);
    this.showVan(dt);
    this.showLorry(dt);
    this.showMasons(dt);
    this.showMovers(dt);
  }

  private pose(vehicle: Vehicle, way: Sample[], t: number, dt: number): void {
    let n = 1;
    while (n < way.length - 1 && way[n]!.t < t) n += 1;
    const [p, q] = [way[n - 1]!, way[n]!];
    const k = clamp((t - p.t) / Math.max(1e-6, q.t - p.t));
    const turn = Math.atan2(Math.sin(q.heading - p.heading), Math.cos(q.heading - p.heading));
    const still = t >= way[way.length - 1]!.t || t <= 0;
    const speed = still || this.stuck.has(vehicle) ? 0 : lerp(p.v, q.v, k) * (q.back ? -1 : 1);
    vehicle.place(lerp(p.x, q.x, k), lerp(p.z, q.z, k), p.heading + turn * k, speed);
    vehicle.trackIndex = this.host.track.locate(vehicle.x, vehicle.z, vehicle.trackIndex).index;
    // The front wheels turn into the bend.
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    vehicle.steer = d > 0.01 && !still ? clamp((turn / d) * 3.2 * (q.back ? -1 : 1), -0.6, 0.6) : 0;
    vehicle.ignition = !still;
    vehicle.sync(dt);
  }

  private start(vehicle: Vehicle, way: Sample[]): Vehicle {
    const first = way[0]!;
    const spot = this.world(TRUCK_BAY);
    vehicle.trackIndex = this.host.track.locate(first.x, first.z, this.host.track.locate(spot.x, spot.z).index).index;
    this.host.scene.add(vehicle.model.root);
    return vehicle;
  }

  private showVan(dt: number): void {
    const { phase, t } = this.crew;
    if (phase === 'off') {
      this.van?.model.root.removeFromParent();
      this.van = null;
      return;
    }
    if (!this.van) {
      this.van = this.start(this.host.vehicle('van', '#d9a441', '#efe9da'), this.vanWays.in);
      // The roof rack, the ladder and the barrow lashed on it upside down.
      const { chassis, roof } = this.van.model;
      for (const z of [-1.1, 0.7]) part(chassis, 1.5, 0.05, 0.06, '#2a2a2a', 0, roof + 0.07, z);
      this.vanRack = new THREE.Group();
      this.vanRack.position.y = roof + 0.13;
      const steps = ladder(3.8);
      steps.position.set(0.48, 0.04, -0.15);
      const wheel = barrow(null);
      wheel.rotation.z = Math.PI;
      wheel.position.set(-0.32, 0.68, -0.2);
      this.vanRack.add(steps, wheel);
      chassis.add(this.vanRack);
    }
    // At work the ladder and the barrow are off the roof.
    this.vanRack!.visible = phase !== 'here' || !this.sites[0]?.material;
    if (phase === 'in') this.pose(this.van, this.vanWays.in, t, dt);
    else if (phase === 'out') this.pose(this.van, this.vanWays.out, t, dt);
    else this.pose(this.van, this.vanWays.in, Infinity, dt);
  }

  private showLorry(dt: number): void {
    const run = this.run;
    if (this.lorry && this.lorryFor !== run) {
      this.lorry.model.root.removeFromParent();
      this.lorry = null;
      this.lorryFor = null;
    }
    if (!run) return;
    if (!this.lorry) {
      this.lorry = this.start(run.kind === 'car' ? this.host.patrol() : this.lorryModel(run.kind), run.way);
      this.lorryFor = run;
    }
    this.pose(this.lorry, run.way, run.phase === 'work' ? Infinity : run.t, dt);
    // The load goes down as it is carried off.
    const left = run.phase === 'in' ? 1 : run.phase === 'out' ? 0 : 1 - run.jobs.filter((job) => run.t > job.start + job.load).length / Math.max(1, run.jobs.length);
    this.lorryLoad.forEach((piece, n) => (piece.visible = n < Math.ceil(left * this.lorryLoad.length)));
  }

  /** The builder's merchant's open lorry with its load, or the box van of the deliveries. */
  private lorryModel(kind: RunKind): Vehicle {
    const vehicle = this.host.vehicle('truck', kind === 'delivery' ? '#2f5d8a' : '#c8492f');
    const { chassis, cargo } = vehicle.model;
    for (const crate of cargo) crate.removeFromParent();
    cargo.length = 0;
    this.lorryLoad = [];
    const bed = 1.2;
    if (kind === 'delivery') {
      part(chassis, 2.5, 2.2, 5.1, '#e9e6dc', 0, bed + 1.12, -1.72);
      for (const side of [-1, 1]) part(chassis, 0.02, 0.3, 5.0, '#2f5d8a', side * 1.262, bed + 1.0, -1.72);
      // The doors at the back, swung open, and the dark inside.
      part(chassis, 2.2, 1.95, 0.04, '#3a3630', 0, bed + 1.1, -4.29);
      for (const side of [-1, 1]) part(chassis, 0.05, 2.1, 1.1, '#d8d4c8', side * 1.27, bed + 1.12, -4.8);
      return vehicle;
    }
    if (kind === 'frames') {
      for (let n = 0; n < 6; n += 1) {
        const frame = frameOf(n % 3 === 0 ? 'door' : 'window');
        frame.position.set(-0.6 + n * 0.24, bed + 0.05, -1.2 - (n % 2) * 1.3);
        frame.rotation.z = -0.12;
        chassis.add(frame);
        this.lorryLoad.push(frame);
      }
      return vehicle;
    }
    for (const [color, z] of [['#d6b673', 0], ['#8d8f92', -1.4]] as const) {
      const heap = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.85, 8), tone(color));
      heap.scale.z = 0.62;
      heap.position.set(0, bed + 0.42, z);
      chassis.add(heap);
      this.lorryLoad.push(heap);
    }
    for (const [x, layer] of [[-0.55, 0], [0.55, 0], [-0.55, 1], [0.55, 1]] as const) {
      const stack = new THREE.Mesh(brickBox(1, 0.4, 1, 0), brick());
      stack.position.set(x, bed + 0.2 + layer * 0.4, -2.75);
      chassis.add(stack);
      this.lorryLoad.push(stack);
    }
    for (let n = 0; n < 4; n += 1) this.lorryLoad.push(part(chassis, 0.95, 0.16, 0.62, n % 2 ? '#c9c2ae' : '#b7b09c', n < 2 ? -0.52 : 0.52, bed + 0.1 + (n % 2) * 0.17, -3.8));
    return vehicle;
  }

  // --- people

  private hire(at: Spot, shirt: string, seed: string, style: 'straw' | 'cap', color: string): Hand {
    const spot = this.world(at);
    const walker = new Walker(spot.x, spot.z, this.host.base.facingRoad, shirt, { seed });
    walker.scripted = true;
    hat(walker, style, color);
    this.host.enter(walker);
    return { walker, route: [], goal: null, prop: null, propKind: '', height: 0, loaded: false, pause: 0, board: -1 };
  }

  private dismiss(hand: Hand): void {
    if (hand.prop) free(hand.prop);
    hand.prop = null;
    this.host.leave(hand.walker);
  }

  private spotOf(hand: Hand): Spot {
    const a = this.world({ a: 0, o: 0 });
    const [x, y] = [this.world({ a: 1, o: 0 }), this.world({ a: 0, o: 1 })];
    const [dx, dz] = [hand.walker.x - a.x, hand.walker.z - a.z];
    return { a: dx * (x.x - a.x) + dz * (x.z - a.z), o: dx * (y.x - a.x) + dz * (y.z - a.z) };
  }

  /** What he pushes, in front of him; made again only when it changes. */
  private give(hand: Hand, kind: string, make: () => THREE.Group): void {
    if (hand.propKind === kind) return;
    if (hand.prop) free(hand.prop);
    hand.prop = kind ? make() : null;
    hand.propKind = kind;
    if (hand.prop) this.host.scene.add(hand.prop);
  }

  private placeProp(hand: Hand, ahead: number): void {
    if (!hand.prop) return;
    const { walker } = hand;
    hand.prop.position.set(walker.x + Math.sin(walker.heading) * ahead, hand.height, walker.z + Math.cos(walker.heading) * ahead);
    hand.prop.rotation.y = walker.heading;
  }

  /** Straight towards a spot that itself moves: as fast as it takes, up to a brisk walk. */
  private chase(hand: Hand, to: Spot, dt: number, face: Spot | null = null): void {
    const { walker } = hand;
    const goal = this.world(to);
    const [dx, dz] = [goal.x - walker.x, goal.z - walker.z];
    const far = Math.hypot(dx, dz);
    if (far > 6) [walker.x, walker.z] = [goal.x, goal.z];
    const look = face && this.world(face);
    walker.pace = Math.min(2.6, far * 3.5) / 1.6;
    walker.height = hand.height;
    walker.move(dt, far < 0.06 ? 0 : dx, far < 0.06 ? 0 : dz, false, look && far < 0.6 ? Math.atan2(look.x - walker.x, look.z - walker.z) : null);
  }

  /** Walks round the walls to a spot; true once there. */
  private go(hand: Hand, to: Spot, dt: number, face: Spot | null = null): boolean {
    const here = this.spotOf(hand);
    if (!hand.goal || gapOf(hand.goal, to) > 0.5) {
      hand.goal = to;
      hand.route = this.walk(here, to).slice(1);
    }
    const last = hand.route.length <= 1;
    const next = hand.route[0] ?? to;
    const far = gapOf(here, next);
    if (!last && far < 0.35) hand.route.shift();
    const { walker } = hand;
    const goal = this.world(next);
    const there = last && far < 0.25;
    const look = face && this.world(face);
    walker.pace = there ? 0 : 0.95;
    walker.height = hand.height;
    walker.move(dt, there ? 0 : goal.x - walker.x, there ? 0 : goal.z - walker.z, false, there && look ? Math.atan2(look.x - walker.x, look.z - walker.z) : null);
    return there;
  }

  /** Arms at work: a trowel, a hammer, a float going up and down the wall. */
  private toil(hand: Hand, reach: number, swing: number, rate: number): void {
    const [, , left, right] = hand.walker.figure.children;
    const beat = Math.sin(this.time * rate + hand.walker.x);
    left!.rotation.x = -reach - swing * beat;
    right!.rotation.x = -reach * 0.8 + swing * 0.5 * beat;
  }

  /** The middle of an edge, `off` metres to its outside (away from squares of the site or room). */
  private edgeSpot(key: string, off: number, site: Site | null = null): Spot {
    const [i, j] = key.slice(1).split(',').map(Number) as [number, number];
    const along = key[0] === 'a';
    const inside = site && (along ? i === site.i : j === site.j) ? 1 : -1;
    // Outside is a wall's far side, unless a room or another wall is there.
    const [oi, oj] = along ? [inside > 0 ? i - 1 : i, j] : [i, inside > 0 ? j - 1 : j];
    const away = site && this.host.base.taken(oi, oj) ? inside : -inside;
    return along
      ? { a: i * CELL - COLUMNS + away * off, o: (j + 0.5) * CELL + FROM_EDGE }
      : { a: (i + 0.5) * CELL - COLUMNS, o: j * CELL + FROM_EDGE + away * off };
  }

  private showMasons(dt: number): void {
    const { phase } = this.crew;
    const door: Spot = { a: VAN_BAY.a + 1, o: VAN_BAY.o - 1.5 };
    if (phase !== 'here' && phase !== 'packing') {
      for (const hand of this.masons) this.dismiss(hand);
      this.masons.length = 0;
      return;
    }
    if (!this.masons.length && phase === 'here') {
      this.masons.push(this.hire(door, '#d8d2c2', 'pedreiro Tião', 'straw', '#d9bd7a'));
      this.masons.push(this.hire({ a: door.a - 0.9, o: door.o }, '#7a8f6a', 'pedreiro Genival', 'straw', '#c9a968'));
      this.masons.push(this.hire({ a: door.a - 1.8, o: door.o }, '#b8674a', 'servente Nilson', 'cap', '#e8e2d0'));
    }
    for (const hand of [...this.masons]) {
      // Run over: out of the works for the day, the others go on.
      if (hand.walker.down) {
        if (hand.prop) free(hand.prop);
        this.masons.splice(this.masons.indexOf(hand), 1);
      }
    }
    const site = this.sites[0];
    this.masons.forEach((hand, n) => {
      const helper = n === 2;
      hand.walker.crouch = false;
      hand.walker.carry = null;
      if (phase === 'packing' || !site) {
        hand.height = 0;
        hand.board = -1;
        this.give(hand, '', () => new THREE.Group());
        this.go(hand, { a: door.a - n * 0.9, o: door.o }, dt, VAN_BAY);
        return;
      }
      if (!site.material) {
        // By the van, waiting for the lorry.
        this.go(hand, { a: door.a - n * 1.1, o: door.o - 0.6 }, dt, TAIL);
        return;
      }
      if (helper) this.fetch(hand, site, dt);
      else this.lay(hand, n, site, dt);
    });
  }

  /** What the masons need now, from the heap it is in. */
  private wanted(site: Site): Goods[] {
    const f = site.done / site.need;
    if (f < STAGE.slab) return ['gravel', 'cement', 'sand'];
    if (f < STAGE.walls && ZONES[site.kind].shell !== 'fence') return ['brick', 'sand', 'brick', 'cement'];
    return ['sand', 'cement'];
  }

  /** The helper: to the heaps with the barrow, and back to the site with it full. */
  private fetch(hand: Hand, site: Site, dt: number): void {
    const wants = this.wanted(site);
    const goods = wants[Math.floor(this.time / 60) % wants.length]!;
    const load = hand.loaded ? hand.propKind.slice(7) : '';
    if (!hand.loaded) this.give(hand, 'barrow-', () => barrow(null));
    const heap = STORE[hand.loaded ? (load as Goods) : goods];
    const to = hand.loaded ? this.dropSpot(site) : { a: heap.a + 2.9, o: heap.o };
    const there = this.go(hand, to, dt, hand.loaded ? this.middle(site) : heap);
    if (there) {
      hand.pause += dt;
      this.toil(hand, 0.9, 0.5, 5);
      if (hand.pause > 6) {
        hand.pause = 0;
        hand.loaded = !hand.loaded;
        hand.goal = null;
        if (hand.loaded) this.give(hand, `barrow-${goods}`, () => barrow(goods));
      }
    } else hand.walker.carry = 'back';
    this.placeProp(hand, 0.95);
  }

  private middle(site: Site): Spot {
    return { a: (site.i + site.along / 2) * CELL - COLUMNS, o: (site.j + site.out / 2) * CELL + FROM_EDGE };
  }

  /** Where the helper tips the barrow: in front of the site, or beside it if something stands there. */
  private dropSpot(site: Site): Spot {
    const { base } = this.host;
    const m = this.middle(site);
    const front: Spot = { a: m.a, o: site.j * CELL + FROM_EDGE - 1.6 };
    const tries: Spot[] = [front, { a: site.i * CELL - COLUMNS - 1.6, o: m.o }, { a: (site.i + site.along) * CELL - COLUMNS + 1.6, o: m.o }, { a: m.a, o: (site.j + site.out) * CELL + FROM_EDGE + 1.6 }];
    return tries.find((p) => !base.taken(Math.floor((p.a + COLUMNS) / CELL), Math.floor((p.o - FROM_EDGE) / CELL))) ?? front;
  }

  /** Where the ladder stands: at the foot of the site's nearest free wall. */
  private ladderSpot(site: Site): Spot {
    const drop = this.dropSpot(site);
    const m = this.middle(site);
    const long = Math.abs(drop.a - m.a) > Math.abs(drop.o - m.o);
    return long ? { a: drop.a + Math.sign(m.a - drop.a) * 0.9, o: drop.o - 0.9 } : { a: drop.a + 1, o: drop.o + Math.sign(m.o - drop.o) * 0.9 };
  }

  /** A mason at his work: on the slab, at the wall he is raising, on the roof, at the frames, with the float. */
  private lay(hand: Hand, n: number, site: Site, dt: number): void {
    const f = site.done / site.need;
    const { shell } = ZONES[site.kind];
    const own = this.own(site);
    const m = this.middle(site);
    const roofing = shell !== 'fence' && f >= STAGE.walls && f < STAGE.roof;
    const top = this.eaves(site) + 0.2;
    const boards = this.scaffold(site, own);
    // Down from the scaffold for work elsewhere.
    const leave = (): void => {
      hand.height = Math.max(0, hand.height - dt * 1.1);
      hand.walker.height = hand.height;
      hand.walker.move(dt, 0, 0, false, null);
      hand.goal = null;
      hand.route = [];
      if (!hand.height) hand.board = -1;
    };
    if (hand.board >= 0 && (roofing || !boards[hand.board])) return leave();
    if (roofing) {
      const foot = this.ladderSpot(site);
      const p = (f - STAGE.walls) / (STAGE.roof - STAGE.walls);
      const reach = site.along * CELL;
      const at: Spot = { a: site.i * CELL - COLUMNS + clamp((p % 0.5) * 2, 0.06, 0.94) * reach, o: m.o + (n ? 0.27 : -0.27) * site.out * CELL };
      if (hand.height < top - 0.02) {
        // Up the ladder, a man at a time.
        if (hand.height > 0 || this.go(hand, { a: foot.a, o: foot.o - (n ? 0.9 : 0) }, dt, m)) {
          hand.height = Math.min(top, hand.height + dt * 0.9);
          this.chase(hand, foot, dt, m);
          this.toil(hand, 1.7, 0.5, 6);
        }
        return;
      }
      this.chase(hand, at, dt, { a: at.a + 2, o: at.o });
      if (gapOf(this.spotOf(hand), at) < 0.6) {
        hand.walker.crouch = true;
        this.toil(hand, 1, 0.5, 9);
      }
      return;
    }
    if (hand.height > 0 && hand.board < 0) {
      const foot = this.ladderSpot(site);
      if (gapOf(this.spotOf(hand), foot) < 0.3) hand.height = Math.max(0, hand.height - dt * 1.1);
      this.chase(hand, foot, dt, m);
      hand.goal = null;
      return;
    }
    if (f < STAGE.slab || (!own.length && f < STAGE.walls)) {
      const p = clamp(f / STAGE.slab);
      const at: Spot = { a: (site.i + 0.3 + (site.along - 0.6) * p) * CELL - COLUMNS, o: m.o + (n ? 0.25 : -0.25) * site.out * CELL };
      if (this.go(hand, at, dt, { a: at.a + 1, o: at.o })) {
        hand.walker.crouch = true;
        this.toil(hand, 0.7, 0.45, 4);
      }
      return;
    }
    let key: string | undefined;
    let height = 1.4;
    if (shell === 'fence') key = own[Math.floor(clamp((f - STAGE.slab) / (1 - STAGE.slab), 0, 0.999) * own.length * 0.5 + (n ? own.length / 2 : 0))];
    else if (f < STAGE.walls) {
      // Beside the piece he is on.
      const half = Math.ceil(own.length / 2);
      const [first, length] = n ? [half, own.length - half] : [0, half];
      const laid = clamp((f - STAGE.slab) / (STAGE.walls - STAGE.slab)) * COURSES * length;
      const course = Math.floor(laid / Math.max(1, length));
      const step = Math.floor(laid) % Math.max(1, length);
      key = own[first + (course % 2 ? length - 1 - step : step)];
      height = (course + 1) * (WALL / COURSES);
    } else if (f < STAGE.frames) {
      const frames = this.openings(site).filter((one) => one.key);
      const p = clamp((f - STAGE.roof) / (STAGE.frames - STAGE.roof), 0, 0.999);
      key = frames[Math.min(frames.length - 1, Math.floor(p * frames.length) + n)]?.key ?? own[n];
    } else {
      const p = clamp((f - STAGE.frames) / (1 - STAGE.frames), 0, 0.999);
      const half = Math.ceil(own.length / 2);
      key = own[n ? half + Math.floor(((p * 2) % 1) * (own.length - half)) : Math.floor(((p * 2) % 1) * half)];
    }
    if (hand.board >= 0 && !key) return leave();
    if (!key) {
      this.go(hand, { a: m.a + (n ? 1 : -1), o: m.o }, dt);
      return;
    }
    const wall = this.edgeSpot(key, 0, site);
    const goal = own.indexOf(key);
    if (hand.board >= 0) {
      if (hand.height < BOARDS) {
        // Up the end of it.
        hand.height = Math.min(BOARDS, hand.height + dt * 0.9);
        this.chase(hand, this.edgeSpot(own[hand.board]!, BOARDS_OFF, site), dt, wall);
        this.toil(hand, 1.7, 0.5, 6);
        return;
      }
      // Along the boards, a piece at a time, turning the corners.
      if (!hand.route.length && hand.board !== goal) {
        const next = hand.board + Math.sign(goal - hand.board);
        const turn = boards[next] ? this.corner(site, own[hand.board]!, own[next]!) : false;
        if (turn === false) {
          // The run ends here: he finishes this stretch, then goes round to the other on foot.
          hand.pause += dt;
          if (hand.pause > 12) return leave();
        } else {
          hand.pause = 0;
          hand.route = [...(turn ? [turn] : []), this.edgeSpot(own[next]!, BOARDS_OFF, site)];
          hand.board = next;
        }
      }
      const at = hand.route[0] ?? this.edgeSpot(own[hand.board]!, BOARDS_OFF, site);
      const last = hand.route.length <= 1 && (hand.board === goal || hand.pause > 0);
      this.chase(hand, at, dt, last ? this.edgeSpot(own[hand.board]!, 0, site) : null);
      if (gapOf(this.spotOf(hand), at) < 0.25) {
        hand.route.shift();
        if (last) {
          hand.walker.crouch = height - BOARDS < 0.7;
          this.toil(hand, clamp(0.6 + (height - BOARDS) * 0.65, 0.6, 2.4), 0.35, f < STAGE.walls ? 5 : 7);
        }
      }
      return;
    }
    if (boards[goal]) {
      if (this.go(hand, this.edgeSpot(key, BOARDS_OFF, site), dt, wall)) {
        hand.board = goal;
        hand.route = [];
        hand.pause = 0;
      }
      return;
    }
    if (this.go(hand, this.edgeSpot(key, 0.65, site), dt, wall)) {
      hand.walker.crouch = height < 0.7;
      this.toil(hand, Math.min(2.4, 0.6 + height * 0.65), 0.35, f < STAGE.walls ? 5 : 7);
    }
  }

  /** The two hands of the lorry with their barrows, or the two delivery men. */
  private showMovers(dt: number): void {
    const run = this.run;
    if (!run || run.phase !== 'work') {
      for (const hand of this.movers) this.dismiss(hand);
      this.movers.length = 0;
      return;
    }
    const blue = run.kind === 'delivery';
    if (!this.movers.length) {
      for (const n of [0, 1]) {
        const at: Spot = { a: run.tail.a + 1, o: run.tail.o + (n ? -1.9 : 1.9) };
        this.movers.push(blue ? this.hire(at, '#8fa9c4', `entregador ${n}`, 'cap', '#1f4fa8') : this.hire(at, n ? '#c9b27a' : '#6a7a8a', `ajudante ${n}`, 'cap', n ? '#a8281e' : '#e8e2d0'));
      }
    }
    this.movers.forEach((hand, n) => {
      if (hand.walker.down) {
        this.give(hand, '', () => new THREE.Group());
        return;
      }
      const jobs = run.jobs.filter((job) => blue || job.who === n);
      const job = jobs.find((one) => run.t < one.start + one.load + one.drop + one.walk * 2) ?? null;
      hand.walker.carry = null;
      if (!job || run.t < job.start) {
        this.give(hand, blue ? '' : 'barrow-', () => barrow(null));
        this.chase(hand, { a: run.tail.a - 0.4, o: run.tail.o + (n ? -1.5 : 1.5) }, dt, run.tail);
        this.placeProp(hand, 0.95);
        return;
      }
      // Loading at the tail, walking there, setting it down, walking back.
      const t = run.t - job.start;
      const length = lengthOf(job.path);
      const pace = length / Math.max(0.01, job.walk);
      const stage = t < job.load ? 'load' : t < job.load + job.walk ? 'there' : t < job.load + job.walk + job.drop ? 'drop' : 'back';
      const far = stage === 'load' ? 0 : stage === 'there' ? (t - job.load) * pace : stage === 'drop' ? length : length - (t - job.load - job.walk - job.drop) * pace;
      const full = (stage === 'load' && t > job.load * 0.6) || stage === 'there' || (stage === 'drop' && t < job.load + job.walk + job.drop * 0.5);
      const walking = stage === 'there' || stage === 'back';
      const end = job.path[job.path.length - 1]!;
      const target = stage === 'load' ? run.tail : { a: end.a + (end.a - pointOn(job.path, length - 0.5).a) * 3, o: end.o + (end.o - pointOn(job.path, length - 0.5).o) * 3 };
      if (blue && n === 1) {
        // The second man goes ahead to clear the way and steadies the box.
        this.give(hand, '', () => new THREE.Group());
        const to = pointOn(job.path, stage === 'back' ? far - 1.5 : far + 1.7);
        this.chase(hand, stage === 'load' ? { a: run.tail.a - 0.2, o: run.tail.o + 1 } : stage === 'drop' ? { a: end.a + 0.9, o: end.o } : to, dt, target);
        if (!walking) this.toil(hand, 1.1, 0.35, 4);
        return;
      }
      const goods = job.goods;
      if (blue) {
        const size = job.order && 'item' in job.order ? clamp(0.75 + ITEMS[job.order.item].w * ITEMS[job.order.item].d * 0.12, 0.85, 1.35) : 1;
        this.give(hand, full ? `box-${size}` : 'cart', () => handTruck(full ? size : 0));
      } else if (goods === 'frames') this.give(hand, full ? 'frame' : '', () => frameOf(n ? 'window' : 'door'));
      else this.give(hand, `barrow-${full ? goods : ''}`, () => barrow(full ? goods : null));
      this.chase(hand, pointOn(job.path, far), dt, walking ? null : target);
      if (walking && hand.prop) hand.walker.carry = 'back';
      else if (!walking) this.toil(hand, 1, 0.5, 5);
      this.placeProp(hand, goods === 'frames' ? 0.45 : blue ? 0.62 : 0.95);
    });
  }

  // --- the material yard

  private at(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material | string, a: number, o: number, y: number): THREE.Mesh {
    // As the base's own boxes: w away from the road, d along it.
    const mesh = new THREE.Mesh(material === 'brick' ? brickBox(w, h, d, y) : new THREE.BoxGeometry(w, h, d), material === 'brick' ? brick() : typeof material === 'string' ? tone(material) : material);
    const p = this.world({ a, o });
    mesh.position.set(p.x, y + h / 2, p.z);
    mesh.rotation.y = this.host.base.heading;
    parent.add(mesh);
    return mesh;
  }

  /** The fixed place for the works' material: the ground, the bays painted on it, the bins, the shelter, the board. */
  private layYard(): void {
    const { scene, track, base } = this.host;
    const group = new THREE.Group();
    const flat = (a0: number, a1: number, o0: number, o1: number, color: string, layer: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(o1 - o0, a1 - a0).rotateX(-Math.PI / 2), flatMaterial(color));
      const p = this.world({ a: (a0 + a1) / 2, o: (o0 + o1) / 2 });
      mesh.position.set(p.x, 0.016, p.z);
      mesh.rotation.y = base.heading;
      mesh.renderOrder = -10 + layer;
      group.add(mesh);
      return mesh;
    };
    const ground = flat(YARD.a[0], YARD.a[1], YARD.o[0], YARD.o[1], '#8a7a60', 1.55);
    const yard = { x: ground.position.x, z: ground.position.z, heading: base.heading, halfWidth: (YARD.o[1] - YARD.o[0]) / 2, halfLength: (YARD.a[1] - YARD.a[0]) / 2 };
    track.yards.push(yard);
    // Nothing grows on it (owner, 21/12: "o canteiro de obra ta invadido").
    track.clearings.push(yard);
    // The two bays: the lorry's, backed up to the bins, and the masons' van beside it.
    for (const [bay, half, long] of [[TRUCK_BAY, 1.75, 9.4], [VAN_BAY, 1.35, 5]] as const) {
      const [a0, a1] = [bay.a - long / 2, bay.a + long / 2];
      flat(a0, a1, bay.o - half, bay.o + half, '#7d7564', 1.6);
      for (const side of [-1, 1]) flat(a0, a1, bay.o + side * half - 0.07, bay.o + side * half + 0.07, '#e8c93a', 1.65);
      flat(a0 - 0.07, a0 + 0.07, bay.o - half, bay.o + half, '#e8c93a', 1.65);
    }
    // Bins of rough block for the sand and the gravel, a slab for the bricks, a tin roof over the cement.
    const block = '#9a978e';
    this.at(group, 7.2, 0.8, 0.2, block, -40.2, 33.2, 0);
    for (const o of [29.6, 33.2, 36.8]) this.at(group, 0.2, 0.8, 3.4, block, -38.5, o, 0);
    this.at(group, 2.8, 0.1, 3, '#a8a59b', STORE.brick.a, STORE.brick.o, 0);
    this.at(group, 2.8, 0.14, 2.8, '#8a6a44', STORE.cement.a, STORE.cement.o, 0);
    for (const a of [-1.35, 1.35]) for (const o of [-1.35, 1.35]) this.at(group, 0.1, a < 0 ? 2.5 : 2.2, 0.1, '#6a5038', STORE.cement.a + a, STORE.cement.o + o, 0);
    const roof = this.at(group, 3.2, 0.07, 3.3, '#9aa0a4', STORE.cement.a, STORE.cement.o, 2.32);
    roof.rotation.order = 'YXZ';
    roof.rotation.x = 0.1;
    // The rail the frames lean on, and the board.
    this.at(group, 0.08, 0.08, 4.6, '#8a6a44', STORE.frames.a, 20.6, 0.95);
    for (const a of [-2.2, 0, 2.2]) this.at(group, 0.1, 1, 0.1, '#6a5038', STORE.frames.a + a, 20.6, 0);
    for (const a of [-1.1, 1.1]) this.at(group, 0.09, 1.9, 0.09, '#6a5038', -30.5 + a, 36.7, 0);
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 36;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#efe9da';
    g.fillRect(0, 0, 128, 36);
    g.strokeStyle = g.fillStyle = '#22305a';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 125, 33);
    g.font = 'bold 15px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MATERIAL', 64, 11);
    g.fillText('DE OBRA', 64, 26);
    const map = new THREE.CanvasTexture(canvas);
    map.magFilter = THREE.NearestFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), onLand(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })));
    const p = this.world({ a: -30.5, o: 36.62 });
    board.position.set(p.x, 1.55, p.z);
    board.rotation.y = base.facingRoad;
    group.add(board);
    scene.add(group);
  }

  /** The heaps, as full as the stock is; the frames waiting to go in. */
  private showHeaps(): void {
    const site = this.sites[0];
    const run = this.run;
    const count = site ? this.openings(site).length : 0;
    let leaning = 0;
    if (site?.frames) leaning = Math.ceil(count * (1 - clamp((site.done / site.need - STAGE.roof) / (STAGE.frames - STAGE.roof))));
    else if (run?.kind === 'frames' && run.phase === 'work') leaning = Math.ceil((count * run.jobs.filter((job) => job.done).length) / Math.max(1, run.jobs.length));
    if (site?.kind === 'bomba') leaning = 0;
    const level = Math.round(this.stock * 12) / 12;
    const key = `${level} ${leaning}`;
    if (key === this.heapsKey) return;
    this.heapsKey = key;
    for (const child of [...this.heaps.children]) free(child);
    if (level > 0) {
      for (const [goods, color] of [['sand', '#d6b673'], ['gravel', '#8d8f92']] as const) {
        const size = Math.cbrt(Math.max(0.05, level));
        const heap = new THREE.Mesh(new THREE.ConeGeometry(1.6 * size, 1.35 * size, 9), tone(color));
        const p = this.world(STORE[goods]);
        heap.position.set(p.x, 0.67 * size, p.z);
        this.heaps.add(heap);
      }
      // Bricks stacked in blocks of half a cubic metre; bags in courses of six.
      const stacks = Math.ceil(level * 12);
      for (let n = 0; n < stacks; n += 1) {
        const layer = Math.floor(n / 4);
        this.at(this.heaps, 1.1, 0.4, 1.1, 'brick', STORE.brick.a + (n % 2 ? 0.6 : -0.6), STORE.brick.o + (n % 4 < 2 ? -0.6 : 0.6), 0.1 + layer * 0.4);
      }
      const bags = Math.ceil(level * 24);
      for (let n = 0; n < bags; n += 1) this.at(this.heaps, 0.66, 0.17, 0.95, (n * 7) % 3 ? '#c9c2ae' : '#b7b09c', STORE.cement.a + (n % 2 ? 0.5 : -0.5), STORE.cement.o - 0.72 + (Math.floor(n / 2) % 3) * 0.72, 0.14 + Math.floor(n / 6) * 0.17);
    }
    for (let n = 0; n < leaning; n += 1) {
      const frame = frameOf(n % 3 === 0 ? 'door' : 'window');
      const p = this.world({ a: STORE.frames.a - 1.8 + (n % 4) * 1.2, o: STORE.frames.o - 0.34 + Math.floor(n / 4) * 0.12 });
      frame.position.set(p.x, 0, p.z);
      // Side by side along the rail, their tops leaning on it.
      frame.rotation.set(0, this.host.base.heading, 0.23);
      this.heaps.add(frame);
    }
  }

  // --- the site itself

  private eaves(site: Site): number {
    const { shell } = ZONES[site.kind];
    return shell === 'none' ? 3.4 : WALL + (shell === 'open' ? 0.6 : 0);
  }

  private undraw(site: Site): void {
    const was = this.drawn.get(site);
    if (!was) return;
    free(was.group);
    was.roof.dispose();
    this.drawn.delete(site);
  }

  private drawSite(site: Site, dt: number): void {
    const f = site.done / site.need;
    const { shell } = ZONES[site.kind];
    const own = this.own(site);
    const span = (from: number, to: number): number => clamp((f - from) / (to - from));
    const A = site.along * CELL;
    const O = site.out * CELL;
    const [a0, o0] = [site.i * CELL - COLUMNS, site.j * CELL + FROM_EDGE];
    const slab = Math.floor(span(0, STAGE.slab) * site.along * 2);
    const laid = Math.floor(span(STAGE.slab, STAGE.walls) * COURSES * Math.max(1, Math.ceil(own.length / 2)));
    const strips = Math.ceil(A);
    const roofed = Math.floor(span(STAGE.walls, STAGE.roof) * strips * 2);
    const frames = this.openings(site);
    const hung = site.frames || !frames.length ? Math.floor(span(STAGE.roof, STAGE.frames) * frames.length + 1e-6) : 0;
    const coats = own.map((_, n) => this.coatsOf(site, own.length, n));
    const boards = this.scaffold(site, own);
    const fence = Math.floor(span(STAGE.slab, 1) * own.length * 2);
    const key = [slab, laid, roofed, hung, coats.join(''), boards.map(Number).join(''), shell === 'fence' ? fence : 0, own.length, site.doors.length, site.material].join();
    let one = this.drawn.get(site);
    if (one) {
      // As a finished room's roof: thin while anyone is by it.
      const m = this.world(this.middle(site));
      const near = this.onlooker(m, Math.max(A, O) / 2 + 4);
      one.roof.opacity += ((near ? 0.14 : 1) - one.roof.opacity) * Math.min(1, dt * 6);
      one.roof.depthWrite = one.roof.opacity > 0.95;
    }
    if (one?.key === key) return;
    if (!one) {
      const roof = ps1Material('#7d8288');
      roof.transparent = true;
      one = { group: new THREE.Group(), key: '', roof };
      this.drawn.set(site, one);
      this.host.scene.add(one.group);
    }
    one.key = key;
    const { group } = one;
    for (const child of [...group.children]) free(child);
    const put = (w: number, h: number, d: number, material: THREE.Material | string, a: number, o: number, y: number): THREE.Mesh => this.at(group, w, h, d, material, a, o, y);
    // Marked out: stakes and a white cord at the corners, until the walls are up.
    if (f < STAGE.walls && !laid) {
      for (const a of [a0, a0 + A]) for (const o of [o0, o0 + O]) put(0.07, 0.6, 0.07, '#a87f48', a, o, 0);
      for (const o of [o0, o0 + O]) put(0.03, 0.03, A, '#f2efe6', a0 + A / 2, o, 0.45);
      for (const a of [a0, a0 + A]) put(O, 0.03, 0.03, '#f2efe6', a, o0 + O / 2, 0.45);
    }
    // Dug earth, then the slab poured along it, a metre at a time.
    const floor = (from: number, to: number, color: string, layer: number): void => {
      if (to <= from) return;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(O - 0.05, to - from - 0.05).rotateX(-Math.PI / 2), flatMaterial(color));
      const p = this.world({ a: a0 + (from + to) / 2, o: o0 + O / 2 });
      mesh.position.set(p.x, 0.02, p.z);
      mesh.rotation.y = this.host.base.heading;
      mesh.renderOrder = -10 + layer;
      group.add(mesh);
    };
    if (site.material) floor(0, A, '#6e4a32', 2.3);
    floor(0, Math.min(A, slab), '#a3a096', 2.4);
    if (shell === 'fence') {
      own.forEach((edge, n) => {
        const p = this.edgeSpot(edge, 0);
        const across = edge[0] === 'a';
        if (fence > n) for (const end of [-1, 1]) put(0.1, 2, 0.1, '#5a5a58', across ? p.a : p.a + end, across ? p.o + end : p.o, 0);
        if (fence > own.length + n) for (const y of [0.05, 0.5, 0.9, 1.35, 1.78]) put(across ? CELL : 0.04, 0.04, across ? 0.04 : CELL, '#8a8e8e', p.a, p.o, y);
      });
      return;
    }
    // Concrete posts at the corners, their steel sticking out until the roof is on.
    const eaves = this.eaves(site);
    if (f > STAGE.slab) {
      const tall = shell === 'none' ? Math.min(eaves, span(STAGE.slab, STAGE.walls) * eaves + 0.2) : Math.min(eaves, (laid / Math.max(1, Math.ceil(own.length / 2))) * 0.2 + 0.2);
      const inset = shell === 'none' ? 0.3 : 0;
      for (const a of [a0 + inset, a0 + A - inset]) {
        for (const o of [o0 + inset, o0 + O - inset]) {
          put(0.24, tall, 0.24, '#98958c', a, o, 0);
          if (!roofed) for (const [x, z] of [[-0.06, -0.06], [0.06, 0.06]] as const) put(0.025, 0.55, 0.025, '#5a3a2a', a + x, o + z, tall);
        }
      }
    }
    // The walls: bare brick as far as they have got, round the doors and windows; then plaster, then paint.
    own.forEach((edge, n) => {
      const height = this.heightOf(site, own.length, n);
      if (height <= 0) return;
      const frame = frames.find((other) => other.key === edge);
      const material = coats[n] === 2 ? '#d8d2c2' : coats[n] === 1 ? '#a29e94' : 'brick';
      const p = this.edgeSpot(edge, 0);
      const across = edge[0] === 'a';
      const piece = (length: number, from: number, to: number, shift: number): void => {
        const top = Math.min(to, height);
        if (top - from < 0.02) return;
        if (across) put(length, top - from, 0.2, material, p.a, p.o + shift, from);
        else put(0.2, top - from, length, material, p.a + shift, p.o, from);
      };
      if (!frame) return piece(CELL, 0, WALL, 0);
      const [width, sill, head] = frame.kind === 'door' ? [DOOR_WIDTH, 0, DOOR_HEIGHT] : [WINDOW.width, WINDOW.sill, WINDOW.head];
      piece(width, 0, sill, 0);
      for (const end of [-1, 1]) piece((CELL - width) / 2, 0, WALL, (end * (CELL + width)) / 4);
      piece(width, head, WALL, 0);
      // The concrete lintel over the hole.
      if (height > head) {
        if (across) put(width + 0.3, 0.14, 0.23, '#98958c', p.a, p.o, head);
        else put(0.23, 0.14, width + 0.3, '#98958c', p.a, p.o, head);
      }
      if (frames.indexOf(frame) >= hung) return;
      if (frame.kind === 'window') windowSash((w, h, d, color, a, o, y) => put(w, h, d, color, a, o, y), across, p.a, p.o);
      else if (across) put(DOOR_WIDTH, DOOR_HEIGHT, 0.08, '#7a5232', p.a, p.o, 0);
      else put(0.08, DOOR_HEIGHT, DOOR_WIDTH, '#7a5232', p.a, p.o, 0);
    });
    this.drawScaffold(site, own, boards, put);
    // The roof: rafters across one by one, then the sheets over them.
    for (let n = 0; n <= Math.min(roofed, strips - 1); n += 1) if (roofed) put(O + 0.3, 0.14, 0.09, '#a87f48', a0 + ((n + 0.5) * A) / strips, o0 + O / 2, eaves - 0.02);
    for (let n = 0; n < roofed - strips; n += 1) put(O + 0.2, 0.09, A / strips + 0.04, one.roof, a0 + ((n + 0.5) * A) / strips, o0 + O / 2, eaves + 0.12 + (n % 2) * 0.03);
    if (shell === 'open' && roofed) put(0.2, 0.24, A, '#98958c', a0 + A / 2, o0, eaves - 0.26);
    if (site.kind === 'bomba' && hung) {
      put(0.55, 1.6, 0.85, '#d23a2a', a0 + A / 2, o0 + O / 2, 0.15);
      put(1.0, 0.15, 2.2, '#c9c4b6', a0 + A / 2, o0 + O / 2, 0);
    }
    // The ladder against it while they are on the roof, and the mortar box by the site.
    const drop = this.dropSpot(site);
    if (site.material) {
      put(0.9, 0.2, 1.3, '#8a6a44', drop.a - 1.7, drop.o, 0);
      put(0.76, 0.04, 1.16, '#8f8c84', drop.a - 1.7, drop.o, 0.19);
      if (laid && f < STAGE.walls) for (let n = 0; n < 3; n += 1) this.at(group, 0.5, 0.4, 0.5, 'brick', drop.a + 1.5 + (n % 2) * 0.55, drop.o, n > 1 ? 0.4 : 0);
    }
    if (f > STAGE.walls - 0.03 && f < STAGE.roof) {
      const foot = this.ladderSpot(site);
      const m = this.middle(site);
      const steps = ladder(eaves + 0.9);
      const p = this.world(foot);
      const toward = this.world(Math.abs(drop.a - m.a) > Math.abs(drop.o - m.o) ? { a: m.a, o: foot.o } : { a: foot.a, o: m.o });
      steps.rotation.order = 'YXZ';
      steps.rotation.set(-1.32, Math.atan2(toward.x - p.x, toward.z - p.z), 0);
      steps.position.set(lerp(p.x, toward.x, 0.05), (eaves + 0.9) / 2, lerp(p.z, toward.z, 0.05));
      group.add(steps);
    }
  }

  /** Tube frames a wall piece long, three boards across them, a rail and a brace on the outside. */
  private drawScaffold(site: Site, own: string[], boards: boolean[], put: (w: number, h: number, d: number, material: string, a: number, o: number, y: number) => THREE.Mesh): void {
    const tube = '#c9772b';
    const wood = ['#b58d58', '#a57d4a', '#c09a66'];
    const posts = new Set<string>();
    const post = (a: number, o: number, tall: number): void => {
      const key = `${a.toFixed(1)} ${o.toFixed(1)}`;
      if (posts.has(key)) return;
      posts.add(key);
      put(0.06, tall, 0.06, tube, a, o, 0);
      put(0.16, 0.03, 0.16, '#6a5038', a, o, 0);
    };
    own.forEach((edge, n) => {
      if (!boards[n]) return;
      const across = edge[0] === 'a';
      const [wall, mid] = [this.edgeSpot(edge, 0, site), this.edgeSpot(edge, BOARDS_OFF, site)];
      const out = Math.sign(across ? mid.a - wall.a : mid.o - wall.o);
      // `off` metres from the wall, `along` it from the middle of the piece.
      const spot = (off: number, along: number): Spot => (across ? { a: wall.a + out * off, o: wall.o + along } : { a: wall.a + along, o: wall.o + out * off });
      const bar = (thick: number, high: number, long: number, color: string, p: Spot, y: number): THREE.Mesh => (across ? put(long, high, thick, color, p.a, p.o, y) : put(thick, high, long, color, p.a, p.o, y));
      for (const end of [-1, 1]) {
        const [near, far] = [spot(0.24, end), spot(1, end)];
        post(near.a, near.o, BOARDS);
        post(far.a, far.o, BOARDS + 1);
        const beam = spot(0.62, end);
        if (across) put(0.05, 0.05, 0.8, tube, beam.a, beam.o, BOARDS - 0.1).rotation.y += Math.PI / 2;
        else put(0.8, 0.05, 0.05, tube, beam.a, beam.o, BOARDS - 0.1);
      }
      for (let k = 0; k < 3; k += 1) bar(0.24, 0.05, CELL + 0.02, wood[(k + n) % 3]!, spot(0.36 + k * 0.26, 0), BOARDS - 0.05);
      for (const y of [BOARDS + 0.5, BOARDS + 0.95]) bar(0.05, 0.05, CELL, tube, spot(1, 0), y);
      const brace = bar(0.04, 0.04, Math.hypot(CELL, BOARDS - 0.2), tube, spot(1, 0), BOARDS / 2 - 0.05);
      brace.rotation.order = 'YXZ';
      brace.rotation[across ? 'z' : 'x'] = (n % 2 ? 1 : -1) * Math.atan2(BOARDS - 0.2, CELL);
      // The corner between two runs, boarded over.
      const next = (n + 1) % own.length;
      const turn = next !== n && boards[next] ? this.corner(site, edge, own[next]!) : false;
      if (!turn) return;
      put(0.8, 0.05, 0.8, wood[1]!, turn.a, turn.o, BOARDS - 0.05);
      const centre = this.middle(site);
      post(turn.a + Math.sign(turn.a - centre.a) * 0.38, turn.o + Math.sign(turn.o - centre.o) * 0.38, BOARDS + 1);
    });
  }

  /** The player within `reach` of a spot (set each frame by the game). */
  onlooker: (at: { x: number; z: number }, reach: number) => boolean = () => false;
}
