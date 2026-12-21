import type { Layout, RoadKind } from './layout';
import type { Meet, Strand } from './track';

/**
 * The third dimension: how steep each road is and how much it leans into its bends, at every
 * metre, and the lie of the land between them. Gravity, tyre loads and the traffic ask here;
 * the land's heights also go to the graphics card, which lifts everything drawn on it
 * (render/ps1.ts).
 */

/** The slope along the road (rise over run, + climbing with the samples), by metres into the section. */
const GRADE: Record<RoadKind, (along: number) => number> = {
  single: (along) => 0.05 * Math.sin((along / 1100) * 2 * Math.PI) + 0.012 * Math.sin((along / 370) * 2 * Math.PI),
  // The extra lane is on the uphill side.
  climb: () => 0.06,
  dual: (along) => 0.028 * Math.sin((along / 700) * 2 * Math.PI),
  vicinal: (along) => 0.045 * Math.sin((along / 450) * 2 * Math.PI),
  dirt: (along) => 0.055 * Math.sin((along / 400) * 2 * Math.PI),
};

/** The most a road leans in a bend (superelevation); a dirt road is hardly shaped at all. */
const MAX_BANK: Record<RoadKind, number> = { single: 0.08, climb: 0.08, dual: 0.07, vicinal: 0.05, dirt: 0.02 };
/** The radius, m, from which a bend gets all of it; wider ones get their share. */
const FULL_BANK_RADIUS = 150;
/** Roads are nearly level this near to where they meet, m. */
const LEVEL = 55;

/** Running mean over `reach` metres to each side: crests, dips and bends come in gradually. */
function smooth(values: Float32Array, reach: number): Float32Array {
  const last = values.length - 1;
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i <= last; i += 1) sums[i + 1] = (sums[i] ?? 0) + (values[i] ?? 0);
  return values.map((_, i) => {
    const from = Math.max(0, i - reach);
    const to = Math.min(last, i + reach);
    return ((sums[to + 1] ?? 0) - (sums[from] ?? 0)) / (to - from + 1);
  });
}

export class Relief {
  private readonly grades: Float32Array;
  private readonly banks: Float32Array;
  /** Height of the road above the region's zero, m. */
  private readonly heights: Float32Array;

  constructor(
    private readonly layout: Layout,
    heading: (index: number) => number,
    strands: readonly Strand[],
    meets: readonly Meet[],
  ) {
    const { count, sections } = layout;
    const wanted = new Float32Array(count + 1);
    const banks = new Float32Array(count + 1);
    let at = 0;
    for (let index = 0; index <= count; index += 1) {
      while (at + 1 < sections.length && sections[at + 1]!.start <= index) at += 1;
      const { kind, start } = sections[at]!;
      wanted[index] = GRADE[kind](index - start);
      const from = Math.max(0, index - 10);
      const to = Math.min(count, index + 10);
      const turn = heading(to) - heading(from);
      // Heading grows to the left; the bank is + when the low side is the right one.
      const curvature = -Math.atan2(Math.sin(turn), Math.cos(turn)) / (to - from);
      banks[index] = MAX_BANK[kind] * Math.max(-1, Math.min(1, curvature * FULL_BANK_RADIUS));
    }
    this.banks = smooth(banks, 15);
    const { heights, grades } = level(smooth(wanted, 40), strands, meets);
    this.heights = heights;
    this.grades = smooth(grades, 12);
  }

  private index(index: number): number {
    return Math.max(0, Math.min(this.layout.count, Math.round(index)));
  }

  height(index: number): number {
    return this.heights[this.index(index)] ?? 0;
  }

  /** Slope along the samples: 0.06 climbs 6 m in 100. Going against them, it is the opposite. */
  grade(index: number): number {
    return this.grades[this.index(index)] ?? 0;
  }

  /** Slope across the road, + falling to the right of the samples: always into the bend. */
  bank(index: number): number {
    return this.banks[this.index(index)] ?? 0;
  }

  /** The bank under a spot: the road and its shoulder lean, the land beside does not. */
  bankAt(index: number, lateral: number): number {
    const beyond = Math.abs(lateral) - this.layout.edge(index, lateral) - this.layout.shoulder(index);
    return this.bank(index) * Math.max(0, Math.min(1, 1 - beyond / 4));
  }
}

/**
 * Heights along all the roads that agree wherever two of them meet. Each stretch between
 * junctions keeps the slopes it was given, plus a constant bit of climb or descent: the
 * least that makes every way round come back to the same height.
 */
