import * as THREE from 'three';
import { Layout, type RoadKind, type Section } from './layout';
import { JUNCTIONS, toWorld, type JunctionKind, type JunctionName, type Point, type Road } from './region';
import { planRamps, RAMP_HALF, RampIndex, type Ramp } from './ramps';
import { Land, Relief } from './relief';

/** What is under a wheel: it sets grip and rolling resistance. */
export type Surface = 'asphalt' | 'dirt' | 'grass';

export const SURFACE_GRIP: Record<Surface, number> = { asphalt: 1, dirt: 0.72, grass: 0.58 };
export const SURFACE_DRAG: Record<Surface, number> = { asphalt: 1, dirt: 3, grass: 5 };

export interface Located {
  /** Nearest sample of a road's centre line. */
  index: number;
  /** Metres from the centre line, + to the right of the road's direction. */
  lateral: number;
  surface: Surface;
}

/** One road from end to end: the samples `first` to `last` are its own. */
export interface Strand {
  code: string;
  first: number;
  last: number;
  /** A ring: after `last` comes `first` again. */
  closed: boolean;
}

/** Where a road runs into another one. */
export interface Meet {
  name: JunctionName;
  kind: JunctionKind;
  /** The sample of the road that goes on. */
  main: number;
  /** The end sample of the one that stops there, and the way out of the junction along it. */
  end: number;
  out: 1 | -1;
  /** Which side of the main road it leaves on (+1 is the right of its samples). */
  side: 1 | -1;
}

/** A roundabout: the radius of its island, of the middle of its lane and of its outer edge, m. */
export const ROUND = { island: 8, lane: 12.8, edge: 17 } as const;

/**
 * Empty samples on each side of a road in the common numbering. Two roads are never less
 * than twice this apart, so "within 300 samples" always means "on the same road". They hold
 * the road going straight on (or, on a ring, coming round), so looking ahead past an end works.
 */
const PAD = 200;
/** Grid cell for finding the road near a spot, m, and how far apart the samples in it are. */
const CELL = 64;
const COARSE = 4;

/** How far a road winds to each side between its map points, and over what length. */
const WIND: Record<RoadKind, { reach: number; wave: number }> = {
  dual: { reach: 0, wave: 1 },
  single: { reach: 20, wave: 390 },
  climb: { reach: 18, wave: 400 },
  vicinal: { reach: 15, wave: 270 },
  dirt: { reach: 13, wave: 220 },
};

const isPoint = (stop: Road['through'][number]): stop is Point => Array.isArray(stop);
const isKind = (stop: Road['through'][number]): stop is { kind: RoadKind } => typeof stop === 'object' && !Array.isArray(stop);

/**
 * Every road's centre line sampled each metre, all in one numbering, for the questions
 * physics and the traffic ask every step: where on which road am I, how far from the
 * centre, on what surface. A search near the last answer keeps it cheap.
 */
/** The drainage ditch beside a highway: from past the verge's worn earth, m. */
export const DITCH = { from: 1.4, width: 2, depth: 0.6 } as const;

export class Track {
  /** The last sample. */
  readonly count: number;
  readonly strands: readonly Strand[];
  readonly meets: readonly Meet[];
  /** The middle of each roundabout, and the sample there of the road that goes on. */
  readonly rounds: { x: number; z: number; main: number }[] = [];
  /** The bridges to come back by on the divided highways. */
  readonly ramps: readonly Ramp[];
  readonly onRamp: RampIndex;
  /** Lanes, median and shoulders along the roads. */
  readonly layout: Layout;
  /** Climbs, descents and banked bends along the roads. */
  readonly relief: Relief;
  /** The land the roads lie on, once raised. */
  land!: Land;
  /** x, z, tangent x, tangent z per sample. */
  private readonly data: Float32Array;
  private readonly strandOf: Uint8Array;
  private readonly grid = new Map<number, number[]>();
  /** Bit 1: a road opens on the right here; 2: on the left; 4: the median is paved across. */
  private readonly mouths: Uint8Array;
  /** At the end of a road that runs into another: how far it is widened, and what is not drawn. */
  private readonly flares: Float32Array;
  /** Bit 1: inside the other road, no surface; 2: no paint. */
  private readonly cuts: Uint8Array;

