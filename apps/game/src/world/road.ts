import * as THREE from 'three';
import { RNG } from '@tres-vias/kernel';
import { atFoot, flatMaterial, groundMaterial, onLand, ps1Material } from '../render/ps1';
import { BLOCK, CROWN_FORK, capimGeometry, crownGeometry, gumGeometry, type CropBlock, type CropKind } from './crops';
import { VERGE } from './layout';
import { markings, type Passing } from './markings';
import { posts, toWorld, type Point } from './region';
import { buildRamps } from './ramps';
import { ribbon, type Range } from './ribbon';
import { buildSigns, type Service, type Sign } from './signs';
import { DITCH, ROUND, type Track } from './track';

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
/** Leaves: both faces show, each part with its own shade over the colour. */
let leafy: THREE.MeshLambertMaterial | null = null;
function leaves(): THREE.MeshLambertMaterial {
  if (!leafy) {
    leafy = ps1Material('#ffffff');
    leafy.vertexColors = true;
    leafy.side = THREE.DoubleSide;
  }
  return leafy;
}
/** The same for the crown of a tree, which stands on its trunk whatever the slope. */
let crowny: THREE.MeshLambertMaterial | null = null;
function crowns(): THREE.MeshLambertMaterial {
  if (!crowny) {
    crowny = atFoot(ps1Material('#ffffff'));
    crowny.vertexColors = true;
    crowny.side = THREE.DoubleSide;
  }
  return crowny;
}
/** Geometry every piece of road uses: not thrown away with one of them. */
function shared<T extends THREE.BufferGeometry>(geometry: T): T {
  geometry.userData.shared = true;
  return geometry;
}
const CANOPY = shared(crownGeometry());
const TRUNK = shared(new THREE.CylinderGeometry(0.22, 0.32, 1, 5));
const EU_TRUNK = shared(new THREE.CylinderGeometry(0.15, 0.22, 1, 4));
const EU_CROWN = shared(gumGeometry());
const TUFT = shared(capimGeometry());
/** A trimmed garden bush. */
const BUSH = shared(new THREE.IcosahedronGeometry(0.7, 0));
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

/** How far under the ground its veil runs, m: more than the paint and the road ever stray from it. */
const VEIL = 1.6;

/** The ground: it follows the listener's eye, so the region needs no plane 20 km wide. */
export function buildGround(): THREE.Mesh {
  // Fine enough to show the hills; past the fog's end there is none.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND * 48, GROUND * 48, 48, 48).rotateX(-Math.PI / 2), groundMaterial('#5f6b3c'));
  ground.position.y = -0.3;
  ground.frustumCulled = false;
  // What lies on it goes by order alone and would show through the hills, now that the view comes
  // down to the officer's back (owner, 22/12). So the ground's own depth is wiped once it is drawn,
  // and an unseen copy a little lower takes its place: it hides what is behind a hill, and nothing
  // that is on it.
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  material.colorWrite = false;
  material.depthWrite = true;
  const veil = new THREE.Mesh(ground.geometry.clone(), onLand(material));
  veil.name = 'veil';
  veil.position.y = -VEIL;
  veil.frustumCulled = false;
  veil.onBeforeRender = (renderer) => {
    renderer.state.buffers.depth.setMask(true);
    renderer.clearDepth();
  };
  ground.add(flatLayer(veil, 0.05));
  return flatLayer(ground, 0);
}

