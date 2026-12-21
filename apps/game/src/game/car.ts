import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ps1Material, onLand } from '../render/ps1';
import { buildFigure, seatRider } from './effects';

/**
 * The vehicles of the 1990s road, all generic (tipo Blazer, tipo Gol, tipo
 * Santana, tipo Kombi, tipo Veraneio, caminhão jacaré, ônibus, moto): no real make or badge.
 * Built in code from a few low-poly volumes: a dentable lower body, a glass
 * "greenhouse" with sloped screens, and loose parts (bumpers, hood, doors) that
 * a crash can tear off.
 */
export type VehicleKind = 'patrol' | 'hatch' | 'sedan' | 'van' | 'suv' | 'dually' | 'truck' | 'bus' | 'moto';

/** A part that comes off in a crash. */
export interface Part {
  readonly mesh: THREE.Mesh;
  readonly kind: 'bumper' | 'hood' | 'door' | 'trunk' | 'mirror';
  /** Metres per second of impact it still takes before it tears off. */
  hp: number;
}

export interface CarModel {
  readonly root: THREE.Group;
  /** Body and everything on it: pitches and rolls on the suspension; the wheels stay put. */
  readonly chassis: THREE.Group;
  /** The dentable lower body. */
  readonly body: THREE.Mesh;
  /** Front-left, front-right, rear-left, rear-right; null once a wheel has flown off. */
  readonly wheels: (THREE.Mesh | null)[];
  readonly length: number;
  readonly width: number;
  readonly wheelRadius: number;
  /** The light bar's two halves (red, blue) on a patrol vehicle; empty otherwise. */
  readonly beacons: THREE.Mesh[];
  /** Height of the roof, m. */
  readonly roof: number;
  readonly parts: Part[];
  /** The windscreen pane; null once it shattered. */
  windscreen: THREE.Mesh | null;
  /** Side and rear panes: each shatters on its own. */
  readonly windows: THREE.Mesh[];
  /** Head, tail and indicator lamps (unlit materials): a hit nearby breaks them. */
  readonly lights: THREE.Mesh[];
  /** Pillars, glass and roof as one group: it crushes when the vehicle rolls. */
  readonly cabin: THREE.Group | null;
  /** Meshes a hit dents (each with its own geometry): the body, the roof. */
  readonly dentables: THREE.Mesh[];
  /** Crates on a truck's bed: they spill in a crash. */
  readonly cargo: THREE.Mesh[];
  /** The rider of a motorcycle, thrown off in any real hit. */
  rider: THREE.Group | null;
  readonly kind: VehicleKind;
  /** Axle positions along the body, m (+ forward): the physics' wheelbase. */
  readonly axleFront: number;
  readonly axleRear: number;
}

export interface CarSpec {
  kind: VehicleKind;
  color: THREE.ColorRepresentation;
  /** Second colour: the roof of a two-tone van, the stripe of a bus, a rider's shirt. */
  accent?: THREE.ColorRepresentation;
  /**
   * A truck built as a tow truck: a steel flatbed and a winch boom instead of the wooden bed.
   * The JC 20 built as the post's wrecker: the PRB's colours, a boom and an underlift.
   */
  tow?: boolean;
}

interface Shape {
  length: number;
  width: number;
  /** Lower body height, to the beltline. */
  low: number;
  wheel: number;
  /** Greenhouse: rear bottom, rear top, front top, front bottom (shares of the length, + forward), height. */
  glass: [number, number, number, number, number];
  /** How much lower the hood's front edge sits than the beltline, m: the hood slopes down to it. */
  hoodDrop: number;
  /** Front and rear axle (shares of the length, + forward). */
  axles: [number, number];
  /** Doors per side: centre and length (shares of the length). */
  doors: [number, number][];
  /** A tailgate or hatch on the rear face (a sedan has a trunk lid instead). */
  tailgate: boolean;
  /** Height of the body's bottom edge, m; by default a little above the wheel's centre. */
  bottom?: number;
  /** Bumper height and centre height, m. */
  bumper?: [number, number];
  /** An open bed behind the cab, m long: the body stops at the cab and the bed is built apart. */
  bed?: number;
}

/**
 * The patrol's numbers come from the owner's blueprint of a tipo Blazer
 * (docs/referencias/blazer.png): 4.60 × 1.73 × 1.67 m, wheelbase 2.72 m,
 * wheels 0.70 m, beltline 1.2 m, windscreen from 1.37 m behind the nose.
 * The hatch, the sedan, the van and the large utility follow their blueprints too.
 */
const SHAPES: Record<'patrol' | 'hatch' | 'sedan' | 'van' | 'suv' | 'dually', Shape> = {
  patrol: {
    length: 4.6,
    width: 1.73,
    low: 0.82,
    wheel: 0.35,
    bottom: 0.38,
    bumper: [0.3, 0.52],
    glass: [-0.478, -0.45, 0.067, 0.2, 0.42],
    hoodDrop: 0.2,
    axles: [0.3, -0.29],
    doors: [
      [0.057, 0.245],
      [-0.157, 0.18],
    ],
    tailgate: true,
  },
  // Tipo Gol, from docs/referencias/hatch-blueprint.png: 3.93 m over the bumpers (the body is
  // 3.61 m, each bumper adds 0.16 m), 1.65 × 1.41 m, wheelbase 2.47 m, wheels 0.575 m, sill at
  // 0.28 m, beltline 0.93 m, hood front edge 0.76 m, four doors.
  hatch: {
    length: 3.61,
    width: 1.65,
    low: 0.65,
    wheel: 0.29,
    bottom: 0.28,
    bumper: [0.28, 0.43],
    glass: [-0.512, -0.359, 0.061, 0.224, 0.424],
    hoodDrop: 0.17,
    axles: [0.342, -0.342],
    doors: [
      [0.057, 0.29],
      [-0.191, 0.2],
    ],
    tailgate: true,
  },
  // Tipo Santana, from docs/referencias/sedan-blueprint.png: 4.58 m over the bumpers (body
  // 4.26 m), 1.70 × 1.42 m, wheelbase 2.55 m, overhangs 0.92 and 1.11 m, wheels 0.60 m. Measured
  // on the drawing: sill 0.33, beltline 0.94, hood front edge 0.82, windscreen from 1.33 to
  // 1.93 m behind the nose, roof to 1.21 m and rear glass to 0.64 m from the tail.
  sedan: {
    length: 4.26,
    width: 1.7,
    low: 0.61,
    wheel: 0.3,
    bottom: 0.33,
    bumper: [0.15, 0.51],
    glass: [-0.387, -0.254, 0.085, 0.225, 0.42],
    hoodDrop: 0.12,
    axles: [0.322, -0.277],
    doors: [
      [0.088, 0.268],
      [-0.138, 0.183],
    ],
    tailgate: false,
  },
  // Tipo Kombi, from docs/referencias/van-blueprint.png: 4.40 m over the bumpers (body 4.08 m),
  // 1.77 × 1.91 m, wheelbase 2.40 m, overhangs 0.80 and 1.20 m, wheels 0.68 m. The drawing's
  // heights come out 7% short of its own 1.91 label, so they were scaled up to it: sill 0.375,
  // beltline 1.27; windscreen from 0.18 to 0.54 m behind the nose. The sliding door is drawn as
  // a second door on both sides.
  van: {
    length: 4.08,
    width: 1.77,
    low: 0.895,
    wheel: 0.34,
    bottom: 0.375,
    bumper: [0.17, 0.42],
    glass: [-0.495, -0.49, 0.407, 0.496, 0.58],
    hoodDrop: 0,
    axles: [0.343, -0.245],
    doors: [
      [0.317, 0.257],
      [0.06, 0.257],
    ],
    tailgate: true,
  },
  // Tipo Veraneio, from docs/referencias/veraneio-blueprint.png: 4.85 m over the bumpers (body
  // 4.53 m), 1.95 × 1.95 m, wheelbase 2.92 m, wheels 0.76 m. The drawing's heights come out 17%
  // short of its own 1.95 label, so they were scaled up to it; its overhang labels (0.85 and
  // 1.08) do not match the drawing either, which gives 0.73 and 1.20 and was used. Measured on the
  // drawing: sill 0.42, beltline 1.35, hood front edge 1.24, windscreen from 1.24 to 1.71 m
  // behind the nose, an upright tail with the glass in the tailgate, doors of 1.00 and 0.79 m.
  suv: {
    length: 4.53,
    width: 1.95,
    low: 0.93,
    wheel: 0.38,
    bottom: 0.42,
    bumper: [0.2, 0.52],
    glass: [-0.495, -0.488, 0.158, 0.262, 0.54],
    hoodDrop: 0.11,
    axles: [0.374, -0.27],
    doors: [
      [0.114, 0.221],
      [-0.085, 0.174],
    ],
    tailgate: true,
  },
  // The post's civilian pickup, the JC 20 (docs/referencias/cabine-dupla-blueprint.png): a double
  // cab with dual rear wheels, 5.35 × 1.99 × 1.88 m, wheelbase 3.23, overhangs 0.94 and 1.18,
  // wheels 0.79. The drawn heights fall 14% short of the 1.88 label and were scaled to it; its
  // drawn wheelbase is long, so the labels were used. Measured on the drawing: sill 0.42,
  // beltline 1.25, hood front edge 1.18, windscreen from 1.15 to 1.54 m behind the nose, the cab
  // ending 3.11 m behind it, doors of 0.98 and 0.83 m, a 2.24 m bed, bumpers centred at 0.54.
  dually: {
    length: 5.35,
    width: 1.99,
    low: 0.83,
    wheel: 0.395,
    bottom: 0.42,
    bumper: [0.21, 0.54],
    glass: [-0.0813, -0.0804, 0.212, 0.285, 0.63],
    hoodDrop: 0.08,
    axles: [0.3243, -0.2794],
    doors: [
      [0.1654, 0.183],
      [-0.0037, 0.155],
    ],
    tailgate: false,
    bed: 2.24,
  },
};

