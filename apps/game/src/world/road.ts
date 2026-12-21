import * as THREE from 'three';
import { RNG } from '@tres-vias/kernel';
import { flatMaterial, groundMaterial, onLand, ps1Material } from '../render/ps1';
import { VERGE } from './layout';
import { markings, type Passing } from './markings';
import { POLICE_POST, toWorld } from './region';
import { buildRamps } from './ramps';
import { ribbon, type Range } from './ribbon';
import { buildSigns, type Service, type Sign } from './signs';
import { ROUND, type Track } from './track';

/** The flat layers draw first, in a fixed order, and write no depth (see ribbon.ts). */
function flatLayer(mesh: THREE.Mesh, layer: number): THREE.Mesh {
  mesh.renderOrder = -10 + layer;
  return mesh;
}

const materials = new Map<string, THREE.MeshLambertMaterial>();
/** One material per colour for the whole roadside. */
function solid(color: string): THREE.MeshLambertMaterial {
  let material = materials.get(color);
  if (!material) materials.set(color, (material = ps1Material(color)));
  return material;
}
/** Geometry every piece of road uses: not thrown away with one of them. */
function shared<T extends THREE.BufferGeometry>(geometry: T): T {
  geometry.userData.shared = true;
  return geometry;
}
const CANOPY = shared(new THREE.IcosahedronGeometry(2.6, 0));
const TRUNK = shared(new THREE.CylinderGeometry(0.22, 0.32, 1, 5));
const EU_TRUNK = shared(new THREE.CylinderGeometry(0.15, 0.22, 1, 4));
const EU_CROWN = shared(new THREE.IcosahedronGeometry(1, 0));
const TUFT = shared(new THREE.IcosahedronGeometry(0.7, 0));
const FENCE_POST = shared(new THREE.BoxGeometry(0.14, 1.3, 0.14));
const MARKER = shared(new THREE.BoxGeometry(0.3, 1.1, 0.3));
const RAIL_LENGTH = 4;
const RAIL = shared(new THREE.BoxGeometry(0.08, 0.32, RAIL_LENGTH + 0.05));
const RAIL_POST = shared(new THREE.BoxGeometry(0.1, 0.7, 0.1));
const ROW = shared(new THREE.BoxGeometry(1, 1, 1));

/**
 * Something on the roadside a vehicle can hit: a circle on the ground. Static
 * ones (trees) have infinite mass; breakable ones (posts, markers) are knocked
 * over and fly off, and their instance is hidden.
 */
export interface Collider {
  x: number;
  z: number;
  radius: number;
  /** kg; Infinity for what does not move. */
  mass: number;
  mesh: THREE.InstancedMesh;
  instance: number;
  alive: boolean;
  /**
   * For what holds until hit hard (a guard-rail): the impulse, N·s, that breaks
   * it. Below that it acts as immovable.
   */
  strength?: number;
  /** Colliders that go with this one when it breaks (the rest of a guard-rail segment). */
  group?: Collider[];
  /** Other instances hidden with it (a sign's plate on its post). */
  alsoHide?: { mesh: THREE.InstancedMesh; instance: number }[];
  /** A fuel pump: it catches fire when knocked over. */
  ignites?: boolean;
  /**
   * A guard-rail's direction along the road: a hit pushes straight off the rail
   * (not off each round collider, which made scraping along it a row of bumps),
   * and the rail gives, so it hurts less than a wall.
   */
  along?: { x: number; z: number };
  /** On a bridge, down in a cutting under the road, or on the ground. 'any' is the wall of a ramp, hit from all. */
  level?: 'ground' | 'deck' | 'under' | 'any';
}

/** The side of the ground's squares, m. */
export const GROUND = 9;

/** The ground: it follows the listener's eye, so the region needs no plane 20 km wide. */
export function buildGround(): THREE.Mesh {
  // Fine enough to show the hills; past the fog's end there is none.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND * 48, GROUND * 48, 48, 48).rotateX(-Math.PI / 2), groundMaterial('#5f6b3c'));
  ground.position.y = -0.3;
  ground.frustumCulled = false;
  return flatLayer(ground, 0);
}

