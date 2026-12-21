/**
 * The score of a pass, per talhão: how many of its cells were treated, and
 * how many twice. The world says which cell belongs to which talhão (a raster
 * of small ids, 0 for none); the spray says when a cell crosses the treated
 * and the double dose. The tally keeps the sums, so asking for a contract's
 * coverage costs nothing in flight.
 *
 * Pure: no Three, no DOM, no clock.
 */
export class CoverageTally {
  /** Cells of each talhão, index = its id (0 is "no talhão" and is never scored). */
  readonly cells: Uint32Array;
  readonly treated: Uint32Array;
  readonly double: Uint32Array;

  /** `ids` is the raster of talhão ids; `count` the highest id + 1. */
  constructor(ids: Uint8Array, count: number) {
    this.cells = new Uint32Array(count);
    this.treated = new Uint32Array(count);
    this.double = new Uint32Array(count);
    for (let index = 0; index < ids.length; index += 1) {
      const id = ids[index]!;
      if (id > 0 && id < count) this.cells[id]! += 1;
    }
  }

  /** A cell of talhão `id` reached the treated dose. */
  addTreated(id: number): void {
    if (id > 0 && id < this.treated.length) this.treated[id]! += 1;
  }

  /** A cell of talhão `id` reached a double dose. */
  addDouble(id: number): void {
    if (id > 0 && id < this.double.length) this.double[id]! += 1;
  }

  /** The share of these talhões treated, 0..1, weighted by their area. */
  coverage(ids: readonly number[]): number {
    let cells = 0;
    let treated = 0;
    for (const id of ids) {
      cells += this.cells[id] ?? 0;
      treated += this.treated[id] ?? 0;
    }
    return cells > 0 ? treated / cells : 0;
  }

  /** The share of what was treated in these talhões that was treated twice, 0..1. */
  overlap(ids: readonly number[]): number {
    let treated = 0;
    let double = 0;
    for (const id of ids) {
      treated += this.treated[id] ?? 0;
      double += this.double[id] ?? 0;
    }
    return treated > 0 ? double / treated : 0;
  }

  /** Hectares of these talhões, a cell being `cellArea` m². */
  hectares(ids: readonly number[], cellArea: number): number {
    let cells = 0;
    for (const id of ids) cells += this.cells[id] ?? 0;
    return (cells * cellArea) / 10_000;
  }

  reset(): void {
    this.treated.fill(0);
    this.double.fill(0);
  }
}