/** The JC 20's paint, after the owner's photo: beige, a fade of orange, red and brown along the side. */
const JC_STRIPES = ['#e8902a', '#c8382a', '#6a2a1c'];

/** A small painted sign: lettering on a transparent plate (a door script, a badge). */
function lettering(lines: [string, number, string][], w: number, h: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 48;
  const g = canvas.getContext('2d')!;
  lines.forEach(([text, size, color], n) => {
    g.fillStyle = color;
    g.font = `bold ${size}px monospace`;
    g.textAlign = 'center';
    g.fillText(text, 48, n === 0 ? 24 : 42);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), onLand(new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.4 })));
}

const GLASS = '#25313a';
const PANE = '#3a4a54';
/** The patrol's light roof, after the reference photo. */
const ROOF_LIGHT = '#d8d6ce';
const TRIM = '#2a2a2a';
const HEADLAMP = '#fff1c0';
const TAILLAMP = '#c0201a';
const INDICATOR = '#e8902a';
/** Reversing lamps: clear glass, white when lit. */
const REVERSELAMP = '#c9c6bc';
const HUB = '#9a9a96';

/** A prism from a side profile (z forward, y up), extruded across the width. */
function prism(profile: [number, number][], width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.translate(0, 0, -width / 2);
  // The shape's x becomes forward (z), the extrusion becomes the width (x).
  geometry.rotateY(-Math.PI / 2);
  return geometry;
}

function box(
  w: number,
  h: number,
  d: number,
  color: THREE.ColorRepresentation,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D,
  segments = false,
  pull = 0,
): THREE.Mesh {
  // A dentable box gets a vertex every ~0.5 m, so a dent stays where the hit was.
  const cells = (size: number, step: number): number => Math.max(2, Math.min(28, Math.round(size / step)));
  const geometry = segments ? new THREE.BoxGeometry(w, h, d, cells(w, 0.45), cells(h, 0.4), cells(d, 0.5)) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geometry, ps1Material(color, pull));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** Lights read as light: unlit, each with its own material so it can go dark when it breaks. */
function lamp(w: number, h: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, parent: THREE.Object3D, lights?: THREE.Mesh[]): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), onLand(new THREE.MeshBasicMaterial({ color })));
  mesh.position.set(x, y, z);
  // What it is, for the lamps' logic (see lamps.ts): head, tail (and brake), reversing or indicator.
  mesh.userData.lamp = color === HEADLAMP ? 'head' : color === TAILLAMP ? 'tail' : color === REVERSELAMP ? 'reverse' : 'indicator';
  mesh.userData.color = new THREE.Color(color);
  parent.add(mesh);
  lights?.push(mesh);
  return mesh;
}

function shade(color: THREE.ColorRepresentation, amount: number): THREE.Color {
  return new THREE.Color(color).multiplyScalar(amount);
}

/**
 * The PRB's livery, after the owner's reference photo of a 1990s–2000s highway
 * patrol utility: navy body, a yellow band with a navy line along the sides, a
 * white centre panel with red edges on the hood, yellow "teeth" beside it, a long
 * light bar. No crest, no lettering, no badge: the institution is fictional.
 */
function livery(
  chassis: THREE.Group,
  parts: Part[],
  beacons: THREE.Mesh[],
  d: { width: number; length: number; base: number; low: number; roof: number; front: number; frontTop: number; drop: number },
  /** The cabin group (light bar and rails ride on it, so they go down with a crushed roof) and its height. */
  cabin: THREE.Object3D,
  cabinY: number,
): void {
  const yellow = '#e8b62a';
  const navy = '#1c2440';
  // Depth pull of paint over the body, and of the navy line over the yellow band (see ps1Material).
  const paint = 0.0015;
  const line = 0.003;
  const bandY = d.base + d.low * 0.5;
  // The band rides on each door (so it goes with a torn-off door) and on the fixed panels between.
  const doors = parts.filter((p) => p.kind === 'door');
  for (const door of doors) {
    const g = door.mesh.geometry as THREE.BoxGeometry;
    const along = g.parameters.depth;
    const side = Math.sign(door.mesh.position.x);
    box(0.012, 0.3, along, yellow, side * 0.03, bandY - door.mesh.position.y, 0, door.mesh, false, paint);
    box(0.014, 0.07, along, navy, side * 0.035, bandY - door.mesh.position.y, 0, door.mesh, false, line);
  }
  const fronts = doors.map((door) => door.mesh.position.z + (door.mesh.geometry as THREE.BoxGeometry).parameters.depth / 2);
  const rears = doors.map((door) => door.mesh.position.z - (door.mesh.geometry as THREE.BoxGeometry).parameters.depth / 2);
  const doorFront = Math.max(...fronts);
  const doorRear = Math.min(...rears);
  for (const side of [-1, 1]) {
    const x = side * (d.width / 2 + 0.008);
    for (const [from, to] of [
      [doorFront, d.front - 0.05],
      [-d.front + 0.05, doorRear],
    ] as const) {
      box(0.012, 0.3, to - from, yellow, x, bandY, (from + to) / 2, chassis, false, paint);
      box(0.014, 0.07, to - from, navy, x + side * 0.004, bandY, (from + to) / 2, chassis, false, line);
    }
  }
  // The hood: a white centre panel with red edges, yellow teeth either side.
  const hood = parts.find((p) => p.kind === 'hood')?.mesh;
  if (hood) {
    const g = hood.geometry;
    g.computeBoundingBox();
    const bounds = g.boundingBox!;
    const start = bounds.min.z;
    const run = bounds.max.z - start;
    const slope = Math.atan2(d.drop, run);
    const plank = (w: number, color: string, x: number): void => {
      const mesh = box(w, 0.012, Math.hypot(run, d.drop) * 0.98, color, x, 0.05 + d.drop / 2 + 0.008, start + run / 2, hood, false, paint);
      mesh.rotation.x = slope;
    };
    plank(d.width * 0.34, '#f2f0ea', 0);
    for (const side of [-1, 1]) plank(0.05, '#c8282a', side * d.width * 0.19);
    for (let tooth = 0; tooth < 4; tooth += 1) {
      const z = start + run * (0.15 + tooth * 0.22);
      const y = 0.05 + d.drop * (1 - (z - start) / run) + 0.008;
      for (const side of [-1, 1]) {
        const mesh = box(0.1, 0.012, run * 0.12, yellow, side * d.width * 0.29, y, z, hood, false, paint);
        mesh.rotation.x = slope;
      }
    }
  }
  // A light roof, as on the photo (the roof slab itself is painted: see ROOF_LIGHT), and the
  // long light bar (two halves: the giroflex).
  for (const [side, color] of [
    [1, '#5a1410'],
    [-1, '#101a4a'],
  ] as const) {
    const half = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.42, 0.15, 0.3), onLand(new THREE.MeshBasicMaterial({ color })));
    half.position.set(side * d.width * 0.215, d.roof + 0.1 - cabinY, d.frontTop * d.length - 0.3);
    cabin.add(half);
    beacons.push(half);
  }
  box(d.width * 0.9, 0.05, 0.36, '#2a2a2a', 0, d.roof + 0.02 - cabinY, d.frontTop * d.length - 0.3, cabin);
  // Roof rails, as on the blueprint.
  for (const side of [-1, 1]) box(0.05, 0.05, d.length * 0.38, '#3a3a3a', side * d.width * 0.36, d.roof + 0.04 - cabinY, -d.length * 0.1, cabin);
}