/** A piece of road with its paint and roadside, and what a vehicle can hit there. */
export function buildPiece(track: Track, passing: Passing, plan: readonly Sign[], range: Range): { group: THREE.Group; colliders: Collider[] } {
  const group = new THREE.Group();
  const colliders: Collider[] = [];
  const { layout } = track;
  const dirt = (metre: number): boolean => layout.kind(metre) === 'dirt';
  const drawn = (metre: number): boolean => track.drawn(metre);
  for (const side of [1, -1]) {
    const edge = (metre: number): number => side * (layout.edge(metre, side) + track.flare(metre));
    group.add(ribbon(track, range, edge, (metre) => edge(metre) + side * layout.shoulder(metre), 0, '#8a7a5c', 1, drawn, 2));
    // Beyond the shoulder, a strip of worn earth where the grass starts: the road's edge reads
    // from far off, and so does where the land begins to fall away (owner, 21/12).
    const verge = (metre: number): number => edge(metre) + side * layout.shoulder(metre);
    group.add(ribbon(track, range, verge, (metre) => verge(metre) + side * 1.4, 0, '#5e5034', 1, drawn, 2));
    // Two ruts per lane on the dirt road.
    for (const rut of [-0.75, 0.75]) {
      const at = (metre: number): number => layout.home(metre, side) + rut;
      group.add(ribbon(track, range, (metre) => at(metre) - 0.22, (metre) => at(metre) + 0.22, 0.03, '#7a4c30', 3, (metre) => dirt(metre) && track.painted(metre), 2));
    }
  }
  const left = (metre: number): number => -layout.edge(metre, -1) - track.flare(metre);
  const right = (metre: number): number => layout.edge(metre, 1) + track.flare(metre);
  group.add(ribbon(track, range, left, right, 0.02, '#3b3b3d', 2, (metre) => !dirt(metre) && drawn(metre)));
  group.add(ribbon(track, range, left, right, 0.02, '#93603e', 2, (metre) => dirt(metre) && drawn(metre)));
  // The median (canteiro): grass over the asphalt.
  const divided = (metre: number): boolean => layout.median(metre) > 1 && !track.crossing(metre) && drawn(metre);
  group.add(ribbon(track, range, (metre) => 0.3 - layout.median(metre), (metre) => layout.median(metre) - 0.3, 0.03, '#6b7a42', 2.5, divided));
  // Paint and markers after the Brazilian rule book (markings.ts).
  group.add(markings(track, range, passing));

  for (const round of track.rounds) if (round.main >= range.from && round.main < range.to) group.add(roundabout(track, round, colliders));
  group.add(buildRamps(track, colliders, range));
  group.add(roadside(track, colliders, range));
  group.add(guardRails(track, colliders, range));
  group.add(buildSigns(track, plan, colliders, range));
  for (const place of PLACES) {
    const metre = placeAt(track, place);
    if (metre < range.from || metre >= range.to) continue;
    const build = { station: fuelStation, tyres: tyreShop, police: policePost }[place.kind];
    group.add(build(track, metre, place.side, colliders));
  }
  for (const { first, last, closed } of track.strands) {
    if (closed) continue;
    for (const [end, out] of [[first, 1], [last, -1]] as const) {
      if (end >= range.from && end <= range.to && !track.meets.some((meet) => meet.end === end)) group.add(barrier(track, end + out * 4, colliders));
    }
  }
  return { group, colliders };
}

/** The roundabout over the roads that meet there: its lane, the island, and who gives way. */
function roundabout(track: Track, { x, z, main }: { x: number; z: number; main: number }, colliders: Collider[]): THREE.Group {
  const group = new THREE.Group();
  const flat = (inner: number, outer: number, color: string, layer: number): void => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48).rotateX(-Math.PI / 2), flatMaterial(color));
    mesh.position.set(x, 0.02, z);
    group.add(flatLayer(mesh, layer));
  };
  flat(0, ROUND.edge + 2, '#8a7a5c', 0.9);
  flat(0, ROUND.edge, '#3b3b3d', 2.6);
  flat(ROUND.island, ROUND.island + 0.35, '#d9d6cc', 2.7);
  flat(0, ROUND.island, '#6b7a42', 2.7);
  // Dashes across each way in, where it gives way.
  const { layout } = track;
  for (const { main: at, end, out } of track.meets) {
    if (at !== main) continue;
    for (const [arm, way] of [[main, 1], [main, -1], [end, out]] as const) {
      const line = arm + way * (ROUND.edge + 2);
      if (layout.kind(line) === 'dirt') continue;
      for (let across = 0.4; across < layout.edge(line, -way) - 0.4; across += 1)
        group.add(ribbon(track, { from: line, to: line + 1 }, -way * across, -way * (across + 0.5), 0.04, '#d9d6cc', 3));
    }
  }
  const matrix = new THREE.Matrix4();
  const still = new THREE.Quaternion();
  const bushes = new THREE.InstancedMesh(TUFT, solid('#4a7a35'), 9);
  for (let slot = 0; slot < 9; slot += 1) {
    const angle = (slot / 9) * Math.PI * 2;
    const size = slot % 2 ? 1.5 : 2.1;
    matrix.compose(new THREE.Vector3(x + Math.cos(angle) * 4.6, 0.5, z + Math.sin(angle) * 4.6), still, new THREE.Vector3(size, size * 0.7, size));
    bushes.setMatrixAt(slot, matrix);
  }
  // A tall lamp in the middle, so it is seen from far.
  const lamp = new THREE.InstancedMesh(ROW, solid('#c9c4b6'), 1);
  lamp.setMatrixAt(0, matrix.compose(new THREE.Vector3(x, 4.5, z), still, new THREE.Vector3(0.35, 9, 0.35)));
  colliders.push({ x, z, radius: 0.4, mass: Infinity, mesh: lamp, instance: 0, alive: true });
  group.add(bushes, lamp);
  return group;
}

