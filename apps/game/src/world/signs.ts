import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import { VERGE, type RoadKind } from './layout';
import { TOWNS, type JunctionName } from './region';
import type { Range } from './ribbon';
import type { Collider } from './road';
import { ROUND, type Track } from './track';

/**
 * Road signs after the Brazilian rule book: green boards with where each way leads and how
 * far, kilometre plates, round speed limits, yellow diamonds before bends and junctions, the
 * red octagon where a road ends. The whole region is signed once; pieces of road build their
 * own. Larger than life and leaning back, so they read from above.
 */

/** 'back': past the junction, and back over the next bridge. */
export type Arrow = 'left' | 'right' | 'ahead' | 'back';

export interface BoardLine {
  text: string;
  arrow?: Arrow;
  km?: number;
}

export type Face =
  | { kind: 'board'; color: 'green' | 'blue'; title?: string; lines: BoardLine[] }
  | { kind: 'km'; km: number }
  | { kind: 'limit'; speed: number }
  | { kind: 'bend'; to: 'left' | 'right' }
  | { kind: 'junction'; arms: 'left' | 'right' | 'both' | 'end' | 'ring' }
  | { kind: 'yield' }
  | { kind: 'stop' };

export interface Sign {
  /** The road sample it stands at, and the direction of the traffic it is for. */
  metre: number;
  direction: 1 | -1;
  /** Metres from the edge of the lanes to its middle. */
  out: number;
  face: Face;
}

/** Where something else stands by the road (a station, a yard) there is no sign. */
export type Taken = (metre: number, lateral: number) => boolean;
export interface Service {
  metre: number;
  side: number;
  name: string;
}

export const LIMIT: Record<RoadKind, number> = { single: 80, climb: 80, dual: 100, vicinal: 60, dirt: 40 };

/** Half the width of each plate, m. */
const HALF = { board: 3, km: 0.75, limit: 0.75, bend: 0.75, junction: 0.75, stop: 0.8, yield: 0.8 } as const;
/** How far back a plate leans, radians. */
const LEAN = 0.6;

// --- which way leads where

/** A way out of a junction: along a road, from a sample, in a direction. */
interface Way {
  metre: number;
  direction: 1 | -1;
}
interface Edge {
  way: Way;
  to: JunctionName | null;
  length: number;
}

class Routes {
  readonly places = new Map<JunctionName, Way[]>();
  private readonly edges = new Map<JunctionName, Edge[]>();

  constructor(private readonly track: Track) {
    const stops = track.strands.map(({ first, last }) => {
      const at = new Map<number, JunctionName>();
      for (const { main, end, name } of track.meets) for (const metre of [main, end]) if (metre >= first && metre <= last) at.set(metre, name);
      return [...at].sort((a, b) => a[0] - b[0]);
    });
    track.strands.forEach(({ first, last, closed }, slot) => {
      const here = stops[slot]!;
      here.forEach(([metre, name], index) => {
        for (const direction of [1, -1] as const) {
          if (metre === (direction > 0 ? last : first)) continue;
          // Several roads may end at the same place on this one: on to the next other junction.
          let next = here[index + direction];
          if (!next && closed) next = here[direction > 0 ? 0 : here.length - 1];
          if (next?.[1] === name) continue;
          const length = next ? Math.abs(track.between(metre, next[0])) : direction > 0 ? last - metre : metre - first;
          const edge = { way: { metre, direction }, to: next?.[1] ?? null, length };
          this.edges.set(name, [...(this.edges.get(name) ?? []), edge]);
        }
      });
    });
    for (const [name, list] of this.edges) this.places.set(name, list.map(({ way }) => way));
  }