/**
 * Merges the plain fixed meshes directly under `group` into one, the colour of each
 * kept as vertex colour. Skips anything in `keep`, anything with children, unlit
 * lamps and pulled paint (it needs its own depth pull).
 */
function bake(group: THREE.Object3D, keep: Set<THREE.Object3D>): void {
  const geometries: THREE.BufferGeometry[] = [];
  for (const child of [...group.children]) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || keep.has(mesh) || mesh.children.length > 0) continue;
    const material = mesh.material as THREE.MeshLambertMaterial;
    if (!(material instanceof THREE.MeshLambertMaterial) || material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) continue;
    mesh.updateMatrix();
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', source.getAttribute('position'));
    geometry.setAttribute('normal', source.getAttribute('normal'));
    geometry.applyMatrix4(mesh.matrix);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) material.color.toArray(colors, index * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(geometry);
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  if (geometries.length === 0) return;
  const merged = mergeGeometries(geometries);
  if (!merged) return;
  // Its own material: a burning car chars its paint by tinting it.
  const material = ps1Material('#ffffff');
  material.vertexColors = true;
  group.add(new THREE.Mesh(merged, material));
}

/**
 * Headlamps at the front face and tail lamps at the back, a pair each, set in a dark
 * bezel, with amber indicators beside them and a blank plate (no lettering) in the middle.
 */
function lamps(width: number, y: number, front: number, parent: THREE.Object3D, lights: THREE.Mesh[], spread = 0.34, plateY = y - 0.2): void {
  for (const side of [-1, 1]) {
    box(0.32, 0.2, 0.04, TRIM, side * width * spread, y, front + 0.005, parent);
    lamp(0.26, 0.14, HEADLAMP, side * width * spread, y, front + 0.03, parent, lights);
    lamp(0.08, 0.1, INDICATOR, side * width * (spread + 0.13), y, front + 0.02, parent, lights);
    box(0.34, 0.18, 0.04, TRIM, side * width * (spread + 0.03), y + 0.03, -front - 0.005, parent);
    lamp(0.28, 0.12, TAILLAMP, side * width * (spread + 0.03), y + 0.03, -front - 0.03, parent, lights);
    lamp(0.08, 0.12, INDICATOR, side * width * (spread - 0.09), y + 0.03, -front - 0.02, parent, lights);
    lamp(0.1, 0.12, REVERSELAMP, side * (width * (spread - 0.09) - 0.1), y + 0.03, -front - 0.02, parent, lights);
  }
  for (const end of [1, -1]) box(0.4, 0.13, 0.03, '#e8e4d8', 0, plateY, end * (front + 0.02), parent);
}

/**
 * The outline of a side window: the greenhouse's trapezoid (rear bottom, front bottom,
 * front top, rear top along z; 0 and `height` in y), inset by `margin` and cut to z0..z1.
 */
function windowOutline(rb: number, fb: number, ft: number, rt: number, height: number, margin: number, z0: number, z1: number): [number, number][] {
  const y0 = margin;
  const y1 = height - margin;
  const rearAt = (y: number): number => rb + ((rt - rb) * y) / height + margin;
  const frontAt = (y: number): number => fb + ((ft - fb) * y) / height - margin;
  let polygon: [number, number][] = [
    [rearAt(y0), y0],
    [frontAt(y0), y0],
    [frontAt(y1), y1],
    [rearAt(y1), y1],
  ];
  // Cuts the polygon to z >= limit (sign 1) or z <= limit (sign -1).
  const clip = (limit: number, sign: number): void => {
    const out: [number, number][] = [];
    polygon.forEach((point, index) => {
      const next = polygon[(index + 1) % polygon.length]!;
      const inside = (p: [number, number]): boolean => (p[0] - limit) * sign >= 0;
      if (inside(point)) out.push(point);
      if (inside(point) !== inside(next)) {
        const t = (limit - point[0]) / (next[0] - point[0]);
        out.push([limit, point[1] + (next[1] - point[1]) * t]);
      }
    });
    polygon = out;
  };
  clip(z0, 1);
  clip(z1, -1);
  return polygon;
}

/** A thin bar from (z0, y0) to (z1, y1) in the side plane at x: a pillar or a frame. */
function bar(color: THREE.ColorRepresentation, x: number, z0: number, y0: number, z1: number, y1: number, thick: number, parent: THREE.Object3D): THREE.Mesh {
  const length = Math.hypot(z1 - z0, y1 - y0);
  const mesh = box(0.04, length, thick, color, x, (y0 + y1) / 2, (z0 + z1) / 2, parent);
  mesh.rotation.x = Math.atan2(z1 - z0, y1 - y0);
  return mesh;
}

/** An arch over a wheel: three short boxes around its top, a shade darker than the body. */
function wheelArch(color: THREE.ColorRepresentation, x: number, z: number, radius: number, parent: THREE.Object3D): void {
  const r = radius + 0.07;
  for (const angle of [-0.85, 0, 0.85]) {
    const piece = box(0.08, 0.07, r * 0.95, color, x, radius + Math.cos(angle) * r, z + Math.sin(angle) * r, parent);
    piece.rotation.x = angle;
  }
}

/**
 * An open pickup bed behind the cab: floor, sides and a tailgate (a loose part), flares over the
 * dual rear wheels.
 */