/** Where the map stops: concrete blocks across the road. */
function barrier(track: Track, metre: number, colliders: Collider[]): THREE.Object3D {
  const reach = Math.ceil(Math.max(track.layout.edge(metre, 1), track.layout.edge(metre, -1)) + VERGE);
  const blocks = new THREE.InstancedMesh(ROW, solid('#c9c4b6'), Math.floor(reach) + 1);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.heading(metre));
  for (let slot = 0; slot <= Math.floor(reach); slot += 1) {
    const at = track.offset(metre, slot * 2 - reach);
    blocks.setMatrixAt(slot, matrix.compose(new THREE.Vector3(at.x, 0.45, at.z), quaternion, new THREE.Vector3(1.9, 0.9, 0.6)));
    for (const half of [-0.5, 0.5]) {
      const c = track.offset(metre, slot * 2 - reach + half);
      colliders.push({ x: c.x, z: c.z, radius: 0.5, mass: Infinity, mesh: blocks, instance: slot, alive: true });
    }
  }
  return blocks;
}

/** What stands at fixed places by the road: how far along which road, and on which side. */
const PLACES = [
  // Deep enough for the rooms built behind the building (game/base.ts).
  { kind: 'police', code: 'RE-34', along: 0, side: 1, half: 30, depth: 62 },
  { kind: 'station', code: 'RE-34', along: 0.32, side: 1, half: 24, depth: 40 },
  { kind: 'tyres', code: 'RE-34', along: 0.5, side: -1, half: 12, depth: 20 },
  { kind: 'station', code: 'RE-36', along: 0.2, side: -1, half: 24, depth: 40 },
  { kind: 'station', code: 'RE-33', along: 0.5, side: 1, half: 24, depth: 40 },
  { kind: 'tyres', code: 'RE-65', along: 0.6, side: 1, half: 12, depth: 20 },
] as const;

const placed = new Map<(typeof PLACES)[number], number>();
function placeAt(track: Track, place: (typeof PLACES)[number]): number {
  let metre = placed.get(place);
  if (metre === undefined) {
    if (place.kind === 'police') metre = policeAt(track);
    else {
      const { first, last } = track.strands.find(({ code }) => code === place.code)!;
      metre = Math.round(first + (last - first) * place.along);
    }
    placed.set(place, metre);
  }
  return metre;
}

/** The road sample the police post stands at. */
export function policeAt(track: Track): number {
  const { x, z } = toWorld(POLICE_POST);
  return track.nearest(x, z)!.index;
}

/** A two-lane highway's lane and shoulder, which the buildings are measured from. */
const LANE_WIDTH = 3.5;
const SHOULDER = 2.5;

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Kept clear of trees and fence for what stands there. */
function cleared(track: Track, metre: number, offset: number): boolean {
  return PLACES.some((place) => Math.abs(metre - placeAt(track, place)) < place.half && Math.sign(offset) === place.side && Math.abs(offset) < place.depth);
}

/** What grows beside the road, a field at a time. */
type Crop = 'mata' | 'cane' | 'coffee' | 'pasture';
const CROPS: readonly Crop[] = ['cane', 'cane', 'mata', 'pasture', 'cane', 'coffee', 'mata', 'pasture'];
const FIELD = 600;
function cropAt(metre: number, side: number): Crop {
  const rng = new RNG(Math.floor(metre / FIELD) * 2 + (side > 0 ? 1 : 0) + 77);
  return CROPS[Math.floor(rng.nextFloat() * CROPS.length)] ?? 'cane';
}