  /** Paved ground off the roads (a station, the police post): a spot, a heading and half sizes. */
  readonly yards: { x: number; z: number; heading: number; halfWidth: number; halfLength: number }[] = [];

  constructor(roads: readonly Road[]) {
    const lines = trace(roads);
    const strands: Strand[] = [];
    const sections: Section[] = [];
    let cursor = 0;
    for (const { road, xz, kinds } of lines) {
      const first = cursor + PAD;
      const last = first + xz.length / 2 - 1;
      strands.push({ code: road.code, first, last, closed: road.ring === true });
      kinds.forEach(({ kind, at }, slot) => sections.push({ kind, start: slot === 0 ? cursor : first + at, fresh: slot === 0 }));
      cursor = last + PAD;
    }
    this.count = cursor;
    this.strands = strands;
    this.layout = new Layout(cursor, sections);
    this.data = new Float32Array((cursor + 1) * 4);
    this.strandOf = new Uint8Array(cursor + 1);
    lines.forEach(({ xz }, slot) => this.fill(xz, strands[slot]!, slot));

    for (const { first, last } of strands) {
      for (let index = first; index <= last; index += COARSE) {
        const key = this.cell(this.x(index), this.z(index));
        const list = this.grid.get(key);
        if (list) list.push(index);
        else this.grid.set(key, [index]);
      }
    }

    this.mouths = new Uint8Array(cursor + 1);
    this.flares = new Float32Array(cursor + 1);
    this.cuts = new Uint8Array(cursor + 1);
    this.meets = this.join(lines);
    this.relief = new Relief(this.layout, (index) => this.heading(index), strands, this.meets);
    this.ramps = planRamps(this);
    this.onRamp = new RampIndex(this.ramps);
    // The edge of the road is open where they leave it and come back to it.
    for (const { start, direction } of this.ramps) for (let step = 5; step < 52; step += 1) this.mouths[this.along(start, direction * step, 0)]! |= 3;
  }

  /** Lays the land around the roads; `pads` are level spots beside them, for what is built there. */
  raise(pads: readonly { index: number; radius: number }[]): Land {
    const spots: { x: number; z: number; height: number; edge: number }[] = [];
    const spot = (index: number, edge: number): void => {
      spots.push({ x: this.x(index), z: this.z(index), height: this.relief.height(index), edge });
    };
    for (const { first, last } of this.strands) for (let index = first; index <= last; index += 8) spot(index, Math.max(this.layout.edge(index, 1), this.layout.edge(index, -1)));
    for (const { main } of this.rounds) spot(main, ROUND.edge);
    for (const { index, radius } of pads) spot(index, radius);
    for (const { apex, points } of this.ramps)
      for (let slot = 0; slot < points.length; slot += 8) spots.push({ x: points[slot]!.x, z: points[slot]!.z, height: this.relief.height(apex), edge: 9 });
    return (this.land = new Land(spots));
  }

  private fill(xz: Float64Array, strand: Strand, slot: number): void {
    const n = xz.length / 2;
    const { first, last, closed } = strand;
    const at = (i: number): [number, number] => {
      // A ring's last point is its first again.
      const j = closed ? ((i % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, i));
      return [xz[j * 2]!, xz[j * 2 + 1]!];
    };
    for (let index = first - PAD; index <= last + PAD; index += 1) {
      const i = index - first;
      const [ax, az] = at(i - 1);
      const [bx, bz] = at(i + 1);
      let [x, z] = at(i);
      let tx = bx - ax;
      let tz = bz - az;
      if (!closed && (i < 0 || i > n - 1)) {
        // Straight on past the end.
        const [ex, ez] = at(i < 0 ? 0 : n - 2);
        const [fx, fz] = at(i < 0 ? 1 : n - 1);
        tx = fx - ex;
        tz = fz - ez;
        const over = i < 0 ? i : i - (n - 1);
        const size = Math.hypot(tx, tz);
        x += (tx / size) * over;
        z += (tz / size) * over;
      }
      const size = Math.hypot(tx, tz) || 1;
      this.data.set([x, z, tx / size, tz / size], index * 4);
      this.strandOf[index] = slot;
    }
  }