/** Lets the veil down under the ways that go beneath the road, which are seen from above. */
export function dipVeil(ground: THREE.Mesh, track: Track): void {
  const veil = ground.getObjectByName('veil') as THREE.Mesh;
  const position = veil.geometry.getAttribute('position') as THREE.BufferAttribute;
  const { x, z } = ground.position;
  const half = GROUND * 24;
  const low = track.ramps.flatMap(({ points }) => points.filter((p, n) => n % 4 === 0 && p.height < -0.1 && Math.abs(p.x - x) < half + 20 && Math.abs(p.z - z) < half + 20));
  for (let n = 0; n < position.count; n += 1) {
    const [px, pz] = [position.getX(n) + x, position.getZ(n) + z];
    position.setY(n, low.some((p) => Math.hypot(p.x - px, p.z - pz) < 18) ? -9 : 0);
  }
  position.needsUpdate = true;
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
    // The ditch past it, where there is one: the near side in the light, the far side darker,
    // muddy at the bottom (track.ditchSlope).
    const ditch = (metre: number): boolean => drawn(metre) && track.ditch(metre, side);
    const lip = (metre: number): number => verge(metre) + side * DITCH.from;
    const bottom = (metre: number): number => lip(metre) + side * (DITCH.width / 2);
    group.add(ribbon(track, range, lip, (metre) => bottom(metre) - side * 0.25, 0, '#7d6a44', 2, ditch, 2));
    group.add(ribbon(track, range, (metre) => bottom(metre) - side * 0.25, (metre) => bottom(metre) + side * 0.25, 0, '#24201a', 2, ditch, 2));
    group.add(ribbon(track, range, (metre) => bottom(metre) + side * 0.25, (metre) => lip(metre) + side * DITCH.width, 0, '#3c3c24', 2, ditch, 2));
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
  for (const place of places()) {
    const metre = placeAt(track, place);
    if (metre < range.from || metre >= range.to) continue;
    const build = { station: fuelStation, tyres: tyreShop, police: policePost, former: formerPost }[place.kind];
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
  const bushes = new THREE.InstancedMesh(BUSH, solid('#4a7a35'), 9);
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

/** The post the sergeant left, finished, in the second act. */
const FORMER = { kind: 'former', code: 'RE-34', along: 0, side: 1, half: 30, depth: 62 } as const;
type Place = (typeof PLACES)[number] | typeof FORMER;
function places(): readonly Place[] {
  return posts.former ? [...PLACES, FORMER] : PLACES;
}

const placed = new Map<Place, number>();
function placeAt(track: Track, place: Place): number {
  let metre = placed.get(place);
  if (metre === undefined) {
    if (place.kind === 'police') metre = policeAt(track);
    else if (place.kind === 'former') metre = sampleAt(track, posts.former!);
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
  return sampleAt(track, posts.own);
}
function sampleAt(track: Track, point: Point): number {
  const { x, z } = toWorld(point);
  return track.nearest(x, z)!.index;
}

/** A two-lane highway's lane and shoulder, which the buildings are measured from. */
const LANE_WIDTH = 3.5;
const SHOULDER = 2.5;

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Bare ground left round the post's lot and yard before anything grows, m. */
const CLEARING = 4;

/** Kept clear of trees and fence for what stands there. */
function cleared(track: Track, metre: number, offset: number): boolean {
  if (track.clearings.length) {
    const at = track.offset(metre, offset);
    if (track.inClearing(at.x, at.z, CLEARING)) return true;
  }
  return places().some((place) => {
    if (Math.sign(offset) !== place.side) return false;
    const metres = placeAt(track, place);
    // The buildings are measured from the road's edge: on a wide highway it all moves out.
    // The post's material yard lies past the lot, on the side before it (game/works.ts).
    const half = place.kind === 'police' && metre < metres ? 44 : place.half;
    return Math.abs(metre - metres) < half && Math.abs(offset) < place.depth + track.layout.edge(metres, place.side) - LANE_WIDTH;
  });
}

/** The eucalyptus' grey-green, over the same leaves. */
let gum: THREE.MeshLambertMaterial | null = null;
function eucalyptus(): THREE.MeshLambertMaterial {
  if (!gum) {
    gum = atFoot(ps1Material('#6b7d4a'));
    gum.vertexColors = true;
    gum.side = THREE.DoubleSide;
  }
  return gum;
}

/** What grows beside the road, a field at a time. */
type Crop = 'mata' | 'cane' | 'coffee' | 'pasture';
const CROPS: readonly Crop[] = ['cane', 'cane', 'mata', 'pasture', 'cane', 'coffee', 'mata', 'pasture'];
const FIELD = 600;
function cropAt(metre: number, side: number): Crop {
  const rng = new RNG(Math.floor(metre / FIELD) * 2 + (side > 0 ? 1 : 0) + 77);
  return CROPS[Math.floor(rng.nextFloat() * CROPS.length)] ?? 'cane';
}

/** Rows of cane or coffee along the road, past the fence, or a pasture's grass, which only shows up close. */
function field(track: Track, range: Range, side: number, crop: CropKind, rng: RNG): THREE.Object3D {
  const { gap, width, height, rows, colors } =
    crop === 'cane'
      ? { gap: 2.4, width: 1.5, height: 2.3, rows: 30, colors: ['#7d9a3c', '#8aa444', '#6f8c36', '#96a850'] }
      : crop === 'coffee'
        ? { gap: 3.6, width: 1.9, height: 1.7, rows: 20, colors: ['#2f5228', '#365c2c', '#294a26'] }
        : { gap: 2.6, width: 1, height: 1, rows: 28, colors: ['#8a8f4a', '#9a9a52', '#7a8644', '#a39a5a'] };
  const LONG = BLOCK;
  /** Handed to world/crops.ts, which draws the ones near the player plant by plant. */
  const blocks: CropBlock[] = [];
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
      if (cleared(track, metre, lateral) || cleared(track, metre + LONG, lateral) || !track.clearOf(x, z, 6)) continue;
      // The whole length of the row, not just its ends.
      if ([0.25, 0.5, 0.75].some((t) => track.inClearing(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, CLEARING))) continue;
      const near = track.nearest(x, z);
      // What lies nearer to another road, or to another part of this one, is that one's field.
      if (near && (near.beyond < VERGE + 9 || track.strand(near.index) !== track.strand(metre) || Math.abs(track.between(metre, near.index)) > LONG * 2)) continue;
      const long = Math.hypot(b.x - a.x, b.z - a.z);
      if (long < 3) continue;
      const tall = height * (0.85 + rng.nextFloat() * 0.3);
      quaternion.setFromAxisAngle(up, Math.atan2(b.x - a.x, b.z - a.z));
      mesh.setMatrixAt(slot, matrix.compose(new THREE.Vector3(x, tall / 2, z), quaternion, new THREE.Vector3(width, tall, long * (crop === 'cane' ? 1 : 0.94))));
      mesh.setColorAt(slot, color.set(colors[Math.floor(rng.nextFloat() * colors.length)] ?? '#7d9a3c'));
      const ux = (b.x - a.x) / long;
      const uz = (b.z - a.z) / long;
      const past = track.offset(metre, lateral + side);
      const out = Math.sign((past.x - a.x) * uz - (past.z - a.z) * ux) || 1;
      blocks.push({ crop, slot, metre, row, side, x, z, ux, uz, ox: uz * out, oz: -ux * out, long, tall });
      slot += 1;
    }
  }
  mesh.count = slot;
  if (blocks.length) mesh.userData.crops = blocks;
  if (crop === 'pasture') mesh.visible = false;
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
    // Its own stream, so the trees stay where they always stood.
    else if (crop === 'pasture') group.add(field(track, range, side, crop, new RNG(4200 + from * 2 + (side > 0 ? 1 : 0))));
  }

  // Mata: round canopies in several greens, denser away from the road.
  const MATA = Math.round(4000 * share);
  const canopies = new THREE.InstancedMesh(CANOPY, crowns(), MATA);
  const mataTrunks = new THREE.InstancedMesh(TRUNK, solid('#4a3a2a'), MATA);
  // Only the trees that stand take a place: a hidden one costs the graphics card as much.
  let trees = 0;
  const greens = ['#2f5a2a', '#3d6b2f', '#4a7a35', '#2a4d2c', '#56813a'];
  for (let index = 0; index < MATA; index += 1) {
    const u = anywhere();
    const side = rng.nextFloat() < 0.5 ? -1 : 1;
    const offset = side * (verge(u, side) + 10 + rng.nextFloat() ** 0.8 * 90);
    place(u, offset);
    // Fields have no trees; a pasture has one here and there.
    const crop = crops[side]!;
    if (cleared(track, u, offset) || onRoad() || crop === 'cane' || crop === 'coffee' || (crop === 'pasture' && index % 14 !== 0)) {
      continue;
    }
    const size = 1.1 + rng.nextFloat() * 1.1;
    const trunk = 2 + rng.nextFloat() * 2.5;
    scale.set(size * (0.9 + rng.nextFloat() * 0.4), size * 0.75, size * (0.9 + rng.nextFloat() * 0.4));
    matrix.compose(point.clone().setY(trunk + 1.6 * size), spin(), scale);
    canopies.setMatrixAt(trees, matrix);
    canopies.setColorAt(trees, color.set(greens[Math.floor(rng.nextFloat() * greens.length)] ?? '#3d6b2f'));
    // The trunk goes up to where the crown forks, and is as stout as the crown is wide.
    const top = trunk + (1.6 + 0.75 * CROWN_FORK) * size;
    const girth = 0.7 * size;
    matrix.compose(point.clone().setY(top / 2), quaternion.identity(), scale.set(girth, top, girth));
    mataTrunks.setMatrixAt(trees, matrix);
    colliders.push({ x: point.x, z: point.z, radius: 0.45, mass: Infinity, mesh: mataTrunks, instance: trees, alive: true });
    trees += 1;
  }
  canopies.count = trees;
  mataTrunks.count = trees;
  group.add(canopies, mataTrunks);

  // Eucalyptus: planted rows parallel to the road, tall pale trunks, narrow crowns.
  const ROWS = rng.nextFloat() < 6 * share ? 1 : 0;
  const PER_ROW = 50;
  const euTrunks = new THREE.InstancedMesh(EU_TRUNK, solid('#c9c2b0'), ROWS * PER_ROW);
  const euCrowns = new THREE.InstancedMesh(EU_CROWN, eucalyptus(), ROWS * PER_ROW);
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
  const capim = new THREE.InstancedMesh(TUFT, leaves(), CAPIM);
  const straws = ['#8a8f4a', '#9a9a52', '#7a8644', '#a39a5a'];
  let tufts = 0;
  for (let index = 0; index < CAPIM; index += 1) {
    const u = anywhere();
    const side = rng.nextFloat() < 0.5 ? -1 : 1;
    const verge0 = side * (verge(u, side) + 0.8 + rng.nextFloat() * 9);
    place(u, verge0);
    if (cleared(track, u, verge0) || onRoad(1)) continue;
    const size = 0.6 + rng.nextFloat() * 0.9;
    matrix.compose(point.setY(0), spin(), scale.set(size, size * 0.8, size));
    capim.setMatrixAt(tufts, matrix);
    capim.setColorAt(tufts, color.set(straws[Math.floor(rng.nextFloat() * straws.length)] ?? '#8a8f4a'));
    tufts += 1;
  }
  capim.count = tufts;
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
  const names = { police: 'Posto PRB', former: 'Posto PRB', station: 'Posto', tyres: 'Borracharia' };
  return places().map((place) => ({ metre: placeAt(track, place), side: place.side, name: names[place.kind] }));
}
/** From the road's edge to the petrol stations' pay phone, beside the snack bar, and to the spot where a car can wait. */
const PHONE = { out: 17.2, along: 7.2 };
const YARD = { out: 14.5, along: 12.5 };
/** The pay phones, one at each petrol station (owner, 22/12), with the yard's free spot. */
export function phones(track: Track): { x: number; z: number; index: number; side: 1 | -1; yard: { x: number; z: number; heading: number } }[] {
  return places()
    .filter((place) => place.kind === 'station')
    .map((place) => {
      const metre = placeAt(track, place);
      const wider = track.layout.edge(metre, place.side) - LANE_WIDTH;
      const at = ({ out, along }: { out: number; along: number }): { x: number; z: number } => {
        const p = track.offset(metre, place.side * (LANE_WIDTH + SHOULDER + out + wider));
        return { x: p.x + track.tx(metre) * along, z: p.z + track.tz(metre) * along };
      };
      return { ...at(PHONE), index: metre, side: place.side as 1 | -1, yard: { ...at(YARD), heading: track.heading(metre) + (place.side < 0 ? Math.PI : 0) } };
    });
}
/** Level ground for what is built by the road. */
export function pads(track: Track): { index: number; radius: number }[] {
  return places().map((place) => ({ index: placeAt(track, place), radius: Math.hypot(place.half, place.depth) }));
}
/**
 * The drainage ditches (owner, 21/12: rolling over has to make sense where it happens): beside
 * the highways where the land is cut into the hill or built up over a dip, a V of earth past the
 * verge. Not at a road that opens to the side, a place by the road or a ramp; runs of 60 m or more.
 */