/** Rows of cane or coffee along the road, past the fence. */
function field(track: Track, range: Range, side: number, crop: 'cane' | 'coffee', rng: RNG): THREE.Object3D {
  const { gap, width, height, rows, colors } =
    crop === 'cane'
      ? { gap: 2.4, width: 1.5, height: 2.3, rows: 30, colors: ['#7d9a3c', '#8aa444', '#6f8c36', '#96a850'] }
      : { gap: 3.6, width: 1.9, height: 1.7, rows: 20, colors: ['#2f5228', '#365c2c', '#294a26'] };
  const LONG = 8;
  const mesh = new THREE.InstancedMesh(ROW, solid('#ffffff'), rows * Math.ceil((range.to - range.from) / LONG));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  let slot = 0;
  for (let metre = range.from; metre < range.to; metre += LONG) {
    for (let row = 0; row < rows; row += 1) {
      const lateral = side * (track.layout.edge(metre, side) + VERGE + 10 + row * gap);
      const a = track.offset(metre, lateral);
      const b = track.offset(metre + LONG, lateral);
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      // Fields leave a margin to any road, and stop where a bend folds the rows together.
      if (cleared(track, metre, lateral) || !track.clearOf(x, z, 6)) continue;
      const near = track.nearest(x, z);
      // What lies nearer to another road, or to another part of this one, is that one's field.
      if (near && (near.beyond < VERGE + 9 || track.strand(near.index) !== track.strand(metre) || Math.abs(track.between(metre, near.index)) > LONG * 2)) continue;
      const long = Math.hypot(b.x - a.x, b.z - a.z);
      if (long < 3) continue;
      const tall = height * (0.85 + rng.nextFloat() * 0.3);
      quaternion.setFromAxisAngle(up, Math.atan2(b.x - a.x, b.z - a.z));
      mesh.setMatrixAt(slot, matrix.compose(new THREE.Vector3(x, tall / 2, z), quaternion, new THREE.Vector3(width, tall, long * (crop === 'cane' ? 1 : 0.94))));
      mesh.setColorAt(slot, color.set(colors[Math.floor(rng.nextFloat() * colors.length)] ?? '#7d9a3c'));
      slot += 1;
    }
  }
  mesh.count = slot;
  return mesh;
}

/**
 * The roadside of the interior: fields of cane and coffee, pasture, broad-canopy trees
 * where the mata still stands, rows of eucalyptus, clumps of capim near the shoulder, a barbed-wire fence of wooden
 * posts and the white road markers. All from the kernel's deterministic stream.
 */
