import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

/**
 * The crops up close: cane, coffee and pasture. Far off, a row is a plain block (road.ts
 * `field`); near what the camera looks at its blocks give way to tiles, a whole field in a few
 * draws. Cane stands whole at the edges of a field, and in the middle, where little but the tops
 * shows, on one thin stalk; further out a lighter tile stands for both. Under it the ground is
 * dark with shade and dead leaves (owner, 21/12: no blocks under the cane).
 *
 * A vehicle flattens what it runs over. Cane lies down the way it went and flies up; a coffee
 * bush is wood: it snaps, throws a branch or two and holds the vehicle back; grass just lies down.
 *
 * The cane and the capim are the owner's own, from Prestes (docs/REUSE.md), with wider leaves:
 * this camera stands further off, and at 270 lines a 9 cm leaf falls between the pixels.
 */

/** Full tiles this near the middle of the view, as a share of how far the camera is, and its limits, m. */
const DETAIL = 1.05;
const DETAIL_LEAST = 50;
const DETAIL_MOST = 66;
/** Light tiles out to here, blocks beyond, m. The fog closes at 150. */
const OUTER = 84;
/** The view moves this far before the tiles are chosen again, m. */
const STRIDE = 5;
/** A block of a row is 8 m of it. */
export const BLOCK = 8;
const MOST = 3600;
const MOST_FAR = 5000;
const MOST_FLAT = 5000;
/** Loose bits of each crop in the air or on the ground: past this the oldest is thrown again. */
const LOOSE = 260;
/** Blocks with a trail through them that are remembered; past that the oldest grows back. */
const REMEMBERED = 600;
const CELL = 8;

export type CropKind = 'cane' | 'coffee' | 'pasture';

type Triangle = [THREE.Vector3Tuple, THREE.Vector3Tuple, THREE.Vector3Tuple];

/** A flat quad from `a` to `b`, `width` wide across `side`, narrowing to `taper` of it. */
function quad(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, width: number, side: THREE.Vector3Tuple, taper = 1): Triangle[] {
  const h = width / 2;
  const t = h * taper;
  const a0: THREE.Vector3Tuple = [a[0] - side[0] * h, a[1] - side[1] * h, a[2] - side[2] * h];
  const a1: THREE.Vector3Tuple = [a[0] + side[0] * h, a[1] + side[1] * h, a[2] + side[2] * h];
  if (taper === 0) return [[a0, a1, b]];
  const b0: THREE.Vector3Tuple = [b[0] - side[0] * t, b[1] - side[1] * t, b[2] - side[2] * t];
  const b1: THREE.Vector3Tuple = [b[0] + side[0] * t, b[1] + side[1] * t, b[2] + side[2] * t];
  return [[a0, a1, b1], [a0, b1, b0]];
}
function stalk(bottom: number, top: number, width: number, lean: [number, number]): Triangle[] {
  const a: THREE.Vector3Tuple = [0, bottom, 0];
  const b: THREE.Vector3Tuple = [lean[0], top, lean[1]];
  return [...quad(a, b, width, [1, 0, 0], 0.7), ...quad(a, b, width, [0, 0, 1], 0.7)];
}
function leaf(height: number, angle: number, reach: number, droop: number, width: number): Triangle[] {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const mid: THREE.Vector3Tuple = [dx * reach * 0.55, height + droop * 0.2, dz * reach * 0.55];
  const side: THREE.Vector3Tuple = [-dz, 0, dx];
  return [...quad([0, height, 0], mid, width, side, 0.9), ...quad(mid, [dx * reach, height - droop, dz * reach], width * 0.9, side, 0)];
}

interface Part {
  triangles: Triangle[];
  /** Multiplies the tile's own green. */
  shade: THREE.Vector3Tuple;
}
const STALK: THREE.Vector3Tuple = [1.25, 1.1, 0.95];
const LEAF: THREE.Vector3Tuple = [1.12, 1.15, 1.05];
const PALE: THREE.Vector3Tuple = [1.45, 1.4, 1.1];

/** The owner's cane: three lengths of stalk and two long leaves. With `tops`, one flat stalk: the middle of a field. */
function cane(tops = false): Part[] {
  return [
    { triangles: tops ? quad([0, 0, 0], [0.08, 2.5, 0.03], 0.14, [1, 0, 0], 0.7) : [...stalk(0, 0.9, 0.15, [0.02, 0]), ...stalk(0.9, 1.8, 0.13, [0.05, 0.02]), ...stalk(1.8, 2.5, 0.12, [0.08, 0.03])], shade: STALK },
    { triangles: leaf(1.75, 0.3, 0.95, 0.4, 0.22), shade: LEAF },
    { triangles: leaf(2.1, 3.4, 0.85, 0.45, 0.2), shade: PALE },
  ];
}