export function planDitches(track: Track): void {
  const ditches = new Uint8Array(track.count + 1);
  const { layout, land } = track;
  for (const { first, last } of track.strands) {
    for (const side of [1, -1] as const) {
      const bit = side > 0 ? 1 : 2;
      let run: number[] = [];
      const close = (): void => {
        if (run.length >= 60) for (const index of run) ditches[index]! |= bit;
        run = [];
      };
      for (let index = first; index <= last; index += 1) {
        const kind = layout.kind(index);
        const verge = track.verge(index, side);
        const near = track.offset(index, side * verge);
        const far = track.offset(index, side * (verge + 16));
        const fall = Math.abs(land.height(far.x, far.z) - land.height(near.x, near.z));
        const fits =
          (kind === 'single' || kind === 'climb' || kind === 'dual') &&
          track.drawn(index) &&
          fall > 0.9 &&
          ![-30, 0, 30].some((step) => track.mouth(index + step, side)) &&
          !cleared(track, index, side * (verge + 2)) &&
          !track.onRamp.near(near.x, near.z, 30);
        if (fits) run.push(index);
        else close();
      }
      close();
    }
  }
  track.ditches = ditches;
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
): THREE.Mesh {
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
  return mesh;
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
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.74, 0.42, 1.04), ps1Material('#f2efe6'), 2);
  const dials = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.2, 0.62), ps1Material('#1e2a22'), 2);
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
    // The white head with its dial goes with the pump when it is knocked over.
    matrix.compose(p.clone().setY(1.24), quaternion, one);
    heads.setMatrixAt(index, matrix);
    matrix.compose(p.clone().setY(1.26), quaternion, one);
    dials.setMatrixAt(index, matrix);
    colliders.push({ x: p.x, z: p.z, radius: 0.5, mass: 250, mesh: pumps, instance: index, alive: true, ignites: true, alsoHide: [{ mesh: heads, instance: index }, { mesh: dials, instance: index }] });
  });
  group.add(pillars, pumps, heads, dials);
  // The shop behind the canopy.
  const shop = at(LANE_WIDTH + SHOULDER + 21, 0);
  building(group, colliders, holder, shop.x, shop.z, heading, 6, 3.2, 10, '#e9e4d4');
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.3, 10.6), ps1Material('#a8442f'));
  roof.position.set(shop.x, 3.35, shop.z);
  roof.rotation.y = heading;
  group.add(roof);
  // The front that faces the pumps: a glass door in its frame, two windows, the sign over them.
  const wallAt = LANE_WIDTH + SHOULDER + 18;
  const onWall = plates(group, heading, at, wallAt);
  onWall(1.3, 2.3, '#1a1c1e', 0, 1.15, 0.04);
  for (const off of [-0.3, 0.3]) onWall(0.54, 2.1, '#3e6270', off, 1.1, 0.07);
  for (const along of [-3, 3]) {
    onWall(2.6, 1.3, '#f2efe6', along, 1.55, 0.04);
    onWall(2.4, 1.1, '#3e6270', along, 1.55, 0.07);
  }
  sign(group, at(wallAt - 0.1, 0), 2.75, heading, side, 'LANCHONETE', '#2a8a4a', 5);
  payPhone(group, at(LANE_WIDTH + SHOULDER + PHONE.out, PHONE.along), heading, side);
  return group;
}