function pickupBed(
  chassis: THREE.Group,
  parts: Part[],
  color: THREE.ColorRepresentation,
  d: { width: number; front: number; base: number; low: number; bed: number; axleRear: number; wheel: number; cabRear: number },
): void {
  const inner = d.width * 0.94;
  const start = -d.front;
  const end = start + d.bed;
  const mid = (start + end) / 2;
  const wall = 0.06;
  // The floor, ribbed, a little above the sill; the sides up to the cab's beltline.
  box(inner, 0.08, d.bed, shade(color, 0.6), 0, d.base + 0.12, mid, chassis);
  for (let rib = -0.4; rib <= 0.4; rib += 0.2) box(0.03, 0.015, d.bed - 0.1, shade(color, 0.5), rib * inner, d.base + 0.17, mid, chassis);
  for (const side of [-1, 1]) {
    box(wall, d.low, d.bed, color, side * (inner / 2 - wall / 2), d.base + d.low / 2, mid, chassis);
    // The rail on top of the side, and its stake pockets.
    box(wall + 0.04, 0.04, d.bed, shade(color, 0.9), side * (inner / 2 - wall / 2), d.base + d.low + 0.02, mid, chassis);
    // The flares over the dual wheels, out to the outer tyre.
    box(0.26, 0.36, d.wheel * 3.1, color, side * (inner / 2 + 0.11), d.wheel * 2 + 0.03, d.axleRear, chassis);
    box(0.27, 0.06, d.wheel * 3.2, TRIM, side * (inner / 2 + 0.11), d.wheel * 2 - 0.15, d.axleRear, chassis);
  }
  // The bed's front wall rises behind the cab; the dark inside of the box shows from above.
  box(inner, d.low, wall, color, 0, d.base + d.low / 2, end - wall / 2, chassis);
  box(inner - wall * 2, d.low * 0.75, d.bed - wall * 2, shade(color, 0.3), 0, d.base + 0.16 + d.low * 0.375, mid, chassis);
  parts.push({ mesh: box(inner, d.low * 0.92, 0.05, shade(color, 0.95), 0, d.base + d.low * 0.5, start - 0.02, chassis), kind: 'trunk', hp: 8 });
}

/**
 * The JC 20 as the post's wrecker (owner, 21/12): the PRB's navy with the yellow band and its
 * navy line, "PRB / GUINCHO" on the doors, a red and blue light bar, and on the bed a yellow
 * boom over the tail with the winch cable's pulley, and an underlift under the bumper that
 * takes a car by its front wheels. `root.userData.winch` is the pulley (chassis frame) and
 * `root.userData.lift` the underlift, hinged at the bumper (rotation.x raises it).
 */
function wreckerDress(
  root: THREE.Group,
  chassis: THREE.Group,
  parts: Part[],
  beacons: THREE.Mesh[],
  d: { width: number; front: number; base: number; low: number; bed: number; height: number; roofZ: number; roofLength: number },
  cab: THREE.Object3D,
): void {
  const yellow = '#e8b62a';
  const navy = '#1c2440';
  const paint = 0.0015;
  const line = 0.003;
  const bandY = d.base + d.low * 0.5;
  const doors = parts.filter((p) => p.kind === 'door');
  for (const door of doors) {
    const along = (door.mesh.geometry as THREE.BoxGeometry).parameters.depth;
    const side = Math.sign(door.mesh.position.x);
    box(0.012, 0.24, along, yellow, side * 0.03, bandY - door.mesh.position.y, 0, door.mesh, false, paint);
    box(0.014, 0.06, along, navy, side * 0.035, bandY - door.mesh.position.y, 0, door.mesh, false, line);
  }
  const fronts = doors.map((door) => door.mesh.position.z + (door.mesh.geometry as THREE.BoxGeometry).parameters.depth / 2);
  const doorFront = Math.max(...fronts);
  const bedFront = -d.front + d.bed;
  const inner = d.width * 0.94;
  for (const side of [-1, 1]) {
    const x = side * (d.width / 2 + 0.008);
    box(0.012, 0.24, d.front * 0.55 - doorFront, yellow, x, bandY, (doorFront + d.front * 0.55) / 2, chassis, false, paint);
    box(0.014, 0.06, d.front * 0.55 - doorFront, navy, x + side * 0.004, bandY, (doorFront + d.front * 0.55) / 2, chassis, false, line);
    box(0.012, 0.24, d.bed - 0.1, yellow, side * (inner / 2 + 0.008), bandY, (bedFront - d.front) / 2, chassis, false, paint);
    box(0.014, 0.06, d.bed - 0.1, navy, side * (inner / 2 + 0.012), bandY, (bedFront - d.front) / 2, chassis, false, line);
    box(0.16, 0.04, doorFront - bedFront + 0.2, '#3a3a3a', side * (d.width / 2 + 0.08), d.base - 0.05, (doorFront + bedFront) / 2, chassis);
  }
  const front = doors.reduce((a, b) => (b.mesh.position.z > a.mesh.position.z ? b : a), doors[0]!);
  for (const door of doors.filter((p) => Math.abs(p.mesh.position.z - front.mesh.position.z) < 0.01)) {
    const side = Math.sign(door.mesh.position.x);
    const sign = lettering(
      [
        ['PRB', 26, '#f2efe6'],
        ['GUINCHO', 15, '#e8b62a'],
      ],
      0.6,
      0.3,
    );
    sign.position.set(side * 0.04, bandY + 0.3 - door.mesh.position.y, -0.05);
    sign.rotation.y = side * Math.PI / 2;
    door.mesh.add(sign);
  }
  // The light bar: red and blue halves, as on the patrol (the giroflex works the same).
  for (const [side, color] of [
    [1, '#5a1410'],
    [-1, '#101a4a'],
  ] as const) {
    const half = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.4, 0.14, 0.28), onLand(new THREE.MeshBasicMaterial({ color })));
    half.position.set(side * d.width * 0.205, d.height + 0.13, d.roofZ + d.roofLength / 2 - 0.25);
    cab.add(half);
    beacons.push(half);
  }
  box(d.width * 0.86, 0.05, 0.34, '#2a2a2a', 0, d.height + 0.04, d.roofZ + d.roofLength / 2 - 0.25, cab);
  // The boom: two yellow legs from the bed's tail up to a head over the tailgate, the pulley there.
  const tail = -d.front + 0.35;
  const floor = d.base + 0.16;
  const headY = floor + 1.25;
  const headZ = -d.front - 0.15;
  const legs = new THREE.Group();
  chassis.add(legs);
  for (const side of [-1, 1]) {
    const footZ = tail + 0.9;
    const run = Math.hypot(headY - floor, footZ - headZ);
    const leg = box(0.09, run, 0.09, yellow, side * inner * 0.3, (floor + headY) / 2, (footZ + headZ) / 2, legs);
    leg.rotation.x = -Math.atan2(footZ - headZ, headY - floor);
    leg.rotation.z = -side * 0.12;
  }
  box(inner * 0.5, 0.1, 0.14, yellow, 0, headY, headZ, legs);
  const pulley = box(0.08, 0.22, 0.22, '#3a3a3a', 0, headY - 0.06, headZ - 0.1, legs);
  pulley.rotation.x = Math.PI / 4;
  // The winch drum at the boom's feet, and two amber work lamps on the head.
  box(inner * 0.55, 0.22, 0.22, '#3a3a3a', 0, floor + 0.13, tail + 0.95, chassis);
  for (const side of [-1, 1]) box(0.09, 0.07, 0.07, '#f0a030', side * inner * 0.22, headY + 0.08, headZ, legs);
  root.userData.winch = new THREE.Vector3(0, headY - 0.12, headZ - 0.2);
  // The underlift: an arm from under the bumper with a crossbar and two wheel forks, folded up
  // against the tail when empty.
  const lift = new THREE.Group();
  lift.position.set(0, d.base - 0.05, -d.front - 0.05);
  chassis.add(lift);
  box(0.14, 0.1, 1.0, '#2e2e2c', 0, 0, -0.5, lift);
  box(d.width * 0.82, 0.09, 0.14, yellow, 0, 0, -1.0, lift);
  for (const side of [-1, 1]) {
    box(0.06, 0.07, 0.42, '#2e2e2c', side * d.width * 0.3, 0, -0.95, lift);
    box(0.06, 0.07, 0.42, '#2e2e2c', side * d.width * 0.42, 0, -0.95, lift);
  }
  lift.rotation.x = 1.25;
  root.userData.lift = lift;
}

/**
 * The JC 20's dress: the stripes in a fade along the side (on each door, so they go with it, and
 * on the fender and the bed), a dark rocker, the door script, a diamond-and-star badge, running
 * boards and five amber marker lamps across the roof. All invented: no real make.
 */