  /** Finds where each road's ends run into others, and marks the openings. */
  private join(lines: readonly Line[]): Meet[] {
    const meets: Meet[] = [];
    lines.forEach(({ road }, slot) => {
      if (road.ring) return;
      const strand = this.strands[slot]!;
      for (const [stop, end, out] of [
        [road.through[0], strand.first, 1],
        [road.through[road.through.length - 1], strand.last, -1],
      ] as const) {
        if (typeof stop !== 'string') continue;
        let main = -1;
        let best = Infinity;
        const x = this.x(end);
        const z = this.z(end);
        this.strands.forEach((other, index) => {
          if (index === slot || !lines[index]!.road.through.slice(1, -1).includes(stop)) return;
          for (let at = other.first; at <= other.last; at += 1) {
            const distance = Math.hypot(this.x(at) - x, this.z(at) - z);
            if (distance < best) {
              best = distance;
              main = at;
            }
          }
        });
        if (main < 0) throw new Error(`${road.code} ends at ${stop}, which is on no other road`);
        const away = end + out * 30;
        const side = -(this.x(away) - this.x(main)) * this.tz(main) + (this.z(away) - this.z(main)) * this.tx(main) >= 0 ? 1 : -1;
        meets.push({ name: stop, kind: JUNCTIONS[stop].kind, main, end, out, side });

        const { layout } = this;
        if (JUNCTIONS[stop].kind === 'roundabout') {
          this.rounds.push({ x: this.x(main), z: this.z(main), main });
          const arm = (centre: number, way: number): void => {
            for (let step = 0; step < 30; step += 1) {
              const index = centre + way * step;
              if (step < ROUND.edge + 3) this.cuts[index]! |= 2;
              if (step < ROUND.edge + 8) this.mouths[index]! |= 3;
              const near = step < ROUND.edge - 3 ? 0 : 1 - (step - ROUND.edge + 3) / 13;
              if (near > 0) this.flares[index] = 5 * near * near;
            }
          };
          arm(main, 1);
          arm(main, -1);
          arm(end, out);
          for (let step = 0; step < ROUND.edge - 2; step += 1) this.cuts[end + out * step]! |= 1;
          continue;
        }
        const half = layout.edge(end, 1) + layout.edge(end, -1);
        for (let step = -40; step <= 40; step += 1) {
          if (Math.abs(step) < half / 2 + 7) this.mouths[main + step]! |= side > 0 ? 1 : 2;
          // A highway's median stays shut: one turns right, and comes back by the next bridge.
          if (layout.median(main) < 2 && Math.abs(step) < half / 2 + 9) this.mouths[main + step]! |= 4;
        }
        const edge = layout.edge(main, side);
        for (let step = 0; step < edge + 14; step += 1) {
          const index = end + out * step;
          if (step < edge - 0.5) this.cuts[index]! |= 1;
          if (step < edge + 2.5) this.cuts[index]! |= 2;
          const near = Math.max(0, 1 - Math.max(0, step - edge) / 12);
          this.flares[index] = 7 * near * near;
        }
      }
    });
    return meets;
  }