/** The "orelhão": the big egg-shaped hood on its post, open to the road, with the phone inside. */
function payPhone(group: THREE.Group, spot: THREE.Vector3, heading: number, side: number): void {
  const booth = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), ps1Material('#6a6e72'));
  post.position.set(0, 0.75, 0.3);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8, Math.PI * 0.86, Math.PI * 1.28), new THREE.MeshLambertMaterial({ color: '#e8792a', side: THREE.DoubleSide }));
  onLand(hood.material as THREE.MeshLambertMaterial);
  hood.scale.set(1, 1.15, 1);
  hood.position.y = 1.95;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.22), ps1Material('#2a4a8a'));
  box.position.set(0, 1.75, 0.32);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.7), ps1Material('#b8b4a8'));
  pad.position.y = 0.04;
  booth.add(post, hood, box, pad);
  booth.position.copy(spot);
  booth.rotation.y = heading + (side * Math.PI) / 2;
  group.add(booth);
}

/** Thin plates on a building's front wall, `lateral` out from the road: doors, frames and panes. */
function plates(
  group: THREE.Group,
  heading: number,
  at: (lateral: number, along: number) => THREE.Vector3,
  lateral: number,
): (wide: number, high: number, color: string, along: number, y: number, thick: number) => void {
  return (wide, high, color, along, y, thick) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thick * 2, high, wide), ps1Material(color));
    const spot = at(lateral, along);
    mesh.position.set(spot.x, y, spot.z);
    mesh.rotation.y = heading;
    group.add(mesh);
  };
}