function moved(parts: Part[], matrix: THREE.Matrix4): Part[] {
  const point = new THREE.Vector3();
  return parts.map(({ triangles, shade }) => ({
    shade,
    triangles: triangles.map((triangle) => triangle.map((corner) => point.set(...corner).applyMatrix4(matrix).toArray()) as Triangle),
  }));
}
function geometryOf(parts: Part[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  // Corners are shared within a part: the graphics card lifts each by the land, so fewer is
  // faster. The material shades by face, so shared normals do not matter.
  for (const { triangles, shade } of parts) {
    const known = new Map<string, number>();
    for (const corner of triangles.flat()) {
      const key = corner.map((value) => value.toFixed(4)).join();
      let at = known.get(key);
      if (at === undefined) {
        at = positions.length / 3;
        known.set(key, at);
        positions.push(...corner);
        colors.push(...shade);
      }
      index.push(at);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
const CANE_LONG = BLOCK / 4;
const CANE_WIDE = 1.2;
function mat(wide: number, long: number, shade: THREE.Vector3Tuple): Part {
  return { triangles: quad([0, 0.03, -long / 2], [0, 0.03, long / 2], wide, [1, 0, 0]), shade };
}
const SHADE: THREE.Vector3Tuple = [0.34, 0.3, 0.26];
/** Four canes along a tile, each turned its own way. */
function caneTile(tops: boolean): Part[] {
  const matrix = new THREE.Matrix4();
  const canes = [0, 1, 2, 3].flatMap((n) => {
    matrix.makeRotationY([0.4, 2.1, 5.2, 3.3][n]!).setPosition([-0.2, 0.24, -0.05, 0.14][n]!, 0, [-0.78, -0.2, 0.22, 0.8][n]!);
    return moved(cane(tops), matrix);
  });
  return [mat(CANE_WIDE, CANE_LONG, SHADE), ...canes];
}
/** The whole width of a row at once, a big leaf standing for several. */
function caneFar(): Part[] {
  const parts: Part[] = [mat(CANE_WIDE * 2, CANE_LONG, [0.46, 0.44, 0.36])];
  for (let n = 0; n < 6; n += 1) {
    const x = ((n % 2) - 0.5) * 1.2;
    const z = (n / 6 - 0.42) * CANE_LONG;
    for (const [turn, shade] of [[n * 1.7, LEAF], [n * 1.7 + 2.8, PALE]] as const) {
      const dx = Math.cos(turn);
      const dz = Math.sin(turn);
      parts.push({ triangles: quad([x - dx * 0.2, 2.25, z - dz * 0.2], [x + dx * 0.9, 1.6, z + dz * 0.9], 0.42, [-dz, 0, dx], 0), shade });
    }
  }
  return parts;
}
/** Cane lying on a mat of straw, tops toward +z, a little fanned. */
function caneFlat(): Part[] {
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const parts: Part[] = [mat(CANE_WIDE, CANE_LONG, [0.95, 0.72, 0.6])];
  for (let n = 0; n < 4; n += 1) {
    matrix.makeRotationX(Math.PI / 2 - 0.05);
    turn.makeRotationY([0.3, -0.22, 0.1, -0.4][n]!).setPosition((n - 1.5) * 0.28, 0.1 + n * 0.03, -1 + (n % 2) * 0.5);
    parts.push(...moved(cane(), turn.multiply(matrix)));
  }
  return parts;
}

/** A rounded lump of leaves, open underneath. */
function lump(radius: number, high: number, y: number, x = 0, z = 0): Triangle[] {
  const round = new THREE.IcosahedronGeometry(radius, 0);
  const at = round.getAttribute('position');
  const triangles: Triangle[] = [];
  for (let n = 0; n < at.count; n += 3) {
    const triangle = [0, 1, 2].map((k) => [at.getX(n + k) + x, (at.getY(n + k) / radius) * high + y, at.getZ(n + k) + z]) as Triangle;
    if (triangle[0][1] + triangle[1][1] + triangle[2][1] > 3 * (y - high * 0.6)) triangles.push(triangle);
  }
  round.dispose();
  return triangles;
}
const COFFEE_LONG = BLOCK / 5;
const COFFEE_GAP = 3.6;
const CHERRY: THREE.Vector3Tuple = [4.2, 0.55, 0.7];
const GLOSS: THREE.Vector3Tuple = [1.5, 1.5, 1.35];
const EARTH: THREE.Vector3Tuple = [2.1, 0.78, 0.8];
/** A coffee bush: a dark lump in tiers, glossy branches out of it, ripe cherries along them. */
function coffeeBush(light = false): Part[] {
  const parts: Part[] = [mat(COFFEE_GAP, COFFEE_LONG, EARTH), { triangles: lump(0.92, 1.05, 0.66), shade: [0.85, 0.9, 0.85] }];
  if (light) return parts;
  for (let n = 0; n < 9; n += 1) {
    const turn = n * 2.4;
    const high = [0.7, 1.15, 1.6][n % 3]!;
    const reach = [1.15, 1.0, 0.62][n % 3]!;
    const dx = Math.cos(turn);
    const dz = Math.sin(turn);
    parts.push({ triangles: quad([dx * 0.2, high + 0.12, dz * 0.2], [dx * reach, high, dz * reach], 0.42, [-dz, 0, dx], 0), shade: GLOSS });
    if (n % 2 === 0) {
      const at = reach * 0.8;
      parts.push({ triangles: quad([dx * at, high + 0.16, dz * at], [dx * (at + 0.2), high + 0.12, dz * (at + 0.2)], 0.17, [-dz, 0, dx]), shade: CHERRY });
    }
  }
  return parts;
}
/** Snapped off: a stump, and the branches spread the way the vehicle went. */
function coffeeFlat(): Part[] {
  const parts: Part[] = [mat(COFFEE_LONG, COFFEE_LONG, EARTH), { triangles: stalk(0, 0.35, 0.16, [0.05, 0]), shade: [2.6, 1.5, 1.4] }];
  for (let n = 0; n < 8; n += 1) {
    const turn = Math.PI / 2 + (n - 3.5) * 0.42;
    const dx = Math.cos(turn);
    const dz = Math.sin(turn);
    const reach = 0.9 + (n % 3) * 0.25;
    parts.push({ triangles: quad([0, 0.14, 0], [dx * reach, 0.08 + (n % 2) * 0.1, dz * reach], 0.4, [-dz, 0, dx], 0.3), shade: n % 3 ? [0.95, 0.95, 0.9] : GLOSS });
    if (n % 2) parts.push({ triangles: quad([dx * 0.7, 0.2, dz * 0.7], [dx * 0.88, 0.2, dz * 0.88], 0.16, [-dz, 0, dx]), shade: CHERRY });
  }
  return parts;
}
/** A branch of it in the air, its stem through the middle. */
function coffeeBranch(): Part[] {
  return [
    { triangles: stalk(-0.5, 0.5, 0.09, [0, 0]), shade: [2.6, 1.5, 1.4] },
    { triangles: [0, 1, 2, 3].flatMap((n) => leaf(-0.2 + n * 0.2, n * 2.2, 0.5, 0.1, 0.3)), shade: GLOSS },
    { triangles: quad([0.1, 0, 0], [0.28, 0, 0], 0.16, [0, 0, 1]), shade: CHERRY },
  ];
}

/** Capim, from Prestes: a fan of thin blades of varied length from one base. */
export function capim(blades = 10, wide = 0.11): Part[] {
  const parts: Part[] = [];
  for (let n = 0; n < blades; n += 1) {
    const angle = (n / blades) * Math.PI * 2 + (n % 3) * 0.4;
    const length = 0.65 + ((n * 7) % 5) * 0.1;
    const lean = 0.3 + ((n * 3) % 4) * 0.11;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    parts.push({ triangles: quad([dx * 0.03, 0, dz * 0.03], [dx * lean, length, dz * lean], wide, [-dz, 0, dx], 0), shade: n % 3 ? [1.45, 1.45, 1.3] : [1.9, 1.8, 1.45] });
  }
  return parts;
}
const PASTURE_GAP = 2.6;
/** A few tufts of grass about a tile, the ground left to show between them. */
function pastureTile(tufts: number, blades: number, wide: number): Part[] {
  const matrix = new THREE.Matrix4();
  return Array.from({ length: tufts }, (_, n) => {
    const size = 0.85 + ((n * 5) % 3) * 0.25;
    matrix.makeRotationY(n * 1.9).scale(new THREE.Vector3(size, size * 0.75, size)).setPosition([-0.7, 0.55, 0.05][n]!, 0, [-0.3, 0.45, -0.75][n]!);
    return moved(capim(blades, wide), matrix);
  }).flat();
}
function pastureFlat(): Part[] {
  const parts: Part[] = [];
  for (let n = 0; n < 9; n += 1) {
    const x = ((n % 3) - 1) * 0.6;
    const z = (Math.floor(n / 3) - 1) * 0.6;
    parts.push({ triangles: quad([x, 0.05, z - 0.3], [x + ((n * 7) % 5 - 2) * 0.08, 0.07, z + 0.45], 0.16, [1, 0, 0], 0), shade: [1.25, 1.15, 0.95] });
  }
  return parts;
}

/** A bough from `a` to `b`: two crossed blades, thinner at the far end. */
function bough(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, width: number, taper = 0.5): Triangle[] {
  return [...quad(a, b, width, [1, 0, 0], taper), ...quad(a, b, width, [0, 0, 1], taper)];
}
/** Where the trunk ends and the crown's boughs fork, in the crown's own units. */
export const CROWN_FORK = -1.3;
/** Brown over the greens of the mata, and pale bark over the eucalyptus' green. */
const WOOD: THREE.Vector3Tuple = [1.5, 0.35, 0.8];
const BARK: THREE.Vector3Tuple = [3.9, 2.6, 5.8];

/** The mata's crown: lumps of leaves, dark below and light on top, with sprays out of them. Some 2.6 m in radius. */
export function crownGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [];
  // Boughs from the top of the trunk into each lump, so nothing hangs in the air.
  for (const [x, y, z] of [[-0.9, 0.1, 0.5], [1.1, 0.3, 0.7], [0.3, 0.8, -1]] as const) {
    parts.push({ triangles: bough([0, CROWN_FORK - 0.12, 0], [x, y, z], 0.24), shade: WOOD });
  }
  for (const [r, h, y, x, z] of [[1.75, 1.5, 0.1, -0.9, 0.5], [1.6, 1.3, 0.3, 1.1, 0.7], [1.5, 1.4, 0.8, 0.3, -1]] as const) {
    for (const triangle of lump(r, h, y, x, z)) {
      const middle = (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3;
      const light = 0.72 + Math.max(0, Math.min(1, (middle + 0.8) / 2.8)) * 0.6;
      parts.push({ triangles: [triangle], shade: [light, light, light * 0.92] });
    }
    for (let n = 0; n < 4; n += 1) {
      const turn = n * 1.57 + r * 5;
      const dx = Math.cos(turn);
      const dz = Math.sin(turn);
      // It starts inside the lump, or it is seen as a blade floating over the crown.
      const up = y + h * (0.05 + (n % 3) * 0.18);
      parts.push({ triangles: quad([x + dx * r * 0.55, up + 0.1, z + dz * r * 0.55], [x + dx * r * 1.2, up - 0.2, z + dz * r * 1.2], 0.75, [-dz, 0, dx], 0), shade: [1.35, 1.4, 1.15] });
    }
  }
  return geometryOf(parts);
}
/**
 * The eucalyptus' crown: narrow and thin, upright tufts one over another up the stem, each at the
 * end of a bough that climbs, with sky between them. No leaves hanging out of it: they made a
 * palm of it (22/12). Unit size: road.ts draws it some three times as tall as wide.
 */
export function gumGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [];
  parts.push({ triangles: bough([0, -0.2, 0], [0.06, 0.95, 0], 0.2, 0.3), shade: BARK });
  // How wide and tall, how high, how far out and which way round.
  const tufts = [[0.36, 0.42, 0.95, 0.06, 0], [0.5, 0.46, 0.6, 0.24, 0.6], [0.46, 0.4, 0.42, 0.42, 3.5], [0.58, 0.44, 0.08, 0.36, 1.9], [0.48, 0.36, -0.12, 0.52, 5.2], [0.5, 0.36, -0.5, 0.4, 3.3], [0.34, 0.24, -0.82, 0.5, 0.9]] as const;
  for (const [r, h, y, out, turn] of tufts) {
    const x = Math.cos(turn) * out;
    const z = Math.sin(turn) * out;
    const light = 0.95 + y * 0.22;
    parts.push({ triangles: lump(r, h, y, x, z), shade: [light, light * 1.04, light] });
    if (y < 1) parts.push({ triangles: bough([0, y - 0.32, 0], [x, y, z], 0.09), shade: BARK });
  }
  return geometryOf(parts);
}
export function capimGeometry(): THREE.BufferGeometry {
  return geometryOf(capim(11, 0.16));
}

/** How a crop is laid out, drawn, and answers to being run over. */
interface Look {
  /** Between rows, and how a block is cut into tiles, along and across. */
  gap: number;
  along: number;
  across: number;
  /** Half the width that is plant, not aisle, m. */
  half: number;
  /** Its height in road.ts, which the tiles are drawn for. */
  high: number;
  /** The share of its tiles that carry anything. */
  share: number;
  whole: Part[];
  /** The middle of a field, if it is drawn apart. */
  tops: Part[] | null;
  far: Part[];
  flat: Part[];
  loose: Part[] | null;
  /** Laid flat, its green turns this much to dry straw. */
  dries: number;
  /** What every block's colour leans to up close, or the field reads as a chequerboard. */
  even: string;
  bits: [string, string];
  /** kg a tile holds against a vehicle, and how many bits it throws and how high (1: as cane). */
  weight: number;
  throws: number;
  lift: number;
}
const LOOKS: Record<CropKind, () => Look> = {
  cane: () => ({
    gap: CANE_WIDE * 2, along: 4, across: 2, half: CANE_WIDE, high: 2.3, share: 1,
    whole: caneTile(false), tops: caneTile(true), far: caneFar(), flat: caneFlat(),
    // Spinning about its own middle.
    loose: moved(cane(), new THREE.Matrix4().makeScale(1.35, 1, 1.35).setPosition(0, -1.25, 0)),
    dries: 0.45, even: '#7f9c40', bits: ['#b9b768', '#cfc684'], weight: 95, throws: 4, lift: 1,
  }),
  coffee: () => ({
    gap: COFFEE_GAP, along: 5, across: 1, half: 0.95, high: 1.7, share: 1,
    whole: coffeeBush(), tops: null, far: coffeeBush(true), flat: coffeeFlat(), loose: coffeeBranch(),
    dries: 0, even: '#32592b', bits: ['#3d6b32', '#4a7a3a'], weight: 150, throws: 3, lift: 0.6,
  }),
  pasture: () => ({
    gap: PASTURE_GAP, along: 3, across: 1, half: PASTURE_GAP / 2, high: 1, share: 0.8,
    whole: pastureTile(3, 9, 0.2), tops: null, far: pastureTile(2, 5, 0.34), flat: pastureFlat(), loose: null,
    dries: 0.3, even: '#8f9648', bits: ['#8f9648', '#8f9648'], weight: 0, throws: 0, lift: 0,
  }),
};

/** A block of a row, as the field hands it over (road.ts). */
export interface CropBlock {
  crop: CropKind;
  /** Its instance in the field's mesh. */
  slot: number;
  /** Where on its road it starts, its row out from the road, and the side: its name. */
  metre: number;
  row: number;
  side: number;
  /** Its middle, and unit vectors along the row and out from the road. */
  x: number;
  z: number;
  ux: number;
  uz: number;
  ox: number;
  oz: number;
  long: number;
  tall: number;
}
interface Block extends CropBlock {
  mesh: THREE.InstancedMesh;
  matrix: THREE.Matrix4;
  color: THREE.Color;
  /** Drawn as tiles now, not as a block. */
  open: boolean;
  trail: Trail | null;
}
/** The tiles of a block that lie flat, one bit each, and which way each went down. */
interface Trail {
  flat: number;
  headings: Float32Array;
}

/** What runs through the cane (game/vehicle.ts). */
export interface Runner {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  readonly height: number;
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly surface: string;
  readonly spec: { readonly mass: number };
}

interface Loose {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  spin: THREE.Vector3;
  size: number;
  moving: boolean;
}
/** One crop's meshes. */
interface Pools {
  look: Look;
  whole: THREE.InstancedMesh;
  tops: THREE.InstancedMesh | null;
  far: THREE.InstancedMesh;
  flat: THREE.InstancedMesh;
  flying: THREE.InstancedMesh | null;
  loose: Loose[];
  next: number;
  even: THREE.Color;
}

const nameOf = (metre: number, row: number, side: number): number => (metre * 64 + row) * 2 + (side > 0 ? 1 : 0);
/** A tile's own steady draw, 0 to 1. */
const drawOf = (name: number, tile: number): number => {
  const s = Math.sin(name * 12.9898 + tile * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const cellOf = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

export class Crops {
  private readonly blocks = new Map<number, Block>();
  private readonly cells = new Map<number, Block[]>();
  /** Trails outlive the piece of road they are in: come back and they are still there. */
  private readonly trails = new Map<number, Trail>();
  /** Drawn in full tiles (and all that has a trail), and in light ones. */
  private near: Block[] = [];
  private outer: Block[] = [];
  private readonly pools: Record<CropKind, Pools>;
  /** A vehicle ran a tile down: what it does to the vehicle is the caller's. */
  onHit: ((runner: Runner, crop: CropKind, x: number, z: number, speed: number) => void) | null = null;
  private lookX = Infinity;
  private lookZ = Infinity;
  /** The fields changed (a piece built or dropped), or only which tiles stand. */
  private stale = true;
  private cut = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly dry = new THREE.Color('#a8995a');
  /** Off, the fields are blocks everywhere (measuring, slow computers). */
  detailed = true;

  constructor(scene: THREE.Scene) {
    const material = ps1Material('#ffffff');
    material.vertexColors = true;
    material.side = THREE.DoubleSide;
    const pool = (parts: Part[], most: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometryOf(parts), material, most);
      mesh.setColorAt(0, this.color.set('#ffffff'));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    const crop = (kind: CropKind): Pools => {
      const look = LOOKS[kind]();
      const flying = look.loose && pool(look.loose, LOOSE);
      if (flying) for (let index = 0; index < LOOSE; index += 1) flying.setColorAt(index, this.color.set(look.bits[index % 2]!));
      return { look, whole: pool(look.whole, MOST), tops: look.tops && pool(look.tops, MOST), far: pool(look.far, MOST_FAR), flat: pool(look.flat, MOST_FLAT), flying, loose: [], next: 0, even: new THREE.Color(look.even) };
    };
    this.pools = { cane: crop('cane'), coffee: crop('coffee'), pasture: crop('pasture') };
  }

  get stats(): Record<string, Record<string, number> | number> {
    const of = ({ whole, tops, far, flat, loose }: Pools): Record<string, number> => ({ whole: whole.count, tops: tops?.count ?? 0, far: far.count, flat: flat.count, loose: loose.length, moving: loose.filter((one) => one.moving).length });
    return { cane: of(this.pools.cane), coffee: of(this.pools.coffee), pasture: of(this.pools.pasture), trails: this.trails.size };
  }

  /** A field came up with its piece of road. */
  add(mesh: THREE.InstancedMesh, fresh: readonly CropBlock[]): void {
    // Taken with every block standing: hidden ones would shrink it.
    mesh.computeBoundingSphere();
    for (const one of fresh) {
      const name = nameOf(one.metre, one.row, one.side);
      const block: Block = { ...one, mesh, matrix: new THREE.Matrix4(), color: new THREE.Color(), open: false, trail: this.trails.get(name) ?? null };
      mesh.getMatrixAt(one.slot, block.matrix);
      mesh.getColorAt(one.slot, block.color);
      this.blocks.set(name, block);
      const cell = cellOf(one.x, one.z);
      const list = this.cells.get(cell);
      if (list) list.push(block);
      else this.cells.set(cell, [block]);
    }
    this.stale = true;
  }

  /** The field goes with its piece of road. */
  remove(gone: readonly CropBlock[]): void {
    for (const one of gone) {
      this.blocks.delete(nameOf(one.metre, one.row, one.side));
      const cell = cellOf(one.x, one.z);
      const left = this.cells.get(cell)?.filter((block) => block.slot !== one.slot || block.metre !== one.metre || block.side !== one.side);
      if (left?.length) this.cells.set(cell, left);
      else this.cells.delete(cell);
    }
    this.stale = true;
  }

  /** The game starts over: everything grows back. */
  reset(): void {
    this.trails.clear();
    for (const block of this.blocks.values()) block.trail = null;
    for (const pools of Object.values(this.pools)) {
      pools.loose.length = 0;
      pools.next = 0;
      if (pools.flying) pools.flying.count = 0;
    }
    this.stale = true;
  }

  /** Full tiles within `detail` metres of a spot, light ones round them, blocks beyond. */
  look(x: number, z: number, detail = DETAIL_LEAST): void {
    if (this.stale || Math.hypot(x - this.lookX, z - this.lookZ) > STRIDE) {
      this.lookX = x;
      this.lookZ = z;
      this.stale = false;
      this.cut = true;
      this.near = [];
      this.outer = [];
      for (const block of this.blocks.values()) {
        const far = Math.hypot(block.x - x, block.z - z);
        // A trail shows from afar too.
        const open = this.detailed && (far < OUTER || block.trail !== null);
        if (open) (far < detail || block.trail ? this.near : this.outer).push(block);
        if (open === block.open) continue;
        block.open = open;
        this.matrix.copy(block.matrix);
        if (open) this.matrix.scale(this.size.set(0, 0, 0));
        block.mesh.setMatrixAt(block.slot, this.matrix);
        block.mesh.instanceMatrix.needsUpdate = true;
      }
      this.layFar();
    }
    if (this.cut) this.lay();
  }

  update(dt: number, camera: THREE.Camera, runners: Iterable<Runner>): void {
    for (const runner of runners) this.run(runner);
    // Where the middle of the view meets the ground, and how far that is.
    camera.getWorldDirection(this.axis);
    const far = Math.min(DETAIL_MOST, camera.position.y / Math.max(0.3, -this.axis.y));
    this.look(camera.position.x + this.axis.x * far, camera.position.z + this.axis.z * far, Math.min(DETAIL_MOST, Math.max(DETAIL_LEAST, far * DETAIL)));
    this.fly(dt);
  }

  private stands(look: Look, metre: number, row: number, side: number, along: number, across: number): boolean {
    if (along < 0) return this.stands(look, metre - BLOCK, row, side, along + look.along, across);
    if (along >= look.along) return this.stands(look, metre + BLOCK, row, side, along - look.along, across);
    if (across < 0) return this.stands(look, metre, row - 1, side, along, across + look.across);
    if (across >= look.across) return this.stands(look, metre, row + 1, side, along, across - look.across);
    const block = this.blocks.get(nameOf(metre, row, side));
    return !!block && !(block.trail && block.trail.flat & (1 << (along * look.across + across)));
  }

  /** The full tiles, standing and flat, from the near blocks. */
  private lay(): void {
    this.cut = false;
    const { color } = this;
    for (const { whole, tops, flat } of Object.values(this.pools)) {
      whole.count = flat.count = 0;
      if (tops) tops.count = 0;
    }
    for (const block of this.near) {
      const { look, whole, tops, flat, even } = this.pools[block.crop];
      const { metre, row, side } = block;
      const name = nameOf(metre, row, side);
      const stretch = block.long / BLOCK;
      for (let along = 0; along < look.along; along += 1) {
        for (let across = 0; across < look.across; across += 1) {
          const tile = along * look.across + across;
          const draw = drawOf(name, tile);
          if (draw > look.share) continue;
          const a = ((along + 0.5) / look.along - 0.5) * block.long;
          const o = ((across + 0.5) / look.across - 0.5) * look.gap;
          const x = block.x + block.ux * a + block.ox * o;
          const z = block.z + block.uz * a + block.oz * o;
          color.copy(block.color).lerp(even, 0.55).multiplyScalar(0.92 + draw * 0.16);
          if (block.trail && block.trail.flat & (1 << tile)) {
            const heading = block.trail.headings[tile]!;
            this.put(flat, x, z, Math.sin(heading), Math.cos(heading), 1, 1, color.lerp(this.dry, look.dries));
            continue;
          }
          const middle =
            tops !== null &&
            this.stands(look, metre, row, side, along - 1, across) &&
            this.stands(look, metre, row, side, along + 1, across) &&
            this.stands(look, metre, row, side, along, across - 1) &&
            this.stands(look, metre, row, side, along, across + 1);
          // Turned end for end and mirrored at random, so the tile does not show.
          const way = (draw * 4) % 1 < 0.5 ? 1 : -1;
          const mirror = (draw * 8) % 1 < 0.5 ? 1 : -1;
          this.put(middle ? tops! : whole, x, z, block.ux * way, block.uz * way, (block.tall / look.high) * (0.92 + draw * 0.16), stretch, color, mirror);
        }
      }
    }
    for (const { whole, tops, flat } of Object.values(this.pools)) for (const mesh of [whole, tops, flat]) if (mesh) this.send(mesh);
  }

  /** The light tiles: one across the whole row. */
  private layFar(): void {
    const { color } = this;
    for (const { far } of Object.values(this.pools)) far.count = 0;
    for (const block of this.outer) {
      const { look, far, even } = this.pools[block.crop];
      const name = nameOf(block.metre, block.row, block.side);
      for (let along = 0; along < look.along; along += 1) {
        const draw = drawOf(name, along * look.across);
        if (draw > look.share) continue;
        const a = ((along + 0.5) / look.along - 0.5) * block.long;
        const way = (draw * 4) % 1 < 0.5 ? 1 : -1;
        color.copy(block.color).lerp(even, 0.55).multiplyScalar(0.92 + draw * 0.16);
        this.put(far, block.x + block.ux * a, block.z + block.uz * a, block.ux * way, block.uz * way, (block.tall / look.high) * (0.92 + draw * 0.16), block.long / BLOCK, color);
      }
    }
    for (const { far } of Object.values(this.pools)) this.send(far);
  }

  /** What was put in a mesh goes to the graphics card. */
  private send(mesh: THREE.InstancedMesh): void {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  /** An upright tile with its +z toward (sin, cos). */
  private put(mesh: THREE.InstancedMesh, x: number, z: number, sin: number, cos: number, tall: number, long: number, color: THREE.Color, mirror = 1): void {
    const slot = mesh.count;
    if (slot >= mesh.instanceMatrix.count) return;
    mesh.count = slot + 1;
    mesh.setColorAt(slot, color);
    const e = mesh.instanceMatrix.array;
    const o = slot * 16;
    e[o] = cos * mirror;
    e[o + 1] = 0;
    e[o + 2] = -sin * mirror;
    e[o + 3] = 0;
    e[o + 4] = 0;
    e[o + 5] = tall;
    e[o + 6] = 0;
    e[o + 7] = 0;
    e[o + 8] = sin * long;
    e[o + 9] = 0;
    e[o + 10] = cos * long;
    e[o + 11] = 0;
    e[o + 12] = x;
    e[o + 13] = 0;
    e[o + 14] = z;
    e[o + 15] = 1;
  }

  /** Flattens what a vehicle stands on, throws some of it, and holds the vehicle back a little. */
  private run(v: Runner): void {
    if (v.surface === 'asphalt' || Math.abs(v.height) > 1) return;
    const sin = Math.sin(v.heading);
    const cos = Math.cos(v.heading);
    const speed = Math.hypot(v.vx, v.vz);
    const rows = Math.ceil((v.halfLength * 2) / 0.9);
    /** kg of plants pushed down, of everything it stood on. */
    let felled = 0;
    for (let i = 0; i <= rows; i += 1) {
      const along = v.halfLength - (i / rows) * v.halfLength * 2;
      for (let j = -1; j <= 1; j += 1) {
        const across = j * v.halfWidth;
        felled += this.fell(v.x + sin * along + cos * across, v.z + cos * along - sin * across, v, speed, j);
      }
    }
    if (!felled || speed < 0.5) return;
    // Each tile takes a bite of speed, by the vehicle's weight: a car loses about a fifth of
    // its pull in the thick of it, a truck hardly notices, and nothing ever sticks.
    const bite = Math.min(0.08, (felled / v.spec.mass) * Math.min(1, speed / 6) * Math.min(1, 6 / speed + 0.4) * 0.5);
    v.vx *= 1 - bite;
    v.vz *= 1 - bite;
  }

  private fell(x: number, z: number, v: Runner, speed: number, wing: number): number {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        for (const block of this.cells.get((cx + i) * 65536 + cz + j) ?? []) {
          const dx = x - block.x;
          const dz = z - block.z;
          const { look } = this.pools[block.crop];
          const along = Math.floor(((dx * block.ux + dz * block.uz) / block.long + 0.5) * look.along);
          if (along < 0 || along >= look.along) continue;
          const off = dx * block.ox + dz * block.oz;
          if (Math.abs(off) > look.half) continue;
          const across = Math.min(look.across - 1, Math.floor((off / look.gap + 0.5) * look.across));
          const tile = along * look.across + across;
          if (block.trail && block.trail.flat & (1 << tile)) return 0;
          if (drawOf(nameOf(block.metre, block.row, block.side), tile) > look.share) return 0;
          if (!block.trail) this.remember(block);
          block.trail!.flat |= 1 << tile;
          block.trail!.headings[tile] = (speed > 0.5 ? Math.atan2(v.vx, v.vz) : v.heading) + (Math.random() - 0.5) * 0.5;
          this.cut = true;
          if (speed > 3 && Math.hypot(x - this.lookX, z - this.lookZ) < 70) {
            const count = speed > 9 ? look.throws : Math.ceil(look.throws / 2);
            for (let n = 0; n < count; n += 1) this.toss(block.crop, x, z, v, speed, wing);
          }
          this.onHit?.(v, block.crop, x, z, speed);
          return look.weight;
        }
      }
    }
    return 0;
  }

  private remember(block: Block): void {
    const trail: Trail = { flat: 0, headings: new Float32Array(8) };
    block.trail = trail;
    // Out where the tiles are light, or a block still stood: drawn in full from now on.
    this.stale = true;
    this.trails.set(nameOf(block.metre, block.row, block.side), trail);
    if (this.trails.size <= REMEMBERED) return;
    const [oldest] = this.trails.keys();
    this.trails.delete(oldest!);
    const grown = this.blocks.get(oldest!);
    if (grown) grown.trail = null;
    this.stale = true;
  }

  /** One cane or branch, up off the bumper and to the side. */
  private toss(crop: CropKind, x: number, z: number, v: Runner, speed: number, wing: number): void {
    const pools = this.pools[crop];
    const force = Math.min(1, speed / 18);
    const out = (wing || Math.random() - 0.5) * (1 + Math.random() * 3.5) * (0.4 + force);
    const cos = Math.cos(v.heading);
    const sin = Math.sin(v.heading);
    const one: Loose = {
      position: new THREE.Vector3(x + Math.random() - 0.5, 1 + Math.random() * 0.8, z + Math.random() - 0.5),
      velocity: new THREE.Vector3(v.vx * (0.35 + Math.random() * 0.45) + cos * out, (5 + Math.random() * 7) * (0.35 + force * 0.75) * pools.look.lift, v.vz * (0.35 + Math.random() * 0.45) - sin * out),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() - 0.5, Math.random() * 6.3, Math.random() - 0.5)),
      spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14),
      size: 0.75 + Math.random() * 0.35,
      moving: true,
    };
    pools.loose[pools.next] = one;
    pools.next = (pools.next + 1) % LOOSE;
  }

  private readonly turn = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private fly(dt: number): void {
    for (const { loose, flying } of Object.values(this.pools)) if (flying) this.flyOf(loose, flying, dt);
  }
  private flyOf(loose: Loose[], flying: THREE.InstancedMesh, dt: number): void {
    flying.visible = loose.length > 0;
    let any = false;
    for (let index = 0; index < loose.length; index += 1) {
      const one = loose[index]!;
      if (!one.moving) continue;
      any = true;
      one.velocity.y -= 15 * dt;
      const slow = Math.exp(-0.7 * dt);
      one.velocity.x *= slow;
      one.velocity.z *= slow;
      one.position.addScaledVector(one.velocity, dt);
      const rate = one.spin.length();
      one.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis.copy(one.spin).divideScalar(rate || 1), rate * dt));
      if (one.position.y < 0.2 && one.velocity.y < 0) {
        // Down, it lies as it fell.
        this.axis.set(0, 1, 0).applyQuaternion(one.quaternion).setY(0);
        if (this.axis.lengthSq() < 0.01) this.axis.set(1, 0, 0);
        one.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.axis.normalize());
        one.position.y = 0.14;
        one.moving = false;
      }
      flying.setMatrixAt(index, this.matrix.compose(one.position, one.quaternion, this.size.setScalar(one.size)));
    }
    if (!any) return;
    flying.count = loose.length;
    flying.instanceMatrix.needsUpdate = true;
  }
}