  private cell(x: number, z: number): number {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  x(index: number): number {
    return this.data[this.clamp(index) * 4] ?? 0;
  }
  z(index: number): number {
    return this.data[this.clamp(index) * 4 + 1] ?? 0;
  }
  tx(index: number): number {
    return this.data[this.clamp(index) * 4 + 2] ?? 0;
  }
  tz(index: number): number {
    return this.data[this.clamp(index) * 4 + 3] ?? 1;
  }

  clamp(index: number): number {
    return Math.max(0, Math.min(this.count, Math.round(index)));
  }

  strand(index: number): Strand {
    return this.strands[this.strandOf[this.clamp(index)] ?? 0]!;
  }

  /** Samples from one to another along the same road, the short way round on a ring. */
  between(from: number, to: number): number {
    const { first, last, closed } = this.strand(from);
    const gap = to - from;
    if (!closed || to < first - PAD || to > last + PAD) return gap;
    const round = last - first;
    return gap > round / 2 ? gap - round : gap < -round / 2 ? gap + round : gap;
  }

  /** A sample `reach` further along, kept on its road (`margin` from an open end). */
  along(index: number, reach: number, margin: number): number {
    const { first, last, closed } = this.strand(index);
    const at = index + reach;
    if (closed) return at > last ? at - (last - first) : at < first ? at + (last - first) : at;
    return Math.max(first + margin, Math.min(last - margin, at));
  }

  /** Every `step` metres of every road within `reach` of a spot. */
  samplesNear(x: number, z: number, reach: number, step: number): number[] {
    const out: number[] = [];
    for (const { first, last } of this.strands)
      for (let index = first; index <= last; index += step) if (Math.hypot(this.x(index) - x, this.z(index) - z) < reach) out.push(index);
    return out;
  }

  /** A road opens on that side here: no edge line, rail or fence. */
  mouth(index: number, side: number): boolean {
    return ((this.mouths[this.clamp(index)] ?? 0) & (side > 0 ? 1 : 2)) !== 0;
  }
  /** Level across the whole road here, median and all. */
  crossing(index: number): boolean {
    return ((this.mouths[this.clamp(index)] ?? 0) & 4) !== 0;
  }
  flare(index: number): number {
    return this.flares[this.clamp(index)] ?? 0;
  }

  /** Where the drainage ditches run (road.ts planDitches): bit 1 on the right, bit 2 on the left. */
  ditches: Uint8Array | null = null;
  ditch(index: number, side: number): boolean {
    return ((this.ditches?.[this.clamp(index)] ?? 0) & (side > 0 ? 1 : 2)) !== 0;
  }
  /** Metres from the centre line to where the grass starts on a side: the lanes, the flare, the shoulder. */
  verge(index: number, side: number): number {
    return this.layout.edge(index, side) + this.flare(index) + this.layout.shoulder(index);
  }
  /**
   * How the ground rises across a ditch at a spot (height per metre of lateral, + toward the
   * right), 0 off one. A V 2 m wide and 0.6 m deep, past the strip of worn earth.
   */
  ditchSlope(index: number, lateral: number): number {
    const side = lateral >= 0 ? 1 : -1;
    if (!this.ditch(index, side)) return 0;
    const into = Math.abs(lateral) - this.verge(index, side) - DITCH.from;
    if (into < 0 || into > DITCH.width) return 0;
    const steep = DITCH.depth / (DITCH.width / 2);
    // Falling on the near half, rising on the far one; on the left, right is inward.
    return (into < DITCH.width / 2 ? -steep : steep) * side;
  }
  drawn(index: number): boolean {
    return ((this.cuts[this.clamp(index)] ?? 0) & 1) === 0;
  }
  painted(index: number): boolean {
    return ((this.cuts[this.clamp(index)] ?? 0) & 2) === 0;
  }

  /** The point `lateral` metres to the right of the centre line at a sample. */
  offset(index: number, lateral: number): { x: number; z: number } {
    // Right of the direction of travel: (-tz, tx).
    return { x: this.x(index) - this.tz(index) * lateral, z: this.z(index) + this.tx(index) * lateral };
  }

  /** Heading (as the vehicles use it: forward = (sin h, cos h)) along the road at a sample. */
  heading(index: number): number {
    return Math.atan2(this.tx(index), this.tz(index));
  }

  private surfaceAt(index: number, lateral: number, side: number): Surface {
    const { layout } = this;
    const median = layout.median(index);
    if (median > 1 && side < median - 0.3 && !this.crossing(index)) return 'grass';
    const edge = layout.edge(index, lateral) + this.flare(index);
    if (side < edge + 0.3) return layout.kind(index) === 'dirt' ? 'dirt' : 'asphalt';
    return side < edge + layout.shoulder(index) ? 'dirt' : 'grass';
  }

  private lateralAt(index: number, x: number, z: number): number {
    return -(x - this.x(index)) * this.tz(index) + (z - this.z(index)) * this.tx(index);
  }

  private closest(x: number, z: number, from: number, to: number): number {
    let best = from;
    let bestDistance = Infinity;
    for (let index = from; index <= to; index += 1) {
      const dx = x - this.data[index * 4]!;
      const dz = z - this.data[index * 4 + 1]!;
      const distance = dx * dx + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    return best;
  }

  /** The road whose edge is nearest to a spot (negative `beyond`: on it), or null if none is near. */
  nearest(x: number, z: number): { index: number; beyond: number } | null {
    let best = -1;
    let beyond = Infinity;
    for (let cx = -1; cx <= 1; cx += 1) {
      for (let cz = -1; cz <= 1; cz += 1) {
        for (const index of this.grid.get(this.cell(x + cx * CELL, z + cz * CELL)) ?? []) {
          // The end of a road inside another one is the other one's.
          if (!this.drawn(index)) continue;
          const lateral = this.lateralAt(index, x, z);
          const distance = Math.hypot(x - this.x(index), z - this.z(index));
          // The widening at its end counts for what is beside it, not for what lies past the end.
          const flare = distance - Math.abs(lateral) < 1 ? this.flare(index) : 0;
          const out = distance - this.layout.edge(index, lateral) - flare;
          if (out < beyond) {
            beyond = out;
            best = index;
          }
        }
      }
    }
    for (const round of this.rounds) {
      const out = Math.hypot(x - round.x, z - round.z) - ROUND.edge;
      if (out < beyond && out < CELL) return { index: this.closest(x, z, round.main - 20, round.main + 20), beyond: out };
    }
    if (best < 0) return null;
    const { first, last } = this.strand(best);
    const index = this.closest(x, z, Math.max(first, best - COARSE), Math.min(last, best + COARSE));
    return { index: this.drawn(index) ? index : best, beyond };
  }

  /** Whether a spot is at least `margin` metres off every road. */
  clearOf(x: number, z: number, margin: number): boolean {
    const near = this.nearest(x, z);
    if (near && near.beyond <= margin) return false;
    const ramp = this.onRamp.near(x, z, 16);
    return !ramp || ramp.distance - RAMP_HALF > margin;
  }

  /** The place on one road nearest to a spot, near `hint`: for what is on another road. */
  project(x: number, z: number, hint: number): { index: number; lateral: number } {
    const { first, last, closed } = this.strand(hint);
    const from = closed ? hint - 90 : Math.max(first, hint - 90);
    const to = closed ? hint + 90 : Math.min(last, hint + 90);
    const index = this.closest(x, z, Math.max(0, from), Math.min(this.count, to));
    return { index, lateral: this.lateralAt(index, x, z) };
  }

  locate(x: number, z: number, hint = -1): Located {
    let best = -1;
    if (hint >= 0 && hint <= this.count) {
      const strand = this.strand(hint);
      const from = strand.closed ? hint - 60 : Math.max(strand.first, hint - 60);
      const to = strand.closed ? hint + 60 : Math.min(strand.last, hint + 60);
      best = this.closest(x, z, from, to);
      // At the edge of the window it is lost, unless the road ends there.
      if (best === from && from !== strand.first) best = -1;
      else if (best === to && to !== strand.last) best = -1;
      else if (strand.closed) {
        const round = strand.last - strand.first;
        if (best > strand.last) best -= round;
        else if (best < strand.first) best += round;
      }
    }
    if (best >= 0) {
      // Off this road: it may be on another one by now (a junction).
      const lateral = this.lateralAt(best, x, z);
      const beyond = Math.max(Math.abs(lateral), Math.hypot(x - this.x(best), z - this.z(best))) - this.layout.edge(best, lateral);
      const over = !this.drawn(best);
      if (over || beyond > 1.5) {
        const other = this.nearest(x, z);
        if (other && (over || other.beyond < beyond - 1.5) && this.strandOf[other.index] !== this.strandOf[best]) best = other.index;
      }
    } else best = this.nearest(x, z)?.index ?? this.far(x, z);
    const lateral = this.lateralAt(best, x, z);
    let surface = this.surfaceAt(best, lateral, Math.abs(lateral));
    for (const round of this.rounds) {
      const from = Math.hypot(x - round.x, z - round.z);
      if (from < ROUND.edge + 0.3) surface = from < ROUND.island ? 'grass' : 'asphalt';
      else if (from < ROUND.edge + 2 && surface === 'grass') surface = 'dirt';
    }
    if (surface !== 'asphalt' && this.inYard(x, z)) surface = 'asphalt';
    return { index: best, lateral, surface };
  }

  /**
   * Ground kept clear of whatever grows: the post's lot and its material yard, as they lie on the
   * land (the road may bend beside them). Whoever lays one adds it before the roadside is rebuilt.
   */
  readonly clearings: { x: number; z: number; heading: number; halfWidth: number; halfLength: number }[] = [];

  /** On one of the clearings, or within `margin` metres of it. */
  inClearing(x: number, z: number, margin: number): boolean {
    return this.clearings.some((one) => {
      const [dx, dz] = [x - one.x, z - one.z];
      const [sin, cos] = [Math.sin(one.heading), Math.cos(one.heading)];
      return Math.abs(dx * cos - dz * sin) < one.halfWidth + margin && Math.abs(dx * sin + dz * cos) < one.halfLength + margin;
    });
  }

  private inYard(x: number, z: number): boolean {
    return this.yards.some((yard) => {
      const dx = x - yard.x;
      const dz = z - yard.z;
      if (Math.abs(dx) + Math.abs(dz) > 80) return false;
      const sin = Math.sin(yard.heading);
      const cos = Math.cos(yard.heading);
      return Math.abs(dx * cos - dz * sin) < yard.halfWidth && Math.abs(dx * sin + dz * cos) < yard.halfLength;
    });
  }

  /** In the middle of nowhere: the nearest of all roads, roughly. */
  private far(x: number, z: number): number {
    let best = 0;
    let bestDistance = Infinity;
    for (const { first, last } of this.strands) {
      for (let index = first; index <= last; index += 40) {
        const distance = (x - this.x(index)) ** 2 + (z - this.z(index)) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
    }
    return best;
  }

}

/** A road's centre line, a point per metre, and where its kinds start (metres). */
interface Line {
  road: Road;
  xz: Float64Array;
  kinds: { kind: RoadKind; at: number }[];
}

/** Points every metre along a smooth curve through `points`. */
function everyMetre(points: THREE.Vector3[], closed: boolean): Float64Array {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const fine = curve.getPoints(points.length * 40);
  const lengths = [0];
  for (let i = 1; i < fine.length; i += 1) lengths.push(lengths[i - 1]! + fine[i]!.distanceTo(fine[i - 1]!));
  const total = lengths[lengths.length - 1]!;
  const count = Math.round(total);
  const out = new Float64Array((count + 1) * 2);
  let at = 0;
  for (let metre = 0; metre <= count; metre += 1) {
    const wanted = (metre / count) * total;
    while (at + 2 < fine.length && lengths[at + 1]! < wanted) at += 1;
    const span = lengths[at + 1]! - lengths[at]!;
    const t = span > 0 ? (wanted - lengths[at]!) / span : 0;
    out[metre * 2] = fine[at]!.x + (fine[at + 1]!.x - fine[at]!.x) * t;
    out[metre * 2 + 1] = fine[at]!.z + (fine[at + 1]!.z - fine[at]!.z) * t;
  }
  return out;
}

/** The roads as the map has them, winding a little, their ends meeting the others squarely. */
function trace(roads: readonly Road[]): Line[] {
  const done = new Map<Road, Line>();
  const ends = (road: Road): JunctionName[] =>
    road.ring ? [] : [road.through[0], road.through[road.through.length - 1]].filter((stop): stop is JunctionName => typeof stop === 'string');
  const hostOf = (name: JunctionName): Road | undefined => roads.find((road) => (road.ring ? road.through : road.through.slice(1, -1)).includes(name));
  while (done.size < roads.length) {
    const next = roads.find((road) => !done.has(road) && ends(road).every((name) => done.has(hostOf(name)!)));
    if (!next) throw new Error('Roads end on each other in a circle');
    done.set(next, traceOne(next, (name) => done.get(hostOf(name)!)!));
  }
  return roads.map((road) => done.get(road)!);
}

function traceOne(road: Road, host: (name: JunctionName) => Line): Line {
  // The map points in order; a change of kind belongs to the point before it.
  const stops: { x: number; z: number; name?: JunctionName }[] = [];
  const changes: { kind: RoadKind; stop: number }[] = [{ kind: road.kind, stop: 0 }];
  for (const stop of road.through) {
    if (isKind(stop)) changes.push({ kind: stop.kind, stop: stops.length - 1 });
    else if (isPoint(stop)) stops.push(toWorld(stop));
    else stops.push({ ...toWorld(JUNCTIONS[stop].at), name: stop });
  }
  const closed = road.ring === true;
  const base = everyMetre(stops.map(({ x, z }) => new THREE.Vector3(x, 0, z)), closed);
  const length = base.length / 2 - 1;
  const metreOf = (x: number, z: number): number => {
    let best = 0;
    let bestDistance = Infinity;
    for (let metre = 0; metre <= length; metre += 1) {
      const distance = (base[metre * 2]! - x) ** 2 + (base[metre * 2 + 1]! - z) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = metre;
      }
    }
    return best;
  };
  const marks = stops.map(({ x, z }, slot) => (slot === stops.length - 1 && !closed ? length : metreOf(x, z)));
  const kindAt = (metre: number): RoadKind => changes.filter(({ stop }) => marks[stop]! <= metre).at(-1)?.kind ?? road.kind;
  // Junctions and ends stay where the map has them.
  const fixed = [0, length, ...stops.flatMap(({ name }, slot) => (name ? [marks[slot]!] : []))];

  const points: THREE.Vector3[] = [];
  const first = closed ? undefined : stops[0]!.name;
  const last = closed ? undefined : stops[stops.length - 1]!.name;
  const from = first ? 170 : 0;
  const to = last ? length - 170 : length;
  if (first) points.push(...approach(host(first), stops[0]!, stops[1]!));
  const STEP = 30;
  const pieces = Math.max(2, Math.round((to - from) / STEP));
  for (let piece = 0; piece < pieces + (closed ? 0 : 1); piece += 1) {
    const metre = Math.round(from + ((to - from) * piece) / pieces);
    const { reach, wave } = WIND[kindAt(metre)];
    const ease = Math.min(1, Math.min(...fixed.map((at) => Math.abs(at - metre))) / 260);
    // Two waves that never line up, so no two bends are the same.
    const sway = reach * ease * ease * (0.75 * Math.sin((metre / wave) * 2 * Math.PI) + 0.45 * Math.sin((metre / (wave * 1.7)) * 2 * Math.PI + 1));
    const ahead = Math.min(length, metre + 1);
    const tx = base[ahead * 2]! - base[(ahead - 1) * 2]!;
    const tz = base[ahead * 2 + 1]! - base[(ahead - 1) * 2 + 1]!;
    points.push(new THREE.Vector3(base[metre * 2]! - tz * sway, 0, base[metre * 2 + 1]! + tx * sway));
  }
  if (last) points.push(...approach(host(last), stops[stops.length - 1]!, stops[stops.length - 2]!).reverse());

  const xz = everyMetre(points, closed);
  const scale = (xz.length / 2 - 1) / length;
  return { road, xz, kinds: changes.map(({ kind, stop }, slot) => ({ kind, at: slot === 0 ? 0 : Math.round(marks[stop]! * scale) })) };
}

/** The first points of a road out of another one, square to it for some 60 m. */
function approach(host: Line, at: { x: number; z: number }, next: { x: number; z: number }): THREE.Vector3[] {
  const { xz } = host;
  let best = 1;
  let bestDistance = Infinity;
  for (let metre = 1; metre < xz.length / 2 - 1; metre += 1) {
    const distance = (xz[metre * 2]! - at.x) ** 2 + (xz[metre * 2 + 1]! - at.z) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = metre;
    }
  }
  const tx = xz[(best + 1) * 2]! - xz[(best - 1) * 2]!;
  const tz = xz[(best + 1) * 2 + 1]! - xz[(best - 1) * 2 + 1]!;
  const size = Math.hypot(tx, tz);
  const x = xz[best * 2]!;
  const z = xz[best * 2 + 1]!;
  const side = Math.sign(-(next.x - x) * tz + (next.z - z) * tx) || 1;
  return [0, 30, 60].map((out) => new THREE.Vector3(x - (tz / size) * out * side, 0, z + (tx / size) * out * side));
}