/** A painted board that reads from the road, `side` of it. */
function sign(group: THREE.Group, spot: THREE.Vector3, y: number, heading: number, side: number, text: string, color: string, wide: number): void {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const g = canvas.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#f2efe6';
  g.font = 'bold 24px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 17);
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 8), onLand(new THREE.MeshLambertMaterial({ map })));
  board.position.set(spot.x, y, spot.z);
  // The plane's front (+z) turned back to the road.
  board.rotation.y = heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  group.add(board);
}

/** A yard is firm ground, whatever the road beside it is. */
function pave(track: Track, { position, rotation }: THREE.Mesh, halfWidth: number, halfLength: number): void {
  if (track.yards.some(({ x, z }) => x === position.x && z === position.z)) return;
  track.yards.push({ x: position.x, z: position.z, heading: rotation.y, halfWidth, halfLength });
}

/** The PRB's post: a paved yard off the road, the low white building, a canopy and the mast. */
/**
 * How the post looks from the road: the whole post (free play), or in the campaign only what the
 * GDD starts with (owner, 21/12): a wooden guard booth, a crooked STOP sign and bare earth.
 */
export const postLook = { full: (): boolean => true };

/**
 * The headquarters' shell, its roof and the initials on it: hidden while someone is inside, so
 * the rooms show from above (main.ts loads them on the way in, owner 21/12).
 */
export const postHouse: { parts: THREE.Object3D[] } = { parts: [] };

/** Seen from the road only: the whole post, its door shut, and the rooms behind as plain blocks. */
function formerPost(track: Track, metre: number, side: number, colliders: Collider[]): THREE.Group {
  const own = postHouse.parts;
  const group = policePost(track, metre, side, colliders, true);
  postHouse.parts = own;
  const heading = track.heading(metre);
  const edge = track.layout.edge(metre, side);
  const holder = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#000000'), 1);
  holder.visible = false;
  group.add(holder);
  // Along the road and out from its edge: the garage and the workshop, the armoury and the mess.
  for (const [along, out, long, deep] of [[-12, 41, 24, 8], [10, 40, 12, 6]] as const) {
    const p = track.offset(metre, side * (edge + out));
    const x = p.x + track.tx(metre) * along;
    const z = p.z + track.tz(metre) * along;
    building(group, colliders, holder, x, z, heading, deep, 2.8, long, '#d8d2c2');
    const roof = new THREE.Mesh(new THREE.BoxGeometry(deep + 0.4, 0.2, long + 0.4), ps1Material('#7d8288'));
    roof.position.set(x, 2.9, z);
    roof.rotation.y = heading;
    group.add(roof);
  }
  return group;
}