  /** The towns best reached by one way out of a junction, nearest first, metres to each. */
  through(name: JunctionName, way: Way): { town: (typeof TOWNS)[number]; metres: number }[] {
    const reach = (edges: readonly Edge[]): Map<JunctionName, number> => {
      const distance = new Map<JunctionName, number>();
      const open: { at: JunctionName; metres: number }[] = edges.flatMap(({ to, length }) => (to ? [{ at: to, metres: length }] : []));
      while (open.length) {
        open.sort((a, b) => a.metres - b.metres);
        const { at, metres } = open.shift()!;
        if (at === name || distance.has(at)) continue;
        distance.set(at, metres);
        for (const { to, length } of this.edges.get(at) ?? []) if (to) open.push({ at: to, metres: metres + length });
      }
      return distance;
    };
    const all = this.edges.get(name) ?? [];
    const mine = reach(all.filter((edge) => edge.way.metre === way.metre && edge.way.direction === way.direction));
    const others = reach(all.filter((edge) => edge.way.metre !== way.metre || edge.way.direction !== way.direction));
    const nearest = (map: Map<JunctionName, number>, access: readonly JunctionName[]): number => Math.min(...access.map((at) => map.get(at) ?? Infinity));
    return TOWNS.filter(({ access }) => !access.includes(name))
      .map((town) => ({ town, metres: nearest(mine, town.access), other: nearest(others, town.access) }))
      .filter(({ metres, other }) => metres < Infinity && metres <= other)
      .sort((a, b) => a.metres - b.metres);
  }
}

/** The nearest town that way, and the biggest further on. */
function worthNaming(towns: ReturnType<Routes['through']>, count: number): ReturnType<Routes['through']> {
  const [first, ...rest] = towns;
  if (!first) return [];
  const big = [...rest].sort((a, b) => b.town.radius - a.town.radius).slice(0, count - 1);
  return [first, ...big].sort((a, b) => a.metres - b.metres);
}

const kilometres = (metres: number): number => Math.max(1, Math.round(metres / 1000));

// --- where the signs stand

/**
 * The kilometre at a sample, counted as the km posts are (planSigns): each road from its
 * first strand on, a road in two parts counting on; null on a dirt road (no posts).
 */
export function kilometre(track: Track, index: number): number | null {
  const counted = new Map<string, number>();
  for (const { first, last, code } of track.strands) {
    const before = counted.get(code) ?? 0;
    if (index >= first && index <= last) return code === 'terra' ? null : (before + index - first) / 1000;
    if (code !== 'terra') counted.set(code, before + last - first);
  }
  return null;
}