function level(wanted: Float32Array, strands: readonly Strand[], meets: readonly Meet[]): { heights: Float32Array; grades: Float32Array } {
  const grades = new Float32Array(wanted.length);
  const heights = new Float32Array(wanted.length);
  const ease = new Float32Array(wanted.length);
  const node = new Map<number, number>();
  let nodes = 0;
  for (const { main, end } of meets) {
    const id = node.get(main) ?? nodes++;
    node.set(main, id);
    node.set(end, id);
  }
  for (const { first, last, closed } of strands) {
    if (!node.has(first)) node.set(first, nodes++);
    if (closed) node.set(last, node.get(first)!);
    else if (!node.has(last)) node.set(last, nodes++);
  }
  const stops = [...node.keys()].sort((a, b) => a - b);
  interface Stretch {
    from: number;
    to: number;
    rise: number;
    length: number;
  }
  const stretches: Stretch[] = [];
  for (const { first, last } of strands) {
    const own = stops.filter((stop) => stop >= first && stop <= last);
    own.slice(1).forEach((to, slot) => {
      const from = own[slot]!;
      let rise = 0;
      let length = 0;
      for (let index = from; index < to; index += 1) {
        const near = Math.min(1, Math.min(index - from, to - index) / LEVEL);
        const share = Math.max(0.03, near * near * (3 - 2 * near));
        ease[index] = share;
        rise += wanted[index]! * share;
        length += share;
      }
      stretches.push({ from, to, rise, length });
    });
  }
  const at = new Float64Array(nodes);
  for (let sweep = 0; sweep < 1500; sweep += 1) {
    const sum = new Float64Array(nodes);
    const weight = new Float64Array(nodes);
    for (const { from, to, rise, length } of stretches) {
      const a = node.get(from)!;
      const b = node.get(to)!;
      sum[b]! += (at[a]! + rise) / length;
      sum[a]! += (at[b]! - rise) / length;
      weight[a]! += 1 / length;
      weight[b]! += 1 / length;
    }
    // Half way there each time, so it settles.
    for (let id = 1; id < nodes; id += 1) at[id] = at[id]! * 0.4 + (sum[id]! / weight[id]!) * 0.6;
  }
  for (const { from, to, rise, length } of stretches) {
    const extra = (at[node.get(to)!]! - at[node.get(from)!]! - rise) / length;
    let height = at[node.get(from)!]!;
    for (let index = from; index <= to; index += 1) {
      heights[index] = height;
      if (index === to) break;
      grades[index] = (wanted[index]! + extra) * ease[index]!;
      height += grades[index]!;
    }
  }
  return { heights, grades };
}

/** One height every so many metres. */
const CELL = 8;
/** The land follows the roads up to here from their edge, then has hills of its own, m. */
const FLAT = 6;
const HILLS_FROM = 21;
const HILL = 11;

/** The lie of the land: heights on a grid, the roads' own along them, hills in between. */
export class Land {
  readonly heights: Float32Array;
  readonly width: number;
  readonly depth: number;
  readonly cell = CELL;
  /** The corner of the first cell. */
  readonly x0: number;
  readonly z0: number;

  /** `roads`: spots along the roads every few metres, with their height and half width. */
  constructor(roads: readonly { x: number; z: number; height: number; edge: number }[]) {
    const REACH = 220;
    const xs = roads.map(({ x }) => x);
    const zs = roads.map(({ z }) => z);
    const least = (list: number[]): number => list.reduce((a, b) => Math.min(a, b), Infinity);
    const most = (list: number[]): number => list.reduce((a, b) => Math.max(a, b), -Infinity);
    this.x0 = least(xs) - REACH - 60;
    this.z0 = least(zs) - REACH - 60;
    this.width = Math.ceil((most(xs) + REACH + 60 - this.x0) / CELL);
    this.depth = Math.ceil((most(zs) + REACH + 60 - this.z0) / CELL);
    const size = this.width * this.depth;
    const sum = new Float32Array(size);
    const weight = new Float32Array(size);
    const near = new Float32Array(size).fill(1e9);
    const span = Math.ceil(REACH / CELL);
    for (const { x, z, height, edge } of roads) {
      const ci = Math.floor((x - this.x0) / CELL);
      const cj = Math.floor((z - this.z0) / CELL);
      for (let j = cj - span; j <= cj + span; j += 1) {
        const dz = this.z0 + (j + 0.5) * CELL - z;
        for (let i = ci - span; i <= ci + span; i += 1) {
          const dx = this.x0 + (i + 0.5) * CELL - x;
          const square = dx * dx + dz * dz;
          // Mostly the nearest road's height; between two of them it goes over gradually.
          const w = 1e4 / (square + 400);
          const share = w * w * w * w;
          const slot = j * this.width + i;
          sum[slot]! += share * height;
          weight[slot]! += share;
          const beyond = Math.sqrt(square) - edge;
          if (beyond < near[slot]!) near[slot] = beyond;
        }
      }
    }
    this.heights = new Float32Array(size);
    for (let j = 0; j < this.depth; j += 1) {
      for (let i = 0; i < this.width; i += 1) {
        const slot = j * this.width + i;
        if (!weight[slot]) continue;
        const t = Math.max(0, Math.min(1, (near[slot]! - FLAT) / (HILLS_FROM - FLAT)));
        this.heights[slot] = sum[slot]! / weight[slot]! + HILL * t * t * (3 - 2 * t) * hills(i * CELL, j * CELL);
      }
    }
  }

  /** The height of the land at a spot, as the graphics card reads it. */
  height(x: number, z: number): number {
    const u = Math.max(0, Math.min(this.width - 1.001, (x - this.x0) / CELL - 0.5));
    const v = Math.max(0, Math.min(this.depth - 1.001, (z - this.z0) / CELL - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (di: number, dj: number): number => this.heights[(j + dj) * this.width + i + di] ?? 0;
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * (u - i);
    const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * (u - i);
    return top + (bottom - top) * (v - j);
  }
}

/** Rolling country, -1 to 1: waves that never line up. */
function hills(x: number, z: number): number {
  return 0.5 * Math.sin(x / 41 + 1.3 * Math.sin(z / 67)) + 0.35 * Math.sin(z / 35 + 1.7 * Math.sin(x / 83)) + 0.15 * Math.sin((x + z) / 19);
}