function jcLivery(
  chassis: THREE.Group,
  parts: Part[],
  d: { width: number; front: number; base: number; low: number; bed: number; top: number; height: number; roofZ: number; roofLength: number },
  cab: THREE.Object3D,
  face: number,
): void {
  const paint = 0.0015;
  const y0 = d.base + d.low * 0.42;
  const stripe = (parent: THREE.Object3D, x: number, yOffset: number, z: number, along: number): void => {
    JC_STRIPES.forEach((color, n) => box(0.012, 0.075, along, color, x, y0 - n * 0.08 - yOffset, z, parent, false, paint));
  };
  const doors = parts.filter((p) => p.kind === 'door');
  for (const door of doors) {
    const along = (door.mesh.geometry as THREE.BoxGeometry).parameters.depth;
    const side = Math.sign(door.mesh.position.x);
    stripe(door.mesh, side * 0.03, door.mesh.position.y, 0, along);
    box(0.012, 0.12, along, '#1e1a16', side * 0.03, d.base + 0.06 - door.mesh.position.y, 0, door.mesh, false, paint);
  }
  const fronts = doors.map((door) => door.mesh.position.z + (door.mesh.geometry as THREE.BoxGeometry).parameters.depth / 2);
  const doorFront = Math.max(...fronts);
  const bedFront = -d.front + d.bed;
  for (const side of [-1, 1]) {
    const x = side * (d.width / 2 + 0.008);
    // On the front fender, behind the wheel, and along the bed.
    stripe(chassis, x, 0, (doorFront + d.front * 0.55) / 2 + 0.02, d.front * 0.55 - doorFront + 0.04);
    const inner = d.width * 0.94;
    stripe(chassis, side * (inner / 2 + 0.008), 0, (bedFront - d.front) / 2, d.bed - 0.1);
    // Running boards between the wheels.
    box(0.16, 0.04, doorFront - bedFront + 0.2, '#8a8a86', side * (d.width / 2 + 0.08), d.base - 0.05, (doorFront + bedFront) / 2, chassis);
  }
  // "JC 20" over "Luxo" on each front door.
  const front = doors.reduce((a, b) => (b.mesh.position.z > a.mesh.position.z ? b : a), doors[0]!);
  for (const door of doors.filter((p) => Math.abs(p.mesh.position.z - front.mesh.position.z) < 0.01)) {
    const side = Math.sign(door.mesh.position.x);
    const sign = lettering(
      [
        ['JC 20', 26, '#2a1c14'],
        ['Luxo', 16, '#c8382a'],
      ],
      0.6,
      0.3,
    );
    sign.position.set(side * 0.04, y0 + 0.2 - door.mesh.position.y, -0.05);
    sign.rotation.y = side * Math.PI / 2;
    door.mesh.add(sign);
  }
  // The badge on the grille: a gold diamond with a star.
  const badge = box(0.11, 0.11, 0.02, '#c9a33c', 0, face, d.front + 0.05, chassis);
  badge.rotation.z = Math.PI / 4;
  box(0.04, 0.04, 0.02, '#f2efe6', 0, face, d.front + 0.065, chassis);
  // Five amber markers across the front of the roof.
  for (let n = -2; n <= 2; n += 1) box(0.08, 0.05, 0.08, '#f0a030', n * d.width * 0.17, d.height + 0.085, d.roofZ + d.roofLength / 2 - 0.12, cab);
}

