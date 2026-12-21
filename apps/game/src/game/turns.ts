import * as THREE from 'three';
import type { Ramp } from '../world/ramps';
import { ROUND, type Meet, type Track } from '../world/track';

/** A turn from one road into another at a junction: the way through it, a point per metre. */
export interface Turn {
  meet: Meet;
  /** Off the road that ends there (it gives way to everyone), or off the one that goes on. */
  fromSide: boolean;
  right: boolean;
  /** The sample of the road it leaves where the turn starts. */
  start: number;
  /** The sample of the road it takes where the turn ends, and its direction from there. */
  to: number;
  direction: 1 | -1;
  points: { x: number; z: number }[];
  /** How many of the points are the turn itself; the rest run on along the new lane. */
  length: number;
  /** Under way: from here on it follows the points. */
  go: boolean;
  /** Where it is along the points, and seconds spent waiting or turning. */
  at: number;
  time: number;
  /** Near enough to signal. */
  signal: boolean;
  /** Back the other way, over a bridge. */
  ramp?: Ramp;
  /** Round a roundabout: which way it leaves by. */
  exit?: Arm;
}

/** A way out of a roundabout: from a sample at its middle, along the samples or against them. */
export interface Arm {
  metre: number;
  out: 1 | -1;
}

export function arms({ main, end, out }: Meet): Arm[] {
  return [
    { metre: main, out: 1 },
    { metre: main, out: -1 },
    { metre: end, out },
  ];
}

/** A smooth way from a lane of one road to a lane of another. */
function way(track: Track, start: number, before: 1 | -1, to: number, after: 1 | -1, keepOut: number, inner = false): Pick<Turn, 'points' | 'length'> {
  const { layout } = track;
  const a = track.offset(start, layout.home(start, before, inner) + before * keepOut);
  const b = track.offset(to, layout.home(to, after) + after * keepOut);
  const ax = track.tx(start) * before;
  const az = track.tz(start) * before;
  const bx = track.tx(to) * after;
  const bz = track.tz(to) * after;
  // Handles as long as each leg asks, as in a quarter circle.
  const legA = 0.55 * Math.max(2, (b.x - a.x) * ax + (b.z - a.z) * az);
  const legB = 0.55 * Math.max(2, (b.x - a.x) * bx + (b.z - a.z) * bz);
  const length = Math.max(6, Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 1.1));
  const points: { x: number; z: number }[] = [];
  for (let step = 0; step <= length; step += 1) {
    const t = step / length;
    const u = 1 - t;
    const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push({
      x: p * a.x + q * (a.x + ax * legA) + r * (b.x - bx * legB) + s * b.x,
      z: p * a.z + q * (a.z + az * legA) + r * (b.z - bz * legB) + s * b.z,
    });
  }
  for (let step = 1; step <= 14; step += 1) points.push(track.offset(to + after * step, layout.home(to + after * step, after) + after * keepOut));
  return { points, length };
}

/** The long ones keep to the edge where a narrow road meets another, so that two of them fit. */
export function keepOut(track: Track, index: number, halfLength: number): number {
  return halfLength > 3.2 && track.layout.laneWidth(index) < 3 ? 0.55 : 0;
}

/** Out of the road that ends at `meet`, from its inner lane or the outer one. `start` is given when the vehicle is past the usual one. */
export function turnOut(track: Track, meet: Meet, right: boolean, halfLength: number, inner = false, start?: number): Turn {
  const { main, end, out, side } = meet;
  const from = start ?? end + out * Math.round(track.layout.edge(main, side) + 3.5 + halfLength);
  const direction = (right ? side : -side) as 1 | -1;
  // To the right the lane it comes from is on that side already: the arc starts beyond it.
  const aside = right ? Math.abs(track.layout.home(from, -out, inner)) : 0;
  const to = main + direction * Math.round(9 + halfLength + aside);
  return { meet, fromSide: true, right, start: from, to, direction, ...way(track, from, -out as 1 | -1, to, direction, keepOut(track, end, halfLength), inner), go: false, at: 0, time: 0, signal: false };
}

