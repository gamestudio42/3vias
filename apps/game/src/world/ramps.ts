import * as THREE from 'three';
import { flatMaterial, ps1Material } from '../render/ps1';
import type { Collider } from './road';
import type { Range } from './ribbon';
import type { Track } from './track';

/**
 * The way back on a divided highway (retorno em desnível): a one-way loop that leaves the
 * right-hand lane, goes down into a cutting, under both carriageways, and climbs back into
 * the right-hand lane the other way. They come in pairs, one for each way, side by side under
 * the same short bridge: the highway's own deck. With one pair on each side of a junction
 * nobody crosses the median any more: to turn left one turns right, and comes back under.
 */
export interface Ramp {
  /** The main road's sample beside the bend, and the direction of the traffic that takes it. */
  apex: number;
  direction: 1 | -1;
  /** The samples of the main road where it leaves the lane and where it is back on the other side. */
  start: number;
  end: number;
  /** A point per metre, with its height over the main road, m. */
  points: { x: number; z: number; height: number }[];
}

/** Half the width of the ramp, m. */
export const RAMP_HALF = 3.2;
/** How deep the way under the road goes, and the thickness of the road's deck over it. */
const DIP = 5.8;
const DECK = 0.9;
/** Half the distance between the two ways of a pair under the road. */
const GAP = 3.7;
/** The radius of its bend over the road, and how far back along the road it starts. */
const RADIUS = 30;
const TAPER = 95;
/** On its own from here on: clear of the road's shoulder. */
const APART = 7.5;

const smooth = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export function planRamps(track: Track): Ramp[] {
  const ramps: Ramp[] = [];
  const { layout } = track;
  for (const { main } of track.meets) {
    if (layout.median(main) < 2) continue;
    for (const side of [1, -1] as const) {
      // Past the junction, whichever way one leaves it: where the pair goes under the road.
      for (let past = 245; past <= 455; past += 15) {
        const under = track.along(main, side * past, 0);
        // Each loop is a half circle that crosses the road a radius on from its apex.
        const ahead = track.along(under, -Math.round(RADIUS + GAP), 0);
        const back = track.along(under, Math.round(RADIUS + GAP), 0);
        if (!fits(track, ramps, ahead, 1) || !fits(track, ramps, back, -1)) continue;
        ramps.push(shape(track, ahead, 1), shape(track, back, -1));
        break;
      }
    }
  }
  return ramps;
}

function fits(track: Track, ramps: readonly Ramp[], apex: number, direction: 1 | -1): boolean {
  const { first, last, closed } = track.strand(apex);
  const { layout } = track;
  if (!closed && (apex < first + 180 || apex > last - 180)) return false;
  for (let step = -TAPER - 30; step <= RADIUS + 30; step += 10) {
    const metre = track.along(apex, direction * step, 0);
    if (layout.median(metre) < 2.9 || layout.lanes(metre, 1) < 1.99 || layout.lanes(metre, -1) < 1.99) return false;
    // A bend would pinch it.
    const turn = track.heading(metre + 15) - track.heading(metre - 15);
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.2) return false;
    for (const lateral of [-RADIUS - 9, -22, 22, RADIUS + 9]) {
      const at = track.offset(metre, lateral);
      const near = track.nearest(at.x, at.z);
      if (near && track.strand(near.index) !== track.strand(apex) && near.beyond < 8) return false;
    }
  }
  if (track.meets.some(({ main }) => track.strand(main) === track.strand(apex) && Math.abs(track.between(main, apex)) < 190)) return false;
  // The next junction on may have asked for the same one already.
  return !ramps.some((ramp) => track.strand(ramp.apex) === track.strand(apex) && Math.abs(track.between(ramp.apex, apex)) < (ramp.direction === direction ? 700 : 190));
}