export function buildCar(spec: CarSpec): CarModel {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const chassis = new THREE.Group();
  root.add(chassis);
  const beacons: THREE.Mesh[] = [];
  const parts: Part[] = [];
  const cargo: THREE.Mesh[] = [];
  const extraWheels: [number, number][] = [];
  let windscreen: THREE.Mesh | null = null;
  let rider: THREE.Group | null = null;
  const windows: THREE.Mesh[] = [];
  const lights: THREE.Mesh[] = [];
  const dentables: THREE.Mesh[] = [];
  let cabin: THREE.Group | null = null;
  let body: THREE.Mesh;
  let length: number;
  let width: number;
  let wheelRadius: number;
  let roof: number;
  /** Set per shape below; trucks, buses and motorcycles use ±0.32 of the length. */
  let axleFront = NaN;
  let axleRear = NaN;

  if (spec.kind === 'truck') {
    // Caminhão jacaré. The cab and hood follow docs/referencias/truck-blueprint.png (a tractor:
    // 2.54 m wide, 2.68 m to the roof, wheels 1.08 m, front axle 1.36 m behind the bumper; its
    // drawn heights fall 9% short of its own label and were scaled to it). Behind the cab it
    // stays a rigid truck with a wooden bed, crates and a second rear axle, as in the game.
    length = 8.6;
    width = 2.54;
    wheelRadius = 0.54;
    const frame = 1.0;
    const front = length / 2;
    body = box(width * 0.86, 0.4, length, shade(spec.color, 0.55), 0, frame, 0, chassis, true);
    dentables.push(body);
    // The long rounded hood between the two front fenders, up to the cowl 1.76 m back.
    const hoodLength = 1.76;
    box(width * 0.62, 0.72, hoodLength, spec.color, 0, frame + 0.56, front - hoodLength / 2, chassis);
    for (const side of [-1, 1]) {
      box(width * 0.2, 0.42, hoodLength * 0.78, spec.color, side * width * 0.4, frame + 0.12, front - hoodLength * 0.42, chassis);
    }
    const cabLength = 1.43;
    const cabZ = front - hoodLength - cabLength / 2;
    const cabWidth = width * 0.82;
    box(cabWidth, 1.24, cabLength, spec.color, 0, 1.28, cabZ, chassis);
    // Glass and roof above the beltline (1.9 m): one group that a roll crushes.
    cabin = new THREE.Group();
    cabin.position.y = 1.9;
    chassis.add(cabin);
    box(cabWidth * 0.97, 0.62, cabLength * 0.98, GLASS, 0, 0.31, cabZ, cabin);
    dentables.push(box(cabWidth, 0.16, cabLength * 1.02, spec.color, 0, 0.7, cabZ, cabin, true));
    windscreen = box(cabWidth * 0.88, 0.55, 0.04, PANE, 0, 0.31, cabZ + cabLength / 2 + 0.01, cabin);
    for (const side of [-1, 1]) {
      windows.push(box(0.02, 0.5, cabLength * 0.62, PANE, side * (cabWidth * 0.485 + 0.012), 0.31, cabZ + cabLength * 0.12, cabin));
      bar(spec.color, side * (cabWidth * 0.485 + 0.02), cabZ - cabLength * 0.22, 0, cabZ - cabLength * 0.22, 0.62, 0.1, cabin);
      // Mirrors on long arms, as on a 1990s truck.
      parts.push({ mesh: box(0.08, 0.36, 0.14, TRIM, side * (width / 2 + 0.12), 2.05, cabZ + cabLength / 2 + 0.15, chassis), kind: 'mirror', hp: 4 });
    }
    roof = 2.68;
    // The tall narrow grille and the round lamps in the fenders.
    box(width * 0.3, 0.72, 0.06, TRIM, 0, frame + 0.5, front + 0.01, chassis);
    for (let slat = 0; slat < 5; slat += 1) box(width * 0.28, 0.03, 0.02, '#8a8a86', 0, frame + 0.22 + slat * 0.13, front + 0.045, chassis);
    lamps(width, frame + 0.2, front - 0.02, chassis, lights, 0.37, 0.66);
    const bedFront = cabZ - cabLength / 2 - 0.2;
    const bedLength = bedFront + front;
    const bedMid = bedFront - bedLength / 2;
    if (spec.tow) {
      // The tow truck: a ribbed steel flatbed, a headboard behind the cab, a yellow A-frame
      // boom with its winch at the tail, and amber lamps on the cab roof.
      const steel = '#6a6c6a';
      box(width, 0.14, bedLength, steel, 0, frame + 0.27, bedMid, chassis);
      for (let rib = 0; rib < 7; rib += 1) box(width * 0.96, 0.03, 0.06, '#8a8c88', 0, frame + 0.355, bedFront - 0.4 - rib * (bedLength - 0.8) / 6, chassis);
      box(width, 0.9, 0.1, steel, 0, frame + 0.75, bedFront, chassis);
      const yellow = '#e0b020';
      for (const side of [-1, 1]) {
        bar(yellow, side * width * 0.3, -front + 0.3, frame + 0.3, -front - 0.35, frame + 1.8, 0.14, chassis);
        box(0.12, 0.12, 1.1, '#3a3a38', side * width * 0.46, frame + 0.42, -front + 0.6, chassis);
      }
      box(width * 0.64, 0.16, 0.18, yellow, 0, frame + 1.8, -front - 0.35, chassis);
      box(0.3, 0.3, 0.4, '#3a3a38', 0, frame + 0.55, -front + 0.25, chassis);
      for (const side of [-1, 1]) beacons.push(box(0.36, 0.16, 0.26, '#6a4410', side * cabWidth * 0.3, 0.86, cabZ, cabin));
    } else {
    const wood = '#7a5a36';
    box(width, 0.5, 0.08, wood, 0, frame + 0.45, bedFront, chassis);
    box(width, 0.5, 0.08, wood, 0, frame + 0.45, -front + 0.04, chassis);
    box(0.08, 0.5, bedLength, wood, width / 2 - 0.04, frame + 0.45, bedMid, chassis);
    box(0.08, 0.5, bedLength, wood, -width / 2 + 0.04, frame + 0.45, bedMid, chassis);
    const crateColors = ['#a8814e', '#8a6a3f', '#b89a62', '#6a7a4a'];
    for (let row = 0; row < 3; row += 1) {
      for (const side of [-1, 1]) {
        const size = 0.9 + ((row + side + 2) % 3) * 0.1;
        const color = crateColors[cargo.length % crateColors.length] ?? '#a8814e';
        cargo.push(box(size, size * 0.9, size, color, side * width * 0.24, frame + 0.2 + size * 0.45, bedFront - 0.7 - row * 1.35, chassis));
      }
    }
    }
    extraWheels.push([width / 2, -length * 0.32 + 1.1], [-width / 2, -length * 0.32 + 1.1]);
    axleFront = front - 1.22;
    axleRear = -length * 0.32;
    parts.push({ mesh: box(width * 0.96, 0.24, 0.14, '#9a9a96', 0, 0.66, front + 0.07, chassis), kind: 'bumper', hp: 9 });
  } else if (spec.kind === 'bus') {
    // Rodoviário of the 1990s, from docs/referencias/bus-blueprint.png: 14.00 m over the bumpers
    // (body 13.68 m), 2.60 × 3.60 m, front axle 2.40 m from the nose, rear axles 6.50 and 7.90 m
    // behind it, wheels 1.05 m. The drawn heights run 5% over the 3.60 label and were scaled to
    // it: skirt 0.45, side windows 2.23 to 3.24, driver's window lower, near-flat windscreen from
    // 1.62 to 3.04, air conditioning on the roof.
    length = 13.68;
    width = 2.6;
    wheelRadius = 0.525;
    const base = 0.45;
    const height = 3.09;
    const front = length / 2;
    body = box(width, height, length, spec.color, 0, base + height / 2, 0, chassis, true);
    dentables.push(body);
    const stripe = spec.accent ?? '#2a5aa8';
    for (const side of [-1, 1]) {
      // Dark glass behind eight panes, each of which breaks on its own, and the driver's window.
      box(0.03, 1.01, 11.95, GLASS, side * (width / 2 + 0.01), 2.735, -0.755, chassis);
      const pane = 11.95 / 8;
      for (let index = 0; index < 8; index += 1) {
        windows.push(box(0.02, 0.95, pane - 0.14, PANE, side * (width / 2 + 0.03), 2.735, -0.755 - 11.95 / 2 + pane * (index + 0.5), chassis));
      }
      windows.push(box(0.02, 0.91, 1.0, PANE, side * (width / 2 + 0.03), 2.3, 5.99, chassis));
      box(0.03, 0.97, 1.12, GLASS, side * (width / 2 + 0.015), 2.3, 5.99, chassis);
      box(0.03, 0.22, length * 0.98, stripe, side * (width / 2 + 0.015), 1.2, 0, chassis, false, 0.0015);
    }
    windscreen = box(width * 0.92, 1.42, 0.04, PANE, 0, 2.33, front + 0.02, chassis);
    box(width, 0.06, length, shade(spec.color, 0.9), 0, base + height + 0.03, 0, chassis);
    box(1.3, 0.18, 3.6, shade(spec.color, 0.8), 0, base + height + 0.15, 0.72, chassis);
    roof = base + height + 0.24;
    lamps(width, 0.95, front, chassis, lights, 0.36);
    axleFront = front - 2.24;
    axleRear = front - 8.74;
    extraWheels.push([width / 2, front - 10.14], [-width / 2, front - 10.14]);
    parts.push({ mesh: box(width * 1.02, 0.3, 0.16, TRIM, 0, 0.6, front + 0.08, chassis), kind: 'bumper', hp: 10 });
    parts.push({ mesh: box(width * 1.02, 0.3, 0.16, TRIM, 0, 0.6, -front - 0.08, chassis), kind: 'bumper', hp: 10 });
  } else if (spec.kind === 'moto') {
    // A 125 cc street bike, from docs/referencias/moto-blueprint.png: 1.98 × 0.74 m, wheelbase
    // 1.29 m, wheels 0.58 m, bars at 0.95 m (mirrors 1.06). The drawing's overhang labels (0.66 and
    // 0.03 m) do not match its own drawing; the drawn 0.30 and 0.38 m are used. The axles stay at
    // ±0.645 m about the centre, as before: the physics (CG, inertia) was tuned on them.
    length = 1.98;
    width = 0.74;
    wheelRadius = 0.29;
    // Engine and frame: the dentable part.
    body = box(0.3, 0.41, 0.48, shade(spec.color, 0.5), 0, 0.415, -0.03, chassis, true);
    dentables.push(body);
    box(0.26, 0.21, 0.51, spec.color, 0, 0.695, 0.11, chassis);
    box(0.28, 0.09, 0.83, '#1a1a1a', 0, 0.715, -0.56, chassis);
    box(0.2, 0.15, 0.3, spec.color, 0, 0.62, -0.82, chassis);
    box(0.14, 0.05, 0.45, spec.color, 0, 0.62, 0.66, chassis);
    const fork = box(0.08, 0.68, 0.06, TRIM, 0, 0.6, 0.48, chassis);
    fork.rotation.x = -0.51;
    box(0.62, 0.04, 0.05, TRIM, 0, 0.95, 0.28, chassis);
    lamp(0.16, 0.14, HEADLAMP, 0, 0.78, 0.5, chassis, lights);
    lamp(0.14, 0.1, TAILLAMP, 0, 0.6, -1.0, chassis, lights);
    for (const side of [-1, 1]) {
      lamp(0.07, 0.06, INDICATOR, side * 0.22, 0.78, 0.46, chassis, lights);
      lamp(0.07, 0.06, INDICATOR, side * 0.18, 0.62, -0.96, chassis, lights);
    }
    for (const side of [-1, 1]) parts.push({ mesh: box(0.1, 0.07, 0.03, TRIM, side * 0.37, 1.06, 0.26, chassis), kind: 'mirror', hp: 2 });
    rider = buildFigure(spec.accent ?? '#e85a3a');
    seatRider(rider);
    // Hips on the seat (its top at 0.76 m), over its front half.
    rider.position.set(0, 0.93, -0.4);
    rider.rotation.x = -0.12;
    chassis.add(rider);
    roof = 1.75;
    axleFront = 0.645;
    axleRear = -0.645;
  } else {
    const shape = SHAPES[spec.kind];
    length = shape.length;
    width = shape.width;
    wheelRadius = shape.wheel;
    const base = shape.bottom ?? wheelRadius + 0.12;
    const top = base + shape.low;
    const front = length / 2;
    const drop = shape.hoodDrop;
    // The dentable lower body runs to the hood's front edge; above it, the band up to the
    // beltline stops where the windscreen starts, and the hood slopes between the two.
    const bed = shape.bed ?? 0;
    body = box(width, shape.low - drop, length - bed, spec.color, 0, base + (shape.low - drop) / 2, bed / 2, chassis, true);
    dentables.push(body);
    const cowl = shape.glass[3] * length;
    if (drop > 0) {
      // (Over the cab only, when there is an open bed behind it.)
      box(width, drop, cowl + front - bed, spec.color, 0, top - drop / 2, (cowl - front + bed) / 2, chassis);
    }
    axleFront = shape.axles[0] * length;
    axleRear = shape.axles[1] * length;

    // The cabin: dark glass, pillars, panes and roof in one group at the beltline, so a roll
    // crushes it whole. The panes break one by one; behind a broken one the dark glass shows.
    const [rearBottom, rearTop, frontTop, frontBottom, height] = shape.glass;
    const rb = rearBottom * length;
    const rt = rearTop * length;
    const ft = frontTop * length;
    const fb = frontBottom * length;
    const inner = width * 0.9;
    const cab = new THREE.Group();
    cab.position.y = top;
    chassis.add(cab);
    cabin = cab;
    const glass = new THREE.Mesh(
      prism(
        [
          [rb, 0],
          [fb, 0],
          [ft, height],
          [rt, height],
        ],
        inner,
      ),
      ps1Material(GLASS),
    );
    cab.add(glass);
    const roofColor = spec.kind === 'van' ? (spec.accent ?? '#f2efe6') : spec.kind === 'patrol' ? ROOF_LIGHT : spec.color;
    const roofLength = (frontTop - rearTop) * length + 0.04;
    dentables.push(box(width * 0.92, 0.06, roofLength, roofColor, 0, height + 0.03, (ft + rt) / 2, cab, true));
    roof = top + height + 0.06;
    // A two-tone van: the upper half of the body in the accent.
    if (spec.kind === 'van') box(width * 1.005, shape.low * 0.42, length * 1.005, roofColor, 0, top - shape.low * 0.21, 0, chassis);

    // Side windows between the pillars: cut at each door's rear edge (the B and C pillars), and
    // a long stretch in two.
    const pillarColor = spec.kind === 'van' ? roofColor : spec.color;
    const cuts = shape.doors
      .map(([centre, share]) => (centre - share / 2) * length)
      .filter((z) => z > rb + 0.3 && z < fb - 0.3)
      .sort((a, b) => a - b);
    const stops = [rb, ...cuts, fb];
    const spans: [number, number][] = [];
    for (let index = 0; index + 1 < stops.length; index += 1) {
      const a = stops[index]!;
      const b = stops[index + 1]!;
      if (b - a > 1.5) {
        spans.push([a, (a + b) / 2], [(a + b) / 2, b]);
        cuts.push((a + b) / 2);
      } else spans.push([a, b]);
    }
    for (const side of [-1, 1]) {
      const x = side * (inner / 2 + 0.012);
      for (const [a, b] of spans) {
        const outline = windowOutline(rb, fb, ft, rt, height, 0.05, a + 0.04, b - 0.04);
        if (outline.length < 3) continue;
        const zs = outline.map(([z]) => z);
        if (Math.max(...zs) - Math.min(...zs) < 0.15) continue;
        const pane = new THREE.Mesh(prism(outline, 0.02), ps1Material(PANE));
        pane.position.x = x;
        cab.add(pane);
        windows.push(pane);
      }
      const px = side * (inner / 2 + 0.022);
      bar(pillarColor, px, fb, 0, ft, height, 0.08, cab);
      bar(pillarColor, px, rb, 0, rt, height, 0.12, cab);
      for (const cut of cuts) {
        const topZ = Math.min(cut, ft - 0.04);
        bar(pillarColor, px, cut, 0, topZ, height, 0.08, cab);
      }
      bar(TRIM, px, rb, 0.015, fb, 0.015, 0.03, cab);
    }

    // The windscreen and the rear glass on their slopes: each shatters on its own.
    const slopeRun = fb - ft;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, Math.hypot(height, Math.max(0.05, slopeRun)) * 0.92, 0.03), ps1Material(PANE));
    pane.position.set(0, height / 2, (ft + fb) / 2 + 0.025);
    // Top toward the rear, along the greenhouse's slope.
    pane.rotation.x = -Math.atan2(slopeRun, height);
    cab.add(pane);
    windscreen = pane;
    const rearRun = rt - rb;
    const back = new THREE.Mesh(new THREE.BoxGeometry(inner * 0.92, Math.hypot(height, Math.max(0.05, rearRun)) * 0.84, 0.03), ps1Material(PANE));
    back.position.set(0, height / 2, (rb + rt) / 2 - 0.025);
    back.rotation.x = Math.atan2(rearRun, height);
    cab.add(back);
    back.userData.rear = true;
    windows.push(back);

    // Grille with chrome slats, lamps in bezels, indicators and blank plates.
    const face = base + (shape.low - drop) * 0.62;
    const grille = (shape.low - drop) * 0.3;
    box(width * 0.42, grille, 0.04, TRIM, 0, face, front + 0.01, chassis);
    for (const slat of [-0.3, 0, 0.3]) box(width * 0.4, 0.022, 0.02, '#8a8a86', 0, face + slat * grille, front + 0.035, chassis);
    lamps(width, face, front, chassis, lights, 0.34, shape.bumper ? shape.bumper[1] : base + 0.06);

    // Arches over the wheels, a shade darker than the body.
    for (const z of [axleFront, axleRear]) {
      for (const side of [-1, 1]) wheelArch(shade(spec.color, 0.7), side * (width / 2 + 0.03), z, wheelRadius, chassis);
    }

    // Loose parts: bumpers, hood (and a sedan's trunk lid), doors.
    const bumper = spec.kind === 'patrol' ? '#3a3a3a' : '#8a8a86';
    const [bumperHeight, bumperY] = shape.bumper ?? [0.16, base + 0.06];
    parts.push({ mesh: box(width * 1.03, bumperHeight, 0.16, bumper, 0, bumperY, front + 0.08, chassis), kind: 'bumper', hp: 6 });
    parts.push({ mesh: box(width * 1.03, bumperHeight, 0.16, bumper, 0, bumperY, -front - 0.08, chassis), kind: 'bumper', hp: 6 });
    if (spec.kind !== 'van') {
      // The hood: from the windscreen's foot down to the front edge.
      const hoodStart = frontBottom * length;
      const run = front - hoodStart - 0.04;
      if (run > 0.3) {
        // A solid wedge: thin at the nose, as tall as the drop at the windscreen.
        const hood = new THREE.Mesh(
          prism(
            [
              [hoodStart, 0],
              [hoodStart + run, 0],
              [hoodStart + run, 0.05],
              [hoodStart, drop + 0.05],
            ],
            width * 0.96,
          ),
          ps1Material(shade(spec.color, 0.97)),
        );
        hood.position.y = top - drop;
        chassis.add(hood);
        parts.push({ mesh: hood, kind: 'hood', hp: 9 });
      }
      if (spec.kind === 'sedan') {
        const trunk = rearBottom * length + front - 0.05;
        if (trunk > 0.3) {
          parts.push({ mesh: box(width * 0.94, 0.05, trunk, shade(spec.color, 0.96), 0, top + 0.025, -front + 0.05 + trunk / 2, chassis), kind: 'trunk', hp: 9 });
        }
      }
    }
    for (const [centre, share] of shape.doors) {
      for (const side of [1, -1]) {
        parts.push({
          mesh: box(0.05, shape.low * 0.86, share * length - 0.04, shade(spec.color, 0.93), side * (width / 2 + 0.025), base + shape.low * 0.52, centre * length, chassis),
          kind: 'door',
          hp: 8,
        });
        // The handle, near the door's rear edge.
        const door = parts[parts.length - 1]!.mesh;
        box(0.03, 0.035, 0.14, TRIM, side * 0.035, shape.low * 0.26, -share * length * 0.36, door);
      }
    }
    // A two-tone van's doors carry the upper colour too (so it goes with a torn-off door).
    if (spec.kind === 'van') {
      for (const door of parts.filter((p) => p.kind === 'door')) {
        const side = Math.sign(door.mesh.position.x);
        const along = (door.mesh.geometry as THREE.BoxGeometry).parameters.depth;
        box(0.012, shape.low * 0.37, along, roofColor, side * 0.031, base + shape.low * 0.765 - door.mesh.position.y, 0, door.mesh, false, 0.0015);
      }
    }
    if (shape.tailgate) {
      parts.push({ mesh: box(width * 0.86, shape.low * 0.7, 0.05, shade(spec.color, 0.95), 0, base + shape.low * 0.55, -front - 0.03, chassis), kind: 'trunk', hp: 8 });
    }
    // Side mirrors at the windscreen's foot: the first thing to go in a brush.
    for (const side of [1, -1]) {
      parts.push({ mesh: box(0.14, 0.12, 0.08, TRIM, side * (width / 2 + 0.08), top + 0.08, cowl - 0.1, chassis), kind: 'mirror', hp: 3 });
    }
    // The large utility's roof rails, as on its blueprint.
    if (spec.kind === 'suv') {
      for (const side of [-1, 1]) box(0.05, 0.05, roofLength * 0.8, TRIM, side * width * 0.4, height + 0.085, (ft + rt) / 2 - 0.1, cab);
    }

    if (bed > 0) pickupBed(chassis, parts, spec.color, { width, front, base, low: shape.low, bed, axleRear, wheel: wheelRadius, cabRear: rb });
    if (spec.kind === 'dually' && spec.tow) wreckerDress(root, chassis, parts, beacons, { width, front, base, low: shape.low, bed, height, roofZ: (ft + rt) / 2, roofLength }, cab);
    else if (spec.kind === 'dually') jcLivery(chassis, parts, { width, front, base, low: shape.low, bed, top, height, roofZ: (ft + rt) / 2, roofLength }, cab, face);
    if (spec.kind === 'patrol') livery(chassis, parts, beacons, { width, length, base, low: shape.low, roof, front, frontTop, drop }, cab, top);
    if (spec.kind === 'patrol') roof += 0.16;
  }

  const wheels: THREE.Mesh[] = [];
  const tyreWidth = spec.kind === 'moto' ? 0.12 : spec.kind === 'dually' ? 0.21 : 0.26;
  const wheelGeometry = new THREE.CylinderGeometry(wheelRadius, wheelRadius, tyreWidth, 8);
  wheelGeometry.rotateZ(Math.PI / 2);
  const wheelMaterial = ps1Material('#1d1d1f');
  // A six-sided hub on each wheel: its spin reads from above, and it flies with the wheel.
  const hubGeometry = new THREE.CylinderGeometry(wheelRadius * 0.5, wheelRadius * 0.5, tyreWidth + 0.01, 6);
  hubGeometry.rotateZ(Math.PI / 2);
  const hubMaterial = ps1Material(HUB);
  if (Number.isNaN(axleFront)) {
    axleFront = length * 0.32;
    axleRear = -length * 0.32;
  }
  const track = spec.kind === 'moto' ? 0.02 : spec.kind === 'dually' ? 0.9 : width / 2;
  // Dual rear wheels: the inner tyre on the axle, the outer one bolted to it (it spins and flies with it).
  const rearTrack = spec.kind === 'dually' ? 0.76 : track;
  for (const [x, z] of [
    [-track, axleFront],
    [track, axleFront],
    [-rearTrack, axleRear],
    [rearTrack, axleRear],
  ] as const) {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.rotation.order = 'YXZ';
    wheel.position.set(x, wheelRadius, z);
    wheel.add(new THREE.Mesh(hubGeometry, hubMaterial));
    if (spec.kind === 'dually' && z === axleRear) {
      const outer = new THREE.Mesh(wheelGeometry, wheelMaterial);
      outer.position.x = Math.sign(x) * (tyreWidth + 0.02);
      outer.add(new THREE.Mesh(hubGeometry, hubMaterial));
      wheel.add(outer);
    }
    root.add(wheel);
    wheels.push(wheel);
  }
  // Decorative extra axle (the truck's second rear axle).
  for (const [x, z] of extraWheels) {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.position.set(x, wheelRadius, z);
    wheel.add(new THREE.Mesh(hubGeometry, hubMaterial));
    root.add(wheel);
  }
  // The many small fixed pieces (pillars, arches, bezels, grille) become one mesh per group, so a
  // detailed car still costs a handful of draw calls. What moves or breaks stays separate.
  const keep = new Set<THREE.Object3D>([body, ...parts.map((p) => p.mesh), ...windows, ...lights, ...dentables, ...beacons, ...cargo]);
  if (windscreen) keep.add(windscreen);
  bake(chassis, keep);
  if (cabin) bake(cabin, keep);
  return { root, chassis, body, wheels, length, width, wheelRadius, beacons, roof, parts, windscreen, windows, lights, cabin, dentables, cargo, rider, kind: spec.kind, axleFront, axleRear };
}