export function planSigns(track: Track, taken: Taken, services: readonly Service[]): Sign[] {
  const signs: Sign[] = [];
  const { layout } = track;
  const routes = new Routes(track);
  const paved = (metre: number): boolean => layout.kind(metre) !== 'dirt';
  const clear = (metre: number, direction: 1 | -1, out: number, half: number): boolean => {
    const { first, last, closed } = track.strand(metre);
    if (!closed && (metre < first + 8 || metre > last - 8)) return false;
    if (track.mouth(metre, direction) || !track.painted(metre)) return false;
    const lateral = direction * (layout.edge(metre, direction) + out);
    if (taken(metre, lateral)) return false;
    const at = track.offset(metre, lateral);
    if (!track.clearOf(at.x, at.z, out - 0.4)) return false;
    return !signs.some((sign) => {
      if (sign.direction !== direction || track.strand(sign.metre) !== track.strand(metre)) return false;
      const gap = Math.abs(track.between(sign.metre, metre));
      return gap < (half + HALF[sign.face.kind] > 3 ? 28 : 14);
    });
  };
  /** Puts a sign at a spot, or as near before it (for who drives past) as there is room. */
  const put = (metre: number, direction: 1 | -1, face: Face, slack = 60): void => {
    const half = HALF[face.kind];
    const out = VERGE + half + 0.8;
    for (let back = 0; back <= slack; back += 4) {
      for (const shift of back ? [-back, back] : [0]) {
        const at = track.along(metre, direction * shift, 0);
        if (!clear(at, direction, out, half)) continue;
        signs.push({ metre: at, direction, out, face });
        return;
      }
    }
  };

  // Who runs out of road stops, or gives way at a roundabout.
  for (const { main, end, out, side, kind } of track.meets) {
    const metre = end + out * Math.ceil(kind === 'roundabout' ? ROUND.edge + 5 : layout.edge(main, side) + 9);
    signs.push({ metre, direction: -out as 1 | -1, out: 2.2 + track.flare(metre), face: { kind: kind === 'roundabout' ? 'yield' : 'stop' } });
    if (kind !== 'roundabout') continue;
    for (const way of [1, -1] as const) {
      const at = main + way * (ROUND.edge + 5);
      signs.push({ metre: at, direction: -way as 1 | -1, out: 2.2 + track.flare(at), face: { kind: 'yield' } });
    }
  }

  const arrowTo = (from: Way, way: Way): Arrow => {
    const before = track.heading(from.metre) + (from.direction > 0 ? 0 : Math.PI);
    const after = track.heading(way.metre) + (way.direction > 0 ? 0 : Math.PI);
    const turn = Math.atan2(Math.sin(after - before), Math.cos(after - before));
    return Math.abs(turn) < 0.6 ? 'ahead' : turn > 0 ? 'left' : 'right';
  };
  for (const [name, ways] of routes.places) {
    const near = TOWNS.find(({ access }) => access.includes(name));
    for (const way of ways) {
      if (!paved(way.metre + way.direction * 60)) continue;
      // Coming in this way is going against the way out.
      const inward = -way.direction as 1 | -1;
      const { code } = track.strand(way.metre);
      const lines: BoardLine[] = [];
      let sides = 0;
      for (const other of ways) {
        if (other === way) continue;
        const straight = arrowTo({ metre: way.metre, direction: inward }, other);
        // Nobody turns left over a highway's median.
        const divided = [way, other].some(({ metre }) => layout.median(metre) > 2 && track.meets.some(({ main }) => main === metre));
        const arrow = straight === 'left' && divided ? 'back' : straight;
        if (straight !== 'ahead') sides |= straight === 'left' ? 1 : 2;
        if (!paved(other.metre + other.direction * 60)) continue;
        const towns = worthNaming(routes.through(name, other), ways.length > 3 ? 1 : 2);
        for (const { town, metres } of towns) lines.push({ text: town.name, arrow, km: kilometres(metres) });
        if (!towns.length) lines.push({ text: track.strand(other.metre).code, arrow });
      }
      const order: Record<Arrow, number> = { ahead: 0, left: 1, back: 2, right: 3 };
      lines.sort((a, b) => order[a.arrow ?? 'ahead'] - order[b.arrow ?? 'ahead'] || (a.km ?? 0) - (b.km ?? 0));
      const highway = layout.kind(way.metre + way.direction * 60) !== 'vicinal';
      if (lines.length) put(way.metre + way.direction * (highway ? 190 : 110), inward, { kind: 'board', color: 'green', title: near && `Acesso a ${near.name}`, lines: lines.slice(0, 4) }, 90);
      const ends = !ways.some((other) => other !== way && track.strand(other.metre) === track.strand(way.metre));
      const ring = track.meets.some((meet) => meet.name === name && meet.kind === 'roundabout');
      put(way.metre + way.direction * (highway ? 130 : 75), inward, { kind: 'junction', arms: ring ? 'ring' : ends ? 'end' : sides === 3 ? 'both' : sides === 1 ? 'left' : 'right' });
      // Past the junction: which road this is, how fast, and how far it is to the next towns.
      put(way.metre + way.direction * 85, way.direction, { kind: 'limit', speed: LIMIT[layout.kind(way.metre + way.direction * 200)] });
      const ahead = worthNaming(routes.through(name, way), 3);
      if (ahead.length) put(way.metre + way.direction * 150, way.direction, { kind: 'board', color: 'green', title: code, lines: ahead.map(({ town, metres }) => ({ text: town.name, km: kilometres(metres) })) }, 90);
    }
  }
  for (const { start, direction } of track.ramps) put(track.along(start, -direction * 45, 0), direction, { kind: 'board', color: 'green', lines: [{ text: 'Retorno', arrow: 'right' }] }, 60);
  for (const { metre, side, name } of services) {
    const line = (km?: number): Face => ({ kind: 'board', color: 'blue', lines: [{ text: name, arrow: km ? undefined : 'right', km }] });
    const direction = (side > 0 ? 1 : -1) as 1 | -1;
    put(track.along(metre, -direction * 1000, 60), direction, line(1), 90);
    put(track.along(metre, -direction * 90, 60), direction, line(), 90);
    // The PRB's post is announced both ways (owner, 21/12: hard to tell the post was there).
    if (name === 'Posto PRB') {
      put(track.along(metre, direction * 1000, 60), -direction as 1 | -1, line(1), 90);
      put(track.along(metre, direction * 120, 60), -direction as 1 | -1, { kind: 'board', color: 'blue', lines: [{ text: name, arrow: 'left' }] }, 90);
    }
  }

  // Bends that come after a straighter stretch.
  const turned = (from: number, to: number): number => {
    const turn = track.heading(to) - track.heading(from);
    return Math.atan2(Math.sin(turn), Math.cos(turn));
  };
  const counted = new Map<string, number>();
  for (const { first, last, code } of track.strands) {
    for (const direction of [1, -1] as const) {
      let quiet = 0;
      for (let step = 20; step < last - first - 100; step += 10) {
        const metre = direction > 0 ? first + step : last - step;
        const turn = turned(metre, metre + direction * 80);
        if (Math.abs(turn) > 0.4) {
          // To the left the heading grows, whichever way it is driven.
          if (quiet >= 100 && paved(metre)) put(metre - direction * 70, direction, { kind: 'bend', to: turn > 0 ? 'left' : 'right' }, 40);
          quiet = 0;
        } else if (Math.abs(turn) < 0.25) quiet += 10;
      }
      for (let step = 1500; step < last - first; step += 1800) {
        const metre = direction > 0 ? first + step : last - step;
        put(metre, direction, { kind: 'limit', speed: LIMIT[layout.kind(metre)] });
      }
    }
    // A road in two parts counts on.
    if (code === 'terra') continue;
    const before = counted.get(code) ?? 0;
    for (let km = Math.floor(before / 1000) + 1; km * 1000 < before + last - first; km += 1) {
      for (const direction of [1, -1] as const) put(first + km * 1000 - before, direction, { kind: 'km', km }, 24);
    }
    counted.set(code, before + last - first);
  }
  return signs;
}