function shape(track: Track, apex: number, direction: 1 | -1): Ramp {
  const { layout } = track;
  // Along the road and to the right of it, as whoever enters sees it.
  const path: [number, number][] = [];
  const lane = Math.abs(layout.home(apex, 1));
  for (let along = -TAPER; along < -5; along += 5) path.push([along, lane + (RADIUS - lane) * smooth((along + TAPER) / (TAPER - 5))]);
  for (let step = 0; step <= 18; step += 1) {
    const angle = (step / 18) * Math.PI;
    path.push([Math.sin(angle) * RADIUS, Math.cos(angle) * RADIUS]);
  }
  for (let along = -10; along >= -TAPER; along -= 5) path.push([along, -(lane + (RADIUS - lane) * smooth((along + TAPER) / (TAPER - 5)))]);
  const curve = new THREE.CatmullRomCurve3(
    path.map(([along, right]) => {
      // Between two samples the road's own spacing is a metre: near enough.
      const at = track.offset(track.along(apex, direction * Math.round(along), 0), direction * right);
      const rest = along - Math.round(along);
      return new THREE.Vector3(at.x + track.tx(apex) * direction * rest, 0, at.z + track.tz(apex) * direction * rest);
    }),
    false,
    'centripetal',
  );
  const length = Math.round(curve.getLength());
  const spaced = curve.getSpacedPoints(length);
  // It climbs from where it parts with the road to where the bridge starts.
  const lateral = spaced.map(({ x, z }) => Math.abs(track.project(x, z, apex).lateral));
  const edge = layout.edge(apex, 1);
  const middle = Math.round(length / 2);
  const parts = lateral.findIndex((off) => off > edge + APART);
  let bridge = middle;
  while (lateral[bridge]! < edge + 4) bridge -= 1;
  const points = spaced.map(({ x, z }, slot) => {
    const from = Math.min(slot, length - slot);
    return { x, z, height: -DIP * smooth((from - parts) / (bridge - parts)) };
  });
  return { apex, direction, start: track.along(apex, -direction * TAPER, 0), end: track.along(apex, -direction * TAPER, 0), points };
}

/** The strips, walls and rails of a ramp, and what a vehicle can hit there. */
export function buildRamps(track: Track, colliders: Collider[], { from, to }: Range): THREE.Group {
  const group = new THREE.Group();
  for (const ramp of track.ramps) if (ramp.apex >= from && ramp.apex < to) group.add(buildRamp(track, ramp, colliders));
  return group;
}