/**
 * Pushes the body's vertices near a world-space hit point in, toward the body's
 * centre: the dent. `force` is metres of crush at the point of impact.
 */
export function dent(car: CarModel, worldHit: THREE.Vector3, force: number): void {
  for (const mesh of car.dentables) dentMesh(mesh, worldHit, force);
}

/**
 * Pushes one mesh's vertices near the hit toward its centre. The push falls off
 * with distance and jitters a little, so a dent reads as crumpled metal and not
 * as a smooth scoop.
 */
function dentMesh(mesh: THREE.Mesh, worldHit: THREE.Vector3, force: number): void {
  const local = mesh.worldToLocal(worldHit.clone());
  const positions = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();
  const inward = new THREE.Vector3();
  const radius = 1.4;
  let moved = false;
  for (let index = 0; index < positions.count; index += 1) {
    vertex.fromBufferAttribute(positions, index);
    const distance = vertex.distanceTo(local);
    if (distance > radius) continue;
    // Same jitter for vertices at the same spot (a box repeats them per face), so no seam opens.
    const jitter = 0.75 + 0.5 * Math.abs(Math.sin(vertex.x * 12.9 + vertex.y * 78.2 + vertex.z * 37.7));
    const push = (1 - distance / radius) * force * jitter;
    inward.copy(vertex).negate().setY(0);
    if (inward.lengthSq() < 1e-6) continue;
    vertex.addScaledVector(inward.normalize(), push);
    vertex.y -= push * 0.25;
    positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
    moved = true;
  }
  if (!moved) return;
  positions.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/**
 * The roof caves in: the cabin squashes toward the beltline and leans, a cheap
 * stand-in for a crushed greenhouse. `amount` 0..1 is the share of height lost.
 */
export function crushCabin(car: CarModel, amount: number, lean: number): void {
  const cabin = car.cabin;
  if (!cabin) return;
  cabin.scale.y = Math.max(0.45, cabin.scale.y * (1 - amount));
  cabin.rotation.z = Math.max(-0.2, Math.min(0.2, cabin.rotation.z + lean));
}

/** The wheel closest to a world-space point that is still on the car, or -1, with its distance. */
export function nearestWheel(car: CarModel, worldPoint: THREE.Vector3): { index: number; distance: number } {
  let index = -1;
  let distance = Infinity;
  const position = new THREE.Vector3();
  car.wheels.forEach((wheel, wheelIndex) => {
    if (!wheel) return;
    wheel.getWorldPosition(position);
    const d = position.distanceTo(worldPoint);
    if (d < distance) {
      distance = d;
      index = wheelIndex;
    }
  });
  return { index, distance };
}