// --- what they look like

const GREEN = '#1d6b3a';
const BLUE = '#1f4d94';
const YELLOW = '#e8c02a';
const RED = '#c2261d';
const PIXELS = 40;

const materials = new Map<string, { material: THREE.Material; width: number; height: number }>();

/** The painted plate of a face, m wide and tall. Each is drawn once. */
function plate(face: Face): { material: THREE.Material; width: number; height: number } {
  const key = JSON.stringify(face);
  let made = materials.get(key);
  if (made) return made;
  const width = HALF[face.kind] * 2;
  const rows = face.kind === 'board' ? face.lines.length + (face.title ? 0.8 : 0) : 0;
  const height = face.kind === 'board' ? rows * 0.95 + 0.35 : face.kind === 'km' ? 1.5 : width;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * PIXELS);
  canvas.height = Math.round(height * PIXELS);
  const g = canvas.getContext('2d')!;
  g.scale(PIXELS, PIXELS);
  draw(g, face, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = ps1Material('#ffffff', 0.004);
  material.map = texture;
  // The film they are covered with throws some light back at night.
  material.emissive.set('#ffffff');
  material.emissiveMap = texture;
  material.emissiveIntensity = 0.3;
  material.alphaTest = 0.5;
  made = { material, width, height };
  materials.set(key, made);
  return made;
}