function buildRamp(track: Track, ramp: Ramp, colliders: Collider[]): THREE.Group {
  const group = new THREE.Group();
  const { points } = ramp;
  const { layout } = track;
  const last = points.length - 1;
  const beside = (slot: number, lateral: number, y: number): number[] => {
    const a = points[Math.max(0, slot - 1)]!;
    const b = points[Math.min(last, slot + 1)]!;
    const size = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const p = points[slot]!;
    return [p.x - ((b.z - a.z) / size) * lateral, y, p.z + ((b.x - a.x) / size) * lateral];
  };
  const mesh = (positions: number[], material: THREE.Material, layer: number | null): void => {
    if (!positions.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const made = new THREE.Mesh(geometry, material);
    if (layer !== null) made.renderOrder = -10 + layer;
    group.add(made);
  };
  // Seen from (a, b) towards the next slot, the triangles face right; `flip` turns them left.
  const quads = (material: THREE.Material, layer: number | null, corners: (slot: number) => [number[], number[]], on: (slot: number) => boolean, step = 2, flip = false): void => {
    const positions: number[] = [];
    for (let slot = 0; slot < last; slot += step) {
      if (!on(slot)) continue;
      const [a, b] = corners(slot);
      const [c, d] = corners(Math.min(last, slot + step));
      if (flip) positions.push(...a, ...b, ...c, ...b, ...d, ...c);
      else positions.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    mesh(positions, material, layer);
  };
  const height = (slot: number): number => points[slot]!.height;
  const low = (slot: number): boolean => height(slot) > -0.12;
  const deep = (slot: number): boolean => !low(slot);
  const lateral = points.map(({ x, z }) => Math.abs(track.project(x, z, ramp.apex).lateral));
  const edge = layout.edge(ramp.apex, 1);
  // Under the road: from one shoulder's outer edge to the other's.
  const open = edge + 2.8;
  // (Its ends share the road's own asphalt, at the road's level: not under it.)
  const under = (slot: number): boolean => lateral[slot]! < open && height(slot) < -2;
  const strip = (material: THREE.Material, layer: number | null, l0: number, l1: number, lift: number, on: (slot: number) => boolean, step = 2): void =>
    quads(material, layer, (slot) => [beside(slot, l0, height(slot) + lift), beside(slot, l1, height(slot) + lift)], on, step);
  // On the ground: asphalt laid against the road's own.
  strip(flatMaterial('#8a7a5c'), 1, -RAMP_HALF - 1.4, RAMP_HALF + 1.4, 0, low);
  strip(flatMaterial('#3b3b3d'), 2.1, -RAMP_HALF, RAMP_HALF, 0.02, low);
  // A wall of the cutting shows only its face to the inside: seen through the land, from
  // outside, it would paint over the ground in front of it.
  const solid = (color: string, pull = 0, inside = false): THREE.MeshLambertMaterial => {
    const key = `${color} ${pull} ${inside}`;
    let material = solids.get(key);
    if (!material) {
      material = ps1Material(color, pull);
      material.side = inside ? THREE.FrontSide : THREE.DoubleSide;
      solids.set(key, material);
    }
    return material;
  };
  // Down in the cutting: the roadway, darker under the bridge, and its walls up to the land.
  strip(solid('#3b3b3d'), null, -RAMP_HALF, RAMP_HALF, 0, (slot) => deep(slot) && !under(slot));
  strip(solid('#232323'), null, -RAMP_HALF, RAMP_HALF, 0, (slot) => deep(slot) && under(slot));
  for (const side of [1, -1]) {
    const wall = side * RAMP_HALF;
    // Out of the bridge's way the cutting is a grassed bank, not a wall: it opens out from
    // the roadway's edge up to the land, about 1.6 m across for each metre down.
    quads(solid('#5f6e36', 0, true), null, (slot) => [beside(slot, wall, height(slot)), beside(slot, wall + side * -height(slot) * 1.6, 0)], (slot) => deep(slot) && !under(slot), 2, side > 0);
    quads(solid('#4a4741', 0, true), null, (slot) => [beside(slot, wall, height(slot)), beside(slot, wall, 0)], (slot) => deep(slot) && under(slot), 2, side > 0);
    // The retorno's own guard rail, down at its roadway and going down with it: a steel band
    // on posts, a little in from the wall, from where it leaves the road's asphalt to the bridge.
    const rail = wall - side * 0.3;
    const railed = (slot: number): boolean => height(slot) < -0.15 && !under(slot);
    quads(solid('#b8bcbc'), null, (slot) => [beside(slot, rail, height(slot) + 0.45), beside(slot, rail, height(slot) + 0.78)], railed, 1);
    quads(solid('#d4d8d8'), null, (slot) => [beside(slot, rail - side * 0.08, height(slot) + 0.78), beside(slot, rail + side * 0.08, height(slot) + 0.78)], railed, 1);
    const posts: number[] = [];
    for (let slot = 0; slot < last; slot += 4) {
      if (!railed(slot)) continue;
      const [x, , z] = beside(slot, rail + side * 0.08, 0) as [number, number, number];
      const y = height(slot);
      const c = [[-0.06, -0.06], [0.06, -0.06], [0.06, 0.06], [-0.06, 0.06]] as const;
      for (let k = 0; k < 4; k += 1) {
        const [ax, az] = c[k]!;
        const [bx, bz] = c[(k + 1) % 4]!;
        posts.push(x + ax, y, z + az, x + bx, y, z + bz, x + ax, y + 0.72, z + az, x + ax, y + 0.72, z + az, x + bx, y, z + bz, x + bx, y + 0.72, z + bz);
      }
    }
    mesh(posts, solid('#6e7272'), null);
    strip(solid('#d9d6cc', 0.004), null, wall - side * 0.55, wall - side * 0.35, 0.01, (slot) => deep(slot) && !under(slot));
  }

  // The bridge: the road's deck hides what is under it, with a lid that writes only depth,
  // drawn after the road's flat layers and before anything solid. It reaches well past the
  // ramp along the road: seen at a slant through the road, the roadway 6 m down shows some
  // metres nearer the camera than it is.
  const t = { x: track.tx(ramp.apex), z: track.tz(ramp.apex) };
  const middle = points[lateral.indexOf(Math.min(...lateral))]!;
  const alongs = points.filter((_, slot) => under(slot)).map(({ x, z }) => (x - middle.x) * t.x + (z - middle.z) * t.z);
  const back = Math.min(...alongs) - RAMP_HALF - 14;
  const ahead = Math.max(...alongs) + RAMP_HALF + 14;
  const point = (along: number, across: number, y: number): number[] => [middle.x + t.x * along - t.z * across, y, middle.z + t.z * along + t.x * across];
  mesh([...point(back, -open, -0.04), ...point(ahead, -open, -0.04), ...point(back, open, -0.04), ...point(back, open, -0.04), ...point(ahead, -open, -0.04), ...point(ahead, open, -0.04)], lidMaterial(), 9);
  const faces: number[] = [];
  const parapets: number[] = [];
  const firstUnder = points.findIndex((_, slot) => under(slot));
  const lastUnder = last - [...points].reverse().findIndex((_, slot) => under(last - slot));
  for (const slot of [firstUnder, lastUnder]) {
    const a = beside(slot, -RAMP_HALF - 0.8, 0);
    const b = beside(slot, RAMP_HALF + 0.8, 0);
    faces.push(...a, ...b, a[0]!, -DECK, a[2]!, a[0]!, -DECK, a[2]!, ...b, b[0]!, -DECK, b[2]!);
  }
  for (const half of [0, 1]) {
    // Where the ramp passes under the road's edge, on this side.
    let slot = -1;
    for (let k = 0; k < last / 2; k += 1) {
      const at = half === 0 ? k : last - k;
      if (lateral[at]! < edge + 1.4 && height(at) < -2) {
        slot = at;
        break;
      }
    }
    if (slot < 0) continue;
    const { x, z } = points[slot]!;
    const on = track.project(x, z, ramp.apex);
    // On the deck's edge, over the face the cutting's walls meet: a parapet with a top, so it
    // reads as a block and not as a pane standing in the air.
    const side = Math.sign(on.lateral);
    const base = track.offset(on.index, side * (open - 0.35));
    const reach = RAMP_HALF + 1.6;
    const end = (along: number, y: number, out = 0): number[] => [base.x + t.x * along - t.z * side * out, y, base.z + t.z * along + t.x * side * out];
    for (const out of [-0.17, 0.17]) parapets.push(...end(-reach, 0, out), ...end(reach, 0, out), ...end(-reach, 0.8, out), ...end(-reach, 0.8, out), ...end(reach, 0, out), ...end(reach, 0.8, out));
    parapets.push(...end(-reach, 0.8, -0.17), ...end(reach, 0.8, -0.17), ...end(-reach, 0.8, 0.17), ...end(-reach, 0.8, 0.17), ...end(reach, 0.8, -0.17), ...end(reach, 0.8, 0.17));
    for (const at of [-reach, reach]) parapets.push(...end(at, 0, -0.17), ...end(at, 0, 0.17), ...end(at, 0.8, -0.17), ...end(at, 0.8, -0.17), ...end(at, 0, 0.17), ...end(at, 0.8, 0.17));
    for (const along of [-reach + 0.6, 0, reach - 0.6]) {
      const [cx, , cz] = end(along, 0) as [number, number, number];
      colliders.push({ x: cx, z: cz, radius: 0.6, mass: Infinity, mesh: holder(group), instance: 0, alive: true, level: 'ground' });
    }
  }
  mesh(faces, solid('#a49f92'), null);
  mesh(parapets, solid('#c9c4b6'), null);

  for (let slot = 0; slot < last; slot += 1) {
    if (height(slot) > -0.5) continue;
    const next = points[slot + 1]!;
    const here = points[slot]!;
    const along = { x: next.x - here.x, z: next.z - here.z };
    for (const side of [1, -1]) {
      const [x, , z] = beside(slot, side * (RAMP_HALF + 0.35), 0) as [number, number, number];
      colliders.push({ x, z, radius: 0.55, mass: Infinity, mesh: holder(group), instance: 0, alive: true, along, level: under(slot) ? 'under' : 'any' });
    }
  }
  paint(track, ramp, lateral, beside, (positions, layer) => mesh(positions, flatMaterial('#e8e6df'), layer), (positions) => mesh(positions, flatMaterial('#3b3b3d'), 2.2));
  return group;
}

/** An invisible mesh for the colliders of a ramp's walls to point at. */
function holder(group: THREE.Group): THREE.InstancedMesh {
  let found = group.userData.holder as THREE.InstancedMesh | undefined;
  if (!found) {
    found = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#a49f92'), 1);
    found.visible = false;
    group.add(found);
    group.userData.holder = found;
  }
  return found;
}

let lid: THREE.MeshLambertMaterial | null = null;
function lidMaterial(): THREE.MeshLambertMaterial {
  if (!lid) {
    lid = ps1Material('#000000');
    lid.colorWrite = false;
    lid.side = THREE.DoubleSide;
  }
  return lid;
}

/**
 * The paint where a ramp leaves the road and where it comes back: a dashed line between the
 * lane and the ramp while they share the asphalt, then a solid one and a striped island
 * (zebrado) in the fork, as far as the ramp is still at the road's level.
 */
function paint(
  track: Track,
  ramp: Ramp,
  lateral: readonly number[],
  beside: (slot: number, lateral: number, y: number) => number[],
  white: (positions: number[], layer: number) => void,
  asphalt: (positions: number[]) => void,
): void {
  const { points } = ramp;
  const last = points.length - 1;
  const line = track.layout.edge(ramp.apex, 1) - 0.3;
  const dashes: number[] = [];
  const solidLine: number[] = [];
  const island: number[] = [];
  const stripes: number[] = [];
  // The fork's other side: the road's edge line, beside a slot.
  const roadside = (slot: number, y: number): number[] => {
    const { x, z } = points[slot]!;
    const at = track.project(x, z, ramp.apex);
    const p = track.offset(at.index, Math.sign(at.lateral) * line);
    return [p.x, y, p.z];
  };
  const inner = (slot: number): number => lateral[slot]! - RAMP_HALF;
  const ribbon = (out: number[], slot: number, next: number, l0: number, l1: number): void => {
    const a = beside(slot, l0, 0.03);
    const b = beside(slot, l1, 0.03);
    const c = beside(next, l0, 0.03);
    const d = beside(next, l1, 0.03);
    out.push(...a, ...c, ...b, ...b, ...c, ...d);
  };
  for (const half of [0, 1]) {
    // Slots counted from where the ramp meets the road.
    const slotAt = (k: number): number => (half === 0 ? k : last - k);
    for (let k = 0; k < last / 2 - 1; k += 1) {
      const slot = slotAt(k);
      const next = slotAt(k + 1);
      if (points[slot]!.height < -0.12) break;
      const gap = inner(slot) - line;
      // The ramp's inner edge is on its left on the way out and on the way back in alike.
      if (gap < -0.2) {
        if (gap > -2.4 && k % 6 < 3) ribbon(dashes, slot, next, -RAMP_HALF + 0.05, -RAMP_HALF + 0.2);
        continue;
      }
      if (gap > 7) break;
      ribbon(solidLine, slot, next, -RAMP_HALF + 0.05, -RAMP_HALF + 0.2);
      // Asphalt between the lines, so the island reads as painted road.
      const a = roadside(slot, 0.025);
      const b = beside(slot, -RAMP_HALF, 0.025);
      const c = roadside(next, 0.025);
      const d = beside(next, -RAMP_HALF, 0.025);
      island.push(...a, ...c, ...b, ...b, ...c, ...d);
      // A slanted stripe every 2.5 m, pointing the way traffic goes.
      if (k % 5 === 0 && gap > 0.4) {
        const ahead = slotAt(Math.min(Math.floor(last / 2), k + 3));
        const p = roadside(slot, 0.035);
        const q = beside(ahead, -RAMP_HALF + 0.2, 0.035);
        const dx = q[0]! - p[0]!;
        const dz = q[2]! - p[2]!;
        const size = Math.hypot(dx, dz) || 1;
        const w = 0.28;
        const nx = (-dz / size) * w;
        const nz = (dx / size) * w;
        stripes.push(p[0]! - nx, 0.035, p[2]! - nz, q[0]! - nx, 0.035, q[2]! - nz, p[0]! + nx, 0.035, p[2]! + nz);
        stripes.push(p[0]! + nx, 0.035, p[2]! + nz, q[0]! - nx, 0.035, q[2]! - nz, q[0]! + nx, 0.035, q[2]! + nz);
      }
    }
  }
  asphalt(island);
  white(dashes, 3);
  white(solidLine, 3);
  white(stripes, 3);
}
const solids = new Map<string, THREE.MeshLambertMaterial>();

/** Where the ramps run, for the questions asked at every step. */
export class RampIndex {
  private readonly cells = new Map<number, { x: number; z: number; height: number }[]>();

  constructor(readonly ramps: readonly Ramp[]) {
    for (const { points } of ramps) {
      for (const point of points) {
        const key = this.key(point.x, point.z, 0, 0);
        const list = this.cells.get(key);
        if (list) list.push(point);
        else this.cells.set(key, [point]);
      }
    }
  }

  private key(x: number, z: number, i: number, j: number): number {
    return (Math.floor(x / 16) + i + 4096) * 8192 + Math.floor(z / 16) + j + 4096;
  }

  /** The nearest bit of ramp within `reach` (up to 16 m), and at about that height if one is given. */
  near(x: number, z: number, reach: number, height?: number): { height: number; distance: number } | null {
    let best: { height: number; distance: number } | null = null;
    let least = reach * reach;
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        for (const point of this.cells.get(this.key(x, z, i, j)) ?? []) {
          const square = (point.x - x) ** 2 + (point.z - z) ** 2;
          if (square >= least || (height !== undefined && Math.abs(point.height - height) > 1)) continue;
          least = square;
          best = { height: point.height, distance: Math.sqrt(square) };
        }
      }
    }
    return best;
  }
}