function policePost(track: Track, metre: number, side: number, colliders: Collider[], former = false): THREE.Group {
  const full = former || postLook.full();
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
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(20, 52).rotateX(-Math.PI / 2), flatMaterial(full ? '#8f8c84' : '#7a6a4c'));
  const middle = at(10.2, 0);
  yard.position.set(middle.x, 0.015, middle.z);
  yard.rotation.y = heading;
  group.add(flatLayer(yard, 1.5));
  pave(track, yard, 10, 26);
  // The drive round both ends of the building to the garage, the workshop and the rooms behind
  // it (game/base.ts lays them out facing it), paved like the yard.
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(17, 50).rotateX(-Math.PI / 2), flatMaterial(full ? '#8a8780' : '#74644a'));
  const driveMiddle = at(28.6, 0);
  drive.position.set(driveMiddle.x, 0.016, driveMiddle.z);
  drive.rotation.y = heading;
  group.add(flatLayer(drive, 1.5));
  pave(track, drive, 8.5, 25);
  const holder = new THREE.InstancedMesh(new THREE.BoxGeometry(0, 0, 0), ps1Material('#000000'), 1);
  holder.visible = false;
  group.add(holder);
  if (!full) {
    // The wooden booth by the road: planks, a window to the road, a tin roof, the old radio's
    // whip aerial; beside it the STOP sign, leaning.
    const booth = at(5, -4);
    building(group, colliders, holder, booth.x, booth.z, heading, 2.2, 2.3, 2.2, '#8a6a44');
    for (const off of [-0.7, 0, 0.7]) box(0.05, 0.06, 2.24, '#5e4630', at(3.88, -4), 0.5 + off + 0.7);
    box(0.06, 0.7, 1.2, '#2c4a5a', at(3.88, -4), 1.45);
    const roof = box(2.8, 0.1, 2.8, '#9aa0a4', booth, 2.4);
    roof.rotation.z = 0.08;
    box(0.04, 2.2, 0.04, '#2a2a2a', at(5.8, -3.3), 3.5);
    const pole = box(0.08, 2.2, 0.08, '#9aa0a4', at(2.9, -6.6), 1.1);
    pole.rotation.z = 0.14;
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 8).rotateZ(Math.PI / 2), ps1Material('#c23b2e'));
    plate.position.set(at(2.9, -6.6).x, 2.2, at(2.9, -6.6).z);
    plate.rotation.set(0, heading + Math.PI / 2, 0.14);
    group.add(plate);
    return group;
  }
  const house = at(24.5, 0);
  const first = colliders.length;
  postHouse.parts = [building(group, colliders, holder, house.x, house.z, heading, 8, 3.2, 18, '#ece8dc')];
  // The ends of the building (building() lines only its two short sides).
  for (const wall of [20.5, 28.5]) {
    for (let along = -8; along <= 8; along += 1) {
      const p = at(wall, along);
      colliders.push({ x: p.x, z: p.z, radius: 0.6, mass: Infinity, mesh: holder, instance: 0, alive: true });
    }
  }
  // The front door is a way in (owner, 21/12: rooms inside that load on the way in).
  const door = at(20.5, 0);
  for (let n = colliders.length - 1; !former && n >= first; n -= 1) {
    const c = colliders[n]!;
    if (Math.hypot(c.x - door.x, c.z - door.z) < 1.5) colliders.splice(n, 1);
  }
  postHouse.parts.push(box(8.1, 0.6, 18.1, '#22305a', house, 1.1), box(8.8, 0.3, 18.8, '#7d8288', house, 3.35));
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
  postHouse.parts.push(board);
  // Read from the road: the top of the letters away from it.
  board.rotation.y = heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  group.add(board);
  // The front (owner, 21/12: "a guarita fica na frente das coisas, não tem fachada, nem nada,
  // difícil do jogador saber que ali é a base"): a navy band with the name along the wall that
  // faces the road, the emblem, a glass double door and windows each side.
  const facing = (mesh: THREE.Mesh, spot: THREE.Vector3, y: number): THREE.Mesh => {
    mesh.position.set(spot.x, y, spot.z);
    const toward = at(0, 0);
    const front = at(-40, 0);
    // Faces the road: the plane's front turned square to it.
    mesh.lookAt(spot.x + (front.x - toward.x), y, spot.z + (front.z - toward.z));
    group.add(mesh);
    return mesh;
  };
  const painted = (width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, lit = false): THREE.Material => {
    const sign = document.createElement('canvas');
    sign.width = width;
    sign.height = height;
    draw(sign.getContext('2d')!, width, height);
    const map = new THREE.CanvasTexture(sign);
    map.magFilter = THREE.NearestFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    // Lit signs read at night too.
    return onLand(lit ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshLambertMaterial({ map }));
  };
  const nameBand = painted(512, 40, (g, w, h) => {
    g.fillStyle = '#22305a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2c230';
    g.fillRect(0, h - 5, w, 5);
    g.fillStyle = '#f2efe6';
    g.font = 'bold 26px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('POLÍCIA RODOVIÁRIA BRASILEIRA', w / 2, h / 2 - 2);
  }, true);
  // The front's signs and windows go too while someone is inside: the view comes from behind him.
  const facade = group.children.length;
  facing(new THREE.Mesh(new THREE.PlaneGeometry(17.6, 1.4), nameBand), at(20.42, 0), 2.45);
  // The emblem: a gold star on a navy shield, over the door.
  const emblem = painted(64, 64, (g) => {
    g.fillStyle = '#22305a';
    g.beginPath();
    g.moveTo(8, 6);
    g.lineTo(56, 6);
    g.lineTo(56, 34);
    g.quadraticCurveTo(56, 54, 32, 62);
    g.quadraticCurveTo(8, 54, 8, 34);
    g.closePath();
    g.fill();
    g.strokeStyle = '#f2c230';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#f2c230';
    g.beginPath();
    for (let n = 0; n < 10; n += 1) {
      const r = n % 2 ? 8 : 18;
      const a = -Math.PI / 2 + (n * Math.PI) / 5;
      g.lineTo(32 + Math.cos(a) * r, 30 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });
  const shield = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), emblem);
  shield.material = emblem;
  facing(shield, at(20.38, 0), 3.65);
  // The door, glass in a dark frame, and a row of windows each side.
  const glass = ps1Material('#2c4a5a');
  facing(new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.1), ps1Material('#1a1c1e')), at(20.4, 0), 1.05);
  for (const off of [-0.6, 0.6]) facing(new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.95), glass), at(20.38, off), 1.0);
  for (const off of [-0.12, 0.12]) facing(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.06), ps1Material('#c8c4ba')), at(20.34, off), 1.1);
  for (const along of [-6.5, -3.8, 3.8, 6.5]) {
    facing(new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), ps1Material('#d8d4ca')), at(20.4, along), 1.15);
    facing(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.75), glass), at(20.38, along), 1.15);
  }
  postHouse.parts.push(...group.children.slice(facade));
  // Owner, 21/12: the way in was still hard to see. A walk painted on the ground from the yard to
  // the door, yellow chevrons and ENTRADA, read from behind someone walking up to it.
  const walk = painted(64, 128, (g, w, h) => {
    g.fillStyle = '#5a5a56';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2c230';
    g.fillRect(0, 0, 4, h);
    g.fillRect(w - 4, 0, 4, h);
    for (let n = 0; n < 3; n += 1) {
      const y = 44 + n * 26;
      g.beginPath();
      g.moveTo(12, y + 12);
      g.lineTo(w / 2, y);
      g.lineTo(w - 12, y + 12);
      g.lineTo(w - 12, y + 20);
      g.lineTo(w / 2, y + 8);
      g.lineTo(12, y + 20);
      g.closePath();
      g.fill();
    }
    g.font = 'bold 11px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ENTRADA', w / 2, 20);
  });
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4).rotateX(-Math.PI / 2), walk);
  const matAt = at(18.2, 0);
  mat.position.set(matAt.x, 0.04, matAt.z);
  mat.rotation.y = heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  group.add(mat);
  // The staff lot beside it (owner, 21/12: the officers come in their own old cars): three
  // spaces painted on the ground, the cars nose to the building (see LOT in main.ts).
  const paint = ps1Material('#d8d4c8');
  for (const along of [14.5, 17.5, 20.5, 23.5]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 5).rotateX(-Math.PI / 2), paint);
    const lineAt = at(14, along);
    line.position.set(lineAt.x, 0.04, lineAt.z);
    line.rotation.y = mat.rotation.y;
    group.add(line);
  }
  const stop = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.12).rotateX(-Math.PI / 2), paint);
  const stopAt = at(16.5, 19);
  stop.position.set(stopAt.x, 0.04, stopAt.z);
  stop.rotation.y = mat.rotation.y;
  group.add(stop);

  // The guard booth by the gate (behind the wall's end, out of the way in), glass on four sides
  // under a navy roof, and the low wall along the road with the entrance in the middle. All of it
  // clear of the dirt shoulder: whoever is told to stop here pulls over onto that, lorries too.
  const front = 2.4;
  const booth = at(front + 3.2, -24);
  building(group, colliders, holder, booth.x, booth.z, heading, 2, 2.4, 2, '#ece8dc');
  box(2.05, 0.9, 2.05, '#2c4a5a', booth, 1.6);
  box(2.5, 0.25, 2.5, '#22305a', booth, 2.55);
  // Its door, on the side away from the road.
  box(0.06, 2.0, 0.85, '#4e3420', at(front + 4.24, -24), 1.0);
  box(0.06, 1.92, 0.75, '#7a5232', at(front + 4.26, -24), 0.96);
  box(0.04, 0.6, 0.5, '#2c4a5a', at(front + 4.29, -24), 1.5);
  box(0.06, 0.05, 0.12, '#c8c4ba', at(front + 4.31, -23.74), 1.0);
  const boothSign = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.4), painted(128, 26, (g, w, h) => {
    g.fillStyle = '#f2efe6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#22305a';
    g.font = 'bold 18px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('GUARITA', w / 2, h / 2 + 1);
  }));
  facing(boothSign, at(front + 2.13, -24), 2.25);
  for (const [from, to] of [
    [-26, -22],
    [22, 26],
  ] as const) {
    const middle = at(front + 0.7, (from + to) / 2);
    box(0.3, 0.9, to - from, '#ece8dc', middle, 0.45);
    box(0.36, 0.12, to - from, '#22305a', middle, 0.94);
    for (let along = from; along <= to; along += 1) {
      const p = at(front + 0.7, along);
      colliders.push({ x: p.x, z: p.z, radius: 0.35, mass: Infinity, mesh: holder, instance: 0, alive: true });
    }
  }
  // The totem beside the entrance, behind the wall's end: the way in stays clear.
  const totemAt = at(front + 2.2, 24.5);
  box(0.4, 3.2, 1.6, '#22305a', totemAt, 1.6);
  const totemFace = painted(64, 128, (g, w, h) => {
    g.fillStyle = '#22305a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2c230';
    g.font = 'bold 22px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('PRB', w / 2, 34);
    g.fillStyle = '#f2efe6';
    g.font = 'bold 13px Arial, sans-serif';
    g.fillText('POSTO', w / 2, 64);
    g.fillText('POLICIAL', w / 2, 82);
    g.fillStyle = '#f2c230';
    g.fillRect(8, 98, w - 16, 4);
  }, true);
  facing(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3), totemFace), at(front + 1.98, 24.5), 1.7);
  colliders.push({ x: totemAt.x, z: totemAt.z, radius: 0.6, mass: Infinity, mesh: holder, instance: 0, alive: true });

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
  box(0.05, 1, 1.5, '#2f8a3c', at(17, -13.19), 6.4);
  // The flag's yellow lozenge and blue disc, on both faces.
  const lozenge = new THREE.Shape([new THREE.Vector2(-0.62, 0), new THREE.Vector2(0, 0.4), new THREE.Vector2(0.62, 0), new THREE.Vector2(0, -0.4)]);
  for (const face of [-1, 1]) {
    for (const [shape, color, off] of [
      [new THREE.ShapeGeometry(lozenge), '#f2c230', 0.035],
      [new THREE.CircleGeometry(0.22, 10), '#22408a', 0.045],
    ] as const) {
      const paint = ps1Material(color);
      paint.side = THREE.DoubleSide;
      const mark = new THREE.Mesh(shape, paint);
      const spot = at(17 + face * off, -13.19);
      mark.position.set(spot.x, 6.4, spot.z);
      mark.rotation.y = heading + (face * side > 0 ? Math.PI / 2 : -Math.PI / 2);
      group.add(mark);
    }
  }
  colliders.push({ x: pole.x, z: pole.z, radius: 0.2, mass: Infinity, mesh: holder, instance: 0, alive: true });
  // The radio mast: a lattice in the red and white bands aircraft look for, the whip on top.
  const mastFoot = at(26, 11);
  const bands = 6;
  for (let n = 0; n < bands; n += 1) {
    const color = n % 2 ? '#e8e4d8' : '#b8452e';
    const y = n * 1.5;
    for (const [o, a] of [[-0.22, -0.22], [-0.22, 0.22], [0.22, -0.22], [0.22, 0.22]] as const) box(0.07, 1.5, 0.07, color, at(26 + o, 11 + a), y + 0.75);
    for (const o of [-0.22, 0.22]) {
      box(0.05, 0.05, 0.44, color, at(26 + o, 11), y + 1.47);
      box(0.44, 0.05, 0.05, color, at(26, 11 + o), y + 1.47);
      const brace = box(0.04, 1.5, 0.04, color, at(26 + o, 11), y + 0.75);
      brace.rotation.order = 'YXZ';
      brace.rotation.x = (n % 2 ? 1 : -1) * 0.28;
    }
  }
  box(0.05, 1.8, 0.05, '#2a2a2a', mastFoot, bands * 1.5 + 0.9);
  box(0.12, 0.12, 0.12, '#e0302a', mastFoot, bands * 1.5 + 0.06);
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
  // The front: a wide opening into the dark with its shutter swung up, a door, the painted board.
  const wallAt = LANE_WIDTH + SHOULDER + 7;
  const onWall = plates(group, heading, at, wallAt);
  onWall(2.4, 1.9, '#17130f', -0.9, 0.95, 0.04);
  for (const along of [-2.15, 0.35]) onWall(0.12, 2.0, '#4a3520', along, 1.0, 0.08);
  onWall(1.0, 2.05, '#4a3520', 1.5, 1.02, 0.05);
  onWall(0.84, 1.95, '#7a5232', 1.5, 0.98, 0.09);
  onWall(0.12, 0.05, '#c8c4ba', 1.2, 1.0, 0.14);
  sign(group, at(wallAt - 0.12, 0), 2.32, heading, side, 'BORRACHARIA', '#c23b2e', 4);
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