function polygon(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], color: string): void {
  g.fillStyle = color;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

function arrowhead(g: CanvasRenderingContext2D, x: number, y: number, arrow: Arrow, size: number): void {
  g.save();
  g.translate(x, y);
  if (arrow === 'back') {
    g.strokeStyle = '#ffffff';
    g.lineWidth = size * 0.5;
    g.beginPath();
    g.moveTo(size * 0.6, size);
    g.lineTo(size * 0.6, -size * 0.2);
    g.arc(size * 0.05, -size * 0.2, size * 0.55, 0, Math.PI, true);
    g.stroke();
    polygon(g, [[-size * 1.1, size * 0.1], [size * 0.1, size * 0.1], [-size * 0.5, size]], '#ffffff');
    g.restore();
    return;
  }
  g.rotate(arrow === 'left' ? -Math.PI / 2 : arrow === 'right' ? Math.PI / 2 : 0);
  polygon(g, [[0, -size], [size * 0.9, 0], [size * 0.3, 0], [size * 0.3, size], [-size * 0.3, size], [-size * 0.3, 0], [-size * 0.9, 0]], '#ffffff');
  g.restore();
}

function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign, room: number): void {
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.font = `bold ${size}px Arial, sans-serif`;
  g.fillText(value, x, y, room);
}

function draw(g: CanvasRenderingContext2D, face: Face, w: number, h: number): void {
  const [cx, cy] = [w / 2, h / 2];
  const diamond = (): void => {
    polygon(g, [[cx, 0], [w, cy], [cx, h], [0, cy]], '#1a1a1a');
    polygon(g, [[cx, 0.09], [w - 0.09, cy], [cx, h - 0.09], [0.09, cy]], YELLOW);
    g.strokeStyle = '#1a1a1a';
    g.lineWidth = 0.17;
    g.lineJoin = 'round';
  };
  switch (face.kind) {
    case 'board': {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = face.color === 'green' ? GREEN : BLUE;
      g.fillRect(0.08, 0.08, w - 0.16, h - 0.16);
      let y = 0.18;
      if (face.title) {
        text(g, face.title, cx, y + 0.38, 0.6, '#f4d34a', 'center', w - 0.5);
        y += 0.76;
      }
      for (const line of face.lines) {
        const middle = y + 0.48;
        const right = line.arrow === 'right';
        const left = line.arrow && !right;
        if (line.arrow) arrowhead(g, right ? w - 0.5 : 0.5, middle, line.arrow, 0.32);
        const kmAt = right ? w - 1 : w - 0.25;
        if (line.km) text(g, String(line.km), kmAt, middle, 0.8, '#ffffff', 'right', 1);
        const from = left ? 1 : 0.25;
        text(g, line.text, from, middle, 0.8, '#ffffff', 'left', kmAt - from - (line.km ? 1.05 : 0));
        y += 0.95;
      }
      break;
    }
    case 'km':
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = GREEN;
      g.fillRect(0.06, 0.06, w - 0.12, h - 0.12);
      text(g, 'km', cx, 0.4, 0.55, '#ffffff', 'center', w);
      text(g, String(face.km), cx, 1, 0.85, '#ffffff', 'center', w - 0.2);
      break;
    case 'limit':
      for (const [radius, color] of [[cx, RED], [cx * 0.74, '#ffffff']] as const) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(cx, cy, radius, 0, Math.PI * 2);
        g.fill();
      }
      text(g, String(face.speed), cx, cy + 0.04, face.speed > 99 ? 0.62 : 0.78, '#1a1a1a', 'center', w * 0.68);
      break;
    case 'bend': {
      diamond();
      const way = face.to === 'left' ? -1 : 1;
      g.beginPath();
      g.moveTo(cx - way * 0.18, cy + 0.36);
      g.quadraticCurveTo(cx - way * 0.18, cy - 0.08, cx + way * 0.14, cy - 0.14);
      g.stroke();
      polygon(g, [[cx + way * 0.1, cy - 0.38], [cx + way * 0.42, cy - 0.16], [cx + way * 0.14, cy + 0.12]], '#1a1a1a');
      break;
    }
    case 'junction': {
      diamond();
      g.beginPath();
      if (face.arms === 'ring') g.arc(cx, cy, 0.26, 0.3, Math.PI * 1.9);
      else {
        g.moveTo(cx, cy + 0.38);
        g.lineTo(cx, face.arms === 'end' ? cy - 0.2 : cy - 0.38);
        const y = face.arms === 'end' ? cy - 0.2 : cy;
        g.moveTo(face.arms === 'right' ? cx : cx - 0.32, y);
        g.lineTo(face.arms === 'left' ? cx : cx + 0.32, y);
      }
      g.stroke();
      break;
    }
    case 'yield':
      polygon(g, [[0, 0.1], [w, 0.1], [cx, h]], RED);
      polygon(g, [[0.3, 0.27], [w - 0.3, 0.27], [cx, h - 0.35]], '#ffffff');
      break;
    case 'stop': {
      const octagon = (radius: number, color: string): void =>
        polygon(
          g,
          Array.from({ length: 8 }, (_, i) => {
            const angle = ((i + 0.5) * Math.PI) / 4;
            return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius] as const;
          }),
          color,
        );
      octagon(cx, '#ffffff');
      octagon(cx * 0.9, RED);
      text(g, 'PARE', cx, cy + 0.03, 0.52, '#ffffff', 'center', w * 0.8);
      break;
    }
  }
}

