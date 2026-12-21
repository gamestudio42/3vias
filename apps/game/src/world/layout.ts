/**
 * The road's cross-section at every metre: how many lanes each way, how wide, with a
 * median or not, paved or dirt. Everything that needs to know where a lane or the edge is
 * (paint, traffic, physics, the roadside) asks here.
 *
 * Lateral offsets are metres from the centre line, + to the right of the samples. A
 * direction is +1 with the samples (it drives on the + side) or -1 against them.
 */

export type RoadKind = 'single' | 'climb' | 'dual' | 'vicinal' | 'dirt';

/** Room kept clear between the edge of the lanes and what stands on the roadside. */
export const VERGE = 2.5;

interface Cross {
  /** Lane width. */
  lane: number;
  /** Lanes going with the samples, and against them. */
  forward: number;
  backward: number;
  /** Half the width of the median (canteiro). */
  median: number;
  /** Dirt shoulder outside the edge. */
  shoulder: number;
}

const CROSS: Record<RoadKind, Cross> = {
  single: { lane: 3.5, forward: 1, backward: 1, median: 0, shoulder: 2.5 },
  // The "terceira faixa": the uphill side (+1) gets a second lane.
  climb: { lane: 3.5, forward: 2, backward: 1, median: 0, shoulder: 2.5 },
  dual: { lane: 3.5, forward: 2, backward: 2, median: 3, shoulder: 2.5 },
  vicinal: { lane: 2.9, forward: 1, backward: 1, median: 0, shoulder: 0.5 },
  dirt: { lane: 2.7, forward: 1, backward: 1, median: 0, shoulder: 0.4 },
};

/** Over how many metres one cross-section turns into the next. */
const TAPER = 160;

export interface Section {
  kind: RoadKind;
  /** The sample it starts at. */
  start: number;
  /** The start of another road: nothing before it to taper from. */
  fresh?: boolean;
}

export class Layout {
  private readonly cross: Record<keyof Cross, Float32Array>;
  /** The section of each sample. */
  private readonly sectionOf: Uint16Array;

  constructor(
    readonly count: number,
    readonly sections: readonly Section[],
  ) {
    this.sectionOf = new Uint16Array(count + 1);
    for (let metre = 0, at = 0; metre <= count; metre += 1) {
      while (at + 1 < sections.length && sections[at + 1]!.start <= metre) at += 1;
      this.sectionOf[metre] = at;
    }
    const fill = (key: keyof Cross): Float32Array => {
      const out = new Float32Array(count + 1);
      for (let metre = 0; metre <= count; metre += 1) {
        const at = this.sectionAt(metre);
        const now = CROSS[sections[at]!.kind][key];
        const before = CROSS[sections[sections[at]!.fresh ? at : at - 1]!.kind][key];
        const t = Math.min(1, (metre - sections[at]!.start) / TAPER);
        out[metre] = before + (now - before) * t * t * (3 - 2 * t);
      }
      return out;
    };
    this.cross = { lane: fill('lane'), forward: fill('forward'), backward: fill('backward'), median: fill('median'), shoulder: fill('shoulder') };
  }

  private sectionAt(metre: number): number {
    return this.sectionOf[Math.max(0, Math.min(this.count, Math.round(metre)))] ?? 0;
  }

  private at(key: keyof Cross, index: number): number {
    return this.cross[key][Math.max(0, Math.min(this.count, Math.round(index)))] ?? 0;
  }

  kind(index: number): RoadKind {
    return this.sections[this.sectionAt(index)]!.kind;
  }
  laneWidth(index: number): number {
    return this.at('lane', index);
  }
  /** Lanes that way; a fraction while a lane opens or closes. */
  lanes(index: number, direction: number): number {
    return this.at(direction >= 0 ? 'forward' : 'backward', index);
  }
  median(index: number): number {
    return this.at('median', index);
  }
  shoulder(index: number): number {
    return this.at('shoulder', index);
  }
  /** Where the lanes end on a side, as a distance from the centre line. */
  edge(index: number, side: number): number {
    return this.median(index) + this.laneWidth(index) * this.lanes(index, side);
  }
  /** Lateral of the middle of a lane: the outer one (keep right), or the inner one to overtake. */
  home(index: number, direction: number, inner = false): number {
    const half = this.laneWidth(index) / 2;
    return Math.sign(direction) * (inner ? this.median(index) + half : this.edge(index, direction) - half);
  }
  /** Metres ahead, up to `reach`, with two full lanes that way (0 if there are not two here). */
  twoLanesFor(index: number, direction: number, reach: number): number {
    let ahead = 0;
    while (ahead < reach && this.lanes(index + direction * ahead, direction) > 1.9) ahead += 20;
    return Math.min(reach, ahead);
  }
}