/** Off the road that goes on, travelling in `direction`, into the one that ends at `meet`. */
export function turnInto(track: Track, meet: Meet, direction: 1 | -1, halfLength: number): Turn {
  const { main, end, out, side } = meet;
  const right = direction === side;
  // Far enough back to leave the junction to whoever is turning out of the side road.
  const aside = right ? Math.abs(track.layout.home(end, out)) : 0;
  const from = main - direction * Math.round(12 + halfLength + aside);
  // To the left it must be in its lane by the stop line, where someone may be waiting.
  const to = end + out * Math.round(track.layout.edge(main, side) + (right ? 5 + halfLength * 1.6 : 3 + halfLength * 0.5));
  return { meet, fromSide: false, right, start: from, to, direction: out, ...way(track, from, direction, to, out, keepOut(track, end, halfLength)), go: false, at: 0, time: 0, signal: false };
}

/** In by one arm of a roundabout and out by another, anticlockwise as seen from above. */
export function turnRound(track: Track, meet: Meet, arm: Arm, exit: Arm, halfLength: number, start?: number): Turn {
  const { layout } = track;
  const from = start ?? arm.metre + arm.out * Math.round(ROUND.edge + 3 + halfLength);
  const to = exit.metre + exit.out * (ROUND.edge + 6);
  const cx = track.x(meet.main);
  const cz = track.z(meet.main);
  const a = track.offset(from, layout.home(from, -arm.out));
  const b = track.offset(to, layout.home(to, exit.out));
  const angleOf = (p: { x: number; z: number }): number => Math.atan2(p.z - cz, p.x - cx);
  const first = angleOf(a);
  const sweep = (((first - angleOf(b)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  // It joins the lane a little past the way in, and leaves it a little before the way out.
  const join = Math.min(0.55, sweep * 0.4);
  const arc = sweep - 2 * join;
  const curve: THREE.Vector3[] = [new THREE.Vector3(a.x, 0, a.z)];
  const steps = Math.max(1, Math.round(arc / 0.35));
  for (let step = 0; step <= steps; step += 1) {
    const angle = first - join - (arc * step) / steps;
    curve.push(new THREE.Vector3(cx + Math.cos(angle) * ROUND.lane, 0, cz + Math.sin(angle) * ROUND.lane));
  }
  curve.push(new THREE.Vector3(b.x, 0, b.z));
  const path = new THREE.CatmullRomCurve3(curve, false, 'centripetal');
  const length = Math.round(path.getLength());
  const points = path.getSpacedPoints(length).map(({ x, z }) => ({ x, z }));
  for (let step = 1; step <= 14; step += 1) points.push(track.offset(to + exit.out * step, layout.home(to + exit.out * step, exit.out)));
  return { meet, fromSide: false, right: true, start: from, to, direction: exit.out, points, length, go: false, at: 0, time: 0, signal: false, exit };
}

/** Off a divided highway by a ramp, and back on it the other way. */
export function turnBack(track: Track, ramp: Ramp): Turn {
  const direction = -ramp.direction as 1 | -1;
  const points: Turn['points'] = ramp.points.map(({ x, z }) => ({ x, z }));
  const length = points.length - 1;
  for (let step = 1; step <= 14; step += 1) {
    const metre = track.along(ramp.end, direction * step, 0);
    points.push(track.offset(metre, track.layout.home(metre, direction)));
  }
  // Not a junction of the map: one of its own, that no other turn is at.
  const meet: Meet = { name: `ramp ${ramp.apex}` as Meet['name'], kind: 'interchange', main: ramp.apex, end: ramp.apex, out: direction, side: ramp.direction };
  return { meet, fromSide: false, right: true, start: ramp.start, to: ramp.end, direction, points, length, go: false, at: 0, time: 0, signal: false, ramp };
}