const PLATE = new THREE.PlaneGeometry(1, 1);
const POST = new THREE.BoxGeometry(0.13, 1, 0.13);
PLATE.userData.shared = true;
POST.userData.shared = true;
let steel: THREE.Material | undefined;

/** The signs of a piece of road: a plate on one post, or on two if it is wide. They snap when hit. */
export function buildSigns(track: Track, plan: readonly Sign[], colliders: Collider[], { from, to }: Range): THREE.Group {
  const group = new THREE.Group();
  steel ??= ps1Material('#8a8d90');
  const up = new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4();
  for (const { metre, direction, out, face } of plan) {
    if (metre < from || metre >= to) continue;
    const { material, width, height } = plate(face);
    const at = track.offset(metre, direction * (track.layout.edge(metre, direction) + out));
    // Facing the traffic that drives on that side.
    const heading = track.heading(metre) + (direction > 0 ? Math.PI : 0);
    const upright = new THREE.Quaternion().setFromAxisAngle(up, heading);
    const middle = 1.3 + (height * Math.cos(LEAN)) / 2;
    const board = new THREE.InstancedMesh(PLATE, material, 1);
    const leaning = new THREE.Quaternion().setFromEuler(new THREE.Euler(-LEAN, heading, 0, 'YXZ'));
    board.setMatrixAt(0, matrix.compose(new THREE.Vector3(at.x, middle, at.z), leaning, new THREE.Vector3(width, height, 1)));
    const feet = width > 3 ? [-width * 0.32, width * 0.32] : [0];
    const posts = new THREE.InstancedMesh(POST, steel, feet.length);
    const together: Collider[] = [];
    feet.forEach((foot, slot) => {
      const x = at.x + Math.cos(heading) * foot;
      const z = at.z - Math.sin(heading) * foot;
      posts.setMatrixAt(slot, matrix.compose(new THREE.Vector3(x, middle / 2, z), upright, new THREE.Vector3(1, middle, 1)));
      const collider: Collider = { x, z, radius: 0.15, mass: 30, mesh: posts, instance: slot, alive: true, group: together };
      // The plate falls with either post, and so does the other post.
      collider.alsoHide = [{ mesh: board, instance: 0 }, ...feet.flatMap((_, other) => (other === slot ? [] : [{ mesh: posts, instance: other }]))];
      together.push(collider);
      colliders.push(collider);
    });
    group.add(posts, board);
  }
  return group;
}