function roadside(track: Track, colliders: Collider[], range: Range): THREE.Group {
  const group = new THREE.Group();
  const { from, to } = range;
  /** This piece's share of what 2.5 km of road are planted with. */
  const share = (to - from) / 2500;
  const rng = new RNG(1985 + from);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const { layout } = track;
  const verge = (metre: number, side: number): number => layout.edge(metre, side) + VERGE;
  const anywhere = (): number => Math.round(from + rng.nextFloat() * (to - from));
  const place = (metre: number, offset: number): THREE.Vector3 => {
    const at = track.offset(metre, offset);
    return point.set(at.x, 0, at.z);
  };
  // In a bend, what is far off one side can land on another part of the road, or on another road.
  const onRoad = (margin = 6): boolean => !track.clearOf(point.x, point.z, margin);
  const spin = (): THREE.Quaternion => quaternion.setFromAxisAngle(up, rng.nextFloat() * Math.PI * 2);
  const crops = { [-1]: cropAt(from, -1), [1]: cropAt(from, 1) } as Record<number, Crop>;
  for (const side of [-1, 1]) {
    const crop = crops[side]!;
    if (crop === 'cane' || crop === 'coffee') group.add(field(track, range, side, crop, rng));
  }

  // Mata: round canopies in several greens, denser away from the road.
  const MATA = Math.round(4000 * share);
  const canopies = new THREE.InstancedMesh(CANOPY, solid('#ffffff'), MATA);
  const mataTrunks = new THREE.InstancedMesh(TRUNK, solid('#4a3a2a'), MATA);
  const greens = ['#2f5a2a', '#3d6b2f', '#4a7a35', '#2a4d2c', '#56813a'];
  for (let index = 0; index < MATA; index += 1) {
    const u = anywhere();
    const side = rng.nextFloat() < 0.5 ? -1 : 1;
    const offset = side * (verge(u, side) + 10 + rng.nextFloat() ** 0.8 * 90);
    place(u, offset);
    // Fields have no trees; a pasture has one here and there.
    const crop = crops[side]!;
    if (cleared(track, u, offset) || onRoad() || crop === 'cane' || crop === 'coffee' || (crop === 'pasture' && index % 14 !== 0)) {
      canopies.setMatrixAt(index, HIDDEN);
      canopies.setColorAt(index, color.set('#3d6b2f'));
      mataTrunks.setMatrixAt(index, HIDDEN);
      continue;
    }
    const size = 1.1 + rng.nextFloat() * 1.1;
    const trunk = 2 + rng.nextFloat() * 2.5;
    scale.set(size * (0.9 + rng.nextFloat() * 0.4), size * 0.75, size * (0.9 + rng.nextFloat() * 0.4));
    matrix.compose(point.clone().setY(trunk + 1.6 * size), spin(), scale);
    canopies.setMatrixAt(index, matrix);
    canopies.setColorAt(index, color.set(greens[Math.floor(rng.nextFloat() * greens.length)] ?? '#3d6b2f'));
    matrix.compose(point.clone().setY(trunk / 2 + 0.5), quaternion.identity(), scale.set(1, trunk + 1, 1));
    mataTrunks.setMatrixAt(index, matrix);
    colliders.push({ x: point.x, z: point.z, radius: 0.45, mass: Infinity, mesh: mataTrunks, instance: index, alive: true });
  }
  group.add(canopies, mataTrunks);

  // Eucalyptus: planted rows parallel to the road, tall pale trunks, narrow crowns.
  const ROWS = rng.nextFloat() < 6 * share ? 1 : 0;
  const PER_ROW = 50;
  const euTrunks = new THREE.InstancedMesh(EU_TRUNK, solid('#c9c2b0'), ROWS * PER_ROW);
  const euCrowns = new THREE.InstancedMesh(EU_CROWN, solid('#6b7d4a'), ROWS * PER_ROW);
  let eu = 0;
  for (let row = 0; row < ROWS; row += 1) {
    const u0 = anywhere();
    const side = rng.nextFloat() < 0.5 ? -1 : 1;
    const out = 14 + rng.nextFloat() * 10;
    for (let index = 0; index < PER_ROW; index += 1, eu += 1) {
      const u = u0 + index * 4;
      if (u > to || crops[side] === 'cane' || crops[side] === 'coffee') break;
      const offset = side * (verge(u, side) + out);
      place(u, offset + (index % 2) * side * 3);
      if (cleared(track, u, offset) || onRoad()) {
        euTrunks.setMatrixAt(eu, HIDDEN);
        euCrowns.setMatrixAt(eu, HIDDEN);
        continue;
      }
      const height = 13 + rng.nextFloat() * 5;
      matrix.compose(point.clone().setY(height / 2), quaternion.identity(), scale.set(1, height, 1));
      euTrunks.setMatrixAt(eu, matrix);
      matrix.compose(point.clone().setY(height + 0.5), spin(), scale.set(1.3, 3.2, 1.3));
      euCrowns.setMatrixAt(eu, matrix);
      colliders.push({ x: point.x, z: point.z, radius: 0.3, mass: Infinity, mesh: euTrunks, instance: eu, alive: true });
    }
  }
  euTrunks.count = eu;
  euCrowns.count = eu;
  group.add(euTrunks, euCrowns);

  // Capim: low yellow-green clumps on the verge.
  const CAPIM = Math.round(700 * share);
  const capim = new THREE.InstancedMesh(TUFT, solid('#ffffff'), CAPIM);
  const straws = ['#8a8f4a', '#9a9a52', '#7a8644', '#a39a5a'];
  for (let index = 0; index < CAPIM; index += 1) {
    const u = anywhere();
    const side = rng.nextFloat() < 0.5 ? -1 : 1;
    const verge0 = side * (verge(u, side) + 0.8 + rng.nextFloat() * 9);
    place(u, verge0);
    if (cleared(track, u, verge0) || onRoad(1)) {
      capim.setMatrixAt(index, HIDDEN);
      capim.setColorAt(index, color.set('#8a8f4a'));
      continue;
    }
    const size = 0.6 + rng.nextFloat() * 0.9;
    matrix.compose(point.setY(0.2 * size), spin(), scale.set(size, size * 0.55, size));
    capim.setMatrixAt(index, matrix);
    capim.setColorAt(index, color.set(straws[Math.floor(rng.nextFloat() * straws.length)] ?? '#8a8f4a'));
  }
  group.add(capim);

  // Barbed-wire fence: wooden posts every 3 m, 7 m off the shoulder, both sides.
  const FENCE = Math.floor((to - from) / 3) * 2;
  const fence = new THREE.InstancedMesh(FENCE_POST, solid('#5a4630'), FENCE);
  for (let index = 0; index < FENCE; index += 1) {
    const u = from + Math.floor(index / 2) * 3;
    const side = index % 2 === 0 ? -1 : 1;
    place(u, side * (verge(u, side) + 7));
    if (cleared(track, u, side * (verge(u, side) + 7)) || onRoad(8)) {
      fence.setMatrixAt(index, HIDDEN);
      continue;
    }
    matrix.compose(point.setY(0.65), quaternion.setFromAxisAngle(up, (rng.nextFloat() - 0.5) * 0.3), scale.set(1, 1, 1));
    fence.setMatrixAt(index, matrix);
    colliders.push({ x: point.x, z: point.z, radius: 0.12, mass: 25, mesh: fence, instance: index, alive: true });
  }
  group.add(fence);

  // White road markers every 25 m.
  const MARKERS = Math.floor((to - from) / 25) * 2;
  const posts = new THREE.InstancedMesh(MARKER, solid('#f2efe6'), MARKERS);
  for (let index = 0; index < MARKERS; index += 1) {
    const u = from + Math.floor(index / 2) * 25;
    const side = index % 2 === 0 ? -1 : 1;
    place(u, side * (verge(u, side) + 0.4));
    if (track.mouth(u, side) || onRoad(VERGE - 0.5)) {
      posts.setMatrixAt(index, HIDDEN);
      continue;
    }
    matrix.makeTranslation(point.x, 0.55, point.z);
    posts.setMatrixAt(index, matrix);
    colliders.push({ x: point.x, z: point.z, radius: 0.18, mass: 12, mesh: posts, instance: index, alive: true });
  }
  group.add(posts);
  return group;
}

