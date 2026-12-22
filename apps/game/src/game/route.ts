import type { Meet, Track } from '../world/track';

/**
 * The way by road from one sample to another, for the partner to call the turns: the
 * junctions are the graph's knots, the roads between them its edges, the length in metres
 * (a sample is a metre). The way along the road it starts is left free: if it points back,
 * the partner says to turn round.
 */
export interface Step {
  /** The junction, and the sample on the road the patrol is on where it turns off. */
  meet: Meet;
  at: number;
  /** Metres from the start to the turn. */
  distance: number;
  /** "No trevo, pega a RE-36 à direita". */
  say: string;
  /** For the sign: which way, the junction's kind and the road it leads to ("RE-36", "terra"). */
  turn: 'left' | 'right';
  kind: Meet['kind'];
  road: string;
}

export interface Route {
  steps: Step[];
  /** The way to set off along the first road: +1 with its samples, -1 against. */
  first: 1 | -1;
  /** Metres in all. */
  length: number;
  /** The way the patrol arrives along the last road, to say which side the call is on. */
  last: 1 | -1;
}

interface Edge {
  to: number;
  cost: number;
  meet?: Meet;
}

function roadName(code: string): string {
  return code === 'terra' ? 'a estrada de terra' : `a ${code}`;
}

export function route(track: Track, from: number, to: number): Route | null {
  const strandOf = (index: number) => track.strand(index);
  const knots = new Set<number>([from, to]);
  for (const meet of track.meets) {
    knots.add(meet.main);
    knots.add(meet.end);
  }
  const edges = new Map<number, Edge[]>();
  const link = (a: number, b: number, cost: number, meet?: Meet): void => {
    if (!edges.has(a)) edges.set(a, []);
    if (!edges.has(b)) edges.set(b, []);
    edges.get(a)!.push({ to: b, cost, meet });
    edges.get(b)!.push({ to: a, cost, meet });
  };
  // Along each road, from knot to knot; a ring closes on itself.
  for (const strand of track.strands) {
    const on = [...knots].filter((knot) => knot >= strand.first && knot <= strand.last).sort((a, b) => a - b);
    for (let n = 1; n < on.length; n += 1) link(on[n - 1]!, on[n]!, on[n]! - on[n - 1]!);
    if (strand.closed && on.length > 1) link(on[on.length - 1]!, on[0]!, strand.last - on[on.length - 1]! + (on[0]! - strand.first));
  }
  for (const meet of track.meets) link(meet.main, meet.end, 40, meet);

  // Dijkstra over a few dozen knots: a plain scan is enough.
  const best = new Map<number, number>([[from, 0]]);
  const back = new Map<number, { from: number; meet?: Meet }>();
  const done = new Set<number>();
  for (;;) {
    let here = -1;
    let least = Infinity;
    for (const [knot, cost] of best) if (!done.has(knot) && cost < least) [here, least] = [knot, cost];
    if (here < 0 || here === to) break;
    done.add(here);
    for (const edge of edges.get(here) ?? []) {
      const cost = least + edge.cost;
      if (cost < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, cost);
        back.set(edge.to, { from: here, meet: edge.meet });
      }
    }
  }
  if (!best.has(to)) return null;
  const path: { knot: number; meet?: Meet }[] = [{ knot: to }];
  for (let knot = to; knot !== from; ) {
    const step = back.get(knot)!;
    path[0]!.meet = step.meet;
    path.unshift({ knot: step.from });
    knot = step.from;
  }

  // The way along a road between two knots on it (round the ring the short way).
  const way = (a: number, b: number): 1 | -1 => {
    const strand = strandOf(a);
    if (strand.closed && Math.abs(b - a) > (strand.last - strand.first) / 2) return b > a ? -1 : 1;
    return b >= a ? 1 : -1;
  };
  const steps: Step[] = [];
  let first: 1 | -1 = 1;
  let last: 1 | -1 = 1;
  let travelling: 1 | -1 = 1;
  for (let n = 1; n < path.length; n += 1) {
    const a = path[n - 1]!.knot;
    const b = path[n]!.knot;
    const meet = path[n]!.meet;
    if (!meet) {
      travelling = way(a, b);
      if (n === 1) first = travelling;
      last = travelling;
      continue;
    }
    // Turning off at `a` onto the road `b` is on: which way it leaves, and to which side.
    const next = path[n + 1]?.knot;
    const leaving: 1 | -1 = next === undefined ? (b === meet.end ? meet.out : 1) : way(b, next);
    const arriving = a === meet.main ? travelling : (-meet.out as 1 | -1);
    if (n === 1) first = arriving;
    const right = (a === meet.main ? arriving : leaving) === meet.side;
    const road = roadName(strandOf(b).code);
    const side = right ? 'à direita' : 'à esquerda';
    const say =
      meet.kind === 'roundabout'
        ? `Na rotatória, sai para ${road}.`
        : meet.kind === 'interchange'
          ? `No trevo, pega ${road} ${side}.`
          : `No entroncamento, vira ${side} n${road}.`;
    steps.push({ meet, at: a, distance: best.get(a) ?? 0, say, turn: right ? 'right' : 'left', kind: meet.kind, road: strandOf(b).code });
    travelling = leaving;
  }
  return { steps, first, length: best.get(to) ?? 0, last };
}