/**
 * Guard-rails on the outer side of the sharper bends: a steel rail in 4 m
 * segments on posts. A light hit bounces off; a hard one tears a segment away.
 */
function guardRails(track: Track, colliders: Collider[], { from, to }: Range): THREE.Group {
  const group = new THREE.Group();
  const places: { x: number; z: number; heading: number }[] = [];
  for (let metre = from; metre < to; metre += RAIL_LENGTH) {
    // sin of the turn over 20 m: + bends left, so the outer side is the right.
    const turn = track.tz(metre) * track.tx(metre + 20) - track.tx(metre) * track.tz(metre + 20);
    // Highways have them; vicinais and dirt roads do not.
    const kind = track.layout.kind(metre);
    if (Math.abs(turn) < 0.1 || kind === 'vicinal' || kind === 'dirt') continue;
    const side = turn > 0 ? 1 : -1;
    const point = track.offset(metre, side * (track.layout.edge(metre, side) + VERGE + 0.9));
    if (track.mouth(metre, side) || track.mouth(metre + 4, side) || !track.clearOf(point.x, point.z, VERGE)) continue;
    places.push({ x: point.x, z: point.z, heading: track.heading(metre) });
  }
  const rails = new THREE.InstancedMesh(RAIL, solid('#b9bcbf'), places.length);
  const posts = new THREE.InstancedMesh(RAIL_POST, solid('#7d8084'), places.length);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  places.forEach((place, index) => {
    quaternion.setFromAxisAngle(up, place.heading);
    matrix.compose(new THREE.Vector3(place.x, 0.55, place.z), quaternion, one);
    rails.setMatrixAt(index, matrix);
    matrix.compose(new THREE.Vector3(place.x, 0.35, place.z), quaternion, one);
    posts.setMatrixAt(index, matrix);
    const segment: Collider[] = [];
    for (let step = -1.5; step <= 1.5; step += 1) {
      const c: Collider = {
        x: place.x + Math.sin(place.heading) * step,
        z: place.z + Math.cos(place.heading) * step,
        radius: 0.35,
        mass: Infinity,
        mesh: rails,
        instance: index,
        alive: true,
        strength: 16000,
        group: segment,
        alsoHide: [{ mesh: posts, instance: index }],
        along: { x: Math.sin(place.heading), z: Math.cos(place.heading) },
      };
      segment.push(c);
      colliders.push(c);
    }
  });
  group.add(rails, posts);
  return group;
}

/** What the signs announce, and where nothing else may stand. */
export function services(track: Track): Service[] {
  const names = { police: 'Polícia Rodoviária', station: 'Posto', tyres: 'Borracharia' };
  return PLACES.map((place) => ({ metre: placeAt(track, place), side: place.side, name: names[place.kind] }));
}
/** Level ground for what is built by the road. */
export function pads(track: Track): { index: number; radius: number }[] {
  return PLACES.map((place) => ({ index: placeAt(track, place), radius: Math.hypot(place.half, place.depth) }));
}
export const takenAt = (track: Track) => (metre: number, lateral: number): boolean => cleared(track, metre, lateral);

/** A static box with ring colliders along its footprint, so vehicles stop against it. */
function building(
  group: THREE.Group,
  colliders: Collider[],
  holder: THREE.InstancedMesh,
  x: number,
  z: number,
  heading: number,
  w: number,
  h: number,
  d: number,
  color: THREE.ColorRepresentation,
): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
  mesh.position.set(x, h / 2, z);
  mesh.rotation.y = heading;
  group.add(mesh);
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  for (let a = -w / 2; a <= w / 2 + 0.01; a += 1) {
    for (const b of [-d / 2, d / 2]) {
      colliders.push({ x: x + cos * a + sin * b, z: z - sin * a + cos * b, radius: 0.6, mass: Infinity, mesh: holder, instance: 0, alive: true });
    }
  }
  for (let b = -d / 2; b <= d / 2 + 0.01; b += 1) {
    for (const a of [-w / 2, w / 2]) {
      colliders.push({ x: x + cos * a + sin * b, z: z - sin * a + cos * b, radius: 0.6, mass: Infinity, mesh: holder, instance: 0, alive: true });
    }
  }
}

/**
 * A roadside fuel station (fictional brand): a forecourt, a canopy on four
 * pillars, two pumps and a small shop. A pump knocked over catches fire.
 */
function fuelStation(track: Track, metre: number, side: number, colliders: Collider[]): THREE.Group {
  const group = new THREE.Group();
  const heading = track.heading(metre);
  // `lateral` counts from a two-lane highway's centre; on a wider road it all moves out.
  const wider = track.layout.edge(metre, side) - LANE_WIDTH;
  const at = (lateral: number, along: number): THREE.Vector3 => {
    const p = track.offset(metre, side * (lateral + wider));
    return new THREE.Vector3(p.x + track.tx(metre) * along, 0, p.z + track.tz(metre) * along);
  };
  // Forecourt: a flat layer of concrete from the shoulder in.
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(26, 34).rotateX(-Math.PI / 2), flatMaterial('#8f8c84'));
  const centre = at(LANE_WIDTH + SHOULDER + 13, 0);
  yard.position.set(centre.x, 0.01, centre.z);
  yard.rotation.y = heading;
  group.add(flatLayer(yard, 2));
  pave(track, yard, 13, 17);

  const holder = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#000000'), 1);
  holder.visible = false;
  group.add(holder);
  // Canopy on pillars.
  const canopyCentre = at(LANE_WIDTH + SHOULDER + 10, 0);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 14), ps1Material('#f2efe6'));
  canopy.position.set(canopyCentre.x, 5, canopyCentre.z);
  canopy.rotation.y = heading;
  group.add(canopy);
  const band = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.25, 14.1), ps1Material('#2a8a4a'));
  band.position.set(canopyCentre.x, 4.7, canopyCentre.z);
  band.rotation.y = heading;
  group.add(band);
  // The camera looks down from above: the game fades the canopy when someone is under it.
  canopy.userData.roof = true;
  band.userData.roof = true;
  const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 4.6, 0.4), ps1Material('#dcd8cc'), 4);
  const pumps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1.5, 1.0), ps1Material('#c23b2e'), 2);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
  const one = new THREE.Vector3(1, 1, 1);
  let pillar = 0;
  for (const lateral of [LANE_WIDTH + SHOULDER + 6.5, LANE_WIDTH + SHOULDER + 13.5]) {
    for (const along of [-6, 6]) {
      const p = at(lateral, along);
      matrix.compose(p.clone().setY(2.3), quaternion, one);
      pillars.setMatrixAt(pillar, matrix);
      colliders.push({ x: p.x, z: p.z, radius: 0.35, mass: Infinity, mesh: holder, instance: 0, alive: true });
      pillar += 1;
    }
  }
  [-2.5, 2.5].forEach((along, index) => {
    const p = at(LANE_WIDTH + SHOULDER + 10, along);
    matrix.compose(p.clone().setY(0.75), quaternion, one);
    pumps.setMatrixAt(index, matrix);
    colliders.push({ x: p.x, z: p.z, radius: 0.5, mass: 250, mesh: pumps, instance: index, alive: true, ignites: true });
  });
  group.add(pillars, pumps);
  // The shop behind the canopy.
  const shop = at(LANE_WIDTH + SHOULDER + 21, 0);
  building(group, colliders, holder, shop.x, shop.z, heading, 6, 3.2, 10, '#e9e4d4');
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.3, 10.6), ps1Material('#a8442f'));
  roof.position.set(shop.x, 3.35, shop.z);
  roof.rotation.y = heading;
  group.add(roof);
  return group;
}

/** A yard is firm ground, whatever the road beside it is. */
function pave(track: Track, { position, rotation }: THREE.Mesh, halfWidth: number, halfLength: number): void {
  if (track.yards.some(({ x, z }) => x === position.x && z === position.z)) return;
  track.yards.push({ x: position.x, z: position.z, heading: rotation.y, halfWidth, halfLength });
}

/** The PRB's post: a paved yard off the road, the low white building, a canopy and the mast. */
function policePost(track: Track, metre: number, side: number, colliders: Collider[]): THREE.Group {
  const group = new THREE.Group();
  const heading = track.heading(metre);
  const edge = track.layout.edge(metre, side);
  const at = (out: number, along: number): THREE.Vector3 => {
    const p = track.offset(metre, side * (edge + out));
    return new THREE.Vector3(p.x + track.tx(metre) * along, 0, p.z + track.tz(metre) * along);
  };
  const box = (w: number, h: number, d: number, color: string, spot: THREE.Vector3, y: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(spot.x, y, spot.z);
    mesh.rotation.y = heading;
    group.add(mesh);
    return mesh;
  };
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(20, 52).rotateX(-Math.PI / 2), flatMaterial('#8f8c84'));
  const middle = at(10.2, 0);
  yard.position.set(middle.x, 0.015, middle.z);
  yard.rotation.y = heading;
  group.add(flatLayer(yard, 1.5));
  pave(track, yard, 10, 26);
  const holder = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#000000'), 1);
  holder.visible = false;
  group.add(holder);
  const house = at(24.5, 0);
  building(group, colliders, holder, house.x, house.z, heading, 8, 3.2, 18, '#ece8dc');
  // The ends of the building (building() lines only its two short sides).
  for (const wall of [20.5, 28.5]) {
    for (let along = -8; along <= 8; along += 1) {
      const p = at(wall, along);
      colliders.push({ x: p.x, z: p.z, radius: 0.6, mass: Infinity, mesh: holder, instance: 0, alive: true });
    }
  }
  box(8.1, 0.6, 18.1, '#22305a', house, 1.1);
  box(8.8, 0.3, 18.8, '#7d8288', house, 3.35);
  // The initials on the roof, for whoever looks from above.
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#22305a';
  g.fillRect(0, 0, 128, 48);
  g.fillStyle = '#f2c230';
  g.font = 'bold 42px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('PRB', 64, 26);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4).rotateX(-Math.PI / 2), onLand(new THREE.MeshLambertMaterial({ map: texture })));
  board.position.set(house.x, 3.6, house.z);
  // Read from the road.
  board.rotation.y = heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
  group.add(board);
  // The canopy over the door side of the yard.
  const canopy = box(5, 0.35, 9, '#e6e2d6', at(17.5, 0), 4.1);
  canopy.userData.roof = true;
  for (const along of [-4, 4]) {
    const p = at(15.4, along);
    box(0.35, 4, 0.35, '#22305a', p, 2);
    colliders.push({ x: p.x, z: p.z, radius: 0.3, mass: Infinity, mesh: holder, instance: 0, alive: true });
  }
  // The flagpole and the radio mast.
  const pole = at(17, -14);
  box(0.12, 7, 0.12, '#d8d8d8', pole, 3.5);
  box(0.05, 1, 1.5, '#2f8a3c', at(17, -13.2), 6.4);
  colliders.push({ x: pole.x, z: pole.z, radius: 0.2, mass: Infinity, mesh: holder, instance: 0, alive: true });
  box(0.3, 9, 0.3, '#b8452e', at(26, 11), 4.5);
  return group;
}

/** A borracharia: a wooden shack with a stack of tyres out front that scatter when hit. */
function tyreShop(track: Track, metre: number, side: number, colliders: Collider[]): THREE.Group {
  const group = new THREE.Group();
  const heading = track.heading(metre);
  const wider = track.layout.edge(metre, side) - LANE_WIDTH;
  const at = (lateral: number, along: number): THREE.Vector3 => {
    const p = track.offset(metre, side * (lateral + wider));
    return new THREE.Vector3(p.x + track.tx(metre) * along, 0, p.z + track.tz(metre) * along);
  };
  const holder = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#000000'), 1);
  holder.visible = false;
  group.add(holder);
  const shack = at(LANE_WIDTH + SHOULDER + 9, 0);
  building(group, colliders, holder, shack.x, shack.z, heading, 4, 2.6, 5, '#8a6a46');
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.2, 5.8), ps1Material('#6a6f72'));
  roof.position.set(shack.x, 2.75, shack.z);
  roof.rotation.y = heading;
  group.add(roof);
  const tyres = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 8), ps1Material('#1d1d1f'), 10);
  const matrix = new THREE.Matrix4();
  const one = new THREE.Vector3(1, 1, 1);
  const quaternion = new THREE.Quaternion();
  for (let index = 0; index < 10; index += 1) {
    const stack = Math.floor(index / 5);
    const level = index % 5;
    const p = at(LANE_WIDTH + SHOULDER + 3.2, stack * 1.2 - 0.6);
    matrix.compose(p.clone().setY(0.12 + level * 0.25), quaternion, one);
    tyres.setMatrixAt(index, matrix);
    // One collider per stack; each tyre breaks loose on its own.
    colliders.push({ x: p.x, z: p.z, radius: 0.4, mass: 15, mesh: tyres, instance: index, alive: true });
  }
  group.add(tyres);
  return group;
}
